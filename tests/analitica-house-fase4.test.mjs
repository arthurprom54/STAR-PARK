import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildHouseAnalytics, analyticsDayKey, parseBattleTime } from '../lib/house-analytics.mjs';

// 7.7.1 — Analítica da House. Todos os dados dos testes são fictícios.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 27/12/2026 12:00 em America/Belem (UTC-3).
const NOW = new Date('2026-12-27T15:00:00.000Z');

function battle(memberId, battleTime, overrides = {}) {
  return {
    id: `${memberId}-${battleTime}-${overrides.mode || 'gemGrab'}-${overrides.brawlerName || 'Piper'}`,
    memberId, battleTime, brawlerName: 'Piper', mode: 'gemGrab', type: 'ranked',
    map: 'Mapa Teste', result: 'victory', rank: null, trophyChange: 8,
    observedAt: '2026-12-28T05:00:00.000Z', // conferida depois, conta no dia jogado
    ...overrides,
  };
}
function member(id, displayName, battles, overrides = {}) {
  return {
    id, displayName, status: 'ACTIVE', representedBrawlerName: 'Piper',
    currentTrophies: 30000, apiSyncStatus: 'OK',
    battleHistory: battles, trophyHistory: [], brawlers: [], playerStats: null,
    ...overrides,
  };
}

test('dia calculado das 00:00 às 23:59 em America/Belem, pelo horário jogado', () => {
  assert.equal(analyticsDayKey(parseBattleTime('20261227T030000.000Z')), '2026-12-27'); // 00:00 em Belém
  assert.equal(analyticsDayKey(parseBattleTime('20261227T025959.000Z')), '2026-12-26'); // 23:59:59 do dia anterior
  assert.equal(analyticsDayKey(parseBattleTime('20261228T025900.000Z')), '2026-12-27'); // 23:59 de hoje
  const data = buildHouseAnalytics([
    member('m1', 'Ana Fictícia', [
      battle('m1', '20261227T030000.000Z', { trophyChange: 10 }),
      battle('m1', '20261227T025959.000Z', { trophyChange: -4, result: 'defeat' }),
    ]),
  ], { period: '7', now: NOW });
  const today = data.daily.days.find((d) => d.day === '2026-12-27');
  const yesterday = data.daily.days.find((d) => d.day === '2026-12-26');
  assert.equal(today.isToday, true);
  assert.equal(today.gained, 10);
  assert.equal(today.lost, 0);
  assert.equal(today.net, 10);
  assert.equal(yesterday.gained, 0);
  assert.equal(yesterday.lost, 4);
  assert.equal(yesterday.net, -4);
});

test('mesma partida com 2 membros conta uma vez no grupo e soma troféus dos dois', () => {
  const when = '20261227T140000.000Z';
  const data = buildHouseAnalytics([
    member('m1', 'Ana Fictícia', [battle('m1', when, { brawlerName: 'Piper', trophyChange: 8 })]),
    member('m2', 'Beto Fictício', [battle('m2', when, { brawlerName: 'Colt', trophyChange: 6 })]),
  ], { period: '7', now: NOW });
  assert.equal(data.group.battles, 1);
  assert.equal(data.group.participations, 2);
  assert.equal(data.group.sharedBattles, 1);
  assert.equal(data.group.wins, 1);
  assert.equal(data.group.gained, 14);
  assert.equal(data.group.winRate, 100);
  assert.equal(data.group.decided, 1);
});

test('ganhou, perdeu e saldo do dia somam só o que veio', () => {
  const data = buildHouseAnalytics([
    member('m1', 'Ana Fictícia', [
      battle('m1', '20261227T130000.000Z', { trophyChange: 12 }),
      battle('m1', '20261227T140000.000Z', { trophyChange: -5, result: 'defeat', mode: 'brawlBall' }),
      battle('m1', '20261227T150000.000Z', { trophyChange: null, mode: 'heist' }),
      battle('m1', null, { trophyChange: 99 }),
    ]),
  ], { period: '7', now: NOW });
  const today = data.daily.days.find((d) => d.day === '2026-12-27');
  assert.equal(today.gained, 12);
  assert.equal(today.lost, 5);
  assert.equal(today.net, 7);
  assert.equal(today.missingTrophyChange, 1);
  assert.equal(data.sample.excludedNoTime, 1);
  assert.ok(data.warnings.some((w) => w.includes('sem horário')));
});

