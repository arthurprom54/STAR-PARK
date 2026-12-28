// 7.7.5 — Arquivo permanente de partidas (sem teto de 100) +
// ranking de quem mais perdeu troféu (perda bruta, todos os ativos).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archiveBattles, archivedBattlesForMember, archiveSummary,
  migrateMemberBattles, estimateArchiveCost, dailyAggregates, compactBattle,
} from '../lib/battle-archive.mjs';
import { buildHouseAnalytics } from '../lib/house-analytics.mjs';
import { STORE_COLLECTIONS, DEFERRED_COLLECTIONS } from '../lib/firestore-store.mjs';

const rec = (i, over = {}) => ({
  id: `m1_hash${i}`,
  memberId: 'm1',
  battleTime: new Date(Date.UTC(2026, 11, 1, 12, 0, 0) + i * 3600_000).toISOString(),
  brawlerName: 'Shelly', mode: 'gemGrab', type: 'ranked', map: 'Hard Rock Mine',
  result: i % 2 ? 'defeat' : 'victory', rank: null, trophyChange: i % 2 ? -8 : 10,
  ...over,
});

test('arquivo cresce além de 100 e reobservar não duplica', () => {
  const docs = [];
  const first = Array.from({ length: 100 }, (_, i) => rec(i));
  assert.equal(archiveBattles(docs, 'm1', first), 100);
  // Mesmo lote de novo (outro ciclo/retry): nada novo, nenhuma escrita.
  const snapshot = JSON.stringify(docs);
  assert.equal(archiveBattles(docs, 'm1', first), 0);
  assert.equal(JSON.stringify(docs), snapshot);
  // Mais 150 partidas: passa de 100 sem descartar as antigas.
  const more = Array.from({ length: 150 }, (_, i) => rec(100 + i));
  assert.equal(archiveBattles(docs, 'm1', more), 150);
  assert.equal(archivedBattlesForMember(docs, 'm1').length, 250);
  assert.equal(archiveSummary(docs).totalBattles, 250);
});

test('migração da janela de 100 é idempotente e sem dupla contagem', () => {
  const docs = [];
  const member = { id: 'm1', battleHistory: Array.from({ length: 100 }, (_, i) => rec(i)) };
  assert.equal(migrateMemberBattles(docs, member), 100);
  assert.equal(migrateMemberBattles(docs, member), 0);
  // Partida nova que também está na janela não duplica na migração seguinte.
  member.battleHistory.push(rec(100));
  assert.equal(migrateMemberBattles(docs, member), 1);
  assert.equal(archivedBattlesForMember(docs, 'm1').length, 101);
});

test('mesma partida compartilhada: participações preservadas, grupo conta uma vez', () => {
  const docs = [];
  const shared = {
    battleTime: '2026-12-27T15:00:00.000Z', mode: 'gemGrab', type: 'ranked',
    map: 'Hard Rock Mine', result: 'victory', rank: null,
  };
  archiveBattles(docs, 'a', [{ ...shared, memberId: 'a', brawlerName: 'Shelly', trophyChange: 10 }]);
  archiveBattles(docs, 'b', [{ ...shared, memberId: 'b', brawlerName: 'Colt', trophyChange: 10 }]);
  assert.equal(archiveSummary(docs).totalBattles, 2); // 2 participações guardadas
  const members = ['a', 'b'].map((id) => ({
    id, status: 'ACTIVE', displayName: id.toUpperCase(), representedBrawlerName: 'Shelly',
    currentTrophies: 1000, battleHistory: archivedBattlesForMember(docs, id),
  }));
  const data = buildHouseAnalytics(members, { period: 'all', now: new Date('2026-12-28T12:00:00Z') });
  assert.equal(data.group.battles, 1); // partida única no grupo
  assert.equal(data.group.participations, 2);
  assert.equal(data.group.sharedBattles, 1);
  assert.equal(data.group.gained, 20); // cada um ganhou os seus
});

