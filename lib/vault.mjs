// STAR PARK 7.4.0 — Cofre de inicialização, modo sobrevivência e fila de escrita.
//
// O cofre é a memória permanente do parque: cópia completa do store com
// integridade verificada (checksum), duas cópias boas, escrita atômica.
// Guarda também: contador do Gateway, sessões, fila de escrita pendente,
// registro de deploys, capturas de baseline pendentes e o estado do modo
// sobrevivência (contagem regressiva de 12 horas de funcionamento sem banco).
//
// Honestidade operacional: o cofre vive no disco do servidor (DATA_DIR).
// Sem volume persistente no Railway, um redeploy em container novo pode
// perder o cofre — nesse caso o boot faz a carga completa uma vez, avisa no
// painel e reconstrói o cofre. Com volume montado em DATA_DIR, o deploy
// típico abre com ~1 leitura.

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const SURVIVAL_CHARGE_MS = 12 * 60 * 60 * 1000; // decisão da Zilene: 12 horas
export const VAULT_VERSION = 1;

const checksumOf = (payload) => crypto.createHash('sha256').update(payload).digest('hex');

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Valida a estrutura mínima de um cofre antes de aceitá-lo. */
export function validateVaultData(data) {
  if (!isPlainObject(data)) return { ok: false, reason: 'cofre não é um objeto' };
  if (data.vaultVersion !== VAULT_VERSION) return { ok: false, reason: 'versão do cofre desconhecida' };
  if (!isPlainObject(data.store)) return { ok: false, reason: 'cofre sem store' };
  if (!Array.isArray(data.store.members) || !Array.isArray(data.store.users)) {
    return { ok: false, reason: 'store do cofre incompleto' };
  }
  if (!isPlainObject(data.store.settings)) return { ok: false, reason: 'cofre sem configurações' };
  return { ok: true };
}

export function emptyVaultMeta() {
  return {
    gatewayState: null,
    sessions: [],
    writeQueue: [],
    deploys: [],
    pendingCaptures: [],
    survival: null,
    survivalHistory: [],
    controls: { syncsPaused: false, forceEconomic: false, updateLockReleased: false },
    reconciliations: [],
    playerSyncHeartbeat: null, // 7.6.12: última rodada de jogadores, sem cota
  };
}

/**
 * Cofre em disco com duas cópias boas (vault.json e vault.backup.json).
 * A cópia nova só substitui a atual depois de escrita e relida com checksum
 * válido; cópia estragada nunca apaga cópia boa.
 */
export class Vault {
  constructor(dir) {
    this.dir = dir;
    this.mainFile = path.join(dir, 'vault.json');
    this.backupFile = path.join(dir, 'vault.backup.json');
    this.lastSavedAt = null;
    this.lastError = null;
    this.source = null; // 'main' | 'backup' | null
    this._saveQueue = Promise.resolve();
  }

  async #readFile(file) {
    const raw = await fs.readFile(file, 'utf8');
    const envelope = JSON.parse(raw);
    if (!isPlainObject(envelope) || typeof envelope.payload !== 'string' || typeof envelope.checksum !== 'string') {
      throw new Error('envelope do cofre inválido');
    }
    if (checksumOf(envelope.payload) !== envelope.checksum) {
      throw new Error('checksum do cofre não confere');
    }
    const data = JSON.parse(envelope.payload);
    const validation = validateVaultData(data);
    if (!validation.ok) throw new Error(validation.reason);
    return data;
  }

  /** Carrega a melhor cópia boa disponível, ou null se não houver nenhuma. */
  async load() {
    for (const [source, file] of [['main', this.mainFile], ['backup', this.backupFile]]) {
      try {
        const data = await this.#readFile(file);
        this.source = source;
        this.lastSavedAt = data.savedAt || null;
        this.lastError = null;
        return data;
      } catch (error) {
        if (error?.code !== 'ENOENT') this.lastError = `Cópia ${source} do cofre rejeitada: ${error.message}`;
      }
    }
    this.source = null;
    return null;
  }

  /**
   * Salva atomicamente: escreve temporário, relê e confere o checksum,
   * gira a cópia atual para backup e só então promove a nova.
   */
  save(data) {
    const run = this._saveQueue.then(async () => {
      const payload = JSON.stringify({ ...data, vaultVersion: VAULT_VERSION, savedAt: new Date().toISOString() });
      const envelope = JSON.stringify({ checksum: checksumOf(payload), payload });
      await fs.mkdir(this.dir, { recursive: true });
      const temporary = `${this.mainFile}.${process.pid}.tmp`;
      await fs.writeFile(temporary, envelope, { mode: 0o600 });
      // Relê o temporário: só promove cópia íntegra.
      await this.#readFile(temporary);
      try { await fs.rename(this.mainFile, this.backupFile); } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
      await fs.rename(temporary, this.mainFile);
      this.lastSavedAt = new Date().toISOString();
      this.lastError = null;
      this.source = 'main';
      return true;
    }).catch((error) => {
      this.lastError = error?.message || 'Falha ao salvar o cofre.';
      return false;
    });
    this._saveQueue = run;
    return run;
  }

  snapshot(now = Date.now()) {
    return {
      present: Boolean(this.source),
      source: this.source,
      savedAt: this.lastSavedAt,
      ageMs: this.lastSavedAt ? Math.max(0, now - Date.parse(this.lastSavedAt)) : null,
      error: this.lastError,
    };
  }
}

