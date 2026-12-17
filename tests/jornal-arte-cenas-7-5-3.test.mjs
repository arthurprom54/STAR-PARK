import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWeeklyJournal, buildPersonalJournal, sanitizeJournalIssue,
  validateJournalIssue, applyJournalEditorial,
} from '../lib/journal-metrics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = '2026-12-14T12:00:00.000Z';
const PERIOD = { periodStart: '2026-12-07', periodEnd: '2026-12-13', now: NOW };
const roster = [
  { id: 16000000, key: 'shelly', name: 'Shelly', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000000.png', imageUrl: 'https://cdn.brawlify.com/brawlers/borderless/16000000.png', imageUrl2: 'https://example.com/shelly-portrait.png', imageUrl3: 'https://example.com/shelly-icon.png' },
  { id: 16000001, key: 'colt', name: 'Colt', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000001.png', imageUrl: 'https://cdn.brawlify.com/brawlers/borderless/16000001.png', imageUrl2: 'https://example.com/colt-portrait.png', imageUrl3: 'https://example.com/colt-icon.png' },
  { id: 16000002, key: 'bull', name: 'Bull', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000002.png', imageUrl: null },
  { id: 16000003, key: 'spike', name: 'Spike', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000003.png', imageUrl: null },
];

function member(index, overrides = {}) {
  const start = 10000 + index * 1000;
  const gain = (index + 1) * 10;
  return {
    id: `member-${index}`, displayName: `Membro ${index}`, gameNickname: `Nick${index}`,
    playerTag: 'PYLQG28', status: 'ACTIVE', joinedAt: '2026-01-10T12:00:00.000Z',
    representedBrawlerId: roster[index % roster.length].id,
    representedBrawlerKey: roster[index % roster.length].key,
    representedBrawlerName: roster[index % roster.length].name,
    baselineTrophies: start - 500, baselineCapturedAt: '2026-01-10T12:00:00.000Z', baselineStatus: 'CAPTURED',
    currentTrophies: start + gain, currentTrophiesCapturedAt: '2026-12-13T20:00:00.000Z',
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

function richStore() {
  const members = Array.from({ length: 10 }, (_, i) => member(i));
  members[members.length - 1].joinedAt = '2026-12-10T12:00:00.000Z';
  return {
    members, applications: [],
    clubs: [{ id: 'club-1', name: 'Clube Bom', type: 'open', trophies: 101000, trophyHistory: [
      { trophies: 100000, capturedAt: '2026-12-06T20:00:00.000Z' },
      { trophies: 101000, capturedAt: '2026-12-13T20:00:00.000Z' }] }],
    events: [{ id: 'ev-1', title: 'Treino da House', date: '2026-12-20', time: '19:30', type: 'Treino', description: 'Encontro semanal.', status: 'PUBLISHED', registrations: ['member-0'] }],
    settings: { collectiveGoals: [{ id: 'goal-1', title: 'Chegar a 200 mil troféus', description: '', metric: 'trophies', target: 200000, status: 'ACTIVE', createdAt: '2026-12-01T00:00:00.000Z' }] },
    weeklyJournal: [],
  };
}

const find = (issue, type) => issue.chapters.find((c) => c.type === type);
const artKey = (c) => `${c.brawler?.name || '-'}|${c.art?.pose || '-'}|${c.art?.placement || '-'}`;

test('7.5.3 semanal distribui arte por cena e capa só volta no fechamento', () => {
  const issue = buildWeeklyJournal(richStore(), roster, PERIOD);
  assert.equal(validateJournalIssue(issue).valid, true);
  assert.equal(find(issue, 'cover').brawler.name, issue.heroBrawler.name);
  assert.equal(find(issue, 'cover').art.pose, 'model');
  assert.equal(find(issue, 'final-card').brawler.name, issue.heroBrawler.name);
  assert.equal(find(issue, 'final-card').art.pose, 'model');
  for (const type of ['house-numbers', 'house-growth', 'top-growth', 'top-brawlers', 'mode', 'battles', 'club-movement', 'goal', 'next-event']) {
    assert.notEqual(find(issue, type).brawler.name, issue.heroBrawler.name, `${type} não repete o Brawler da capa`);
  }
  assert.equal(find(issue, 'member-spotlight').brawler.name, 'Colt');
  assert.match(find(issue, 'member-spotlight').art.reason, /maior evolução/);
  assert.ok(find(issue, 'brawler-spotlight').brawler);
  assert.equal(find(issue, 'new-members').brawler.name, 'Colt');
  for (const chapter of issue.chapters) {
    assert.ok(chapter.art?.pose, chapter.type);
    assert.ok(chapter.art?.placement, chapter.type);
    assert.ok(chapter.art?.reason, chapter.type);
  }
  for (let i = 1; i < issue.chapters.length; i += 1) {
    assert.notEqual(artKey(issue.chapters[i]), artKey(issue.chapters[i - 1]), `vizinhos ${i - 1}/${i}`);
  }
  const again = buildWeeklyJournal(richStore(), roster, PERIOD);
  assert.deepEqual(again.chapters.map(artKey), issue.chapters.map(artKey), 'seleção determinística');
});

test('7.5.3 trocar a capa sincroniza capa e fechamento sem invadir as outras cenas', () => {
  const issue = buildWeeklyJournal(richStore(), roster, PERIOD);
  const before = find(issue, 'house-numbers').brawler.name;
  const edited = applyJournalEditorial(issue, { heroBrawlerId: 16000003 }, roster);
  assert.equal(find(edited, 'cover').brawler.name, 'Spike');
  assert.equal(find(edited, 'final-card').brawler.name, 'Spike');
  assert.equal(find(edited, 'house-numbers').brawler.name, before);
});

test('7.5.3 Meu Replay alterna representante, número um e coleção, sempre corpo inteiro', () => {
  const store = richStore();
  const issue = buildPersonalJournal(store.members[9], { store, roster, now: NOW });
  assert.equal(validateJournalIssue(issue).valid, true);
  assert.equal(find(issue, 'cover').brawler.name, 'Colt');
  assert.equal(find(issue, 'cover').art.pose, 'model');
  assert.equal(find(issue, 'representative').brawler.name, 'Colt');
  assert.equal(find(issue, 'representative').art.pose, 'model');
  assert.equal(find(issue, 'brawler-number-one').brawler.name, 'Shelly');
  assert.equal(find(issue, 'final-card').brawler.name, 'Colt');
  assert.equal(find(issue, 'final-card').art.pose, 'model');
  for (let i = 1; i < issue.chapters.length; i += 1) {
    assert.notEqual(artKey(issue.chapters[i]), artKey(issue.chapters[i - 1]), `vizinhos ${i - 1}/${i}`);
  }
});

test('7.5.3 edição antiga sem metadado de arte continua válida com corpo inteiro atrás', () => {
  const issue = buildWeeklyJournal(richStore(), roster, PERIOD);
  const old = JSON.parse(JSON.stringify(issue));
  for (const chapter of old.chapters) delete chapter.art;
  const restored = sanitizeJournalIssue(old);
  assert.equal(validateJournalIssue(restored).valid, true);
  assert.equal(find(restored, 'cover').art.pose, 'model');
  assert.equal(find(restored, 'final-card').art.pose, 'model');
  assert.deepEqual([...new Set(restored.chapters.map((c) => c.art.pose))], ['model']);
});

test('7.5.3 frontend usa fontes por pose, sem hero genérico, e editor explica a distribuição', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public/journal-replay.js'), 'utf8');
  assert.match(js, /ART_POSE_ORDER/);
  assert.match(js, /model: \['modelImageUrl', 'imageUrl2', 'imageUrl', 'hub', 'imageUrl3'\]/);
  assert.match(js, /portrait: \['imageUrl2', 'hub', 'imageUrl', 'modelImageUrl', 'imageUrl3'\]/);
  assert.match(js, /bordered: \['imageUrl', 'imageUrl3', 'imageUrl2', 'hub', 'modelImageUrl'\]/);
  assert.match(js, /icon: \['imageUrl3', 'imageUrl', 'imageUrl2', 'hub', 'modelImageUrl'\]/);
  assert.match(js, /data-art-brawler/);
  assert.match(js, /volta só no fechamento/);
  assert.match(js, /Arte desta cena:/);
});

test('7.5.3 enquadramento vertical centraliza a arte inteira e recibo não espreme rótulos', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/journal-replay.css'), 'utf8');
  assert.match(css, /\.ar-scene\{position:absolute;inset:0;height:100%/);
  assert.match(css, /\.ar-art-box \.ar-hero-img\{width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;object-position:center\}/);
  assert.match(css, /\.ar-portrait-img\{width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;object-position:center\}/);
  assert.match(css, /not\(\.is-revealed\) \.ar-portrait-img\{opacity:\.86/);
  assert.match(css, /\.ar-receipt-lines li\{grid-template-columns:minmax\(0,1\.15fr\) minmax\(0,\.85fr\)/);
  assert.match(css, /\.ar-receipt-lines b\{overflow-wrap:anywhere/);
});

test('7.5.3 versão consistente', () => {
  for (const file of ['package.json', 'server.mjs', 'public/index.html', 'public/sw.js', 'public/starpark-7.js', 'README.md']) {
    assert.match(fs.readFileSync(path.join(ROOT, file), 'utf8'), /7\.5\.4/, file);
  }
});
