// 7.7.4 — Arquivo permanente de partidas observadas (sem teto de 100).
//
// A API oficial só expõe batalhas recentes; o que a sincronização enxerga
// fica guardado para sempre, da publicação em diante. Desenho econômico:
// - Um documento por membro-mês na coleção battleArchive (deferred no
//   boot, fora do caminho essencial), com as partidas em tuplas compactas
//   [epochSeg, brawler, modo, tipo, mapa, resultado, rank, variação].
// - Agregados diários permanentes dentro do mesmo documento (dia
//   00:00–23:59 America/Belem), recalculados só do mês tocado.
// - Deduplicação forte: a tupla inteira é a chave. Reobservar a mesma
//   partida (outro ciclo, migração, retry) nunca duplica. A mesma partida
//   jogada por 2+ membros fica guardada uma vez por participante
//   (participações preservadas) e a Analítica deduplica no total do grupo.
// - Escrita só quando há partida nova: ciclo sem novidade não toca o
//   arquivo. member.battleHistory continua como janela recente (100)
//   para Replay/perfil; o arquivo é a fonte completa da Analítica.
//
// Precisão (7.7.5):
// - Horário validado de verdade: 30 de fevereiro, mês 13, hora 25 etc.
//   são rejeitados (nunca "rolam" para o dia seguinte). Horário sem
//   fuso (ingênuo) é lido como UTC, igual ao formato da API oficial.
// - A chave da tupla é JSON.stringify da tupla normalizada: um "|" dentro
//   de nome de mapa/Brawler não funde tuplas diferentes, e null, "" e
//   "null" não se confundem. A chave é só de memória (nada gravado muda),
//   e tuplas antigas continuam legíveis: campos ausentes viram null,
//   epoch/rank/variação em texto numérico viram número.
// - Leitura e resumo contam só documentos e tuplas válidos, sem dupla
//   contagem se a mesma participação estiver gravada duas vezes.

export const BATTLE_ARCHIVE_TIME_ZONE = 'America/Belem';

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: BATTLE_ARCHIVE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const txt = (v, max = 80) => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
  return s || null;
};

// Data UTC só se cada componente existir no calendário (sem rollover).
function utcDate(year, month, day, hour, minute, second, ms) {
  if (month < 1 || month > 12 || day < 1 || day > 31
    || hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, ms);
  const ok = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day && date.getUTCHours() === hour
    && date.getUTCMinutes() === minute && date.getUTCSeconds() === second;
  return ok ? date : null;
}

export function parseArchiveBattleTime(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }
  if (typeof value !== 'string' || !value.trim()) return null;
  const raw = value.trim();
  // Formato compacto da API oficial: 20261227T140000.000Z
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d+))?Z?$/i);
  if (compact) {
    const ms = Number(String(compact[7] || '0').padEnd(3, '0').slice(0, 3));
    return utcDate(+compact[1], +compact[2], +compact[3], +compact[4], +compact[5], +compact[6], ms);
  }
  // ISO: 2026-12-27, 2026-12-27T14:00, ...:00.000Z, ...+03:00.
  // Sem fuso = ingênuo = UTC (nunca o fuso do servidor).
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?)?$/i);
  if (!iso) return null;
  const ms = Number(String(iso[7] || '0').padEnd(3, '0').slice(0, 3));
  const date = utcDate(+iso[1], +iso[2], +iso[3], +(iso[4] || 0), +(iso[5] || 0), +(iso[6] || 0), ms);
  if (!date) return null;
  const zone = iso[8];
  if (zone && zone.toUpperCase() !== 'Z') {
    const sign = zone[0] === '-' ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    const offHour = Number(digits.slice(0, 2));
    const offMinute = Number(digits.slice(2, 4) || 0);
    if (offHour > 14 || offMinute > 59) return null;
    date.setTime(date.getTime() - sign * (offHour * 60 + offMinute) * 60_000);
  }
  return date;
}

export function archiveDayKey(date) {
  return dayFmt.format(date); // YYYY-MM-DD em America/Belem
}

const TUPLE_TEXT_MAX = [null, 80, 50, 50, 80, 24, null, null];

/**
 * Tupla normalizada de 8 campos, ou null se inválida. Compatível com
 * tuplas antigas: campo ausente/undefined/vazio vira null e número em
 * texto vira número, então a mesma participação tem sempre a mesma chave.
 */
function normalizeTuple(tuple) {
  if (!Array.isArray(tuple)) return null;
  const epoch = num(tuple[0]);
  if (epoch === null || epoch <= 0) return null;
  const seconds = Math.floor(epoch);
  if (Number.isNaN(new Date(seconds * 1000).getTime())) return null;
  const normalized = [seconds];
  for (let i = 1; i <= 5; i += 1) {
    const raw = tuple[i];
    if (raw !== null && raw !== undefined && typeof raw !== 'string' && typeof raw !== 'number') return null;
    normalized.push(txt(raw, TUPLE_TEXT_MAX[i]));
  }
  normalized.push(num(tuple[6]), num(tuple[7]));
  return normalized;
}

