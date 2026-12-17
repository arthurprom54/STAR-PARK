import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFirestoreGatewaySnapshot, importFirestoreGatewayState,
} from '../lib/firestore-gateway.mjs';

function pacificTodayKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

test('7.4.1 previsão não explode quando o contador nasce no boot do deploy', () => {
  // Reproduz o caso real da 7.4.0 (16/12, 23h17 -03): contador novo com
  // 1.216 leituras de abertura + 1 de verificação. A previsão antiga
  // projetava mais de 1 milhão de leituras (999%).
  const now = new Date().toISOString();
  const origins = Object.fromEntries(
    ['boot', 'deploy', 'players', 'clubs', 'catalog', 'admin', 'application',
      'member', 'queue', 'survival', 'refresh', 'script', 'other']
      .map((origin) => [origin, { reads: 0, writes: 0, deletes: 0 }]),
  );
  origins.boot.reads = 1216;
  origins.other.reads = 1;
  const imported = importFirestoreGatewayState({
    day: pacificTodayKey(),
    reads: 1217, writes: 0, deletes: 0,
    cacheHits: 0, cacheMisses: 0, duplicateRequestsAvoided: 0, writesAvoided: 0,
    origins, history: [], alerts: [],
    limits: { reads: 20_000, writes: 8_000, deletes: 2_000 },
    dayStartedAt: now, updatedAt: now,
  });
  assert.equal(imported, true);
  const snapshot = getFirestoreGatewaySnapshot();
  assert.equal(snapshot.usage.reads.used, 1217);
  assert.ok(
    snapshot.forecast.reads.projected < 20_000,
    `previsão deve ficar dentro do limite do dia, veio ${snapshot.forecast.reads.projected}`,
  );
  assert.ok(
    snapshot.forecast.reads.projectedPercent < 50,
    `percentual projetado deve ser baixo logo após o boot, veio ${snapshot.forecast.reads.projectedPercent}%`,
  );
  assert.ok(snapshot.forecast.reads.projected >= snapshot.usage.reads.used);
});

test('7.4.1 previsão usa o ritmo fora da abertura pelo resto do dia', () => {
  const now = new Date().toISOString();
  const origins = Object.fromEntries(
    ['boot', 'deploy', 'players', 'clubs', 'catalog', 'admin', 'application',
      'member', 'queue', 'survival', 'refresh', 'script', 'other']
      .map((origin) => [origin, { reads: 0, writes: 0, deletes: 0 }]),
  );
  origins.boot.reads = 1000;
  origins.players.reads = 5000;
  importFirestoreGatewayState({
    day: pacificTodayKey(),
    reads: 6000, writes: 0, deletes: 0,
    cacheHits: 0, cacheMisses: 0, duplicateRequestsAvoided: 0, writesAvoided: 0,
    origins, history: [], alerts: [],
    limits: { reads: 20_000, writes: 8_000, deletes: 2_000 },
    dayStartedAt: now, updatedAt: now,
  });
  // Horário fixo (20h no fuso do Firestore) para o teste não depender da
  // hora em que a suíte roda.
  const dayStart = Date.parse(getFirestoreGatewaySnapshot().dayStartedAt);
  const snapshot = getFirestoreGatewaySnapshot(new Date(dayStart + 20 * 3_600_000));
  // Total usado entra na previsão; a abertura não infla o ritmo.
  assert.ok(snapshot.forecast.reads.projected >= 6000);
  assert.ok(snapshot.forecast.reads.projected < 20_000);
});