test('agregados diários reconciliam com as partidas (dia America/Belem)', () => {
  const docs = [];
  // 2026-12-28T02:30Z = 2026-12-27 23:30 em Belém (UTC-3): dia 27.
  archiveBattles(docs, 'm1', [
    rec(0, { battleTime: '2026-12-28T02:30:00.000Z', result: 'defeat', trophyChange: -8 }),
    rec(1, { battleTime: '2026-12-28T03:30:00.000Z', result: 'victory', trophyChange: 10 }),
  ]);
  const daily = Object.assign({}, ...docs.map((d) => d.daily));
  assert.equal(daily['2026-12-27'].battles, 1);
  assert.equal(daily['2026-12-27'].lost, 8);
  assert.equal(daily['2026-12-28'].battles, 1);
  assert.equal(daily['2026-12-28'].gained, 10);
  const total = Object.values(daily).reduce((s, d) => s + d.battles, 0);
  assert.equal(total, archiveSummary(docs).totalBattles);
  // dailyAggregates puro bate com o guardado.
  assert.deepEqual(dailyAggregates(docs.flatMap((d) => d.battles)), daily);
});

test('coleção battleArchive existe e é deferred no boot', () => {
  assert.ok(STORE_COLLECTIONS.includes('battleArchive'));
  assert.ok(DEFERRED_COLLECTIONS.includes('battleArchive'));
});

test('estimativa de custo cabe nos limites com 38 membros', () => {
  const est = estimateArchiveCost({ members: 38, battlesPerMemberPerDay: 20, sessionsPerMemberPerDay: 4 });
  assert.equal(est.participationsPerMonth, 38 * 20 * 30);
  assert.ok(est.archiveWritesPerDay <= 200, `escritas/dia ${est.archiveWritesPerDay}`);
  assert.ok(est.storageMbPerMonth < 5, `MB/mês ${est.storageMbPerMonth}`);
  assert.ok(est.monthsToFillFreeStorage > 60);
  // Tupla compacta real fica perto da premissa de bytes.
  const bytes = Buffer.byteLength(JSON.stringify(compactBattle(rec(0))));
  assert.ok(bytes < 130, `tupla ${bytes} bytes`);
});

test('ranking quem mais perdeu: perda bruta, todos, empate e marcações', () => {
  const mk = (id, battles) => ({
    id, status: 'ACTIVE', displayName: id, representedBrawlerName: 'Shelly',
    currentTrophies: 1000, battleHistory: battles,
  });
  const b = (result, trophyChange, hour) => ({
    battleTime: `2026-12-27T${String(hour).padStart(2, '0')}:00:00.000Z`,
    brawlerName: 'Shelly', mode: 'gemGrab', type: 'ranked', map: 'M', result, rank: null, trophyChange,
  });
  const members = [
    // Perdeu 30 no bruto, ganhou 100: saldo positivo, mas lidera a perda.
    mk('perdeu-muito', [b('defeat', -10, 10), b('defeat', -10, 11), b('defeat', -10, 12), b('victory', 100, 13)]),
    mk('empatado-a', [b('defeat', -20, 10)]),
    mk('empatado-b', [b('defeat', -5, 10), b('defeat', -15, 11)]),
    mk('nao-perdeu', [b('victory', 10, 10)]),
    mk('sem-partidas', []),
  ];
  const data = buildHouseAnalytics(members, { period: '7', now: new Date('2026-12-28T12:00:00Z') });
  const rows = data.rankings.mostLost;
  assert.equal(rows.length, 5); // todos os ativos, sem corte
  assert.equal(data.rankings.totalMembers, 5);
  assert.equal(rows[0].id, 'perdeu-muito');
  assert.equal(rows[0].value, 30); // bruta, sem compensar os +100
  assert.equal(rows[0].position, 1);
  const tied = rows.filter((r) => r.value === 20);
  assert.equal(tied.length, 2);
  assert.ok(tied.every((r) => r.position === 2)); // empate = mesma posição
  const noLoss = rows.find((r) => r.id === 'nao-perdeu');
  assert.equal(noLoss.ranked, false);
  assert.equal(noLoss.position, null);
  assert.match(noLoss.note, /não perdeu/);
  const noGames = rows.find((r) => r.id === 'sem-partidas');
  assert.equal(noGames.ranked, false);
  assert.match(noGames.note, /sem partidas/);
  // Soma das perdas do ranking reconcilia com o grupo.
  const rankedSum = rows.filter((r) => r.ranked).reduce((s, r) => s + r.value, 0);
  assert.equal(rankedSum, data.group.lost);
});
