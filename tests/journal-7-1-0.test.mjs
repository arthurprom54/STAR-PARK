import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWeeklyJournal, buildPersonalJournal, buildSeasonJournal, getSeasonState,
  sanitizeJournalIssue, validateJournalIssue, cleanDisplayName,
  translateMode, translateRarity, translateClass, parseBattleTime,
} from '../lib/journal-metrics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = '2026-12-14T12:00:00.000Z';
const PERIOD = { periodStart: '2026-12-07', periodEnd: '2026-12-13', now: NOW };

const roster = [
  { id: 16000000, key: 'shelly', name: 'Shelly', rarity: 'Starting', class: 'Damage Dealer', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000000.png', imageUrl: 'https://cdn.brawlify.com/brawlers/borderless/16000000.png' },
  { id: 16000001, key: 'colt', name: 'Colt', rarity: 'Rare', class: 'Marksman', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000001.png', imageUrl: 'https://cdn.brawlify.com/brawlers/borderless/16000001.png' },
  { id: 16000002, key: 'bull', name: 'Bull', rarity: 'Rare', class: 'Tank', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000002.png', imageUrl: null },
  { id: 16000003, key: 'spike', name: 'Spike', rarity: 'Legendary', class: 'Damage Dealer', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000003.png', imageUrl: null },
];

function member(index, overrides = {}) {
  const start = 10000 + index * 1000;
  const gain = (index + 1) * 10;
  return {
    id: `member-${index}`,
    displayName: `Membro ${index}`,
    gameNickname: `Nick${index}`,
    playerTag: 'PYLQG28',
    phone: '+5511999999999',
    ageRange: '18-24',
    email: 'privado@exemplo.com',
    status: 'ACTIVE',
    joinedAt: '2026-01-10T12:00:00.000Z',
    representedBrawlerId: roster[index % roster.length].id,
    representedBrawlerKey: roster[index % roster.length].key,
    representedBrawlerName: roster[index % roster.length].name,
    baselineTrophies: start - 500,
    baselineCapturedAt: '2026-01-10T12:00:00.000Z',
    baselineStatus: 'CAPTURED',
    currentTrophies: start + gain,
    currentTrophiesCapturedAt: '2026-12-13T20:00:00.000Z',
    trophyHistory: [
      { trophies: start, capturedAt: '2026-12-06T20:00:00.000Z' },
      { trophies: start + gain, capturedAt: '2026-12-13T20:00:00.000Z' },
    ],
    brawlers: [
      { id: 16000000, name: 'Shelly', trophies: 900 + index, highestTrophies: 1000, power: 11, rank: 25, gadgets: [{ id: 1, name: 'G' }], starPowers: [{ id: 2, name: 'S' }], gears: [] },
      { id: 16000001, name: 'Colt', trophies: 800, highestTrophies: 850, power: 9, rank: 20, gadgets: [], starPowers: [], gears: [{ id: 3, name: 'E' }] },
    ],
    battleHistory: [
      { id: `b-${index}-1`, battleTime: '20261210T150000.000Z', brawlerName: 'Shelly', mode: 'gemGrab', map: 'Hard Rock Mine', result: 'victory' },
      { id: `b-${index}-2`, battleTime: '20261211T160000.000Z', brawlerName: 'Colt', mode: 'brawlBall', map: 'Sneaky Fields', result: 'defeat' },
    ],
    publicProfileSettings: { public: true },
    ...overrides,
  };
}

function richStore(memberCount = 10) {
  const members = Array.from({ length: memberCount }, (_, i) => member(i));
  if (members.length) members[members.length - 1].joinedAt = '2026-12-10T12:00:00.000Z';
  return {
    members,
    applications: [],
    clubs: [
      { id: 'club-1', name: '<c9>Clube Bom</c>', type: 'open', trophies: 101000, trophyHistory: [
        { trophies: 100000, capturedAt: '2026-12-06T20:00:00.000Z' },
        { trophies: 101000, capturedAt: '2026-12-13T20:00:00.000Z' }] },
      { id: 'club-2', name: 'Clube Anomalia', type: 'closed', trophies: 220000, trophyHistory: [
        { trophies: 150000, capturedAt: '2026-12-06T20:00:00.000Z' },
        { trophies: 220000, capturedAt: '2026-12-13T20:00:00.000Z' }] },
      { id: 'club-3', name: 'Clube Queda', type: 'open', trophies: 99000, trophyHistory: [
        { trophies: 100000, capturedAt: '2026-12-06T20:00:00.000Z' },
        { trophies: 99000, capturedAt: '2026-12-13T20:00:00.000Z' }] },
    ],
    events: [{ id: 'ev-1', title: 'Treino da House', date: '2026-12-20', time: '19:30', type: 'Treino', description: 'Encontro semanal.', status: 'PUBLISHED', registrations: ['member-0'] }],
    settings: { collectiveGoals: [{ id: 'goal-1', title: 'Chegar a 200 mil troféus', description: '', metric: 'trophies', target: 200000, status: 'ACTIVE', createdAt: '2026-12-01T00:00:00.000Z' }] },
    weeklyJournal: [],
  };
}

const chapterTypes = (issue) => issue.chapters.map((c) => c.type);
const findChapter = (issue, type) => issue.chapters.find((c) => c.type === type);

test('datas compactas, limpeza de marcação e traduções', () => {
  assert.equal(parseBattleTime('20261214T123045.000Z'), Date.parse('2026-12-14T12:30:45.000Z'));
  assert.equal(parseBattleTime('20261214T123045Z'), Date.parse('2026-12-14T12:30:45.000Z'));
  assert.equal(parseBattleTime('20261314T123045.000Z'), null);
  assert.equal(parseBattleTime('não é data'), null);
  assert.equal(parseBattleTime('2026-12-14'), Date.parse('2026-12-14T00:00:00.000Z'));
  assert.equal(cleanDisplayName('<c9>Clube</c> � STAR'), 'Clube STAR');
  assert.equal(cleanDisplayName('<c2>Nome</c>'), 'Nome');
  assert.equal(translateMode('gemGrab'), 'Pique-Gema');
  assert.equal(translateMode('soloShowdown'), 'Combate Solitário');
  assert.equal(translateRarity('Legendary'), 'Lendário');
  assert.equal(translateRarity({ name: 'Mythic' }), 'Mítico');
  assert.equal(translateClass('Damage Dealer'), 'Dano');
  assert.equal(translateClass({ name: 'Marksman' }), 'Franco-Atirador');
});

test('semanal rica tem 14 cenas, cobertura e fechamento com 100%', () => {
  const issue = buildWeeklyJournal(richStore(), roster, PERIOD);
  assert.equal(issue.schemaVersion, 2);
  assert.equal(issue.type, 'weekly');
  assert.equal(issue.status, 'GENERATED');
  assert.equal(issue.publishedAt, null);
  assert.deepEqual(chapterTypes(issue), [
    'cover', 'house-numbers', 'house-growth', 'member-spotlight', 'top-growth',
    'brawler-spotlight', 'top-brawlers', 'mode', 'battles', 'club-movement',
    'new-members', 'goal', 'next-event', 'final-card',
  ]);
  const growth = findChapter(issue, 'house-growth');
  assert.equal(growth.coverage.percent, 100);
  assert.match(growth.title, /andou para frente/);
  assert.doesNotMatch(growth.title, /550/);
  assert.equal(growth.value, 550);
  assert.equal(findChapter(issue, 'member-spotlight').value, 100);
  assert.doesNotMatch(findChapter(issue, 'member-spotlight').title, /100/);
  assert.doesNotMatch(findChapter(issue, 'house-numbers').title, /\d/);
  assert.doesNotMatch(findChapter(issue, 'battles').title, /\d/);
  assert.doesNotMatch(findChapter(issue, 'club-movement').title, /\d/);
  assert.equal(findChapter(issue, 'top-growth').items.length, 5);
  assert.equal(findChapter(issue, 'battles').value, 20);
  assert.match(findChapter(issue, 'battles').description, /não partidas únicas/);
  assert.equal(findChapter(issue, 'mode').items[0].name, 'Fute-Brawl');
  assert.ok(findChapter(issue, 'brawler-spotlight').brawler.modelImageUrl.includes('/model/'));
  assert.equal(findChapter(issue, 'house-numbers').items.find((i) => i.label === 'Representantes ocupados').value, 4);
  assert.equal(findChapter(issue, 'house-numbers').items.find((i) => i.label === 'Brawlers disponíveis').value, 0);
  for (const chapter of issue.chapters) {
    for (const field of ['id', 'type', 'kicker', 'title', 'value', 'unit', 'description', 'accent', 'coverage', 'source', 'items', 'brawler', 'series']) {
      assert.ok(field in chapter, `${chapter.type}.${field}`);
    }
  }
  assert.ok(findChapter(issue, 'top-brawlers').items[0].modelImageUrl.includes('/model/'));
  assert.ok(issue.receipt.lines.some((line) => line.label === 'Cobertura de evolução'));
  assert.equal(validateJournalIssue(sanitizeJournalIssue(issue)).valid, true);
});

test('cobertura: 90% fecha, amostra parcial é honesta e amostra fraca omite', () => {
  const store90 = richStore();
  store90.members[0].trophyHistory = [];
  store90.members[0].currentTrophiesCapturedAt = null;
  const issue90 = buildWeeklyJournal(store90, roster, PERIOD);
  assert.equal(findChapter(issue90, 'house-growth').coverage.percent, 90);
  assert.match(findChapter(issue90, 'house-growth').title, /andou para frente/);

  const store60 = richStore();
  for (let i = 0; i < 4; i += 1) { store60.members[i].trophyHistory = []; store60.members[i].currentTrophiesCapturedAt = null; }
  const issue60 = buildWeeklyJournal(store60, roster, PERIOD);
  const partial = findChapter(issue60, 'house-growth');
  assert.ok(partial);
  assert.match(partial.title, /entre os perfis cobertos/);
  assert.match(partial.description, /Amostra parcial, sem fechar a House/);

  const store40 = richStore();
  for (let i = 0; i < 6; i += 1) { store40.members[i].trophyHistory = []; store40.members[i].currentTrophiesCapturedAt = null; }
  const issue40 = buildWeeklyJournal(store40, roster, PERIOD);
  assert.equal(findChapter(issue40, 'house-growth'), undefined);
  assert.ok(issue40.receipt.omittedChapters.some((item) => item.type === 'house-growth'));
  assert.ok(findChapter(issue40, 'top-growth'));
});

test('empates de evolução são determinísticos', () => {
  const store = richStore(3);
  // Todos sobem 100; desempate por troféus atuais, depois nome.
  store.members.forEach((m, i) => {
    m.trophyHistory = [
      { trophies: 10000, capturedAt: '2026-12-06T20:00:00.000Z' },
      { trophies: 10100, capturedAt: '2026-12-13T20:00:00.000Z' },
    ];
    m.currentTrophies = [10100, 10500, 10500][i];
    m.displayName = ['Zeca', 'Bia', 'Ana'][i];
  });
  const issue = buildWeeklyJournal(store, roster, PERIOD);
  assert.deepEqual(findChapter(issue, 'top-growth').items.map((i) => i.name), ['Ana', 'Bia', 'Zeca']);
  assert.equal(findChapter(issue, 'member-spotlight').items[0].name, 'Ana');
});

test('anomalia de clube sai do público, fica no receipt administrativo e queda não é celebrada', () => {
  const issue = buildWeeklyJournal(richStore(), roster, PERIOD);
  const club = findChapter(issue, 'club-movement');
  assert.deepEqual(club.items.map((i) => i.name), ['Clube Bom']);
  const publicIssue = sanitizeJournalIssue(issue);
  assert.equal(publicIssue.receipt.anomalies, undefined);
  assert.ok(!JSON.stringify(publicIssue).includes('Clube Anomalia'));
  assert.ok(!JSON.stringify(publicIssue).includes('Clube Queda'));
  const adminIssue = sanitizeJournalIssue(issue, { admin: true });
  assert.equal(adminIssue.receipt.anomalies.length, 1);
  assert.equal(adminIssue.receipt.anomalies[0].clubName, 'Clube Anomalia');
  assert.equal(adminIssue.receipt.anomalies[0].delta, 70000);

  const percentStore = richStore(2);
  percentStore.clubs = [{ id: 'c', name: 'Clube Salto', trophies: 14000, trophyHistory: [
    { trophies: 10000, capturedAt: '2026-12-06T20:00:00.000Z' },
    { trophies: 14000, capturedAt: '2026-12-13T20:00:00.000Z' }] }];
  const percentIssue = buildWeeklyJournal(percentStore, roster, PERIOD);
  assert.equal(findChapter(percentIssue, 'club-movement'), undefined);
  assert.equal(sanitizeJournalIssue(percentIssue, { admin: true }).receipt.anomalies[0].percent, 40);
});

test('ausência de dados omite capítulos sem inventar meta, evento ou números', () => {
  const issue = buildWeeklyJournal({ members: [], applications: [], clubs: [], events: [], settings: {} }, roster, PERIOD);
  assert.deepEqual(chapterTypes(issue), ['cover', 'final-card']);
  for (const type of ['house-numbers', 'house-growth', 'goal', 'next-event', 'new-members', 'club-movement', 'battles']) {
    assert.ok(issue.receipt.omittedChapters.some((item) => item.type === type), type);
  }
  assert.equal(validateJournalIssue(sanitizeJournalIssue(issue)).valid, true);
});

test('privacidade: nenhum telefone, idade, tag, e-mail ou marcação atravessa a edição', () => {
  const store = richStore();
  store.members[9].displayName = '<c9>Membro</c> � Nove';
  const issue = sanitizeJournalIssue(buildWeeklyJournal(store, roster, PERIOD));
  const text = JSON.stringify(issue);
  for (const forbidden of ['+5511999999999', '18-24', 'PYLQG28', 'privado@exemplo.com', '<c9>', '�', 'ageRange', 'playerTag', 'phone']) {
    assert.ok(!text.includes(forbidden), forbidden);
  }
  const dirty = {
    schemaVersion: 2, type: 'weekly', status: 'PUBLISHED', title: 'Título', subtitle: '',
    periodStart: '2026-12-07', periodEnd: '2026-12-13', heroBrawlerId: null, heroBrawler: null,
    chapters: [{ id: 'cover', type: 'cover', kicker: 'K', title: '<c9>Capa</c>', value: 1, unit: null,
      description: 'contato privado@exemplo.com', accent: 'blue',
      coverage: { numerator: 1, denominator: 1, percent: 100, label: '1 de 1' }, source: 'teste',
      items: [{ name: 'Ana', phone: '+5511999999999', playerTag: 'PYLQG28', ageRange: '18-24', passwordHash: 'a'.repeat(64) }],
      brawler: null, series: [] }],
    receipt: { generatedAt: NOW, anomalies: [{ clubName: 'X', delta: 1 }] },
    snapshotAt: NOW, publishedAt: NOW, updatedAt: NOW, updatedBy: 'admin-1',
    editorial: {},
  };
  assert.equal(validateJournalIssue(dirty).valid, false);
  const clean = sanitizeJournalIssue(dirty);
  const cleanText = JSON.stringify(clean);
  for (const forbidden of ['privado@exemplo.com', '+5511999999999', 'PYLQG28', '18-24', 'admin-1', '<c9>']) {
    assert.ok(!cleanText.includes(forbidden), forbidden);
  }
  assert.equal(clean.receipt.anomalies, undefined);
  assert.equal(validateJournalIssue(clean).valid, true);
});

test('edição antiga continua legível como schema 2', () => {
  const legacy = sanitizeJournalIssue({
    id: 'old-1', title: 'Edição antiga', subtitle: 'Resumo', intro: 'Abertura antiga.',
    periodStart: '2026-11-30', periodEnd: '2026-12-06', status: 'PUBLISHED',
    highlights: ['Destaque um'], slides: [{ title: 'Troféus', value: '100.000', description: 'Soma antiga.' }],
    heroBrawlerId: 16000000, publishedAt: '2026-12-07T12:00:00.000Z', updatedAt: '2026-12-07T12:00:00.000Z',
    updatedBy: 'admin-1',
  });
  assert.equal(legacy.schemaVersion, 2);
  assert.equal(legacy.receipt.legacy, true);
  assert.ok(chapterTypes(legacy).includes('legacy'));
  assert.equal(legacy.publishedAt, '2026-12-07T12:00:00.000Z');
  assert.ok(!JSON.stringify(legacy).includes('admin-1'));
  assert.equal(validateJournalIssue(legacy).valid, true);
});

test('editorial ordena, esconde, renomeia e troca a capa sem mudar valores', () => {
  const issue = buildWeeklyJournal(richStore(), roster, {
    ...PERIOD,
    editorial: {
      title: 'Título editorial', subtitle: 'Subtítulo editorial',
      periodStart: PERIOD.periodStart, periodEnd: PERIOD.periodEnd,
      heroBrawlerId: 16000003,
      chapterOrder: ['battles', 'cover'],
      hiddenChapterIds: ['mode'],
      customTitles: { battles: 'Ritmo da semana' },
      customDescriptions: { battles: 'Descrição editorial.' },
    },
  });
  assert.equal(issue.title, 'Título editorial');
  assert.equal(issue.heroBrawler.name, 'Spike');
  assert.equal(issue.chapters[0].type, 'battles');
  assert.equal(issue.chapters[0].title, 'Ritmo da semana');
  assert.equal(issue.chapters[0].value, 20);
  assert.equal(findChapter(issue, 'mode'), undefined);
});

test('temporada sem configuração é honesta e configurada gera edição de temporada', () => {
  const missing = getSeasonState({ settings: {} }, NOW);
  assert.equal(missing.available, false);
  assert.deepEqual(missing.missing, ['nome', 'início', 'fim']);
  assert.equal(buildSeasonJournal(richStore(), roster, { now: NOW }), null);

  const store = richStore();
  store.settings.season = { name: 'Arena Viva', start: '2026-12-07', end: '2026-12-13' };
  const state = getSeasonState(store, NOW);
  assert.equal(state.available, true);
  assert.equal(state.phase, 'finished');
  const issue = buildSeasonJournal(store, roster, { now: NOW });
  assert.equal(issue.type, 'season');
  assert.match(issue.title, /Arena Viva/);
  assert.equal(validateJournalIssue(sanitizeJournalIssue(issue)).valid, true);
});

test('pessoal: representante, baseline, nº 1, mapa, ritmo, posição e personalidade transparente', () => {
  const store = richStore();
  const me = store.members[9];
  me.joinedAt = '2026-01-10T12:00:00.000Z';
  me.battleHistory = Array.from({ length: 12 }, (_, i) => ({
    id: `mine-${i}`,
    battleTime: `202612${String(7 + (i % 6)).padStart(2, '0')}T${String(15 + (i % 3)).padStart(2, '0')}0000.000Z`,
    brawlerName: i % 2 ? 'Colt' : 'Shelly',
    mode: ['gemGrab', 'brawlBall', 'heist', 'knockout'][i % 4],
    map: i % 2 ? 'Hard Rock Mine' : 'Sneaky Fields',
    result: i % 3 ? 'victory' : 'defeat',
  }));
  const issue = buildPersonalJournal(me, { store, roster, now: NOW });
  assert.equal(issue.type, 'personal');
  for (const type of ['cover', 'representative', 'number', 'baseline', 'brawler-number-one', 'top-brawlers', 'mode', 'map', 'rhythm', 'collection', 'arsenal', 'position', 'personality', 'next-milestone', 'final-card']) {
    assert.ok(findChapter(issue, type), type);
  }
  assert.match(findChapter(issue, 'rhythm').description, /America\/Belem/);
  assert.match(findChapter(issue, 'personality').description, /Regra:/);
  assert.equal(findChapter(issue, 'position').value, 1);
  const text = JSON.stringify(issue);
  for (const forbidden of ['PYLQG28', '+5511999999999', '18-24', 'privado@exemplo.com']) {
    assert.ok(!text.includes(forbidden), forbidden);
  }
  assert.equal(validateJournalIssue(issue).valid, true);

  const thin = { ...me, battleHistory: me.battleHistory.slice(0, 4) };
  const thinIssue = buildPersonalJournal(thin, { store, roster, now: NOW });
  assert.equal(findChapter(thinIssue, 'map'), undefined);
  assert.equal(findChapter(thinIssue, 'rhythm'), undefined);
});

// ---------------------------------------------------------------------------
// Integração leve: servidor local com store semeado em diretório temporário.
// ---------------------------------------------------------------------------
let child; let base; let tempData;
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}
function cookieHeader(response) {
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  return cookies.map((cookie) => cookie.split(';')[0]).join('; ');
}
function csrfFrom(cookies) {
  const match = cookies.match(/sp_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-journal-'));
  const today = new Date();
  const day = (offset) => new Date(today.getTime() + offset * 86400000).toISOString();
  const members = Array.from({ length: 6 }, (_, i) => ({
    id: `member-${i}`, displayName: `Membro ${i}`, gameNickname: `Nick${i}`,
    playerTag: 'PYLQG28', phone: '+5511999999999', ageRange: '18-24',
    status: 'ACTIVE', joinedAt: day(-30),
    representedBrawlerName: 'Shelly', representedBrawlerKey: 'shelly',
    baselineTrophies: 9000 + i * 1000, baselineStatus: 'CAPTURED',
    currentTrophies: 10100 + i * 1000, currentTrophiesCapturedAt: day(-1),
    trophyHistory: [
      { trophies: 10000 + i * 1000, capturedAt: day(-8) },
      { trophies: 10100 + i * 1000, capturedAt: day(-1) },
    ],
    brawlers: [{ id: 16000000, name: 'Shelly', trophies: 900, power: 11, rank: 25, gadgets: [], starPowers: [], gears: [] }],
    battleHistory: [{ id: `b-${i}`, battleTime: day(-2), brawlerName: 'Shelly', mode: 'gemGrab', map: 'Hard Rock Mine', result: 'victory' }],
    publicProfileSettings: { public: true },
  }));
  const salt = 'journal-test-salt';
  const passwordHash = crypto.scryptSync('senha-de-teste', salt, 64).toString('hex');
  const store = {
    users: [{ id: 'user-member-0', name: 'Membro 0', username: 'membro0', role: 'MEMBER', roles: ['MEMBER'], memberId: 'member-0', permissions: ['member.self'], salt, passwordHash, disabled: false, createdAt: day(-30) }],
    applications: [], members, events: [], announcements: [],
    weeklyJournal: [{
      id: 'legacy-1', title: 'Edição antiga', subtitle: 'Resumo antigo', intro: 'Abertura antiga.',
      periodStart: day(-14).slice(0, 10), periodEnd: day(-8).slice(0, 10), status: 'PUBLISHED',
      highlights: ['Destaque antigo'], slides: [], heroBrawlerId: null,
      publishedAt: day(-7), updatedAt: day(-7),
    }],
    audit: [], privacyRequests: [], snapshots: [], messageLogs: [], accountRequests: [],
    memberExitArchive: [], clubs: [], clubExitArchive: [],
    settings: { recruitmentOpen: true, showNickname: true, showTag: false, showEvolution: true },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData,
      BRAWL_STARS_API_TOKEN: '', STAR_PARK_DISABLE_CATALOG_SYNC: '1',
      STAR_PARK_OWNER_USERNAME: 'owner-teste', STAR_PARK_OWNER_PASSWORD: 'senha-owner-teste',
      STAR_PARK_SESSION_SECRET: 'segredo-de-teste-journal',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i += 1) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch { /* sobe */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Servidor de teste não iniciou.');
});
after(async () => {
  if (child && !child.killed) child.kill('SIGTERM');
  if (tempData) await fs.rm(tempData, { recursive: true, force: true });
});

test('integração: versão 7.2.0, allowlist do replay e textos sem provedor', async () => {
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.appVersion, '7.2.1');
  const serverSource = await fs.readFile(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.ok(serverSource.includes("'/journal-replay.js'"));
  assert.ok(serverSource.includes("'/journal-replay.css'"));
  assert.ok(!serverSource.includes('Render'));
});

test('integração: só edição antiga gera Jornal novo ao vivo e arquivo mantém a antiga', async () => {
  const data = await (await fetch(`${base}/api/public/journal`)).json();
  assert.equal(data.generated, true);
  assert.equal(data.issue.schemaVersion, 2);
  assert.equal(data.issue.status, 'GENERATED');
  assert.ok(data.issue.chapters.length >= 5);
  assert.equal(data.archive.length, 1);
  assert.equal(data.archive[0].id, 'legacy-1');
  assert.equal(data.season.available, false);
  const text = JSON.stringify(data);
  for (const forbidden of ['+5511999999999', 'PYLQG28', '18-24']) assert.ok(!text.includes(forbidden), forbidden);

  const legacy = await (await fetch(`${base}/api/public/journal?id=legacy-1`)).json();
  assert.equal(legacy.issue.schemaVersion, 2);
  assert.equal(legacy.issue.receipt.legacy, true);
  const missing = await fetch(`${base}/api/public/journal?id=nao-existe`);
  assert.equal(missing.status, 404);
});

test('integração: pessoal exige login de membro e não vaza dados privados', async () => {
  const anonymous = await fetch(`${base}/api/member/journal`);
  assert.equal(anonymous.status, 401);
  const login = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: 'membro0', password: 'senha-de-teste' }),
  });
  assert.equal(login.status, 200);
  const cookies = cookieHeader(login);
  const data = await (await fetch(`${base}/api/member/journal`, { headers: { cookie: cookies } })).json();
  assert.equal(data.personal.type, 'personal');
  assert.ok(data.personal.chapters.length >= 5);
  const text = JSON.stringify(data);
  for (const forbidden of ['+5511999999999', 'PYLQG28', '18-24']) assert.ok(!text.includes(forbidden), forbidden);
});

