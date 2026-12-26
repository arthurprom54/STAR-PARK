import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Vault, startSurvival, survivalStatus, enqueueWrite, queueSnapshot, registerDeploy, SURVIVAL_CHARGE_MS } from '../lib/vault.mjs';
import {
  recordFirestoreOperation, getFirestoreGatewaySnapshot,
  exportFirestoreGatewayState, importFirestoreGatewayState,
} from '../lib/firestore-gateway.mjs';
import { loadStoreInWaves, readStoreRevision, STORE_COLLECTIONS } from '../lib/firestore-store.mjs';

const makeStore = () => ({
  users: [], applications: [], members: [{ id: 'm1', displayName: 'Membro' }], events: [],
  announcements: [], weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [],
  messageLogs: [], accountRequests: [], memberExitArchive: [], clubs: [], clubExitArchive: [],
  settings: { recruitmentOpen: true },
});

test('7.4.0 cofre salva, relê com integridade e mantém duas cópias boas', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-vault-'));
  const vault = new Vault(dir);
  assert.equal(await vault.load(), null);
  assert.equal(await vault.save({ store: makeStore(), revision: 7, meta: {} }), true);
  const loaded = await new Vault(dir).load();
  assert.equal(loaded.revision, 7);
  assert.equal(loaded.store.members[0].displayName, 'Membro');
  // Segunda gravação gira a anterior para backup.
  assert.equal(await vault.save({ store: makeStore(), revision: 8, meta: {} }), true);
  // Corrompe a cópia principal: a boa anterior assume.
  await fs.writeFile(path.join(dir, 'vault.json'), '{"checksum":"x","payload":"{}"}');
  const recovered = await new Vault(dir).load();
  assert.equal(recovered.revision, 7);
  await fs.rm(dir, { recursive: true, force: true });
});

test('7.4.0 sobrevivência conta 12 horas de funcionamento sem o banco', () => {
  assert.equal(SURVIVAL_CHARGE_MS, 12 * 60 * 60 * 1000);
  const started = Date.parse('2026-12-16T22:00:00Z');
  const survival = startSurvival({ at: started, reason: 'queda simulada' });
  const atStart = survivalStatus(survival, started);
  assert.equal(atStart.active, true);
  assert.equal(atStart.chargePercent, 100);
  assert.equal(atStart.remainingMs, SURVIVAL_CHARGE_MS);
  const halfway = survivalStatus(survival, started + SURVIVAL_CHARGE_MS / 2);
  assert.equal(halfway.chargePercent, 50);
  assert.equal(halfway.chargeEnded, false);
  const ended = survivalStatus(survival, started + SURVIVAL_CHARGE_MS + 1000);
  assert.equal(ended.chargeEnded, true);
  assert.equal(ended.remainingMs, 0);
});

test('7.4.0 fila de escrita preserva ordem e relata idade', () => {
  let queue = [];
  queue = enqueueWrite(queue, { origin: 'application', label: 'Candidatura nova', at: '2026-12-16T22:00:00Z' });
  queue = enqueueWrite(queue, { origin: 'admin', label: 'Ação do admin', at: '2026-12-16T22:05:00Z' });
  const snapshot = queueSnapshot(queue, Date.parse('2026-12-16T23:00:00Z'));
  assert.equal(snapshot.size, 2);
  assert.equal(snapshot.items[0].label, 'Candidatura nova');
  assert.equal(snapshot.oldestAgeMs, 60 * 60 * 1000);
});

test('7.4.0 trava de atualização avisa a partir do terceiro deploy do dia', () => {
  let result = registerDeploy([], { at: '2026-12-16T10:00:00Z', version: '7.4.0', bootReads: 1 });
  assert.equal(result.warning, null);
  result = registerDeploy(result.deploys, { at: '2026-12-16T12:00:00Z', version: '7.4.0', bootReads: 1 });
  assert.equal(result.warning, null);
  result = registerDeploy(result.deploys, { at: '2026-12-16T15:00:00Z', version: '7.4.0', bootReads: 1 });
  assert.match(result.warning, /3º deploy/);
});

test('7.4.0 contador não zera ao restaurar do cofre e etiqueta origem', () => {
  recordFirestoreOperation('reads', 10, 'boot');
  recordFirestoreOperation('writes', 2, 'admin');
  const exported = exportFirestoreGatewayState();
  const before = getFirestoreGatewaySnapshot();
  assert.ok(before.usage.reads.used >= 10);
  assert.ok(before.origins.boot.reads >= 10);
  assert.ok(before.origins.admin.writes >= 2);
  assert.ok(before.forecast.reads.projected >= 0);
  importFirestoreGatewayState(exported);
  const after = getFirestoreGatewaySnapshot();
  assert.equal(after.usage.reads.used, before.usage.reads.used);
  assert.equal(after.usage.writes.used, before.usage.writes.used);
});

