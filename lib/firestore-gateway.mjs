import fs from 'node:fs/promises';
import path from 'node:path';

const LIMITS = Object.freeze({ reads: 20_000, writes: 8_000, deletes: 2_000 });
const TIME_ZONE = 'America/Los_Angeles';

function pacificDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function safeCount(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function emptyState(day = pacificDayKey()) {
  return {
    day, reads: 0, writes: 0, deletes: 0,
    cacheHits: 0, cacheMisses: 0, duplicateRequestsAvoided: 0, writesAvoided: 0,
    updatedAt: new Date().toISOString(),
  };
}

let state = emptyState();
let stateFile = null;
let persistenceTimer = null;
let persistenceError = null;
const inFlight = new Map();

function rotateDay() {
  const day = pacificDayKey();
  if (state.day !== day) state = emptyState(day);
}

function schedulePersistence() {
  if (!stateFile || persistenceTimer) return;
  persistenceTimer = setTimeout(() => {
    persistenceTimer = null;
    void flushFirestoreGatewayState();
  }, 15_000);
  persistenceTimer.unref?.();
}

export async function initializeFirestoreGateway(filePath) {
  stateFile = filePath ? path.resolve(filePath) : null;
  if (!stateFile) return getFirestoreGatewaySnapshot();
  try {
    const saved = JSON.parse(await fs.readFile(stateFile, 'utf8'));
    if (saved && saved.day === pacificDayKey()) {
      state = {
        ...emptyState(saved.day),
        reads: safeCount(saved.reads),
        writes: safeCount(saved.writes),
        deletes: safeCount(saved.deletes),
        cacheHits: safeCount(saved.cacheHits),
        cacheMisses: safeCount(saved.cacheMisses),
        duplicateRequestsAvoided: safeCount(saved.duplicateRequestsAvoided),
        writesAvoided: safeCount(saved.writesAvoided),
        updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : new Date().toISOString(),
      };
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') persistenceError = error?.message || 'Não foi possível ler o estado local do Gateway.';
  }
  rotateDay();
  return getFirestoreGatewaySnapshot();
}

export async function flushFirestoreGatewayState() {
  if (!stateFile) return false;
  rotateDay();
  const temporary = `${stateFile}.${process.pid}.tmp`;
  try {
    await fs.mkdir(path.dirname(stateFile), { recursive: true });
    await fs.writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await fs.rename(temporary, stateFile);
    persistenceError = null;
    return true;
  } catch (error) {
    persistenceError = error?.message || 'Falha ao salvar métricas locais do Gateway.';
    try { await fs.rm(temporary, { force: true }); } catch {}
    return false;
  }
}

function percent(type) {
  return Math.min(100, Math.round((state[type] / LIMITS[type]) * 100));
}

export function beforeFirestoreOperation(type, count = 1, { essential = true } = {}) {
  rotateDay();
  if (!Object.hasOwn(LIMITS, type)) throw new TypeError(`Tipo de operação Firestore inválido: ${type}`);
  const amount = safeCount(count);
  if (!amount) return true;
  const cap = essential ? LIMITS[type] : Math.floor(LIMITS[type] * 0.85);
  if (state[type] + amount > cap) {
    const error = new Error(`Firestore Gateway pausou uma operação ${essential ? 'essencial' : 'não essencial'} para proteger o orçamento diário de ${type}.`);
    error.code = 'FIRESTORE_GATEWAY_BUDGET_PROTECTED';
    error.status = 503;
    throw error;
  }
  return true;
}

export function recordFirestoreOperation(type, count = 1) {
  rotateDay();
  if (!Object.hasOwn(LIMITS, type)) throw new TypeError(`Tipo de operação Firestore inválido: ${type}`);
  state[type] += safeCount(count);
  state.updatedAt = new Date().toISOString();
  schedulePersistence();
}

export function recordGatewayCache(hit) {
  rotateDay();
  if (hit) state.cacheHits += 1;
  else state.cacheMisses += 1;
  schedulePersistence();
}

export function recordDuplicateAvoided() {
  rotateDay();
  state.duplicateRequestsAvoided += 1;
  schedulePersistence();
}

export function recordWriteAvoided() {
  rotateDay();
  state.writesAvoided += 1;
  schedulePersistence();
}

export function canRunBackgroundFirestoreWork() {
  rotateDay();
  return Object.keys(LIMITS).every((type) => percent(type) < 70);
}

export function getFirestoreGatewaySnapshot() {
  rotateDay();
  const usage = Object.fromEntries(Object.keys(LIMITS).map((type) => [type, {
    used: state[type], limit: LIMITS[type], percent: percent(type),
  }]));
  const maxPercent = Math.max(...Object.values(usage).map((item) => item.percent));
  const cacheTotal = state.cacheHits + state.cacheMisses;
  return {
    controller: 'LOCAL_SINGLE_INSTANCE',
    timezone: TIME_ZONE,
    period: state.day,
    usage,
    level: maxPercent >= 100 ? 'PROTECTED' : maxPercent >= 85 ? 'CRITICAL' : maxPercent >= 70 ? 'RESTRICTED' : maxPercent >= 50 ? 'ATTENTION' : 'NORMAL',
    backgroundWorkAllowed: canRunBackgroundFirestoreWork(),
    cache: {
      hits: state.cacheHits, misses: state.cacheMisses,
      hitRatePercent: cacheTotal ? Math.round((state.cacheHits / cacheTotal) * 100) : 0,
    },
    duplicateRequestsAvoided: state.duplicateRequestsAvoided,
    writesAvoided: state.writesAvoided,
    statePersistence: stateFile ? 'local-file-best-effort' : 'process-memory',
    persistenceError,
    updatedAt: state.updatedAt,
  };
}

export function singleFlight(key, factory) {
  const normalized = String(key);
  const existing = inFlight.get(normalized);
  if (existing) {
    recordDuplicateAvoided();
    return existing;
  }
  const task = Promise.resolve().then(factory);
  inFlight.set(normalized, task);
  task.finally(() => {
    if (inFlight.get(normalized) === task) inFlight.delete(normalized);
  }).catch(() => {});
  return task;
}

export class MultiLayerCache {
  constructor({ l1TtlMs = 15_000, l2TtlMs = 300_000, maxEntries = 1_000 } = {}) {
    this.l1TtlMs = Math.max(0, l1TtlMs);
    this.l2TtlMs = Math.max(this.l1TtlMs, l2TtlMs);
    this.maxEntries = Math.max(10, maxEntries);
    this.l1 = new Map();
    this.l2 = new Map();
  }
  get(key, now = Date.now()) {
    const id = String(key);
    const local = this.l1.get(id);
    if (local && local.expiresAt > now) {
      recordGatewayCache(true);
      return { value: local.value, layer: 'L1' };
    }
    if (local) this.l1.delete(id);
    const shared = this.l2.get(id);
    if (shared && shared.expiresAt > now) {
      this.#put(this.l1, id, shared.value, now + this.l1TtlMs);
      recordGatewayCache(true);
      return { value: shared.value, layer: 'L2' };
    }
    if (shared) this.l2.delete(id);
    recordGatewayCache(false);
    return null;
  }
  set(key, value, now = Date.now()) {
    const id = String(key);
    this.#put(this.l1, id, value, now + this.l1TtlMs);
    this.#put(this.l2, id, value, now + this.l2TtlMs);
  }
  delete(key) {
    const id = String(key);
    this.l1.delete(id);
    this.l2.delete(id);
  }
  clear() { this.l1.clear(); this.l2.clear(); }
  #put(map, key, value, expiresAt) {
    map.delete(key);
    map.set(key, { value, expiresAt });
    while (map.size > this.maxEntries) map.delete(map.keys().next().value);
  }
}