test('integração: admin reconstrói snapshot, ignora capítulos do cliente e congela ao publicar', async () => {
  const login = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: 'owner-teste', password: 'senha-owner-teste' }),
  });
  assert.equal(login.status, 200);
  const cookies = cookieHeader(login);
  const headers = { 'content-type': 'application/json', cookie: cookies, 'x-csrf-token': csrfFrom(cookies) };

  const admin = await (await fetch(`${base}/api/admin/journal`, { headers: { cookie: cookies } })).json();
  assert.equal(admin.suggested.schemaVersion, 2);
  assert.ok(admin.suggested.chapters.length >= 5);
  assert.equal(admin.items[0].id, 'legacy-1');
  assert.equal(admin.season.available, false);

  const barLine = await fetch(`${base}/api/admin/journal`, {
    method: 'POST', headers,
    body: JSON.stringify({ status: 'DRAFT', editorial: { title: 'Título | 999 | inventado' } }),
  });
  assert.equal(barLine.status, 400);

  const draftResponse = await fetch(`${base}/api/admin/journal`, {
    method: 'POST', headers,
    body: JSON.stringify({
      status: 'DRAFT',
      chapters: [{ id: 'fake', type: 'cover', title: 'Valor inventado', value: 999999999 }],
      slides: [{ title: 'Inventado', value: '999', description: 'Não pode entrar.' }],
      editorial: {
        title: 'Edição de teste', subtitle: 'Snapshot reconstruído no servidor',
        hiddenChapterIds: ['mode'],
        customTitles: { battles: 'Ritmo editorial' },
      },
    }),
  });
  assert.equal(draftResponse.status, 200);
  const draft = await draftResponse.json();
  assert.equal(draft.issue.status, 'DRAFT');
  assert.equal(draft.issue.soundtrack, null); // edição sem música continua válida
  assert.equal(draft.issue.publishedAt, null);
  assert.ok(draft.issue.snapshotAt);
  assert.ok(!JSON.stringify(draft.issue).includes('999999999'));
  assert.ok(!JSON.stringify(draft.issue).includes('Valor inventado'));
  assert.equal(draft.issue.chapters.find((c) => c.type === 'mode'), undefined);
  assert.equal(draft.issue.chapters.find((c) => c.type === 'battles').title, 'Ritmo editorial');

  const publishResponse = await fetch(`${base}/api/admin/journal`, {
    method: 'POST', headers,
    body: JSON.stringify({ id: draft.issue.id, status: 'PUBLISHED', editorial: { title: 'Edição de teste publicada' } }),
  });
  assert.equal(publishResponse.status, 200);
  const published = await publishResponse.json();
  assert.equal(published.issue.status, 'PUBLISHED');
  assert.ok(published.issue.publishedAt);
  assert.equal(published.issue.snapshotAt, published.issue.publishedAt);

  const publicData = await (await fetch(`${base}/api/public/journal`)).json();
  assert.equal(publicData.generated, false);
  assert.equal(publicData.issue.id, draft.issue.id);
  assert.equal(publicData.issue.title, 'Edição de teste publicada');
  assert.equal(publicData.archive.length, 2);

  // Payload em formato de edição inteira (editor do replay): só metadados
  // editoriais são aproveitados, valores dos capítulos são reconstruídos.
  const shapedResponse = await fetch(`${base}/api/admin/journal`, {
    method: 'POST', headers,
    body: JSON.stringify({
      title: 'Edição do editor', subtitle: 'Via capítulos ligados e desligados',
      heroBrawler: { name: 'Colt' },
      editorial: { status: 'draft' },
      chapters: [
        { id: 'battles', type: 'battles', title: 'Ritmo do editor', description: 'Descrição do editor.', value: 424242, enabled: true },
        { id: 'mode', type: 'mode', title: 'Modo', enabled: false },
        { id: 'cover', type: 'cover', title: 'Capa do editor', enabled: true },
      ],
    }),
  });
  assert.equal(shapedResponse.status, 200);
  const shaped = await shapedResponse.json();
  assert.equal(shaped.issue.status, 'DRAFT');
  assert.equal(shaped.issue.heroBrawler.name, 'Colt');
  assert.equal(shaped.issue.chapters[0].type, 'battles');
  assert.equal(shaped.issue.chapters[0].title, 'Ritmo do editor');
  assert.notEqual(shaped.issue.chapters[0].value, 424242);
  assert.equal(shaped.issue.chapters.find((c) => c.type === 'mode'), undefined);

  const persisted = JSON.parse(await fs.readFile(path.join(tempData, 'store.json'), 'utf8'));
  assert.ok(Array.isArray(persisted.settings.journalIssues));
  assert.ok(persisted.settings.journalIssues.some((issue) => issue.id === draft.issue.id && issue.status === 'PUBLISHED'));
});
