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

export const BATTLE_ARCHIVE_TIME_ZONE = 'America/Belem';

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: BATTLE_ARCHIVE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function parseArchiveBattleTime(value) {
  if (!value) return null;
  const raw = String(value);
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d{1,3}))?Z$/);
  const date = compact
    ? new Date(`${compact[1]}-${compact[2]}-${compact[3]}T${compact[4]}:${compact[5]}:${compact[6]}.${String(compact[7] || '000').padEnd(3, '0')}Z`)
    : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function archiveDayKey(date) {
  return dayFmt.format(date); // YYYY-MM-DD em America/Belem
}

const num = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const txt = (v, max = 80) => {
  const s = String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
  return s || null;
};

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
  if (!Array.isArray(tuple) || !Number.isFinite(Number(tuple[0]))) return null;
  const at = new Date(Number(tuple[0]) * 1000);
  return {
    id: `${memberId}_arquivo_${tuple.join('|')}`,
    memberId,
    battleTime: at.toISOString(),
    brawlerName: tuple[1] ?? null,
    mode: tuple[2] ?? null,
    type: tuple[3] ?? null,
    map: tuple[4] ?? null,
    result: tuple[5] ?? null,
    rank: num(tuple[6]),
    trophyChange: num(tuple[7]),
  };
}

export const battleTupleKey = (tuple) => tuple.join('|');

function resultKind(result) {
  const r = String(result || '').toLowerCase();
  if (r === 'victory' || r === 'win') return 'win';
  if (r === 'defeat' || r === 'loss') return 'loss';
  if (r === 'draw') return 'draw';
  return 'other';
}

/** Agregados diários permanentes de um documento membro-mês. */
export function dailyAggregates(tuples) {
  const daily = {};
  for (const tuple of tuples || []) {
    const at = new Date(Number(tuple[0]) * 1000);
    if (Number.isNaN(at.getTime())) continue;
    const day = archiveDayKey(at);
    const row = daily[day] || (daily[day] = {
      battles: 0, wins: 0, losses: 0, draws: 0, gained: 0, lost: 0, missingTrophyChange: 0,
    });
    row.battles += 1;
    const kind = resultKind(tuple[5]);
    if (kind === 'win') row.wins += 1;
    else if (kind === 'loss') row.losses += 1;
    else if (kind === 'draw') row.draws += 1;
    const change = num(tuple[7]);
    if (change === null) row.missingTrophyChange += 1;
    else if (change > 0) row.gained += change;
    else if (change < 0) row.lost += -change;
  }
  for (const row of Object.values(daily)) row.net = row.gained - row.lost;
  return daily;
}

function refreshDoc(doc) {
  doc.battles.sort((a, b) => a[0] - b[0] || battleTupleKey(a).localeCompare(battleTupleKey(b)));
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
    const known = new Set((doc.battles || []).map(battleTupleKey));
    let touched = false;
    for (const tuple of tuples) {
      const key = battleTupleKey(tuple);
      if (known.has(key)) continue;
      known.add(key);
      doc.battles.push(tuple);
      added += 1;
      touched = true;
    }
    if (touched) refreshDoc(doc);
  }
  return added;
}

/** Migração idempotente: arquiva a janela atual (até 100) do membro. */
export function migrateMemberBattles(archiveDocs, member) {
  if (!member?.id) return 0;
  return archiveBattles(archiveDocs, member.id, Array.isArray(member.battleHistory) ? member.battleHistory : []);
}

/** Todas as partidas arquivadas de um membro, expandidas e ordenadas. */
export function archivedBattlesForMember(archiveDocs, memberId) {
  const rows = [];
  for (const doc of Array.isArray(archiveDocs) ? archiveDocs : []) {
    if (!doc || doc.memberId !== memberId) continue;
    for (const tuple of doc.battles || []) {
      const row = expandBattle(tuple, memberId);
      if (row) rows.push(row);
    }
  }
  return rows.sort((a, b) => a.battleTime.localeCompare(b.battleTime));
}

/** Resumo do arquivo inteiro para rótulo honesto na Analítica. */
export function archiveSummary(archiveDocs) {
  let total = 0;
  let first = null;
  let last = null;
  const members = new Set();
  for (const doc of Array.isArray(archiveDocs) ? archiveDocs : []) {
    if (!doc) continue;
    total += Number(doc.count) || (doc.battles || []).length;
    if (doc.memberId) members.add(doc.memberId);
    if (doc.firstBattleAt && (!first || doc.firstBattleAt < first)) first = doc.firstBattleAt;
    if (doc.lastBattleAt && (!last || doc.lastBattleAt > last)) last = doc.lastBattleAt;
  }
  return { totalBattles: total, members: members.size, firstBattleAt: first, lastBattleAt: last };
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
