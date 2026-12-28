// 7.7.3 — Analítica da House pública (concentra Ranking, Duelo e Estatísticas antigos): motor de cálculo puro, só leitura.
//
// Calcula somente com dados que a sincronização existente já guarda:
// - member.battleHistory: histórico completo observado do arquivo
//   permanente (7.7.4, sem teto de 100), unido pelo servidor à janela
//   recente do membro sem dupla contagem
//   (battleTime, brawlerName, mode, type, map, result, rank, trophyChange).
// - member.trophyHistory: pontos de troféus quando o valor muda (até 180).
// - member.brawlers / member.playerStats: coleção do perfil oficial.
// Nenhuma consulta nova à API oficial e nenhuma escrita: esta função é pura
// e o servidor guarda o resultado pronto em cache de memória.
//
// Precisão e limites honestos:
// - A API oficial só expõe batalhas recentes; nada aqui é vitalício.
// - "Tudo observado" = tudo que o arquivo permanente guardou desde que
//   a coleta começou (a janela de até 100/membro foi migrada na 7.7.4);
//   o passado anterior à coleta a API não entrega e não é inventado.
// - População pública: só membro ACTIVE, sem hiddenAt e com perfil
//   público (publicProfileSettings.public !== false). Quem está oculto
//   ou privado não entra em número nenhum desta tela pública.
// - O histórico guardado não traz a lista de companheiros da partida.
//   A mesma partida jogada por 2+ membros da House é deduplicada no total
//   do grupo pela chave: instante + modo + tipo + mapa + resultado +
//   colocação — e só quando modo, mapa e resultado vieram informados.
//   Sem modo ou mapa (ou resultado desconhecido), a chave leva o membro
//   junto: campo ausente nunca funde participações de membros diferentes.
//   Limite: duas partidas diferentes no mesmo segundo, modo, mapa e
//   resultado seriam fundidas; adversários da House na mesma partida
//   contam separados porque o resultado difere; em Combate, colocações
//   diferentes contam como participações diferentes.
// - Troféus ganhos/perdidos somam a variação de cada membro (cada um
//   ganha/perde os seus), mesmo quando a partida é uma só no total.
//   Saldo de membro/semana/duelo com variação faltante é null (incompleto
//   não vira número); grupo e dia mostram a soma do que veio, com a
//   contagem do que faltou ao lado.
// - Acumulado "desde a coleta" deriva das participações do arquivo
//   (member.battleHistory completo), nunca de battleUsage: total, uso por
//   Brawler e por modo reconciliam com as mesmas participações.
// - Dia calculado das 00:00 às 23:59 em America/Belem (fuso que o site
//   já usa para ritmo de batalhas), pelo horário em que a partida foi
//   jogada, mesmo se conferida depois da meia-noite. Partida com horário
//   no futuro fica fora, com aviso e contagem. Data inválida (30 de
//   fevereiro) é rejeitada; horário sem fuso é lido como UTC.

export const ANALYTICS_TIME_ZONE = 'America/Belem';
export const WIN_RATE_MIN_DECIDED = 10;
export const DUEL_RATE_MIN_DECIDED = 5;

const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const cleanName = (v, max = 60) => (typeof v === 'string' || typeof v === 'number'
  ? String(v).replace(/<\/?c\d*>/gi, '').replace(/�/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
  : '');

// Data UTC só se cada componente existir no calendário (sem rollover:
// 30 de fevereiro não vira 2 de março).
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

export function parseBattleTime(value) {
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

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: ANALYTICS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: ANALYTICS_TIME_ZONE, hour: '2-digit', hour12: false });
const weekdayFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: ANALYTICS_TIME_ZONE, weekday: 'long' });

export function analyticsDayKey(date) {
  return dayFmt.format(date); // YYYY-MM-DD em America/Belem
}

function shiftDayKey(dayKey, deltaDays) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + deltaDays, 12));
  return date.toISOString().slice(0, 10);
}

// Sem teto de dias: período "tudo observado" pode passar de um ano e o
// dia a dia precisa reconciliar com o total do grupo.
function dayRange(startKey, endKey) {
  const days = [];
  let cursor = startKey;
  while (cursor <= endKey) {
    days.push(cursor);
    cursor = shiftDayKey(cursor, 1);
  }
  return days;
}

function resultKind(result) {
  const r = String(result || '').toLowerCase();
  if (r === 'victory' || r === 'win') return 'win';
  if (r === 'defeat' || r === 'loss') return 'loss';
  if (r === 'draw') return 'draw';
  if (r === 'placement') return 'placement';
  return 'unknown';
}

function rate(wins, decided) {
  return decided > 0 ? Math.round((wins / decided) * 1000) / 10 : null;
}

