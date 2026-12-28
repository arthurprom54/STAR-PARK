import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHouseAnalytics } from '../lib/house-analytics.mjs';

// 7.7.1 — Analítica pública concentrando Ranking/Duelo/Estatísticas.
// Precisão verificável: reconciliação entre telas e períodos, sem dupla
// contagem, ausente nunca vira zero, payload sem dado privado.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-12-27T15:00:00.000Z'); // 12:00 em Belém
const battle = (battleTime, o = {}) => ({ id: `${battleTime}-${o.mode || 'gemGrab'}`, battleTime, brawlerName: 'Piper', mode: 'gemGrab', type: 'ranked', map: 'Mapa', result: 'victory', rank: null, trophyChange: 8, ...o });
const member = (id, name, battles, o = {}) => ({ id, displayName: name, status: 'ACTIVE', representedBrawlerName: 'Piper', currentTrophies: 30000, baselineTrophies: 29000, apiSyncStatus: 'OK', battleHistory: battles, trophyHistory: [], brawlers: [{ name: 'Piper', trophies: 500, power: 11, gadgets: [{}], starPowers: [{}], gears: [] }], playerStats: { highestTrophies: 31000, experienceLevel: 100, victories3v3: 1000, victoriesSolo: 200, victoriesDuo: 300, brawlerCount: 1 }, battleUsage: { totalObserved: 10, wins: 6, losses: 3, draws: 1, brawlers: { Piper: 10 }, modes: { gemGrab: 10 } }, phone: '5591999999999', playerTag: '#PYLQG', ...o });

function fixture() {
  return [
    member('m1', 'Ana Fictícia', [
      battle('20261227T140000.000Z', { trophyChange: 8 }),
      battle('20261226T140000.000Z', { trophyChange: -5, result: 'defeat', mode: 'brawlBall' }),
      battle('20261220T140000.000Z', { trophyChange: 4, result: 'draw', mode: 'heist' }),
    ]),
    member('m2', 'Beto Fictício', [
      battle('20261227T140000.000Z', { trophyChange: 6, brawlerName: 'Colt' }), // mesma partida da Ana
      battle('20261227T150000.000Z', { trophyChange: null, result: 'defeat', mode: 'heist' }),
    ], { currentTrophies: 20000, baselineTrophies: 21000 }),
  ];
}

test('reconciliação: grupo = soma dos dias = ganhou-perdeu, em todos os períodos', () => {
  for (const period of ['7', '30', 'all']) {
    const d = buildHouseAnalytics(fixture(), { period, now: NOW });
    assert.equal(d.group.decided, d.group.wins + d.group.losses, period);
    assert.equal(d.group.battles, d.group.wins + d.group.losses + d.group.draws + d.group.placements + d.group.unknown, period);
    assert.equal(d.group.net, d.group.gained - d.group.lost, period);
    assert.equal(d.daily.days.reduce((s, x) => s + x.net, 0), d.group.net, period);
    assert.equal(d.daily.days.reduce((s, x) => s + x.battles, 0), d.group.battles, period);
    assert.equal(d.daily.days.reduce((s, x) => s + x.gained, 0), d.group.gained, period);
    assert.equal(d.daily.days.reduce((s, x) => s + x.lost, 0), d.group.lost, period);
    assert.equal(d.modes.reduce((s, x) => s + x.battles, 0), d.group.battles, period);
    assert.equal(d.brawlersUsed.reduce((s, x) => s + x.battles, 0), d.group.participations, period);
    assert.equal(d.sample.uniqueBattles, d.group.battles, period);
    assert.equal(d.sample.participations, d.group.participations, period);
  }
  const d7 = buildHouseAnalytics(fixture(), { period: '7', now: NOW });
  assert.equal(d7.group.battles, 3); // compartilhada conta 1; 20/12 fora dos 7 dias
  assert.equal(d7.group.participations, 4);
  assert.equal(d7.group.sharedBattles, 1);
  assert.equal(d7.group.gained, 14); assert.equal(d7.group.lost, 5); assert.equal(d7.group.net, 9);
  assert.equal(d7.group.missingTrophyChange, 1);
});

