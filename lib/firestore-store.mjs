
import { beforeFirestoreOperation, recordFirestoreOperation, recordWriteAvoided } from './firestore-gateway.mjs';

export const STORE_COLLECTIONS = Object.freeze([
  'users', 'applications', 'members', 'events', 'announcements', 'weeklyJournal', 'audit',
  'privacyRequests', 'snapshots', 'messageLogs', 'accountRequests', 'memberExitArchive', 'clubs', 'clubExitArchive',
  // 7.7.4: arquivo permanente de partidas (membro-mês). Deferred no boot:
  // não é essencial para abrir e o cofre evita reler a cada deploy.
  'battleArchive',
]);

const REVISION_COLLECTION = '_system';
const REVISION_DOCUMENT = 'store';
const MAX_TRANSACTION_WRITES = 450;
const MAX_DOCUMENT_BYTES = 900_000;

const clone = (value) => JSON.parse(JSON.stringify(value));

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

const same = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

function defaults(defaultStore) {
  const base = defaultStore();
  for (const name of STORE_COLLECTIONS) if (!Array.isArray(base[name])) base[name] = [];
  return base;
}

function readRevision(snapshot) {
  const revision = Number(snapshot?.exists ? snapshot.data()?.revision ?? 0 : 0);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new Error('A revisão de persistência do Firestore está inválida.');
  }
  return revision;
}

function snapshotToStore(querySnapshots, settingsSnapshot, defaultStore, revision) {
  const data = defaults(defaultStore);
  STORE_COLLECTIONS.forEach((name, index) => {
    data[name] = querySnapshots[index].docs.map((doc) => ({ ...doc.data(), id: doc.id }));
  });
  if (settingsSnapshot.exists) data.settings = { ...data.settings, ...settingsSnapshot.data() };
  data.__firestoreRevision = revision;
  return data;
}

// Coleções essenciais para o site abrir; o restante (históricos, auditoria,
// arquivos) carrega na segunda onda, dentro do orçamento do deploy.
export const ESSENTIAL_COLLECTIONS = Object.freeze([
  'users', 'applications', 'members', 'events', 'announcements', 'weeklyJournal', 'clubs',
]);
export const DEFERRED_COLLECTIONS = Object.freeze(
  STORE_COLLECTIONS.filter((name) => !ESSENTIAL_COLLECTIONS.includes(name)),
);

async function readCollections(transaction, db, names, { essential = true, counter = null } = {}) {
  const snapshots = new Map();
  for (const name of names) {
    beforeFirestoreOperation('reads', 1, { essential });
    const snapshot = await transaction.get(db.collection(name));
    const reads = Math.max(1, snapshot.docs.length);
    if (counter) counter.reads += reads;
    else recordFirestoreOperation('reads', reads);
    snapshots.set(name, snapshot);
  }
  return snapshots;
}

async function readAllStoreData(transaction, db, defaultStore, revision, { essential = true, counter = null } = {}) {
  const snapshots = await readCollections(transaction, db, STORE_COLLECTIONS, { essential, counter });
  beforeFirestoreOperation('reads', 1, { essential });
  const settingsSnapshot = await transaction.get(db.collection('settings').doc('main'));
  if (counter) counter.reads += 1;
  else recordFirestoreOperation('reads', 1);
  return snapshotToStore(STORE_COLLECTIONS.map((name) => snapshots.get(name)), settingsSnapshot, defaultStore, revision);
}

/**
 * Pergunta só a revisão ao Firestore: 1 leitura. É o coração da abertura
 * pelo cofre — revisão igual à da cópia significa abrir sem reler o banco.
 */
export async function readStoreRevision(db, { essential = true, origin = 'boot' } = {}) {
  beforeFirestoreOperation('reads', 1, { essential });
  const snapshot = await db.collection(REVISION_COLLECTION).doc(REVISION_DOCUMENT).get();
  recordFirestoreOperation('reads', 1, origin);
  return readRevision(snapshot);
}

