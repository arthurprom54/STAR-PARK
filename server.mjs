import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {loadStoreFromFirestore, loadStoreInWaves, loadCollectionFromFirestore, readStoreRevision, mutateStoreInFirestore, refreshStoreFromFirestoreIfChanged, syncStoreObject} from './lib/firestore-store.mjs';
import {Vault, emptyVaultMeta, startSurvival, survivalStatus, enqueueWrite, queueSnapshot, registerDeploy, deploysToday, SURVIVAL_CHARGE_MS} from './lib/vault.mjs';
import { initializeFirestoreGateway, beforeFirestoreOperation, getFirestoreGatewaySnapshot, canRunBackgroundFirestoreWork, exportFirestoreGatewayState, importFirestoreGatewayState, setFirestoreGatewayLimits, flushFirestoreGatewayState, MultiLayerCache, singleFlight } from './lib/firestore-gateway.mjs';
import { IntelligentActivityManager } from './lib/activity-manager.mjs';
import { IntelligentSyncScheduler } from './lib/sync-scheduler.mjs';
import {aggregateBattleStats, extractBattleRecords, normalizePlayerStats} from './lib/brawl-stats.mjs';
import {buildHouseAnalytics, analyticsDayKey} from './lib/house-analytics.mjs';
import {archiveBattles, archivedBattlesForMember, archiveSummary, archiveDayKey, compactBattle, battleTupleKey, dailyAggregates, migrateMemberBattles} from './lib/battle-archive.mjs';
import {applicationWasApproved, memberAccountEligible, memberApplicationLinked, findLinkableApplication, syncLinkedApplicationTag, accountRoles} from './lib/star-park-domain.mjs';
import {normalizeClubProfile, findDepartedClubMembers, appendClubTrophyPoint} from './lib/clubs.mjs';
import {buildMemberRosterPdf} from './lib/member-roster-pdf.mjs';
import {buildPersonalJournal, buildSeasonJournal, getSeasonState, sanitizeJournalIssue, cleanDisplayName, translateMode, translateRarity, translateClass, translateStatus} from './lib/journal-metrics.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const APP_VERSION = '7.7.9';
const PORT = Number(process.env.PORT || 4173);
const API_BASE = (process.env.BRAWL_STARS_API_BASE || 'https://bsproxy.royaleapi.dev/v1').replace(/\/+$/, '');
const CATALOG_API_URL = process.env.BRAWL_CATALOG_API_URL || 'https://api.brawlapi.com/v1/brawlers';
const API_TOKEN_RAW = String(process.env.BRAWL_STARS_API_TOKEN || '').trim();
const API_TOKEN = API_TOKEN_RAW.replace(/^Bearer\s+/i, '').replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').trim();
const API_TOKEN_VALID = API_TOKEN.length > 0 && !/\s/.test(API_TOKEN);
const SESSION_SECRET = process.env.STAR_PARK_SESSION_SECRET || '';
const WHATSAPP_COMMUNITY_URL = (()=>{try{const url=new URL(process.env.STAR_PARK_WHATSAPP_COMMUNITY_URL||'');return url.protocol==='https:'&&url.hostname==='chat.whatsapp.com'?url.href:null;}catch{return null;}})();
const OWNER_USERNAME = (process.env.STAR_PARK_OWNER_USERNAME || '').trim().toLowerCase();
const OWNER_EMAIL = (process.env.STAR_PARK_OWNER_EMAIL || '').trim().toLowerCase(); // compatibilidade temporária para o OWNER legado
const OWNER_PASSWORD = process.env.STAR_PARK_OWNER_PASSWORD || '';
const CATALOG_INTERVAL_RAW = Math.max(24,Number(process.env.BRAWLER_SYNC_INTERVAL_HOURS || 24));
const PLAYER_INTERVAL_RAW = Math.max(900,Number(process.env.STAR_PARK_PLAYER_SYNC_INTERVAL_SECONDS || 900));
const API_REQUEST_INTERVAL_RAW = Number(process.env.STAR_PARK_API_MIN_REQUEST_INTERVAL_MS || 300);
const CLUB_SYNC_INTERVAL_RAW = Math.max(240,Number(process.env.STAR_PARK_CLUB_SYNC_INTERVAL_MINUTES || 240));
const CATALOG_SYNC_INTERVAL_HOURS = Number.isFinite(CATALOG_INTERVAL_RAW) ? Math.min(336, Math.max(1, Math.round(CATALOG_INTERVAL_RAW))) : 6;
const PLAYER_SYNC_INTERVAL_SECONDS = Number.isFinite(PLAYER_INTERVAL_RAW) ? Math.min(3600, Math.max(30, Math.round(PLAYER_INTERVAL_RAW))) : 60;
const PLAYER_SYNC_INTERVAL_MS = PLAYER_SYNC_INTERVAL_SECONDS * 1000;
const API_MIN_REQUEST_INTERVAL_MS = Number.isFinite(API_REQUEST_INTERVAL_RAW) ? Math.min(5000, Math.max(100, Math.round(API_REQUEST_INTERVAL_RAW))) : 300;
const CLUB_SYNC_INTERVAL_MINUTES = Number.isFinite(CLUB_SYNC_INTERVAL_RAW) ? Math.min(1440, Math.max(5, Math.round(CLUB_SYNC_INTERVAL_RAW))) : 30;
const CLUB_SYNC_INTERVAL_MS = CLUB_SYNC_INTERVAL_MINUTES * 60 * 1000;
const DATA_DIR = process.env.STAR_PARK_DATA_DIR || path.join(ROOT, 'data');
const STORAGE_DRIVER = String(process.env.STAR_PARK_STORAGE_DRIVER || 'json').trim().toLowerCase();
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const CACHE_FILE = path.join(DATA_DIR, 'brawlers-cache.json');
const PUBLIC_DIR = path.join(ROOT, 'public');
// 7.7.6: imagens do mega pack fora do repositório. Só serve /mega-pack/
// se STAR_PARK_PACK_DIR apontar para a pasta do pack (prévia local ou
// volume); sem a variável, produção não expõe nada novo.
const PACK_DIR = process.env.STAR_PARK_PACK_DIR ? path.resolve(process.env.STAR_PARK_PACK_DIR) : null;
const SNAPSHOT_FILE = path.join(PUBLIC_DIR, 'brawlers.json');
const SUPPLEMENT_FILE = path.join(PUBLIC_DIR, 'brawlers-supplement.json');
const scrypt = promisify(crypto.scrypt);
const sessions = new Map();
const requestWindows = new Map();
let storeQueue = Promise.resolve();
let lastStoreRefreshCheckAt=0;
let lastStoreRefreshError=null;
let lastStorePersistenceAt=null;
let lastStorePersistenceError=null;
const STORE_REVISION_CHECK_INTERVAL_MS=Math.max(900_000,Math.min(3_600_000,Number(process.env.STAR_PARK_STORE_REVISION_CHECK_INTERVAL_MS)||900_000));
let officialApiQueue = Promise.resolve();
let nextOfficialApiRequestAt = 0;
let firestoreDb = null;
let roster = [];
let rosterSupplements = [];
let rosterSource = 'snapshot';
let lastSuccessfulSync = null;
let lastSyncError = null;
let catalogSyncInProgress = false;
let playerSyncInProgress = false;
let lastPlayerSyncAt = null;
let lastPlayerSyncError = null;
let lastPlayerSyncDurationMs = null;
let apiCooldownUntil = 0;
let apiCooldownStatus = 429;
let apiCooldownMessage = 'Aguardando a liberação do limite de consultas da API oficial.';let lastOfficialApiDiagnostic = null;
let lastOfficialApiSuccessAt = null;
let lastOfficialApiFailureAt = null;
let officialApiFailureCount = 0;
let clubSyncInProgress = false;
let lastClubSyncAt = null;
let lastClubSyncError = null;
const playerCache = new MultiLayerCache({l1TtlMs:30_000,l2TtlMs:300_000,maxEntries:1_000});
const activityManager = new IntelligentActivityManager();
const syncScheduler = new IntelligentSyncScheduler({activityManager,maxConcurrent:2,onError:(name,error)=>console.error(`[STAR PARK] Tarefa ${name} falhou:`,fmtError(error))});
const activitySignalLastByIp = new Map();
// ===== STAR PARK 7.4.0 — cofre, sobrevivência, fila, trava de atualização =====
const vault = new Vault(DATA_DIR);
let vaultMeta = emptyVaultMeta();
let survival = null; // {startedAt, reason, chargeMs} quando o banco está fora
let bootInfo = { source: 'unknown', bootReads: null, deferredCollections: [], at: null, warning: null };
let deployLockHeld = false;
const DEPLOY_READ_BUDGET = Math.max(200, Number(process.env.STAR_PARK_DEPLOY_READ_BUDGET) || 2000);
const survivalNow = () => survivalStatus(survival);
const chargeEnded = () => Boolean(survival && survivalNow().chargeEnded);
let vaultSaveTimer = null;
// Precisão do arquivo de partidas: se o battleArchive ficou deferred no
// boot (ou veio ausente do cofre), a cópia em memória é incompleta e
// NUNCA pode sobrescrever o Firestore nem o cofre como se fosse completa.
let battleArchiveIncomplete = false;
let battleArchiveDirtyDocIds = new Set(); // docs com partidas ainda não entregues ao Firestore
let vaultBattleArchiveSnapshot = null; // última cópia segura para gravar no cofre enquanto incompleto
const cloneJSON = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
function refreshArchiveDoc(doc) {
  doc.battles = (Array.isArray(doc.battles) ? doc.battles : []).slice()
    .sort((a, b) => a[0] - b[0] || battleTupleKey(a).localeCompare(battleTupleKey(b)));
  doc.count = doc.battles.length;
  doc.daily = dailyAggregates(doc.battles);
  doc.firstBattleAt = doc.battles.length ? new Date(doc.battles[0][0] * 1000).toISOString() : null;
  doc.lastBattleAt = doc.battles.length ? new Date(doc.battles.at(-1)[0] * 1000).toISOString() : null;
  return doc;
}
// União de arquivos por documento e por tupla: restaurar/drenar nunca apaga
// partida que já existe de um dos lados.
function unionBattleArchives(...lists) {
  const byId = new Map();
  for (const list of lists) {
    for (const doc of Array.isArray(list) ? list : []) {
      if (!doc || !doc.id) continue;
      let target = byId.get(doc.id);
      if (!target) {
        target = { ...cloneJSON(doc), battles: [] };
        byId.set(doc.id, target);
      }
      const known = new Set(target.battles.map(battleTupleKey));
      for (const tuple of Array.isArray(doc.battles) ? doc.battles : []) {
        const key = battleTupleKey(tuple);
        if (!known.has(key)) { known.add(key); target.battles.push(cloneJSON(tuple)); }
      }
    }
  }
  return [...byId.values()].map(refreshArchiveDoc)
    .sort((a, b) => String(a.memberId).localeCompare(String(b.memberId)) || String(a.month).localeCompare(String(b.month)));
}
function archiveKnownTupleKeys(memberId) {
  const known = new Set();
  for (const doc of Array.isArray(store.battleArchive) ? store.battleArchive : []) {
    if (doc?.memberId !== memberId) continue;
    for (const tuple of doc.battles || []) known.add(battleTupleKey(tuple));
  }
  return known;
}
// Partidas da janela ainda fora do arquivo (ex.: observadas enquanto o
// arquivo estava deferred): reconcilia sem contar uso de novo.
function archiveWindowMissing() {
  return (store.members || []).some((member) => {
    const known = archiveKnownTupleKeys(member.id);
    return (member.battleHistory || []).some((battle) => {
      const tuple = compactBattle(battle);
      return tuple && !known.has(battleTupleKey(tuple));
    });
  });
}
function persistVaultSoon() {
  if (vaultSaveTimer) return;
  vaultSaveTimer = setTimeout(() => { vaultSaveTimer = null; void persistVault(); }, 2_000);
  vaultSaveTimer.unref?.();
}
async function persistVault() {
  vaultMeta.gatewayState = exportFirestoreGatewayState();
  vaultMeta.sessions = [...sessions.entries()]
    .filter(([, s]) => s && s.expiresAt > Date.now())
    .map(([sessionId, s]) => ({ sessionId, userId: s.userId, csrf: s.csrf, expiresAt: s.expiresAt, ghostMemberId: s.ghostMemberId||null }));
  vaultMeta.survival = survival;
  vaultMeta.battleArchiveIncomplete = battleArchiveIncomplete;
  vaultMeta.battleArchiveDirtyDocIds = [...battleArchiveDirtyDocIds];
  const { __firestoreRevision, ...storeCopy } = store;
  if (battleArchiveIncomplete) {
    // Cofre sem o arquivo completo: preserva a cópia segura anterior (ou
    // omite a chave) e não reivindica a revisão atual — senão o próximo
    // boot abriria a cópia parcial como se fosse a verdade completa.
    if (Array.isArray(vaultBattleArchiveSnapshot)) storeCopy.battleArchive = cloneJSON(vaultBattleArchiveSnapshot);
    else delete storeCopy.battleArchive;
    return vault.save({ store: storeCopy, revision: null, meta: vaultMeta });
  }
  vaultBattleArchiveSnapshot = cloneJSON(store.battleArchive || []);
  return vault.save({ store: storeCopy, revision: __firestoreRevision ?? null, meta: vaultMeta });
}
function enterSurvival(reason) {
  if (survival) return survivalNow();
  survival = startSurvival({ reason: safeText(reason, 300) || 'Banco de dados indisponível.' });
  console.error('[STAR PARK] Modo sobrevivência iniciado. Carga de 12 horas de funcionamento sem o banco.');
  persistVaultSoon();
  return survivalNow();
}
async function exitSurvivalAndDrain() {
  if (!survival || !firestoreDb) return false;
  const queued = vaultMeta.writeQueue.length;
  const startedAt = survival.startedAt;
  if (queued) {
    // Entrega da fila: o estado do cofre (mais recente) vence, com registro.
    const pendingStore = JSON.parse(JSON.stringify(store));
    await mutateStoreInFirestore(firestoreDb, store, () => {
      // O arquivo nunca é substituído pela cópia da fila: união por tupla
      // com o que o banco tem agora (store já sincronizado na transação).
      const latestArchive = cloneJSON(store.battleArchive || []);
      syncStoreObject(store, pendingStore);
      store.battleArchive = unionBattleArchives(latestArchive, pendingStore.battleArchive || []);
      audit(null, 'Fila de sobrevivência entregue', `${queued} gravação(ões) aguardavam o banco e foram entregues na volta. Alteração mais recente venceu em conflitos.`);
    }, defaultStore, {
      origin: 'queue',
      protectedCollections: battleArchiveIncomplete ? ['battleArchive'] : [],
      forceDocuments: !battleArchiveIncomplete && battleArchiveDirtyDocIds.size ? { battleArchive: [...battleArchiveDirtyDocIds] } : null,
    });
    if ((store.__protectedCollectionsLoaded || []).includes('battleArchive')) {
      battleArchiveIncomplete = false;
      battleArchiveDirtyDocIds.clear();
      vaultBattleArchiveSnapshot = cloneJSON(store.battleArchive || []);
    } else if (!battleArchiveIncomplete) {
      battleArchiveDirtyDocIds.clear();
      vaultBattleArchiveSnapshot = cloneJSON(store.battleArchive || []);
    }
    vaultMeta.reconciliations = [...(vaultMeta.reconciliations || []), { at: nowISO(), queued, rule: 'mais-recente-vence' }].slice(-30);
    vaultMeta.writeQueue = [];
  }
  vaultMeta.survivalHistory = [...(vaultMeta.survivalHistory || []), {
    startedAt, endedAt: nowISO(), durationMs: Date.now() - Date.parse(startedAt), queuedDelivered: queued,
  }].slice(-30);
  survival = null;
  lastStoreRefreshError = null;
  lastStoreRefreshCheckAt = 0;
  lastStorePersistenceAt = nowISO();
  lastStorePersistenceError = null;
  console.info('[STAR PARK] Banco voltou. Modo sobrevivência encerrado e fila entregue.');
  await persistVault();
  return true;
}
let reconnectTimer = null;
function scheduleReconnect(delayMs = 60_000) {
  if (reconnectTimer || !survival) return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    if (!survival || !firestoreDb) return;
    try {
      await readStoreRevision(firestoreDb, { essential: false, origin: 'survival' });
      await exitSurvivalAndDrain();
    } catch {
      scheduleReconnect(Math.min(15 * 60_000, delayMs * 2)); // reconexão espaçada
    }
  }, delayMs);
  reconnectTimer.unref?.();
}
function namedSyncProblems() {
  const now = Date.now();
  return store.members
    .filter((m) => m.status === 'ACTIVE' && !m.hiddenAt && (!m.currentTrophiesCapturedAt || !['OK', 'PARTIAL'].includes(m.apiSyncStatus || 'PENDING')))
    .map((m) => ({
      id: m.id, displayName: m.displayName, playerTag: m.playerTag,
      status: m.apiSyncStatus || 'PENDING',
      reason: m.apiSyncError || 'Sincronização pendente ou com problema.',
      since: m.lastSyncAttemptAt || m.joinedAt || m.createdAt || null,
      ageMs: (m.lastSyncAttemptAt || m.joinedAt) ? Math.max(0, now - Date.parse(m.lastSyncAttemptAt || m.joinedAt)) : null,
    }));
}
function namedBaselinePending() {
  const now = Date.now();
  return store.members
    .filter((m) => m.status === 'ACTIVE' && !m.hiddenAt && m.baselineStatus === 'PENDING_CAPTURE')
    .map((m) => ({
      id: m.id, displayName: m.displayName, playerTag: m.playerTag,
      since: m.joinedAt || m.createdAt || null,
      ageMs: m.joinedAt ? Math.max(0, now - Date.parse(m.joinedAt)) : null,
      captureQueued: (vaultMeta.pendingCaptures || []).some((c) => c.memberId === m.id),
    }));
}
function gatewayPanelSnapshot() {
  const gateway = getFirestoreGatewaySnapshot();
  const today = deploysToday(vaultMeta.deploys);
  return {
    ok: true, appVersion: APP_VERSION, apiConfigured: API_TOKEN_VALID, gateway,
    protectionLevel: gateway.level,
    survival: survivalNow(),
    survivalHistory: (vaultMeta.survivalHistory || []).slice(-10),
    vault: vault.snapshot(),
    writeQueue: queueSnapshot(vaultMeta.writeQueue),
    reconciliations: (vaultMeta.reconciliations || []).slice(-10),
    boot: {...bootInfo,battleArchiveIncomplete,battleArchivePendingDocuments:battleArchiveDirtyDocIds.size},
    deploysToday: today,
    deployWarning: today.length >= 3 ? `Hoje já houve ${today.length} deploys. A trava recomenda esperar, salvo emergência.` : null,
    deployReadBudget: DEPLOY_READ_BUDGET,
    controls: vaultMeta.controls,
    syncProblems: namedSyncProblems(),
    baselinePending: namedBaselinePending(),
    pendingCaptures: vaultMeta.pendingCaptures || [],
    generatedAt: nowISO(),
    playerSync: (() => {
      const active = store.members.filter((m) => m.status === 'ACTIVE');
      const byStatus = {};
      for (const member of active) {
        const status = member.apiSyncStatus || 'PENDING';
        byStatus[status] = (byStatus[status] || 0) + 1;
      }
      return {
        lastSyncAt: lastPlayerSyncAt, lastError: lastPlayerSyncError, inProgress: playerSyncInProgress,
        heartbeat: vaultMeta.playerSyncHeartbeat || null,
        durationMs: lastPlayerSyncDurationMs,
        intervalSeconds: PLAYER_SYNC_INTERVAL_SECONDS,
        minRequestIntervalMs: API_MIN_REQUEST_INTERVAL_MS,
        activeMembers: active.length,
        updatedMembers: byStatus.OK || 0,
        partialMembers: byStatus.PARTIAL || 0,
        staleMembers: byStatus.STALE || 0,
        rateLimitedMembers: byStatus.RATE_LIMITED || 0,
        pendingMembers: byStatus.PENDING || 0,
        baselinePendingMembers: active.filter((m) => m.baselineStatus === 'PENDING_CAPTURE').length,
        baselineCapturedMembers: active.filter((m) => m.baselineStatus === 'CAPTURED').length,
        byStatus,
      };
    })(),
    catalogSync: {
      inProgress: catalogSyncInProgress, lastSyncAt: lastSuccessfulSync, lastError: lastSyncError,
      brawlers: roster.length, source: rosterSource, intervalHours: CATALOG_SYNC_INTERVAL_HOURS,
    },
    clubSync: {
      inProgress: clubSyncInProgress, lastSyncAt: lastClubSyncAt, lastError: lastClubSyncError,
      clubs: (store.clubs || []).filter((club) => !club.archivedAt).length,
      intervalMinutes: CLUB_SYNC_INTERVAL_MINUTES,
    },
    officialApi: {
      configured: API_TOKEN_VALID,
      cooldownUntil: apiCooldownUntil > Date.now() ? new Date(apiCooldownUntil).toISOString() : null,
      cooldownMessage: apiCooldownUntil > Date.now() ? apiCooldownMessage : null,
      lastSuccessAt: lastOfficialApiSuccessAt,
      lastFailureAt: lastOfficialApiFailureAt,
      consecutiveFailures: officialApiFailureCount,
    },
    syncScheduler: syncScheduler.snapshot(),
    activity: activityManager.snapshot(),
    storage: { driver: STORAGE_DRIVER, revision: store.__firestoreRevision ?? null, lastWriteAt: lastStorePersistenceAt, lastWriteError: lastStorePersistenceError },
    firebaseUsageUrl: 'https://console.firebase.google.com/',
    note: 'Números internos são estimativa do Gateway; o número oficial fica no Firebase Console (Firestore Database → Usage).',
  };
}
const MAINTENANCE_HTML = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>STAR PARK — voltamos já</title><style>body{font-family:system-ui,sans-serif;background:#10131f;color:#f5f1e6;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px}h1{font-size:2rem;margin:0 0 12px}p{opacity:.85;max-width:34rem;line-height:1.5}</style></head><body><main><h1>⭐ STAR PARK — voltamos já</h1><p>Estamos em manutenção temporária para proteger os dados da House. Nada foi perdido: assim que o banco voltar, o parque reabre sozinho, exatamente de onde parou.</p></main></body></html>`;


const defaultStore = () => ({
  users: [], applications: [], members: [], events: [], announcements: [], weeklyJournal: [], audit: [],
  privacyRequests: [], snapshots: [], messageLogs: [], accountRequests: [], memberExitArchive: [], clubs: [], clubExitArchive: [], battleArchive: [], masterAlerts: [], accessLog: [],
  settings: {recruitmentOpen:process.env.STAR_PARK_RECRUITMENT_OPEN_ON_BOOT==='true',recruitmentClosedMessage:'As inscrições estão temporariamente fechadas.',showNickname:true,showTag:false,showEvolution:true,reservationHours:72,syncIntervalHours:6,syncIntervalSeconds:60},
});
let store = defaultStore();

const MIME = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
const CLOCK_OFFSET_MS = Number(process.env.STAR_PARK_CLOCK_OFFSET_MS||0)||0;
const nowMs = () => Date.now()+CLOCK_OFFSET_MS;
const nowISO = () => new Date(nowMs()).toISOString();
const id = () => crypto.randomUUID();
const fmtError = (e) => e?.message || 'Não foi possível concluir a solicitação.';
const safeText = (v,max=200) => String(v ?? '').trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,max);
const cleanTag = (v) => String(v || '').replace(/^#/,'').replace(/\s+/g,'').toUpperCase();
const tagIsValid = (v) => /^[0289PYLQGRJCUV]{3,15}$/.test(cleanTag(v));
function normalizePhone(value){
  const raw=String(value||'').trim();
  const hasPlus=raw.startsWith('+');
  let digits=raw.replace(/\D/g,'');
  if(!hasPlus){
    if(/^\d{10,11}$/.test(digits))digits=`55${digits}`;
    else if(!/^55\d{10,11}$/.test(digits))return null;
  }
  return /^[1-9]\d{7,14}$/.test(digits)?`+${digits}`:null;
}
const validNumber = (v) => v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
function normalizeOwnedBrawlers(items){if(!Array.isArray(items))return [];const normalizeItems=list=>(Array.isArray(list)?list:[]).slice(0,20).map(value=>{if(typeof value==='number')return {id:validNumber(value)?Number(value):null,name:null};if(typeof value==='string')return {id:validNumber(value)?Number(value):null,name:validNumber(value)?null:(safeText(value,80)||null)};return {id:validNumber(value?.id)?Number(value.id):null,name:safeText(value?.name,80)||null};}).filter(item=>item.id!==null||item.name);return items.slice(0,120).map(b=>({id:b?.id??null,name:safeText(b?.name,80),trophies:validNumber(b?.trophies)?Number(b.trophies):null,highestTrophies:validNumber(b?.highestTrophies)?Number(b.highestTrophies):null,power:validNumber(b?.power)?Number(b.power):null,rank:validNumber(b?.rank)?Number(b.rank):null,gadgets:normalizeItems(b?.gadgets),starPowers:normalizeItems(b?.starPowers),gears:normalizeItems(b?.gears)})).filter(b=>b.name);}
const activeStatuses = new Set(['PENDING','IN_REVIEW','NEEDS_INFORMATION','APPROVED','AWAITING_WHATSAPP']);
const allowedAgeRanges = new Set(['12-14','15-17','18-24','25+']);
// 7.7.8: gênero exigido nas candidaturas novas, privado (só administração
// com permissão de dados privados, a mesma do telefone). Existentes sem
// gênero continuam válidas e regularizam pela lista rápida dos ADMs.
const GENDER_OPTIONS=[{value:'FEMININO',label:'Feminino'},{value:'MASCULINO',label:'Masculino'},{value:'NAO_BINARIO',label:'Não binário'},{value:'OUTRO',label:'Outro'},{value:'PREFIRO_NAO_INFORMAR',label:'Prefiro não informar'}];
function normalizeGender(value){
  const code=String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/[\s-]+/g,'_');
  return GENDER_OPTIONS.some(o=>o.value===code)?code:null;
}
const genderLabel=value=>GENDER_OPTIONS.find(o=>o.value===value)?.label||null;
const stripPrivateGender=record=>{const copy={...record};delete copy.gender;delete copy.genderRegularizedBy;delete copy.genderRegularizedAt;return copy;};
// Regularização de gênero é uma lista de uma vez só: quando a última pessoa
// da lista for regulada, a conclusão fica gravada nas configurações e a
// lista nunca mais aparece — nem se um registro antigo sem gênero surgir
// depois por restauração, importação ou divergência entre os sites.
const linkedGenderForMember=member=>{
  const linked=store.applications.find(item=>item.id===member.applicationId)
    ||store.applications.find(item=>item.memberId&&item.memberId===member.id)
    ||store.applications.find(item=>!item.archivedAt&&cleanTag(item.playerTag)===cleanTag(member.playerTag));
  return member.gender||linked?.gender||null;
};
const genderPendingItems=()=>{
  const items=[];
  for(const a of store.applications){
    if(a.gender||!activeStatuses.has(a.status))continue;
    items.push({kind:'application',id:a.id,name:a.displayName,detail:`Candidatura esperando · ${a.desiredBrawlerName||'Brawler não informado'}`,archived:Boolean(a.archivedAt)});
  }
  for(const m of store.members){
    if(m.hiddenAt||m.status==='LEFT'||linkedGenderForMember(m))continue;
    items.push({kind:'member',id:m.id,name:m.displayName,detail:`Membro da House · ${m.representedBrawlerName||'sem representante'}`});
  }
  return items;
};
const genderRegularizationComplete=()=>Boolean(store.settings?.genderRegularizationCompletedAt);
const genderRegularizationShouldComplete=()=>{
  if(genderRegularizationComplete()||genderPendingItems().length)return false;
  // Só conclui se já houve alguém regulado na lista: uma House vazia ou
  // ainda sem dados não pode travar a lista antes de ela existir.
  return store.members.some(m=>!m.hiddenAt&&m.status!=='LEFT'&&linkedGenderForMember(m))
    ||store.applications.some(a=>a.gender&&activeStatuses.has(a.status));
};
const finishGenderRegularizationIfComplete=()=>{
  if(genderRegularizationComplete())return true;
  if(!genderRegularizationShouldComplete())return false;
  store.settings={...(store.settings||{}),genderRegularizationCompletedAt:nowISO()};
  return true;
};
const ensureGenderRegularizationComplete=async()=>{
  if(genderRegularizationComplete())return true;
  if(!genderRegularizationShouldComplete())return false;
  try{await mutate(()=>{finishGenderRegularizationIfComplete();});}catch{}
  return genderRegularizationComplete()||genderRegularizationShouldComplete();
};
const roles = new Set(['OWNER','ADMIN','RECRUITER','MEMBER']);
const rolePermissions = {
  OWNER:['*'],
  ADMIN:['applications.read','applications.write','applications.phone','members.read','members.write','clubs.read','clubs.write','events.write','announcements.write','messages.write','users.read','users.write','privacy.read','settings.write','api.sync','audit.read'],
  MODERATOR:['applications.read','applications.write','members.read','events.write','announcements.write','messages.write','audit.read'],
  // 7.7.9 Recrutador (pacote enxuto): só a fila de candidaturas. Aprova,
  // confirma a entrada ativando o membro novo, recusa com motivo, vê o
  // telefone só de quem está se candidatando e regulariza gênero.
  // Nunca remove/suspende/encerra membro, nunca promove, nunca apaga,
  // nunca vê telefone de membro antigo e nunca entra no Gateway.
  RECRUITER:['applications.read','recruiter.decide','recruiter.gender'],
  MEMBER:['member.self'],
};
const isRecruiter=user=>accountRoles(user).includes('RECRUITER');
const isRecruiterOnly=user=>isRecruiter(user)&&!accountRoles(user).some(r=>['OWNER','ADMIN','MODERATOR'].includes(r));
function hasPermission(user, permission){
  if(!user||user.disabled)return false;
  const roles=accountRoles(user);
  if(user.role==='OWNER'&&roles.includes('OWNER'))return true;
  const granted=[...roles.flatMap(r=>rolePermissions[r]||[]),...(Array.isArray(user.permissions)?user.permissions.filter(item=>item!=='*'):[])];
  return granted.includes(permission)||(['clubs.read','clubs.write'].includes(permission)&&roles.includes('ADMIN'))||(permission==='member.self'&&roles.includes('MEMBER'));
}
function requirePermission(user, permission){if(!user)throw httpError(401,'Faça login para continuar.');if(!hasPermission(user,permission))throw httpError(403,'Sua conta não tem permissão para esta ação.');}
function httpError(status,message){const e=new Error(message);e.status=status;return e;}
function publicUser(user){const roles=accountRoles(user);const permissions=new Set([...roles.flatMap(r=>rolePermissions[r]||[]),...(user.permissions||[])].filter(x=>x!=='*'));if(roles.includes('MEMBER'))permissions.add('member.self');return {id:user.id,name:user.name,username:user.username||null,usernameSetupRequired:Boolean(user.usernameSetupRequired||(!user.username&&user.legacyLoginEmail)),role:user.role,roles,memberId:user.memberId||null,disabled:Boolean(user.disabled),mustChangePassword:Boolean(user.mustChangePassword),permissions:[...permissions],createdAt:user.createdAt,primaryOwner:isPrimaryOwner(user),adminSince:user.adminSince||null,ownerPromotionPending:user.ownerPromotionPending?{requestedAt:user.ownerPromotionPending.requestedAt,effectiveAt:user.ownerPromotionPending.effectiveAt,requestedByName:user.ownerPromotionPending.requestedByName||null,requestedById:user.ownerPromotionPending.requestedById||null}:null,ownerPromotionEligibility:ownerPromotionEligibility(user)};}
function defaultPermissions(role){return rolePermissions[role]||[];}