test('ranking de taxa de vitória exige mínimo de partidas decididas', () => {
  const many = Array.from({ length: 10 }, (_, i) => battle('m1', `2026122${i % 7}T1${i % 10}0000.000Z`, {
    result: i < 6 ? 'victory' : 'defeat', mode: `mode${i}`,
  }));
  const few = [battle('m2', '20261227T130000.000Z'), battle('m2', '20261227T140000.000Z', { mode: 'heist' })];
  const data = buildHouseAnalytics([
    member('m1', 'Ana Fictícia', many),
    member('m2', 'Beto Fictício', few),
  ], { period: '30', now: NOW });
  // 7.7.5: ninguém some — quem não atinge o mínimo vai para o fim, marcado.
  assert.deepEqual(data.rankings.winRate.map((r) => r.id), ['m1', 'm2']);
  assert.equal(data.rankings.winRate[1].ranked, false);
  assert.equal(data.rankings.winRate[1].position, null);
  assert.match(data.rankings.winRate[1].note, /amostra insuficiente/);
  assert.equal(data.rankings.winRate[0].value, 60);
  assert.equal(data.rankings.winRate[0].wins, 6);
  assert.equal(data.rankings.winRate[0].decided, 10);
});

test('duelo marca empate como empate e soma o placar por categoria', () => {
  const data = buildHouseAnalytics([
    member('m1', 'Ana Fictícia', [battle('m1', '20261227T130000.000Z', { trophyChange: 10 })], { currentTrophies: 30000, brawlers: [{ name: 'Piper' }, { name: 'Colt' }] }),
    member('m2', 'Beto Fictício', [battle('m2', '20261227T140000.000Z', { trophyChange: 4, mode: 'heist' })], { currentTrophies: 30000, brawlers: [{ name: 'Piper' }] }),
  ], { period: '7', now: NOW, duelA: 'm1', duelB: 'm2' });
  const trophies = data.duel.categories.find((c) => c.id === 'trophies');
  assert.equal(trophies.winner, 'tie');
  assert.equal(data.duel.ties >= 1, true);
  assert.equal(data.duel.scoreA > data.duel.scoreB, true);
  const rate = data.duel.categories.find((c) => c.id === 'winRate');
  assert.equal(rate.winner, null); // amostra pequena: sem vencedor inventado
});

test('cálculo não altera os dados de entrada', () => {
  const members = [member('m1', 'Ana Fictícia', [battle('m1', '20261227T130000.000Z')])];
  const snapshot = JSON.stringify(members);
  buildHouseAnalytics(members, { period: '7', now: NOW });
  assert.equal(JSON.stringify(members), snapshot);
});