/**
 * Carga em ondas com orçamento por deploy (7.4.0):
 * onda 1 = essencial para abrir; onda 2 = históricos/auditoria/arquivos,
 * só se couber no orçamento de leituras do deploy. O que não couber fica
 * com os dados do cofre (fallbackStore) e é relatado em deferredCollections.
 */
export async function loadStoreInWaves(db, defaultStore, { essential = true, origin = 'boot', readBudget = Infinity, fallbackStore = null } = {}) {
  const revisionRef = db.collection(REVISION_COLLECTION).doc(REVISION_DOCUMENT);
  let readsUsed = 0;
  const deferred = [];
  const loaded = await db.runTransaction(async (transaction) => {
    const counter = { reads: 0 };
    beforeFirestoreOperation('reads', 1, { essential });
    const revisionSnapshot = await transaction.get(revisionRef);
    counter.reads += 1;
    const revision = readRevision(revisionSnapshot);
    const snapshots = await readCollections(transaction, db, ESSENTIAL_COLLECTIONS, { essential, counter });
    beforeFirestoreOperation('reads', 1, { essential });
    const settingsSnapshot = await transaction.get(db.collection('settings').doc('main'));
    counter.reads += 1;
    for (const name of DEFERRED_COLLECTIONS) {
      const estimate = Math.max(1, Array.isArray(fallbackStore?.[name]) ? fallbackStore[name].length : 1);
      if (counter.reads + estimate > readBudget) { deferred.push(name); continue; }
      const wave = await readCollections(transaction, db, [name], { essential, counter });
      snapshots.set(name, wave.get(name));
    }
    readsUsed = counter.reads;
    const data = defaults(defaultStore);
    for (const name of STORE_COLLECTIONS) {
      if (snapshots.has(name)) {
        data[name] = snapshots.get(name).docs.map((doc) => ({ ...doc.data(), id: doc.id }));
      } else if (Array.isArray(fallbackStore?.[name])) {
        data[name] = clone(fallbackStore[name]);
      }
    }
    if (settingsSnapshot.exists) data.settings = { ...data.settings, ...settingsSnapshot.data() };
    data.__firestoreRevision = revision;
    return data;
  }, { maxAttempts: 8 });
  // Contagem verdadeira: só conta depois que a transação confirmou.
  recordFirestoreOperation('reads', readsUsed, origin);
  // deferred = incompleto em memória (cópia do cofre ou vazio): quem chama
  // nunca pode gravar essas coleções por cima do Firestore sem relê-las.
  return { store: loaded, readsUsed, deferredCollections: deferred, incompleteCollections: [...deferred] };
}

/** Loads a transactionally consistent startup snapshot and its shared revision. */
export async function loadStoreFromFirestore(db, defaultStore, { essential = true, origin = 'boot' } = {}) {
  const revisionRef = db.collection(REVISION_COLLECTION).doc(REVISION_DOCUMENT);
  let readsUsed = 0;
  const loaded = await db.runTransaction(async (transaction) => {
    const counter = { reads: 0 };
    beforeFirestoreOperation('reads', 1, { essential });
    const revisionSnapshot = await transaction.get(revisionRef);
    counter.reads += 1;
    const revision = readRevision(revisionSnapshot);
    const data = await readAllStoreData(transaction, db, defaultStore, revision, { essential, counter });
    readsUsed = counter.reads;
    return data;
  }, { maxAttempts: 8 });
  recordFirestoreOperation('reads', readsUsed, origin);
  return loaded;
}

/** Lê uma única coleção (ex.: completar o battleArchive deferred sem reler tudo). */
export async function loadCollectionFromFirestore(db, name, { essential = false, origin = 'refresh' } = {}) {
  if (!STORE_COLLECTIONS.includes(name)) throw new Error(`Coleção desconhecida: ${name}`);
  beforeFirestoreOperation('reads', 1, { essential });
  const snapshot = await db.collection(name).get();
  recordFirestoreOperation('reads', Math.max(1, snapshot.docs.length), origin);
  return snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
}

