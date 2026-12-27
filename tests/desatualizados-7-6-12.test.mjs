import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 7.6.12 — o selo DESATUALIZADO parou de mentir e o gráfico de clubes
// mostra os clubes oficiais da casa. Todos os dados aqui são fictícios.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFile(path.join(ROOT, name), 'utf8');
let child, base, tempData, ownerAuth;

function hashed(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, passwordHash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function wait() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return r.json(); } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }
function get(url) { return fetch(`${base}${url}`, { headers: { cookie: ownerAuth.cookie } }); }

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-7612-'));
  const old = '2026-12-21T10:00:00.000Z'; // 6 dias atrás: mudança antiga, perfil certo
  const store = {
    users: [{ id: 'u-owner', name: 'Dona Teste', username: 'dona', role: 'OWNER', roles: ['OWNER'], memberId: null, permissions: ['*'], ...hashed('SenhaDaDona!2026'), createdAt: old, disabled: false }],
    applications: [],
    members: [
      // Ana: conferida com sucesso, sem mudança há 6 dias, dentro do clube oficial.
      { id: 'm-ana', displayName: 'Ana Teste', gameNickname: 'AnaNick', playerTag: 'PYLQG', representedBrawlerName: 'Bibi', status: 'ACTIVE', joinedAt: old, currentTrophies: 30000, currentTrophiesCapturedAt: old, apiSyncStatus: 'OK', playerStats: { club: { name: 'STAR PARK Oficial', tag: 'OFICIAL1' } } },
      // Beto: parcial antigo, num clube qualquer (não oficial).
      { id: 'm-beto', displayName: 'Beto Teste', gameNickname: 'BetoNick', playerTag: 'QRGPL', representedBrawlerName: 'Shade', status: 'ACTIVE', joinedAt: old, currentTrophies: 20000, currentTrophiesCapturedAt: old, apiSyncStatus: 'PARTIAL', playerStats: { club: { name: 'Clube Qualquer', tag: 'QUALQUER' } } },
      // Cida: última conferência falhou agora há pouco.
      { id: 'm-cida', displayName: 'Cida Teste', gameNickname: 'CidaNick', playerTag: 'V2P9Q', representedBrawlerName: 'Gray', status: 'ACTIVE', joinedAt: old, currentTrophies: 10000, currentTrophiesCapturedAt: old, apiSyncStatus: 'STALE', lastSyncAttemptAt: new Date().toISOString(), playerStats: null },
      // Duda: nunca capturada.
      { id: 'm-duda', displayName: 'Duda Teste', gameNickname: null, playerTag: 'JY2P9', representedBrawlerName: 'Colt', status: 'ACTIVE', joinedAt: old, currentTrophies: null, currentTrophiesCapturedAt: null, apiSyncStatus: 'PENDING', playerStats: null },
    ],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [],
    messageLogs: [], accountRequests: [], memberExitArchive: [],
    clubs: [
      { id: 'club-1', name: 'STAR PARK Oficial', tag: 'OFICIAL1', trophies: 123456, memberCount: 27, members: [{ tag: 'PYLQG', name: 'AnaNick' }], lastSyncedAt: old },
      { id: 'club-2', name: 'STAR PARK Cheio', tag: 'OFICIAL2', trophies: 654321, memberCount: 30, members: [], lastSyncedAt: old },
      { id: 'club-3', name: 'Clube Arquivado', tag: 'ARQUIVADO', trophies: 1, memberCount: 5, members: [{ tag: 'QRGPL', name: 'BetoNick' }], archivedAt: old },
    ],
    clubExitArchive: [],
    settings: { recruitmentOpen: true, showNickname: true, showTag: false, showEvolution: true, reservationHours: 72 },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', STAR_PARK_DISABLE_CATALOG_SYNC: '1', BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: 'dona', STAR_PARK_OWNER_PASSWORD: 'SenhaDaDona!2026', STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex') }, stdio: 'ignore' });
  const health = await wait();
  assert.equal(health.appVersion, '7.6.12');
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'dona', password: 'SenhaDaDona!2026' }) });
  assert.equal(login.status, 200);
  ownerAuth = { cookie: login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') };
});
after(async () => { if (child && !child.killed) child.kill('SIGTERM'); if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.12 regra de verdade: data antiga não desatualiza, falha sim', async () => {
  const app = await read('public/app.js');
  const start = app.indexOf('function peopleIsStale');
  const end = app.indexOf('function peopleSearchText');
  assert.ok(start >= 0 && end > start, 'peopleIsStale presente');
  const { peopleIsStale, peopleSyncLabel } = new Function(
    `${app.slice(start, end)}; return { peopleIsStale, peopleSyncLabel };`)();
  const sixDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString();
  const now = new Date().toISOString();
  // Conferido com sucesso, sem mudança há 6 dias: atualizado.
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: sixDaysAgo, apiSyncStatus: 'OK' }), false);
  assert.equal(peopleSyncLabel({ currentTrophiesCapturedAt: sixDaysAgo, apiSyncStatus: 'OK' }), 'ATUALIZADO');
  // Parcial antigo: não é desatualizado, é PARCIAL.
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: sixDaysAgo, apiSyncStatus: 'PARTIAL' }), false);
  assert.equal(peopleSyncLabel({ currentTrophiesCapturedAt: sixDaysAgo, apiSyncStatus: 'PARTIAL' }), 'PARCIAL');
  // Falha recente, pendente, limite da API, desconhecido e sem captura: desatualizado.
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: sixDaysAgo, apiSyncStatus: 'STALE', lastSyncAttemptAt: now }), true);
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: now, apiSyncStatus: 'PENDING' }), true);
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: now, apiSyncStatus: 'RATE_LIMITED' }), true);
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: now, apiSyncStatus: 'QUALQUER' }), true);
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: null, apiSyncStatus: 'OK' }), true);
  assert.equal(peopleIsStale({ currentTrophiesCapturedAt: null, apiSyncStatus: 'PARTIAL' }), true);
  assert.equal(peopleSyncLabel({ currentTrophiesCapturedAt: null, apiSyncStatus: 'PENDING' }), 'DESATUALIZADO');
  // O limite de 10 minutos sumiu da regra.
  assert.doesNotMatch(app.slice(start, end), /10\*60\*1000|Date\.now/);
});

