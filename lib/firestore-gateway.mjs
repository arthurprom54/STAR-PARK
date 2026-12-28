import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_LIMITS = Object.freeze({ reads: 20_000, writes: 8_000, deletes: 2_000 });
// Limites ajustáveis no painel (7.4.0), sem publicar código novo. Nunca sobem
// sozinhos: só mudam por ação registrada da administração.
let LIMITS = { ...DEFAULT_LIMITS };
export const GATEWAY_ORIGINS = Object.freeze([
  'boot', 'deploy', 'players', 'clubs', 'catalog', 'admin', 'application',
  'member', 'queue', 'survival', 'refresh', 'script', 'other',
]);
const ALERT_MARKS = [50, 70, 85, 100];
const TIME_ZONE = 'America/Los_Angeles';

function pacificDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function pacificDayStartMs(dayKey) {
  const [year, month, day] = String(dayKey).split('-').map(Number);
  if (!year || !month || !day) return null;
  const utcMidnight = Date.UTC(year, month - 1, day);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMidnight));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const zoneAsUtc = Date.UTC(
    Number(values.year), Number(values.month) - 1, Number(values.day),
    Number(values.hour) % 24, Number(values.minute), Number(values.second),
  );
  return utcMidnight - (zoneAsUtc - utcMidnight);
}

function pacificHour(date = new Date()) {
  const value = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hour12: false, hour: '2-digit',
  }).format(date);
  return Number(value) % 24;
}

function nextDayKey(dayKey) {
  const [year, month, day] = String(dayKey).split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return next.toISOString().slice(0, 10);
}