// Integração: membro logado vê, sem login não vê, e nada é gravado.
let child, base, tempData, memberCookie;
function hashed(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, passwordHash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
async function freePort() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}
before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-analitica-'));
  const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const store = {
    users: [
      { id: 'u-member', name: 'Ana Fictícia', username: 'ana', role: 'MEMBER', roles: ['MEMBER'], memberId: 'm-ana', permissions: ['member.self'], ...hashed('SenhaDaAna!2026'), createdAt: recent, disabled: false },
    ],
    applications: [],
    members: [
      { id: 'm-ana', displayName: 'Ana Fictícia', gameNickname: 'AnaNick', playerTag: 'PYLQG', phone: '5591999999999', representedBrawlerName: 'Piper', status: 'ACTIVE', joinedAt: recent, currentTrophies: 30000, currentTrophiesCapturedAt: recent, apiSyncStatus: 'OK', playerStats: { brawlerCount: 80 }, brawlers: [{ name: 'Piper', power: 11, gadgets: [{ id: 1 }], starPowers: [], gears: [] }], trophyHistory: [{ trophies: 29900, capturedAt: recent }], battleHistory: [battle('m-ana', new Date(Date.now() - 30 * 60 * 1000).toISOString(), { trophyChange: 8 })], battleUsage: { totalObserved: 1, wins: 1, losses: 0, draws: 0, brawlers: { Piper: 1 }, modes: { gemGrab: 1 } } },
      { id: 'm-beto', displayName: 'Beto Fictício', gameNickname: 'BetoNick', playerTag: 'QRGPL', phone: '5591888888888', representedBrawlerName: 'Colt', status: 'ACTIVE', joinedAt: recent, currentTrophies: 28000, currentTrophiesCapturedAt: recent, apiSyncStatus: 'PARTIAL', playerStats: null, brawlers: [], trophyHistory: [], battleHistory: [], battleUsage: { totalObserved: 0, wins: 0, losses: 0, draws: 0, brawlers: {}, modes: {} } },
    ],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [],
    messageLogs: [], accountRequests: [], memberExitArchive: [], clubs: [], clubExitArchive: [],
    settings: { recruitmentOpen: true, showNickname: true, showTag: false, showEvolution: true, reservationHours: 72 },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', STAR_PARK_DISABLE_CATALOG_SYNC: '1', BRAWL_STARS_API_TOKEN: '', STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex') },
    stdio: 'ignore',
  });
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ana', password: 'SenhaDaAna!2026' }) });
  assert.equal(login.status, 200);
  memberCookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
});
after(async () => {
  if (child && !child.killed) child.kill('SIGTERM');
  if (tempData) await fs.rm(tempData, { recursive: true, force: true });
});

test('sem login vê a analítica pública, sem dado privado', async () => {
  const response = await fetch(`${base}/api/public/analytics?period=7`);
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.ok(!body.includes('5591999999999'));
  assert.ok(!body.includes('PYLQG'));
});

test('membro logado vê a analítica sem telefone nem tag, sem gravar nada', async () => {
  const storeBefore = await fs.readFile(path.join(tempData, 'store.json'), 'utf8');
  const response = await fetch(`${base}/api/member/analytics?period=7&a=m-ana&b=m-beto`, { headers: { cookie: memberCookie } });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.timeZone, 'America/Belem');
  assert.equal(data.group.battles, 1);
  assert.ok(data.duel);
  const raw = JSON.stringify(data);
  assert.ok(!raw.includes('5591999999999'));
  assert.ok(!raw.includes('PYLQG'));
  const again = await fetch(`${base}/api/member/analytics?period=30`, { headers: { cookie: memberCookie } });
  assert.equal(again.status, 200);
  const storeAfter = await fs.readFile(path.join(tempData, 'store.json'), 'utf8');
  assert.equal(storeAfter, storeBefore);
});

test('mapa de calor do ritmo soma as participações por dia e faixa de horário', () => {
  // 27/12/2026 é domingo; 17:00Z = 14:00 em Belém (faixa 12h–17h).
  const data = buildHouseAnalytics([
    member('m1', 'Ana Fictícia', [
      battle('m1', '20261227T170000.000Z'),
      battle('m1', '20261227T180000.000Z', { mode: 'heist' }),
      battle('m1', '20261227T010000.000Z', { mode: 'brawlBall' }), // 26/12 22:00 em Belém, sábado
    ]),
  ], { period: '7', now: new Date('2026-12-27T23:00:00.000Z') }); // depois das partidas (futura não conta, 7.7.5)
  const heat = data.rhythm.heatmap;
  assert.deepEqual(heat.blocks, ['0h–5h', '6h–11h', '12h–17h', '18h–23h']);
  const sunday = heat.rows.find((r) => r.weekday === 'domingo');
  const saturday = heat.rows.find((r) => r.weekday === 'sábado');
  assert.deepEqual(sunday.cells, [0, 0, 2, 0]);
  assert.deepEqual(saturday.cells, [0, 0, 0, 1]);
  assert.equal(heat.max, 2);
  assert.equal(heat.rows.reduce((s, r) => s + r.cells.reduce((a, b) => a + b, 0), 0), 3);
});

