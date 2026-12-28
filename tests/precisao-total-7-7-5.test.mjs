import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHouseAnalytics, parseBattleTime } from '../lib/house-analytics.mjs';
import { battleTupleKey, archiveSummary } from '../lib/battle-archive.mjs';

// 7.7.5 — auditoria total de precisão: reconciliação que quebra se
// qualquer total divergir, ausente nunca vira zero falso.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-12-28T15:00:00.000Z');
const battle = (battleTime, o = {}) => ({ battleTime, brawlerName: 'Piper', mode: 'gemGrab', type: 'ranked', map: 'Mapa', result: 'victory', rank: null, trophyChange: 8, ...o });
const member = (id, name, battles, o = {}) => ({ id, displayName: name, status: 'ACTIVE', representedBrawlerName: 'Piper', currentTrophies: 30000, baselineTrophies: 29000, apiSyncStatus: 'OK', battleHistory: battles, trophyHistory: [], brawlers: [{ name: 'Piper', trophies: 500, power: 11, gadgets: [], starPowers: [], gears: [] }], playerStats: { highestTrophies: 31000, experienceLevel: 100, victories3v3: 10, victoriesSolo: 2, victoriesDuo: 3, brawlerCount: 1 }, ...o });

test('reconciliação total: grupo = dias = modos, participações = Brawlers = heatmap, acumulado = arquivo', () => {
  const members = [
    member('m1', 'Ana', [battle('20261228T140000.000Z'), battle('20261227T140000.000Z', { result: 'defeat', trophyChange: -5, mode: 'heist', brawlerName: 'Colt' })]),
    member('m2', 'Beto', [battle('20261228T140000.000Z', { trophyChange: 6, brawlerName: 'Colt' })], { currentTrophies: 20000 }),
  ];
  for (const period of ['7', '30', 'all']) {
    const d = buildHouseAnalytics(members, { period, now: NOW, brawlerCatalog: ['Piper', 'Colt', 'Shelly'] });
    assert.equal(d.daily.days.reduce((s, x) => s + x.battles, 0), d.group.battles, period);
    assert.equal(d.daily.days.reduce((s, x) => s + x.net, 0), d.group.net, period);
    assert.equal(d.modes.reduce((s, x) => s + x.battles, 0), d.group.battles, period);
    assert.equal(d.brawlersUsed.reduce((s, x) => s + x.battles, 0), d.group.participations, period);
    assert.equal(d.rhythm.heatmap.rows.reduce((s, r) => s + r.cells.reduce((a, b) => a + b, 0), 0), d.group.participations, period);
    assert.equal(d.rankings.mostLost.filter((r) => r.ranked).reduce((s, r) => s + r.value, 0), d.group.lost, period);
  }
  const all = buildHouseAnalytics(members, { period: 'all', now: NOW });
  assert.equal(all.houseTotals.cumulativeObserved.totalObserved, 3);
  assert.equal(all.houseTotals.cumulativeObserved.wins + all.houseTotals.cumulativeObserved.losses + all.houseTotals.cumulativeObserved.draws, 3);
  assert.equal(all.houseTotals.usageCumulative.reduce((s, x) => s + x.count, 0), 3);
});

test('ausente nunca vira zero: coleção, recorde, saldo incompleto, oculto fora', () => {
  const d = buildHouseAnalytics([
    member('m1', 'Ana', [battle('20261228T140000.000Z', { trophyChange: null })]),
    member('m2', 'Novo', [], { brawlers: [], playerStats: null, currentTrophies: null }),
    member('m3', 'Oculto', [battle('20261228T140000.000Z')], { hiddenAt: '2026-12-01' }),
    member('m4', 'Privado', [], { publicProfileSettings: { public: false } }),
  ], { period: '7', now: NOW, duelA: 'm1', duelB: 'm2' });
  assert.equal(d.group.totalMembers, 2);
  assert.equal(d.collection.membersWithData, 1);
  assert.equal(d.rankings.collection.find((r) => r.id === 'm2').ranked, false);
  assert.equal(d.houseTotals.highestProfileTrophies, null);
  assert.equal(d.rankings.weekGain.find((r) => r.id === 'm1').ranked, false);
  assert.equal(d.duel.categories.find((c) => c.id === 'net').winner, null);
});

test('tempo exato: futura fora, data inválida fora, >400 dias reconcilia', () => {
  assert.equal(parseBattleTime('20260230T120000.000Z'), null);
  const d = buildHouseAnalytics([member('m1', 'Ana', [
    battle('20250101T140000.000Z', { trophyChange: 10 }),
    battle('20261228T140000.000Z', { trophyChange: 5 }),
    battle('20261228T230000.000Z', { trophyChange: 99 }), // futura
  ])], { period: 'all', now: NOW });
  assert.equal(d.group.battles, 2);
  assert.equal(d.group.net, 15);
  assert.equal(d.daily.days.reduce((s, x) => s + x.net, 0), 15);
  assert.equal(d.daily.days.at(-1).day, '2026-12-28');
  assert.equal(d.sample.excludedFuture, 1);
});

test('arquivo: chave sem ambiguidade e resumo só de tuplas válidas', () => {
  const a = battleTupleKey({ battleTime: '20261228T140000.000Z', brawlerName: 'A|B', mode: 'm', type: 't', map: 'x', result: 'victory', rank: null, trophyChange: 1 });
  const b = battleTupleKey({ battleTime: '20261228T140000.000Z', brawlerName: 'A', mode: 'B|m', type: 't', map: 'x', result: 'victory', rank: null, trophyChange: 1 });
  assert.notEqual(a, b);
  const summary = archiveSummary([{ memberId: 'm1', count: 999, battles: [ [1766930400, 'Piper', 'gemGrab', 'ranked', 'Mapa', 'victory', null, 8], ['lixo']] }, null, { battles: [] }]);
  assert.equal(summary.totalBattles, 1);
});

test('cliente/servidor: evento, capitão, temporada e proteções presentes', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const season = await fs.readFile(path.join(ROOT, 'public/starpark-7.js'), 'utf8');
  const server = await fs.readFile(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.match(app, /registrationsCount/);
  assert.match(season, /7 dias/);
  assert.match(server, /battleArchiveIncomplete/);
  assert.match(server, /protectedCollections/);
});