test('totais de Estatísticas migrados, com cobertura honesta e ausente sem zero falso', () => {
  const d = buildHouseAnalytics(fixture(), { period: '7', now: NOW });
  assert.equal(d.houseTotals.totalTrophies, 50000);
  assert.equal(d.houseTotals.averageTrophies, 25000);
  assert.equal(d.houseTotals.highestProfileTrophies, 31000);
  assert.equal(d.houseTotals.officialVictories.total, 3000);
  assert.equal(d.houseTotals.officialVictories.victories3v3, 2000);
  assert.equal(d.houseTotals.officialVictories.total,
    d.houseTotals.officialVictories.victories3v3 + d.houseTotals.officialVictories.victoriesSolo + d.houseTotals.officialVictories.victoriesDuo);
  assert.equal(d.houseTotals.cumulativeObserved.totalObserved, 5); // 7.7.5: participações reais do arquivo, não contador battleUsage
  assert.equal(d.houseTotals.cumulativeObserved.decided, 4);
  assert.equal(d.houseTotals.mostUsedCumulative.name, 'Piper');
  assert.equal(d.houseTotals.mostTrophyBrawler.trophies, 1000);
  // Perfil faltando: soma da House inteira vira null, cobertura aparece.
  const partial = buildHouseAnalytics([fixture()[0], member('m3', 'Sem Dados', [], { currentTrophies: null, playerStats: null, battleUsage: null })], { period: '7', now: NOW });
  assert.equal(partial.houseTotals.totalTrophies, null);
  assert.equal(partial.houseTotals.validTrophyProfiles, 1);
  assert.equal(partial.houseTotals.officialVictories.total, null);
  assert.equal(partial.houseTotals.officialVictories.profilesComplete, 1);
  assert.equal(partial.houseTotals.averageTrophies, 30000); // média só dos perfis válidos
});

test('ranking evolução desde a entrada e duelo com categorias antigas', () => {
  const d = buildHouseAnalytics(fixture(), { period: '7', now: NOW, duelA: 'm1', duelB: 'm2' });
  assert.deepEqual(d.rankings.evolutionSinceEntry.map((e) => [e.displayName, e.value]),
    [['Ana Fictícia', 1000], ['Beto Fictício', -1000]]);
  const ids = d.duel.categories.map((c) => c.id);
  for (const id of ['trophies', 'evolutionSinceEntry', 'highest', 'officialVictories', 'experience', 'winRate']) assert.ok(ids.includes(id), id);
  assert.equal(d.duel.scoreA + d.duel.scoreB + d.duel.ties,
    d.duel.categories.filter((c) => c.winner).length);
});

test('payload público sem telefone, tag ou campo privado', () => {
  const raw = JSON.stringify(buildHouseAnalytics(fixture(), { period: 'all', now: NOW, duelA: 'm1', duelB: 'm2' }));
  assert.ok(!raw.includes('5591999999999'));
  assert.ok(!raw.includes('PYLQG'));
  assert.ok(!raw.includes('phone'));
  assert.ok(!raw.includes('playerTag'));
});

test('navegação: analítica pública, áreas antigas removidas, atalhos redirecionam', async () => {
  const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const sp7 = await fs.readFile(path.join(ROOT, 'public/starpark-7.js'), 'utf8');
  const server = await fs.readFile(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.ok(html.includes('data-page="analytics"'));
  assert.ok(html.includes('id="page-analytics"'));
  assert.ok(!html.includes('id="page-rankings"'));
  assert.ok(!html.includes('id="page-statistics"'));
  assert.ok(!html.includes('data-page="member-analytics"'));
  assert.ok(!sp7.includes("addNav('publicNav','Duelo de perfis'"));
  assert.ok(!sp7.includes("addPage('compare'"));
  assert.ok(app.includes("rankings:'rankings'") && app.includes("compare:'duelo'"));
  assert.ok(app.includes('/api/public/analytics'));
  assert.ok(server.includes("url.pathname==='/api/public/analytics'"));
  assert.ok(app.includes('Totais da House'));
  assert.ok(app.includes('evolutionSinceEntry'));
});