// Firestore falso mínimo para boot em ondas / revisão.
class FakeDoc { constructor(id, value) { this.id = id; this.value = value; this.exists = value !== undefined; } data() { return this.value; } }
class FakeFirestore {
  constructor() {
    this.data = new Map([...STORE_COLLECTIONS, 'settings', '_system'].map((n) => [n, new Map()]));
    this.collectionReads = 0;
  }
  collection(name) {
    if (!this.data.has(name)) this.data.set(name, new Map());
    const db = this;
    return {
      name, kind: 'collection',
      doc(id) {
        return {
          collectionName: name, id, kind: 'document',
          async get() { return new FakeDoc(id, db.data.get(name)?.get(id)); },
        };
      },
    };
  }
  async runTransaction(callback) {
    const writes = [];
    const transaction = {
      get: async (ref) => {
        if (ref.kind === 'collection') {
          this.collectionReads += 1;
          const docs = [...(this.data.get(ref.name) || new Map())].map(([id, v]) => ({ id, data: () => structuredClone(v) }));
          return { docs, empty: docs.length === 0 };
        }
        return new FakeDoc(ref.id, structuredClone(this.data.get(ref.collectionName)?.get(ref.id)));
      },
      set: (ref, value) => writes.push({ ref, value }),
      delete: (ref) => writes.push({ ref, value: undefined }),
    };
    const result = await callback(transaction);
    for (const w of writes) {
      if (w.value === undefined) this.data.get(w.ref.collectionName).delete(w.ref.id);
      else this.data.get(w.ref.collectionName).set(w.ref.id, w.value);
    }
    return result;
  }
}

test('7.4.0 boot pergunta só a revisão (1 leitura) e carga em ondas respeita orçamento', async () => {
  const db = new FakeFirestore();
  db.data.get('_system').set('store', { revision: 42 });
  db.data.get('members').set('m1', { displayName: 'Membro', status: 'ACTIVE' });
  for (let i = 0; i < 50; i += 1) db.data.get('snapshots').set(`s${i}`, { trophies: i });
  assert.equal(await readStoreRevision(db), 42);
  assert.equal(db.collectionReads, 0, 'revisão não lê coleções');

  const full = await loadStoreInWaves(db, makeStore, { readBudget: 10_000 });
  assert.equal(full.store.__firestoreRevision, 42);
  assert.equal(full.store.members.length, 1);
  assert.equal(full.store.snapshots.length, 50);
  assert.deepEqual(full.deferredCollections, []);

  const fallback = makeStore(); fallback.snapshots = Array.from({ length: 50 }, (_, i) => ({ id: `s${i}` }));
  const tight = await loadStoreInWaves(db, makeStore, { readBudget: 12, fallbackStore: fallback });
  assert.ok(tight.deferredCollections.includes('snapshots'), 'histórico pesado fica para depois quando o orçamento aperta');
  assert.equal(tight.store.members.length, 1, 'essencial sempre carrega');
});

test('7.4.0 painel e telas nascem completos sem dado (defaults seguros)', async () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const app = await fs.readFile(path.join(root, 'public/app.js'), 'utf8');
  const server = await fs.readFile(path.join(root, 'server.mjs'), 'utf8');
  assert.match(server, /api\/admin\/gateway/);
  assert.match(server, /scheduleBaselineCapture\(member\)/, 'membro novo agenda captura automática');
  assert.match(server, /chargeEnded\(\)/, 'manutenção elegante ao fim da carga');
  assert.match(app, /gateway/i, 'painel Cota e Gateway no admin');
});

import { spawn } from 'node:child_process';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function freePort() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  return port;
}
function bootServer(port, dataDir, extraEnv = {}) {
  return spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: dataDir,
      STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', STAR_PARK_DISABLE_CATALOG_SYNC: '1',
      BRAWL_STARS_API_TOKEN: '', ...extraEnv,
    },
    stdio: 'ignore',
  });
}
async function waitHealth(base) {
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) return r.json(); } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('servidor de teste não iniciou');
}

test('7.4.0 sessão sobrevive a restart do servidor (deploy não desloga)', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-session-'));
  const env = {
    STAR_PARK_OWNER_USERNAME: 'owner', STAR_PARK_OWNER_PASSWORD: 'VeryStrong!OwnerPass2026',
    STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex'),
  };
  let port = await freePort();
  let child = bootServer(port, dataDir, env);
  let base = `http://127.0.0.1:${port}`;
  await waitHealth(base);
  const login = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'owner', password: 'VeryStrong!OwnerPass2026' }),
  });
  assert.equal(login.status, 200);
  const cookies = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  await new Promise((r) => setTimeout(r, 2500)); // cofre grava a sessão
  child.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 300));

  port = await freePort();
  child = bootServer(port, dataDir, env);
  base = `http://127.0.0.1:${port}`;
  await waitHealth(base);
  const session = await fetch(`${base}/api/session`, { headers: { cookie: cookies } });
  const data = await session.json();
  assert.equal(data.authenticated, true, 'sessão continua válida depois do restart');
  const gateway = await fetch(`${base}/api/admin/gateway`, { headers: { cookie: cookies } });
  assert.equal(gateway.status, 200);
  const panel = await gateway.json();
  assert.equal(panel.gateway.level, 'NORMAL');
  assert.equal(panel.survival.active, false);
  child.kill('SIGTERM');
  await fs.rm(dataDir, { recursive: true, force: true });
});

test('7.4.0 carga encerrada mostra manutenção elegante e health enxuto', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-maintenance-'));
  const vault = new Vault(dataDir);
  const survival = startSurvival({ at: Date.now() - SURVIVAL_CHARGE_MS - 60_000, reason: 'queda simulada' });
  await vault.save({
    store: makeStore(), revision: 3,
    meta: { gatewayState: null, sessions: [], writeQueue: [], deploys: [], pendingCaptures: [], survival, survivalHistory: [], controls: {}, reconciliations: [] },
  });
  const port = await freePort();
  const child = bootServer(port, dataDir);
  const base = `http://127.0.0.1:${port}`;
  const health = await waitHealth(base);
  assert.equal(health.status, 'maintenance');
  assert.equal(health.firestoreGateway, undefined);
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 503);
  assert.match(await home.text(), /voltamos já/i);
  child.kill('SIGTERM');
  await fs.rm(dataDir, { recursive: true, force: true });
});
