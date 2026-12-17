import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  exportFirestoreGatewayState, getFirestoreGatewaySnapshot, importFirestoreGatewayState,
  recordDuplicateAvoided, recordFirestoreOperation, recordGatewayCache, recordWriteAvoided,
} from '../lib/firestore-gateway.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (file) => fs.readFile(path.join(ROOT, file), 'utf8');

function pacificDayKey(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function baseState(overrides = {}) {
  const now = new Date().toISOString();
  return {
    day: pacificDayKey(), reads: 0, writes: 0, deletes: 0,
    cacheHits: 0, cacheMisses: 0, duplicateRequestsAvoided: 0, writesAvoided: 0,
    origins: {}, history: [], alerts: [],
    limits: { reads: 20_000, writes: 8_000, deletes: 2_000 },
    dayStartedAt: now, updatedAt: now,
    ...overrides,
  };
}

test('7.4.1 telemetria por hora registra operação, origem e economia', () => {
  importFirestoreGatewayState(baseState());
  const dayStart = Date.parse(getFirestoreGatewaySnapshot().dayStartedAt);
  importFirestoreGatewayState(baseState({
    hourly: { startedAt: new Date(dayStart).toISOString(), buckets: [] },
  }));
  const at = new Date(dayStart + 2 * 3_600_000 + 15 * 60_000);
  recordFirestoreOperation('reads', 12, 'players', { at });
  recordFirestoreOperation('writes', 3, 'admin', { at });
  recordGatewayCache(true, { at });
  recordGatewayCache(false, { at });
  recordDuplicateAvoided({ at });
  recordWriteAvoided({ at });

  const snapshot = getFirestoreGatewaySnapshot(new Date(dayStart + 3 * 3_600_000));
  const bucket = snapshot.hourly.buckets.find((item) => item.hour === 2);
  assert.equal(bucket.reads, 12);
  assert.equal(bucket.writes, 3);
  assert.equal(bucket.origins.players.reads, 12);
  assert.equal(bucket.origins.admin.writes, 3);
  assert.equal(bucket.cacheHits, 1);
  assert.equal(bucket.cacheMisses, 1);
  assert.equal(bucket.duplicateRequestsAvoided, 1);
  assert.equal(bucket.writesAvoided, 1);
  assert.equal(snapshot.hourly.totals.reads, 12);
  assert.equal(snapshot.hourly.peakHour.hour, 2);
  assert.equal(snapshot.economy.totalAvoided, 2);
  assert.ok(snapshot.resetAt);
  assert.ok(snapshot.pacePerHour.reads.total >= 0);

  const exported = exportFirestoreGatewayState();
  importFirestoreGatewayState(exported);
  const restored = getFirestoreGatewaySnapshot(new Date(dayStart + 3 * 3_600_000));
  assert.equal(restored.hourly.buckets.find((item) => item.hour === 2).reads, 12);
});

test('7.4.1 estado antigo sem buckets não inventa passado por hora', () => {
  importFirestoreGatewayState(baseState({ reads: 100, writes: 4, deletes: 1 }));
  const snapshot = getFirestoreGatewaySnapshot();
  assert.equal(snapshot.hourly.totals.reads, 0);
  assert.equal(snapshot.hourly.uncollectedRemainder.reads, 100);
  assert.equal(snapshot.hourly.uncollectedRemainder.writes, 4);
  assert.equal(snapshot.hourly.uncollectedRemainder.deletes, 1);
  assert.ok(snapshot.hourly.startedAt);
  const earlier = snapshot.hourly.buckets.filter((bucket) => bucket.hour < snapshot.hourly.currentHour);
  assert.ok(earlier.every((bucket) => bucket.collected === false));
});

test('7.4.1 virada de dia preserva histórico com buckets por hora', () => {
  const yesterday = pacificDayKey(-1);
  importFirestoreGatewayState(baseState({
    day: yesterday,
    reads: 50, writes: 5, deletes: 0,
    hourly: {
      startedAt: new Date(Date.now() - 86_400_000).toISOString(),
      buckets: [{ hour: 9, reads: 50, writes: 5, deletes: 0, origins: { players: { reads: 50, writes: 5, deletes: 0 } } }],
    },
  }));
  const snapshot = getFirestoreGatewaySnapshot();
  assert.equal(snapshot.usage.reads.used, 0);
  const entry = snapshot.history.find((item) => item.day === yesterday);
  assert.ok(entry, 'dia anterior entra no histórico');
  assert.equal(entry.reads, 50);
  assert.equal(entry.hourly.buckets.find((bucket) => bucket.hour === 9).reads, 50);
  assert.equal(snapshot.hourly.buckets.length, 24);
});

test('7.4.1 página API virou painel único, sem grades duplicadas', async () => {
  const [html, app, next, css] = await Promise.all([
    read('public/index.html'), read('public/app.js'), read('public/starpark-next.js'), read('public/starpark-next.css'),
  ]);
  assert.doesNotMatch(html, /apiAdminStatus|starparkSystemMonitor|spMonitorDetails|spSystemHealth/);
  assert.doesNotMatch(next, /setupMonitor|spMonitorDetails|spSystemHealth/);
  assert.equal((html.match(/id="adminSyncPlayers"/g) || []).length, 1);
  assert.equal((html.match(/id="adminSyncBrawlers"/g) || []).length, 1);
  assert.equal((html.match(/id="gatewayPanelBody"/g) || []).length, 1);
  for (const id of ['gw-quota', 'gw-hourly', 'gw-origins', 'gw-history', 'gw-economy', 'gw-sync', 'gw-vault', 'gw-events', 'gw-controls']) {
    assert.ok(app.includes(`'${id}'`), `seção ${id} existe`);
  }
  assert.match(app, /gwHourlyChart/);
  assert.match(app, /gwDonut/);
  assert.match(app, /Sem coleta detalhada/);
  assert.match(css, /\.gw-quota-grid/);
  assert.match(css, /@media\(max-width:620px\)/);
  const panelSource = app.slice(app.indexOf('Painel único API'), app.indexOf('function renderSettings()'));
  assert.doesNotMatch(panelSource, /https?:\/\/[^'"\s]*(cdn|chart|echarts|d3)/i);
});