/** Refreshes a server instance only when another instance has advanced the shared revision. */
export async function refreshStoreFromFirestoreIfChanged(db, targetStore, defaultStore, { essential = false, origin = 'refresh' } = {}) {
  const revisionRef = db.collection(REVISION_COLLECTION).doc(REVISION_DOCUMENT);
  beforeFirestoreOperation('reads', 1, { essential });
  const revisionSnapshot = await revisionRef.get();
  recordFirestoreOperation('reads', 1, origin);
  const remoteRevision = readRevision(revisionSnapshot);
  const localRevision = Number.isSafeInteger(targetStore.__firestoreRevision)
    ? targetStore.__firestoreRevision
    : -1;
  if (remoteRevision === localRevision) return false;
  const latest = await loadStoreFromFirestore(db, defaultStore, { essential, origin });
  syncStoreObject(targetStore, latest);
  return true;
}

/**
 * Keeps references to existing objects so routes holding an object reference remain valid.
 * The internal revision is kept in memory and is never written into business collections.
 */
export function syncStoreObject(target, source) {
  for (const name of STORE_COLLECTIONS) {
    // Coleção ausente na fonte (backup antigo sem battleArchive, cofre sem
    // o arquivo) não apaga a coleção que já existe em memória.
    if (!source || !Object.hasOwn(source, name) || !Array.isArray(source[name])) continue;
    const existing = new Map((target[name] || []).map((item) => [item.id, item]));
    target[name] = (source[name] || []).map((incoming) => {
      const current = existing.get(incoming.id);
      if (!current) return clone(incoming);
      for (const key of Object.keys(current)) delete current[key];
      Object.assign(current, clone(incoming));
      return current;
    });
  }
  target.settings = { ...(source.settings || {}) };
  target.__firestoreRevision = Number(source.__firestoreRevision ?? 0);
}

function collectChanges(before, after) {
  const changes = [];
  for (const name of STORE_COLLECTIONS) {
    const oldById = new Map((before[name] || []).map((item) => [item.id, item]));
    const newById = new Map((after[name] || []).map((item) => [item.id, item]));
    for (const [docId] of oldById) {
      if (!newById.has(docId)) changes.push({ type: 'delete', collection: name, id: docId });
    }
    for (const [docId, value] of newById) {
      const oldValue = oldById.get(docId);
      if (!oldById.has(docId) || !same(oldValue, value)) {
        changes.push({ type: 'set', collection: name, id: docId, data: value });
      }
    }
  }
  if (!same(before.settings || {}, after.settings || {})) {
    changes.push({ type: 'set', collection: 'settings', id: 'main', data: after.settings || {} });
  }
  return changes;
}

/**
 * Executes a mutation under a shared Firestore revision lock.
 * A normal write reads one metadata document and persists only the changed records.
 * If another server instance has committed since this instance last synchronized,
 * the store is refreshed inside the same transaction before the callback is re-applied.
 *
 * The callback may be re-applied after a transaction retry. Keep it limited to in-memory
 * store changes; do not perform network calls, send messages, or other external side effects
 * inside it. The STAR PARK routes currently use it only for in-memory mutations.
 */