test('tela da analítica v4 é arena à noite em abas, com gráficos e sem gráfico de representantes', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const css = await fs.readFile(path.join(ROOT, 'public/styles.css'), 'utf8');
  for (const fn of ['haDonut', 'haAreaChart', 'haColumnChart', 'haBrawlerBars', 'haHeatmap', 'haDailyChart', 'haPodium', 'haDuelBars']) {
    assert.ok(app.includes(`function ${fn}`), `faltou o gráfico ${fn}`);
  }
  assert.ok(app.includes('<svg class="ha-donut"'));
  assert.ok(app.includes('Saldo acumulado'));
  assert.ok(app.includes('Ganhou, perdeu, saldo'));
  assert.ok(css.includes('.ha-podium-block'));
  assert.ok(css.includes('.ha-heat-cell'));
  // v3: abas, cena de arena com a turma gigante e nada do pastel v1/v2.
  for (const tab of ['grupo', 'diaadia', 'rankings', 'duelo']) assert.ok(app.includes(`'${tab}'`), `faltou a aba ${tab}`);
  assert.ok(app.includes('data-ha-tab'));
  assert.ok(app.includes('/assets/hero-crew.svg'));
  assert.ok(css.includes("starpark-ranking-arena.webp"));
  assert.ok(css.includes('#page-analytics'));
  assert.ok(!app.includes('game-panel ha-panel'), 'v3 não usa painel branco de relatório');
  assert.ok(!app.includes('representantes em partida'));
  assert.ok(!app.toLowerCase().includes('analítica da casa'));
  // v4: acabamento sobre a v3 guardada (rótulo do saldo, coroa do pódio, pills).
  assert.ok(app.includes('ha-net-label'));
  assert.ok(app.includes('ha-podium-crown'));
  assert.ok(css.includes('.ha-hero-pills'));
  // Pódio com imagem do Brawler representante, só de corpo inteiro:
  // usa apenas modelImageUrl do catálogo, sem retrato/medalhão de reserva.
  assert.ok(app.includes('function haRepresentativeArt'));
  assert.ok(app.includes('safeImageUrl(brawler.modelImageUrl)'));
  assert.ok(app.includes('ha-podium-art'));
  assert.ok(app.includes('ha-podium-character'));
  assert.ok(app.includes('ha-rank-art'));
  assert.ok(css.includes('.ha-podium-art'));
  assert.ok(css.includes('.ha-podium-character'));
  assert.ok(css.includes('object-position:center bottom'));
  // Fallback elegante quando não há modelo de corpo inteiro.
  assert.ok(app.includes('ha-art-fallback'));
  assert.ok(css.includes('.ha-podium-character.image-unavailable + .ha-art-fallback'));
  const artFn = app.slice(app.indexOf('function haRepresentativeArt'), app.indexOf('function haPodium'));
  assert.ok(!artFn.includes('imageUrl2'), 'pódio não usa retrato de reserva');
  assert.ok(!artFn.includes('brawlhub'), 'pódio não usa retrato de reserva');
  // 7.7.6: fallback do pódio é só do corpo inteiro do banco da House para o
  // modelo externo de corpo inteiro — nunca para retrato/medalhão.
  assert.ok(artFn.includes('packPrincipaisCandidates(brawler)'), 'pódio prefere corpo inteiro do banco da House');
  assert.ok(artFn.includes('safeImageUrl(brawler.modelImageUrl)'), 'reserva do pódio é o modelo externo de corpo inteiro');
});
