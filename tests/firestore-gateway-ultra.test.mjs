import test from 'node:test';
import assert from 'node:assert/strict';
import { IntelligentActivityManager } from '../lib/activity-manager.mjs';
import { IntelligentSyncScheduler } from '../lib/sync-scheduler.mjs';
import { MultiLayerCache, singleFlight, getFirestoreGatewaySnapshot, beforeFirestoreOperation } from '../lib/firestore-gateway.mjs';

test('Activity Manager alterna Ativo, Econômico e Repouso sem consultar Firestore', () => {
  const activity = new IntelligentActivityManager();
  const start = 1_000_000;
  assert.equal(activity.modeAt(start), 'REST');
  activity.markHumanActivity(start);
  assert.equal(activity.modeAt(start + 1), 'ACTIVE');
  assert.equal(activity.modeAt(start + 3 * 60_000), 'ECONOMIC');
  assert.equal(activity.modeAt(start + 20 * 60_000), 'REST');
});

test('Scheduler não sincroniza em Repouso e mantém o relógio entre modos', async () => {
  const activity = new IntelligentActivityManager();
  let runs = 0;
  const scheduler = new IntelligentSyncScheduler({ activityManager: activity, maxConcurrent: 2 });
  scheduler.register('players', { activeIntervalMs: 15 * 60_000, economicIntervalMs: 2 * 60 * 60_000, run: async () => { runs += 1; return { ok: true }; } });
  const start = Date.now();
  assert.deepEqual((await scheduler.tick(start)).started, []);
  activity.markHumanActivity(start);
  assert.deepEqual((await scheduler.tick(start)).started, ['players']);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(runs, 1);
  const successAt = Date.parse(scheduler.snapshot().tasks[0].lastSuccessAt);
  assert.ok(successAt > 0);
  activity.markHumanActivity(successAt + 14 * 60_000);
  assert.deepEqual((await scheduler.tick(successAt + 14 * 60_000)).started, []);
  activity.markHumanActivity(successAt + 16 * 60_000);
  assert.deepEqual((await scheduler.tick(successAt + 16 * 60_000)).started, ['players']);
  await new Promise((resolve) => setTimeout(resolve, 10));
});

test('Scheduler usa intervalo Econômico e retentativa limitada', async () => {
  const activity = new IntelligentActivityManager();
  let runs = 0;
  const scheduler = new IntelligentSyncScheduler({ activityManager: activity, onError: () => {} });
  const now = Date.now();
  activity.markHumanActivity(now - 4 * 60_000);
  scheduler.register('clubs', { activeIntervalMs: 4 * 60 * 60_000, economicIntervalMs: 12 * 60 * 60_000, run: async () => { runs += 1; return { ok: true }; }, lastSuccessAt: now - 3 * 60 * 60_000 });
  assert.deepEqual((await scheduler.tick(now)).started, []);
  assert.equal(runs, 0);
  scheduler.noteManualStart('clubs', now);
  assert.deepEqual((await scheduler.tick(now + 1)).started, []);
});

test('Cache L1/L2 compartilha resposta entre requisições e respeita validade', () => {
  const cache = new MultiLayerCache({ l1TtlMs: 100, l2TtlMs: 500, maxEntries: 20 });
  cache.set('tag:ABC', { trophies: 123 }, 10_000);
  assert.deepEqual(cache.get('tag:ABC', 10_050), { value: { trophies: 123 }, layer: 'L1' });
  cache.l1.clear();
  assert.deepEqual(cache.get('tag:ABC', 10_150), { value: { trophies: 123 }, layer: 'L2' });
  assert.equal(cache.get('tag:ABC', 10_600), null);
});

test('Single-flight compartilha uma chamada simultânea', async () => {
  let calls = 0;
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  const factory = async () => { calls += 1; await waiting; return 'ok'; };
  const first = singleFlight('same-key', factory);
  const second = singleFlight('same-key', factory);
  release();
  assert.deepEqual(await Promise.all([first, second]), ['ok', 'ok']);
  assert.equal(calls, 1);
});

test('orçamento interno é explícito e não representa cota oficial do Firebase', () => {
  const snapshot = getFirestoreGatewaySnapshot();
  assert.equal(snapshot.usage.reads.limit, 20_000);
  assert.equal(snapshot.usage.writes.limit, 8_000);
  assert.equal(snapshot.usage.deletes.limit, 2_000);
  assert.equal(snapshot.timezone, 'America/Los_Angeles');
  assert.throws(() => beforeFirestoreOperation('unknown', 1), /Tipo de operação Firestore inválido/);
});