function emptyTally() {
  return { battles: 0, wins: 0, losses: 0, draws: 0, placements: 0, unknown: 0, gained: 0, lost: 0, missingTrophyChange: 0 };
}
function addResult(tally, kind) {
  tally.battles += 1;
  if (kind === 'win') tally.wins += 1;
  else if (kind === 'loss') tally.losses += 1;
  else if (kind === 'draw') tally.draws += 1;
  else if (kind === 'placement') tally.placements += 1;
  else tally.unknown += 1;
}
function addTrophyChange(tally, change) {
  if (change === null) tally.missingTrophyChange += 1;
  else if (change > 0) tally.gained += change;
  else if (change < 0) tally.lost += -change;
}
// trophySummed=false: ganhou/perdeu/saldo não foram somados neste recorte
// (ex.: modos e mapas contam partidas únicas; a variação é de cada
// participante) — viram null, nunca zero falso.
function finishTally(tally, { trophySummed = true, netComplete = true } = {}) {
  const decided = tally.wins + tally.losses;
  if (!trophySummed) {
    return {
      ...tally, gained: null, lost: null, missingTrophyChange: null,
      decided, winRate: rate(tally.wins, decided), net: null,
    };
  }
  return {
    ...tally, decided, winRate: rate(tally.wins, decided),
    // netComplete: saldo só existe sem variação faltante. Sem isso
    // (grupo/dia), é a soma do que veio, com missingTrophyChange ao lado.
    net: netComplete && tally.missingTrophyChange > 0 ? null : tally.gained - tally.lost,
  };
}

// Coleção do membro. Lista detalhada vazia sem playerStats é ausência de
// dado (não coleção zero); a contagem prefere playerStats.brawlerCount.
// detailedComplete/trophyComplete só quando a lista detalhada cobre a
// contagem inteira, com nome (sem repetir, ignorando maiúsculas) e, para
// troféus, valor numérico em todos.
function collectionOf(member) {
  const list = Array.isArray(member.brawlers) ? member.brawlers : null;
  const statsCount = num(member.playerStats?.brawlerCount);
  const count = statsCount ?? (list && list.length ? list.length : null);
  if (count === null) return null;
  let gadgets = 0, starPowers = 0, gears = 0, powerSum = 0, powerCount = 0;
  const seenNames = new Set();
  let namesOk = list !== null;
  let trophiesOk = list !== null;
  for (const b of list || []) {
    gadgets += Array.isArray(b?.gadgets) ? b.gadgets.length : 0;
    starPowers += Array.isArray(b?.starPowers) ? b.starPowers.length : 0;
    gears += Array.isArray(b?.gears) ? b.gears.length : 0;
    const power = num(b?.power);
    if (power !== null) { powerSum += power; powerCount += 1; }
    const name = cleanName(b?.name, 80);
    if (!name || seenNames.has(name.toLowerCase())) namesOk = false;
    else seenNames.add(name.toLowerCase());
    if (!name || num(b?.trophies) === null) trophiesOk = false;
  }
  const coversCount = list !== null && list.length === count;
  return {
    count, gadgets, starPowers, gears, powerSum, powerCount,
    detailedComplete: coversCount && namesOk,
    trophyComplete: coversCount && namesOk && trophiesOk,
  };
}

// Evolução de troféus numa janela de dias: valor atual menos o último
// ponto guardado até o começo da janela. Sem ponto anterior, usa o
// primeiro ponto dentro da janela e marca base parcial (inclusive quando
// a evolução parcial é exatamente zero — zero medido não é ausência).
// Sem base, null. Ponto no futuro não é base de nada.
function evolutionOf(member, startKey, todayKey, now) {
  const current = num(member.currentTrophies);
  if (current === null) return null;
  const points = (Array.isArray(member.trophyHistory) ? member.trophyHistory : [])
    .map((p) => ({ trophies: num(p?.trophies), at: parseBattleTime(p?.capturedAt) }))
    .filter((p) => p.trophies !== null && p.at && p.at <= now)
    .sort((a, b) => a.at - b.at);
  if (!points.length) return null;
  const before = points.filter((p) => analyticsDayKey(p.at) < startKey);
  if (before.length) return { value: current - before.at(-1).trophies, partialBase: false };
  const inside = points.filter((p) => analyticsDayKey(p.at) >= startKey && analyticsDayKey(p.at) <= todayKey);
  if (inside.length) return { value: current - inside[0].trophies, partialBase: true };
  return null;
}