export async function mutateStoreInFirestore(db, targetStore, fn, defaultStore, { essential = true, origin = 'admin', protectedCollections = [], forceDocuments = null } = {}) {
  // protectedCollections: coleções incompletas em memória (deferred no
  // boot). Com a revisão igual, nenhum documento delas é gravado/excluído
  // — a cópia parcial nunca sobrescreve o Firestore. Se a revisão mudou,
  // a transação relê tudo antes do fn, a base fica completa e a gravação
  // volta a ser segura (sinalizado em __protectedCollectionsLoaded).
  // forceDocuments: {coleção: [ids]} gravados mesmo sem diferença contra
  // o retrato em memória (ex.: arquivo unido após reler o banco, cujos
  // documentos novos ainda não estão no Firestore).
  const initialSnapshot = clone(targetStore);
  const expectedRevision = Number.isSafeInteger(targetStore.__firestoreRevision)
    ? targetStore.__firestoreRevision
    : -1;
  const revisionRef = db.collection(REVISION_COLLECTION).doc(REVISION_DOCUMENT);
  let rollbackSnapshot = initialSnapshot;

  // Contagem verdadeira (7.4.0): leituras/gravações/exclusões só entram no
  // contador depois que a transação confirma. Tentativa falha ou repetida
  // não infla o número.
  const counter = { reads: 0, writes: 0, deletes: 0 };
  try {
    const committed = await db.runTransaction(async (transaction) => {
      counter.reads = 0; counter.writes = 0; counter.deletes = 0;
      beforeFirestoreOperation('reads', 1, { essential });
      const revisionSnapshot = await transaction.get(revisionRef);
      counter.reads += 1;
      const revision = readRevision(revisionSnapshot);
      let latest;

      if (revision === expectedRevision) {
        // Reuse the in-memory snapshot: no collection reads on the normal write path.
        latest = clone(initialSnapshot);
        latest.__firestoreRevision = revision;
      } else {
        // Another process wrote since this instance's last successful mutation.
        // Refresh inside this transaction so validation and persistence share one snapshot.
        latest = await readAllStoreData(transaction, db, defaultStore, revision, { essential, counter });
      }

      rollbackSnapshot = clone(latest);
      syncStoreObject(targetStore, latest);
      const before = clone(latest);
      const result = await fn();
      const after = clone(targetStore);
      let changes = collectChanges(before, after);
      if (forceDocuments && typeof forceDocuments === 'object') {
        for (const [collection, ids] of Object.entries(forceDocuments)) {
          if (!STORE_COLLECTIONS.includes(collection) || !Array.isArray(ids)) continue;
          const byId = new Map((after[collection] || []).map((item) => [item.id, item]));
          for (const docId of ids) {
            if (byId.has(docId) && !changes.some((c) => c.collection === collection && c.id === docId)) {
              changes.push({ type: 'set', collection, id: docId, data: byId.get(docId) });
            }
          }
        }
      }
      const protectedSet = new Set((protectedCollections || []).filter((name) => STORE_COLLECTIONS.includes(name)));
      const protectedLoaded = revision !== expectedRevision ? [...protectedSet] : [];
      if (protectedSet.size && revision === expectedRevision) {
        changes = changes.filter((change) => !protectedSet.has(change.collection));
      }

      if (changes.length > MAX_TRANSACTION_WRITES) {
        throw new Error(`Esta operação alteraria mais de ${MAX_TRANSACTION_WRITES} documentos. Divida a operação em lotes.`);
      }
      if (changes.length === 0) { recordWriteAvoided(); return { result, revision, changed: false, protectedLoaded }; }

      for (const change of changes) {
        const ref = db.collection(change.collection).doc(change.id);
        if (change.type === 'delete') {
          beforeFirestoreOperation('deletes', 1, { essential });
          transaction.delete(ref);
          counter.deletes += 1;
          continue;
        }
        const size = Buffer.byteLength(JSON.stringify(change.data), 'utf8');
        if (size > MAX_DOCUMENT_BYTES) {
          throw new Error(`O registro ${change.collection}/${change.id} está próximo do limite de tamanho de um documento Firestore.`);
        }
        beforeFirestoreOperation('writes', 1, { essential });
        transaction.set(ref, change.data);
        counter.writes += 1;
      }

      const nextRevision = revision + 1;
      beforeFirestoreOperation('writes', 1, { essential });
      transaction.set(revisionRef, { revision: nextRevision, updatedAt: new Date().toISOString() });
      counter.writes += 1;
      return { result, revision: nextRevision, protectedLoaded };
    }, { maxAttempts: 8 });

    recordFirestoreOperation('reads', counter.reads, origin);
    recordFirestoreOperation('writes', counter.writes, origin);
    recordFirestoreOperation('deletes', counter.deletes, origin);
    targetStore.__firestoreRevision = committed.revision;
    Object.defineProperty(targetStore, '__protectedCollectionsLoaded', {
      value: committed.protectedLoaded || [], enumerable: false, configurable: true, writable: true,
    });
    return committed.result;
  } catch (error) {
    syncStoreObject(targetStore, rollbackSnapshot);
    throw error;
  }
}
