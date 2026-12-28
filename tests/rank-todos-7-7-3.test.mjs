import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHouseAnalytics } from '../lib/house-analytics.mjs';

// 7.7.5 — Rankings com todos: nenhum membro ativo e nenhum Brawler do
// catálogo some por corte de 10 ou por falta de dado no período.
// Todos os dados deste teste são fictícios.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-12-27T15:00:00.000Z'); // 27/12/2026 12:00 America/Belem

const CATALOG = Array.from({ length: 111 }, (_, i) => `Brawler ${String(i + 1).padStart(3, '0')}`);

function battle(memberId, battleTime, overrides = {}) {
  return {
    id: `${memberId}-${battleTime}-${overrides.mode || 'gemGrab'}-${overrides.brawlerName || 'Brawler 001'}`,
    memberId, battleTime, brawlerName: 'Brawler 001', mode: 'gemGrab', type: 'ranked',
    map: 'Mapa Teste', result: 'victory', rank: null, trophyChange: 8,
    ...overrides,
  };
}

// 38 membros ativos: os 15 primeiros jogaram no período, o resto não.
// Dois empatados no topo de troféus para provar posição compartilhada.
function members38() {
  return Array.from({ length: 38 }, (_, i) => {
    const id = `m${i + 1}`;
    const played = i < 15;
    const battles = played
      ? Array.from({ length: 12 }, (_, j) => battle(id, `2026122${j % 7}T1${j % 10}0000.000Z`, {
        mode: `mode${j}`, brawlerName: CATALOG[(i + j) % 20],
        result: j < 7 ? 'victory' : 'defeat', trophyChange: j < 7 ? 8 : -5,
      }))
      : [];
    return {
      id, displayName: `Membro ${String(i + 1).padStart(2, '0')}`, status: 'ACTIVE',
      representedBrawlerName: CATALOG[i % 111],
      currentTrophies: i < 2 ? 90000 : 80000 - i * 100,
      baselineTrophies: i === 37 ? null : 70000,
      apiSyncStatus: 'OK', battleHistory: battles,
      trophyHistory: played ? [{ trophies: 79000, capturedAt: '2026-12-19T15:00:00.000Z' }] : [],
      brawlers: i === 36 ? [] : [{ name: 'Brawler 001', trophies: 1000 }],
      playerStats: { brawlerCount: i === 36 ? null : 50, victories3v3: 1, victoriesSolo: 1, victoriesDuo: 1, experienceLevel: 100 },
      battleUsage: { totalObserved: battles.length, wins: 7, losses: 5, draws: 0, brawlers: played ? { 'Brawler 001': 3 } : {}, modes: played ? { gemGrab: 3 } : {} },
    };
  });
}

const RANKING_KEYS = ['trophies', 'evolution7', 'evolution30', 'evolutionSinceEntry', 'winRate', 'mostPlayed', 'collection', 'weekGain'];

test('todos os 38 membros ativos aparecem em cada ranking, sem corte de 10', () => {
  const data = buildHouseAnalytics(members38(), { period: '30', now: NOW, brawlerCatalog: CATALOG });
  assert.equal(data.rankings.totalMembers, 38);
  for (const key of RANKING_KEYS) {
    const rows = data.rankings[key];
    assert.equal(rows.length, 38, `${key} deveria ter 38, tem ${rows.length}`);
    assert.equal(new Set(rows.map((r) => r.id)).size, 38, `${key} com membro repetido ou faltando`);
    // Ordenados primeiro, sem dados depois — ninguém some.
    const firstUnranked = rows.findIndex((r) => !r.ranked);
    if (firstUnranked >= 0) {
      assert.ok(rows.slice(firstUnranked).every((r) => !r.ranked), `${key}: sem dados fora do fim`);
      for (const r of rows.slice(firstUnranked)) {
        assert.equal(r.position, null, `${key}: sem dados com posição inventada`);
        assert.ok(r.value === null || (key === 'mostPlayed' && r.value === 0), `${key}: sem dados com valor inventado`);
        assert.ok(r.note, `${key}: sem dados sem marcação honesta`);
      }
    }
    // Posições dos ordenados são reproduzíveis e respeitam empate.
    const ranked = rows.filter((r) => r.ranked);
    for (let i = 1; i < ranked.length; i += 1) {
      assert.ok(ranked[i - 1].value >= ranked[i].value, `${key} fora de ordem`);
      if (ranked[i - 1].value === ranked[i].value) {
        assert.equal(ranked[i].position, ranked[i - 1].position, `${key}: empate com posições diferentes`);
      } else {
        assert.ok(ranked[i].position > ranked[i - 1].position, `${key}: posição não avança`);
      }
    }
  }
  // Empate no topo de troféus: os dois em 1º, o próximo em 3º.
  assert.deepEqual(data.rankings.trophies.slice(0, 3).map((r) => r.position), [1, 1, 3]);
  // Quem não jogou aparece marcado, não some.
  const semPartidas = data.rankings.weekGain.filter((r) => !r.ranked);
  assert.equal(semPartidas.length, 23);
  assert.ok(semPartidas.every((r) => r.note === 'sem partidas na semana'));
  const taxa = data.rankings.winRate.filter((r) => !r.ranked);
  assert.equal(taxa.length, 23);
  assert.ok(taxa.every((r) => /sem partidas decididas|amostra insuficiente/.test(r.note)));
  // Mais jogou: 0 partidas é dado real no fim, sem posição (7.7.5).
  assert.equal(data.rankings.mostPlayed.at(-1).value, 0);
  assert.equal(data.rankings.mostPlayed.at(-1).ranked, false);
  assert.equal(data.rankings.mostPlayed.at(-1).position, null);
});

test('todos os 111 Brawlers do catálogo aparecem, sem corte', () => {
  const data = buildHouseAnalytics(members38(), { period: '30', now: NOW, brawlerCatalog: CATALOG });
  assert.equal(data.brawlerCatalogTotal, 111);
  assert.equal(data.brawlersUsed.length, 111);
  assert.equal(new Set(data.brawlersUsed.map((r) => r.name)).size, 111);
  const zero = data.brawlersUsed.filter((r) => r.battles === 0);
  assert.ok(zero.length > 0);
  assert.ok(zero.every((r) => r.note === 'sem partidas no período' && r.position === null));
  assert.ok(data.brawlersUsed.slice(0, 111 - zero.length).every((r) => r.battles > 0 && r.position >= 1));
  // Acumulados também sem corte de 10.
  assert.equal(data.houseTotals.usageCumulative.length, 111);
  assert.ok(data.houseTotals.usageCumulative.filter((r) => r.count === 0).every((r) => r.note));
});

test('tela mostra contagem conferindo e lista rolável, sem corte no front', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.ok(!/function haBrawlerBars[\s\S]{0,200}slice\(0, 6\)/.test(app), 'Brawlers ainda cortados em 6 na tela');
  assert.ok(app.includes('ha-hbars-scroll'), 'lista de Brawlers sem rolagem própria');
  assert.ok(app.includes('membros ativos · '), 'contagem de membros não aparece no ranking');
  assert.ok(app.includes('Brawlers do catálogo'), 'contagem de Brawlers não aparece');
  const css = await fs.readFile(path.join(ROOT, 'public/styles.css'), 'utf8');
  assert.ok(css.includes('.ha-hbars-scroll'), 'CSS da lista rolável faltando');
  const server = await fs.readFile(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.ok(server.includes('brawlerCatalog: roster.map'), 'servidor não passa o catálogo para a Analítica');
});