async function readJSON(file,fallback){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch{return fallback;}}
async function saveStore(){if(firestoreDb)throw new Error('saveStore local não pode ser usado com Firestore.');await fs.mkdir(DATA_DIR,{recursive:true});const temp=`${STORE_FILE}.${process.pid}.tmp`;await fs.writeFile(temp,JSON.stringify(store,null,2),{mode:0o600});await fs.rename(temp,STORE_FILE);}
async function mutate(fn,{essential=true,origin='admin',label=null}={}){const run=storeQueue.then(async()=>{
  if(firestoreDb&&survival){
    // Sobrevivência: aplica localmente, guarda no cofre e enfileira a entrega.
    const result=await fn();
    vaultMeta.writeQueue=enqueueWrite(vaultMeta.writeQueue,{origin,label:label||'Gravação durante o modo sobrevivência'});
    await persistVault();
    return result;
  }
  if(firestoreDb){try{
    const incompleteAtStart=battleArchiveIncomplete;
    // Docs do arquivo com partidas ainda não entregues: se a transação
    // reler o banco (revisão mudou), a união recoloca essas partidas sobre
    // a base completa em vez de a releitura apagá-las da memória.
    const localDirtyDocs=incompleteAtStart?cloneJSON((store.battleArchive||[]).filter(doc=>battleArchiveDirtyDocIds.has(doc.id))):[];
    const wrapped=async()=>{const result=await fn();if(incompleteAtStart&&localDirtyDocs.length)store.battleArchive=unionBattleArchives(store.battleArchive||[],localDirtyDocs);return result;};
    const result=await mutateStoreInFirestore(firestoreDb,store,wrapped,defaultStore,{essential,origin,
      protectedCollections:incompleteAtStart?['battleArchive']:[],
      forceDocuments:!incompleteAtStart&&battleArchiveDirtyDocIds.size?{battleArchive:[...battleArchiveDirtyDocIds]}:null});
    if((store.__protectedCollectionsLoaded||[]).includes('battleArchive')){
      battleArchiveIncomplete=false;battleArchiveDirtyDocIds.clear();vaultBattleArchiveSnapshot=cloneJSON(store.battleArchive||[]);
    }else if(!incompleteAtStart){
      battleArchiveDirtyDocIds.clear();vaultBattleArchiveSnapshot=cloneJSON(store.battleArchive||[]);
    }
    lastStorePersistenceAt=nowISO();lastStorePersistenceError=null;persistVaultSoon();return result;}catch(error){
    lastStorePersistenceError=error.code||fmtError(error);
    console.error('[STAR PARK] Falha ao persistir no Firestore:',lastStorePersistenceError);
    if(error.code!=='FIRESTORE_GATEWAY_BUDGET_PROTECTED'&&!(error.status>=400&&error.status<500)&&!survival){enterSurvival(fmtError(error));scheduleReconnect();}
    throw error;
  }}
  const result=await fn();await saveStore();battleArchiveDirtyDocIds.clear();vaultBattleArchiveSnapshot=cloneJSON(store.battleArchive||[]);persistVaultSoon();return result;
});storeQueue=run.catch(()=>{});return run;}
// Entrega docs pendentes do arquivo e arquiva a janela de quem ficou fora
// enquanto o arquivo estava deferred. Sem dupla contagem de uso.
let archiveReconcileScheduled=false;
function scheduleArchiveReconciliation(){
  if(archiveReconcileScheduled||battleArchiveIncomplete||survival)return;
  if(!battleArchiveDirtyDocIds.size&&!archiveWindowMissing())return;
  archiveReconcileScheduled=true;
  setImmediate(()=>{archiveReconcileScheduled=false;
    mutate(()=>{if(!Array.isArray(store.battleArchive))store.battleArchive=[];let added=0;for(const member of store.members)added+=migrateMemberBattles(store.battleArchive,member);if(added)audit(null,'Arquivo de partidas reconciliado',`${added} partida(s) da janela atual entraram no arquivo permanente sem dupla contagem.`);},{essential:false,origin:'players',label:'Reconciliação do arquivo de partidas'})
      .catch(error=>console.error('[STAR PARK] Reconciliação do arquivo falhou:',fmtError(error)));
  });
}
let refreshInFlight=null;
async function refreshStoreIfNeeded(){if(!firestoreDb||survival||!canRunBackgroundFirestoreWork())return;if(refreshInFlight)return refreshInFlight;const run=storeQueue.then(async()=>{if(Date.now()-lastStoreRefreshCheckAt<STORE_REVISION_CHECK_INTERVAL_MS&&!battleArchiveIncomplete){if(lastStoreRefreshError)throw lastStoreRefreshError;return;}lastStoreRefreshCheckAt=Date.now();try{
  if(battleArchiveIncomplete){
    // Completa só o arquivo (1 consulta), preservando apenas os docs com
    // partidas locais ainda não entregues; o resto vem do banco.
    const localDirtyDocs=cloneJSON((store.battleArchive||[]).filter(doc=>battleArchiveDirtyDocIds.has(doc.id)));
    const loaded=await loadCollectionFromFirestore(firestoreDb,'battleArchive',{essential:false,origin:'refresh'});
    const union=unionBattleArchives(loaded,localDirtyDocs);
    const loadedById=new Map(loaded.map(doc=>[doc.id,new Set((doc.battles||[]).map(battleTupleKey))]));
    battleArchiveDirtyDocIds=new Set(union.filter(doc=>{const known=loadedById.get(doc.id);return !known||doc.battles.some(tuple=>!known.has(battleTupleKey(tuple)));}).map(doc=>doc.id));
    store.battleArchive=union;battleArchiveIncomplete=false;vaultBattleArchiveSnapshot=cloneJSON(union);
    bootInfo={...bootInfo,deferredCollections:(bootInfo.deferredCollections||[]).filter(name=>name!=='battleArchive')};
    console.info('[STAR PARK] Arquivo de partidas completado a partir do Firestore:',union.length,'documento(s).');
    persistVaultSoon();scheduleArchiveReconciliation();
  }
  const pendingArchiveDocs=cloneJSON((store.battleArchive||[]).filter(doc=>battleArchiveDirtyDocIds.has(doc.id)));
  beforeFirestoreOperation('reads',1,{essential:false});const changed=await refreshStoreFromFirestoreIfChanged(firestoreDb,store,defaultStore,{essential:false});lastStoreRefreshError=null;if(changed){if(pendingArchiveDocs.length)store.battleArchive=unionBattleArchives(store.battleArchive||[],pendingArchiveDocs);console.info('[STAR PARK] Dados atualizados a partir de outra instância. Revisão:',store.__firestoreRevision);scheduleArchiveReconciliation();}
}catch(error){if(error.code==='FIRESTORE_GATEWAY_BUDGET_PROTECTED'){lastStoreRefreshError=null;return;}lastStoreRefreshError=error;console.error('[STAR PARK] Falha ao verificar a revisão do Firestore:',error.code||fmtError(error));if(!survival){enterSurvival(fmtError(error));scheduleReconnect();}return;}});storeQueue=run.catch(()=>{});refreshInFlight=run.finally(()=>{refreshInFlight=null;});return refreshInFlight;}
const sleep=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
async function syncAllMembers(){
  if(!API_TOKEN_VALID)return {ok:false,reason:'API_NOT_CONFIGURED'};
  if(playerSyncInProgress)return {ok:true,skipped:true,reason:'SYNC_ALREADY_RUNNING'};
  if(Date.now()<apiCooldownUntil)return {ok:false,skipped:true,reason:'API_COOLDOWN',retryAt:new Date(apiCooldownUntil).toISOString()};
  playerSyncInProgress=true;
  const startedAt=Date.now();
  const snapshotOf=(m)=>({id:m.id,displayName:m.displayName,playerTag:m.playerTag,gameNickname:m.gameNickname,baselineStatus:m.baselineStatus,currentTrophies:m.currentTrophies,currentTrophiesCapturedAt:m.currentTrophiesCapturedAt,recentBattles:cloneJSON(m.recentBattles||[]),lastBattleLogSyncAt:m.lastBattleLogSyncAt||null});
  const activeAll=store.members.filter(m=>m.status==='ACTIVE');
  // Sem tag válida fica fora da rodada: não vira STALE nem derruba o ok.
  const active=activeAll.filter(m=>tagIsValid(m.playerTag)).map(snapshotOf);
  const skippedInvalidTag=activeAll.length-active.length;
  const successful=[],failed=[];
  try{
    for(let index=0;index<active.length;index++){
      const member=active[index];
      try{
        const refresh=await refreshMember(member);
        successful.push({memberId:member.id,playerTag:member.playerTag,refresh});
      }catch(error){
        failed.push({memberId:member.id,playerTag:member.playerTag,displayName:member.displayName,error:fmtError(error),status:Number(error.status)||0});
        if(Number(error.status)===429){
          for(const waiting of active.slice(index+1))failed.push({memberId:waiting.id,playerTag:waiting.playerTag,displayName:waiting.displayName,error:apiCooldownMessage,status:apiCooldownStatus});
          break;
        }
      }
      if(Date.now()<apiCooldownUntil){
        for(const waiting of active.slice(index+1))failed.push({memberId:waiting.id,playerTag:waiting.playerTag,displayName:waiting.displayName,error:apiCooldownMessage,status:apiCooldownStatus});
        break;
      }
    }
    await mutate(()=>{
      for(const item of successful){
        const current=store.members.find(m=>m.id===item.memberId&&m.status==='ACTIVE');
        // Corrida de tag: dado capturado para outra tag nunca grava neste membro.
        if(!current||cleanTag(current.playerTag)!==cleanTag(item.playerTag))continue;
        const ignoredMetadata=new Set(['currentTrophiesCapturedAt','lastSyncAttemptAt','lastBattleLogSyncAt','baselineCapturedAt']);
        const meaningfulChange=Object.entries(item.refresh.updates).some(([key,value])=>!ignoredMetadata.has(key)&&JSON.stringify(current[key])!==JSON.stringify(value));
        const knownBefore=new Set((current.battleHistory||[]).map(b=>b.id));
        const hasNewBattle=(item.refresh.battleRecords||[]).some(battle=>!knownBefore.has(battle.id));
        const knownTuples=archiveKnownTupleKeys(current.id);
        const archiveMissing=(item.refresh.battleRecords||[]).some(battle=>{const tuple=compactBattle(battle);return tuple&&!knownTuples.has(battleTupleKey(tuple));});
        if(!meaningfulChange&&!(item.refresh.snapshots||[]).length&&!hasNewBattle&&!archiveMissing)continue;
        if(meaningfulChange||(item.refresh.snapshots||[]).length||hasNewBattle){
          const previousTrophies=current.currentTrophies;
          const previousTrophiesAt=current.currentTrophiesCapturedAt;
          Object.assign(current,item.refresh.updates);
          if(item.refresh.snapshots?.length)store.snapshots.push(...item.refresh.snapshots);
          const history=Array.isArray(current.trophyHistory)?current.trophyHistory.slice():[];
          if(!history.length&&validNumber(previousTrophies))history.push({trophies:Number(previousTrophies),capturedAt:previousTrophiesAt||null,source:'profile-cache'});
          const nextTrophies=item.refresh.updates.currentTrophies;
          const lastHistory=history.at(-1);
          if(validNumber(nextTrophies)&&(!lastHistory||Number(lastHistory.trophies)!==Number(nextTrophies)))history.push({trophies:Number(nextTrophies),capturedAt:item.refresh.updates.currentTrophiesCapturedAt,source:'brawl-stars-api'});
          current.trophyHistory=history.slice(-180);
        }
        // Todas as partidas são oferecidas ao arquivo (sem pré-filtro pela
        // janela); ele deduplica e o uso só conta o que ele realmente adiciona.
        applyBattleRecords(current,item.refresh.battleRecords||[]);
      }
      for(const item of failed){
        const current=store.members.find(m=>m.id===item.memberId);
        if(!current||cleanTag(current.playerTag)!==cleanTag(item.playerTag))continue;
        const nextStatus=item.status===429?'RATE_LIMITED':'STALE';
        if(current.apiSyncStatus!==nextStatus||current.apiSyncError!==item.error){current.apiSyncStatus=nextStatus;current.apiSyncError=item.error;current.lastSyncAttemptAt=nowISO();}
        if(!store.audit.some(a=>a.action==='Falha na sincronização automática'&&a.detail.startsWith(`${item.displayName}:`)&&Date.now()-Date.parse(a.at)<15*60*1000))audit(null,'Falha na sincronização automática',`${item.displayName}: ${item.error}`);
      }
      store.snapshots=store.snapshots.slice(-50000);
    },{essential:false,origin:'players',label:'Sincronização de jogadores'});
    const partial=successful.filter(item=>item.refresh.updates.apiSyncStatus==='PARTIAL').length;
    lastPlayerSyncAt=nowISO();
    lastPlayerSyncError=failed.length||partial?`${failed.length} falha(s) e ${partial} perfil(is) parcial(is) na última rodada.${failed[0]?.error?` Primeira falha: ${failed[0].error}`:''}`:null;
    lastPlayerSyncDurationMs=Date.now()-startedAt;
    vaultMeta.playerSyncHeartbeat={at:lastPlayerSyncAt,ok:failed.length===0,updated:successful.length,partial,failed:failed.length,skippedInvalidTag,error:lastPlayerSyncError,durationMs:lastPlayerSyncDurationMs};
    persistVaultSoon();
    return {ok:failed.length===0,activeMembers:activeAll.length,eligibleMembers:active.length,skippedInvalidTag,updated:successful.length,partial,failed:failed.length,durationMs:lastPlayerSyncDurationMs};
  }catch(error){
    lastPlayerSyncError=fmtError(error);lastPlayerSyncDurationMs=Date.now()-startedAt;
    vaultMeta.playerSyncHeartbeat={at:nowISO(),ok:false,updated:0,partial:0,failed:active.length,skippedInvalidTag,error:lastPlayerSyncError,durationMs:lastPlayerSyncDurationMs};
    persistVaultSoon();
    throw error;
  }finally{playerSyncInProgress=false;}
}
async function expireAbandonedReservations(){const now=Date.now();const expired=store.applications.filter(a=>a.status==='PENDING'&&a.reservationExpiresAt&&Date.parse(a.reservationExpiresAt)<now);if(!expired.length)return;await mutate(()=>{for(const app of expired){app.status='CANCELLED';app.updatedAt=nowISO();app.history.push({status:'CANCELLED',at:nowISO(),by:'Sistema',reason:'Reserva expirada por candidatura sem início de análise.'});audit(null,'Reserva expirada',`${app.displayName} • ${app.desiredBrawlerName}`);}});}
async function initStore(){
  if(process.env.NODE_ENV==='production'&&STORAGE_DRIVER!=='firestore')throw new Error('Em produção, STAR_PARK_STORAGE_DRIVER deve ser firestore. O armazenamento JSON é somente para desenvolvimento.');
  // Cofre primeiro: contador, sessões, fila e sobrevivência restaurados
  // antes de qualquer leitura no banco (contador não zera no deploy).
  const vaultData=await vault.load().catch(()=>null);
  if(vaultData?.meta){vaultMeta={...emptyVaultMeta(),...vaultData.meta};if(vaultMeta.gatewayState)importFirestoreGatewayState(vaultMeta.gatewayState);
    // 7.6.12: a última rodada de jogadores sobrevive ao deploy pelo cofre.
    if(vaultMeta.playerSyncHeartbeat?.at){lastPlayerSyncAt=vaultMeta.playerSyncHeartbeat.at;lastPlayerSyncError=vaultMeta.playerSyncHeartbeat.ok?null:(vaultMeta.playerSyncHeartbeat.error||'A última rodada de jogadores teve problema.');lastPlayerSyncDurationMs=vaultMeta.playerSyncHeartbeat.durationMs??null;}}
  if(vaultMeta.survival)survival=vaultMeta.survival;
  battleArchiveIncomplete=vaultMeta.battleArchiveIncomplete===true;
  battleArchiveDirtyDocIds=new Set(Array.isArray(vaultMeta.battleArchiveDirtyDocIds)?vaultMeta.battleArchiveDirtyDocIds:[]);
  vaultBattleArchiveSnapshot=Array.isArray(vaultData?.store?.battleArchive)?cloneJSON(vaultData.store.battleArchive):null;
  for(const s of vaultMeta.sessions||[]){if(s?.sessionId&&s.expiresAt>Date.now())sessions.set(s.sessionId,{userId:s.userId,csrf:s.csrf,expiresAt:s.expiresAt,ghostMemberId:s.ghostMemberId||null});}
  const readsBeforeBoot=getFirestoreGatewaySnapshot().usage.reads.used;
  if(STORAGE_DRIVER==='firestore'){
    const {createFirestoreDb}=await import('./lib/firebase-admin.mjs');
    firestoreDb=await createFirestoreDb(process.env);
    const economicBoot=vaultMeta.controls?.forceEconomic||!canRunBackgroundFirestoreWork();
    try{
      const remoteRevision=await readStoreRevision(firestoreDb,{origin:'boot'});
      if(vaultData&&vaultData.revision===remoteRevision&&!survival&&Array.isArray(vaultData.store.battleArchive)&&!battleArchiveIncomplete){
        // Revisão igual à do cofre e arquivo presente/completo: abre da cópia.
        syncStoreObject(store,{...defaultStore(),...vaultData.store,settings:{...defaultStore().settings,...(vaultData.store.settings||{})},__firestoreRevision:remoteRevision});
        battleArchiveIncomplete=false;vaultBattleArchiveSnapshot=cloneJSON(store.battleArchive||[]);
        bootInfo={source:'vault',bootReads:getFirestoreGatewaySnapshot().usage.reads.used-readsBeforeBoot,deferredCollections:[],at:nowISO(),warning:null};
        console.log('[STAR PARK] Abertura pelo cofre: revisão igual, sem reler o banco.');
      }else{
        const budget=economicBoot?Math.min(DEPLOY_READ_BUDGET,600):DEPLOY_READ_BUDGET;
        const {store:loaded,readsUsed,deferredCollections}=await loadStoreInWaves(firestoreDb,defaultStore,{origin:'boot',readBudget:budget,fallbackStore:vaultData?.store||null});
        syncStoreObject(store,loaded);
        battleArchiveIncomplete=deferredCollections.includes('battleArchive');
        if(!battleArchiveIncomplete)vaultBattleArchiveSnapshot=cloneJSON(store.battleArchive||[]);
        else console.warn('[STAR PARK] Arquivo de partidas deferred neste boot: cópia parcial protegida, nenhuma gravação do arquivo até completar.');
        bootInfo={source:vaultData?'waves-with-vault':'waves-full',bootReads:readsUsed+1,deferredCollections,at:nowISO(),warning:vaultData?null:'Cofre ausente neste disco: carga completa feita uma vez e cofre reconstruído. Monte um volume persistente em STAR_PARK_DATA_DIR para o deploy abrir com ~1 leitura.'};
        if(survival)await exitSurvivalAndDrain().catch(error=>console.error('[STAR PARK] Falha ao entregar fila na abertura:',fmtError(error)));
      }
    }catch(error){
      if(!vaultData)throw error;
      // Banco fora no boot: abre do cofre em modo sobrevivência (12h).
      syncStoreObject(store,{...defaultStore(),...vaultData.store,settings:{...defaultStore().settings,...(vaultData.store.settings||{})},__firestoreRevision:vaultData.revision??0});
      if(!Array.isArray(vaultData.store.battleArchive))battleArchiveIncomplete=true;
      enterSurvival(fmtError(error));
      bootInfo={source:'vault-survival',bootReads:getFirestoreGatewaySnapshot().usage.reads.used-readsBeforeBoot,deferredCollections:battleArchiveIncomplete?['battleArchive']:[],at:nowISO(),warning:'Banco indisponível na abertura: site aberto pelo cofre em modo sobrevivência.'};
      scheduleReconnect();
      console.error('[STAR PARK] Banco indisponível no boot; aberto pelo cofre em sobrevivência.');
    }
    console.log('[STAR PARK] Persistência Firestore conectada.');
  }else if(STORAGE_DRIVER==='json'){
    await fs.mkdir(DATA_DIR,{recursive:true});
    const loaded=await readJSON(STORE_FILE,null);
    battleArchiveIncomplete=false;
    if(loaded&&typeof loaded==='object'){syncStoreObject(store,{...defaultStore(),...loaded,settings:{...defaultStore().settings,...(loaded.settings||{})}});store.weeklyJournal=Array.isArray(loaded.weeklyJournal)?loaded.weeklyJournal:[];reconcileJournalStore();}
    else await saveStore();
    vaultBattleArchiveSnapshot=cloneJSON(store.battleArchive||[]);
  }else{
    throw new Error('STAR_PARK_STORAGE_DRIVER inválido. Use json ou firestore.');
  }
  const needsIdentityMigration=!Array.isArray(store.memberExitArchive)||store.users.some(account=>account.email||(!account.username&&account.legacyLoginEmail&&!account.usernameSetupRequired)||(accountRoles(account).includes('ADMIN')&&!(account.permissions||[]).includes('applications.phone')))||store.accountRequests.some(request=>request.email)||store.applications.some(application=>application.phoneType);
  if(needsIdentityMigration){
    await mutate(()=>{
      store.memberExitArchive=Array.isArray(store.memberExitArchive)?store.memberExitArchive:[];
      for(const account of store.users){
        if(account.email){
          if(!account.username){account.legacyLoginEmail=String(account.email).trim().toLowerCase();account.usernameSetupRequired=true;}
          delete account.email;
        }
        if(account.username){delete account.legacyLoginEmail;account.usernameSetupRequired=false;}
        else if(account.legacyLoginEmail){account.usernameSetupRequired=true;}
      }
      for(const request of store.accountRequests){
        if(request.email){delete request.email;if(!request.username&&request.status==='PENDING'){request.status='NEEDS_USERNAME';request.salt=null;request.passwordHash=null;request.reviewReason='A solicitação antiga precisa ser refeita com nome de usuário. Nenhum dado de acesso foi liberado.';}}
      }
      for(const application of store.applications){delete application.phoneType;}
      for(const account of store.users){if(accountRoles(account).includes('ADMIN')){account.permissions=Array.isArray(account.permissions)?account.permissions:[...defaultPermissions(account.role)];if(!account.permissions.includes('applications.phone'))account.permissions.push('applications.phone');}}
      for(const member of store.members){if(member.status==='LEFT'&&!member.hiddenAt)member.hiddenAt=member.statusUpdatedAt||member.updatedAt||member.joinedAt||nowISO();}
      audit(null,'Migração de identidade e arquivo 6.0.0','Contas novas passam a usar nome de usuário; registros antigos foram preservados para migração segura.');
    });
  }
  const legacyModerators=store.users.filter(u=>u.role==='MODERATOR');
  if(legacyModerators.length){
    await mutate(()=>{for(const account of store.users){if(account.role==='MODERATOR'){account.role='ADMIN';account.permissions=defaultPermissions('ADMIN');account.roleMigratedAt=nowISO();audit(null,'Cargo legado convertido para Administração',account.name||account.email||account.id);}}});
    console.info(`[STAR PARK] ${legacyModerators.length} conta(s) MODERATOR convertida(s) para ADMIN.`);
  }
  const legacyActivatedApplications=store.applications.filter(application=>application.status==='ACTIVE'&&!applicationWasApproved(application)&&!(Array.isArray(application.history)&&application.history.some(entry=>entry?.status==='REJECTED')));
  for(let offset=0;offset<legacyActivatedApplications.length;offset+=100){
    const batchIds=new Set(legacyActivatedApplications.slice(offset,offset+100).map(application=>application.id));
    await mutate(()=>{for(const application of store.applications.filter(item=>batchIds.has(item.id)&&item.status==='ACTIVE'&&!applicationWasApproved(item)&&!(Array.isArray(item.history)&&item.history.some(entry=>entry?.status==='REJECTED')))){application.history=Array.isArray(application.history)?application.history:[];const activation=application.history.find(entry=>entry?.status==='ACTIVE');const approval={status:'APPROVED',at:activation?.at||application.updatedAt||application.createdAt||nowISO(),by:'Migração Star Park 6.0.0',reason:'Elegibilidade preservada: a entrada já havia sido ativada após confirmação manual no fluxo anterior.'};const activeIndex=application.history.findIndex(entry=>entry?.status==='ACTIVE');application.history.splice(activeIndex>=0?activeIndex:application.history.length,0,approval);audit(null,'Aprovação histórica preservada',`${application.displayName} • ${application.playerTag}`);}});
  }
  if(legacyActivatedApplications.length)console.info(`[STAR PARK] ${legacyActivatedApplications.length} membro(s) já ativado(s) tiveram a aprovação histórica preservada.`);
  const bypassedApplications=store.applications.filter(application=>application.status==='AWAITING_WHATSAPP'&&!applicationWasApproved(application));
  for(let offset=0;offset<bypassedApplications.length;offset+=100){
    const batchIds=new Set(bypassedApplications.slice(offset,offset+100).map(application=>application.id));
    await mutate(()=>{for(const application of store.applications.filter(item=>batchIds.has(item.id)&&item.status==='AWAITING_WHATSAPP'&&!applicationWasApproved(item))){application.status='PENDING';application.updatedAt=nowISO();application.reservationExpiresAt=null;application.history=Array.isArray(application.history)?application.history:[];application.history.push({status:'PENDING',at:nowISO(),by:'Sistema 6.0.0',reason:'Revisão de segurança: a candidatura não tinha registro de aprovação administrativa.'});audit(null,'Candidatura devolvida para análise',`${application.displayName} • ${application.playerTag}`);}});
  }
  if(bypassedApplications.length)console.info(`[STAR PARK] ${bypassedApplications.length} candidatura(s) sem aprovação explícita voltaram para análise.`);
  if(OWNER_PASSWORD&&(OWNER_USERNAME||OWNER_EMAIL)){
  if(OWNER_PASSWORD.length<14)console.warn('[STAR PARK] OWNER_PASSWORD deve ter pelo menos 14 caracteres. Conta OWNER não foi inicializada.');
  else{
    let existingOwner=store.users.find(account=>account.role==='OWNER');
    if(existingOwner&&OWNER_USERNAME&&!existingOwner.username){
      await mutate(()=>{const current=store.users.find(account=>account.id===existingOwner.id);if(current&&!current.username){if(store.users.some(account=>account.id!==current.id&&account.username===OWNER_USERNAME))throw new Error('STAR_PARK_OWNER_USERNAME já pertence a outra conta.');current.username=OWNER_USERNAME;delete current.legacyLoginEmail;current.usernameSetupRequired=false;audit(null,'Migração da conta principal','Nome de usuário administrativo configurado por variável de ambiente.');}});
    }else if(!existingOwner){
      const salt=crypto.randomBytes(16).toString('hex');
      const hash=await scrypt(OWNER_PASSWORD,salt,64);
      const owner={id:id(),name:'Conta principal da Star Park',username:OWNER_USERNAME||null,legacyLoginEmail:OWNER_USERNAME?null:OWNER_EMAIL||null,usernameSetupRequired:!OWNER_USERNAME,role:'OWNER',primaryOwner:true,permissions:['*'],salt,passwordHash:hash.toString('hex'),createdAt:nowISO(),disabled:false};
      await mutate(()=>{if(!store.users.some(account=>account.role==='OWNER'&&(account.username===OWNER_USERNAME||(OWNER_EMAIL&&account.legacyLoginEmail===OWNER_EMAIL))))store.users.push(owner);});
      console.log('[STAR PARK] Conta OWNER inicial verificada/criada sem expor e-mail no perfil público.');
    }
  }
}
  // 7.7.4: migração única da janela atual (até 100/membro) para o
  // arquivo permanente, sem dupla contagem (dedupe por tupla). Roda uma
  // vez; o marcador fica em settings e o arquivo cresce daí em diante.
  if (!store.settings?.battleArchiveMigratedAt && !battleArchiveIncomplete && !survival) {
    await mutate(() => {
      if (!Array.isArray(store.battleArchive)) store.battleArchive = [];
      let migrated = 0;
      for (const member of store.members) migrated += migrateMemberBattles(store.battleArchive, member);
      store.settings = { ...store.settings, battleArchiveMigratedAt: nowISO(), battleArchiveMigratedBattles: migrated };
      audit(null, 'Arquivo permanente de partidas criado (7.7.4)', `${migrated} partida(s) da janela atual arquivadas sem dupla contagem; daqui em diante nenhuma partida observada é descartada.`);
    }, { essential: false, origin: 'players', label: 'Migração do arquivo de partidas' }).catch(error => console.error('[STAR PARK] Migração do arquivo de partidas falhou:', fmtError(error)));
  }
  scheduleArchiveReconciliation();
  await ensurePrimaryOwnerMark().catch(error=>console.error('[STAR PARK] Falha ao marcar conta principal:',fmtError(error)));
}
function stableKey(name){return String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
function safeAssetUrl(value){
  if(typeof value!=='string')return null;
  try{const u=new URL(value);return u.protocol==='https:'&&['cdn.brawlify.com','cdn-misc.brawlify.com','cdn.brawlhub.gg'].includes(u.hostname)?u.href:null;}catch{return null;}
}
function normalizeRoster(payload){
  let entries=Array.isArray(payload)?payload:(payload?.list||payload?.items||payload?.brawlers||[]);
  if(!Array.isArray(entries)||!entries.length)throw new Error('A fonte do catálogo não retornou uma lista válida.');
  // Ignore time-limited/removed brawlers marked as not released, then merge current official-release supplements.
  entries=entries.filter(item=>item?.released!==false);
  const keyOf=item=>safeText(item?.key||item?.hash?.toLowerCase?.()||stableKey(item?.name||''),90);
  const positions=new Map();
  entries.forEach((item,index)=>{const key=keyOf(item);if(key&&!positions.has(key))positions.set(key,index);});
  for(const extra of rosterSupplements){
    const key=keyOf(extra);
    if(!key)continue;
    if(positions.has(key)){
      const index=positions.get(key);
      // A hand-maintained launch supplement enriches a snapshot entry when the live source is late.
      const fill=Object.fromEntries(Object.entries(extra).filter(([field,value])=>value!==undefined&&value!==null&&value!==''&&(entries[index][field]===undefined||entries[index][field]===null||entries[index][field]==='')));
      entries[index]={...entries[index],...fill};
    }else{positions.set(key,entries.length);entries.push(extra);}
  }
  const seenIds=new Set(),seenKeys=new Set();
  return entries.map(item=>{
    const rawId=Number(item?.id),brawlerId=Number.isFinite(rawId)&&rawId>0?rawId:null;
    const name=safeText(item?.name,80),key=keyOf(item);
    if(!name||!key||seenKeys.has(key)||(brawlerId&&seenIds.has(brawlerId)))return null;
    seenKeys.add(key);if(brawlerId)seenIds.add(brawlerId);
    const rarity=item?.rarity?.name||item?.rarity||null;
    const brawlerClass=item?.class?.name||item?.class||null;
    const imageUrl=safeAssetUrl(item?.imageUrl);
    const imageUrl2=safeAssetUrl(item?.imageUrl2)||(key?`https://cdn.brawlhub.gg/assets/brawler-portraits/${key}.webp`:null);
    const imageUrl3=safeAssetUrl(item?.imageUrl3);
    const releaseNumber=Number.isFinite(Number(item?.releaseNumber))?Number(item.releaseNumber):null;
    // Corpo inteiro só com ID oficial real. Derivar do número de lançamento
    // aponta para o ID de outro Brawler (Rey cairia no Cosmo) e quebra a arte.
    const modelImageUrl=brawlerId?`https://cdn.brawlify.com/brawlers/model/${brawlerId}.png`:null;
    return {
      id:brawlerId,key,name,releaseNumber,sortOrder:brawlerId??(releaseNumber!=null?17000000+releaseNumber:99999999),
      rarity,rarityColor:/^#[0-9a-fA-F]{6}$/.test(item?.rarity?.color||'')?item.rarity.color:null,
      class:brawlerClass,description:safeText(item?.description,1200),
      imageUrl,imageUrl2,imageUrl3,modelImageUrl,
      starPowers:Array.isArray(item?.starPowers)?item.starPowers.map(x=>({name:safeText(x?.name,90),description:safeText(x?.description,300),imageUrl:safeAssetUrl(x?.imageUrl)})).filter(x=>x.name):[],
      gadgets:Array.isArray(item?.gadgets)?item.gadgets.map(x=>({name:safeText(x?.name,90),description:safeText(x?.description,300),imageUrl:safeAssetUrl(x?.imageUrl)})).filter(x=>x.name):[],
      released:item?.released!==false,
      source:item?.source||((item?.imageUrl||item?.imageUrl2||item?.imageUrl3)?'brawlapi-catalog':'local-snapshot')
    };
  }).filter(Boolean).sort((a,b)=>(a.sortOrder??99999999)-(b.sortOrder??99999999)||a.name.localeCompare(b.name))
    .map((item,index)=>({...item,orderNumber:index+1}));
}
/* STAR_PARK_API_RESILIENCE_V1 */
async function officialFetch(endpoint, options = {}) {
  const {bypassCooldown = false} = options;
  if (!API_TOKEN) throw httpError(503, 'A chave BRAWL_STARS_API_TOKEN nao foi configurada no servidor.');
  if (!API_TOKEN_VALID) {
    const message = 'A chave BRAWL_STARS_API_TOKEN contem espacos ou quebras de linha no meio do valor. Cole somente a chave, sem Bearer, aspas ou espacos internos.';
    const error = httpError(500, message);
    error.code = 'API_TOKEN_MALFORMED';
    error.diagnostic = {stage: 'configuration', code: error.code, message, at: nowISO()};
    lastOfficialApiDiagnostic = error.diagnostic;
    lastOfficialApiFailureAt = nowISO();
    officialApiFailureCount++;
    apiCooldownStatus = 500;
    apiCooldownMessage = message;
    apiCooldownUntil = Math.max(apiCooldownUntil, Date.now() + 300000);
    throw error;
  }

  let targetUrl;
  try {
    const base = new URL(API_BASE);
    if (base.protocol !== 'https:' || base.username || base.password) throw new Error('A URL base precisa usar HTTPS e nao pode conter credenciais.');
    const path = String(endpoint || '');
    if (!path.startsWith('/') || path.startsWith('//') || /[\r\n]/.test(path)) throw new Error('Caminho de endpoint invalido.');
    const basePath = base.pathname.replace(/\/+$/, '');
    targetUrl = new URL(basePath + path, base.origin);
    if (targetUrl.origin !== base.origin) throw new Error('O endpoint tentou sair do host configurado.');
  } catch (cause) {
    const error = httpError(500, 'Configuracao da URL da API invalida: ' + (cause?.message || 'URL invalida.'));
    error.code = 'API_BASE_INVALID';
    error.diagnostic = {stage: 'configuration', code: error.code, message: error.message, at: nowISO()};
    lastOfficialApiDiagnostic = error.diagnostic;
    lastOfficialApiFailureAt = nowISO();
    officialApiFailureCount++;
    apiCooldownStatus = 500;
    apiCooldownMessage = error.message;
    apiCooldownUntil = Math.max(apiCooldownUntil, Date.now() + 300000);
    throw error;
  }

  const request = officialApiQueue.then(async () => {
    if (!bypassCooldown && Date.now() < apiCooldownUntil) {
      const error = httpError(apiCooldownStatus || 429, apiCooldownMessage || 'A API esta em pausa de protecao.');
      error.code = 'API_COOLDOWN';
      error.diagnostic = lastOfficialApiDiagnostic;
      throw error;
    }

    const retryableStatuses = new Set([408, 425, 500, 502, 503, 504]);
    const maxRetries = 2;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (!bypassCooldown && Date.now() < apiCooldownUntil) {
        const error = httpError(apiCooldownStatus || 429, apiCooldownMessage || 'A API esta em pausa de protecao.');
        error.code = 'API_COOLDOWN';
        error.diagnostic = lastOfficialApiDiagnostic;
        throw error;
      }

      const wait = Math.max(0, nextOfficialApiRequestAt - Date.now());
      if (wait) await sleep(wait);
      nextOfficialApiRequestAt = Date.now() + API_MIN_REQUEST_INTERVAL_MS;

      let response;
      try {
        response = await fetch(targetUrl, {
          method: 'GET',
          headers: {
            Authorization: 'Bearer ' + API_TOKEN,
            Accept: 'application/json',
            'User-Agent': 'StarPark/7.6.8 API-Resilience'
          },
          signal: AbortSignal.timeout(15000),
          cache: 'no-store'
        });
      } catch (cause) {
        const networkMessage = cause?.name === 'TimeoutError' || cause?.name === 'AbortError'
          ? 'A API excedeu o tempo limite de 15 segundos.'
          : 'Falha de rede ao conectar com a API: ' + String(cause?.message || cause || 'erro desconhecido').slice(0, 300);
        if (attempt < maxRetries) {
          await sleep(500 * (attempt + 1));
          continue;
        }
        const diagnostic = {
          stage: 'network', code: cause?.code || cause?.name || 'NETWORK_ERROR',
          endpoint: targetUrl.pathname + targetUrl.search, message: networkMessage,
          attempts: attempt + 1, at: nowISO()
        };
        lastOfficialApiDiagnostic = diagnostic;
        lastOfficialApiFailureAt = nowISO();
        officialApiFailureCount++;
        apiCooldownStatus = 503;
        apiCooldownMessage = networkMessage;
        apiCooldownUntil = Math.max(apiCooldownUntil, Date.now() + 30000);
        const error = httpError(503, networkMessage + ' O sistema tentou novamente ' + (attempt + 1) + ' vez(es).');
        error.code = diagnostic.code;
        error.diagnostic = diagnostic;
        throw error;
      }

      const rawBody = await response.text().catch(() => '');
      let payload = null;
      let validJson = false;
      try { payload = rawBody ? JSON.parse(rawBody) : null; validJson = true; } catch {}

      if (response.ok) {
        if (!validJson) {
          const diagnostic = {
            stage: 'response', code: 'INVALID_JSON', status: response.status,
            endpoint: targetUrl.pathname + targetUrl.search,
            contentType: response.headers.get('content-type'),
            responseBody: rawBody.replaceAll(API_TOKEN, '[SEGREDO_OCULTO]').slice(0, 1800),
            at: nowISO()
          };
          lastOfficialApiDiagnostic = diagnostic;
          lastOfficialApiFailureAt = nowISO();
          officialApiFailureCount++;
          apiCooldownStatus = 502;
          apiCooldownMessage = 'A API enviou uma resposta que nao e JSON valido.';
          apiCooldownUntil = Math.max(apiCooldownUntil, Date.now() + 30000);
          const error = httpError(502, 'A API respondeu com sucesso HTTP, mas enviou um corpo que nao e JSON valido.');
          error.code = 'INVALID_JSON'; error.diagnostic = diagnostic;
          throw error;
        }
        lastOfficialApiSuccessAt = nowISO();
        officialApiFailureCount = 0;
        apiCooldownUntil = 0;
        apiCooldownStatus = 429;
        apiCooldownMessage = 'Aguardando a liberacao do limite de consultas da API oficial.';
        return payload;
      }

      const upstreamMessage = typeof payload?.message === 'string' ? payload.message.slice(0, 300)
        : typeof payload?.error === 'string' ? payload.error.slice(0, 300) : '';
      const upstreamReason = typeof payload?.reason === 'string' ? payload.reason.slice(0, 120)
        : typeof payload?.code === 'string' ? payload.code.slice(0, 120) : '';
      const redactedBody = rawBody.replaceAll(API_TOKEN, '[SEGREDO_OCULTO]').slice(0, 1800);
      const diagnostic = {
        stage: 'upstream', status: response.status, statusText: response.statusText,
        endpoint: targetUrl.pathname + targetUrl.search,
        reason: upstreamReason || null, message: upstreamMessage || null,
        headers: {
          contentType: response.headers.get('content-type'),
          server: response.headers.get('server'),
          cfRay: response.headers.get('cf-ray'),
          requestId: response.headers.get('x-request-id') || response.headers.get('x-correlation-id'),
          retryAfter: response.headers.get('retry-after'),
          date: response.headers.get('date')
        },
        responseBody: redactedBody || null, attempts: attempt + 1, at: nowISO()
      };

      if (retryableStatuses.has(response.status) && attempt < maxRetries) {
        await sleep(500 * (attempt + 1));
        continue;
      }

      const messages = {
        400: 'A API rejeitou os parametros enviados.',
        401: 'A API recusou a chave de autenticacao (HTTP 401).',
        403: /invalid authorization/i.test(upstreamMessage)
          ? 'A API/proxy recusou a autorizacao (HTTP 403: Invalid authorization). Isso nao e erro da tag do jogador. Verifique se a chave foi copiada sem espacos internos e se o IP de saida permitido corresponde ao servico que faz a chamada.'
          : 'A API negou o acesso (HTTP 403). Verifique a chave, o escopo e o IP permitido.',
        404: 'Jogador ou recurso nao encontrado (HTTP 404).',
        429: 'A API atingiu o limite de consultas (HTTP 429).',
        500: 'A API apresentou erro interno (HTTP 500).',
        502: 'O gateway/proxy recebeu uma resposta invalida (HTTP 502).',
        503: 'A API esta temporariamente indisponivel (HTTP 503).',
        504: 'O gateway/proxy excedeu o tempo limite (HTTP 504).'
      };
      const baseMessage = messages[response.status] || ('A API respondeu com HTTP ' + response.status + '.');
      const detail = [upstreamReason, upstreamMessage].filter(Boolean).join(' / ');
      const message = baseMessage + (detail ? ' Detalhe informado pelo servidor: ' + detail : '');
      lastOfficialApiDiagnostic = diagnostic;
      lastOfficialApiFailureAt = nowISO();
      officialApiFailureCount++;

      if ([401, 403, 429, 500, 502, 503, 504].includes(response.status)) {
        const retryHeader = response.headers.get('retry-after');
        const retryMs = retryHeader
          ? (/^\d+$/.test(retryHeader) ? Number(retryHeader) * 1000 : Math.max(0, Date.parse(retryHeader) - Date.now()))
          : 0;
        const fallbackMs = response.status === 429 ? 60000 : [401, 403].includes(response.status) ? 300000 : 30000;
        const cooldownMs = Math.max(30000, Math.min(retryMs || fallbackMs, 900000));
        apiCooldownStatus = response.status;
        apiCooldownMessage = message;
        apiCooldownUntil = Math.max(apiCooldownUntil, Date.now() + cooldownMs);
        diagnostic.cooldownUntil = new Date(apiCooldownUntil).toISOString();
      }

      const error = httpError(response.status, message);
      error.code = upstreamReason || ('HTTP_' + response.status);
      error.diagnostic = diagnostic;
      throw error;
    }
    throw httpError(503, 'A API nao respondeu apos as tentativas de recuperacao.');
  });
  officialApiQueue = request.catch(() => {});
  return request;
}
async function fetchAllBrawlers(){const all=[];const seenCursors=new Set();let after=null;for(let page=0;page<20;page++){const query=new URLSearchParams({limit:'200'});if(after)query.set('after',after);const payload=await officialFetch(`/brawlers?${query.toString()}`);const items=Array.isArray(payload?.items)?payload.items:Array.isArray(payload?.list)?payload.list:Array.isArray(payload?.brawlers)?payload.brawlers:Array.isArray(payload)?payload:[];if(!items.length){if(page===0)throw new Error('A API não retornou Brawlers.');break;}all.push(...items);const next=payload?.paging?.cursors?.after||payload?.paging?.after||null;if(!next){if(items.length>=200)throw new Error('A API retornou uma página cheia sem cursor. Não é possível certificar que o catálogo está completo.');break;}if(seenCursors.has(next))throw new Error('Cursor de paginação repetido ao carregar o catálogo.');seenCursors.add(next);after=next;if(page===19)throw new Error('O catálogo excedeu o limite de páginas de segurança.');}return all;}
async function syncBrawlers(){
  if(catalogSyncInProgress)return {ok:true,alreadyRunning:true,count:roster.length};
  catalogSyncInProgress=true;
  try{
    const response=await fetch(CATALOG_API_URL,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000),cache:'no-store'});
    if(!response.ok)throw new Error(`A fonte do catálogo respondeu com HTTP ${response.status}.`);
    const payload=await response.json();
    const next=normalizeRoster(payload);
    // Do not replace a complete catalogue with a suspiciously short response.
    if(next.length<50)throw new Error('A resposta do catálogo veio incompleta; a versão anterior foi preservada.');
    const savedAt=nowISO();
    await fs.mkdir(DATA_DIR,{recursive:true});
    await fs.writeFile(CACHE_FILE,JSON.stringify({savedAt,source:'brawlapi-catalog',items:next},null,2),{mode:0o600});
    roster=next;rosterSource='brawlapi-catalog';lastSuccessfulSync=savedAt;lastSyncError=null;
    return {ok:true,count:roster.length,savedAt,source:rosterSource};
  }catch(e){lastSyncError=fmtError(e);throw e;}
  finally{catalogSyncInProgress=false;}
}
async function initRoster(){
  rosterSupplements=await readJSON(SUPPLEMENT_FILE,[]);if(!Array.isArray(rosterSupplements))rosterSupplements=[];
  const cache=await readJSON(CACHE_FILE,null),snapshot=await readJSON(SNAPSHOT_FILE,[]);
  try{if(Array.isArray(cache?.items)&&cache.items.length){roster=normalizeRoster(cache.items);if(!roster.length)throw new Error('cache vazio');rosterSource=cache.source==='brawlapi-catalog'?'cached-brawlapi-catalog':'cached-catalog';lastSuccessfulSync=cache.savedAt||null;}else throw new Error('sem cache');}catch{roster=normalizeRoster(snapshot);rosterSource='local-fallback';}
  // A atualização do catálogo é agendada pelo Intelligent Sync Scheduler apenas quando há atividade humana.
  // O snapshot e o cache locais continuam disponíveis mesmo quando a fonte externa falha.
}
function rosterEntry(value){const wanted=String(value??'').trim();if(!wanted||wanted==='null'||wanted==='undefined')return undefined;return roster.find(b=>(b.id!=null&&String(b.id)===wanted)||b.key===wanted||b.name.toLowerCase()===wanted.toLowerCase());}
function memberForBrawler(key){return store.members.find(m=>m.status==='ACTIVE'&&m.representedBrawlerKey===key);}
function applicationForBrawler(key){return store.applications.find(a=>activeStatuses.has(a.status)&&a.desiredBrawlerKey===key&&!store.members.some(m=>m.status==='ACTIVE'&&!m.hiddenAt&&(m.applicationId===a.id||cleanTag(m.playerTag)===cleanTag(a.playerTag))));}
function brawlerState(key){return memberForBrawler(key)?'UNAVAILABLE':applicationForBrawler(key)?'RESERVED':'AVAILABLE';}
function audit(actor,action,detail,undo=null){const entry={id:id(),actorId:actor?.id||null,actorName:actor?.name||'Sistema',role:actor?.role||'SYSTEM',action,detail:safeText(detail,300),at:nowISO()};if(undo)entry.undo=undo;store.audit.unshift(entry);store.audit=store.audit.slice(0,2000);return entry;}
// 7.6.11: Pacote Mestre da Conta principal.
function masterState(){store.settings=store.settings||{};if(!store.settings.master||typeof store.settings.master!=='object')store.settings.master={};const m=store.settings.master;m.frozen=m.frozen||null;m.notice=m.notice||null;m.transfer=m.transfer||null;if(!Array.isArray(store.masterAlerts))store.masterAlerts=[];if(!Array.isArray(store.accessLog))store.accessLog=[];return m;}
function masterAlert(type,detail){masterState();store.masterAlerts.unshift({id:id(),type,detail:safeText(detail,300),at:nowISO(),readAt:null});store.masterAlerts=store.masterAlerts.slice(0,500);}
function requirePrimary(user){if(!user)throw httpError(401,'Faça login para continuar.');if(!isPrimaryOwner(user)){try{masterAlert('tentativa-sem-permissao',`${user.name||user.username||user.id} tentou usar a área da Conta principal.`);}catch{}throw httpError(403,'Somente a conta principal pode usar esta área.');}}
function maskIp(ip){const raw=String(ip||'').replace(/^::ffff:/,'');const v4=raw.match(/^(\d+\.\d+\.\d+)\.\d+$/);if(v4)return `${v4[1]}.•`;if(raw.includes(':'))return `${raw.split(':').slice(0,3).join(':')}:…`;return 'origem não identificada';}
function supremeNotice(){const n=masterState().notice;if(!n?.text)return null;if(n.expiresAt&&Date.parse(n.expiresAt)<=nowMs())return null;return {text:n.text,expiresAt:n.expiresAt||null,at:n.at||null};}
function storeChecksum(data){return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');}
function makeBackup(){const {__firestoreRevision,...data}=store;const clean=JSON.parse(JSON.stringify(data));
  // Arquivo incompleto em memória não entra no backup como se fosse o
  // arquivo inteiro: omite a chave e a restauração preserva o existente.
  if(battleArchiveIncomplete)delete clean.battleArchive;
  return {kind:'star-park-backup',version:APP_VERSION,exportedAt:nowISO(),battleArchiveIncluded:!battleArchiveIncomplete,checksum:storeChecksum(clean),store:clean};}
async function confirmMaster(body,phrase,user){if(safeText(body?.confirmation,80)!==phrase)throw httpError(400,`Digite exatamente "${phrase}" para confirmar.`);if(!(await passwordMatches(String(body?.password||''),user)))throw httpError(403,'Senha da conta principal incorreta.');}
function applyPrimaryTransfer(target,actor,how){const old=primaryOwnerAccount();if(!old||!target||old.id===target.id)return false;for(const a of store.users)a.primaryOwner=false;target.primaryOwner=true;target.role='OWNER';if(!accountRoles(target).includes('OWNER'))target.roles=['OWNER','ADMIN',...(target.memberId?['MEMBER']:[])];target.permissions=['*'];masterState().transfer=null;audit(actor,'Conta principal transferida',`${old.name||old.username} → ${target.name||target.username} • ${how}`);masterAlert('transferencia',`A Conta principal foi transferida para ${target.name||target.username}.`);return true;}
function oldDataCounts(days){const cutoff=nowMs()-Math.max(0,Number(days)||0)*86400000;return {archivedApplications:store.applications.filter(a=>a.archivedAt&&Date.parse(a.archivedAt)<=cutoff).length,leftMembers:store.members.filter(m=>m.status==='LEFT'&&Date.parse(m.hiddenAt||m.statusUpdatedAt||m.joinedAt||0)<=cutoff).length,exitArchive:(store.memberExitArchive||[]).filter(x=>Date.parse(x.at||0)<=cutoff).length};}
async function effectivateDuePrimaryTransfer(){const t=masterState().transfer;if(!t||Date.parse(t.effectiveAt)>nowMs())return false;let done=false;await mutate(()=>{const target=store.users.find(u=>u.id===t.targetId&&!u.disabled&&(u.role==='OWNER'||accountRoles(u).includes('OWNER')));if(target)done=applyPrimaryTransfer(target,null,'espera de confirmação concluída');else{masterState().transfer=null;audit(null,'Transferência da Conta principal cancelada','A conta de destino deixou de ser Propriedade ativa.');}});return done;}

function parseCookies(req){return Object.fromEntries(String(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf('=');let v=x.slice(i+1);try{v=decodeURIComponent(v);}catch{}return [x.slice(0,i),v];}));}
function setCookie(res,name,value,{httpOnly=true,maxAge=43200}={}){const secure=process.env.NODE_ENV==='production'?' Secure;':'';res.setHeader('Set-Cookie',[...(res.getHeader('Set-Cookie')||[]),`${name}=${encodeURIComponent(value)}; Path=/; SameSite=Strict; Max-Age=${maxAge};${httpOnly?' HttpOnly;':''}${secure}`]);}
function clearCookie(res,name){const secure=process.env.NODE_ENV==='production'?' Secure;':'';res.setHeader('Set-Cookie',[...(res.getHeader('Set-Cookie')||[]),`${name}=; Path=/; SameSite=Strict; Max-Age=0;${secure}`]);}
function sessionSignature(sessionId){return crypto.createHmac('sha256',SESSION_SECRET).update(sessionId).digest('hex');}
function getSession(req){const cookies=parseCookies(req);const token=String(cookies.sp_session||'');const [sessionId,signature]=token.split('.');if(!sessionId||!signature||!SESSION_SECRET)return null;const expected=sessionSignature(sessionId);if(signature.length!==expected.length||!crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))return null;const s=sessions.get(sessionId);if(!s||s.expiresAt<Date.now()){if(sessionId)sessions.delete(sessionId);return null;}return s;}
function currentUser(req){const session=getSession(req);return session?store.users.find(u=>u.id===session.userId&&!u.disabled)||null:null;}
function revokeUserSessions(userId){
  let revoked=0;
  for(const [sessionId,session] of sessions.entries()){
    if(session?.userId===userId){sessions.delete(sessionId);revoked++;}
  }
  return revoked;
}
// 7.6.2: senha temporária fácil de ditar/digitar (palavra simples + 4 dígitos).
const TEMPORARY_PASSWORD_WORDS=['parque','estrela','arena','clube','festa','praia','bola','jogo','casa','flor','verde','azul','rosa','gato','sol','lua','rio','mar','ceu','nuvem','vento','chuva','terra','fogo','gelo','ouro','prata','doce','mel','uva','pera','limao','manga','banana','morango','pipoca','balao','trem','barco','aviao'];
function generateTemporaryPassword(){
  const word=TEMPORARY_PASSWORD_WORDS[crypto.randomInt(TEMPORARY_PASSWORD_WORDS.length)];
  return `${word}${crypto.randomInt(1000,10000)}`;
}
async function hashPassword(password){
  const salt=crypto.randomBytes(16).toString('hex');
  return {salt,passwordHash:(await scrypt(password,salt,64)).toString('hex')};
}
async function passwordMatches(password,user){
  if(!user?.passwordHash||!user?.salt)return false;
  const saved=Buffer.from(user.passwordHash,'hex');
  const hash=await scrypt(String(password||''),user.salt,64);
  return saved.length===hash.length&&crypto.timingSafeEqual(hash,saved);
}
// 7.6.2: ✅ na lista dos administradores = membro em clube cadastrado da house.
function memberInHouseClub(member){
  const clubs=(store.clubs||[]).filter(club=>!club.archivedAt);
  if(!clubs.length||!member)return false;
  const clubTags=new Set(clubs.map(club=>cleanTag(club.tag)).filter(Boolean));
  const playerTag=cleanTag(member.playerTag);
  if(playerTag&&clubs.some(club=>(Array.isArray(club.members)?club.members:[]).some(player=>cleanTag(player?.tag)===playerTag)))return true;
  const statsClubTag=cleanTag(member.playerStats?.club?.tag);
  return Boolean(statsClubTag&&clubTags.has(statsClubTag));
}