/**
 * Modo sobrevivência: nasce no instante em que o banco para e conta quanto
 * tempo o site continua funcionando sem ele (carga de 12 horas).
 * NÃO é contagem de cota.
 */
export function startSurvival({ at = Date.now(), reason = 'Banco de dados indisponível.', chargeMs = SURVIVAL_CHARGE_MS } = {}) {
  return {
    startedAt: new Date(at).toISOString(),
    reason: String(reason).slice(0, 300),
    chargeMs,
    milestonesNotified: [],
  };
}

export function survivalStatus(survival, now = Date.now()) {
  if (!survival) return { active: false };
  const startedAtMs = Date.parse(survival.startedAt);
  const chargeMs = Number(survival.chargeMs) > 0 ? Number(survival.chargeMs) : SURVIVAL_CHARGE_MS;
  const elapsedMs = Math.max(0, now - startedAtMs);
  const remainingMs = Math.max(0, chargeMs - elapsedMs);
  const chargePercent = chargeMs > 0 ? Math.max(0, Math.min(100, Math.round((remainingMs / chargeMs) * 100))) : 0;
  return {
    active: true,
    startedAt: survival.startedAt,
    reason: survival.reason || null,
    chargeMs,
    elapsedMs,
    remainingMs,
    chargePercent,
    chargeEnded: remainingMs <= 0,
    endsAt: new Date(startedAtMs + chargeMs).toISOString(),
    // Marcos de aviso: metade, um quarto e fim da carga.
    milestonesCrossed: [50, 25, 0].filter((mark) => chargePercent <= mark),
  };
}

/** Fila de escrita persistente: ordem de chegada, entrega na ordem. */
export function enqueueWrite(queue, item) {
  const entry = {
    id: item.id || crypto.randomUUID(),
    at: item.at || new Date().toISOString(),
    origin: String(item.origin || 'admin').slice(0, 40),
    label: String(item.label || 'Gravação aguardando o banco').slice(0, 200),
    attempts: 0,
    lastError: null,
  };
  return [...(Array.isArray(queue) ? queue : []), entry].slice(-500);
}

export function queueSnapshot(queue, now = Date.now()) {
  const items = Array.isArray(queue) ? queue : [];
  return {
    size: items.length,
    oldestAt: items[0]?.at || null,
    oldestAgeMs: items[0]?.at ? Math.max(0, now - Date.parse(items[0].at)) : null,
    items: items.slice(0, 20).map(({ id, at, origin, label, attempts, lastError }) => ({ id, at, origin, label, attempts, lastError })),
  };
}

/** Trava de atualização: contagem de deploys do dia e aviso a partir do 3º. */
export function registerDeploy(deploys, { at = new Date().toISOString(), version, bootReads = null, source = null } = {}) {
  const day = at.slice(0, 10);
  const list = [...(Array.isArray(deploys) ? deploys : []), { at, version, bootReads, source }].slice(-60);
  const today = list.filter((deploy) => String(deploy.at).slice(0, 10) === day);
  return {
    deploys: list,
    todayCount: today.length,
    warning: today.length >= 3
      ? `Este é o ${today.length}º deploy de hoje. A trava de atualização recomenda esperar, salvo emergência.`
      : null,
  };
}

export function deploysToday(deploys, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  return (Array.isArray(deploys) ? deploys : []).filter((deploy) => String(deploy.at).slice(0, 10) === day);
}