export function buildHouseAnalytics(members, options = {}) {
  const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
  const period = ['7', '30', 'all'].includes(String(options.period)) ? String(options.period) : '7';
  const todayKey = analyticsDayKey(now);
  // População pública: ACTIVE, não oculto, perfil público. Id repetido
  // conta uma vez só.
  const seenMemberIds = new Set();
  const active = (Array.isArray(members) ? members : []).filter((m) => {
    if (!m || m.id === null || m.id === undefined || m.id === '') return false;
    if (m.status !== 'ACTIVE' || m.hiddenAt) return false;
    if (m.publicProfileSettings && m.publicProfileSettings.public === false) return false;
    if (seenMemberIds.has(m.id)) return false;
    seenMemberIds.add(m.id);
    return true;
  });

  // Catálogo de Brawlers sem duplicar por maiúsculas/minúsculas: a
  // primeira grafia é a oficial e variantes em partida/acumulado caem nela.
  const catalogNames = [];
  const catalogByLower = new Map();
  for (const entry of Array.isArray(options.brawlerCatalog) ? options.brawlerCatalog : []) {
    const name = cleanName(typeof entry === 'string' ? entry : entry?.name, 80);
    if (name && !catalogByLower.has(name.toLowerCase())) {
      catalogByLower.set(name.toLowerCase(), name);
      catalogNames.push(name);
    }
  }
  // Canoniza nomes de Brawler: catálogo manda na grafia; fora do catálogo,
  // a primeira grafia vista manda e variantes de caixa fundem nela.
  const makeBrawlerCanonicalizer = () => {
    const byLower = new Map(catalogByLower);
    return (name) => {
      if (!name) return null;
      const key = name.toLowerCase();
      if (!byLower.has(key)) byLower.set(key, name);
      return byLower.get(key);
    };
  };

  // Participações com horário válido e já jogadas, com o dia da House.
  const participations = [];
  let excludedNoTime = 0;
  let excludedFuture = 0;
  for (const member of active) {
    for (const battle of Array.isArray(member.battleHistory) ? member.battleHistory : []) {
      const at = parseBattleTime(battle?.battleTime);
      if (!at) { excludedNoTime += 1; continue; }
      if (at > now) { excludedFuture += 1; continue; }
      participations.push({
        memberId: member.id,
        at,
        day: analyticsDayKey(at),
        hour: Number(hourFmt.format(at)) % 24,
        weekday: weekdayFmt.format(at),
        mode: cleanName(battle.mode, 50) || null,
        type: cleanName(battle.type, 50) || null,
        map: cleanName(battle.map, 80) || null,
        brawlerName: cleanName(battle.brawlerName, 80) || null,
        kind: resultKind(battle.result),
        rank: num(battle.rank),
        trophyChange: num(battle.trophyChange),
      });
    }
  }

  const earliestDay = participations.length ? participations.reduce((min, p) => (p.day < min ? p.day : min), participations[0].day) : todayKey;
  const startKey = period === 'all' ? earliestDay : shiftDayKey(todayKey, -(Number(period) - 1));
  const inPeriod = participations.filter((p) => p.day >= startKey && p.day <= todayKey);
  const weekStartKey = shiftDayKey(todayKey, -6);
  const inWeek = participations.filter((p) => p.day >= weekStartKey && p.day <= todayKey);
  const groupByMember = (rows) => {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.memberId)) map.set(row.memberId, []);
      map.get(row.memberId).push(row);
    }
    return map;
  };
  const periodByMember = groupByMember(inPeriod);
  const weekByMember = groupByMember(inWeek);

  // Partidas únicas do grupo (dedupe) dentro do período. Só funde
  // participações de membros diferentes com modo, mapa e resultado
  // informados; faltando campo, a chave leva o membro e nada funde.
  const uniqueBattles = new Map();
  for (const p of inPeriod) {
    const canShare = Boolean(p.mode && p.map && p.kind !== 'unknown');
    const key = JSON.stringify(canShare
      ? [p.at.getTime(), p.mode, p.type, p.map, p.kind, p.rank]
      : [p.at.getTime(), p.mode, p.type, p.map, p.kind, p.rank, p.memberId ?? null]);
    if (!uniqueBattles.has(key)) uniqueBattles.set(key, { ...p, memberIds: new Set([p.memberId]) });
    else uniqueBattles.get(key).memberIds.add(p.memberId);
  }
  const unique = [...uniqueBattles.values()];

  // Grupo inteiro. Saldo do grupo é a soma do que veio (missing ao lado).
  const groupTally = emptyTally();
  for (const battle of unique) addResult(groupTally, battle.kind);
  for (const p of inPeriod) addTrophyChange(groupTally, p.trophyChange);
  const group = {
    ...finishTally(groupTally, { netComplete: false }),
    participations: inPeriod.length,
    sharedBattles: unique.filter((b) => b.memberIds.size > 1).length,
    activeMembers: new Set(inPeriod.map((p) => p.memberId)).size,
    totalMembers: active.length,
  };

  // Recortes por nome, fundindo variantes de maiúsculas/minúsculas.
  // trophySummed só onde a variação de cada participação entra na soma
  // (Brawlers); modos/mapas/ritmo contam partidas e ganham null.
  const bucketize = (rows, keyOf, { trophySummed = false } = {}) => {
    const map = new Map();
    for (const row of rows) {
      const name = keyOf(row);
      if (!name) continue;
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { name, tally: emptyTally() });
      const bucket = map.get(key);
      addResult(bucket.tally, row.kind);
      if (trophySummed) addTrophyChange(bucket.tally, row.trophyChange);
    }
    return [...map.values()]
      .map(({ name, tally }) => ({ name, ...finishTally(tally, { trophySummed }) }))
      .sort((a, b) => b.battles - a.battles || a.name.localeCompare(b.name, 'pt-BR'));
  };
  const modes = bucketize(unique, (b) => b.mode);
  const maps = bucketize(unique, (b) => b.map);
  // 7.7.3 — Brawlers em partida: TODOS os Brawlers do catálogo, sem corte.
  // Quem jogou no período vem ordenado; quem não jogou aparece no fim com
  // 0 partidas e marcação honesta, sem sumir. Brawler visto em partida mas
  // fora do catálogo continua na lista (dado real não é descartado), e
  // variante de caixa do catálogo não cria linha nova nem passa do total.
  const canonicalPeriodBrawler = makeBrawlerCanonicalizer();
  const usedByName = new Map(bucketize(inPeriod, (p) => canonicalPeriodBrawler(p.brawlerName), { trophySummed: true })
    .map((r) => [r.name, r]));
  const brawlersUsed = [...new Set([...catalogNames, ...usedByName.keys()])]
    .map((name) => usedByName.get(name) || { name, ...finishTally(emptyTally(), { trophySummed: true }) })
    .map((row) => ({ ...row, note: row.battles > 0 ? null : 'sem partidas no período' }))
    .sort((a, b) => b.battles - a.battles || b.decided - a.decided || a.name.localeCompare(b.name, 'pt-BR'));
  {
    let lastBattles = null; let lastPosition = 0;
    brawlersUsed.forEach((row, index) => {
      if (lastBattles === null || row.battles !== lastBattles) { lastPosition = index + 1; lastBattles = row.battles; }
      row.position = row.battles > 0 ? lastPosition : null;
    });
  }
  const strongWeak = (rows) => {
    const eligible = rows.filter((r) => r.decided >= 5);
    if (!eligible.length) return { strong: null, weak: null, minDecided: 5, note: 'sem amostra mínima de 5 partidas decididas' };
    const sorted = [...eligible].sort((a, b) => b.winRate - a.winRate || b.decided - a.decided);
    if (sorted.length === 1) {
      return { strong: sorted[0], weak: null, minDecided: 5, note: 'só um elegível: sem fraco para comparar' };
    }
    if (sorted[0].winRate === sorted.at(-1).winRate) {
      return { strong: sorted[0], weak: null, minDecided: 5, note: 'empate total de taxa: sem fraco' };
    }
    return { strong: sorted[0], weak: sorted.at(-1), minDecided: 5, note: null };
  };

  // Ritmo: dias da semana e horários das participações.
  const byWeekday = bucketize(inPeriod, (p) => p.weekday);
  const byHour = bucketize(inPeriod, (p) => `${String(p.hour).padStart(2, '0')}h`);
  // Mapa de calor do ritmo: dia da semana × faixa de horário (participações
  // observadas no período). Só deriva do que já foi guardado; sem escrita.
  const weekdayOrder = ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'];
  const hourBlocks = [
    { label: '0h–5h', from: 0, to: 5 },
    { label: '6h–11h', from: 6, to: 11 },
    { label: '12h–17h', from: 12, to: 17 },
    { label: '18h–23h', from: 18, to: 23 },
  ];
  const heatmap = {
    blocks: hourBlocks.map((b) => b.label),
    rows: weekdayOrder.map((weekday) => ({ weekday, cells: hourBlocks.map(() => 0) })),
  };
  const heatRowByWeekday = new Map(heatmap.rows.map((r) => [r.weekday, r]));
  for (const p of inPeriod) {
    const row = heatRowByWeekday.get(p.weekday);
    const block = hourBlocks.findIndex((b) => p.hour >= b.from && p.hour <= b.to);
    if (row && block >= 0) row.cells[block] += 1;
  }
  heatmap.max = Math.max(0, ...heatmap.rows.flatMap((r) => r.cells));
  const rhythm = {
    peakWeekday: byWeekday[0] || null,
    peakHour: byHour[0] || null,
    byWeekday,
    byHour: [...byHour].sort((a, b) => a.name.localeCompare(b.name)),
    heatmap,
  };

  // Força da coleção (perfil atual guardado, não depende do período).
  // Acessórios/poderes/equipamentos só somam com a coleção detalhada
  // completa de quem tem dado; senão null, nunca soma parcial disfarçada.
  const collections = active.map(collectionOf).filter(Boolean);
  const detailedCollections = collections.filter((c) => c.detailedComplete);
  const collection = collections.length ? {
    membersWithData: collections.length,
    membersWithDetailedCollection: detailedCollections.length,
    totalMembers: active.length,
    averageBrawlers: Math.round((collections.reduce((s, c) => s + c.count, 0) / collections.length) * 10) / 10,
    totalBrawlers: collections.reduce((s, c) => s + c.count, 0),
    gadgets: detailedCollections.length === collections.length
      ? collections.reduce((s, c) => s + c.gadgets, 0) : null,
    starPowers: detailedCollections.length === collections.length
      ? collections.reduce((s, c) => s + c.starPowers, 0) : null,
    gears: detailedCollections.length === collections.length
      ? collections.reduce((s, c) => s + c.gears, 0) : null,
    averagePower: (() => {
      if (detailedCollections.length !== collections.length) return null;
      const sum = collections.reduce((s, c) => s + c.powerSum, 0);
      const count = collections.reduce((s, c) => s + c.powerCount, 0);
      const owned = collections.reduce((s, c) => s + c.count, 0);
      return count && count === owned ? Math.round((sum / count) * 10) / 10 : null;
    })(),
  } : null;

  // Dia a dia: 00:00–23:59 em America/Belem, pelo horário da partida.
  // Agrupado numa passada só (período longo não vira dias × partidas).
  const groupByDay = (rows) => {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.day)) map.set(row.day, []);
      map.get(row.day).push(row);
    }
    return map;
  };
  const uniqueByDay = groupByDay(unique);
  const partsByDay = groupByDay(inPeriod);
  const days = dayRange(startKey, todayKey).map((day) => {
    const dayUnique = uniqueByDay.get(day) || [];
    const dayParts = partsByDay.get(day) || [];
    const tally = emptyTally();
    for (const battle of dayUnique) addResult(tally, battle.kind);
    for (const p of dayParts) addTrophyChange(tally, p.trophyChange);
    return {
      day,
      isToday: day === todayKey,
      ...finishTally(tally, { netComplete: false }),
      participations: dayParts.length,
      activeMembers: new Set(dayParts.map((p) => p.memberId)).size,
    };
  });
  const daysWithBattles = days.filter((d) => d.battles > 0);
  let positiveStreak = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (days[i].net > 0) positiveStreak += 1;
    else if (days[i].isToday && days[i].battles === 0) continue;
    else break;
  }
  const daily = {
    days,
    bestDay: daysWithBattles.length ? [...daysWithBattles].sort((a, b) => b.net - a.net)[0] : null,
    worstDay: daysWithBattles.length ? [...daysWithBattles].sort((a, b) => a.net - b.net)[0] : null,
    positiveStreak,
  };

  // Estatísticas por membro no período + janelas fixas dos rankings.
  const canonicalMemberBrawler = makeBrawlerCanonicalizer();
  const memberRows = active.map((member) => {
    const rows = periodByMember.get(member.id) || [];
    const tally = emptyTally();
    for (const p of rows) {
      addResult(tally, p.kind);
      addTrophyChange(tally, p.trophyChange);
    }
    const weekRows = weekByMember.get(member.id) || [];
    const weekMissing = weekRows.filter((p) => p.trophyChange === null).length;
    const memberModes = bucketize(rows, (p) => p.mode);
    const memberBrawlers = bucketize(rows, (p) => canonicalMemberBrawler(p.brawlerName), { trophySummed: true });
    const strongMode = memberModes.filter((m) => m.decided >= 3).sort((a, b) => b.winRate - a.winRate || b.decided - a.decided)[0] || null;
    const coll = collectionOf(member);
    return {
      id: member.id,
      displayName: cleanName(member.displayName) || 'Membro',
      representedBrawlerName: cleanName(member.representedBrawlerName, 80) || null,
      currentTrophies: num(member.currentTrophies),
      baselineTrophies: num(member.baselineTrophies),
      evolutionSinceEntry: (num(member.currentTrophies) !== null && num(member.baselineTrophies) !== null)
        ? num(member.currentTrophies) - num(member.baselineTrophies) : null,
      highestTrophies: num(member.playerStats?.highestTrophies),
      experienceLevel: num(member.playerStats?.experienceLevel),
      officialVictories: ['victories3v3', 'victoriesSolo', 'victoriesDuo'].every((k) => num(member.playerStats?.[k]) !== null)
        ? ['victories3v3', 'victoriesSolo', 'victoriesDuo'].reduce((s, k) => s + num(member.playerStats[k]), 0) : null,
      // net null quando falta variação: saldo incompleto não é número.
      ...finishTally(tally),
      activeDays: new Set(rows.map((p) => p.day)).size,
      topMode: memberModes[0] || null,
      strongMode,
      topBrawler: memberBrawlers[0] || null,
      collectionCount: coll ? coll.count : null,
      collectionPower: coll && coll.detailedComplete && coll.powerCount === coll.count && coll.count > 0
        ? Math.round((coll.powerSum / coll.powerCount) * 10) / 10 : null,
      evolution7: evolutionOf(member, shiftDayKey(todayKey, -6), todayKey, now),
      evolution30: evolutionOf(member, shiftDayKey(todayKey, -29), todayKey, now),
      evolutionPeriod: evolutionOf(member, startKey, todayKey, now),
      weekNet: weekRows.length && weekMissing === 0
        ? weekRows.reduce((s, p) => s + p.trophyChange, 0) : null,
      weekBattles: weekRows.length,
      weekMissingTrophyChange: weekMissing,
    };
  });

  // 7.7.3 — Rankings com TODOS os membros da população pública, sem corte
  // top 10. Quem tem dado suficiente entra ordenado pelo valor (empate =
  // mesma posição, desempate de exibição por partidas e nome). Quem não
  // tem dado suficiente NÃO some: vai para o fim, sem posição, com a
  // marcação honesta do motivo (note). Nenhum valor é inventado; valor
  // real medido (0 partidas) pode ficar visível mesmo sem posição.
  const rankBy = (valueOf, eligible = () => true, noteOf = () => 'sem dados suficientes', {
    keepValueWhenUnranked = false, rankedNoteOf = () => null,
  } = {}) => {
    const entries = memberRows.map((row) => {
      const raw = valueOf(row);
      const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
      const ranked = eligible(row) && value !== null;
      return {
        id: row.id, displayName: row.displayName, representedBrawlerName: row.representedBrawlerName,
        value: ranked || keepValueWhenUnranked ? value : null, ranked,
        note: ranked ? rankedNoteOf(row, value) : noteOf(row, value),
        position: null,
        battles: row.battles, wins: row.wins, losses: row.losses, decided: row.decided,
        winRate: row.winRate, partialBase: Boolean(row._partialBase),
      };
    });
    entries.sort((a, b) => (b.ranked - a.ranked)
      || (a.ranked && b.ranked ? (b.value - a.value || b.battles - a.battles) : 0)
      || a.displayName.localeCompare(b.displayName, 'pt-BR'));
    let lastValue = null; let lastPosition = 0;
    entries.forEach((entry, index) => {
      if (!entry.ranked) return;
      if (lastValue === null || entry.value !== lastValue) { lastPosition = index + 1; lastValue = entry.value; }
      entry.position = lastPosition;
    });
    return entries;
  };
  const rankings = {
    trophies: rankBy((r) => r.currentTrophies, () => true, () => 'sem troféus sincronizados'),
    evolution7: rankBy((r) => r.evolution7?.value ?? null, () => true, () => 'sem base de troféus nos últimos 7 dias'),
    evolution30: rankBy((r) => r.evolution30?.value ?? null, () => true, () => 'sem base de troféus nos últimos 30 dias'),
    winRate: rankBy((r) => r.winRate, (r) => r.decided >= WIN_RATE_MIN_DECIDED,
      (r) => (r.decided > 0
        ? `amostra insuficiente (${r.wins} de ${r.decided} decididas, mínimo ${WIN_RATE_MIN_DECIDED})`
        : 'sem partidas decididas no período')),
    // 0 partidas é dado real, mas não ganha posição: fica no fim, marcado.
    mostPlayed: rankBy((r) => r.battles, (r) => r.battles > 0,
      () => 'sem partidas no período', { keepValueWhenUnranked: true }),
    collection: rankBy((r) => r.collectionCount, () => true, () => 'sem coleção sincronizada'),
    weekGain: rankBy((r) => r.weekNet, (r) => r.weekBattles > 0,
      (r) => (r.weekBattles > 0
        ? 'saldo da semana incompleto: variação de troféus faltante'
        : 'sem partidas na semana')),
    // 7.7.4: quem mais perdeu troféu — perda BRUTA no período (soma só
    // das perdas, sem compensar com ganhos). Todos, sem corte; quem não
    // perdeu ou não jogou vai ao fim marcado, sem posição. Com variação
    // faltante, a nota diz que a perda registrada pode ser só parte.
    mostLost: rankBy((r) => r.lost, (r) => r.lost > 0,
      (r) => {
        if (!r.battles) return 'sem partidas no período';
        if (r.missingTrophyChange > 0) return 'sem perda registrada, mas há variação de troféus faltante no período';
        return 'não perdeu troféus no período';
      },
      {
        rankedNoteOf: (r) => (r.missingTrophyChange > 0
          ? 'perda mínima registrada: há variação de troféus faltante no período' : null),
      }),
    evolutionSinceEntry: rankBy((r) => r.evolutionSinceEntry, () => true, () => 'sem base de entrada registrada'),
    winRateMinDecided: WIN_RATE_MIN_DECIDED,
    totalMembers: active.length,
  };
  // Marca base parcial nos rankings de evolução sem expor dado privado.
  for (const [key, field] of [['evolution7', 'evolution7'], ['evolution30', 'evolution30']]) {
    for (const entry of rankings[key]) {
      entry.partialBase = Boolean(memberRows.find((r) => r.id === entry.id)?.[field]?.partialBase);
    }
  }

  // Duelo de perfil no mesmo período.
  let duel = null;
  const [aId, bId] = [options.duelA, options.duelB];
  if (aId && bId && aId !== bId) {
    const a = memberRows.find((r) => r.id === aId);
    const b = memberRows.find((r) => r.id === bId);
    if (a && b) {
      const category = (id, label, aValue, bValue, format = 'number', note = null) => {
        let winner = null;
        if (aValue !== null && aValue !== undefined && bValue !== null && bValue !== undefined) {
          winner = aValue > bValue ? 'a' : bValue > aValue ? 'b' : 'tie';
        }
        return { id, label, aValue: aValue ?? null, bValue: bValue ?? null, winner, format, note };
      };
      const rateValue = (row) => (row.decided >= DUEL_RATE_MIN_DECIDED ? row.winRate : null);
      const categories = [
        category('trophies', 'Troféus atuais', a.currentTrophies, b.currentTrophies),
        category('evolution', 'Evolução no período', a.evolutionPeriod?.value ?? null, b.evolutionPeriod?.value ?? null, 'signed',
          (a.evolutionPeriod?.partialBase || b.evolutionPeriod?.partialBase) ? 'base parcial' : null),
        // Saldo null de qualquer lado (variação faltante) = sem vencedor.
        category('net', 'Saldo de troféus nas partidas observadas', a.battles ? a.net : null, b.battles ? b.net : null, 'signed',
          (a.missingTrophyChange > 0 || b.missingTrophyChange > 0)
            ? 'variação de troféus faltante no período: saldo incompleto' : null),
        category('wins', 'Vitórias observadas', a.battles ? a.wins : null, b.battles ? b.wins : null),
        category('winRate', `Taxa de vitória (mínimo de ${DUEL_RATE_MIN_DECIDED} partidas decididas)`, rateValue(a), rateValue(b), 'percent',
          `${a.wins} de ${a.decided} × ${b.wins} de ${b.decided}`),
        category('strongMode', 'Modo forte (taxa de vitória)', a.strongMode?.winRate ?? null, b.strongMode?.winRate ?? null, 'percent',
          [a.strongMode?.name, b.strongMode?.name].filter(Boolean).join(' × ') || null),
        category('topBrawler', 'Brawler mais usado (partidas)', a.topBrawler?.battles ?? null, b.topBrawler?.battles ?? null, 'number',
          [a.topBrawler?.name, b.topBrawler?.name].filter(Boolean).join(' × ') || null),
        category('collection', 'Coleção (Brawlers)', a.collectionCount, b.collectionCount),
        category('evolutionSinceEntry', 'Evolução desde a entrada na House', a.evolutionSinceEntry, b.evolutionSinceEntry, 'signed'),
        category('highest', 'Recorde de troféus do perfil', a.highestTrophies, b.highestTrophies),
        category('officialVictories', 'Vitórias oficiais (3x3 + Solo + Duo)', a.officialVictories, b.officialVictories),
        category('experience', 'Nível de experiência', a.experienceLevel, b.experienceLevel),
      ];
      duel = {
        a: { id: a.id, displayName: a.displayName, representedBrawlerName: a.representedBrawlerName, battles: a.battles },
        b: { id: b.id, displayName: b.displayName, representedBrawlerName: b.representedBrawlerName, battles: b.battles },
        categories,
        scoreA: categories.filter((c) => c.winner === 'a').length,
        scoreB: categories.filter((c) => c.winner === 'b').length,
        ties: categories.filter((c) => c.winner === 'tie').length,
      };
    }
  }

  // 7.7.1 Totais da House: indicadores que viviam em Estatísticas.
  // Regra de precisão: soma "da House inteira" só aparece com cobertura
  // completa; faltando perfil, o valor é null (nunca zero falso) e a
  // cobertura vai junto para a tela mostrar "x/y perfis".
  const sumComplete = (values) => (active.length && values.length === active.length && values.every((v) => v !== null)
    ? values.reduce((s, v) => s + v, 0) : null);
  const trophyValues = active.map((m) => num(m.currentTrophies));
  const validTrophies = trophyValues.filter((v) => v !== null);
  const victorySum = (key) => sumComplete(active.map((m) => num(m.playerStats?.[key])));
  const xpValues = active.map((m) => num(m.playerStats?.experienceLevel));
  const highestValues = active.map((m) => num(m.playerStats?.highestTrophies));
  const collectionCounts = active.map((m) => collectionOf(m)?.count ?? null);

  // Acumulado desde a coleta derivado das participações do arquivo
  // (todas, fora do período escolhido), nunca de battleUsage: total,
  // vitórias/derrotas/empates, uso por Brawler e por modo saem das
  // mesmas participações e reconciliam entre si.
  const cumulativeTally = emptyTally();
  const cumulativeBrawlers = new Map();
  const cumulativeModes = new Map();
  const canonicalCumulativeBrawler = makeBrawlerCanonicalizer();
  const cumulativeModeNames = new Map();
  let missingBrawlerName = 0;
  let missingMode = 0;
  for (const p of participations) {
    addResult(cumulativeTally, p.kind);
    addTrophyChange(cumulativeTally, p.trophyChange);
    const brawler = canonicalCumulativeBrawler(p.brawlerName);
    if (brawler) cumulativeBrawlers.set(brawler, (cumulativeBrawlers.get(brawler) || 0) + 1);
    else missingBrawlerName += 1;
    if (p.mode) {
      const key = p.mode.toLowerCase();
      if (!cumulativeModeNames.has(key)) cumulativeModeNames.set(key, p.mode);
      const mode = cumulativeModeNames.get(key);
      cumulativeModes.set(mode, (cumulativeModes.get(mode) || 0) + 1);
    } else missingMode += 1;
  }
  const cumulativeMembers = new Set(participations.map((p) => p.memberId)).size;
  const sortedCounts = (map, key) => [...map.entries()].map(([name, count]) => ({ name, [key]: count }))
    .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'pt-BR'));
  const completeCatalogCounts = (map, key, zeroNote) => {
    const names = [...new Set([...catalogNames, ...map.keys()])];
    return names
      .map((name) => ({ name, [key]: map.get(name) || 0, note: (map.get(name) || 0) > 0 ? null : zeroNote }))
      .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'pt-BR'));
  };
  // Soma de troféus por Brawler só com a coleção detalhada completa de
  // TODOS: contagem de perfil sem lista detalhada não sustenta a soma.
  const memberCollections = active.map(collectionOf);
  const trophyCompleteMembers = memberCollections.filter((c) => c?.trophyComplete).length;
  const completeBrawlerCoverage = active.length > 0 && trophyCompleteMembers === active.length;
  const trophyTotalsMap = new Map();
  if (completeBrawlerCoverage) {
    const canonicalTrophyBrawler = makeBrawlerCanonicalizer();
    for (const m of active) for (const b of m.brawlers) {
      const name = canonicalTrophyBrawler(cleanName(b?.name, 80));
      trophyTotalsMap.set(name, (trophyTotalsMap.get(name) || 0) + num(b.trophies));
    }
  }
  const mostUsed = sortedCounts(cumulativeBrawlers, 'count')[0] || null;
  const mostTrophy = completeBrawlerCoverage ? (sortedCounts(trophyTotalsMap, 'trophies')[0] || null) : null;
  const houseTotals = {
    totalMembers: active.length,
    totalTrophies: sumComplete(trophyValues),
    validTrophyProfiles: validTrophies.length,
    averageTrophies: validTrophies.length ? Math.round(validTrophies.reduce((s, v) => s + v, 0) / validTrophies.length) : null,
    // Recorde só com highestTrophies de todos; troféu atual não substitui.
    highestProfileTrophies: (active.length && highestValues.every((v) => v !== null))
      ? Math.max(...highestValues) : null,
    officialVictories: {
      total: sumComplete(active.map((m) => ['victories3v3', 'victoriesSolo', 'victoriesDuo'].every((k) => num(m.playerStats?.[k]) !== null)
        ? ['victories3v3', 'victoriesSolo', 'victoriesDuo'].reduce((s, k) => s + num(m.playerStats[k]), 0) : null)),
      victories3v3: victorySum('victories3v3'),
      victoriesSolo: victorySum('victoriesSolo'),
      victoriesDuo: victorySum('victoriesDuo'),
      profilesComplete: active.filter((m) => ['victories3v3', 'victoriesSolo', 'victoriesDuo'].every((k) => num(m.playerStats?.[k]) !== null)).length,
    },
    averageExperienceLevel: (active.length && xpValues.every((v) => v !== null))
      ? Math.round(xpValues.reduce((s, v) => s + v, 0) / active.length) : null,
    totalBrawlersOwned: sumComplete(collectionCounts),
    profileCoverage: active.filter((m) => m.playerStats && typeof m.playerStats === 'object'
      && Object.values(m.playerStats).some((v) => num(v) !== null)).length,
    detailedCollectionProfiles: trophyCompleteMembers,
    detailedCollectionComplete: completeBrawlerCoverage,
    cumulativeObserved: {
      totalObserved: participations.length,
      participations: participations.length,
      wins: cumulativeTally.wins,
      losses: cumulativeTally.losses,
      draws: cumulativeTally.draws,
      placements: cumulativeTally.placements,
      unknown: cumulativeTally.unknown,
      gained: cumulativeTally.gained,
      lost: cumulativeTally.lost,
      missingTrophyChange: cumulativeTally.missingTrophyChange,
      missingBrawlerName,
      missingMode,
      membersWithUsage: cumulativeMembers,
      membersWithParticipations: cumulativeMembers,
      decided: cumulativeTally.wins + cumulativeTally.losses,
      winRate: rate(cumulativeTally.wins, cumulativeTally.wins + cumulativeTally.losses),
    },
    mostUsedCumulative: mostUsed && mostUsed.count > 0 ? mostUsed : null,
    // 7.7.3: sem corte de 10 — todos os Brawlers do catálogo, com 0 e
    // marcação honesta para quem não tem registro; modos, todos os observados.
    usageCumulative: completeCatalogCounts(cumulativeBrawlers, 'count', 'sem partidas observadas desde a coleta'),
    modesCumulative: sortedCounts(cumulativeModes, 'count'),
    trophyTotals: completeBrawlerCoverage ? completeCatalogCounts(trophyTotalsMap, 'trophies', 'sem troféus registrados na House') : [],
    mostTrophyBrawler: mostTrophy && mostTrophy.trophies > 0 ? mostTrophy : null,
  };

  const partialMembers = active.filter((m) => m.apiSyncStatus && m.apiSyncStatus !== 'OK').length;
  return {
    period,
    timeZone: ANALYTICS_TIME_ZONE,
    generatedAt: now.toISOString(),
    range: { startDay: startKey, endDay: todayKey, today: todayKey },
    sample: {
      uniqueBattles: unique.length,
      participations: inPeriod.length,
      activeMembers: group.activeMembers,
      totalMembers: active.length,
      excludedNoTime,
      excludedFuture,
      missingTrophyChange: group.missingTrophyChange,
      partialMembers,
      retainedBattlesPerMember: null,
      archive: options.archive && typeof options.archive === 'object' ? {
        totalBattles: Number(options.archive.totalBattles) || 0,
        members: Number(options.archive.members) || 0,
        firstBattleAt: options.archive.firstBattleAt || null,
        lastBattleAt: options.archive.lastBattleAt || null,
      } : null,
    },
    group,
    modes,
    maps,
    brawlersUsed,
    brawlerCatalogTotal: catalogNames.length,
    modeStrength: strongWeak(modes),
    mapStrength: strongWeak(maps),
    rhythm,
    collection,
    houseTotals,
    daily,
    rankings,
    duel,
    members: memberRows.map((r) => ({ id: r.id, displayName: r.displayName, representedBrawlerName: r.representedBrawlerName, currentTrophies: r.currentTrophies, battles: r.battles })),
    warnings: [
      'Partidas observadas pelo site a partir das batalhas recentes da API oficial; não é o histórico da vida inteira da conta.',
      'O site guarda todas as partidas que a sincronização observa, sem limite por membro; o passado anterior ao começo da coleta a API oficial não entrega.',
      ...(partialMembers ? [`${partialMembers} membro(s) com sincronização parcial ou pendente; o que não veio ficou fora da conta.`] : []),
      ...(excludedNoTime ? [`${excludedNoTime} batalha(s) guardada(s) sem horário válido ficaram fora do período.`] : []),
      ...(excludedFuture ? [`${excludedFuture} batalha(s) com horário no futuro ficaram fora da conta.`] : []),
      ...(group.missingTrophyChange ? [`${group.missingTrophyChange} participação(ões) sem variação de troféus informada; ganhou/perdeu soma só o que veio.`] : []),
    ],
  };
}