function safeCount(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function emptyOrigins() {
  return Object.fromEntries(GATEWAY_ORIGINS.map((origin) => [origin, { reads: 0, writes: 0, deletes: 0 }]));
}

function emptyHourlyBucket(hour) {
  return {
    hour, reads: 0, writes: 0, deletes: 0,
    cacheHits: 0, cacheMisses: 0, duplicateRequestsAvoided: 0, writesAvoided: 0,
    origins: {},
  };
}

function emptyHourly(startedAt = new Date()) {
  return {
    // Instante em que a coleta detalhada por hora começou. Horas anteriores
    // são "sem coleta detalhada" — nunca são apresentadas como zero medido.
    startedAt: new Date(startedAt).toISOString(),
    buckets: Array.from({ length: 24 }, (_, hour) => emptyHourlyBucket(hour)),
  };
}

function emptyState(day = pacificDayKey(), coverageStartedAt = new Date()) {
  return {
    day, reads: 0, writes: 0, deletes: 0,
    cacheHits: 0, cacheMisses: 0, duplicateRequestsAvoided: 0, writesAvoided: 0,
    origins: emptyOrigins(),
    hourly: emptyHourly(coverageStartedAt),
    history: [], // [{day, reads, writes, deletes, hourly}] — últimos 30 dias
    alerts: [], // cruzamentos de 50/70/85/100% com data, hora e causa
    limits: { ...DEFAULT_LIMITS },
    dayStartedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeOrigins(value) {
  const origins = emptyOrigins();
  if (value && typeof value === 'object') {
    for (const origin of GATEWAY_ORIGINS) {
      const item = value[origin];
      if (item && typeof item === 'object') {
        origins[origin] = { reads: safeCount(item.reads), writes: safeCount(item.writes), deletes: safeCount(item.deletes) };
      }
    }
  }
  return origins;
}

function sanitizeHourly(value, fallbackStartedAt = new Date()) {
  const startedAt = value && typeof value.startedAt === 'string' && Number.isFinite(Date.parse(value.startedAt))
    ? value.startedAt
    : new Date(fallbackStartedAt).toISOString();
  const byHour = new Map();
  if (value && Array.isArray(value.buckets)) {
    for (const item of value.buckets) {
      const hour = Number(item?.hour);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) continue;
      const origins = {};
      if (item.origins && typeof item.origins === 'object') {
        for (const origin of GATEWAY_ORIGINS) {
          const counts = item.origins[origin];
          if (!counts || typeof counts !== 'object') continue;
          const clean = { reads: safeCount(counts.reads), writes: safeCount(counts.writes), deletes: safeCount(counts.deletes) };
          if (clean.reads || clean.writes || clean.deletes) origins[origin] = clean;
        }
      }
      byHour.set(hour, {
        hour,
        reads: safeCount(item.reads), writes: safeCount(item.writes), deletes: safeCount(item.deletes),
        cacheHits: safeCount(item.cacheHits), cacheMisses: safeCount(item.cacheMisses),
        duplicateRequestsAvoided: safeCount(item.duplicateRequestsAvoided),
        writesAvoided: safeCount(item.writesAvoided),
        origins,
      });
    }
  }
  return {
    startedAt,
    buckets: Array.from({ length: 24 }, (_, hour) => byHour.get(hour) || emptyHourlyBucket(hour)),
  };
}

function hourlyForHistory(hourly) {
  const clean = sanitizeHourly(hourly);
  return {
    startedAt: clean.startedAt,
    buckets: clean.buckets.map(({ hour, reads, writes, deletes }) => ({ hour, reads, writes, deletes })),
  };
}

function sanitizeHistory(value) {
  if (!Array.isArray(value)) return [];
  const byDay = new Map();
  for (const item of value) {
    if (!item || typeof item.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.day)) continue;
    const entry = { day: item.day, reads: safeCount(item.reads), writes: safeCount(item.writes), deletes: safeCount(item.deletes) };
    if (item.hourly && typeof item.hourly === 'object') entry.hourly = hourlyForHistory(item.hourly);
    byDay.set(item.day, entry);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-30);
}

function sanitizeLimits(value) {
  const limits = { ...DEFAULT_LIMITS };
  if (value && typeof value === 'object') {
    for (const type of Object.keys(DEFAULT_LIMITS)) {
      const candidate = Number(value[type]);
      if (Number.isSafeInteger(candidate) && candidate >= 100 && candidate <= 10_000_000) limits[type] = candidate;
    }
  }
  return limits;
}

let state = emptyState();
let stateFile = null;
let persistenceTimer = null;
let persistenceError = null;
const inFlight = new Map();

function rotateDay(now = new Date()) {
  const day = pacificDayKey(now);
  if (state.day !== day) {
    // Virada do dia: o dia anterior entra no histórico (7/30 dias), com os
    // buckets por hora, e o contador novo começa zerado na hora certa do
    // fuso do Firestore. Dia observado com zero também é registrado, para
    // o gráfico distinguir "zero medido" de "sem registro".
    const history = sanitizeHistory(state.history);
    history.push({
      day: state.day, reads: state.reads, writes: state.writes, deletes: state.deletes,
      hourly: hourlyForHistory(state.hourly),
    });
    const limits = sanitizeLimits(state.limits);
    const dayStartMs = pacificDayStartMs(day);
    state = {
      ...emptyState(day, dayStartMs ? new Date(dayStartMs) : now),
      history: sanitizeHistory(history), limits,
    };
    LIMITS = { ...limits };
  }
}

/** Estado completo para guardar no cofre (contador que não zera no deploy). */
export function exportFirestoreGatewayState() {
  rotateDay();
  return JSON.parse(JSON.stringify(state));
}

/** Restaura o contador a partir do cofre, se for do mesmo dia. */
export function importFirestoreGatewayState(saved) {
  if (!saved || typeof saved !== 'object') return false;
  const history = sanitizeHistory(saved.history);
  const limits = sanitizeLimits(saved.limits);
  LIMITS = { ...limits };
  if (saved.day !== pacificDayKey()) {
    // Contador de outro dia: preserva histórico/limites, zera o dia atual.
    // A coleta por hora do dia novo começa agora: horas anteriores à
    // abertura não são inventadas como zero.
    if (typeof saved.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.day)) {
      history.push({
        day: saved.day, reads: safeCount(saved.reads), writes: safeCount(saved.writes), deletes: safeCount(saved.deletes),
        ...(saved.hourly ? { hourly: hourlyForHistory(saved.hourly) } : {}),
      });
    }
    state = { ...emptyState(), history: sanitizeHistory(history), limits };
    return true;
  }
  state = {
    ...emptyState(saved.day),
    reads: safeCount(saved.reads),
    writes: safeCount(saved.writes),
    deletes: safeCount(saved.deletes),
    cacheHits: safeCount(saved.cacheHits),
    cacheMisses: safeCount(saved.cacheMisses),
    duplicateRequestsAvoided: safeCount(saved.duplicateRequestsAvoided),
    writesAvoided: safeCount(saved.writesAvoided),
    origins: sanitizeOrigins(saved.origins),
    // Estado antigo (7.4.0) não tinha buckets: a coleta detalhada começa
    // na importação e o painel mostra o restante sem distribuição por hora.
    hourly: sanitizeHourly(saved.hourly),
    history,
    alerts: Array.isArray(saved.alerts) ? saved.alerts.slice(-60) : [],
    limits,
    dayStartedAt: typeof saved.dayStartedAt === 'string' ? saved.dayStartedAt : new Date().toISOString(),
    updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : new Date().toISOString(),
  };
  return true;
}