test('7.6.12 cartão e números falam a verdade, sem contradição', async () => {
  const app = await read('public/app.js');
  assert.match(app, /peopleFact\('ÚLTIMA MUDANÇA REGISTRADA'/);
  assert.doesNotMatch(app, /ÚLTIMA SINCRONIZAÇÃO/);
  assert.doesNotMatch(app, /Sincronização desatualizada ou indisponível/);
  assert.match(app, /Perfil atualizado; o histórico de batalhas não veio nesta consulta\./);
  assert.match(app, /[Qq]uando nada mudou, ela não grava de novo, para economizar a cota/);
  assert.match(app, /Atualizado = a última conferência deu certo, mesmo sem mudança de troféus\./);
  assert.match(app, /Última conferência geral dos perfis/);
  // Contador, filtro e gráfico usam a mesma função.
  assert.match(app, /const stale=active\.filter\(peopleIsStale\)\.length/);
  assert.match(app, /staleActive=members\.filter\(m=>m\.status==='ACTIVE'&&peopleIsStale/);
});

test('7.6.12 clubes oficiais: só os da casa contam, com vagas x/30', async () => {
  const monitoring = await (await get('/api/admin/monitoring')).json();
  const official = monitoring.summary.officialClubs;
  assert.ok(official, 'resumo traz os clubes oficiais');
  assert.equal(official.clubs.length, 2, 'arquivado fora');
  const [first, second] = official.clubs;
  assert.equal(first.name, 'STAR PARK Oficial');
  assert.equal(first.players, 27);
  assert.equal(first.capacity, 30);
  assert.equal(first.vacancies, 3);
  assert.equal(first.trophies, 123456);
  assert.equal(first.siteMembers, 1, 'Ana está no clube oficial');
  assert.equal(second.vacancies, 0, 'clube cheio sem vaga');
  // Beto está num clube qualquer: não conta como dentro.
  assert.equal(official.siteMembersInside, 1);
  assert.equal(official.siteMembersOutside, 3);
  // Heartbeat exposto no resumo (sem rodada ainda neste teste: null).
  assert.ok('lastPlayerSync' in monitoring.summary);
});

test('7.6.12 tela dos clubes oficiais e fim do reserva antigo', async () => {
  const app = await read('public/app.js');
  assert.doesNotMatch(app, /peopleDonut\('No clube × fora'/);
  assert.doesNotMatch(app, /Membros ativos com clube informado no perfil/);
  assert.doesNotMatch(app, /clubKnown/);
  const start = app.indexOf('function peopleOfficialClubsHtml');
  const end = app.indexOf('function peopleNumbersHtml');
  assert.ok(start >= 0 && end > start, 'função dos clubes oficiais presente');
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, '');
  const fmt = (v) => Number(v || 0).toLocaleString('pt-BR');
  const { peopleOfficialClubsHtml } = new Function('esc', 'fmt',
    `${app.slice(start, end)}; return { peopleOfficialClubsHtml };`)(esc, fmt);
  const html = peopleOfficialClubsHtml({ officialClubs: {
    clubs: [{ name: 'STAR PARK Oficial', players: 27, capacity: 30, vacancies: 3, trophies: 123456, siteMembers: 1 }],
    siteMembersInside: 1, siteMembersOutside: 3,
  } });
  assert.match(html, /Clubes oficiais da STAR PARK/);
  assert.match(html, /27\/30 jogadores/);
  assert.match(html, /3 vaga\(s\)/);
  assert.match(html, /123\.456 troféus do clube/);
  assert.match(html, /1 membro\(s\) da casa aqui/);
  assert.match(html, /estão fora deles/);
  const empty = peopleOfficialClubsHtml({ officialClubs: { clubs: [], siteMembersInside: 0, siteMembersOutside: 4 } });
  assert.match(empty, /Nenhum clube oficial cadastrado/);
});

test('7.6.12 Dashboard e heartbeat: parcial não é falha, rodada fica no cofre', async () => {
  const overview = await (await get('/api/admin/overview')).json();
  // Só Cida (falhou) e Duda (nunca capturada). Beto parcial não conta.
  assert.equal(overview.apiFailures, 2);
  const [server, vault] = await Promise.all([read('server.mjs'), read('lib/vault.mjs')]);
  assert.match(vault, /playerSyncHeartbeat: null/);
  assert.match(server, /vaultMeta\.playerSyncHeartbeat=\{at:lastPlayerSyncAt,ok:failed\.length===0/);
  assert.match(server, /vaultMeta\.playerSyncHeartbeat=\{at:nowISO\(\),ok:false/);
  assert.match(server, /if\(vaultMeta\.playerSyncHeartbeat\?\.at\)\{lastPlayerSyncAt=/);
  assert.match(server, /heartbeat: vaultMeta\.playerSyncHeartbeat \|\| null/);
  assert.match(server, /officialClubs:officialClubsSummary\(active\)/);
  // Nenhuma gravação nova por membro para carimbar conferência sem mudança.
  assert.match(server, /ignoredMetadata=new Set\(\['currentTrophiesCapturedAt'/);
});

test('7.6.12 versão consistente em tudo', async () => {
  const [pkg, server, html, sw, readme] = await Promise.all([
    read('package.json'), read('server.mjs'), read('public/index.html'),
    read('public/sw.js'), read('README.md'),
  ]);
  assert.equal(JSON.parse(pkg).version, '7.6.12');
  assert.match(server, /APP_VERSION = '7\.6\.12'/);
  assert.match(html, /\?v=7\.6\.12/);
  assert.match(html, /PAINEL COMPLETO · 7\.6\.12/);
  assert.doesNotMatch(html, /7\.6\.11/);
  assert.match(sw, /star-park-public-shell-7\.6\.12/);
  assert.match(readme, /^# STAR PARK 7\.6\.12/);
});