/** Registro completo -> tupla compacta. Sem horário válido, não arquiva. */
export function compactBattle(record) {
  const at = parseArchiveBattleTime(record?.battleTime);
  if (!at) return null;
  return [
    Math.floor(at.getTime() / 1000),
    txt(record.brawlerName),
    txt(record.mode, 50),
    txt(record.type, 50),
    txt(record.map),
    txt(record.result, 24),
    num(record.rank),
    num(record.trophyChange),
  ];
}

/** Tupla compacta -> registro no formato que a Analítica já consome. */
export function expandBattle(tuple, memberId) {
  const normalized = normalizeTuple(tuple);
  if (!normalized) return null;
  const at = new Date(normalized[0] * 1000);
  return {
    id: `${memberId}_arquivo_${JSON.stringify(normalized)}`,
    memberId,
    battleTime: at.toISOString(),
    brawlerName: normalized[1],
    mode: normalized[2],
    type: normalized[3],
    map: normalized[4],
    result: normalized[5],
    rank: normalized[6],
    trophyChange: normalized[7],
  };
}

/**
 * Chave da tupla sem ambiguidade: JSON.stringify distingue "|" dentro de
 * um campo de separador de campos, e null de "" de "null". Tupla inválida
 * tem chave própria a partir do JSON bruto (nunca funde com uma válida).
 */
export const battleTupleKey = (tuple) => {
  const normalized = normalizeTuple(tuple);
  return normalized ? JSON.stringify(normalized) : `invalida:${JSON.stringify(tuple ?? null)}`;
};

function resultKind(result) {
  const r = String(result || '').toLowerCase();
  if (r === 'victory' || r === 'win') return 'win';
  if (r === 'defeat' || r === 'loss') return 'loss';
  if (r === 'draw') return 'draw';
  if (r === 'placement') return 'placement';
  return 'unknown';
}

/** Agregados diários permanentes de um documento membro-mês. */
export function dailyAggregates(tuples) {
  const daily = {};
  for (const tuple of tuples || []) {
    const normalized = normalizeTuple(tuple);
    if (!normalized) continue;
    const day = archiveDayKey(new Date(normalized[0] * 1000));
    const row = daily[day] || (daily[day] = {
      battles: 0, wins: 0, losses: 0, draws: 0, placements: 0, unknown: 0,
      gained: 0, lost: 0, missingTrophyChange: 0,
    });
    row.battles += 1;
    const kind = resultKind(normalized[5]);
    if (kind === 'win') row.wins += 1;
    else if (kind === 'loss') row.losses += 1;
    else if (kind === 'draw') row.draws += 1;
    else if (kind === 'placement') row.placements += 1;
    else row.unknown += 1;
    const change = normalized[7];
    if (change === null) row.missingTrophyChange += 1;
    else if (change > 0) row.gained += change;
    else if (change < 0) row.lost += -change;
  }
  for (const row of Object.values(daily)) row.net = row.gained - row.lost;
  return daily;
}