/** Ajusta limites pelo painel, com registro. Retorna os limites vigentes. */
export function setFirestoreGatewayLimits(next, { by = 'admin' } = {}) {
  rotateDay();
  const limits = sanitizeLimits({ ...state.limits, ...(next || {}) });
  state.limits = limits;
  LIMITS = { ...limits };
  state.alerts = [...(state.alerts || []), {
    at: new Date().toISOString(), type: 'limits', mark: null,
    cause: `Limites ajustados por ${by}: leituras ${limits.reads}, gravações ${limits.writes}, exclusões ${limits.deletes}.`,
  }].slice(-60);
  state.updatedAt = new Date().toISOString();
  schedulePersistence();
  return { ...limits };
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
    importFirestoreGatewayState(saved);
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
  // Percentual arredondado é só exibição. Limiar (alerta, nível, trabalho
  // em segundo plano) usa a fração exata: 69,6% exibe 70, mas não cruzou 70.
  return Math.min(100, Math.round((state[type] / LIMITS[type]) * 100));
}

// Comparação inteira exata, sem float: usado/limite >= marca/100.
function reachedMark(used, limit, mark) {
  return limit > 0 && used * 100 >= mark * limit;
}
function typeReachedMark(type, mark) {
  return reachedMark(state[type], LIMITS[type], mark);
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

function hourlyBucketAt(date) {
  if (!state.hourly || !Array.isArray(state.hourly.buckets)) state.hourly = emptyHourly(date);
  const hour = pacificHour(date);
  let bucket = state.hourly.buckets.find((item) => item.hour === hour);
  if (!bucket) {
    bucket = emptyHourlyBucket(hour);
    state.hourly.buckets.push(bucket);
    state.hourly.buckets.sort((a, b) => a.hour - b.hour);
  }
  if (!bucket.origins || typeof bucket.origins !== 'object') bucket.origins = {};
  return bucket;
}

export function recordFirestoreOperation(type, count = 1, origin = 'other', { at } = {}) {
  const when = at ? new Date(at) : new Date();
  rotateDay(when);
  if (!Object.hasOwn(LIMITS, type)) throw new TypeError(`Tipo de operação Firestore inválido: ${type}`);
  const amount = safeCount(count);
  if (!amount) return;
  const beforeUsed = state[type];
  state[type] += amount;
  const safeOrigin = GATEWAY_ORIGINS.includes(origin) ? origin : 'other';
  if (!state.origins) state.origins = emptyOrigins();
  state.origins[safeOrigin][type] += amount;
  // Telemetria por hora no mesmo estado persistido: nenhum custo extra de
  // leitura/gravação no Firestore só para medir.
  const bucket = hourlyBucketAt(when);
  bucket[type] += amount;
  if (!bucket.origins[safeOrigin]) bucket.origins[safeOrigin] = { reads: 0, writes: 0, deletes: 0 };
  bucket.origins[safeOrigin][type] += amount;
  for (const mark of ALERT_MARKS) {
    if (!reachedMark(beforeUsed, LIMITS[type], mark) && reachedMark(state[type], LIMITS[type], mark)) {
      state.alerts = [...(state.alerts || []), {
        at: when.toISOString(), type, mark,
        cause: `${type} cruzou ${mark}% do orçamento (origem: ${safeOrigin}).`,
      }].slice(-60);
    }
  }
  state.updatedAt = when.toISOString();
  schedulePersistence();
}

export function recordGatewayCache(hit, { at } = {}) {
  const when = at ? new Date(at) : new Date();
  rotateDay(when);
  if (hit) state.cacheHits += 1;
  else state.cacheMisses += 1;
  const bucket = hourlyBucketAt(when);
  if (hit) bucket.cacheHits += 1;
  else bucket.cacheMisses += 1;
  schedulePersistence();
}

export function recordDuplicateAvoided({ at } = {}) {
  const when = at ? new Date(at) : new Date();
  rotateDay(when);
  state.duplicateRequestsAvoided += 1;
  hourlyBucketAt(when).duplicateRequestsAvoided += 1;
  schedulePersistence();
}

export function recordWriteAvoided({ at } = {}) {
  const when = at ? new Date(at) : new Date();
  rotateDay(when);
  state.writesAvoided += 1;
  hourlyBucketAt(when).writesAvoided += 1;
  schedulePersistence();
}

export function canRunBackgroundFirestoreWork() {
  rotateDay();
  return Object.keys(LIMITS).every((type) => !typeReachedMark(type, 70));
}

export function getFirestoreGatewaySnapshot(nowInput) {
  const now = nowInput ? new Date(nowInput) : new Date();
  rotateDay(now);
  const usage = Object.fromEntries(Object.keys(LIMITS).map((type) => [type, {
    used: state[type], limit: LIMITS[type], percent: percent(type),
    remaining: Math.max(0, LIMITS[type] - state[type]),
  }]));
  // Previsão viva de fechamento pelo ritmo do dia inteiro (desde a
  // meia-noite no fuso do Firestore), sem o pico de abertura do deploy
  // inflar a projeção: a abertura (origens boot/deploy) entra no total já
  // usado, mas fica fora do ritmo projetado para o resto do dia.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const dayStartMs = pacificDayStartMs(state.day);
  const elapsedMs = Math.min(DAY_MS, Math.max(
    60_000,
    now.getTime() - (dayStartMs ?? Date.parse(state.dayStartedAt || state.updatedAt)),
  ));
  const remainingMs = Math.max(0, DAY_MS - elapsedMs);
  const originsNow = sanitizeOrigins(state.origins);
  const forecast = Object.fromEntries(Object.keys(LIMITS).map((type) => {
    const used = state[type];
    const bootUsed = (originsNow.boot?.[type] || 0) + (originsNow.deploy?.[type] || 0);
    const paceUsed = Math.max(0, used - bootUsed);
    const projected = used + Math.round((paceUsed / elapsedMs) * remainingMs);
    return [type, { projected, projectedPercent: Math.min(999, Math.round((projected / LIMITS[type]) * 100)) }];
  }));
  const maxReached = (mark) => Object.keys(LIMITS).some((type) => typeReachedMark(type, mark));
  const cacheTotal = state.cacheHits + state.cacheMisses;
  const pacePerHour = Object.fromEntries(Object.keys(LIMITS).map((type) => {
    const bootUsed = (originsNow.boot?.[type] || 0) + (originsNow.deploy?.[type] || 0);
    const paceUsed = Math.max(0, state[type] - bootUsed);
    return [type, {
      total: Math.round((state[type] / elapsedMs) * 3_600_000),
      excludingBoot: Math.round((paceUsed / elapsedMs) * 3_600_000),
    }];
  }));
  const hourlyClean = sanitizeHourly(state.hourly, now);
  const coverageStartMs = Date.parse(hourlyClean.startedAt);
  const currentHour = pacificHour(now);
  const hourlyBuckets = hourlyClean.buckets.map((bucket) => {
    const bucketStartMs = dayStartMs == null ? null : dayStartMs + bucket.hour * 3_600_000;
    const bucketEndMs = bucketStartMs == null ? null : bucketStartMs + 3_600_000;
    const collected = bucketEndMs != null && coverageStartMs < bucketEndMs && bucket.hour <= currentHour;
    const partial = collected && bucketStartMs != null && coverageStartMs > bucketStartMs;
    return { ...bucket, collected, partial, future: bucket.hour > currentHour };
  });
  const hourlyTotals = Object.fromEntries(Object.keys(LIMITS).map((type) => [
    type, hourlyBuckets.reduce((sum, bucket) => sum + bucket[type], 0),
  ]));
  const uncollectedRemainder = Object.fromEntries(Object.keys(LIMITS).map((type) => [
    type, Math.max(0, state[type] - hourlyTotals[type]),
  ]));
  const peakBucket = hourlyBuckets
    .filter((bucket) => bucket.collected)
    .reduce((best, bucket) => {
      const total = bucket.reads + bucket.writes + bucket.deletes;
      return !best || total > best.total ? { hour: bucket.hour, total, reads: bucket.reads, writes: bucket.writes, deletes: bucket.deletes } : best;
    }, null);
  const resetMs = pacificDayStartMs(nextDayKey(state.day));
  return {
    controller: 'LOCAL_SINGLE_INSTANCE',
    timezone: TIME_ZONE,
    period: state.day,
    usage,
    level: maxReached(100) ? 'PROTECTED' : maxReached(85) ? 'CRITICAL' : maxReached(70) ? 'RESTRICTED' : maxReached(50) ? 'ATTENTION' : 'NORMAL',
    backgroundWorkAllowed: canRunBackgroundFirestoreWork(),
    cache: {
      hits: state.cacheHits, misses: state.cacheMisses,
      hitRatePercent: cacheTotal ? Math.round((state.cacheHits / cacheTotal) * 100) : 0,
    },
    duplicateRequestsAvoided: state.duplicateRequestsAvoided,
    writesAvoided: state.writesAvoided,
    origins: originsNow,
    hourly: {
      startedAt: hourlyClean.startedAt,
      currentHour,
      buckets: hourlyBuckets,
      totals: hourlyTotals,
      uncollectedRemainder,
      peakHour: peakBucket && peakBucket.total > 0 ? peakBucket : null,
    },
    history: sanitizeHistory(state.history),
    alerts: Array.isArray(state.alerts) ? state.alerts.slice(-20) : [],
    forecast,
    pacePerHour,
    dayStartedAt: dayStartMs ? new Date(dayStartMs).toISOString() : state.dayStartedAt,
    counterStartedAt: state.dayStartedAt,
    resetAt: resetMs ? new Date(resetMs).toISOString() : null,
    elapsedMs,
    remainingMs,
    economy: {
      cacheHits: state.cacheHits,
      cacheMisses: state.cacheMisses,
      cacheHitRatePercent: cacheTotal ? Math.round((state.cacheHits / cacheTotal) * 100) : 0,
      duplicateRequestsAvoided: state.duplicateRequestsAvoided,
      writesAvoided: state.writesAvoided,
      totalAvoided: state.duplicateRequestsAvoided + state.writesAvoided,
    },
    limits: { ...LIMITS },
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