// 7.6.12: clubes oficiais da casa para os Números da casa — só leitura do
// que já está guardado, sem escrita nova. Casa por tag, igual ao resto.
function officialClubsSummary(activeMembers){
  const clubs=(store.clubs||[]).filter(club=>!club.archivedAt);
  const items=clubs.map(club=>{
    const rosterTags=new Set((Array.isArray(club.members)?club.members:[]).map(player=>cleanTag(player?.tag)).filter(Boolean));
    const clubTag=cleanTag(club.tag);
    const siteMembers=(activeMembers||[]).filter(member=>{
      const tag=cleanTag(member.playerTag);
      return Boolean((tag&&rosterTags.has(tag))||(clubTag&&cleanTag(member.playerStats?.club?.tag)===clubTag));
    }).length;
    const players=validNumber(club.memberCount)?Number(club.memberCount):(Array.isArray(club.members)?rosterTags.size:null);
    return {id:club.id,name:cleanDisplayName(club.name,80)||'Clube sem nome',players,capacity:30,vacancies:players===null?null:Math.max(0,30-players),trophies:validNumber(club.trophies)?Number(club.trophies):null,siteMembers,lastSyncedAt:club.lastSyncedAt||null};
  });
  const inside=(activeMembers||[]).filter(member=>memberInHouseClub(member)).length;
  const knownTrophies=items.filter(club=>validNumber(club.trophies));
  return {clubs:items,siteMembersInside:inside,siteMembersOutside:Math.max(0,(activeMembers||[]).length-inside),
    totalTrophies:items.length&&knownTrophies.length===items.length?knownTrophies.reduce((sum,club)=>sum+Number(club.trophies),0):null,
    trophiesCoverage:{known:knownTrophies.length,total:items.length,complete:items.length>0&&knownTrophies.length===items.length}};
}