function refreshDoc(doc) {
  // Só tuplas válidas e sem repetição sobrevivem a uma reescrita do mês.
  const seen = new Set();
  doc.battles = (Array.isArray(doc.battles) ? doc.battles : [])
    .map(normalizeTuple)
    .filter((tuple) => {
      if (!tuple) return false;
      const key = JSON.stringify(tuple);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a[0] - b[0] || JSON.stringify(a).localeCompare(JSON.stringify(b)));
  doc.count = doc.battles.length;
  doc.daily = dailyAggregates(doc.battles);
  doc.firstBattleAt = doc.battles.length ? new Date(doc.battles[0][0] * 1000).toISOString() : null;
  doc.lastBattleAt = doc.battles.length ? new Date(doc.battles.at(-1)[0] * 1000).toISOString() : null;
  return doc;
}

/**
 * Arquiva registros de um membro. Muta `archiveDocs` (array da coleção) e
 * devolve quantas partidas novas entraram. Reobservar não duplica e não
 * marca documento como alterado (nada novo = nenhuma escrita).
 */
export function archiveBattles(archiveDocs, memberId, records) {
  if (!Array.isArray(archiveDocs) || !memberId || !Array.isArray(records) || !records.length) return 0;
  const byMonth = new Map();
  for (const record of records) {
    const tuple = compactBattle(record);
    if (!tuple) continue;
    const month = archiveDayKey(new Date(tuple[0] * 1000)).slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(tuple);
  }
  let added = 0;
  for (const [month, tuples] of byMonth) {
    const id = `${memberId}__${month}`;
    let doc = archiveDocs.find((d) => d && d.id === id);
    if (!doc) {
      doc = { id, memberId, month, battles: [], count: 0, daily: {}, firstBattleAt: null, lastBattleAt: null };
      archiveDocs.push(doc);
    }
    if (!Array.isArray(doc.battles)) doc.battles = [];
    const known = new Set(doc.battles.map(battleTupleKey));
    let touched = false;
    for (const tuple of tuples) {
      const key = battleTupleKey(tuple);
      if (known.has(key)) continue;
      known.add(key);
      doc.battles.push(tuple);
      added += 1;
      touched = true;
    }
    if (touched) {
      doc.memberId = memberId;
      doc.month = month;
      refreshDoc(doc);
    }
  }
  return added;
}

/** Migração idempotente: arquiva a janela atual (até 100) do membro. */
export function migrateMemberBattles(archiveDocs, member) {
  if (!member?.id) return 0;
  return archiveBattles(archiveDocs, member.id, Array.isArray(member.battleHistory) ? member.battleHistory : []);
}

// Documento legível do arquivo: objeto com memberId e lista de tuplas.
// Documento sem isso (lixo, migração pela metade) não entra em conta
// nenhuma. Dentro do documento, só tuplas válidas contam, e a mesma
// participação gravada duas vezes conta uma vez só.
function validArchiveDocs(archiveDocs) {
  const valid = [];
  let invalid = 0;
  for (const doc of Array.isArray(archiveDocs) ? archiveDocs : []) {
    const memberId = doc && (typeof doc.memberId === 'string' || typeof doc.memberId === 'number')
      ? String(doc.memberId).trim() : '';
    if (!doc || typeof doc !== 'object' || !memberId || !Array.isArray(doc.battles)) {
      invalid += 1;
      continue;
    }
    valid.push({ doc, memberId });
  }
  return { valid, invalid };
}

/** Todas as partidas arquivadas de um membro, expandidas e ordenadas. */
export function archivedBattlesForMember(archiveDocs, memberId) {
  const rows = [];
  const seen = new Set();
  for (const { doc, memberId: docMemberId } of validArchiveDocs(archiveDocs).valid) {
    if (docMemberId !== String(memberId)) continue;
    for (const tuple of doc.battles) {
      const key = battleTupleKey(tuple);
      if (seen.has(key)) continue;
      const row = expandBattle(tuple, memberId);
      if (!row) continue;
      seen.add(key);
      rows.push(row);
    }
  }
  return rows.sort((a, b) => a.battleTime.localeCompare(b.battleTime) || a.id.localeCompare(b.id));
}

/**
 * Resumo do arquivo inteiro para rótulo honesto na Analítica. Conta só
 * documentos e tuplas válidos, deduplicados por membro; count,
 * firstBattleAt e lastBattleAt gravados no documento não são confiados
 * (podem estar velhos) — tudo é recalculado das tuplas.
 */
export function archiveSummary(archiveDocs) {
  let total = 0;
  let first = null;
  let last = null;
  const members = new Set();
  const seen = new Set();
  const { valid, invalid } = validArchiveDocs(archiveDocs);
  for (const { doc, memberId } of valid) {
    for (const tuple of doc.battles) {
      const normalized = normalizeTuple(tuple);
      if (!normalized) continue;
      const key = JSON.stringify([memberId, normalized]);
      if (seen.has(key)) continue;
      seen.add(key);
      total += 1;
      members.add(memberId);
      const at = new Date(normalized[0] * 1000).toISOString();
      if (!first || at < first) first = at;
      if (!last || at > last) last = at;
    }
  }
  return {
    totalBattles: total,
    members: members.size,
    firstBattleAt: first,
    lastBattleAt: last,
    validDocuments: valid.length,
    invalidDocuments: invalid,
  };
}

/**
 * Estimativa de custo mensal (cota/armazenamento) com premissas explícitas.
 * Escrita do arquivo: no máximo 1 documento por membro por ciclo com
 * partida nova; na prática, ciclos com novidade ≈ sessões de jogo.
 */
export function estimateArchiveCost({
  members = 38,
  battlesPerMemberPerDay = 20,
  sessionsPerMemberPerDay = 4,
  daysPerMonth = 30,
  bytesPerBattle = 95,
} = {}) {
  const participationsPerMonth = members * battlesPerMemberPerDay * daysPerMonth;
  const archiveWritesPerMonth = members * sessionsPerMemberPerDay * daysPerMonth;
  const archiveWritesPerDay = Math.ceil(archiveWritesPerMonth / daysPerMonth);
  const storageBytesPerMonth = participationsPerMonth * bytesPerBattle;
  const docsPerMonth = members; // um documento membro-mês por membro
  return {
    members, battlesPerMemberPerDay, sessionsPerMemberPerDay, daysPerMonth, bytesPerBattle,
    participationsPerMonth,
    archiveWritesPerDay,
    archiveWritesPerMonth,
    docsPerMonth,
    storageBytesPerMonth,
    storageMbPerMonth: Math.round((storageBytesPerMonth / 1_000_000) * 100) / 100,
    monthsToFillFreeStorage: Math.floor(1_073_741_824 / Math.max(1, storageBytesPerMonth)),
  };
}