// 7.6.7: promoção de administrador a owner. A conta principal é a owner
// original, marcada com primaryOwner:true na migração; se a marca ainda não
// existir (base antiga), a owner mais antiga é tratada como principal para a
// dona nunca ficar trancada fora da própria conta.
const OWNER_PROMOTION_WAIT_MS = 3*24*60*60*1000;
const OWNER_PROMOTION_MIN_ADMIN_MS = 7*24*60*60*1000;
const OWNER_PROMOTION_PHRASE = 'PROMOVER A PROPRIEDADE';
const OWNER_DEMOTION_PHRASE = 'REBAIXAR PROPRIEDADE';
function primaryOwnerAccount(){
  const owners=(store.users||[]).filter(account=>account.role==='OWNER'||accountRoles(account).includes('OWNER'));
  if(!owners.length)return null;
  return owners.find(account=>account.primaryOwner===true)
    || owners.slice().sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')))[0];
}
function isPrimaryOwner(user){
  if(!user)return false;
  const primary=primaryOwnerAccount();
  return Boolean(primary&&primary.id===user.id);
}
function adminSinceOf(account){
  const raw=account?.adminSince||account?.roleUpdatedAt||account?.createdAt;
  const time=raw?Date.parse(raw):NaN;
  return Number.isFinite(time)?time:null;
}
function ownerPromotionEligibility(account){
  if(!account||!(account.role==='ADMIN'||accountRoles(account).includes('ADMIN')))return null;
  const missing=[];
  if(account.disabled)missing.push('a conta está bloqueada');
  const since=adminSinceOf(account);
  const adminDays=since==null?0:Math.floor((nowMs()-since)/86400000);
  if(since==null||nowMs()-since<OWNER_PROMOTION_MIN_ADMIN_MS)missing.push(`precisa estar na administração há pelo menos 7 dias (hoje: ${Math.max(adminDays,0)} dia(s))`);
  const member=account.memberId?(store.members||[]).find(item=>item.id===account.memberId):null;
  if(account.memberId&&(!member||member.status!=='ACTIVE'||member.hiddenAt))missing.push('o membro vinculado não está ativo');
  else if(member&&(store.clubs||[]).some(club=>!club.archivedAt)&&!memberInHouseClub(member))missing.push('o membro vinculado não está em um clube da casa');
  if(account.ownerPromotionPending)missing.push('já existe uma promoção em espera');
  return {eligible:missing.length===0,missing,adminDays:Math.max(adminDays,0)};
}
function applyOwnerPromotion(account,actor,how){
  const member=account.memberId?(store.members||[]).find(item=>item.id===account.memberId&&item.status==='ACTIVE'&&!item.hiddenAt):null;
  account.role='OWNER';
  account.roles=member?['OWNER','ADMIN','MEMBER']:['OWNER','ADMIN'];
  account.permissions=['*'];
  account.ownerSince=nowISO();
  account.ownerPromotedBy=actor?.id||null;
  delete account.ownerPromotionPending;
  audit(actor,'Conta promovida a Propriedade',`${account.name||account.username||account.id} • @${account.username||'sem-usuario'} • ${how}`);
}
async function effectivateDueOwnerPromotions(){
  const due=(store.users||[]).filter(account=>account.ownerPromotionPending&&Date.parse(account.ownerPromotionPending.effectiveAt)<=nowMs());
  if(!due.length)return 0;
  await mutate(()=>{
    for(const account of store.users){
      if(account.ownerPromotionPending&&Date.parse(account.ownerPromotionPending.effectiveAt)<=nowMs()){
        applyOwnerPromotion(account,null,'espera de 3 dias concluída');
      }
    }
  });
  return due.length;
}
async function ensurePrimaryOwnerMark(){
  const primary=primaryOwnerAccount();
  if(!primary||primary.primaryOwner===true)return;
  await mutate(()=>{
    const current=store.users.find(account=>account.id===primary.id);
    if(current&&current.primaryOwner!==true){
      current.primaryOwner=true;
      audit(null,'Conta principal marcada','A conta original foi marcada como conta principal para a promoção da administração a Propriedade.');
    }
    for(const account of store.users){
      if((account.role==='ADMIN'||accountRoles(account).includes('ADMIN'))&&!account.adminSince){
        const since=adminSinceOf(account);
        if(since!=null)account.adminSince=new Date(since).toISOString();
      }
    }
  });
}
function checkCsrf(req){const s=getSession(req);const cookies=parseCookies(req);if(!s||!cookies.sp_csrf||req.headers['x-csrf-token']!==cookies.sp_csrf||cookies.sp_csrf!==s.csrf)throw httpError(403,'Verificação de segurança inválida. Atualize a página e tente novamente.');}
function rateLimit(req,bucket,limit,windowMs){if(requestWindows.size>5000){const cutoff=Date.now()-15*60*1000;for(const [k,v] of requestWindows){if(!v.length||v[v.length-1]<cutoff)requestWindows.delete(k);}}const key=`${bucket}:${req.socket.remoteAddress||'unknown'}`;const now=Date.now();const hits=(requestWindows.get(key)||[]).filter(t=>now-t<windowMs);if(hits.length>=limit)throw httpError(429,'Muitas tentativas. Aguarde um pouco e tente novamente.');hits.push(now);requestWindows.set(key,hits);}
async function bodyJSON(req,max=40000){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>max)throw httpError(413,'O envio é grande demais para salvar. Reduza os textos e tente de novo.');chunks.push(chunk);}const raw=Buffer.concat(chunks).toString('utf8');let parsed;try{parsed=raw?JSON.parse(raw):{};}catch{throw httpError(400,'Formato de dados inválido.');}if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw httpError(400,'Formato de dados inválido.');return parsed;}
const COMPRESSIBLE_TYPES=new Set(['.html','.css','.js','.json','.webmanifest','.svg']);
const staticAssetCache=new Map();
function acceptedEncoding(req){const parts=String(req?.headers?.['accept-encoding']||'').toLowerCase().split(',').map(x=>x.trim());const ok=name=>parts.some(x=>{const [n,...params]=x.split(';').map(y=>y.trim());return n===name&&!params.some(y=>/^q=0(\.0+)?$/.test(y));});if(ok('br'))return 'br';if(ok('gzip'))return 'gzip';return null;}
function compressBody(body,encoding,quality){if(!encoding)return body;return encoding==='br'?zlib.brotliCompressSync(body,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:quality}}):zlib.gzipSync(body,{level:Math.min(9,quality)});}
function sendJSON(res,status,data){let body=Buffer.from(JSON.stringify(data));const encoding=body.length>=1024?acceptedEncoding(res.req):null;const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Accept-Encoding','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'};if(encoding){body=compressBody(body,encoding,5);headers['Content-Encoding']=encoding;}headers['Content-Length']=body.length;res.writeHead(status,headers);res.end(res.req?.method==='HEAD'?undefined:body);}
// 7.6.4: asset sem ?v= da versão atual é sempre no-cache (revalida com ETag).
// Antes ele ficava 1h em cache + stale-while-revalidate e o celular misturava
// index novo com app.js velho. Só o asset versionado (?v=versão) é immutable.

async function servePackImage(req,res,url){
  if(!PACK_DIR)return sendJSON(res,404,{error:'Arquivo não encontrado.'});
  let requested;try{requested=decodeURIComponent(url.pathname);}catch{return sendJSON(res,400,{error:'Caminho inválido.'});}
  const rel=requested.replace(/^\/mega-pack\//,'');
  if(!/^[a-z0-9-]+\/(principais|skins|pins|habilidades|prestigio)\/[a-z0-9-]+\.webp$/i.test(rel))return sendJSON(res,404,{error:'Arquivo não encontrado.'});
  const file=path.resolve(PACK_DIR,rel);
  if(!file.startsWith(PACK_DIR+path.sep))return sendJSON(res,403,{error:'Acesso negado.'});
  try{
    const body=await fs.readFile(file);
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public, max-age=31536000, immutable','Content-Length':body.length,'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
    res.end(req.method==='HEAD'?undefined:body);
  }catch{sendJSON(res,404,{error:'Arquivo não encontrado.'});}
}
async function serveStatic(req,res,url){let requested;try{requested=decodeURIComponent(url.pathname);}catch{return sendJSON(res,400,{error:'Caminho inválido.'});}if(requested==='/')requested='/index.html';const allowed=new Set(['/index.html','/fonts.css','/styles.css','/app.js','/starpark-next.js','/starpark-next.css','/starpark-7.js','/starpark-7.css','/journal-replay.js','/journal-replay.css','/replay-7-2.js','/replay-7-2.css','/manifest.webmanifest','/sw.js','/assets/hero-crew.svg','/assets/starpark-ranking-arena.webp','/assets/starpark-7-icon.svg','/assets/fonts/lilita-one.woff2','/assets/fonts/dm-sans.woff2','/assets/fonts/fredoka.woff2','/assets/fonts/space-grotesk.woff2','/brawlers.json','/brawlers-supplement.json','/banco-imagens.json']);if(!allowed.has(requested))return sendJSON(res,404,{error:'Arquivo não encontrado.'});const file=path.resolve(PUBLIC_DIR,`.${requested}`);if(!file.startsWith(PUBLIC_DIR+path.sep))return sendJSON(res,403,{error:'Acesso negado.'});try{const stat=await fs.stat(file);const ext=path.extname(file);const encoding=COMPRESSIBLE_TYPES.has(ext)?acceptedEncoding(req):null;const cacheKey=`${file}:${stat.mtimeMs}:${stat.size}:${encoding||'identity'}`;let cached=staticAssetCache.get(cacheKey);if(!cached){const raw=await fs.readFile(file);const body=encoding?compressBody(raw,encoding,11):raw;cached={body,etag:'"'+crypto.createHash('sha256').update(body).digest('hex').slice(0,24)+'"'};staticAssetCache.set(cacheKey,cached);if(staticAssetCache.size>80)staticAssetCache.delete(staticAssetCache.keys().next().value);}const versioned=url.searchParams.get('v')===APP_VERSION;const cacheControl=versioned?'public, max-age=31536000, immutable':'no-cache';const headers={'Content-Type':MIME[ext]||'application/octet-stream','Cache-Control':cacheControl,'ETag':cached.etag,'Vary':'Accept-Encoding','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'DENY','Permissions-Policy':'camera=(),microphone=(),geolocation=(),autoplay=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' https://api.brawlapi.com; img-src 'self' data: https://cdn.brawlify.com https://cdn-misc.brawlify.com https://cdn.brawlhub.gg https://star-park-imagens.pages.dev; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; frame-src https://www.youtube-nocookie.com https://www.youtube.com"};if(encoding)headers['Content-Encoding']=encoding;if(req.headers['if-none-match']===cached.etag){res.writeHead(304,headers);return res.end();}headers['Content-Length']=cached.body.length;res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:cached.body);}catch{sendJSON(res,404,{error:'Arquivo não encontrado.'});}}

async function fetchOfficialClub(tag) {
  const encoded = encodeURIComponent('#' + cleanTag(tag));
  const [clubPayload, membersPayload] = await Promise.all([
    officialFetch(`/clubs/${encoded}`),
    officialFetch(`/clubs/${encoded}/members`),
  ]);
  return normalizeClubProfile(clubPayload, membersPayload, tag);
}

async function refreshStoredClub(clubId) {
  const original = (store.clubs || []).find(item => item.id === clubId && !item.archivedAt);
  if (!original) return {ok:false, skipped:true, reason:'CLUB_NOT_FOUND'};
  const previousMembers = Array.isArray(original.members) ? original.members.map(member => ({...member})) : [];
  try {
    const latest = await fetchOfficialClub(original.tag);
    if (cleanTag(latest.tag) && cleanTag(latest.tag) !== cleanTag(original.tag)) throw new Error('A API retornou um clube diferente do cadastrado.');
    if (previousMembers.length >= 5 && !(latest.members || []).length) throw new Error('A API retornou o clube vazio; lista anterior preservada.');
    const capturedAt = nowISO();
    const departed = findDepartedClubMembers(previousMembers, latest.members);
    const exitRecords = departed.map(member => ({
      id:id(),
      clubId:original.id,
      clubName:latest.name || original.name,
      clubTag:latest.tag || original.tag,
      playerTag:member.tag,
      playerName:member.name || 'Jogador',
      trophies:validNumber(member.trophies) ? Number(member.trophies) : null,
      role:safeText(member.role,24) || 'member',
      leftAt:capturedAt,
      previousSnapshotAt:original.lastSyncedAt || null,
    }));
    const beforeData={name:original.name,tag:original.tag,badgeId:original.badgeId,description:original.description,type:original.type,requiredTrophies:original.requiredTrophies,trophies:original.trophies,memberCount:original.memberCount,members:original.members||[]};
    const afterData={name:latest.name,tag:latest.tag,badgeId:latest.badgeId,description:latest.description,type:latest.type,requiredTrophies:latest.requiredTrophies,trophies:latest.trophies,memberCount:latest.memberCount,members:latest.members||[]};
    if(!exitRecords.length&&JSON.stringify(beforeData)===JSON.stringify(afterData)){if(original.lastSyncError)await mutate(()=>{const current=(store.clubs||[]).find(item=>item.id===clubId&&!item.archivedAt);if(current){current.lastSyncError=null;current.lastAttemptAt=capturedAt;current.lastSyncedAt=capturedAt;}},{essential:false,origin:'clubs',label:'Sincronização de clubes'});return {ok:true,clubId,unchanged:true,memberCount:latest.memberCount,trophies:latest.trophies};}
    await mutate(() => {
      const current = (store.clubs || []).find(item => item.id === clubId && !item.archivedAt);
      if (!current) return;
      current.name = latest.name;
      current.tag = latest.tag;
      current.badgeId = latest.badgeId;
      current.description = latest.description;
      current.type = latest.type;
      current.requiredTrophies = latest.requiredTrophies;
      current.trophies = latest.trophies;
      current.memberCount = latest.memberCount;
      current.memberCapacity = 30;
      // Substitui a lista anterior: permanece somente a fotografia atual do clube.
      current.members = latest.members;
      current.trophyHistory = appendClubTrophyPoint(current.trophyHistory, latest.trophies, capturedAt, 180);
      current.lastSyncedAt = capturedAt;
      current.lastAttemptAt = capturedAt;
      current.lastSyncError = null;
      current.updatedAt = capturedAt;
      if (exitRecords.length) {
        store.clubExitArchive = [...exitRecords, ...(store.clubExitArchive || [])].slice(0, 10000);
        audit(null, 'Saídas detectadas na Rede de Clubes', `${current.name}: ${exitRecords.length} jogador(es) saíram desde a última lista.`);
      }
    },{essential:false,origin:'clubs',label:'Sincronização de clubes'});
    return {ok:true, clubId, memberCount:latest.memberCount, departed:exitRecords.length, trophies:latest.trophies};
  } catch (error) {
    const message = fmtError(error);
    try {
      await mutate(() => {
        const current = (store.clubs || []).find(item => item.id === clubId);
        if (current && current.lastSyncError !== message) {
          current.lastAttemptAt = nowISO();
          current.lastSyncError = message;
        }
      },{essential:false,origin:'clubs',label:'Sincronização de clubes'});
    } catch (persistError) {
      console.error('[STAR PARK] Não foi possível registrar falha do clube:', fmtError(persistError));
    }
    return {ok:false, clubId, error:message, status:Number(error.status)||0};
  }
}

async function syncAllClubs() {
  if (!API_TOKEN_VALID) return {ok:false, reason:'API_NOT_CONFIGURED'};
  if (clubSyncInProgress) return {ok:true, skipped:true, reason:'SYNC_ALREADY_RUNNING'};
  if (Date.now() < apiCooldownUntil) return {ok:false, skipped:true, reason:'API_COOLDOWN', retryAt:new Date(apiCooldownUntil).toISOString()};
  const activeClubs = (store.clubs || []).filter(club => !club.archivedAt);
  if (!activeClubs.length) return {ok:true, skipped:true, reason:'NO_CLUBS'};
  clubSyncInProgress = true;
  const results = [];
  try {
    for (const club of activeClubs) {
      results.push(await refreshStoredClub(club.id));
      if (Date.now() < apiCooldownUntil) break;
    }
    lastClubSyncAt = nowISO();
    const failed = results.filter(result => !result.ok);
    lastClubSyncError = failed.length ? `${failed.length} clube(s) não foram atualizados: ${failed[0].error || failed[0].reason}.` : null;
    return {ok:failed.length===0, updated:results.filter(result=>result.ok).length, failed:failed.length, results};
  } finally {
    clubSyncInProgress = false;
  }
}

async function fetchPlayer(tag,forceFresh=false){
  const normalized=cleanTag(tag);
  if(!tagIsValid(normalized))throw httpError(400,'Tag inválida. Confira os caracteres e tente novamente.');
  const cached=forceFresh?null:playerCache.get(normalized);
  if(cached)return {...cached.value,cached:true};
  return singleFlight(`player:${normalized}`,async()=>{
    const secondLook=forceFresh?null:playerCache.get(normalized);
    if(secondLook)return {...secondLook.value,cached:true};
    const encoded=encodeURIComponent(`#${normalized}`);
    const [playerResult,battleResult]=await Promise.allSettled([
      officialFetch(`/players/${encoded}`),
      officialFetch(`/players/${encoded}/battlelog`),
    ]);
    if(playerResult.status==='rejected')throw playerResult.reason;
    const battlelog=battleResult.status==='fulfilled'?(Array.isArray(battleResult.value?.items)?battleResult.value.items:[]):[];
    const result={player:playerResult.value,battlelog,battlelogAvailable:battleResult.status==='fulfilled',battlelogError:battleResult.status==='rejected'?fmtError(battleResult.reason):null,fetchedAt:nowISO()};
    playerCache.set(normalized,result);
    return {...result,cached:false};
  });
}
function battleBrawlerName(item,tag){
  const battle=item?.battle||{};
  const candidates=[...(Array.isArray(battle.players)?battle.players:[]),...(Array.isArray(battle.teams)?battle.teams.flat():[])];
  const self=candidates.find(p=>cleanTag(p?.tag)===cleanTag(tag));
  return self?.brawler?.name||(candidates.length===0?battle.brawler?.name:null)||null;
}
function incrementCountMap(target,source){for(const [name,count] of Object.entries(source||{})){if(name)target[name]=(Number(target[name])||0)+(Number(count)||0);}}

// 7.7.1 Analítica da House pública: resultado pronto em cache de memória.
// A chave é a impressão digital dos dados que a sincronização já guardou;
// se nada mudou, nada recalcula e nada grava. Sem consulta nova à API
// oficial e sem escrita por membro neste caminho.
const houseAnalyticsCache = new Map();
function houseAnalytics(period, duelA, duelB) {
  // 7.7.4: a Analítica lê o arquivo permanente completo (sem teto de
  // 100), unido à janela recente do membro sem dupla contagem.
  if (!Array.isArray(store.battleArchive)) store.battleArchive = [];
  const members = store.members.filter(m => m.status === 'ACTIVE').map(m => {
    const archived = archivedBattlesForMember(store.battleArchive, m.id);
    if (!archived.length) return m;
    const seen = new Set(archived.map(b => { const t = compactBattle(b); return t ? battleTupleKey(t) : b.id; }));
    const extra = (m.battleHistory || []).filter(b => { const t = compactBattle(b); return !t || !seen.has(battleTupleKey(t)); });
    return { ...m, battleHistory: [...archived, ...extra] };
  });
  const archive = archiveSummary(store.battleArchive);
  const fingerprintSource = members.map(m => [m.id, m.displayName, m.gameNickname || '', m.playerTag || '',
    m.representedBrawlerName, m.representedBrawlerKey || '', m.representedBrawlerId ?? '',
    m.currentTrophies, m.currentTrophiesCapturedAt || '', m.apiSyncStatus, m.baselineStatus || '',
    m.hiddenAt || '', JSON.stringify(m.publicProfileSettings || null),
    (m.battleHistory || []).map(b => [b.id, b.battleTime, b.trophyChange, b.result, b.mode, b.map, b.brawlerName, b.type || '', b.rank ?? ''].join(':')).join(','),
    (m.trophyHistory || []).map(t => `${t.capturedAt}:${t.trophies}`).join(','),
    JSON.stringify(m.brawlers || []),
    m.baselineTrophies ?? '', m.baselineCapturedAt || '', JSON.stringify(m.playerStats || null),
    JSON.stringify(m.battleUsage || null), JSON.stringify(m.recentBattles || []),
    m.lastBattleLogSyncAt || ''].join('|')).join('||');
  const fingerprint = crypto.createHash('sha256')
    .update(fingerprintSource + '||' + roster.map(b => `${b.id ?? ''}:${b.key || ''}:${b.name}`).join(',')
      + '||arquivo:' + JSON.stringify(archive) + ':' + (battleArchiveIncomplete ? 'incompleto' : 'completo'))
    .digest('hex');
  const key = [period, duelA || '', duelB || '', analyticsDayKey(new Date()), fingerprint].join('|');
  const cached = houseAnalyticsCache.get(key);
  if (cached) return cached;
  const result = buildHouseAnalytics(members, { period, duelA, duelB, brawlerCatalog: roster.map(b => b.name), archive });
  houseAnalyticsCache.clear();
  houseAnalyticsCache.set(key, result);
  return result;
}

function applyBattleRecords(member,records){
  if(!Array.isArray(records)||!records.length)return 0;
  // Toda partida oferecida entra no arquivo permanente (deduplicado por
  // tupla); a janela de 100 segue só para Replay/perfil. O uso só
  // incrementa o que o arquivo realmente adicionou — reobservar partida
  // já arquivada (ou já fora da janela) nunca conta duas vezes.
  if (!Array.isArray(store.battleArchive)) store.battleArchive = [];
  const known=archiveKnownTupleKeys(member.id);
  const addedRecords=[];
  for(const battle of records){
    const tuple=compactBattle(battle);
    if(!tuple)continue;
    const key=battleTupleKey(tuple);
    if(known.has(key))continue;
    known.add(key);addedRecords.push(battle);
    battleArchiveDirtyDocIds.add(`${member.id}__${archiveDayKey(new Date(tuple[0]*1000)).slice(0,7)}`);
  }
  const added=archiveBattles(store.battleArchive, member.id, records);
  const existing=member.battleUsage||{totalObserved:0,wins:0,losses:0,draws:0,brawlers:{},modes:{}};
  const delta=aggregateBattleStats(addedRecords);
  existing.totalObserved=(Number(existing.totalObserved)||0)+delta.totalObserved;
  existing.wins=(Number(existing.wins)||0)+delta.wins;existing.losses=(Number(existing.losses)||0)+delta.losses;existing.draws=(Number(existing.draws)||0)+delta.draws;
  existing.brawlers=existing.brawlers||{};existing.modes=existing.modes||{};
  for(const row of delta.brawlers)existing.brawlers[row.name]=(Number(existing.brawlers[row.name])||0)+row.count;
  for(const row of delta.modes)existing.modes[row.name]=(Number(existing.modes[row.name])||0)+row.count;
  member.battleUsage=existing;
  const byId=new Map((member.battleHistory||[]).map(b=>[b.id,b]));
  for(const battle of records)byId.set(battle.id,battle);
  member.battleHistory=[...byId.values()].sort((a,b)=>String(a.battleTime||a.observedAt).localeCompare(String(b.battleTime||b.observedAt))).slice(-100);
  return added;
}
function aggregateHouseBattleStats(members){
  const brawlers={},modes={};let totalObserved=0,wins=0,losses=0,draws=0;
  for(const member of members){
    const usage=member.battleUsage;
    if(usage){totalObserved+=Number(usage.totalObserved)||0;wins+=Number(usage.wins)||0;losses+=Number(usage.losses)||0;draws+=Number(usage.draws)||0;incrementCountMap(brawlers,usage.brawlers);incrementCountMap(modes,usage.modes);}
    else if(Array.isArray(member.recentBattles)&&member.recentBattles.length){for(const battle of member.recentBattles)if(battle.brawlerName){brawlers[battle.brawlerName]=(brawlers[battle.brawlerName]||0)+1;totalObserved++;}}
  }
  const sort=(obj,key)=>Object.entries(obj).map(([name,count])=>({name,[key]:count})).sort((a,b)=>b[key]-a[key]||a.name.localeCompare(b.name));
  return {totalObserved,wins,losses,draws,brawlers:sort(brawlers,'count'),modes:sort(modes,'count')};
}
function getBrawlerUsage(){return aggregateHouseBattleStats(store.members.filter(m=>m.status==='ACTIVE')).brawlers;}
function getBrawlerTrophyTotals(){const counts=new Map();for(const m of store.members.filter(x=>x.status==='ACTIVE'))for(const b of (m.brawlers||[])){if(validNumber(b.trophies))counts.set(b.name,(counts.get(b.name)||0)+Number(b.trophies));}return [...counts].map(([name,trophies])=>({name,trophies})).sort((a,b)=>b.trophies-a.trophies||a.name.localeCompare(b.name));}

// A lista de coleções persistidas não inclui weeklyJournal, então as edições
// são espelhadas (sanitizadas e com teto de tamanho) em settings.journalIssues,
// que já é persistido, e reconciliadas na leitura. Sem isso, uma edição
// publicada sumiria ao reiniciar o servidor.
function reconcileJournalStore(){
  const mirror=Array.isArray(store.settings?.journalIssues)?store.settings.journalIssues:[];
  if(!mirror.length)return;
  const byId=new Map((store.weeklyJournal||[]).filter(issue=>issue&&issue.id).map(issue=>[String(issue.id),issue]));
  for(const issue of mirror){
    if(!issue||!issue.id)continue;
    const current=byId.get(String(issue.id));
    if(!current||String(issue.updatedAt||issue.publishedAt||'')>String(current.updatedAt||current.publishedAt||''))byId.set(String(issue.id),issue);
  }
  store.weeklyJournal=[...byId.values()];
}
function mirrorJournalToSettings(){
  const sorted=(store.weeklyJournal||[]).slice().sort((a,b)=>String(b.updatedAt||b.publishedAt||'').localeCompare(String(a.updatedAt||a.publishedAt||'')));
  const kept=[];let bytes=0;
  for(const issue of sorted.slice(0,24)){
    const clean=sanitizeJournalIssue(issue,{admin:true});
    if(!clean)continue;
    const size=Buffer.byteLength(JSON.stringify(clean),'utf8');
    if(kept.length&&bytes+size>600000)break;
    kept.push(clean);bytes+=size;
  }
  store.settings={...store.settings,journalIssues:kept};
}
function journalSeasonState(){return getSeasonState(store);}
function isPlainObject(value){return Boolean(value)&&typeof value==='object'&&!Array.isArray(value);}

function publicMember(m){const settings=m.publicProfileSettings||{};const publicEvolution=store.settings.showEvolution&&settings.showEvolution!==false;return {id:m.id,displayName:cleanDisplayName(m.displayName,60),gameNickname:store.settings.showNickname&&settings.showNickname!==false?(cleanDisplayName(m.gameNickname,60)||null):null,playerTag:store.settings.showTag&&settings.showTag?m.playerTag:null,representedBrawlerName:m.representedBrawlerName?cleanDisplayName(m.representedBrawlerName,80):null,currentTrophies:m.currentTrophies,baselineTrophies:publicEvolution?m.baselineTrophies:null,trophyHistory:publicEvolution?(m.trophyHistory||[]).filter(item=>item.trophies!==null&&item.trophies!==undefined&&Number.isFinite(Number(item.trophies))).slice(-60):null,baselineStatus:m.baselineStatus,baselineStatusLabel:translateStatus(m.baselineStatus),joinedAt:m.joinedAt,lastSyncedAt:m.currentTrophiesCapturedAt,apiSyncStatus:m.apiSyncStatus||'PENDING',apiSyncStatusLabel:translateStatus(m.apiSyncStatus||'PENDING'),avatar:m.avatar||null,profileTheme:settings.public!==false?(m.profileTheme||'blue'):null,profileTitle:settings.public!==false?(m.profileTitle||null):null,bio:settings.public!==false?(m.bio||null):null,highestTrophies:validNumber(m.highestTrophies??m.playerStats?.highestTrophies)?Number(m.highestTrophies??m.playerStats?.highestTrophies):null,victories3v3:validNumber(m.victories3v3??m.trioVictories??m.playerStats?.victories3v3??m.playerStats?.['3vs3Victories'])?Number(m.victories3v3??m.trioVictories??m.playerStats?.victories3v3??m.playerStats?.['3vs3Victories']):null,victoriesSolo:validNumber(m.soloVictories??m.playerStats?.soloVictories)?Number(m.soloVictories??m.playerStats?.soloVictories):null,victoriesDuo:validNumber(m.duoVictories??m.playerStats?.duoVictories)?Number(m.duoVictories??m.playerStats?.duoVictories):null,brawlerCount:Array.isArray(m.brawlers)?m.brawlers.length:null,topBrawlers:normalizeOwnedBrawlers(m.brawlers).sort((a,b)=>(b.trophies||0)-(a.trophies||0)).slice(0,8)};}

function sumStat(members,key){const values=members.map(m=>m.playerStats?.[key]);return members.length&&values.every(validNumber)?values.reduce((sum,n)=>sum+Number(n),0):null;}

function publicClub(club){
  const members=(Array.isArray(club.members)?club.members:[]).slice().sort((a,b)=>(Number(b.trophies)||0)-(Number(a.trophies)||0)).map(member=>({name:cleanDisplayName(member.name,60)||'Jogador',role:translateStatus(member.role||'member'),trophies:validNumber(member.trophies)?Number(member.trophies):null,icon:member.icon||null}));
  return {id:club.id,name:cleanDisplayName(club.name,80)||'Clube sem nome',badgeId:club.badgeId??null,description:cleanDisplayName(club.description,240)||'',type:translateStatus(club.type||''),requiredTrophies:validNumber(club.requiredTrophies)?Number(club.requiredTrophies):null,trophies:validNumber(club.trophies)?Number(club.trophies):null,memberCount:validNumber(club.memberCount)?Number(club.memberCount):members.length,memberCapacity:30,members,trophyHistory:(club.trophyHistory||[]).filter(item=>validNumber(item.trophies)).slice(-60),lastSyncedAt:club.lastSyncedAt||null,lastSyncError:club.lastSyncError?'A última atualização automática não foi concluída.':null};
}
function publicRecentBattles(member){
  return (member.battleHistory||[]).slice().sort((a,b)=>String(b.battleTime||b.observedAt||'').localeCompare(String(a.battleTime||a.observedAt||''))).slice(0,25).map(battle=>({brawlerName:cleanDisplayName(battle.brawlerName,80)||null,mode:translateMode(battle.mode||''),map:cleanDisplayName(battle.map,80)||null,result:cleanDisplayName(battle.result,40)||null,rank:validNumber(battle.rank)?Number(battle.rank):null,trophyChange:validNumber(battle.trophyChange)?Number(battle.trophyChange):null,battleTime:battle.battleTime||battle.observedAt||null}));
}
function publicSummary(){
  const members=store.members.filter(m=>m.status==='ACTIVE');
  const valid=members.filter(m=>validNumber(m.currentTrophies));
  const total=valid.reduce((sum,m)=>sum+Number(m.currentTrophies),0);
  const completeTrophyCoverage=members.length>0&&valid.length===members.length;
  const usage=getBrawlerUsage();
  const brawlerProfileCoverage=members.filter(m=>validNumber(m.playerStats?.brawlerCount)).length;
  const brawlerTrophiesComplete=members.length>0&&members.every(m=>Array.isArray(m.brawlers)&&validNumber(m.playerStats?.brawlerCount)&&m.brawlers.length===Number(m.playerStats.brawlerCount)&&m.brawlers.every(b=>b.name&&validNumber(b.trophies)));
  const trophyTotals=brawlerTrophiesComplete?getBrawlerTrophyTotals():[];
  const battleStats=aggregateHouseBattleStats(members);
  const occupied=roster.filter(b=>brawlerState(b.key)==='UNAVAILABLE').length;
  const reserved=roster.filter(b=>brawlerState(b.key)==='RESERVED').length;
  const statsMembers=members.filter(m=>m.playerStats&&typeof m.playerStats==='object');
  const experienceValues=members.map(m=>m.playerStats?.experienceLevel).filter(validNumber);
  const brawlerCountValues=members.map(m=>m.playerStats?.brawlerCount);
  const victoryFields=['victories3v3','victoriesSolo','victoriesDuo'];
  const officialVictoryProfiles=members.filter(m=>victoryFields.every(key=>validNumber(m.playerStats?.[key]))).length;
  const clubCounts=new Map();for(const m of members){const name=m.playerStats?.club?.name;if(name)clubCounts.set(name,(clubCounts.get(name)||0)+1);}
  const clubs=[...clubCounts].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
  const topCandidates=valid.filter(m=>!m.hiddenAt&&m.publicProfileSettings?.public!==false)
    .slice().sort((a,b)=>Number(b.currentTrophies)-Number(a.currentTrophies)||String(a.displayName||'').localeCompare(String(b.displayName||'')));
  const topPlayers=[];
  for(let index=0;index<topCandidates.length;index++){
    const position=index>0&&Number(topCandidates[index].currentTrophies)===Number(topCandidates[index-1].currentTrophies)
      ?topPlayers[index-1].position:index+1;
    if(position>5)break;
    topPlayers.push({...publicMember(topCandidates[index]),position});
  }
  const capturedAts=valid.map(m=>m.currentTrophiesCapturedAt).filter(value=>typeof value==='string'&&Number.isFinite(Date.parse(value)));
  return {
    activeMembers:members.length,totalTrophies:completeTrophyCoverage?total:null,validTrophyProfiles:valid.length,
    trophyCoverage:{known:valid.length,total:members.length,complete:completeTrophyCoverage},
    averageTrophies:valid.length?Math.round(total/valid.length):null,
    highestProfileTrophies:members.length&&members.every(m=>validNumber(m.playerStats?.highestTrophies))?Math.max(...members.map(m=>Number(m.playerStats.highestTrophies))):null,
    brawlerProfileCoverage,
    total3v3Victories:sumStat(members,'victories3v3'),totalSoloVictories:sumStat(members,'victoriesSolo'),totalDuoVictories:sumStat(members,'victoriesDuo'),
    totalOfficialVictories:members.length&&officialVictoryProfiles===members.length?members.reduce((sum,m)=>sum+victoryFields.reduce((n,key)=>n+Number(m.playerStats[key]),0),0):null,
    officialVictoryProfiles,
    averageExperienceLevel:experienceValues.length===members.length&&members.length?Math.round(experienceValues.reduce((sum,n)=>sum+Number(n),0)/members.length):null,
    totalBrawlersOwned:members.length&&brawlerCountValues.every(validNumber)?brawlerCountValues.reduce((sum,n)=>sum+Number(n),0):null,
    profileStatsCoverage:statsMembers.length,
    profileStatsTotal:members.length,brawlerCount:roster.length,representedBrawlers:occupied,reservedBrawlers:reserved,availableBrawlers:roster.length-occupied-reserved,
    mostUsedBrawler:usage[0]?{...usage[0],name:cleanDisplayName(usage[0].name,80)}:null,mostTrophyBrawler:trophyTotals[0]?{...trophyTotals[0],name:cleanDisplayName(trophyTotals[0].name,80)}:null,usage:usage.map(item=>({...item,name:cleanDisplayName(item.name,80)})),trophyTotals:trophyTotals.map(item=>({...item,name:cleanDisplayName(item.name,80)})),
    battleStats:{...battleStats,modes:battleStats.modes.map(item=>({...item,name:translateMode(item.name)})),brawlers:battleStats.brawlers.map(item=>({...item,name:cleanDisplayName(item.name,80)}))},clubs:clubs.map(item=>({...item,name:cleanDisplayName(item.name,80)})),
    topPlayers,
    updatedAt:capturedAts.length?capturedAts.reduce((max,value)=>value>max?value:max):null,
    playerSync:{intervalSeconds:PLAYER_SYNC_INTERVAL_SECONDS,minRequestIntervalMs:API_MIN_REQUEST_INTERVAL_MS,lastSyncAt:lastPlayerSyncAt,lastError:lastPlayerSyncError,inProgress:playerSyncInProgress,durationMs:lastPlayerSyncDurationMs,heartbeat:vaultMeta.playerSyncHeartbeat||null,apiCooldownUntil:apiCooldownUntil?new Date(apiCooldownUntil).toISOString():null},
  };
}
function makeAdminApprovedApplication({displayName,gameNickname=null,playerTag,ageRange,gender=null,phone,brawler,motivation=''},user){
  const createdAt=nowISO();
  const actor=safeText(user?.name,80)||'Administração STAR PARK';
  const stages=[
    ['PENDING','Candidatura registrada pela administração com os dados fornecidos pelo jogador.'],
    ['IN_REVIEW','Dados conferidos pela administração.'],
    ['APPROVED','Candidatura aprovada pela administração no cadastro administrativo.'],
    ['AWAITING_WHATSAPP','A administração confirmou que a entrada no WhatsApp já ocorreu.'],
    ['ACTIVE','Membro ativado pela administração e vinculado à candidatura.'],
  ];
  return {
    id:id(),displayName,gameNickname:safeText(gameNickname,40)||null,playerTag,ageRange,gender:normalizeGender(gender),phone,
    desiredBrawlerId:brawler?.id??null,desiredBrawlerKey:brawler?.key??null,desiredBrawlerName:brawler?.name??null,
    motivation:safeText(motivation,500),status:'ACTIVE',apiLookupStatus:'PENDING',
    trophiesAtApplication:null,applicationTrophiesCapturedAt:null,playerStatsAtApplication:null,clubAtApplication:null,brawlersAtApplication:[],
    submittedAt:createdAt,createdAt,updatedAt:createdAt,privateNotes:[],
    history:stages.map(([status,reason])=>({status,at:createdAt,by:actor,reason})),
    reservationExpiresAt:null,whatsappCommunityUrl:WHATSAPP_COMMUNITY_URL,
    createdByAdmin:true,createdBy:user?.id||null,privacyAcknowledgedAt:createdAt,privacyAcknowledgedBy:user?.id||null,
  };
}

async function enrichApplicationApiData(applicationId,playerTag){
  let profile;
  try{profile=await fetchPlayer(playerTag);}
  catch(error){
    await mutate(()=>{
      const application=store.applications.find(item=>item.id===applicationId&&cleanTag(item.playerTag)===cleanTag(playerTag));
      if(!application)return;
      application.apiLookupStatus='UNAVAILABLE';application.apiLookupError=safeText(fmtError(error),220);application.apiLookupCheckedAt=nowISO();
    });
    return;
  }
  await mutate(()=>{
    const application=store.applications.find(item=>item.id===applicationId&&cleanTag(item.playerTag)===cleanTag(playerTag));
    if(!application||application.archivedAt||!activeStatuses.has(application.status))return;
    application.apiLookupStatus='OK';application.apiLookupError=null;application.apiLookupCheckedAt=profile.fetchedAt;
    application.gameNickname=safeText(profile.player?.name,40)||application.gameNickname||null;
    application.trophiesAtApplication=validNumber(profile.player?.trophies)?Number(profile.player.trophies):null;
    application.applicationTrophiesCapturedAt=profile.fetchedAt;
    application.playerStatsAtApplication=normalizePlayerStats(profile.player);
    application.clubAtApplication=safeText(profile.player?.club?.name,80)||null;
    application.brawlersAtApplication=normalizeOwnedBrawlers(profile.player?.brawlers).slice(0,12);
    application.updatedAt=nowISO();
  });
}

async function captureBaseline(member){
  try{
    const api=await fetchPlayer(member.playerTag,true);
    const baselineTrophies=validNumber(api.player.trophies)?Number(api.player.trophies):null;
    const updates={baselineTrophies,baselineCapturedAt:api.fetchedAt,baselineStatus:baselineTrophies===null?'PENDING_CAPTURE':'CAPTURED',currentTrophies:baselineTrophies,currentTrophiesCapturedAt:api.fetchedAt,trophyHistory:baselineTrophies===null?[]:[{trophies:baselineTrophies,capturedAt:api.fetchedAt,source:'baseline'}],playerStats:normalizePlayerStats(api.player),brawlers:api?normalizeOwnedBrawlers(api.player.brawlers):[],apiSyncStatus:api.battlelogAvailable?'OK':'PARTIAL',apiSyncError:api.battlelogError||null,
      // Parcial (battlelog fora): preserva o que já existia, não zera.
      recentBattles:api.battlelogAvailable?(api.battlelog||[]).map(x=>({brawlerName:battleBrawlerName(x,member.playerTag)})).filter(x=>x.brawlerName):cloneJSON(member.recentBattles||[]),
      lastBattleLogSyncAt:api.battlelogAvailable?api.fetchedAt:(member.lastBattleLogSyncAt||null)};
    const battleRecords=extractBattleRecords(api.battlelog,member.playerTag,member.id);
    return {updates,battleRecords,playerTag:member.playerTag,snapshots:baselineTrophies===null?[]:[{id:id(),memberId:member.id,trophies:baselineTrophies,capturedAt:api.fetchedAt,source:'brawl-stars-api',syncStatus:updates.baselineStatus}]};
  }catch{return {updates:{baselineTrophies:null,baselineCapturedAt:null,baselineStatus:'PENDING_CAPTURE',currentTrophies:null,currentTrophiesCapturedAt:null,apiSyncStatus:'PENDING'},battleRecords:[],playerTag:member.playerTag,snapshots:[]};}
}
async function refreshMember(member){
  const api=await fetchPlayer(member.playerTag,true);
  const p=api.player;
  const currentTrophies=validNumber(p.trophies)?Number(p.trophies):null;
  const battleRecords=extractBattleRecords(api.battlelog,member.playerTag,member.id);
  const updates={gameNickname:p.name||member.gameNickname,currentTrophies,currentTrophiesCapturedAt:api.fetchedAt,playerStats:normalizePlayerStats(p),apiSyncStatus:api.battlelogAvailable?'OK':'PARTIAL',apiSyncError:api.battlelogError||null,lastSyncAttemptAt:api.fetchedAt,brawlers:normalizeOwnedBrawlers(p.brawlers)};
  if(api.battlelogAvailable){
    updates.lastBattleLogSyncAt=api.fetchedAt;
    updates.recentBattles=(api.battlelog||[]).map(x=>({brawlerName:battleBrawlerName(x,member.playerTag)})).filter(x=>x.brawlerName);
  }else{
    // Parcial: battlelog indisponível não apaga recentBattles nem a data
    // da última leitura boa. Sem retrato conhecido, omite a chave.
    if(Array.isArray(member.recentBattles))updates.recentBattles=cloneJSON(member.recentBattles);
    if(member.lastBattleLogSyncAt)updates.lastBattleLogSyncAt=member.lastBattleLogSyncAt;
  }
  const snapshots=[];
  if(member.baselineStatus==='PENDING_CAPTURE'){
    updates.baselineTrophies=currentTrophies;
    updates.baselineCapturedAt=api.fetchedAt;
    updates.trophyHistory=currentTrophies===null?[]:[{trophies:currentTrophies,capturedAt:api.fetchedAt,source:'baseline'}];
    updates.baselineStatus=currentTrophies===null?'PENDING_CAPTURE':'CAPTURED';
    if(currentTrophies!==null)snapshots.push({id:id(),memberId:member.id,trophies:currentTrophies,capturedAt:api.fetchedAt,source:'brawl-stars-api',syncStatus:'CAPTURED'});
  }
  return {updates,snapshots,battleRecords,playerTag:member.playerTag};
}

// Fila de captura de baseline: membro novo nasce completo, sem clique manual.
let captureTimer=null;
let captureInFlight=false;
async function runPendingCaptures(){
  if(captureInFlight)return;
  captureInFlight=true;
  try{await runPendingCapturesInner();}finally{captureInFlight=false;}
}
async function runPendingCapturesInner(){
  const pending=(vaultMeta.pendingCaptures||[]).filter(c=>!c.nextAttemptAt||Date.parse(c.nextAttemptAt)<=Date.now());
  for(const item of pending){
    const member=store.members.find(m=>m.id===item.memberId&&m.status==='ACTIVE');
    if(!member||member.baselineStatus!=='PENDING_CAPTURE'){vaultMeta.pendingCaptures=vaultMeta.pendingCaptures.filter(c=>c.memberId!==item.memberId);continue;}
    if(!tagIsValid(member.playerTag))continue; // sem tag válida: fora da rodada, sem penalidade
    try{
      const capturedTag=member.playerTag;
      const refresh=await refreshMember({id:member.id,displayName:member.displayName,playerTag:capturedTag,gameNickname:member.gameNickname,baselineStatus:member.baselineStatus,currentTrophies:member.currentTrophies,currentTrophiesCapturedAt:member.currentTrophiesCapturedAt,trophyHistory:member.trophyHistory,recentBattles:cloneJSON(member.recentBattles||[]),lastBattleLogSyncAt:member.lastBattleLogSyncAt||null});
      let applied=false;
      await mutate(()=>{const current=store.members.find(m=>m.id===item.memberId&&m.status==='ACTIVE');if(!current||cleanTag(current.playerTag)!==cleanTag(capturedTag))return;applied=true;Object.assign(current,refresh.updates);if(refresh.snapshots?.length)store.snapshots.push(...refresh.snapshots);applyBattleRecords(current,refresh.battleRecords||[]);audit(null,'Baseline capturada automaticamente',`${current.displayName} • ${current.playerTag}`);},{origin:'players',label:'Captura automática de baseline'});
      if(!applied)continue; // tag mudou durante a captura: próxima rodada usa a tag nova
      if(store.members.find(m=>m.id===item.memberId)?.baselineStatus!=='PENDING_CAPTURE'){vaultMeta.pendingCaptures=vaultMeta.pendingCaptures.filter(c=>c.memberId!==item.memberId);}
      else throw new Error('API oficial ainda não retornou troféus para a baseline.');
    }catch(error){
      item.attempts=(item.attempts||0)+1;item.lastError=safeText(fmtError(error),220);
      item.nextAttemptAt=new Date(Date.now()+Math.min(60*60_000,60_000*(2**Math.min(6,item.attempts)))).toISOString();
      console.error('[STAR PARK] Captura automática de baseline aguardando nova tentativa:',item.displayName||item.memberId,item.lastError);
    }
  }
  persistVaultSoon();
}
function scheduleBaselineCapture(member){
  if(!member?.id)return;
  if(!(vaultMeta.pendingCaptures||[]).some(c=>c.memberId===member.id)){
    vaultMeta.pendingCaptures=[...(vaultMeta.pendingCaptures||[]),{memberId:member.id,displayName:member.displayName,playerTag:member.playerTag,attempts:0,lastError:null,nextAttemptAt:null,queuedAt:nowISO()}];
  }
  persistVaultSoon();
  setImmediate(()=>runPendingCaptures().catch(error=>console.error('[STAR PARK] Fila de captura falhou:',fmtError(error))));
}
await initializeFirestoreGateway(path.join(DATA_DIR,'firestore-gateway-state.json'));
await initStore();
{const lockFile=path.join(DATA_DIR,'deploy.lock');
try{const lock=JSON.parse(await fs.readFile(lockFile,'utf8'));if(lock?.pid&&lock.pid!==process.pid&&Date.now()-Date.parse(lock.at||0)<10*60_000){bootInfo.warning=bootInfo.warning||'Outro deploy parece estar subindo ao mesmo tempo. A trava de atualização recomenda um deploy por vez.';console.warn('[STAR PARK] Trava de atualização: deploy simultâneo detectado.');}}catch{}
await fs.mkdir(DATA_DIR,{recursive:true}).catch(()=>{});await fs.writeFile(lockFile,JSON.stringify({pid:process.pid,at:nowISO(),version:APP_VERSION}),{mode:0o600}).catch(()=>{});
const registered=registerDeploy(vaultMeta.deploys,{version:APP_VERSION,bootReads:bootInfo.bootReads,source:bootInfo.source});vaultMeta.deploys=registered.deploys;bootInfo.deployTodayCount=registered.todayCount;bootInfo.warning=bootInfo.warning||registered.warning;if(registered.warning)console.warn('[STAR PARK] Trava de atualização:',registered.warning);await persistVault();
setTimeout(()=>fs.rm(lockFile,{force:true}).catch(()=>{}),60_000).unref?.();}
await initRoster();
const oldestTimestamp=(items,field)=>{const list=items||[];if(!list.length)return null;const values=list.map(item=>Date.parse(item?.[field]||''));return values.every(Number.isFinite)?Math.min(...values):null;};
syncScheduler.register('players',{activeIntervalMs:PLAYER_SYNC_INTERVAL_MS,economicIntervalMs:2*60*60_000,enabled:()=>API_TOKEN_VALID&&store.members.some(member=>member.status==='ACTIVE'),lastSuccessAt:oldestTimestamp(store.members.filter(member=>member.status==='ACTIVE'),'currentTrophiesCapturedAt'),run:()=>syncAllMembers()});
syncScheduler.register('clubs',{activeIntervalMs:CLUB_SYNC_INTERVAL_MS,economicIntervalMs:12*60*60_000,enabled:()=>API_TOKEN_VALID&&(store.clubs||[]).some(club=>!club.archivedAt),lastSuccessAt:oldestTimestamp((store.clubs||[]).filter(club=>!club.archivedAt),'lastSyncedAt'),run:()=>syncAllClubs()});
syncScheduler.register('catalog',{activeIntervalMs:CATALOG_SYNC_INTERVAL_HOURS*60*60_000,economicIntervalMs:CATALOG_SYNC_INTERVAL_HOURS*60*60_000,enabled:()=>process.env.STAR_PARK_DISABLE_CATALOG_SYNC!=='1',lastSuccessAt:lastSuccessfulSync?Date.parse(lastSuccessfulSync):null,run:()=>syncBrawlers()});
const schedulerTimer=setInterval(()=>{if(survival||vaultMeta.controls?.syncsPaused)return;void syncScheduler.tick().catch(error=>console.error('[STAR PARK] Scheduler falhou:',fmtError(error)));},30_000);schedulerTimer.unref();
for(const member of store.members.filter(m=>m.status==='ACTIVE'&&m.baselineStatus==='PENDING_CAPTURE'))scheduleBaselineCapture(member);
captureTimer=setInterval(()=>runPendingCaptures().catch(()=>{}),60_000);captureTimer.unref();
if(survival)scheduleReconnect();
const expiryTimer=setInterval(()=>expireAbandonedReservations().catch(e=>console.error('[STAR PARK] Falha ao expirar reservas:',fmtError(e))),10*60*1000);expiryTimer.unref();
const server=http.createServer(async(req,res)=>{
  let url;
  try{url=new URL(req.url,`http://${req.headers.host||'localhost'}`);
    if(req.method==='POST'&&url.pathname==='/api/activity'){
      const now=Date.now(),ip=req.socket.remoteAddress||'unknown',last=activitySignalLastByIp.get(ip)||0;
      if(now-last>=1_000){activitySignalLastByIp.set(ip,now);activityManager.markHumanActivity(now);}
      if(activitySignalLastByIp.size>2_000){for(const [key,value] of activitySignalLastByIp){if(now-value>60*60_000)activitySignalLastByIp.delete(key);}}
      if(activitySignalLastByIp.size>5_000){const oldest=[...activitySignalLastByIp.entries()].sort((a,b)=>a[1]-b[1]).slice(0,activitySignalLastByIp.size-4_000);for(const [key] of oldest)activitySignalLastByIp.delete(key);}
      return sendJSON(res,200,{ok:true,mode:activityManager.modeAt(now)});
    }
    if(firestoreDb&&url.pathname.startsWith('/api/')&&url.pathname!=='/api/health'){if(req.method==='GET'){void refreshStoreIfNeeded().catch(()=>{});}else await refreshStoreIfNeeded();}
    if(chargeEnded()&&!url.pathname.startsWith('/api/admin')&&url.pathname!=='/api/login'&&url.pathname!=='/api/account/password'&&url.pathname!=='/api/session'&&url.pathname!=='/api/logout'&&url.pathname!=='/api/health'){
      if(url.pathname.startsWith('/api/'))return sendJSON(res,503,{ok:false,maintenance:true,error:'STAR PARK em manutenção temporária. Voltamos já.'});
      res.writeHead(503,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Retry-After':'300'});return res.end(MAINTENANCE_HTML);
    }
    await effectivateDuePrimaryTransfer().catch(()=>{});
    {const frozen=masterState().frozen;const gateUser=currentUser(req);
    if(frozen&&!isPrimaryOwner(gateUser)&&!['/api/health','/api/login','/api/session','/api/logout'].includes(url.pathname)){
      const message=frozen.message||'A STAR PARK está congelada pela conta principal. Voltamos já.';
      if(url.pathname.startsWith('/api/'))return sendJSON(res,503,{ok:false,frozen:true,error:message});
      res.writeHead(503,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Retry-After':'300'});return res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>STAR PARK congelada</title><style>body{font-family:system-ui,sans-serif;background:linear-gradient(135deg,#0871c9,#6852ca);color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px}h1{font-size:2rem}</style></head><body><main><h1>⭐ STAR PARK</h1><p>${message.replace(/[<>&"]/g,'')}</p></main></body></html>`);
    }}
    if(req.method==='GET'&&url.pathname==='/api/health')return sendJSON(res,200,{ok:true,appVersion:APP_VERSION,status:chargeEnded()?'maintenance':masterState().frozen?'frozen':survival?'survival':'online'});
    if(req.method==='GET'&&url.pathname==='/api/brawlers')return sendJSON(res,200,{items:roster.map(b=>({...b,rarity:translateRarity(b.rarity),class:translateClass(b.class),status:brawlerState(b.key),statusLabel:translateStatus(brawlerState(b.key)),representative:memberForBrawler(b.key)?cleanDisplayName(memberForBrawler(b.key).displayName,60):null})),count:roster.length,source:rosterSource,lastSuccessfulSync,apiConfigured:API_TOKEN_VALID,catalogApiUrl:CATALOG_API_URL,lastSyncError});

    // 7.6.0: Jornal revogado da plataforma (opção 2, arquivo antes). As
    // edições seguem guardadas em weeklyJournal/settings.journalIssues para
    // backup/reversão; nenhuma rota pública ou admin do Jornal responde mais.
    if(url.pathname==='/api/public/journal'||url.pathname==='/api/admin/journal'||/^\/api\/admin\/journal\/[^/]+$/.test(url.pathname)){
      return sendJSON(res,410,{ok:false,retired:true,error:'O Jornal saiu do site; seu Replay continua.'});
    }
    if(req.method==='GET'&&url.pathname==='/api/application-status'){
      rateLimit(req,'application-status',12,15*60*1000);
      const protocol=safeText(url.searchParams.get('protocol'),32).toUpperCase(),code=safeText(url.searchParams.get('code'),32).toUpperCase();
      if(!/^SP-20\d{2}-[A-F0-9]{8}$/.test(protocol)||! /^[A-F0-9]{32}$/.test(code))throw httpError(404,'Protocolo ou código inválido.');
      const application=store.applications.find(item=>String(item.trackingProtocol||'').toUpperCase()===protocol);
      const candidateHash=crypto.createHash('sha256').update(code).digest(),savedHash=application&&application.trackingCodeHash?Buffer.from(application.trackingCodeHash,'hex'):Buffer.alloc(32);
      if(!application||savedHash.length!==candidateHash.length||!crypto.timingSafeEqual(savedHash,candidateHash))throw httpError(404,'Protocolo ou código inválido.');
      const messages={PENDING:'Sua candidatura foi recebida e aguarda análise.',IN_REVIEW:'Sua candidatura está em análise.',NEEDS_INFORMATION:'A administração precisa de informações adicionais.',APPROVED:'Sua candidatura foi aprovada. Siga as orientações enviadas pela administração.',AWAITING_WHATSAPP:'Sua candidatura foi aprovada e aguarda a confirmação de entrada no WhatsApp.',REJECTED:'A candidatura foi encerrada pela administração.'};
      return sendJSON(res,200,{protocol,status:application.status,updatedAt:application.updatedAt||application.createdAt,submittedAt:application.submittedAt||application.createdAt,history:(application.history||[]).slice(-8).map(item=>({status:item.status,at:item.at})),message:messages[application.status]||'Consulte novamente para acompanhar qualquer atualização.'});
    }

    if(req.method==='GET'&&url.pathname==='/api/public/summary')return sendJSON(res,200,publicSummary());
    if(req.method==='GET'&&url.pathname==='/api/public/goals'){const active=store.members.filter(m=>m.status==='ACTIVE');const items=(Array.isArray(store.settings.collectiveGoals)?store.settings.collectiveGoals:[]).filter(g=>g&&g.status!=='CLOSED').map(g=>{const current=g.metric==='members'?active.length:(active.length&&active.every(m=>validNumber(m.currentTrophies))?active.reduce((sum,m)=>sum+Number(m.currentTrophies),0):null);return {...g,current,progress:current===null?null:Math.min(100,Math.round(current/Math.max(1,Number(g.target))*100))};});return sendJSON(res,200,{items});}
    if(req.method==='GET'&&url.pathname==='/api/public/members')return sendJSON(res,200,{items:store.members.filter(m=>m.status==='ACTIVE'&&m.publicProfileSettings?.public!==false).map(publicMember)});
    const publicMemberMatch=url.pathname.match(/^\/api\/public\/members\/([^/]+)$/);
    if(req.method==='GET'&&publicMemberMatch){const memberId=decodeURIComponent(publicMemberMatch[1]);const member=store.members.find(m=>String(m.id)===memberId&&m.status==='ACTIVE'&&m.publicProfileSettings?.public!==false);if(!member)throw httpError(404,'Perfil público não encontrado.');return sendJSON(res,200,{member:publicMember(member),recentBattles:publicRecentBattles(member)});}
    if(req.method==='GET'&&url.pathname==='/api/public/clubs')return sendJSON(res,200,{items:(store.clubs||[]).filter(club=>!club.archivedAt).map(publicClub),lastSyncAt:lastClubSyncAt||(store.clubs||[]).map(club=>club.lastSyncedAt).filter(Boolean).sort().at(-1)||null});
    if(req.method==='GET'&&url.pathname==='/api/public/events')return sendJSON(res,200,{items:store.events.filter(e=>e.status==='PUBLISHED').sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(({registrations,...e})=>({...e,registrationsCount:registrations?.length||0}))});
    if(req.method==='GET'&&url.pathname==='/api/public/announcements')return sendJSON(res,200,{items:store.announcements.filter(a=>a.status==='PUBLISHED'&&a.visibility==='PUBLIC').sort((a,b)=>Number(b.pinned)-Number(a.pinned)||String(b.createdAt||'').localeCompare(String(a.createdAt||'')))});
    if(req.method==='GET'&&url.pathname==='/api/public/supreme-notice')return sendJSON(res,200,{notice:supremeNotice()});
    if(req.method==='GET'&&url.pathname==='/api/public/settings')return sendJSON(res,200,{recruitmentOpen:store.settings.recruitmentOpen,recruitmentClosedMessage:store.settings.recruitmentClosedMessage});
    if(req.method==='POST'&&url.pathname==='/api/applications'){
  rateLimit(req,'applications',30,15*60*1000);
  const body=await bodyJSON(req,12000);
  if(!store.settings.recruitmentOpen)throw httpError(403,store.settings.recruitmentClosedMessage||'O recrutamento está fechado.');
  const displayName=safeText(body.displayName,40),tag=cleanTag(body.playerTag),ageRange=safeText(body.ageRange,8),gender=normalizeGender(body.gender),phone=normalizePhone(body.phone),brawler=rosterEntry(body.desiredBrawlerId),motivation=safeText(body.motivation,500);
  if(body.privacyAcknowledged!==true)throw httpError(400,'É necessário confirmar a leitura do aviso de privacidade.');
  if(!gender)throw httpError(400,'Informe seu gênero para enviar a candidatura.');
  if(!displayName||!tag||!ageRange||!phone||!brawler)throw httpError(400,'Preencha nome, tag, faixa etária, telefone e Brawler desejado.');
  if(!tagIsValid(tag))throw httpError(400,'Tag inválida. Confira os caracteres permitidos.');
  if(!allowedAgeRanges.has(ageRange))throw httpError(400,'Faixa etária inválida.');
  if(store.applications.some(a=>cleanTag(a.playerTag)===tag&&activeStatuses.has(a.status)&&!a.archivedAt)||store.members.some(m=>cleanTag(m.playerTag)===tag&&m.status==='ACTIVE'))throw httpError(409,'Já existe uma candidatura ativa ou vínculo cadastrado para esta tag.');
  if(brawlerState(brawler.key)!=='AVAILABLE')throw httpError(409,'Este Brawler foi reservado ou representado. Escolha outro.');
  let apiLookupStatus='PENDING',trophiesAtApplication=null,applicationTrophiesCapturedAt=null,verifiedNickname=null,playerStatsAtApplication=null,clubAtApplication=null,brawlersAtApplication=[];
  const trackingProtocol='SP-'+new Date().getFullYear()+'-'+crypto.randomBytes(4).toString('hex').toUpperCase();
  const trackingCode=crypto.randomBytes(16).toString('hex').toUpperCase();
  const trackingCodeHash=crypto.createHash('sha256').update(trackingCode).digest('hex');
  const application={id:id(),trackingProtocol,trackingCodeHash,displayName,gameNickname:verifiedNickname,playerTag:tag,ageRange,gender,phone,desiredBrawlerId:brawler.id,desiredBrawlerKey:brawler.key,desiredBrawlerName:brawler.name,motivation,status:'PENDING',apiLookupStatus,trophiesAtApplication,applicationTrophiesCapturedAt,playerStatsAtApplication,clubAtApplication,brawlersAtApplication,submittedAt:nowISO(),createdAt:nowISO(),updatedAt:nowISO(),privateNotes:[],history:[{status:'PENDING',at:nowISO(),by:'Sistema',reason:'Candidatura recebida e encaminhada para análise administrativa.'}],reservationExpiresAt:new Date(Date.now()+Math.max(1,Math.min(336,Number(store.settings.reservationHours)||72))*60*60*1000).toISOString()};
  await mutate(()=>{if(!store.settings.recruitmentOpen)throw httpError(403,store.settings.recruitmentClosedMessage||'O recrutamento está fechado.');if(brawlerState(brawler.key)!=='AVAILABLE')throw httpError(409,'Este Brawler foi reservado durante o envio. Escolha outro.');if(store.applications.some(a=>cleanTag(a.playerTag)===tag&&activeStatuses.has(a.status)&&!a.archivedAt)||store.members.some(m=>cleanTag(m.playerTag)===tag&&m.status==='ACTIVE'))throw httpError(409,'Já existe uma candidatura ativa ou vínculo cadastrado para esta tag.');store.applications.unshift(application);audit(null,'Candidatura recebida',`${displayName} • ${tag} • ${brawler.name}`);});
  setImmediate(()=>enrichApplicationApiData(application.id,tag).catch(error=>console.error('[STAR PARK] Falha ao enriquecer candidatura:',fmtError(error))));
  return sendJSON(res,201,{ok:true,applicationId:application.id,protocol:trackingProtocol,accessCode:trackingCode,status:application.status,apiLookupStatus,whatsappCommunityUrl:WHATSAPP_COMMUNITY_URL||null,queued:Boolean(survival),message:survival?'Recebido, confirmando. Sua candidatura está guardada e será confirmada quando o banco voltar. Guarde o protocolo e o código de acesso.':'Candidatura recebida. Guarde o protocolo e o código de acesso para acompanhar o andamento.'});
}
if(req.method==='POST'&&url.pathname==='/api/login'){
      rateLimit(req,'login',12,15*60*1000);const body=await bodyJSON(req,5000);const identifier=safeText(body.identifier||body.username,180).toLowerCase();const password=String(body.password||'');const user=store.users.find(u=>(String(u.username||'').toLowerCase()===identifier||(u.usernameSetupRequired&&String(u.legacyLoginEmail||'').toLowerCase()===identifier))&&!u.disabled);if(!user||!user.passwordHash)throw httpError(401,'Nome de usuário ou senha incorretos.');if(!(await passwordMatches(password,user)))throw httpError(401,'Nome de usuário ou senha incorretos.');if(!SESSION_SECRET)throw httpError(503,'O login ainda não foi ativado. Configure STAR_PARK_SESSION_SECRET no servidor.');if(masterState().frozen&&!isPrimaryOwner(user))throw httpError(503,masterState().frozen.message||'A STAR PARK está congelada pela conta principal.');
      const sessionId=crypto.randomBytes(32).toString('hex');const csrf=crypto.randomBytes(24).toString('hex');sessions.set(sessionId,{userId:user.id,csrf,expiresAt:Date.now()+12*60*60*1000});
      if(user.role==='OWNER'||user.role==='ADMIN'||accountRoles(user).some(r=>['OWNER','ADMIN'].includes(r))){try{await mutate(()=>{masterState();store.accessLog.unshift({id:id(),userId:user.id,name:user.name||user.username||user.id,username:user.username||null,role:isPrimaryOwner(user)?'Conta principal':user.role==='OWNER'?'Propriedade':'Administração',at:nowISO(),origin:maskIp(req.socket.remoteAddress),device:safeText(req.headers['user-agent'],120)});store.accessLog=store.accessLog.slice(0,1000);},{essential:false,origin:'login',label:'Registro de acesso da equipe'});}catch{}}
      persistVaultSoon();setCookie(res,'sp_session',`${sessionId}.${sessionSignature(sessionId)}`,{httpOnly:true});setCookie(res,'sp_csrf',csrf,{httpOnly:false});return sendJSON(res,200,{ok:true,user:publicUser(user),csrf});
    }
    if(req.method==='POST'&&url.pathname==='/api/member/account-requests'){
  rateLimit(req,'member-account-request',3,60*60*1000);
  const body=await bodyJSON(req,6000),username=safeText(body.username,24).toLowerCase(),tag=cleanTag(body.playerTag),password=String(body.password||'');
  if(!/^[a-z0-9._-]{3,24}$/.test(username))throw httpError(400,'O nome de usuário deve ter de 3 a 24 caracteres: letras, números, ponto, hífen ou sublinhado.');
  if(!tagIsValid(tag))throw httpError(400,'Tag de jogador inválida. Confira a tag no Brawl Stars.');
  if(password.length<6||password.length>128)throw httpError(400,'A senha precisa ter entre 6 e 128 caracteres.');
  const member=store.members.find(m=>cleanTag(m.playerTag)===tag&&m.status==='ACTIVE'&&!m.hiddenAt);
  if(!member)throw httpError(409,'Não encontramos um membro ativo com essa tag. A administração precisa confirmar sua entrada primeiro.');
  if(!memberAccountEligible(member,store.applications))throw httpError(409,'A solicitação só está disponível após candidatura aprovada e entrada confirmada pela equipe.');
  if(store.users.some(u=>u.username===username))throw httpError(409,'Este nome de usuário já possui uma conta.');
  if(store.users.some(u=>u.memberId===member.id&&accountRoles(u).includes('MEMBER')))throw httpError(409,'Este membro já possui uma conta vinculada. Fale com a administração para recuperar o acesso.');
  if(store.accountRequests.some(r=>r.status==='PENDING'&&(r.username===username||r.memberId===member.id)))throw httpError(409,'Já existe uma solicitação aguardando análise para este usuário ou membro.');
  const salt=crypto.randomBytes(16).toString('hex'),passwordHash=(await scrypt(password,salt,64)).toString('hex');
  const requestRecord={id:id(),memberId:member.id,displayName:member.displayName,playerTag:tag,username,salt,passwordHash,status:'PENDING',createdAt:nowISO(),reviewedAt:null,reviewedBy:null};
  await mutate(()=>{const currentMember=store.members.find(m=>m.id===member.id&&m.status==='ACTIVE'&&!m.hiddenAt&&cleanTag(m.playerTag)===tag);if(!currentMember||!memberAccountEligible(currentMember,store.applications))throw httpError(409,'O vínculo ou a aprovação mudou. Peça à administração para conferir seu cadastro.');if(store.users.some(u=>u.username===username)||store.users.some(u=>u.memberId===currentMember.id&&accountRoles(u).includes('MEMBER'))||store.accountRequests.some(r=>r.status==='PENDING'&&(r.username===username||r.memberId===currentMember.id)))throw httpError(409,'Já existe uma conta ou solicitação para este usuário ou membro.');requestRecord.displayName=currentMember.displayName;store.accountRequests.unshift(requestRecord);audit(null,'Solicitação de conta recebida',`${currentMember.displayName} • ${tag} • @${username}`);});
  return sendJSON(res,202,{ok:true,status:'PENDING',message:'Solicitação recebida. A administração precisa aprovar o primeiro acesso.'});
}
if(req.method==='GET'&&url.pathname==='/api/session'){const user=currentUser(req);const session=getSession(req);const ghostMember=session?.ghostMemberId?store.members.find(m=>m.id===session.ghostMemberId):null;return sendJSON(res,200,{authenticated:Boolean(user),user:user?publicUser(user):null,csrf:session?.csrf||null,ghost:ghostMember?{memberId:ghostMember.id,displayName:ghostMember.displayName}:null,supremeNotice:supremeNotice(),frozen:Boolean(masterState().frozen)});}
    if(req.method==='POST'&&url.pathname==='/api/logout'){checkCsrf(req);const cookies=parseCookies(req);sessions.delete(String(cookies.sp_session||'').split('.')[0]);persistVaultSoon();clearCookie(res,'sp_session');clearCookie(res,'sp_csrf');return sendJSON(res,200,{ok:true});}
    const user=currentUser(req);
    {const sess=getSession(req);if(sess?.ghostMemberId&&req.method!=='GET'&&!['/api/admin/master/ghost/exit','/api/logout'].includes(url.pathname))throw httpError(403,'Modo fantasma é somente leitura. Saia do modo fantasma para agir.');}
    // 7.6.2: quem entrou com senha temporária só pode trocar a senha (ou sair,
    // rota tratada acima) até concluir a troca. Não confia só no frontend.
    if(user?.mustChangePassword&&url.pathname.startsWith('/api/')&&!(req.method==='POST'&&url.pathname==='/api/account/password')){
      const error=httpError(403,'Troque sua senha para continuar.');
      error.code='MUST_CHANGE_PASSWORD';
      throw error;
    }
    if(req.method==='POST'&&url.pathname==='/api/account/password'){
      checkCsrf(req);if(!user)throw httpError(401,'Faça login para continuar.');
      rateLimit(req,'password-change',12,15*60*1000);
      const body=await bodyJSON(req,3000);
      const currentPassword=String(body.currentPassword||''),newPassword=String(body.newPassword||'');
      if(newPassword.length<6||newPassword.length>128)throw httpError(400,'A nova senha precisa ter entre 6 e 128 caracteres.');
      if(newPassword===currentPassword)throw httpError(400,'A nova senha precisa ser diferente da senha atual.');
      if(!await passwordMatches(currentPassword,user))throw httpError(401,'A senha atual está incorreta.');
      const {salt,passwordHash}=await hashPassword(newPassword);
      const wasTemporary=Boolean(user.mustChangePassword);
      await mutate(()=>{
        const current=store.users.find(item=>item.id===user.id&&!item.disabled);
        if(!current)throw httpError(401,'Conta não encontrada.');
        current.salt=salt;current.passwordHash=passwordHash;
        current.mustChangePassword=false;
        current.passwordChangedAt=nowISO();
        audit(current,'Senha alterada',`@${current.username||current.name||current.id} • ${wasTemporary?'troca obrigatória após senha temporária':'troca voluntária'}`);
      });
      // Mantém a pessoa logada, com sessão nova (a antiga deixa de valer).
      const cookies=parseCookies(req);
      sessions.delete(String(cookies.sp_session||'').split('.')[0]);
      const sessionId=crypto.randomBytes(32).toString('hex'),csrf=crypto.randomBytes(24).toString('hex');
      sessions.set(sessionId,{userId:user.id,csrf,expiresAt:Date.now()+12*60*60*1000});
      persistVaultSoon();
      setCookie(res,'sp_session',`${sessionId}.${sessionSignature(sessionId)}`,{httpOnly:true});
      setCookie(res,'sp_csrf',csrf,{httpOnly:false});
      return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(item=>item.id===user.id)),csrf});
    }
    if(req.method==='POST'&&url.pathname==='/api/account/username'){
  checkCsrf(req);if(!user)throw httpError(401,'Faça login para continuar.');
  const body=await bodyJSON(req,3000),username=safeText(body.username,24).toLowerCase();
  if(!/^[a-z0-9._-]{3,24}$/.test(username))throw httpError(400,'Escolha um nome de usuário de 3 a 24 caracteres.');
  await mutate(()=>{const current=store.users.find(item=>item.id===user.id&&!item.disabled);if(!current)throw httpError(401,'Conta não encontrada.');if(current.username&&current.username!==username)throw httpError(409,'Esta conta já possui um nome de usuário.');if(store.users.some(item=>item.id!==current.id&&item.username===username))throw httpError(409,'Este nome de usuário já está em uso.');current.username=username;delete current.legacyLoginEmail;delete current.email;current.usernameSetupRequired=false;audit(current,'Nome de usuário definido',`@${username}`);});
  return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(item=>item.id===user.id))});
}
    // ===== 7.6.11 Pacote Mestre da Conta principal =====
    if(url.pathname.startsWith('/api/admin/master')){
      const masterPath=url.pathname;
      if(req.method==='GET'&&masterPath==='/api/admin/master'){
        requirePrimary(user);await effectivateDuePrimaryTransfer().catch(()=>{});
        const m=masterState();
        const oldCounts=oldDataCounts(0);
        return sendJSON(res,200,{ok:true,frozen:m.frozen,notice:supremeNotice(),transfer:m.transfer,
          alerts:store.masterAlerts.slice(0,100),unreadAlerts:store.masterAlerts.filter(a=>!a.readAt).length,
          accessLog:store.accessLog.slice(0,100),
          audit:store.audit.slice(0,200).map(a=>({...a,reversible:Boolean(a.undo&&!a.undoneAt)})),
          owners:store.users.filter(u=>u.role==='OWNER'||accountRoles(u).includes('OWNER')).map(publicUser),
          members:store.members.filter(x=>x.status==='ACTIVE').map(x=>({id:x.id,displayName:x.displayName,representedBrawlerName:x.representedBrawlerName})),
          sessions:[...sessions.values()].filter(x=>x.expiresAt>Date.now()).length,
          survival:Boolean(survival),oldCounts,autoBackupAvailable:Boolean(vaultMeta.masterAutoBackup),
          counts:{users:store.users.length,members:store.members.length,applications:store.applications.length,audit:store.audit.length}});
      }
      if(req.method==='GET'&&(masterPath==='/api/admin/master/backup'||masterPath==='/api/admin/master/export')){
        requirePrimary(user);const backup=makeBackup();
        await mutate(()=>{audit(user,masterPath.endsWith('backup')?'Backup completo baixado':'Dados exportados',`Versão ${APP_VERSION} • ${backup.exportedAt}`);});
        const body=Buffer.from(JSON.stringify(backup,null,2));
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':`attachment; filename="star-park-backup-${backup.exportedAt.slice(0,10)}.json"`,'Content-Length':body.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        return res.end(body);
      }
      if(req.method==='GET'&&masterPath==='/api/admin/master/auto-backup'){
        requirePrimary(user);if(!vaultMeta.masterAutoBackup)throw httpError(404,'Nenhuma cópia automática guardada.');
        const body=Buffer.from(JSON.stringify(vaultMeta.masterAutoBackup,null,2));
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="star-park-copia-automatica-antes-da-restauracao.json"','Content-Length':body.length,'Cache-Control':'no-store'});
        return res.end(body);
      }
      if(req.method==='GET'&&masterPath==='/api/admin/master/audit/export'){
        requirePrimary(user);const q=safeText(url.searchParams.get('q'),80).toLowerCase();
        const items=store.audit.filter(a=>!q||`${a.action} ${a.detail} ${a.actorName}`.toLowerCase().includes(q));
        const body=Buffer.from(JSON.stringify({exportedAt:nowISO(),items},null,2));
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="star-park-auditoria.json"','Content-Length':body.length,'Cache-Control':'no-store'});
        return res.end(body);
      }
      checkCsrf(req);requirePrimary(user);
      const body=await bodyJSON(req,masterPath==='/api/admin/master/restore'?25_000_000:20000);
      const currentSessionId=String(parseCookies(req).sp_session||'').split('.')[0];
      if(req.method==='POST'&&masterPath==='/api/admin/master/freeze'){
        const message=safeText(body.message,200)||'A STAR PARK está congelada pela conta principal. Voltamos já.';
        await mutate(()=>{masterState().frozen={message,at:nowISO(),by:user.id,panic:false};audit(user,'Casa congelada',message);masterAlert('congelamento','A casa foi congelada pela conta principal.');});
        return sendJSON(res,200,{ok:true,frozen:masterState().frozen});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/unfreeze'){
        if(masterState().frozen?.panic)await confirmMaster(body,'DESFAZER PÂNICO',user);
        await mutate(()=>{masterState().frozen=null;audit(user,'Casa descongelada','A conta principal reabriu a casa.');});
        vaultMeta.controls.syncsPaused=false;vaultMeta.controls.forceEconomic=false;await persistVault();
        return sendJSON(res,200,{ok:true});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/panic'){
        if(safeText(body.confirmation,80)!=='BOTÃO DE PÂNICO')throw httpError(400,'Digite exatamente "BOTÃO DE PÂNICO" para confirmar.');
        await mutate(()=>{masterState().frozen={message:safeText(body.message,200)||'A STAR PARK entrou em modo seguro. Voltamos já.',at:nowISO(),by:user.id,panic:true};audit(user,'Botão de pânico acionado','Casa congelada, sessões derrubadas e modo seguro ligado.');masterAlert('panico','Botão de pânico acionado.');});
        let revoked=0;for(const [sid,sess] of sessions.entries()){if(sid!==currentSessionId){sessions.delete(sid);revoked++;}}
        vaultMeta.controls.syncsPaused=true;vaultMeta.controls.forceEconomic=true;await persistVault();
        return sendJSON(res,200,{ok:true,revokedSessions:revoked});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/restore'){
        await confirmMaster(body,'RESTAURAR BACKUP',user);
        const backup=body.backup;
        if(!backup||backup.kind!=='star-park-backup'||!backup.store||typeof backup.store!=='object')throw httpError(400,'Arquivo de backup inválido.');
        if(backup.checksum!==storeChecksum(backup.store))throw httpError(400,'Backup corrompido: a conferência de integridade falhou. Nada foi restaurado.');
        for(const key of ['users','members','applications','audit','settings'])if(!(key in backup.store))throw httpError(400,`Backup incompleto: falta ${key}. Nada foi restaurado.`);
        const autoBackup=makeBackup();
        const currentPrimary=JSON.parse(JSON.stringify(primaryOwnerAccount()));
        await mutate(()=>{
          const restored=JSON.parse(JSON.stringify(backup.store));
          // Segurança: a conta principal atual nunca é perdida numa restauração.
          restored.users=(restored.users||[]).filter(u=>u.id!==currentPrimary.id);
          for(const u of restored.users)u.primaryOwner=false;
          restored.users.unshift(currentPrimary);
          // Arquivo de partidas: união, nunca substituição. Backup sem
          // battleArchive preserva o arquivo existente inteiro.
          const currentArchive=cloneJSON(store.battleArchive||[]);
          restored.battleArchive=Array.isArray(restored.battleArchive)
            ?unionBattleArchives(currentArchive,restored.battleArchive)
            :currentArchive;
          for(const doc of restored.battleArchive)battleArchiveDirtyDocIds.add(doc.id);
          syncStoreObject(store,{...defaultStore(),...restored,settings:{...defaultStore().settings,...(restored.settings||{})}});
          masterState();
          audit(user,'Backup restaurado',`Backup de ${safeText(backup.exportedAt,40)} • cópia automática do estado anterior gerada`);
          masterAlert('restauracao','Um backup foi restaurado pela conta principal.');
        });
        let revoked=0;for(const [sid,sess] of sessions.entries()){if(sid!==currentSessionId){sessions.delete(sid);revoked++;}}
        await persistVault();
        vaultMeta.masterAutoBackup=autoBackup;await persistVault();return sendJSON(res,200,{ok:true,autoBackupAvailable:true,revokedSessions:revoked});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/transfer/start'){
        await confirmMaster(body,'TRANSFERIR CONTA PRINCIPAL',user);
        const target=store.users.find(u=>u.id===safeText(body.targetId,80)&&!u.disabled&&(u.role==='OWNER'||accountRoles(u).includes('OWNER')));
        if(!target||target.id===user.id)throw httpError(400,'Escolha uma conta de Propriedade ativa, diferente da sua.');
        const effectiveAt=new Date(nowMs()+3*24*60*60*1000).toISOString();
        await mutate(()=>{masterState().transfer={targetId:target.id,targetName:target.name||target.username,requestedAt:nowISO(),effectiveAt,requestedById:user.id};audit(user,'Transferência da Conta principal iniciada',`Para ${target.name||target.username} • espera até ${effectiveAt}`);masterAlert('transferencia',`Transferência da Conta principal iniciada para ${target.name||target.username}.`);});
        return sendJSON(res,200,{ok:true,transfer:masterState().transfer});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/transfer/cancel'){
        if(!masterState().transfer)throw httpError(409,'Não há transferência em espera.');
        await mutate(()=>{masterState().transfer=null;audit(user,'Transferência da Conta principal cancelada','Cancelada pela conta principal durante a espera.');});
        return sendJSON(res,200,{ok:true});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/transfer/skip-wait'){
        await confirmMaster(body,'TRANSFERIR CONTA PRINCIPAL',user);
        const t=masterState().transfer;if(!t)throw httpError(409,'Não há transferência em espera.');
        await mutate(()=>{const target=store.users.find(u=>u.id===t.targetId&&!u.disabled&&(u.role==='OWNER'||accountRoles(u).includes('OWNER')));if(!target)throw httpError(409,'A conta de destino não é mais Propriedade ativa.');applyPrimaryTransfer(target,user,'espera pulada pela conta principal');});
        return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(u=>u.id===user.id))});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/sessions/revoke-all'){
        if(safeText(body.confirmation,80)!=='DERRUBAR SESSÕES')throw httpError(400,'Digite exatamente "DERRUBAR SESSÕES" para confirmar.');
        let revoked=0;for(const [sid] of sessions.entries()){if(sid!==currentSessionId){sessions.delete(sid);revoked++;}}
        await mutate(()=>audit(user,'Todas as sessões derrubadas',`${revoked} sessão(ões) encerradas; a sessão atual da conta principal foi mantida.`));
        await persistVault();
        return sendJSON(res,200,{ok:true,revokedSessions:revoked});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/notice'){
        const text=safeText(body.text,300);
        const days=Number(body.days);const expiresAt=text&&Number.isFinite(days)&&days>0?new Date(nowMs()+Math.min(days,90)*86400000).toISOString():null;
        await mutate(()=>{masterState().notice=text?{text,expiresAt,at:nowISO(),by:user.id}:null;audit(user,text?'Aviso supremo publicado':'Aviso supremo removido',text||'Sem aviso.');});
        return sendJSON(res,200,{ok:true,notice:supremeNotice()});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/ghost/start'){
        const member=store.members.find(m=>m.id===safeText(body.memberId,80)&&m.status==='ACTIVE');
        if(!member)throw httpError(404,'Membro ativo não encontrado.');
        const sess=getSession(req);sess.ghostMemberId=member.id;
        await mutate(()=>audit(user,'Modo fantasma iniciado',`Visualizando como ${member.displayName} (somente leitura).`));
        await persistVault();
        return sendJSON(res,200,{ok:true,ghost:{memberId:member.id,displayName:member.displayName}});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/ghost/exit'){
        const sess=getSession(req);const member=store.members.find(m=>m.id===sess?.ghostMemberId);
        if(sess)delete sess.ghostMemberId;
        await mutate(()=>audit(user,'Modo fantasma encerrado',member?`Saiu da visualização de ${member.displayName}.`:'Sem membro.'));
        await persistVault();
        return sendJSON(res,200,{ok:true});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/alerts/read'){
        await mutate(()=>{for(const a of store.masterAlerts)if(!a.readAt)a.readAt=nowISO();});
        return sendJSON(res,200,{ok:true});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/gateway'){
        const action=safeText(body.action,40);
        if(action==='set-limits'){
          for(const [key,min] of [['reads',100],['writes',100],['deletes',50]]){if(body[key]!=null&&(!Number.isFinite(Number(body[key]))||Number(body[key])<min))throw httpError(400,`Limite inválido para ${key}.`);}
          setFirestoreGatewayLimits({reads:body.reads,writes:body.writes,deletes:body.deletes},{by:user.name||'Conta principal'});
          await flushFirestoreGatewayState();
          await mutate(()=>audit(user,'Limites do Gateway ajustados pela conta principal',JSON.stringify({reads:body.reads??null,writes:body.writes??null,deletes:body.deletes??null})));
        }else if(action==='enter-emergency'){
          if(safeText(body.confirmation,80)!=='MODO DE EMERGÊNCIA')throw httpError(400,'Digite exatamente "MODO DE EMERGÊNCIA" para confirmar.');
          enterSurvival('Modo de emergência forçado pela conta principal.');
          await mutate(()=>{audit(user,'Modo de emergência forçado','Entrada manual pela conta principal.');masterAlert('emergencia','Modo de emergência forçado.');});
        }else if(action==='exit-emergency'){
          if(!survival)return sendJSON(res,200,{ok:true,message:'O modo de emergência já está desligado.'});
          if(firestoreDb){try{await readStoreRevision(firestoreDb,{essential:false,origin:'survival'});await exitSurvivalAndDrain();}catch{throw httpError(503,'O banco ainda não respondeu. O modo de emergência continua ligado para proteger os dados.');}}
          else{survival=null;vaultMeta.survival=null;await persistVault();}
          await mutate(()=>audit(user,'Modo de emergência encerrado','Saída manual pela conta principal.'));
        }else throw httpError(400,'Ação desconhecida.');
        return sendJSON(res,200,{ok:true,survival:Boolean(survival)});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/delete-old'){
        await confirmMaster(body,'APAGAR DADOS ANTIGOS',user);
        const days=Math.max(0,Math.min(3650,Number(body.olderThanDays)||0));
        const categories=Array.isArray(body.categories)?body.categories:[];
        if(!categories.length)throw httpError(400,'Escolha o que apagar.');
        const cutoff=nowMs()-days*86400000;const removed={};
        await mutate(()=>{
          if(categories.includes('archivedApplications')){
            const before=store.applications.length;
            store.applications=store.applications.filter(a=>!(a.archivedAt&&Date.parse(a.archivedAt)<=cutoff));
            removed.archivedApplications=before-store.applications.length;
          }
          if(categories.includes('leftMembers')){
            const before=store.members.length;
            store.members=store.members.filter(m=>!(m.status==='LEFT'&&Date.parse(m.hiddenAt||m.statusUpdatedAt||m.joinedAt||0)<=cutoff));
            removed.leftMembers=before-store.members.length;
          }
          if(categories.includes('exitArchive')){
            const before=(store.memberExitArchive||[]).length;
            store.memberExitArchive=(store.memberExitArchive||[]).filter(x=>Date.parse(x.at||0)>cutoff);
            removed.exitArchive=before-store.memberExitArchive.length;
          }
          audit(user,'Dados antigos apagados',`${JSON.stringify(removed)} • mais de ${days} dia(s) • membro ativo e conta principal nunca são apagados`);
          masterAlert('apagar-dados',`Dados antigos apagados: ${JSON.stringify(removed)}.`);
        });
        return sendJSON(res,200,{ok:true,removed});
      }
      if(req.method==='POST'&&masterPath==='/api/admin/master/undo'){
        if(safeText(body.confirmation,80)!=='DESFAZER AÇÃO')throw httpError(400,'Digite exatamente "DESFAZER AÇÃO" para confirmar.');
        const entry=store.audit.find(a=>a.id===safeText(body.auditId,80));
        if(!entry)throw httpError(404,'Registro não encontrado.');
        if(!entry.undo||entry.undoneAt)throw httpError(409,'Esta ação não é reversível com segurança.');
        await mutate(()=>{
          const current=store.audit.find(a=>a.id===entry.id);
          const undo=current.undo;
          if(undo.type==='member-status'){
            const member=store.members.find(m=>m.id===undo.memberId);if(!member)throw httpError(409,'Membro não existe mais.');
            member.status=undo.before.status;if(undo.before.hiddenAt)member.hiddenAt=undo.before.hiddenAt;else delete member.hiddenAt;
            member.statusUpdatedAt=nowISO();member.statusReason='Desfeito pela conta principal.';
          }else if(undo.type==='member-correct'){
            const member=store.members.find(m=>m.id===undo.memberId);if(!member)throw httpError(409,'Membro não existe mais.');
            Object.assign(member,undo.beforeMember);
            if(undo.applicationId){const app=store.applications.find(a=>a.id===undo.applicationId);if(app)Object.assign(app,undo.beforeApplication);}
          }else if(undo.type==='user-disabled'){
            const target=store.users.find(u=>u.id===undo.userId);if(!target||isPrimaryOwner(target))throw httpError(409,'Conta não pode ser alterada.');
            target.disabled=undo.before;if(!undo.before){delete target.disabledAt;delete target.disabledBy;delete target.disabledReason;}
          }else if(undo.type==='user-role'){
            const target=store.users.find(u=>u.id===undo.userId);if(!target||isPrimaryOwner(target))throw httpError(409,'Conta não pode ser alterada.');
            target.role=undo.before.role;target.roles=undo.before.roles;target.permissions=undo.before.permissions;
          }else throw httpError(409,'Tipo de ação não reversível.');
          current.undoneAt=nowISO();current.undoneBy=user.id;
          audit(user,'Ação desfeita',`${current.action} • ${current.detail}`);
        });
        return sendJSON(res,200,{ok:true});
      }
      throw httpError(404,'Rota da Conta principal não encontrada.');
    }
    if(req.method==='GET'&&url.pathname==='/api/admin/gateway'){
      requirePermission(user,'api.sync');
      return sendJSON(res,200,gatewayPanelSnapshot());
    }
    if(req.method==='POST'&&url.pathname==='/api/admin/gateway/actions'){
      checkCsrf(req);requirePermission(user,'api.sync');
      const body=await bodyJSON(req,4000);const action=safeText(body.action,40);
      if(action==='pause-syncs')vaultMeta.controls.syncsPaused=true;
      else if(action==='resume-syncs')vaultMeta.controls.syncsPaused=false;
      else if(action==='force-economic')vaultMeta.controls.forceEconomic=true;
      else if(action==='release-economic')vaultMeta.controls.forceEconomic=false;
      else if(action==='release-update-lock'){vaultMeta.controls.updateLockReleased=true;bootInfo.warning=null;}
      else if(action==='reconnect'){
        if(!survival)return sendJSON(res,200,{ok:true,message:'Banco já está respondendo; nada a reconectar.',...gatewayPanelSnapshot()});
        try{await readStoreRevision(firestoreDb,{essential:false,origin:'survival'});await exitSurvivalAndDrain();}
        catch(error){scheduleReconnect();return sendJSON(res,503,{ok:false,error:'Banco ainda indisponível. A reconexão automática continua espaçada.',survival:survivalNow()});}
      }
      else if(action==='capture-baseline'){
        const member=store.members.find(m=>m.id===safeText(body.memberId,80)&&m.status==='ACTIVE');
        if(!member)throw httpError(404,'Membro não encontrado.');
        scheduleBaselineCapture(member);
      }
      else if(action==='set-limits'){
        if(!isPrimaryOwner(user))throw httpError(403,'Somente a conta principal pode ajustar os limites do Gateway.');
        for(const [key,min] of [['reads',100],['writes',100],['deletes',50]]){if(body[key]!=null&&(!Number.isFinite(Number(body[key]))||Number(body[key])<min))throw httpError(400,`Limite inválido para ${key}. Informe um número a partir de ${min}.`);}setFirestoreGatewayLimits({reads:body.reads,writes:body.writes,deletes:body.deletes},{by:user.name||user.username||'Propriedade'});
        await flushFirestoreGatewayState();
      }
      else throw httpError(400,'Ação do Gateway desconhecida.');
      await mutate(()=>audit(user,'Ação no painel Cota e Gateway',action),{origin:'admin',label:'Ação no painel Cota e Gateway'}).catch(()=>{});
      await persistVault();
      return sendJSON(res,200,gatewayPanelSnapshot());
    }
    if(req.method==='GET'&&url.pathname==='/api/admin/api-diagnostics'){
      requirePermission(user,'api.sync');
      const checkedAt=nowISO();
      let safeBase='URL invalida';
      try{const parsedBase=new URL(API_BASE);safeBase=parsedBase.origin+parsedBase.pathname;}catch{}
      try{
        const payload=await officialFetch('/brawlers?limit=1',{bypassCooldown:true});
        const items=Array.isArray(payload?.items)?payload.items:Array.isArray(payload?.list)?payload.list:Array.isArray(payload?.brawlers)?payload.brawlers:Array.isArray(payload)?payload:[];
        return sendJSON(res,200,{ok:true,checkedAt,base:safeBase,status:200,returnedItems:items.length,lastSuccessAt:lastOfficialApiSuccessAt,lastFailureAt:lastOfficialApiFailureAt,consecutiveFailures:officialApiFailureCount});
      }catch(error){
        return sendJSON(res,502,{ok:false,checkedAt,base:safeBase,configured:API_TOKEN_VALID,error:fmtError(error),diagnostic:error.diagnostic||lastOfficialApiDiagnostic,cooldownUntil:apiCooldownUntil?new Date(apiCooldownUntil).toISOString():null});
      }
    }

    if(req.method==='GET'&&url.pathname==='/api/member/me'){const ghostId=getSession(req)?.ghostMemberId;if(!ghostId)requirePermission(user,'member.self');const member=store.members.find(m=>m.id===(ghostId||user.memberId)&&m.status==='ACTIVE');if(!member)throw httpError(404,'Perfil de membro não encontrado.');const battles=member.battleHistory||[];const trophies=validNumber(member.currentTrophies)?Number(member.currentTrophies):null;const observed=Number(member.battleUsage?.totalObserved)||battles.length;const achievements=[{id:'profile-sync',title:'Primeira sincronizacao',description:'Perfil consultado pela API oficial.',earned:Boolean(member.currentTrophiesCapturedAt)},{id:'five-thousand',title:'5 mil trofeus',description:'Alcance 5.000 trofeus atuais.',earned:trophies!==null&&trophies>=5000},{id:'twenty-five-thousand',title:'25 mil trofeus',description:'Alcance 25.000 trofeus atuais.',earned:trophies!==null&&trophies>=25000},{id:'ten-battles',title:'Dez batalhas observadas',description:'Dez partidas registradas pelo Star Park.',earned:observed>=10}];const timeline=[...(member.joinedAt?[{id:'joined',type:'joined',title:'Entrada na Star Park',at:member.joinedAt}]:[]),...(member.trophyHistory||[]).slice(-8).map((x,i)=>({id:'trophy-'+i,type:'trophy',title:'Registro de trofeus: '+x.trophies,at:x.capturedAt})),...battles.slice(-8).map((x,i)=>({id:'battle-'+i,type:'battle',title:(x.brawlerName||'Batalha')+' · '+(x.result||'resultado indisponivel'),at:x.battleTime||x.observedAt}))].filter(x=>x.at).sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,15);const notifications=[...(store.announcements||[]).filter(a=>a.status==='PUBLISHED'&&a.visibility!=='PUBLIC').slice(0,5).map(a=>({id:'announcement-'+a.id,type:'announcement',title:a.title,at:a.createdAt})),...(store.events||[]).filter(e=>e.status==='PUBLISHED'&&String(e.date)>=nowISO().slice(0,10)).slice(0,5).map(e=>({id:'event-'+e.id,type:'event',title:'Evento: '+e.title,at:e.date})),...(member.apiSyncStatus&&member.apiSyncStatus!=='OK'?[{id:'api-status',type:'system',title:'Sincronizacao do perfil: '+member.apiSyncStatus,at:member.lastSyncAttemptAt||nowISO()}]:[])].sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,10);return sendJSON(res,200,{member:{...publicMember(member),profileTitle:member.profileTitle||'',bio:member.bio||'',avatar:member.avatar||null,profileTheme:member.profileTheme||'blue',gameNickname:member.gameNickname,playerTag:member.playerTag,baselineTrophies:member.baselineTrophies,baselineCapturedAt:member.baselineCapturedAt,baselineStatus:member.baselineStatus,apiSyncStatus:member.apiSyncStatus,apiSyncError:member.apiSyncError||null,playerStats:member.playerStats||null,brawlers:member.brawlers||[],trophyHistory:(member.trophyHistory||[]).slice(-60),battleStats:member.battleUsage?{...member.battleUsage,brawlers:Object.entries(member.battleUsage.brawlers||{}).map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count),modes:Object.entries(member.battleUsage.modes||{}).map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count)}:aggregateBattleStats(battles),recentBattleHistory:battles.slice().sort((a,b)=>String(b.battleTime||b.observedAt).localeCompare(String(a.battleTime||a.observedAt))).slice(0,12),publicProfileSettings:member.publicProfileSettings||{}},events:store.events.filter(e=>e.status==='PUBLISHED').map(({registrations,...e})=>({...e,registrationsCount:registrations?.length||0,isRegistered:Array.isArray(store.events.find(x=>x.id===e.id)?.registrations)&&store.events.find(x=>x.id===e.id).registrations.includes(user.memberId)})),announcements:store.announcements.filter(a=>a.status==='PUBLISHED'&&a.visibility!=='PUBLIC'),achievements,timeline,notifications});}

    if(req.method==='GET'&&(url.pathname==='/api/public/analytics'||url.pathname==='/api/member/analytics')){
      // 7.7.1: Analítica é pública; o caminho antigo de membro responde o
      // mesmo payload público (sem telefone/tag) para não quebrar atalho.
      const period=['7','30','all'].includes(url.searchParams.get('period'))?url.searchParams.get('period'):'7';
      const duelA=safeText(url.searchParams.get('a'),80)||null;
      const duelB=safeText(url.searchParams.get('b'),80)||null;
      return sendJSON(res,200,houseAnalytics(period,duelA,duelB));
    }
    if(req.method==='GET'&&url.pathname==='/api/member/journal'){
      requirePermission(user,'member.self');
      const member=store.members.find(m=>m.id===user.memberId&&m.status==='ACTIVE'&&!m.hiddenAt);
      if(!member)throw httpError(404,'Perfil de membro não encontrado.');
      // 7.6.0: Replay não herda mais a trilha da edição do Jornal revogado;
      // sem promessa de som, sem depender dos dados arquivados.
      const personal=sanitizeJournalIssue(buildPersonalJournal(member,{store,roster,now:nowISO(),soundtrack:null}));
      const season=journalSeasonState();
      const seasonIssue=season.available?sanitizeJournalIssue(buildSeasonJournal(store,roster,{now:nowISO()})):null;
      return sendJSON(res,200,{issue:personal,personal,available:Boolean(personal?.chapters?.length),season,seasonIssue,soundtrackFromLatestPublished:false});
    }
    if(req.method==='POST'&&url.pathname==='/api/member/representative'){
      checkCsrf(req);requirePermission(user,'member.self');
      throw httpError(403,'O Brawler representante só pode ser alterado pela administração. Fale com a administração da House se precisar de ajuste.');
    }

    if(req.method==='POST'&&url.pathname==='/api/member/profile'){checkCsrf(req);requirePermission(user,'member.self');const body=await bodyJSON(req);const member=store.members.find(m=>m.id===user.memberId&&m.status==='ACTIVE');if(!member)throw httpError(404,'Perfil de membro não encontrado.');const displayName=safeText(body.displayName,40);if(!displayName)throw httpError(400,'Informe o nome de exibição.');await mutate(()=>{member.displayName=displayName;member.profileTitle=safeText(body.profileTitle,40);member.bio=safeText(body.bio,180);if(['⭐','🏆','🎮','⚡','🌟','🚀'].includes(body.avatar))member.avatar=body.avatar;if(['blue','purple','gold','green'].includes(body.profileTheme))member.profileTheme=body.profileTheme;member.publicProfileSettings={...(member.publicProfileSettings||{}),public:body.public===true,showNickname:body.showNickname===true,showTag:body.showTag===true,showEvolution:body.showEvolution===true};audit(user,'Perfil pessoal atualizado',member.displayName);});return sendJSON(res,200,{ok:true});}
    if(req.method==='POST'&&url.pathname==='/api/member/privacy-request'){checkCsrf(req);requirePermission(user,'member.self');const body=await bodyJSON(req);const request={id:id(),userId:user.id,memberId:user.memberId,type:safeText(body.type,20),details:safeText(body.details,1000),status:'OPEN',createdAt:nowISO()};await mutate(()=>{store.privacyRequests.unshift(request);audit(user,'Solicitação de privacidade criada',request.type);});return sendJSON(res,201,{ok:true});}
    if(req.method==='POST'&&url.pathname==='/api/member/event-registration'){checkCsrf(req);requirePermission(user,'member.self');const body=await bodyJSON(req);const event=store.events.find(e=>e.id===body.eventId&&e.status==='PUBLISHED');if(!event)throw httpError(404,'Evento não encontrado.');await mutate(()=>{event.registrations=event.registrations||[];if(event.registrations.includes(user.memberId))return;if(event.limit&&event.registrations.length>=event.limit)throw httpError(409,'As vagas deste evento foram preenchidas.');event.registrations.push(user.memberId);audit(user,'Inscrição em evento',event.title);});return sendJSON(res,200,{ok:true});}
    if(req.method==='POST'&&url.pathname==='/api/member/event-registration/cancel'){checkCsrf(req);requirePermission(user,'member.self');const body=await bodyJSON(req);const event=store.events.find(e=>e.id===body.eventId&&e.status==='PUBLISHED');if(!event)throw httpError(404,'Evento nao encontrado.');await mutate(()=>{event.registrations=Array.isArray(event.registrations)?event.registrations:[];event.registrations=event.registrations.filter(id=>id!==user.memberId);audit(user,'Cancelamento de inscricao em evento',event.title);});return sendJSON(res,200,{ok:true});}
    if(url.pathname.startsWith('/api/admin/')){

       if(req.method==='GET'&&url.pathname==='/api/admin/captain'){
        requirePermission(user,'members.read');
        const active=store.members.filter(member=>member.status==='ACTIVE'&&!member.hiddenAt);
        const items=active.map(member=>{
          const brawler=rosterEntry(member.representedBrawlerId||member.representedBrawlerKey||member.representedBrawlerName);
          const last=member.currentTrophiesCapturedAt||member.lastSyncAt||null,age=last?Math.max(0,Math.floor((Date.now()-Date.parse(last))/86400000)):null;
          const battles=(member.battleHistory||[]).filter(item=>Date.parse(item.battleTime||item.observedAt||0)>=Date.now()-7*86400000).length;
          return {id:member.id,name:member.displayName,trophies:validNumber(member.currentTrophies)?Number(member.currentTrophies):null,brawler:member.representedBrawlerName||null,brawlerClass:brawler?(brawler.class&&brawler.class.name||brawler.class)||null:null,club:member.playerStats&&member.playerStats.club&&member.playerStats.club.name||null,lastObservedAt:last,daysSinceObserved:age,battlesObserved30d:battles,signal:age===null?'NO_HISTORY':age>14?'OLD_DATA':'RECENT_DATA'};
        });
        return sendJSON(res,200,{items,assignments:store.settings.teamAssignments||[],generatedAt:nowISO()});
       }
       if(req.method==='POST'&&url.pathname==='/api/admin/team-assignments'){
        checkCsrf(req);requirePermission(user,'members.write');
        const body=await bodyJSON(req,30000),groups=(Array.isArray(body.groups)?body.groups:[]).slice(0,12),activeIds=new Set(store.members.filter(member=>member.status==='ACTIVE'&&!member.hiddenAt).map(member=>member.id)),seen=new Set();
        const cleanGroups=groups.map((group,index)=>({name:safeText(group.name,40)||('Equipe '+(index+1)),memberIds:(Array.isArray(group.memberIds)?group.memberIds:[]).filter(memberId=>activeIds.has(memberId)&&!seen.has(memberId)&&seen.add(memberId)).slice(0,250)}));
        await mutate(()=>{store.settings.teamAssignments=cleanGroups;audit(user,'Formação de equipes atualizada',cleanGroups.length+' equipes registradas');});
        return sendJSON(res,200,{ok:true,groups:cleanGroups});
       }

       if(req.method==='GET'&&url.pathname==='/api/admin/clubs'){
        requirePermission(user,'clubs.read');
        const activeClubs=(store.clubs||[]).filter(club=>!club.archivedAt);
        const activeMembers=store.members.filter(member=>member.status==='ACTIVE'&&!member.hiddenAt);
        const activeByTag=new Map(activeMembers.map(member=>[cleanTag(member.playerTag),member]).filter(([tag])=>tag));
        const applicationsById=new Map(store.applications.map(application=>[application.id,application]));
        const canReadPhones=hasPermission(user,'applications.phone'),clubTagSet=new Set();
        const items=activeClubs.map(club=>{
          const currentMembers=Array.isArray(club.members)?club.members:[];
          const members=currentMembers.map(player=>{
            const tag=cleanTag(player.tag);if(tag)clubTagSet.add(tag);
            const linked=activeByTag.get(tag)||null;
            const application=linked?(applicationsById.get(linked.applicationId)||store.applications.find(item=>cleanTag(item.playerTag)===tag)||null):null;
            return {...player,name:cleanDisplayName(player.name,60),roleLabel:translateStatus(player.role),registered:Boolean(linked),starParkMember:linked?{
              displayName:safeText(linked.displayName,80)||'Membro',
              brawlerName:safeText(linked.representedBrawlerName,80)||null,
              contactPhone:canReadPhones?safeText(application?.phone,32)||null:null,
            }:null};
          });
          return {...club,name:cleanDisplayName(club.name,80),typeLabel:translateStatus(club.type),members,memberCount:currentMembers.length,memberCapacity:30,vacancies:Math.max(0,30-currentMembers.length)};
        });
        const siteMembersWithoutClub=activeMembers.filter(member=>!clubTagSet.has(cleanTag(member.playerTag))).map(member=>({
          id:member.id,displayName:member.displayName,playerTag:member.playerTag,
          trophies:validNumber(member.currentTrophies)?Number(member.currentTrophies):null,
          brawlerName:member.representedBrawlerName||null,
        }));
        const allClubMembers=items.flatMap(club=>club.members);
        const uniqueClubTags=new Set(allClubMembers.map(member=>cleanTag(member.tag)).filter(Boolean));
        const summary={
          clubs:items.length,
          members:uniqueClubTags.size,
          registeredMembers:new Set(allClubMembers.filter(member=>member.registered).map(member=>cleanTag(member.tag))).size,
          unregisteredMembers:new Set(allClubMembers.filter(member=>!member.registered).map(member=>cleanTag(member.tag))).size,
          siteMembersWithoutClub:siteMembersWithoutClub.length,
          totalTrophies:items.length&&items.every(club=>validNumber(club.trophies))?items.reduce((sum,club)=>sum+Number(club.trophies),0):null,
          trophiesCoverage:{known:items.filter(club=>validNumber(club.trophies)).length,total:items.length,complete:items.length>0&&items.every(club=>validNumber(club.trophies))},
          availableSpots:items.every(club=>validNumber(club.memberCount))?items.reduce((sum,club)=>sum+Math.max(0,30-Number(club.memberCount)),0):null,
        };
        const exitHistory=(store.clubExitArchive||[]).slice().sort((a,b)=>String(b.leftAt).localeCompare(String(a.leftAt))).slice(0,500);
        return sendJSON(res,200,{items,summary,siteMembersWithoutClub,exitHistory,generatedAt:nowISO(),sync:{
          apiConfigured:API_TOKEN_VALID,inProgress:clubSyncInProgress,lastSyncAt:lastClubSyncAt,lastError:lastClubSyncError,intervalMinutes:CLUB_SYNC_INTERVAL_MINUTES,
        }});
       }
       if(req.method==='POST'&&url.pathname==='/api/admin/clubs/sync'){
        checkCsrf(req);requirePermission(user,'clubs.write');
        if(!API_TOKEN_VALID)throw httpError(503,'Configure BRAWL_STARS_API_TOKEN no servidor antes de atualizar a Rede de Clubes.');
        if(clubSyncInProgress)throw httpError(409,'A atualização da Rede de Clubes já está em andamento.');
        if(!(store.clubs||[]).some(club=>!club.archivedAt))throw httpError(400,'Cadastre pelo menos um clube antes de atualizar.');
        if(Date.now()<apiCooldownUntil)throw httpError(429,'A API oficial está em pausa de segurança. Aguarde a liberação antes de atualizar os clubes.');
        syncScheduler.noteManualStart('clubs');
        syncAllClubs().then(result=>{if(result.ok)syncScheduler.noteManualSuccess('clubs');console.log('[STAR PARK] Atualização manual da Rede de Clubes finalizada:',result);}).catch(error=>console.error('[STAR PARK] Atualização manual da Rede de Clubes falhou:',fmtError(error)));
        await mutate(()=>audit(user,'Atualização manual da Rede de Clubes','Solicitada pelo painel administrativo.'));
        return sendJSON(res,202,{ok:true,queued:true,message:'Atualização dos clubes iniciada. A lista será substituída pela versão atual e as saídas serão arquivadas.'});
       }
       if(req.method==='POST'&&url.pathname==='/api/admin/clubs'){
        checkCsrf(req);requirePermission(user,'clubs.write');
        if(!API_TOKEN_VALID)throw httpError(503,'Configure BRAWL_STARS_API_TOKEN no servidor antes de cadastrar clubes.');
        const body=await bodyJSON(req,3000),tag=cleanTag(body.tag);
        if(!tagIsValid(tag))throw httpError(400,'Informe uma tag de clube válida do Brawl Stars.');
        if((store.clubs||[]).some(club=>cleanTag(club.tag)===tag))throw httpError(409,'Este clube já está cadastrado na Rede de Clubes.');
        const latest=await fetchOfficialClub(tag),capturedAt=nowISO();
        const club={id:id(),...latest,createdAt:capturedAt,updatedAt:capturedAt,lastSyncedAt:capturedAt,lastAttemptAt:capturedAt,lastSyncError:null,
          trophyHistory:validNumber(latest.trophies)?[{trophies:Number(latest.trophies),capturedAt,delta:null,direction:'initial'}]:[]};
        await mutate(()=>{
          if((store.clubs||[]).some(item=>cleanTag(item.tag)===tag))throw httpError(409,'Este clube já foi cadastrado por outra conta da administração.');
          store.clubs.unshift(club);
          audit(user,'Clube adicionado à Rede de Clubes',`${club.name} • #${club.tag} • ${club.memberCount}/30`);
        });
        return sendJSON(res,201,{ok:true,club});
       }
       if(req.method==='GET'&&url.pathname==='/api/admin/monitoring'){
        requirePermission(user,'members.read');requirePermission(user,'applications.phone');
        const items=store.members.filter(member=>!member.hiddenAt).map(member=>{
          const application=store.applications.find(item=>item.id===member.applicationId)||store.applications.find(item=>cleanTag(item.playerTag)===cleanTag(member.playerTag));
          const memberIdentity=cleanTag(member.playerTag),adminHistory=store.audit.filter(entry=>{const detail=String(entry.detail||'');return detail.includes(String(member.displayName||''))||detail.includes(memberIdentity);}).slice(0,12);
          return {...member,ageRange:application?.ageRange||null,gender:member.gender||application?.gender||null,contactPhone:application?.phone||null,gameNickname:member.gameNickname||null,trophyHistory:(member.trophyHistory||[]).slice(-180),battleHistory:(member.battleHistory||[]).slice(-150),brawlers:(member.brawlers||[]).slice(0,120),adminHistory};
        });
        const active=store.members.filter(member=>member.status==='ACTIVE'&&!member.hiddenAt),knownTrophies=active.map(member=>member.currentTrophies).filter(validNumber).map(Number),joinedRecently=store.members.filter(member=>member.status==='ACTIVE'&&!member.hiddenAt&&member.joinedAt&&Date.parse(member.joinedAt)>=Date.now()-7*86400000).length;const trophyCoverage={known:knownTrophies.length,total:active.length,complete:active.length>0&&knownTrophies.length===active.length};const summary={active:active.length,suspended:store.members.filter(member=>member.status==='SUSPENDED'&&!member.hiddenAt).length,newLast7Days:joinedRecently,exitRecords:(store.memberExitArchive||[]).length,totalTrophies:trophyCoverage.complete?knownTrophies.reduce((sum,value)=>sum+value,0):null,trophyCoverage,validTrophyProfiles:knownTrophies.length,averageTrophies:knownTrophies.length?Math.round(knownTrophies.reduce((sum,value)=>sum+value,0)/knownTrophies.length):null,officialClubs:officialClubsSummary(active),lastPlayerSync:vaultMeta.playerSyncHeartbeat||null};return sendJSON(res,200,{items,summary,generatedAt:nowISO(),historyWindow:'Somente snapshots e partidas coletados pelo Star Park; não representa histórico vitalício.'});
      }
      if(req.method==='GET'&&url.pathname==='/api/admin/hidden'){
        requirePermission(user,'members.read');
        const canPrivate=hasPermission(user,'applications.phone');
        const stripHidden=record=>{const copy=canPrivate?{...record}:stripPrivateGender(record);if(!canPrivate)delete copy.phone;return copy;};
        return sendJSON(res,200,{members:store.members.filter(member=>Boolean(member.hiddenAt)||member.status==='LEFT').map(stripHidden),applications:store.applications.filter(item=>Boolean(item.archivedAt)).map(stripHidden),exits:(store.memberExitArchive||[]).map(stripHidden)});
      }
      const repChange=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/representative-brawler$/);
      if(req.method==='POST'&&repChange){
        checkCsrf(req);requirePermission(user,'members.write');const body=await bodyJSON(req,3000),brawler=rosterEntry(body.brawlerId),member=store.members.find(item=>item.id===repChange[1]&&!item.hiddenAt&&item.status==='ACTIVE');
        if(!member)throw httpError(404,'Membro ativo não encontrado.');if(!brawler)throw httpError(400,'Brawler não encontrado no catálogo atual.');
        if(store.members.some(item=>item.id!==member.id&&item.status==='ACTIVE'&&!item.hiddenAt&&item.representedBrawlerKey===brawler.key))throw httpError(409,'Este Brawler já representa outro membro ativo.');
        if(store.applications.some(item=>activeStatuses.has(item.status)&&!item.archivedAt&&item.desiredBrawlerKey===brawler.key))throw httpError(409,'Este Brawler está reservado por uma candidatura.');
        await mutate(()=>{const current=store.members.find(item=>item.id===member.id&&!item.hiddenAt&&item.status==='ACTIVE');if(!current)throw httpError(404,'Membro ativo não encontrado.');if(store.members.some(item=>item.id!==current.id&&item.status==='ACTIVE'&&!item.hiddenAt&&item.representedBrawlerKey===brawler.key))throw httpError(409,'O Brawler foi atribuído a outra pessoa durante a operação.');if(store.applications.some(item=>activeStatuses.has(item.status)&&!item.archivedAt&&item.desiredBrawlerKey===brawler.key))throw httpError(409,'O Brawler foi reservado durante a operação.');const previous=current.representedBrawlerName;current.representedBrawlerId=brawler.id;current.representedBrawlerKey=brawler.key;current.representedBrawlerName=brawler.name;current.representativeUpdatedAt=nowISO();current.representativeUpdatedBy=user.id;audit(user,'Brawler representante alterado',`${current.displayName}: ${previous||'não informado'} → ${brawler.name}`);});
        return sendJSON(res,200,{ok:true,brawler:brawler.name});
      }
      const hideMember=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/(hide|restore)$/);
      if(req.method==='POST'&&hideMember){
        checkCsrf(req);requirePermission(user,'members.write');const member=store.members.find(item=>item.id===hideMember[1]);if(!member)throw httpError(404,'Membro não encontrado.');
        await mutate(()=>{if(hideMember[2]==='hide'){member.hiddenAt=nowISO();member.hiddenBy=user.id;audit(user,'Membro ocultado',member.displayName);}else{delete member.hiddenAt;delete member.hiddenBy;if(member.status==='LEFT'){member.status='SUSPENDED';member.statusUpdatedAt=nowISO();member.statusReason='Restaurado do arquivo; reativação exige confirmação administrativa.';}audit(user,'Membro restaurado da área de ocultos',member.displayName);}});
        return sendJSON(res,200,{ok:true,hidden:Boolean(store.members.find(item=>item.id===member.id)?.hiddenAt)});
      }
      const archiveApplication=url.pathname.match(/^\/api\/admin\/applications\/([^/]+)\/(archive|restore)$/);
      if(req.method==='POST'&&archiveApplication){
        checkCsrf(req);requirePermission(user,'applications.write');const application=store.applications.find(item=>item.id===archiveApplication[1]);if(!application)throw httpError(404,'Candidatura não encontrada.');
        if(archiveApplication[2]==='archive'&&store.members.some(member=>(member.applicationId===application.id||cleanTag(member.playerTag)===cleanTag(application.playerTag))&&member.status==='ACTIVE'))throw httpError(409,'Esta candidatura pertence a um membro ativo e não pode ser arquivada agora.');
        await mutate(()=>{if(archiveApplication[2]==='archive'){application.archivedAt=nowISO();application.archivedBy=user.id;audit(user,'Candidatura arquivada',`${application.displayName} • ${application.playerTag}`);}else{delete application.archivedAt;delete application.archivedBy;audit(user,'Candidatura restaurada',`${application.displayName} • ${application.playerTag}`);}});
        return sendJSON(res,200,{ok:true});
      }
      const deleteHiddenMember=url.pathname.match(/^\/api\/admin\/hidden\/members\/([^/]+)$/);
      if(req.method==='DELETE'&&deleteHiddenMember){
        checkCsrf(req);requirePermission(user,'members.write');const member=store.members.find(item=>item.id===deleteHiddenMember[1]);if(!member)throw httpError(404,'Registro não encontrado.');if(member.status==='ACTIVE')throw httpError(409,'Um membro ativo não pode ser excluído permanentemente. Oculte ou encerre primeiro.');if(store.users.some(account=>account.memberId===member.id&&!account.disabled))throw httpError(409,'A conta vinculada ainda está ativa. Preserve o vínculo ou desative a conta antes de excluir o registro.');
        await mutate(()=>{audit(user,'Registro de membro excluído permanentemente',`${member.displayName} • histórico associado removido a pedido administrativo`);store.members=store.members.filter(item=>item.id!==member.id);store.snapshots=store.snapshots.filter(item=>item.memberId!==member.id);store.memberExitArchive=(store.memberExitArchive||[]).filter(item=>item.memberId!==member.id);});return sendJSON(res,200,{ok:true});
      }
      const deleteExit=url.pathname.match(/^\/api\/admin\/hidden\/exit\/([^/]+)$/);
      if(req.method==='DELETE'&&deleteExit){checkCsrf(req);requirePermission(user,'members.write');await mutate(()=>{const record=(store.memberExitArchive||[]).find(item=>item.id===deleteExit[1]);if(!record)throw httpError(404,'Registro de saída não encontrado.');store.memberExitArchive=store.memberExitArchive.filter(item=>item.id!==record.id);audit(user,'Registro de saída removido do arquivo',`${record.displayName||record.memberId} • trilha de auditoria preservada`);});return sendJSON(res,200,{ok:true});}
      const deleteArchivedApplication=url.pathname.match(/^\/api\/admin\/hidden\/applications\/([^/]+)$/);
      if(req.method==='DELETE'&&deleteArchivedApplication){checkCsrf(req);requirePermission(user,'applications.write');const item=store.applications.find(app=>app.id===deleteArchivedApplication[1]);if(!item||!item.archivedAt)throw httpError(404,'Candidatura arquivada não encontrada.');if(store.members.some(member=>member.applicationId===item.id&&member.status==='ACTIVE'))throw httpError(409,'Candidatura vinculada a membro ativo não pode ser apagada.');await mutate(()=>{audit(user,'Candidatura excluída permanentemente',`${item.displayName} • ${item.playerTag}`);store.applications=store.applications.filter(app=>app.id!==item.id);});return sendJSON(res,200,{ok:true});}
      if(req.method==='GET'&&url.pathname==='/api/admin/overview'){requirePermission(user,'applications.read');if(isRecruiterOnly(user))throw httpError(403,'Recrutador não acessa o Dashboard.');const genderComplete=await ensureGenderRegularizationComplete();const pending=store.applications.filter(a=>activeStatuses.has(a.status)).length;const members=store.members.filter(m=>m.status==='ACTIVE');return sendJSON(res,200,{genderRegularizationComplete:genderComplete,pendingApplications:pending,awaitingWhatsApp:store.applications.filter(a=>a.status==='AWAITING_WHATSAPP').length,activeMembers:members.length,reservedBrawlers:roster.filter(b=>brawlerState(b.key)==='RESERVED').length,baselinePending:members.filter(m=>m.baselineStatus==='PENDING_CAPTURE').length,apiFailures:members.filter(m=>!m.currentTrophiesCapturedAt||!['OK','PARTIAL'].includes(m.apiSyncStatus||'PENDING')).length,upcomingEvents:store.events.filter(e=>e.status==='PUBLISHED'&&e.date>=new Date().toISOString().slice(0,10)).length,recentAudit:store.audit.slice(0,8)});}
      if(req.method==='GET'&&url.pathname==='/api/admin/applications'){requirePermission(user,'applications.read');if(isRecruiterOnly(user)){const items=store.applications.filter(a=>!a.archivedAt&&activeStatuses.has(a.status)).map(a=>({...a,gender:a.gender||null}));return sendJSON(res,200,{items});}const canPrivate=hasPermission(user,'applications.phone');const items=store.applications.filter(a=>!a.archivedAt).map(a=>{if(!canPrivate){const copy=stripPrivateGender(a);delete copy.phone;return copy;}return {...a,gender:a.gender||null};});return sendJSON(res,200,{items});}
      if(req.method==='GET'&&url.pathname==='/api/admin/recruiter/gender-pending'){
        if(!isRecruiter(user)&&!hasPermission(user,'applications.phone'))throw httpError(403,'Sua conta não tem permissão para esta ação.');
        if(await ensureGenderRegularizationComplete())return sendJSON(res,200,{items:[],complete:true});
        const memberTags=new Set(store.members.map(m=>cleanTag(m.playerTag)));
        const items=[];
        for(const a of store.applications){if(a.gender||a.archivedAt||!activeStatuses.has(a.status))continue;if(a.memberId||memberTags.has(cleanTag(a.playerTag)))continue;items.push({kind:'application',id:a.id,name:a.displayName,detail:`Candidatura esperando · ${a.desiredBrawlerName||'Brawler não informado'}`});}
        for(const m of store.members){if(m.hiddenAt||m.gender)continue;const linked=store.applications.find(a=>a.id===m.applicationId);if(linked?.gender)continue;items.push({kind:'member',id:m.id,name:m.displayName,detail:`Membro da House · ${m.representedBrawlerName||'sem representante'}`});}
        return sendJSON(res,200,{items,complete:false});
      }
      const memberRosterExportData=()=>{
    const visibleMembers=store.members.filter(member=>!member.hiddenAt&&['ACTIVE','SUSPENDED','LEFT'].includes(member.status));
    const hiddenCount=store.members.filter(member=>member.hiddenAt&&['ACTIVE','SUSPENDED','LEFT'].includes(member.status)).length;
    const applicationsById=new Map(store.applications.map(application=>[application.id,application]));
    const normalizeTag=value=>String(value??'').replace(/^#/,'').replace(/\s+/g,'').toUpperCase();
    // 7.6.3: a mesma tag pode ter mais de uma candidatura (recusada antiga,
    // nova ativa...). Antes, com 2+ candidaturas o telefone simplesmente sumia
    // da relação; e tag vazia casava com candidatura de outra pessoa. Agora a
    // vinculada manda, e o telefone/nickname pode vir da melhor candidatura da
    // mesma tag (ativa primeiro, depois aprovada, aguardando WhatsApp...).
    const applicationRank=application=>({ACTIVE:0,APPROVED:1,AWAITING_WHATSAPP:2,PENDING:3,IN_REVIEW:4,NEEDS_INFORMATION:5,REJECTED:6,CANCELLED:7}[application?.status]??8);
    const applicationTime=application=>Date.parse(application?.submittedAt||application?.createdAt||'')||0;
    const items=visibleMembers.map(member=>{
      const linked=member.applicationId?applicationsById.get(member.applicationId)||null:null;
      const memberTag=normalizeTag(member.playerTag);
      const sameTag=memberTag?store.applications.filter(candidate=>!candidate.archivedAt&&normalizeTag(candidate.playerTag)===memberTag).sort((a,b)=>applicationRank(a)-applicationRank(b)||applicationTime(b)-applicationTime(a)):[];
      const candidates=[linked,...sameTag].filter((candidate,index,list)=>candidate&&list.indexOf(candidate)===index);
      const withPhone=candidates.find(candidate=>safeText(candidate.phone,32));
      const withNickname=candidates.find(candidate=>safeText(candidate.gameNickname,40));
      // 7.6.5: relação completa com tudo o que o sistema sabe do membro.
      const houseClubs=(store.clubs||[]).filter(club=>!club.archivedAt);
      const statsClubTag=normalizeTag(member.playerStats?.club?.tag);
      const houseClub=houseClubs.find(club=>(memberTag&&(Array.isArray(club.members)?club.members:[]).some(player=>normalizeTag(player?.tag)===memberTag))||(statsClubTag&&normalizeTag(club.tag)===statsClubTag))||null;
      const account=(store.users||[]).find(candidate=>candidate.memberId===member.id&&!candidate.disabled)||null;
      const roleLabel=!account?'Membro':account.primaryOwner?'Conta principal':accountRoles(account).includes('OWNER')?'Propriedade':accountRoles(account).includes('ADMIN')||accountRoles(account).includes('MODERATOR')?'Administração':'Membro';
      return {
        id:member.id,
        displayName:safeText(member.displayName,80)||'Nome não informado',
        status:member.status,
        brawlerName:safeText(member.representedBrawlerName,80)||'Não informado',
        gameNickname:safeText(member.gameNickname,40)||safeText(withNickname?.gameNickname,40)||null,
        phone:safeText(withPhone?.phone,32)||safeText(member.phone,32)||null,
        inClub:Boolean(houseClub),
        playerTag:memberTag||null,
        ageRange:safeText(candidates.find(candidate=>safeText(candidate.ageRange,8))?.ageRange,8)||null,
        gender:genderLabel(member.gender||candidates.find(candidate=>candidate.gender)?.gender||null),
        clubName:houseClub?safeText(houseClub.name,80):safeText(member.playerStats?.club?.name,80)||null,
        currentTrophies:validNumber(member.currentTrophies)?Number(member.currentTrophies):null,
        baselineTrophies:validNumber(member.baselineTrophies)?Number(member.baselineTrophies):null,
        joinedAt:member.joinedAt||member.createdAt||null,
        applicationLinked:Boolean(linked),
        username:account?.username||null,
        roleLabel
      };
    }).sort((a,b)=>a.displayName.localeCompare(b.displayName,'pt-BR')||a.status.localeCompare(b.status));
    return {generatedAt:nowISO(),items,hiddenCount,withoutPhone:items.filter(item=>!item.phone).length};
      };
      if(req.method==='GET'&&url.pathname==='/api/admin/member-roster-export'){
        requirePermission(user,'members.read');
        requirePermission(user,'applications.phone');
        return sendJSON(res,200,memberRosterExportData());
      }
      if(req.method==='GET'&&url.pathname==='/api/admin/member-roster.pdf'){
        requirePermission(user,'members.read');
        requirePermission(user,'applications.phone');
        const data=memberRosterExportData();
        const pdf=buildMemberRosterPdf(data);
        const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza'}).format(new Date(data.generatedAt));
        res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="star-park-relacao-membros-${day}.pdf"`,'Content-Length':pdf.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
        return res.end(req.method==='HEAD'?undefined:pdf);
      }
      if(req.method==='GET'&&url.pathname==='/api/admin/members'){requirePermission(user,'members.read');const canPrivate=hasPermission(user,'applications.phone');return sendJSON(res,200,{items:store.members.filter(member=>!member.hiddenAt).map(({battleHistory,trophyHistory,brawlers,tagHistory,recentBattles,playerStats,battleUsage,...member})=>{if(!canPrivate)return stripPrivateGender(member);const application=store.applications.find(item=>item.id===member.applicationId)||store.applications.find(item=>!item.archivedAt&&cleanTag(item.playerTag)===cleanTag(member.playerTag));return {...member,gender:member.gender||application?.gender||null};})});}
      if(req.method==='GET'&&url.pathname==='/api/admin/events'){requirePermission(user,'events.write');return sendJSON(res,200,{items:store.events});}
      if(req.method==='GET'&&url.pathname==='/api/admin/announcements'){requirePermission(user,'announcements.write');return sendJSON(res,200,{items:store.announcements});}
      if(req.method==='GET'&&url.pathname==='/api/admin/audit'){requirePermission(user,'audit.read');return sendJSON(res,200,{items:store.audit.slice(0,300)});}
      if(req.method==='GET'&&url.pathname==='/api/admin/users'){requirePermission(user,'users.read');await effectivateDueOwnerPromotions();return sendJSON(res,200,{items:store.users.map(publicUser)});}

// 7.7.9: administração concede/remove Recrutador (permissão extra na
// conta, sem trocar o cargo principal). Conta principal/Propriedade
// não recebe. Tudo auditado com o nome de quem concedeu/removeu.
const recruiterRoute=url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/recruiter$/);
if(req.method==='POST'&&recruiterRoute){
  checkCsrf(req);
  if(!accountRoles(user).some(r=>['OWNER','ADMIN'].includes(r)))throw httpError(403,'Só a administração concede ou remove o cargo de Recrutador.');
  const body=await bodyJSON(req,3000);
  const target=store.users.find(item=>item.id===decodeURIComponent(recruiterRoute[1]));
  if(!target)throw httpError(404,'Conta não encontrada.');
  if(isPrimaryOwner(target)||accountRoles(target).includes('OWNER'))throw httpError(403,'A conta principal e a Propriedade não recebem o cargo de Recrutador.');
  const enabled=body.enabled===true;
  if(enabled&&target.disabled)throw httpError(409,'Conta bloqueada não recebe o cargo de Recrutador. Reative antes.');
  await mutate(()=>{
    const current=store.users.find(item=>item.id===target.id);
    if(!current)throw httpError(404,'Conta não encontrada.');
    const had=accountRoles(current).includes('RECRUITER');
    const roleSet=new Set(accountRoles(current));
    if(enabled)roleSet.add('RECRUITER');else roleSet.delete('RECRUITER');
    if(current.role!=='MEMBER')roleSet.delete('MEMBER');
    current.roles=[...roleSet];
    if(!enabled&&current.role==='RECRUITER')current.role='MEMBER';
    const perms=new Set(Array.isArray(current.permissions)?current.permissions:defaultPermissions(current.role));
    for(const perm of rolePermissions.RECRUITER){if(enabled)perms.add(perm);else if(!accountRoles(current).some(r=>['OWNER','ADMIN','MODERATOR'].includes(r)))perms.delete(perm);}
    current.permissions=[...perms];
    current.recruiterGrantedBy=enabled?(user.name||user.username):null;
    current.recruiterGrantedAt=enabled?nowISO():null;
    if(had!==enabled)audit(user,enabled?'Cargo de Recrutador concedido':'Cargo de Recrutador removido',`@${current.username||current.id}${safeText(body.reason,200)?` • ${safeText(body.reason,200)}`:''}`);
  });
  const updated=store.users.find(item=>item.id===target.id);
  return sendJSON(res,200,{ok:true,user:publicUser(updated),recruiter:enabled});
}
// 7.6.2: só a conta dona (OWNER) gera senha temporária para membros e
// administradores. A temporária aparece uma única vez na resposta; no banco
// fica só salt+hash, com troca obrigatória no próximo login.
const temporaryPasswordRoute=url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/temporary-password$/);
if(req.method==='POST'&&temporaryPasswordRoute){
  checkCsrf(req);
  if(user?.role!=='OWNER')throw httpError(403,'Somente uma conta de Propriedade pode gerar senha temporária.');
  const targetId=decodeURIComponent(temporaryPasswordRoute[1]);
  const target=store.users.find(item=>item.id===targetId);
  if(!target)throw httpError(404,'Conta não encontrada.');
  if(target.id===user.id)throw httpError(409,'Por segurança, você não pode gerar senha temporária para a sua própria conta por aqui.');
  if(isPrimaryOwner(target)){try{await mutate(()=>masterAlert('tentativa-na-principal',`${user?.name||user?.username||'Alguém'} tentou gerar senha para a conta principal.`),{essential:false});}catch{}throw httpError(403,'A conta principal é protegida e não pode ter a senha trocada por aqui.');}
  if((target.role==='OWNER'||accountRoles(target).includes('OWNER'))&&!isPrimaryOwner(user))throw httpError(403,'Somente a conta principal pode gerar senha temporária para outra conta de Propriedade.');
  if(target.disabled)throw httpError(409,'Esta conta está bloqueada. Reative a conta antes de gerar uma senha temporária.');
  const temporaryPassword=generateTemporaryPassword();
  const {salt,passwordHash}=await hashPassword(temporaryPassword);
  await mutate(()=>{
    const current=store.users.find(item=>item.id===targetId);
    if(!current)throw httpError(404,'Conta não encontrada.');
    if(isPrimaryOwner(current))throw httpError(403,'A conta principal é protegida.');
    if((current.role==='OWNER'||accountRoles(current).includes('OWNER'))&&!isPrimaryOwner(user))throw httpError(403,'Somente a conta principal pode gerar senha temporária para outra conta de Propriedade.');
    if(current.disabled)throw httpError(409,'Esta conta está bloqueada. Reative a conta antes de gerar uma senha temporária.');
    current.salt=salt;current.passwordHash=passwordHash;
    current.mustChangePassword=true;
    current.passwordResetAt=nowISO();current.passwordResetBy=user.id;
    audit(user,'Senha temporária gerada',`${current.name||current.username||current.id} • @${current.username||'sem-usuario'} • ${current.role||'MEMBER'}`);if(current.role==='OWNER')masterAlert('senha-propriedade',`Senha temporária gerada para a Propriedade ${current.name||current.username}.`);
  });
  const revokedSessions=revokeUserSessions(targetId);
  persistVaultSoon();
  const updated=store.users.find(item=>item.id===targetId);
  return sendJSON(res,200,{ok:true,temporaryPassword,user:publicUser(updated),revokedSessions});
}


// 7.6.7: promoção de administrador a owner, só pela conta principal, com
// espera de 3 dias (cronômetro na tela), pulo de espera só da principal e
// proteção total da conta principal contra owners promovidos.
const ownerPromotionRoute=url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/(promote-owner|promote-owner\/cancel|promote-owner\/skip-wait|promote-owner\/effectivate|demote-owner)$/);
if(req.method==='POST'&&ownerPromotionRoute){
  checkCsrf(req);
  const targetId=decodeURIComponent(ownerPromotionRoute[1]);
  const action=ownerPromotionRoute[2];
  const body=await bodyJSON(req,3000);
  const target=store.users.find(item=>item.id===targetId);
  if(!target)throw httpError(404,'Conta não encontrada.');
  const requirePrimary=()=>{if(!isPrimaryOwner(user))throw httpError(403,'Somente a conta principal pode fazer isso.');};
  const requireStrongConfirmation=async(phrase)=>{
    if(safeText(body.confirmation,60)!==phrase)throw httpError(400,`Digite exatamente "${phrase}" para confirmar.`);
    if(!(await passwordMatches(String(body.password||''),user)))throw httpError(403,'Senha da conta principal incorreta.');
  };
  if(action==='promote-owner'){
    if(user?.role!=='OWNER')throw httpError(403,'Somente uma conta de Propriedade pode iniciar a promoção de alguém da administração.');
    if(target.id===user.id)throw httpError(409,'Você já é Propriedade.');
    if(target.role==='OWNER'||accountRoles(target).includes('OWNER'))throw httpError(409,'Esta conta já é Propriedade.');
    const eligibility=ownerPromotionEligibility(target);
    if(!eligibility)throw httpError(409,'Somente contas da administração podem ser promovidas a Propriedade.');
    if(!eligibility.eligible)throw httpError(409,`Ainda não dá para promover: ${eligibility.missing.join('; ')}.`);
    await requireStrongConfirmation(OWNER_PROMOTION_PHRASE);
    const requestedAt=nowISO();
    const effectiveAt=new Date(nowMs()+OWNER_PROMOTION_WAIT_MS).toISOString();
    await mutate(()=>{
      const current=store.users.find(item=>item.id===targetId);
      const nowEligibility=ownerPromotionEligibility(current);
      if(!nowEligibility?.eligible)throw httpError(409,`Ainda não dá para promover: ${(nowEligibility?.missing||['conta mudou']).join('; ')}.`);
      current.ownerPromotionPending={requestedAt,effectiveAt,requestedById:user.id,requestedByName:user.name||user.username||'Conta principal'};
      audit(user,'Promoção a Propriedade iniciada',`${current.name||current.username||current.id} • @${current.username||'sem-usuario'} • espera de 3 dias até ${effectiveAt}`);masterAlert('promocao',`Promoção a Propriedade iniciada para ${current.name||current.username}.`);
    });
    const updated=store.users.find(item=>item.id===targetId);
    return sendJSON(res,200,{ok:true,user:publicUser(updated),effectiveAt});
  }
  if(action==='promote-owner/cancel'){
    if(!target.ownerPromotionPending)throw httpError(409,'Não há promoção em espera para esta conta.');
    if(!isPrimaryOwner(user)&&target.ownerPromotionPending.requestedById!==user.id)throw httpError(403,'Somente a conta principal ou quem iniciou a promoção pode cancelar.');
    await mutate(()=>{
      const current=store.users.find(item=>item.id===targetId);
      if(!current?.ownerPromotionPending)throw httpError(409,'Não há promoção em espera para esta conta.');
      delete current.ownerPromotionPending;
      audit(user,'Promoção a Propriedade cancelada',`${current.name||current.username||current.id} • @${current.username||'sem-usuario'}`);
    });
    return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(item=>item.id===targetId))});
  }
  if(action==='promote-owner/skip-wait'){
    requirePrimary();
    if(!target.ownerPromotionPending)throw httpError(409,'Não há promoção em espera para esta conta.');
    await requireStrongConfirmation(OWNER_PROMOTION_PHRASE);
    await mutate(()=>{
      const current=store.users.find(item=>item.id===targetId);
      if(!current?.ownerPromotionPending)throw httpError(409,'Não há promoção em espera para esta conta.');
      audit(user,'Espera de promoção a Propriedade pulada',`${current.name||current.username||current.id} • @${current.username||'sem-usuario'} • somente a conta principal pode pular`);
      applyOwnerPromotion(current,user,'espera pulada pela conta principal');
    });
    return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(item=>item.id===targetId))});
  }
  if(action==='promote-owner/effectivate'){
    if(user?.role!=='OWNER'&&target.id!==user?.id)throw httpError(403,'Sem permissão para efetivar esta promoção.');
    if(!target.ownerPromotionPending)throw httpError(409,'Não há promoção em espera para esta conta.');
    if(Date.parse(target.ownerPromotionPending.effectiveAt)>nowMs())throw httpError(409,'A espera de 3 dias ainda não acabou.');
    await effectivateDueOwnerPromotions();
    return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(item=>item.id===targetId))});
  }
  if(action==='demote-owner'){
    requirePrimary();
    if(isPrimaryOwner(target))throw httpError(403,'A conta principal não pode ser rebaixada.');
    if(!(target.role==='OWNER'||accountRoles(target).includes('OWNER')))throw httpError(409,'Esta conta não é Propriedade.');
    await requireStrongConfirmation(OWNER_DEMOTION_PHRASE);
    await mutate(()=>{
      const current=store.users.find(item=>item.id===targetId);
      if(isPrimaryOwner(current))throw httpError(403,'A conta principal não pode ser rebaixada.');
      const member=current.memberId?store.members.find(item=>item.id===current.memberId&&item.status==='ACTIVE'&&!item.hiddenAt):null;
      current.role='ADMIN';
      current.roles=member?['ADMIN','MEMBER']:['ADMIN'];
      current.permissions=defaultPermissions('ADMIN');
      current.adminSince=nowISO();
      delete current.ownerSince;delete current.ownerPromotedBy;delete current.ownerPromotionPending;
      audit(user,'Propriedade rebaixada à administração',`${current.name||current.username||current.id} • @${current.username||'sem-usuario'}`,{type:'user-role',userId:current.id,before:{role:'OWNER',roles:current.memberId?['OWNER','ADMIN','MEMBER']:['OWNER','ADMIN'],permissions:['*']}});
    });
    revokeUserSessions(targetId);
    return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(item=>item.id===targetId))});
  }
}

// STAR_PARK_OWNER_ACCOUNT_SECURITY_V1
const manageUser=url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/(suspend|reactivate|role)$/);
if(req.method==='POST'&&manageUser){
  checkCsrf(req);
  if(user?.role!=='OWNER')throw httpError(403,'Somente uma conta de Propriedade pode alterar cargos ou bloquear contas.');
  const targetId=manageUser[1];
  const action=manageUser[2];
  const body=await bodyJSON(req,3000);
  const reason=safeText(body.reason,250);
  if(reason.length<5)throw httpError(400,'Informe uma justificativa com pelo menos 5 caracteres.');
  const target=store.users.find(item=>item.id===targetId);
  if(!target)throw httpError(404,'Conta não encontrada.');
  if(target.id===user.id)throw httpError(409,'Por segurança, uma conta de Propriedade não pode alterar o próprio acesso por esta tela.');
  if(isPrimaryOwner(target)){try{await mutate(()=>masterAlert('tentativa-na-principal',`${user?.name||user?.username||'Alguém'} tentou alterar a conta principal.`),{essential:false});}catch{}throw httpError(403,'A conta principal é protegida e não pode ser alterada por este recurso.');}
  if((target.role==='OWNER'||accountRoles(target).includes('OWNER'))&&!isPrimaryOwner(user))throw httpError(403,'Somente a conta principal pode alterar outra conta de Propriedade.');
  if(action==='role'&&!['ADMIN','REMOVE_ADMIN'].includes(body.role))throw httpError(400,'Ação de cargo inválida.');

  await mutate(()=>{
    const current=store.users.find(item=>item.id===targetId);
    if(!current)throw httpError(404,'Conta não encontrada.');
    if(isPrimaryOwner(current))throw httpError(403,'A conta principal é protegida.');
    if((current.role==='OWNER'||accountRoles(current).includes('OWNER'))&&!isPrimaryOwner(user))throw httpError(403,'Somente a conta principal pode alterar outra conta de Propriedade.');
    const changedAt=nowISO();

    if(action==='suspend'){
      if(current.disabled)throw httpError(409,'Esta conta já está bloqueada.');
      current.disabled=true;
      current.disabledAt=changedAt;
      current.disabledBy=user.id;
      current.disabledReason=reason;
      audit(user,'Conta bloqueada pela Propriedade',`${current.name||current.username||current.email} • ${reason}`,{type:'user-disabled',userId:current.id,before:false});
    }else if(action==='reactivate'){
      if(!current.disabled)throw httpError(409,'Esta conta já está ativa.');
      current.disabled=false;
      current.reactivatedAt=changedAt;
      current.reactivatedBy=user.id;
      current.reactivationReason=reason;
      delete current.disabledAt;
      delete current.disabledBy;
      delete current.disabledReason;
      audit(user,'Conta reativada pela Propriedade',`${current.name||current.username||current.email} • ${reason}`,{type:'user-disabled',userId:current.id,before:true});
    }else{
      if(current.disabled)throw httpError(409,'Reative a conta antes de alterar seu cargo.');
      if(body.role==='ADMIN'){
        const linkedMember=current.memberId?store.members.find(member=>member.id===current.memberId&&member.status==='ACTIVE'):null;
        const keepMember=Boolean(linkedMember&&memberAccountEligible(linkedMember,store.applications));
        if(current.memberId&&!keepMember)throw httpError(409,'O vínculo de membro desta conta não está válido. Corrija o vínculo antes de promover.');
        current.role='ADMIN';
        current.roles=[...(keepMember?['ADMIN','MEMBER']:['ADMIN']),...(accountRoles(current).includes('RECRUITER')?['RECRUITER']:[])];
        current.permissions=[...new Set([...defaultPermissions('ADMIN'),...(accountRoles(current).includes('RECRUITER')?rolePermissions.RECRUITER:[])])];
        current.adminSince=changedAt;
        current.roleUpdatedAt=changedAt;
        current.roleUpdatedBy=user.id;
        current.roleChangeReason=reason;
        audit(user,'Conta promovida à administração',`${current.name||current.username||current.email} • ${reason}`);
      }else{
        if(current.role!=='ADMIN'&&!accountRoles(current).includes('ADMIN'))throw httpError(409,'Esta conta não está na administração.');
        const linkedMember=current.memberId?store.members.find(member=>member.id===current.memberId&&member.status==='ACTIVE'):null;
        const keepMember=Boolean(linkedMember&&memberAccountEligible(linkedMember,store.applications));
        current.role=keepMember?'MEMBER':null;
        current.roles=[...(keepMember?['MEMBER']:[]),...(accountRoles(current).includes('RECRUITER')?['RECRUITER']:[])];
        current.permissions=[...new Set([...(keepMember?defaultPermissions('MEMBER'):[]),...(accountRoles(current).includes('RECRUITER')?rolePermissions.RECRUITER:[])])];
        delete current.adminSince;delete current.ownerPromotionPending;
        if(!keepMember)current.memberId=null;
        current.roleUpdatedAt=changedAt;
        current.roleUpdatedBy=user.id;
        current.roleChangeReason=reason;
        audit(user,'Conta removida da administração',`${current.name||current.username||current.email} • ${keepMember?'acesso de membro preservado':'conta convertida em acesso público'} • ${reason}`);
      }
    }
  });

  // O estado disabled é persistido e verificado em cada requisição.
  // A remoção local das sessões também força um novo login neste processo.
  const revokedSessions=revokeUserSessions(targetId);
  const updated=store.users.find(item=>item.id===targetId);
  return sendJSON(res,200,{ok:true,user:publicUser(updated),revokedSessions});
}
      if(req.method==='GET'&&url.pathname==='/api/admin/account-requests'){
        requirePermission(user,'users.read');
        const items=store.accountRequests.slice().sort((a,b)=>(a.status==='PENDING'?-1:1)-(b.status==='PENDING'?-1:1)||String(b.createdAt).localeCompare(String(a.createdAt))).map(({salt,passwordHash,...r})=>r);
        return sendJSON(res,200,{items});
      }
      const approveAccount=url.pathname.match(/^\/api\/admin\/account-requests\/([^/]+)\/approve$/);
      if(req.method==='POST'&&approveAccount){
        checkCsrf(req);requirePermission(user,'users.write');
        let created=null;
        await mutate(()=>{
          const current=store.accountRequests.find(r=>r.id===approveAccount[1]);
          if(!current||current.status!=='PENDING'||!current.passwordHash||!current.salt)throw httpError(409,'A solicitação não está mais pendente ou expirou.');
          const member=store.members.find(m=>m.id===current.memberId&&m.status==='ACTIVE'&&cleanTag(m.playerTag)===cleanTag(current.playerTag));
          if(!member||!memberAccountEligible(member,store.applications))throw httpError(409,'O vínculo ativo ou a aprovação da candidatura não está mais válido.');
          if(current.username&&store.users.some(u=>u.username===current.username))throw httpError(409,'Este nome de usuário já foi utilizado por outra conta.');
          if(store.users.some(u=>u.memberId===member.id&&accountRoles(u).includes('MEMBER')))throw httpError(409,'Este membro já possui uma conta vinculada.');
          created={id:id(),name:member.displayName,username:current.username,role:'MEMBER',roles:['MEMBER'],memberId:member.id,permissions:defaultPermissions('MEMBER'),salt:current.salt,passwordHash:current.passwordHash,createdAt:nowISO(),disabled:false};
          store.users.push(created);current.status='APPROVED';current.reviewedAt=nowISO();current.reviewedBy=user.id;current.salt=null;current.passwordHash=null;
          audit(user,'Conta de membro aprovada',`${member.displayName} • @${current.username}`);
        });
        return sendJSON(res,200,{ok:true,user:publicUser(created)});
      }
      const rejectAccount=url.pathname.match(/^\/api\/admin\/account-requests\/([^/]+)\/reject$/);
      if(req.method==='POST'&&rejectAccount){
        checkCsrf(req);requirePermission(user,'users.write');
        const body=await bodyJSON(req,2000);const reason=safeText(body.reason,250);
        const requestRecord=store.accountRequests.find(r=>r.id===rejectAccount[1]);
        if(!requestRecord||requestRecord.status!=='PENDING')throw httpError(404,'Solicitação pendente não encontrada.');
        await mutate(()=>{const current=store.accountRequests.find(r=>r.id===rejectAccount[1]);if(!current||current.status!=='PENDING')throw httpError(409,'A solicitação já foi analisada.');current.status='REJECTED';current.reviewedAt=nowISO();current.reviewedBy=user.id;current.reviewReason=reason;current.salt=null;current.passwordHash=null;audit(user,'Solicitação de conta rejeitada',`${current.displayName} • ${current.email} • ${reason}`);});
        return sendJSON(res,200,{ok:true});
      }

      if(req.method==='GET'&&url.pathname==='/api/admin/privacy'){requirePermission(user,'privacy.read');return sendJSON(res,200,{items:store.privacyRequests});}
      if(req.method==='GET'&&url.pathname==='/api/admin/settings'){requirePermission(user,'settings.write');const {journalIssues,...visibleSettings}=store.settings||{};return sendJSON(res,200,{settings:visibleSettings});}
      const correctMember=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/correct$/);
      if(req.method==='POST'&&correctMember){
        // 7.6.9: página CORRIGIR do membro. Nome/nickname/representante vivem
        // no membro; telefone/faixa etária/observação vivem na candidatura
        // vinculada e só são editados nela. A tag continua no fluxo próprio
        // (/player-tag), com confirmação pela API e sincronização (7.6.8).
        checkCsrf(req);requirePermission(user,'members.write');
        const body=await bodyJSON(req,6000);
        const member=store.members.find(item=>item.id===correctMember[1]&&!item.hiddenAt&&item.status!=='LEFT');
        if(!member)throw httpError(404,'Membro não encontrado.');
        const has=key=>Object.prototype.hasOwnProperty.call(body,key)&&body[key]!==undefined&&body[key]!==null;
        const linkedApplication=memberApplicationLinked(member,store.applications)
          ? (store.applications.find(item=>item.id===member.applicationId)||store.applications.find(item=>!item.archivedAt&&item.status==='ACTIVE'&&cleanTag(item.playerTag)===cleanTag(member.playerTag)))
          : null;
        const wantsApplicationData=has('phone')||has('ageRange')||has('motivation')||has('gender');
        if(wantsApplicationData){
          requirePermission(user,'applications.write');requirePermission(user,'applications.phone');
          if(!linkedApplication){
            const error=httpError(409,'Este membro ainda não tem candidatura vinculada. Regularize a candidatura primeiro para corrigir telefone, faixa etária e observação.');
            error.code='CORRECTION_REQUIRES_LINKED_APPLICATION';throw error;
          }
        }
        const displayName=has('displayName')?safeText(body.displayName,40):member.displayName;
        if(!displayName)throw httpError(400,'Informe o nome de exibição.');
        const gameNickname=has('gameNickname')?safeText(body.gameNickname,40):member.gameNickname;
        if(has('gameNickname')&&!gameNickname)throw httpError(400,'Informe o nickname do jogo.');
        let phone=linkedApplication?.phone||null;
        if(has('phone')){
          phone=normalizePhone(body.phone);
          const digits=String(phone||'').replace(/\D/g,'');
          const national=digits.startsWith('55')?digits.slice(2):'';
          const ddd=Number(national.slice(0,2)),subscriber=national.slice(2);
          if(!phone||national.length<10||national.length>11||ddd<11||ddd>99||(subscriber.length===9&&!subscriber.startsWith('9'))||(subscriber.length===8&&!/^[2-9]/.test(subscriber))){
            throw httpError(400,'Telefone inválido. Informe DDD + número (com ou sem o 9 do celular).');
          }
        }
        const ageRange=has('ageRange')?safeText(body.ageRange,8):linkedApplication?.ageRange;
        if(has('ageRange')&&!allowedAgeRanges.has(ageRange))throw httpError(400,'Faixa etária inválida. Escolha uma das opções da lista.');
        const motivation=has('motivation')?safeText(body.motivation,500):linkedApplication?.motivation;
        const gender=has('gender')?normalizeGender(body.gender):null;
        if(has('gender')&&!gender)throw httpError(400,'Gênero inválido. Escolha uma das opções da lista.');
        const brawler=has('brawlerId')&&String(body.brawlerId).trim()!==''?rosterEntry(body.brawlerId):rosterEntry(member.representedBrawlerId??member.representedBrawlerKey);
        if(has('brawlerId')&&String(body.brawlerId).trim()!==''&&!brawler)throw httpError(400,'Brawler não encontrado no catálogo atual. Escolha um da lista.');
        const changingBrawler=Boolean(brawler&&brawler.key!==member.representedBrawlerKey);
        if(changingBrawler){
          if(store.members.some(item=>item.id!==member.id&&item.status==='ACTIVE'&&!item.hiddenAt&&item.representedBrawlerKey===brawler.key))throw httpError(409,'Este Brawler já representa outro membro ativo. Escolha um Brawler livre.');
          if(store.applications.some(item=>item.id!==linkedApplication?.id&&activeStatuses.has(item.status)&&!item.archivedAt&&item.desiredBrawlerKey===brawler.key))throw httpError(409,'Este Brawler está reservado por uma candidatura. Escolha um Brawler livre.');
        }
        const maskPhone=value=>{const d=String(value||'').replace(/\D/g,'');return d?`••••${d.slice(-4)}`:'não informado';};
        const changed=[];
        await mutate(()=>{
          const current=store.members.find(item=>item.id===member.id&&!item.hiddenAt&&item.status!=='LEFT');
          if(!current)throw httpError(409,'O membro mudou durante a correção. Atualize a tela.');
          const application=linkedApplication?store.applications.find(item=>item.id===linkedApplication.id):null;
          if(wantsApplicationData&&!application)throw httpError(409,'A candidatura vinculada mudou durante a correção. Atualize a tela.');
          if(changingBrawler){
            if(store.members.some(item=>item.id!==current.id&&item.status==='ACTIVE'&&!item.hiddenAt&&item.representedBrawlerKey===brawler.key))throw httpError(409,'O Brawler foi atribuído a outra pessoa durante a correção. Escolha outro.');
            if(store.applications.some(item=>item.id!==application?.id&&activeStatuses.has(item.status)&&!item.archivedAt&&item.desiredBrawlerKey===brawler.key))throw httpError(409,'O Brawler foi reservado durante a correção. Escolha outro.');
          }
          const undoBeforeMember={displayName:current.displayName,gameNickname:current.gameNickname,gender:current.gender||null,representedBrawlerId:current.representedBrawlerId,representedBrawlerKey:current.representedBrawlerKey,representedBrawlerName:current.representedBrawlerName};
          const undoBeforeApplication=application?{displayName:application.displayName,gameNickname:application.gameNickname,phone:application.phone,ageRange:application.ageRange,gender:application.gender||null,motivation:application.motivation,desiredBrawlerId:application.desiredBrawlerId,desiredBrawlerKey:application.desiredBrawlerKey,desiredBrawlerName:application.desiredBrawlerName}:null;
          const record=(field,label,before,after,format=value=>value||'não informado')=>{
            if(String(before??'')===String(after??''))return;
            changed.push(field);
            audit(user,`Correção de membro: ${label}`,`${current.displayName}: ${format(before)} → ${format(after)}`,{type:'member-correct',memberId:current.id,applicationId:application?.id||null,beforeMember:undoBeforeMember,beforeApplication:undoBeforeApplication});
          };
          record('displayName','nome',current.displayName,displayName);
          current.displayName=displayName;
          record('gameNickname','nickname',current.gameNickname,gameNickname);
          current.gameNickname=gameNickname;
          if(changingBrawler){
            record('representedBrawler','Brawler representante',current.representedBrawlerName,brawler.name);
            current.representedBrawlerId=brawler.id;current.representedBrawlerKey=brawler.key;current.representedBrawlerName=brawler.name;
            current.representativeUpdatedAt=nowISO();current.representativeUpdatedBy=user.id;
          }
          if(application){
            if(!current.applicationId)current.applicationId=application.id;
            application.displayName=displayName;
            application.gameNickname=gameNickname;
            if(changingBrawler){application.desiredBrawlerId=brawler.id;application.desiredBrawlerKey=brawler.key;application.desiredBrawlerName=brawler.name;}
            if(has('phone')){record('phone','telefone',application.phone,phone,maskPhone);application.phone=phone;}
            if(has('ageRange')){record('ageRange','faixa etária',application.ageRange,ageRange);application.ageRange=ageRange;}
            if(has('motivation')){record('motivation','observação',application.motivation||'',motivation||'',value=>value?'preenchida':'vazia');application.motivation=motivation;}
            if(has('gender')){record('gender','gênero',genderLabel(application.gender||current.gender),genderLabel(gender),value=>value?'registrado':'não informado');application.gender=gender;current.gender=gender;}
            application.updatedAt=nowISO();
          }
          current.updatedAt=nowISO();
        });
        return sendJSON(res,200,{ok:true,changed,message:changed.length?'Correções salvas.':'Nada mudou: os dados já estavam assim.'});
      }
      const regularizeMember=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/register-application$/);
      if(req.method==='POST'&&regularizeMember){
        // 7.6.8: regularização inteligente. Se já existe candidatura da pessoa
        // (applicationId, mesma tag, ou tag antiga do histórico de correções),
        // vincula ESSA candidatura: sincroniza a tag dela para a atual do
        // membro, preserva idade/telefone/nickname dela e registra
        // aprovação/vínculo. Só cria candidatura nova quando não existe
        // nenhuma — e aí exige idade/telefone/privacidade, sem inventar dado.
        checkCsrf(req);requirePermission(user,'members.write');requirePermission(user,'applications.write');
        const body=await bodyJSON(req,4000);
        const member=store.members.find(item=>item.id===regularizeMember[1]&&item.status==='ACTIVE'&&!item.hiddenAt);
        if(!member)throw httpError(404,'Membro ativo não encontrado.');
        const tag=cleanTag(member.playerTag),brawler=rosterEntry(member.representedBrawlerId??member.representedBrawlerKey);
        if(!tagIsValid(tag))throw httpError(400,'A tag atual do membro é inválida. Corrija a tag antes de regularizar a candidatura.');
        const found=findLinkableApplication(member,store.applications,store.members);
        if(found?.ambiguous)throw httpError(409,'Existe mais de uma candidatura possível para este membro. Confira a fila de candidaturas e vincule manualmente a correta.');
        if(found?.application){
          const existing=found.application;
          const alreadyLinked=memberApplicationLinked(member,store.applications)&&cleanTag(existing.playerTag)===tag&&member.applicationId===existing.id;
          if(alreadyLinked)throw httpError(409,'Este membro já possui uma candidatura aprovada e vinculada.');
          const actor=safeText(user?.name,80)||'Administração STAR PARK';
          await mutate(()=>{
            const current=store.members.find(item=>item.id===member.id&&item.status==='ACTIVE'&&!item.hiddenAt);
            if(!current)throw httpError(409,'O membro mudou de status durante a operação. Atualize a tela.');
            if(cleanTag(current.playerTag)!==tag)throw httpError(409,'A tag do membro mudou durante a regularização. Atualize a tela.');
            const again=findLinkableApplication(current,store.applications,store.members);
            if(!again?.application||again.application.id!==existing.id)throw httpError(409,'A candidatura encontrada mudou durante a regularização. Atualize a tela.');
            const application=again.application;
            const oldApplicationTag=cleanTag(application.playerTag);
            application.playerTag=tag;
            application.status='ACTIVE';
            application.updatedAt=nowISO();
            application.reservationExpiresAt=null;
            application.history=Array.isArray(application.history)?application.history:[];
            if(!applicationWasApproved(application))application.history.push({status:'APPROVED',at:nowISO(),by:actor,reason:'Aprovação registrada na regularização do vínculo membro-candidatura (7.6.8).'});
            application.history.push({status:'ACTIVE',at:nowISO(),by:actor,reason:`Candidatura vinculada ao membro existente na regularização (7.6.8)${oldApplicationTag!==tag?`; tag sincronizada de #${oldApplicationTag} para #${tag}`:''}.`});
            if(!current.gender&&application.gender)current.gender=application.gender;
            current.applicationId=application.id;
            current.applicationLinkedAt=nowISO();
            current.applicationLinkedBy=user.id;
            audit(user,'Candidatura existente vinculada a membro',`${current.displayName} • #${tag}${oldApplicationTag!==tag?` • tag da candidatura sincronizada de #${oldApplicationTag}`:''} • via ${again.via}`);
          });
          return sendJSON(res,200,{ok:true,applicationId:existing.id,status:'ACTIVE',linkedExisting:true,message:'Candidatura que já existia foi vinculada ao membro, com a tag sincronizada. Nenhuma duplicada foi criada.'});
        }
        // Sem candidatura da pessoa: regularização cria uma nova e precisa dos
        // dados reais. A tela chama primeiro sem dados; este código avisa o
        // que falta para ela pedir idade/telefone à administração.
        const ageRange=safeText(body.ageRange,8),gender=normalizeGender(body.gender),phone=normalizePhone(body.phone);
        if(body.privacyAcknowledged!==true||!allowedAgeRanges.has(ageRange)||!gender||!phone){
          const error=httpError(400,'Este membro ainda não tem candidatura. Para regularizar, informe a faixa etária, o gênero e o telefone reais da pessoa e confirme que ela forneceu os dados.');
          error.code='REGULARIZATION_DATA_REQUIRED';
          throw error;
        }
        if(!brawler)throw httpError(409,'O Brawler representante não está disponível no catálogo. Corrija a representação antes de continuar.');
        const application=makeAdminApprovedApplication({displayName:member.displayName,gameNickname:member.gameNickname,playerTag:tag,ageRange,gender,phone,brawler},user);
        await mutate(()=>{
          const current=store.members.find(item=>item.id===member.id&&item.status==='ACTIVE'&&!item.hiddenAt);
          if(!current)throw httpError(409,'O membro mudou de status durante a operação. Atualize a tela.');
          if(cleanTag(current.playerTag)!==tag||String(current.representedBrawlerKey||current.representedBrawlerId)!==String(member.representedBrawlerKey||member.representedBrawlerId))throw httpError(409,'A tag ou o Brawler representante mudou durante a regularização. Atualize a tela.');
          if(findLinkableApplication(current,store.applications,store.members)?.application)throw httpError(409,'Uma candidatura deste membro apareceu durante a regularização. Atualize a tela para vincular a existente.');
          store.applications.unshift(application);
          current.gender=gender;
          current.applicationId=application.id;
          current.applicationLinkedAt=nowISO();
          current.applicationLinkedBy=user.id;
          audit(user,'Candidatura administrativa vinculada a membro existente',`${current.displayName} • ${tag} • ${ageRange}`);
        });
        setImmediate(()=>enrichApplicationApiData(application.id,tag).catch(error=>console.error('[STAR PARK] Falha ao enriquecer candidatura regularizada:',fmtError(error))));
        return sendJSON(res,201,{ok:true,applicationId:application.id,status:application.status,linkedExisting:false,message:'Candidatura regularizada e vinculada. A solicitação de conta de membro já poderá reconhecer a tag aprovada.'});
      }

      if(req.method==='POST'&&url.pathname==='/api/admin/members'){
        checkCsrf(req);requirePermission(user,'members.write');requirePermission(user,'applications.write');
        const body=await bodyJSON(req,10000);
        const displayName=safeText(body.displayName,40),tag=cleanTag(body.playerTag),ageRange=safeText(body.ageRange,8),gender=normalizeGender(body.gender),phone=normalizePhone(body.phone),brawler=rosterEntry(body.brawlerId),motivation=safeText(body.motivation,500);
        if(!gender)throw httpError(400,'Informe o gênero do jogador para registrar a candidatura.');
        if(!displayName||!tag||!ageRange||!phone||!brawler)throw httpError(400,'Preencha nome, tag, faixa etária, telefone e Brawler representante.');
        if(!tagIsValid(tag))throw httpError(400,'Tag inválida. Confira os caracteres permitidos.');
        if(!allowedAgeRanges.has(ageRange))throw httpError(400,'Faixa etária inválida.');
        if(body.privacyAcknowledged!==true)throw httpError(400,'Confirme que o jogador forneceu os dados e foi informado sobre o uso dessas informações.');
        if(body.whatsappConfirmed!==true)throw httpError(400,'Confirme a entrada manual no WhatsApp antes de ativar.');
        const duplicateApplication=()=>store.applications.some(item=>!item.archivedAt&&cleanTag(item.playerTag)===tag&&(activeStatuses.has(item.status)||item.status==='ACTIVE'));
        if(duplicateApplication()||store.members.some(item=>cleanTag(item.playerTag)===tag&&item.status==='ACTIVE'))throw httpError(409,'Já existe uma candidatura ativa ou um membro cadastrado para esta tag. Confira os registros antes de continuar.');
        if(brawlerState(brawler.key)!=='AVAILABLE')throw httpError(409,'Este Brawler já está reservado ou representado. Escolha outro.');

        // O cadastro administrativo gera uma candidatura aprovada e ativa, com trilha completa.
        // A consulta externa da API fica fora do envio; o baseline será capturado pela sincronização normal.
        const application=makeAdminApprovedApplication({displayName,playerTag:tag,ageRange,gender,phone,brawler,motivation},user);
        const memberId=id();
        const member={
          id:memberId,applicationId:application.id,displayName,gameNickname:null,playerTag:tag,gender,
          representedBrawlerId:brawler.id,representedBrawlerKey:brawler.key,representedBrawlerName:brawler.name,
          status:'ACTIVE',joinedAt:nowISO(),createdAt:nowISO(),
          publicProfileSettings:{public:true,showNickname:true,showTag:false,showEvolution:true},
          currentTrophies:null,currentTrophiesCapturedAt:null,baselineTrophies:null,baselineCapturedAt:null,
          baselineStatus:'PENDING_CAPTURE',apiSyncStatus:'PENDING',apiSyncError:null,playerStats:null,brawlers:[],recentBattles:[],
          trophyHistory:[],battleHistory:[],battleUsage:{totalObserved:0,wins:0,losses:0,draws:0,brawlers:{},modes:{}}
        };
        await mutate(()=>{
          if(brawlerState(brawler.key)!=='AVAILABLE')throw httpError(409,'O Brawler foi reservado ou representado durante o cadastro. Atualize a tela.');
          if(duplicateApplication()||store.members.some(item=>cleanTag(item.playerTag)===tag&&item.status==='ACTIVE'))throw httpError(409,'A tag foi cadastrada por outra operação. Atualize a lista.');
          store.applications.unshift(application);
          store.members.unshift(member);
          audit(user,'Membro e candidatura cadastrados pela administração',`${displayName} • ${tag} • ${brawler.name} • ${ageRange}`);
        });
        setImmediate(()=>enrichApplicationApiData(application.id,tag).catch(error=>console.error('[STAR PARK] Falha ao enriquecer candidatura administrativa:',fmtError(error))));
        scheduleBaselineCapture(member);
        return sendJSON(res,201,{ok:true,member:{id:member.id,displayName:member.displayName,baselineStatus:member.baselineStatus,applicationId:application.id},application:{id:application.id,status:application.status}});
      }
      // 7.7.8: regularização rápida de gênero das existentes, só ADMs com
      // permissão de dados privados. Nenhum gênero é inventado: só entra o
      // que a administração escolher, com registro de quem regulou.
      const genderApplication=url.pathname.match(/^\/api\/admin\/applications\/([^/]+)\/gender$/);
      if(req.method==='POST'&&genderApplication){
        checkCsrf(req);if(!hasPermission(user,'applications.phone')&&!hasPermission(user,'recruiter.gender'))throw httpError(403,'Sua conta não tem permissão para esta ação.');
        if(!isRecruiterOnly(user))requirePermission(user,'applications.write');
        const body=await bodyJSON(req,2000),gender=normalizeGender(body.gender);
        if(!gender)throw httpError(400,'Escolha uma opção de gênero para regularizar.');
        const application=store.applications.find(item=>item.id===genderApplication[1]&&!item.archivedAt);
        if(!application)throw httpError(404,'Candidatura não encontrada.');
        await mutate(()=>{
          const current=store.applications.find(item=>item.id===application.id&&!item.archivedAt);
          if(!current)throw httpError(404,'Candidatura não encontrada.');
          current.gender=gender;current.genderRegularizedBy=user.name||user.username;current.genderRegularizedAt=nowISO();current.updatedAt=nowISO();
          const linkedMember=store.members.find(member=>member.applicationId===current.id||(cleanTag(member.playerTag)===cleanTag(current.playerTag)&&member.status==='ACTIVE'));
          if(linkedMember){linkedMember.gender=gender;linkedMember.genderRegularizedBy=current.genderRegularizedBy;linkedMember.genderRegularizedAt=current.genderRegularizedAt;}
          audit(user,isRecruiterOnly(user)?'Gênero regularizado pelo Recrutador':'Gênero regularizado pela administração',current.displayName);
          finishGenderRegularizationIfComplete();
        });
        return sendJSON(res,200,{ok:true,gender,genderLabel:genderLabel(gender),genderRegularizationComplete:genderRegularizationComplete(),message:'Gênero regularizado.'});
      }
      const genderMember=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/gender$/);
      if(req.method==='POST'&&genderMember){
        // Recrutador NÃO remove membro: esta é a única porta dele aqui,
        // só regularizar gênero. Remover/suspender/encerrar/ocultar/
        // corrigir continua exigindo members.write, que ele não tem.
        checkCsrf(req);if(!hasPermission(user,'applications.phone')&&!hasPermission(user,'recruiter.gender'))throw httpError(403,'Sua conta não tem permissão para esta ação.');
        if(!isRecruiterOnly(user))requirePermission(user,'members.write');
        const body=await bodyJSON(req,2000),gender=normalizeGender(body.gender);
        if(!gender)throw httpError(400,'Escolha uma opção de gênero para regularizar.');
        const member=store.members.find(item=>item.id===genderMember[1]&&!item.hiddenAt);
        if(!member)throw httpError(404,'Membro não encontrado.');
        await mutate(()=>{
          const current=store.members.find(item=>item.id===member.id&&!item.hiddenAt);
          if(!current)throw httpError(404,'Membro não encontrado.');
          current.gender=gender;current.genderRegularizedBy=user.name||user.username;current.genderRegularizedAt=nowISO();
          const linked=store.applications.find(item=>item.id===current.applicationId)||store.applications.find(item=>!item.archivedAt&&cleanTag(item.playerTag)===cleanTag(current.playerTag));
          if(linked){linked.gender=gender;linked.genderRegularizedBy=current.genderRegularizedBy;linked.genderRegularizedAt=current.genderRegularizedAt;linked.updatedAt=nowISO();}
          audit(user,isRecruiterOnly(user)?'Gênero regularizado pelo Recrutador':'Gênero regularizado pela administração',current.displayName);
          finishGenderRegularizationIfComplete();
        });
        return sendJSON(res,200,{ok:true,gender,genderLabel:genderLabel(gender),genderRegularizationComplete:genderRegularizationComplete(),message:'Gênero regularizado.'});
      }
      const transition=url.pathname.match(/^\/api\/admin\/applications\/([^/]+)\/transition$/);if(req.method==='POST'&&transition){checkCsrf(req);if(!hasPermission(user,'applications.write')&&!hasPermission(user,'recruiter.decide'))throw httpError(403,'Sua conta não tem permissão para esta ação.');const body=await bodyJSON(req);const target=safeText(body.status,30);const app=store.applications.find(a=>a.id===transition[1]);if(!app||app.archivedAt)throw httpError(404,'Candidatura não encontrada.');const allowed={PENDING:['IN_REVIEW','CANCELLED'],IN_REVIEW:['NEEDS_INFORMATION','APPROVED','REJECTED','CANCELLED'],NEEDS_INFORMATION:['IN_REVIEW','REJECTED','CANCELLED'],APPROVED:['AWAITING_WHATSAPP','REJECTED','CANCELLED'],AWAITING_WHATSAPP:['REJECTED','CANCELLED']};if(!allowed[app.status]?.includes(target))throw httpError(409,`Transição não permitida: ${app.status} → ${target}.`);const recruiterOnly=isRecruiterOnly(user);if(recruiterOnly){if(!['IN_REVIEW','NEEDS_INFORMATION','APPROVED','AWAITING_WHATSAPP','REJECTED'].includes(target))throw httpError(403,'Recrutador só aprova ou recusa candidatura.');if(target==='REJECTED'&&safeText(body.reason,250).length<3)throw httpError(400,'Recusar precisa de um motivo simples.');}const originalStatus=app.status;await mutate(()=>{if(app.status!==originalStatus||!allowed[app.status]?.includes(target))throw httpError(409,'A candidatura foi atualizada por outra ação. Recarregue a lista.');app.status=target;app.updatedAt=nowISO();app.history=Array.isArray(app.history)?app.history:[];app.history.push({status:target,at:nowISO(),by:user.name||user.username,reason:safeText(body.reason,250)});if(['REJECTED','CANCELLED'].includes(target))app.reservationExpiresAt=null;audit(user,recruiterOnly?(target==='REJECTED'?'Candidatura recusada pelo Recrutador':target==='APPROVED'||target==='AWAITING_WHATSAPP'?'Candidatura aprovada pelo Recrutador':'Candidatura em análise pelo Recrutador'):`Candidatura: ${target}`,`${app.displayName} • ${app.playerTag}${safeText(body.reason,250)?` • ${safeText(body.reason,250)}`:''}`);});return sendJSON(res,200,{ok:true,status:target});}
      const activate=url.pathname.match(/^\/api\/admin\/applications\/([^/]+)\/confirm-whatsapp$/);
      if(req.method==='POST'&&activate){
        checkCsrf(req);if(!hasPermission(user,'applications.write')&&!hasPermission(user,'recruiter.decide'))throw httpError(403,'Sua conta não tem permissão para esta ação.');
        const body=await bodyJSON(req);
        const app=store.applications.find(a=>a.id===activate[1]);
        if(!app||app.archivedAt)throw httpError(404,'Candidatura não encontrada.');
        if(app.status!=='AWAITING_WHATSAPP'||!applicationWasApproved(app))throw httpError(409,'A candidatura precisa estar aprovada pela administração e aguardando confirmação do WhatsApp.');
        if(store.members.some(m=>m.applicationId===app.id||((cleanTag(m.playerTag)===cleanTag(app.playerTag))&&m.status==='ACTIVE')))throw httpError(409,'Ja existe um membro ativo vinculado a esta candidatura ou tag. Nenhum cadastro duplicado foi criado.');
        if(isRecruiterOnly(user)&&store.members.some(m=>cleanTag(m.playerTag)===cleanTag(app.playerTag)&&(m.hiddenAt||['SUSPENDED','LEFT'].includes(m.status))))throw httpError(403,'Recrutador não reativa membro antigo. Chame a administração.');
        const brawler=rosterEntry(app.desiredBrawlerId??app.desiredBrawlerKey);
        if(!brawler||brawlerState(brawler.key)!=='RESERVED')throw httpError(409,'A reserva do Brawler não está mais válida.');
        const member={id:id(),applicationId:app.id,displayName:app.displayName,gameNickname:app.gameNickname,playerTag:app.playerTag,gender:app.gender||null,representedBrawlerId:brawler.id,representedBrawlerKey:brawler.key,representedBrawlerName:brawler.name,status:'ACTIVE',joinedAt:nowISO(),createdAt:nowISO(),publicProfileSettings:{public:true,showNickname:true,showTag:false,showEvolution:true},currentTrophies:null,currentTrophiesCapturedAt:null,baselineTrophies:null,baselineCapturedAt:null,baselineStatus:'PENDING_CAPTURE',apiSyncStatus:'PENDING',playerStats:null,brawlers:[],recentBattles:[]};
        const baseline=await captureBaseline(member);Object.assign(member,baseline.updates);
        await mutate(()=>{
          if(cleanTag(app.playerTag)!==cleanTag(baseline.playerTag)||cleanTag(member.playerTag)!==cleanTag(baseline.playerTag))throw httpError(409,'A tag mudou durante a captura da baseline. Recarregue a lista e tente novamente.');
          if(app.status!=='AWAITING_WHATSAPP'||!applicationWasApproved(app)||brawlerState(brawler.key)!=='RESERVED')throw httpError(409,'A candidatura aprovada ou a reserva mudou durante a ativação. Recarregue a lista.');
          if(store.members.some(m=>m.applicationId===app.id||((cleanTag(m.playerTag)===cleanTag(app.playerTag))&&m.status==='ACTIVE')))throw httpError(409,'A tag ja foi ativada em outra operacao. Recarregue a lista antes de tentar novamente.');
          app.status='ACTIVE';app.updatedAt=nowISO();app.history=Array.isArray(app.history)?app.history:[];app.history.push({status:'ACTIVE',at:nowISO(),by:user.name||user.username,reason:'Entrada no WhatsApp confirmada manualmente.'});app.reservationExpiresAt=null;
          member.battleHistory=[];member.battleUsage={totalObserved:0,wins:0,losses:0,draws:0,brawlers:{},modes:{}};applyBattleRecords(member,baseline.battleRecords||[]);store.members.unshift(member);store.snapshots.push(...baseline.snapshots);
          audit(user,isRecruiterOnly(user)?'Entrada confirmada e membro ativado pelo Recrutador':'Membro ativado após WhatsApp',`${member.displayName} • ${member.playerTag}`);
        });
        return sendJSON(res,200,{ok:true,memberId:member.id,baselineStatus:member.baselineStatus});
      }
       const changePlayerTag=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/player-tag$/);
       if(req.method==='POST'&&changePlayerTag){
         checkCsrf(req);requirePermission(user,'members.write');const body=await bodyJSON(req,5000);const tag=cleanTag(body.playerTag),expectedName=safeText(body.confirmNickname,40),reason=safeText(body.reason,250);
         if(!tagIsValid(tag)||reason.length<5)throw httpError(400,'Informe uma tag válida e uma justificativa com pelo menos 5 caracteres.');
         const member=store.members.find(m=>m.id===changePlayerTag[1]);if(!member)throw httpError(404,'Membro não encontrado.');if(cleanTag(member.playerTag)===tag)throw httpError(409,'Esta tag já está cadastrada neste perfil.');
         if(battleArchiveIncomplete)throw httpError(409,'O arquivo de partidas ainda não foi completado neste servidor. Tente a troca de tag novamente em instantes, para não apagar partidas não carregadas.');
         const capturedOldTag=cleanTag(member.playerTag);
         if(store.members.some(m=>m.id!==member.id&&m.status==='ACTIVE'&&cleanTag(m.playerTag)===tag))throw httpError(409,'Esta tag já pertence a outro membro ativo.');
         if(store.applications.some(a=>a.id!==member.applicationId&&activeStatuses.has(a.status)&&cleanTag(a.playerTag)===tag))throw httpError(409,'Esta tag está reservada por outra candidatura ativa.');
         const api=await fetchPlayer(tag,true);const player=api.player||{};const actualName=safeText(player.name,40);if(!actualName)throw httpError(404,'A API não encontrou um perfil válido para esta tag.');
         if(actualName.toLocaleLowerCase('pt-BR')!==expectedName.toLocaleLowerCase('pt-BR'))throw httpError(409,`Confirmação diferente do perfil encontrado. A API retornou: ${actualName}.`);
         const capturedAt=api.fetchedAt||nowISO();const trophies=validNumber(player.trophies)?Number(player.trophies):null;const battleRecords=extractBattleRecords(api.battlelog,tag,member.id);const newBrawlers=normalizeOwnedBrawlers(player.brawlers);
         await mutate(()=>{const current=store.members.find(m=>m.id===member.id);if(!current)throw httpError(404,'Membro não encontrado.');if(cleanTag(current.playerTag)!==capturedOldTag)throw httpError(409,'A tag deste membro mudou durante a operação. Recarregue a lista e tente novamente.');if(store.members.some(m=>m.id!==current.id&&m.status==='ACTIVE'&&cleanTag(m.playerTag)===tag))throw httpError(409,'A tag foi vinculada a outro membro durante a operação.');if(store.applications.some(a=>a.id!==current.applicationId&&activeStatuses.has(a.status)&&cleanTag(a.playerTag)===tag))throw httpError(409,'A tag foi reservada por outra candidatura durante a operação.');const oldTag=cleanTag(current.playerTag);const archived={playerTag:oldTag,gameNickname:current.gameNickname||null,changedAt:nowISO(),changedBy:user.id,reason,baselineTrophies:current.baselineTrophies??null,currentTrophies:current.currentTrophies??null,playerStats:current.playerStats||null,brawlers:current.brawlers||[],recentBattles:current.recentBattles||[],apiSyncStatus:current.apiSyncStatus||null,apiSyncError:current.apiSyncError||null,trophyHistory:current.trophyHistory||[],battleHistory:current.battleHistory||[],battleUsage:current.battleUsage||null};current.tagHistory=[...(current.tagHistory||[]),archived];current.previousPlayerTags=[...new Set([...(current.previousPlayerTags||[]),oldTag].filter(Boolean))];current.playerTag=tag;current.gameNickname=actualName;current.currentTrophies=trophies;current.currentTrophiesCapturedAt=capturedAt;current.baselineTrophies=trophies;current.baselineCapturedAt=trophies===null?null:capturedAt;current.baselineStatus=trophies===null?'PENDING_CAPTURE':'CAPTURED';current.playerStats=normalizePlayerStats(player);current.brawlers=newBrawlers;current.apiSyncStatus=api.battlelogAvailable?'OK':'PARTIAL';current.apiSyncError=api.battlelogError||null;current.lastSyncAttemptAt=capturedAt;current.lastBattleLogSyncAt=api.battlelogAvailable?capturedAt:(current.lastBattleLogSyncAt||null);current.trophyHistory=trophies===null?[]:[{trophies,capturedAt,source:'tag-correction-baseline'}];current.battleHistory=[];current.battleUsage={totalObserved:0,wins:0,losses:0,draws:0,brawlers:{},modes:{}};store.battleArchive=(store.battleArchive||[]).filter(d=>d.memberId!==current.id);current.recentBattles=api.battlelogAvailable?(api.battlelog||[]).map(x=>({brawlerName:battleBrawlerName(x,tag)})).filter(x=>x.brawlerName):[];applyBattleRecords(current,battleRecords);if(trophies!==null)store.snapshots.push({id:id(),memberId:current.id,trophies,capturedAt,source:'tag-correction-baseline',syncStatus:'CAPTURED'});const syncedApplication=syncLinkedApplicationTag(current,store.applications,tag,user.name||'Administração STAR PARK',nowISO());audit(user,'Tag de membro corrigida',`${current.displayName}: #${oldTag} → #${tag} • API: ${actualName} • Motivo: ${reason}${syncedApplication?' • tag da candidatura vinculada sincronizada':''}`);});
         playerCache.delete(tag);return sendJSON(res,200,{ok:true,playerTag:tag,gameNickname:actualName,currentTrophies:trophies,baselineStatus:trophies===null?'PENDING_CAPTURE':'CAPTURED'});
       }
      const memberStatus=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/status$/);
      if(req.method==='POST'&&memberStatus){
        checkCsrf(req);requirePermission(user,'members.write');const body=await bodyJSON(req),target=safeText(body.status,20),member=store.members.find(item=>item.id===memberStatus[1]);
        if(!['ACTIVE','SUSPENDED','LEFT'].includes(target))throw httpError(400,'Status de membro inválido.');if(!member)throw httpError(404,'Membro não encontrado.');
        // 7.6.6: reativar sem beco sem saída — se o Brawler representante foi
        // tomado/reservado enquanto a pessoa estava fora, a administração pode
        // escolher um Brawler livre na mesma ação (body.brawlerId).
        const reactivateBrawler=target==='ACTIVE'&&member.status!=='ACTIVE'&&body.brawlerId!=null&&String(body.brawlerId).trim()!==''?rosterEntry(body.brawlerId):null;
        if(target==='ACTIVE'&&member.status!=='ACTIVE'&&body.brawlerId!=null&&String(body.brawlerId).trim()!==''&&!reactivateBrawler)throw httpError(400,'Brawler não encontrado no catálogo atual. Escolha um Brawler livre da lista.');
        const reactivateKey=reactivateBrawler?reactivateBrawler.key:member.representedBrawlerKey;
        const reactivateName=reactivateBrawler?reactivateBrawler.name:(member.representedBrawlerName||'Brawler atual');
        if(target==='ACTIVE'&&member.status!=='ACTIVE'&&brawlerState(reactivateKey)!=='AVAILABLE')throw httpError(409,`O Brawler ${reactivateName} já está com outra pessoa ou reservado. Escolha um Brawler livre para reativar este membro.`);
        await mutate(()=>{const previous=member.status;if(target==='ACTIVE'&&previous!=='ACTIVE'){if(brawlerState(reactivateKey)!=='AVAILABLE')throw httpError(409,`O Brawler ${reactivateName} foi tomado ou reservado durante a operação. Escolha um Brawler livre para reativar este membro.`);if(reactivateBrawler&&reactivateBrawler.key!==member.representedBrawlerKey){const oldName=member.representedBrawlerName||'não informado';member.representedBrawlerId=reactivateBrawler.id;member.representedBrawlerKey=reactivateBrawler.key;member.representedBrawlerName=reactivateBrawler.name;member.representativeUpdatedAt=nowISO();member.representativeUpdatedBy=user.id;audit(user,'Brawler representante alterado',`${member.displayName}: ${oldName} → ${reactivateBrawler.name} (reativação)`);}}member.status=target;member.statusUpdatedAt=nowISO();member.statusReason=safeText(body.reason,250);if(target==='LEFT'){member.hiddenAt=member.hiddenAt||nowISO();const linkedApplication=store.applications.find(item=>item.id===member.applicationId)||store.applications.find(item=>cleanTag(item.playerTag)===cleanTag(member.playerTag));if(linkedApplication&&!linkedApplication.archivedAt){linkedApplication.archivedAt=nowISO();linkedApplication.archivedBy=user.id;}if(previous!=='LEFT'){const notice=`╭────── ⋆⋅☆⋅⋆ ──────╮\n👻 STAR PARK — 𝓡ᴇɢɪsᴛʀᴏ ᴅᴇ Sᴀɪ́ᴅᴀ\n╰────── ⋆⋅☆⋅⋆ ──────╯\n\n📢  *COMUNICADO DE SAÍDA*\n\n✦ . Brawler:  *${member.representedBrawlerName||'Não informado'}*\n\n✦ . Agradecemos pela participação e pelo tempo dedicado ao Star Park. Desejamos boa sorte em seus próximos caminhos! ⭐\n\n— **Fundação Starr Park**`;store.memberExitArchive=Array.isArray(store.memberExitArchive)?store.memberExitArchive:[];store.memberExitArchive.unshift({id:id(),memberId:member.id,displayName:member.displayName,playerTag:member.playerTag,representativeBrawlerName:member.representedBrawlerName,at:nowISO(),notice,reason:member.statusReason,createdBy:user.id});}}else if(target==='ACTIVE'&&previous!=='ACTIVE'){delete member.hiddenAt;}audit(user,`Status de membro: ${target}`,`${member.displayName} • ${previous} → ${target} • ${member.statusReason}`,{type:'member-status',memberId:member.id,before:{status:previous,hiddenAt:previous==='LEFT'?(member.hiddenAt||null):null}});});
        return sendJSON(res,200,{ok:true,status:target,hidden:Boolean(member.hiddenAt)});
      }
      const baselineCorrection=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/baseline-correction$/);if(req.method==='POST'&&baselineCorrection){checkCsrf(req);requirePermission(user,'baseline.correct');const body=await bodyJSON(req);const value=Number(body.value),reason=safeText(body.reason,300);if(!Number.isInteger(value)||value<0||value>100000||reason.length<10)throw httpError(400,'Informe um baseline inteiro válido e uma justificativa com pelo menos 10 caracteres.');const member=store.members.find(m=>m.id===baselineCorrection[1]);if(!member)throw httpError(404,'Membro não encontrado.');await mutate(()=>{const previous=member.baselineTrophies;member.baselineTrophies=value;member.baselineStatus='CAPTURED';member.baselineCorrectedAt=nowISO();member.baselineCorrectionReason=reason;audit(user,'Correção excepcional de baseline',`${member.displayName}: ${previous??'pendente'} → ${value}. Motivo: ${reason}`);});return sendJSON(res,200,{ok:true});}
      const syncMember=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/sync$/);if(req.method==='POST'&&syncMember){checkCsrf(req);requirePermission(user,'members.write');const m=store.members.find(x=>x.id===syncMember[1]&&x.status==='ACTIVE');if(!m)throw httpError(404,'Membro não encontrado.');const capturedTag=m.playerTag;const refresh=await refreshMember({id:m.id,displayName:m.displayName,playerTag:capturedTag,gameNickname:m.gameNickname,baselineStatus:m.baselineStatus,currentTrophies:m.currentTrophies,currentTrophiesCapturedAt:m.currentTrophiesCapturedAt,trophyHistory:m.trophyHistory,recentBattles:cloneJSON(m.recentBattles||[]),lastBattleLogSyncAt:m.lastBattleLogSyncAt||null});await mutate(()=>{const current=store.members.find(x=>x.id===syncMember[1]&&x.status==='ACTIVE');if(!current)throw httpError(404,'Membro não encontrado.');if(cleanTag(current.playerTag)!==cleanTag(capturedTag))throw httpError(409,'A tag deste membro mudou durante a sincronização. Nada foi gravado; sincronize novamente.');const previous=current.currentTrophies;const previousAt=current.currentTrophiesCapturedAt;Object.assign(current,refresh.updates);const history=Array.isArray(current.trophyHistory)?current.trophyHistory.slice():[];if(!history.length&&validNumber(previous))history.push({trophies:Number(previous),capturedAt:previousAt||null,source:'profile-cache'});const next=refresh.updates.currentTrophies;if(validNumber(next)&&(!history.length||Number(history.at(-1).trophies)!==Number(next)))history.push({trophies:Number(next),capturedAt:refresh.updates.currentTrophiesCapturedAt,source:'brawl-stars-api'});current.trophyHistory=history.slice(-180);store.snapshots.push(...refresh.snapshots);applyBattleRecords(current,refresh.battleRecords||[]);store.snapshots=store.snapshots.slice(-50000);audit(user,'Sincronização de jogador',`${current.displayName} • ${current.playerTag}`);});const updated=store.members.find(x=>x.id===syncMember[1]);return sendJSON(res,200,{ok:true,currentTrophies:updated?.currentTrophies??null,baselineStatus:updated?.baselineStatus||'PENDING_CAPTURE',apiSyncStatus:updated?.apiSyncStatus||'PENDING'});}
      if(req.method==='POST'&&url.pathname==='/api/admin/events'){checkCsrf(req);requirePermission(user,'events.write');const body=await bodyJSON(req);const title=safeText(body.title,80),date=safeText(body.date,10);if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw httpError(400,'Informe título e data válida.');const event={id:id(),title,date,time:safeText(body.time,5),type:safeText(body.type,30),limit:body.limit!=null&&body.limit!==''&&Number.isFinite(Number(body.limit))?Math.max(1,Math.min(500,Math.floor(Number(body.limit)))):null,description:safeText(body.description,1200),status:body.status==='DRAFT'?'DRAFT':'PUBLISHED',registrations:[],createdAt:nowISO(),createdBy:user.id};await mutate(()=>{store.events.unshift(event);audit(user,'Evento criado',title);});return sendJSON(res,201,{ok:true});}
      const updateEvent=url.pathname.match(/^\/api\/admin\/events\/([^/]+)$/);if(req.method==='PUT'&&updateEvent){checkCsrf(req);requirePermission(user,'events.write');const body=await bodyJSON(req);const event=store.events.find(e=>e.id===updateEvent[1]);if(!event)throw httpError(404,'Evento não encontrado.');const title=safeText(body.title,80),date=safeText(body.date,10);if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw httpError(400,'Informe título e data válida.');await mutate(()=>{event.title=title;event.date=date;event.time=safeText(body.time,5);event.type=safeText(body.type,30);event.limit=body.limit!=null&&body.limit!==''&&Number.isFinite(Number(body.limit))?Math.max(1,Math.min(500,Math.floor(Number(body.limit)))):null;event.description=safeText(body.description,1200);event.status=body.status==='DRAFT'?'DRAFT':'PUBLISHED';event.updatedAt=nowISO();audit(user,'Evento atualizado',title);});return sendJSON(res,200,{ok:true});}
      const deleteEvent=url.pathname.match(/^\/api\/admin\/events\/([^/]+)$/);if(req.method==='DELETE'&&deleteEvent){checkCsrf(req);requirePermission(user,'events.write');await mutate(()=>{const e=store.events.find(x=>x.id===deleteEvent[1]);if(!e)throw httpError(404,'Evento não encontrado.');store.events=store.events.filter(x=>x.id!==deleteEvent[1]);audit(user,'Evento removido',e.title);});return sendJSON(res,200,{ok:true});}
      if(req.method==='POST'&&url.pathname==='/api/admin/announcements'){checkCsrf(req);requirePermission(user,'announcements.write');const body=await bodyJSON(req);const title=safeText(body.title,100),content=safeText(body.content,3000);if(!title||!content)throw httpError(400,'Título e conteúdo são obrigatórios.');const announcement={id:id(),title,content,category:safeText(body.category,30),visibility:body.visibility==='MEMBERS'?'MEMBERS':'PUBLIC',pinned:body.pinned===true,status:'PUBLISHED',createdAt:nowISO(),createdBy:user.id,author:user.name};await mutate(()=>{store.announcements.unshift(announcement);audit(user,'Comunicado publicado',title);});return sendJSON(res,201,{ok:true});}
      const updateAnnouncement=url.pathname.match(/^\/api\/admin\/announcements\/([^/]+)$/);if(req.method==='PUT'&&updateAnnouncement){checkCsrf(req);requirePermission(user,'announcements.write');const body=await bodyJSON(req);const a=store.announcements.find(x=>x.id===updateAnnouncement[1]);if(!a)throw httpError(404,'Comunicado não encontrado.');const title=safeText(body.title,100),content=safeText(body.content,3000);if(!title||!content)throw httpError(400,'Título e conteúdo são obrigatórios.');await mutate(()=>{a.title=title;a.content=content;a.category=safeText(body.category,30);a.visibility=body.visibility==='MEMBERS'?'MEMBERS':'PUBLIC';a.pinned=body.pinned===true;if(a.status!=='ARCHIVED')a.status='PUBLISHED';a.updatedAt=nowISO();audit(user,'Comunicado atualizado',title);});return sendJSON(res,200,{ok:true});}
      const archiveAnnouncement=url.pathname.match(/^\/api\/admin\/announcements\/([^/]+)\/archive$/);if(req.method==='POST'&&archiveAnnouncement){checkCsrf(req);requirePermission(user,'announcements.write');const a=store.announcements.find(x=>x.id===archiveAnnouncement[1]);if(!a)throw httpError(404,'Comunicado não encontrado.');await mutate(()=>{a.status='ARCHIVED';a.archivedAt=nowISO();audit(user,'Comunicado arquivado',a.title);});return sendJSON(res,200,{ok:true});}
      const deleteAnnouncement=url.pathname.match(/^\/api\/admin\/announcements\/([^/]+)$/);if(req.method==='DELETE'&&deleteAnnouncement){checkCsrf(req);requirePermission(user,'announcements.write');await mutate(()=>{const a=store.announcements.find(x=>x.id===deleteAnnouncement[1]);if(!a)throw httpError(404,'Comunicado não encontrado.');store.announcements=store.announcements.filter(x=>x.id!==deleteAnnouncement[1]);audit(user,'Comunicado removido',a.title);});return sendJSON(res,200,{ok:true});}
       if(req.method==='POST'&&url.pathname==='/api/admin/users'){
        checkCsrf(req);if(user?.role!=='OWNER')throw httpError(403,'Somente uma conta de Propriedade pode criar contas e convites.');
        const body=await bodyJSON(req),name=safeText(body.name,60),username=safeText(body.username,24).toLowerCase(),password=String(body.password||''),role=safeText(body.role,20),memberId=safeText(body.memberId,80)||null;
        if(!name||!/^[a-z0-9._-]{3,24}$/.test(username)||password.length<6||password.length>128||!['MEMBER','ADMIN'].includes(role))throw httpError(400,'Informe nome, usuário válido, senha de pelo menos 6 caracteres e papel permitido.');
        if(store.users.some(account=>account.username===username))throw httpError(409,'Este nome de usuário já existe.');
        if(role==='MEMBER'&&!memberId)throw httpError(400,'Associe a conta MEMBER a um membro ativo e aprovado.');
        let linkedMember=null;
        if(memberId){linkedMember=store.members.find(member=>member.id===memberId&&member.status==='ACTIVE'&&!member.hiddenAt);if(!linkedMember||!memberAccountEligible(linkedMember,store.applications))throw httpError(409,'Só é possível vincular uma conta a um membro ativo com candidatura aprovada.');if(store.users.some(account=>account.memberId===memberId&&accountRoles(account).includes('MEMBER')))throw httpError(409,'Este membro já possui uma conta vinculada.');}
        const salt=crypto.randomBytes(16).toString('hex'),passwordHash=(await scrypt(password,salt,64)).toString('hex');
        const created={id:id(),name,username,role,roles:role==='ADMIN'&&memberId?['ADMIN','MEMBER']:[role],memberId,permissions:defaultPermissions(role),salt,passwordHash,createdAt:nowISO(),disabled:false,...(role==='ADMIN'?{adminSince:nowISO()}:{})};
        await mutate(()=>{if(store.users.some(account=>account.username===username))throw httpError(409,'Este nome de usuário já existe.');if(memberId&&(!memberAccountEligible(store.members.find(member=>member.id===memberId&&member.status==='ACTIVE'&&!member.hiddenAt),store.applications)||store.users.some(account=>account.memberId===memberId&&accountRoles(account).includes('MEMBER'))))throw httpError(409,'O membro ou a conta vinculada mudou. Atualize a tela.');store.users.push(created);audit(user,'Conta criada',`@${username} • ${role}${memberId?' + MEMBER':''}`);});
        return sendJSON(res,201,{ok:true,user:publicUser(created)});
      }
       const linkMember=url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/link-member$/);
       if(req.method==='POST'&&linkMember){
         checkCsrf(req);if(user?.role!=='OWNER')throw httpError(403,'Somente uma conta de Propriedade pode consolidar identidades.');
         const body=await bodyJSON(req,4000);const memberId=safeText(body.memberId,80),mergeFromUserId=safeText(body.mergeFromUserId,80);const target=store.users.find(u=>u.id===linkMember[1]&&!u.disabled);const member=store.members.find(m=>m.id===memberId&&m.status==='ACTIVE');
         if(!target||!['ADMIN','OWNER'].includes(target.role))throw httpError(404,'Conta administrativa de destino não encontrada.');
         if(isPrimaryOwner(target)&&user.id!==target.id)throw httpError(403,'A conta principal é protegida.');
         if(!member||!memberAccountEligible(member,store.applications))throw httpError(409,'O membro precisa ter entrada ativa e candidatura aprovada.');
         if(target.memberId&&target.memberId!==member.id)throw httpError(409,'Esta conta já está vinculada a outro membro.');
         const other=store.users.find(u=>u.id!==target.id&&u.memberId===member.id&&accountRoles(u).includes('MEMBER')&&!u.disabled);
         if(other&&other.id!==mergeFromUserId)throw httpError(409,'Já existe outra conta de membro. Selecione-a no campo de consolidação para manter apenas um login.');
         if(mergeFromUserId&&(!other||other.id!==mergeFromUserId||other.role!=='MEMBER'))throw httpError(409,'A conta de membro selecionada não corresponde a este jogador.');
         await mutate(()=>{const currentTarget=store.users.find(u=>u.id===target.id&&!u.disabled);const currentMember=store.members.find(m=>m.id===member.id&&m.status==='ACTIVE');const currentOther=mergeFromUserId?store.users.find(u=>u.id===mergeFromUserId&&!u.disabled):null;if(!currentTarget||!currentMember||!memberAccountEligible(currentMember,store.applications))throw httpError(409,'A conta ou o vínculo mudou durante a operação.');if(currentOther&&(currentOther.role!=='MEMBER'||currentOther.memberId!==currentMember.id))throw httpError(409,'A conta antiga não corresponde ao membro.');if(currentOther){currentOther.disabled=true;currentOther.disabledAt=nowISO();currentOther.mergedInto=currentTarget.id;currentOther.mergeReason='Identidade consolidada pelo OWNER na versão 6.0.0.';}currentTarget.memberId=currentMember.id;currentTarget.roles=[...new Set([...accountRoles(currentTarget),'MEMBER'])];audit(user,'Identidade administrativa e de membro consolidada',`${currentTarget.name} • ${currentMember.displayName} • ${currentOther?'conta anterior desativada e preservada':'vínculo criado'}`);});
         return sendJSON(res,200,{ok:true,user:publicUser(store.users.find(u=>u.id===target.id))});
       }
      if(req.method==='POST'&&url.pathname==='/api/admin/goals'){checkCsrf(req);requirePermission(user,'settings.write');const body=await bodyJSON(req);const action=safeText(body.action,20);if(action==='create'){const title=safeText(body.title,80),description=safeText(body.description,240),metric=safeText(body.metric,20),target=Number(body.target);if(!title||!['members','trophies'].includes(metric)||!Number.isInteger(target)||target<1||target>100000000)throw httpError(400,'Informe titulo, metrica e meta valida.');const goal={id:id(),title,description,metric,target,status:'ACTIVE',createdAt:nowISO(),createdBy:user.id};await mutate(()=>{store.settings.collectiveGoals=Array.isArray(store.settings.collectiveGoals)?store.settings.collectiveGoals:[];store.settings.collectiveGoals.unshift(goal);audit(user,'Meta coletiva criada',title);});return sendJSON(res,201,{ok:true,goal});}if(action==='close'){const goal=(store.settings.collectiveGoals||[]).find(g=>g.id===body.id);if(!goal)throw httpError(404,'Meta coletiva nao encontrada.');await mutate(()=>{goal.status='CLOSED';goal.closedAt=nowISO();audit(user,'Meta coletiva encerrada',goal.title);});return sendJSON(res,200,{ok:true});}throw httpError(400,'Acao de meta invalida.');}
      if(req.method==='POST'&&url.pathname==='/api/admin/settings'){checkCsrf(req);requirePermission(user,'settings.write');const body=await bodyJSON(req);await mutate(()=>{store.settings={...store.settings,...('recruitmentOpen' in body?{recruitmentOpen:body.recruitmentOpen===true}:{}),...('showNickname' in body?{showNickname:body.showNickname===true}:{}),...('showTag' in body?{showTag:body.showTag===true}:{}),...('showEvolution' in body?{showEvolution:body.showEvolution===true}:{}),...('reservationHours' in body?{reservationHours:Math.max(1,Math.min(336,Number(body.reservationHours)||72))}:{})};audit(user,'Configurações atualizadas','Preferências da House');});return sendJSON(res,200,{ok:true});}
      if(req.method==='POST'&&url.pathname==='/api/admin/messages/log'){checkCsrf(req);requirePermission(user,'messages.write');const body=await bodyJSON(req);const state=safeText(body.state,40);if(!['PREPARED','CHAT_OPENED','SENT_CONFIRMED_MANUALLY','CONTACT_CONFIRMED'].includes(state))throw httpError(400,'Estado de comunicação inválido.');const recipientType=body.recipientType==='member'?'member':'application';const recipientId=safeText(body.recipientId,80);const log={id:id(),recipientType,recipientId,state,template:safeText(body.template,40),createdAt:nowISO(),createdBy:user.id};await mutate(()=>{store.messageLogs.unshift(log);audit(user,`WhatsApp: ${state}`,`${recipientType} • ${recipientId}`);});return sendJSON(res,201,{ok:true});}
      if(req.method==='POST'&&url.pathname==='/api/admin/sync-players'){
        checkCsrf(req);requirePermission(user,'api.sync');
        if(!API_TOKEN_VALID)throw httpError(503,'Configure BRAWL_STARS_API_TOKEN no servidor antes de sincronizar jogadores.');
        if(playerSyncInProgress)throw httpError(409,'Já existe uma sincronização de jogadores em andamento.');
        if(Date.now()<apiCooldownUntil)throw httpError(429,'A API oficial está em pausa de segurança. Tente novamente após o horário informado no painel.');
        syncScheduler.noteManualStart('players');
        syncAllMembers().then(result=>{if(result.ok)syncScheduler.noteManualSuccess('players');console.log('[STAR PARK] Sincronização manual finalizada:',result);}).catch(error=>console.error('[STAR PARK] Sincronização manual falhou:',fmtError(error)));
        await mutate(()=>audit(user,'Sincronização manual de todos os jogadores','Solicitada pelo painel de integração.'));
        return sendJSON(res,202,{ok:true,queued:true,intervalSeconds:PLAYER_SYNC_INTERVAL_SECONDS,message:'Sincronização iniciada no servidor. Acompanhe o resultado nesta tela.'});
      }
      if(req.method==='POST'&&url.pathname==='/api/admin/sync-brawlers'){checkCsrf(req);requirePermission(user,'api.sync');const result=await syncBrawlers();syncScheduler.noteManualSuccess('catalog');await mutate(()=>audit(user,'Catálogo visual sincronizado',`${result.count} Brawlers`));return sendJSON(res,200,result);}
      if(req.method==='POST'&&url.pathname==='/api/admin/privacy/resolve'){checkCsrf(req);requirePermission(user,'privacy.read');const body=await bodyJSON(req);const r=store.privacyRequests.find(x=>x.id===body.id);if(!r)throw httpError(404,'Solicitação não encontrada.');await mutate(()=>{r.status='REVIEWED';r.reviewedAt=nowISO();r.reviewedBy=user.id;audit(user,'Solicitação de privacidade analisada',r.type);});return sendJSON(res,200,{ok:true});}
      return sendJSON(res,404,{error:'Rota administrativa inexistente.'});
    }
    const playerMatch=url.pathname.match(/^\/api\/player\/([^/]+)$/);if(req.method==='GET'&&playerMatch){rateLimit(req,'player',30,5*60*1000);const result=await fetchPlayer(playerMatch[1],url.searchParams.get('fresh')==='1');return sendJSON(res,200,result);}
    if(url.pathname.startsWith('/api/'))return sendJSON(res,404,{error:'Rota de API inexistente.'});
    if(!['GET','HEAD'].includes(req.method))return sendJSON(res,405,{error:'Método não permitido.'});
    if(url.pathname.startsWith('/mega-pack/'))return servePackImage(req,res,url);
    return serveStatic(req,res,url);
  }catch(error){const status=Number(error.status)||500;if(res.headersSent){res.end();return;}return sendJSON(res,status,{error:status>=500?'Algo deu errado no servidor. Tente novamente em instantes.':fmtError(error),...(error.code?{code:error.code}:{})});}
});
server.listen(PORT,'0.0.0.0',()=>{console.log(`STAR PARK pronta na porta ${PORT}`);console.log(`Catálogo: ${roster.length} Brawlers (${rosterSource}).`);if(!API_TOKEN_VALID)console.log('API Brawl Stars desativada: configure BRAWL_STARS_API_TOKEN no .env.');if(!SESSION_SECRET||!(OWNER_USERNAME||OWNER_EMAIL)||!OWNER_PASSWORD)console.log('Login administrativo desativado: configure STAR_PARK_OWNER_USERNAME, STAR_PARK_OWNER_PASSWORD e STAR_PARK_SESSION_SECRET.');});
