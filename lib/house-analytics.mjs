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
// - O histórico guardado não traz a lista de companheiros da partida.
//   A mesma partida jogada por 2+ membros da House é deduplicada no total
//   do grupo pela chave: instante + modo + tipo + mapa + resultado +
//   colocação. Limite: duas partidas diferentes no mesmo segundo, modo,
//   mapa e resultado seriam fundidas; adversários da House na mesma
//   partida contam separados porque o resultado difere; em Combate,
//   colocações diferentes contam como participações diferentes.
// - Troféus ganhos/perdidos somam a variação de cada membro (cada um
//   ganha/perde os seus), mesmo quando a partida é uma só no total.
// - Dia calculado das 00:00 às 23:59 em America/Belem (fuso que o site
//   já usa para ritmo de batalhas), pelo horário em que a partida foi
//   jogada, mesmo se conferida depois da meia-noite.

export const ANALYTICS_TIME_ZONE = 'America/Belem';
export const WIN_RATE_MIN_DECIDED = 10;
export const DUEL_RATE_MIN_DECIDED = 5;

const num = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const cleanName = (v, max = 60) => String(v ?? '').replace(/<\/?c\d*>/gi, '').replace(/�/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

export function parseBattleTime(value) {
  if (!value) return null;
  const raw = String(value);
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d{1,3}))?Z$/);
  const date = compact
    ? new Date(`${compact[1]}-${compact[2]}-${compact[3]}T${compact[4]}:${compact[5]}:${compact[6]}.${String(compact[7] || '000').padEnd(3, '0')}Z`)
    : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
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

function dayRange(startKey, endKey) {
  const days = [];
  let cursor = startKey;
  while (cursor <= endKey && days.length < 400) {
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
function finishTally(tally) {
  const decided = tally.wins + tally.losses;
  return { ...tally, decided, winRate: rate(tally.wins, decided), net: tally.gained - tally.lost };
}

function collectionOf(member) {
  const brawlers = Array.isArray(member.brawlers) ? member.brawlers : null;
  const count = brawlers ? brawlers.length : num(member.playerStats?.brawlerCount);
  if (count === null) return null;
  let gadgets = 0, starPowers = 0, gears = 0, powerSum = 0, powerCount = 0;
  for (const b of brawlers || []) {
    gadgets += Array.isArray(b.gadgets) ? b.gadgets.length : 0;
    starPowers += Array.isArray(b.starPowers) ? b.starPowers.length : 0;
    gears += Array.isArray(b.gears) ? b.gears.length : 0;
    const power = num(b.power);
    if (power !== null) { powerSum += power; powerCount += 1; }
  }
  return { count, gadgets, starPowers, gears, powerSum, powerCount };
}

// Evolução de troféus numa janela de dias: valor atual menos o último
// ponto guardado até o começo da janela. Sem ponto anterior, usa o
// primeiro ponto dentro da janela e marca base parcial. Sem base, null.
function evolutionOf(member, startKey, todayKey) {
  const current = num(member.currentTrophies);
  if (current === null) return null;
  const points = (Array.isArray(member.trophyHistory) ? member.trophyHistory : [])
    .map((p) => ({ trophies: num(p.trophies), at: parseBattleTime(p.capturedAt) }))
    .filter((p) => p.trophies !== null && p.at)
    .sort((a, b) => a.at - b.at);
  if (!points.length) return null;
  const before = points.filter((p) => analyticsDayKey(p.at) < startKey);
  if (before.length) return { value: current - before.at(-1).trophies, partialBase: false };
  const inside = points.filter((p) => analyticsDayKey(p.at) >= startKey && analyticsDayKey(p.at) <= todayKey);
  if (inside.length && inside[0].trophies !== current) return { value: current - inside[0].trophies, partialBase: true };
  return null;
}

export function buildHouseAnalytics(members, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const period = ['7', '30', 'all'].includes(String(options.period)) ? String(options.period) : '7';
  const todayKey = analyticsDayKey(now);
  const active = (Array.isArray(members) ? members : []).filter((m) => m && m.status === 'ACTIVE');

  // Participações com horário válido, já com o dia da House calculado.
  const participations = [];
  let excludedNoTime = 0;
  for (const member of active) {
    for (const battle of Array.isArray(member.battleHistory) ? member.battleHistory : []) {
      const at = parseBattleTime(battle.battleTime);
      if (!at) { excludedNoTime += 1; continue; }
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
  const inWindow = (days) => {
    const from = shiftDayKey(todayKey, -(days - 1));
    return participations.filter((p) => p.day >= from && p.day <= todayKey);
  };

  // Partidas únicas do grupo (dedupe) dentro do período.
  const uniqueBattles = new Map();
  for (const p of inPeriod) {
    const key = [p.at.getTime(), p.mode || '', p.type || '', p.map || '', p.kind, p.rank ?? ''].join('|');
    if (!uniqueBattles.has(key)) uniqueBattles.set(key, { ...p, memberIds: new Set([p.memberId]) });
    else uniqueBattles.get(key).memberIds.add(p.memberId);
  }
  const unique = [...uniqueBattles.values()];

  // Grupo inteiro.
  const groupTally = emptyTally();
  for (const battle of unique) addResult(groupTally, battle.kind);
  for (const p of inPeriod) {
    if (p.trophyChange === null) groupTally.missingTrophyChange += 1;
    else if (p.trophyChange > 0) groupTally.gained += p.trophyChange;
    else if (p.trophyChange < 0) groupTally.lost += -p.trophyChange;
  }
  const group = {
    ...finishTally(groupTally),
    participations: inPeriod.length,
    sharedBattles: unique.filter((b) => b.memberIds.size > 1).length,
    activeMembers: new Set(inPeriod.map((p) => p.memberId)).size,
    totalMembers: active.length,
  };

  const bucketize = (rows, keyOf) => {
    const map = new Map();
    for (const row of rows) {
      const name = keyOf(row);
      if (!name) continue;
      if (!map.has(name)) map.set(name, emptyTally());
      addResult(map.get(name), row.kind);
    }
    return [...map.entries()]
      .map(([name, tally]) => ({ name, ...finishTally(tally) }))
      .sort((a, b) => b.battles - a.battles || a.name.localeCompare(b.name, 'pt-BR'));
  };
  const modes = bucketize(unique, (b) => b.mode);
  const maps = bucketize(unique, (b) => b.map);
  // 7.7.3 — Brawlers em partida: TODOS os Brawlers do catálogo, sem corte.
  // Quem jogou no período vem ordenado; quem não jogou aparece no fim com
  // 0 partidas e marcação honesta, sem sumir. Brawler visto em partida mas
  // fora do catálogo continua na lista (dado real não é descartado).
  const catalogNames = [...new Set((Array.isArray(options.brawlerCatalog) ? options.brawlerCatalog : [])
    .map((n) => cleanName(typeof n === 'string' ? n : n?.name, 80)).filter(Boolean))];
  const usedByName = new Map(bucketize(inPeriod, (p) => p.brawlerName).map((r) => [r.name, r]));
  const brawlersUsed = [...new Set([...catalogNames, ...usedByName.keys()])]
    .map((name) => usedByName.get(name) || { name, ...finishTally(emptyTally()) })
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
    if (!eligible.length) return { strong: null, weak: null, minDecided: 5 };
    const sorted = [...eligible].sort((a, b) => b.winRate - a.winRate || b.decided - a.decided);
    return { strong: sorted[0], weak: sorted.at(-1), minDecided: 5 };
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
    rows: weekdayOrder.map((weekday) => ({
      weekday,
      cells: hourBlocks.map((block) => inPeriod.filter(
        (p) => p.weekday === weekday && p.hour >= block.from && p.hour <= block.to,
      ).length),
    })),
  };
  heatmap.max = Math.max(0, ...heatmap.rows.flatMap((r) => r.cells));
  const rhythm = {
    peakWeekday: byWeekday[0] || null,
    peakHour: byHour[0] || null,
    byWeekday,
    byHour: [...byHour].sort((a, b) => a.name.localeCompare(b.name)),
    heatmap,
  };

  // Força da coleção (perfil atual guardado, não depende do período).
  const collections = active.map(collectionOf).filter(Boolean);
  const collection = collections.length ? {
    membersWithData: collections.length,
    totalMembers: active.length,
    averageBrawlers: Math.round((collections.reduce((s, c) => s + c.count, 0) / collections.length) * 10) / 10,
    totalBrawlers: collections.reduce((s, c) => s + c.count, 0),
    gadgets: collections.reduce((s, c) => s + c.gadgets, 0),
    starPowers: collections.reduce((s, c) => s + c.starPowers, 0),
    gears: collections.reduce((s, c) => s + c.gears, 0),
    averagePower: (() => {
      const sum = collections.reduce((s, c) => s + c.powerSum, 0);
      const count = collections.reduce((s, c) => s + c.powerCount, 0);
      return count ? Math.round((sum / count) * 10) / 10 : null;
    })(),
  } : null;

  // Dia a dia: 00:00–23:59 em America/Belem, pelo horário da partida.
  const days = dayRange(startKey, todayKey).map((day) => {
    const dayUnique = unique.filter((b) => b.day === day);
    const dayParts = inPeriod.filter((p) => p.day === day);
    const tally = emptyTally();
    for (const battle of dayUnique) addResult(tally, battle.kind);
    for (const p of dayParts) {
      if (p.trophyChange === null) tally.missingTrophyChange += 1;
      else if (p.trophyChange > 0) tally.gained += p.trophyChange;
      else if (p.trophyChange < 0) tally.lost += -p.trophyChange;
    }
    return {
      day,
      isToday: day === todayKey,
      ...finishTally(tally),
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
  const memberRows = active.map((member) => {
    const rows = inPeriod.filter((p) => p.memberId === member.id);
    const tally = emptyTally();
    for (const p of rows) {
      addResult(tally, p.kind);
      if (p.trophyChange === null) tally.missingTrophyChange += 1;
      else if (p.trophyChange > 0) tally.gained += p.trophyChange;
      else if (p.trophyChange < 0) tally.lost += -p.trophyChange;
    }
    const weekRows = inWindow(7).filter((p) => p.memberId === member.id);
    const weekNet = weekRows.reduce((s, p) => s + (p.trophyChange || 0), 0);
    const memberModes = bucketize(rows, (p) => p.mode);
    const memberBrawlers = bucketize(rows, (p) => p.brawlerName);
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
      ...finishTally(tally),
      activeDays: new Set(rows.map((p) => p.day)).size,
      topMode: memberModes[0] || null,
      strongMode,
      topBrawler: memberBrawlers[0] || null,
      collectionCount: coll ? coll.count : null,
      collectionPower: coll && coll.powerCount ? Math.round((coll.powerSum / coll.powerCount) * 10) / 10 : null,
      evolution7: evolutionOf(member, shiftDayKey(todayKey, -6), todayKey),
      evolution30: evolutionOf(member, shiftDayKey(todayKey, -29), todayKey),
      evolutionPeriod: evolutionOf(member, startKey, todayKey),
      weekNet: weekRows.length ? weekNet : null,
      weekBattles: weekRows.length,
    };
  });

  // 7.7.3 — Rankings com TODOS os membros ativos, sem corte top 10.
  // Quem tem dado suficiente entra ordenado pelo valor (empate = mesma
  // posição, desempate de exibição por partidas e nome). Quem não tem
  // dado suficiente NÃO some: vai para o fim, sem posição, com a marcação
  // honesta do motivo (note). Nenhum valor é inventado.
  const rankBy = (valueOf, eligible = () => true, noteOf = () => 'sem dados suficientes') => {
    const entries = memberRows.map((row) => {
      const raw = valueOf(row);
      const value = raw === undefined ? null : raw;
      const ranked = eligible(row) && value !== null;
      return {
        id: row.id, displayName: row.displayName, representedBrawlerName: row.representedBrawlerName,
        value: ranked ? value : null, ranked,
        note: ranked ? null : noteOf(row, value),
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
    mostPlayed: rankBy((r) => r.battles),
    collection: rankBy((r) => r.collectionCount, () => true, () => 'sem coleção sincronizada'),
    weekGain: rankBy((r) => r.weekNet, (r) => r.weekBattles > 0, () => 'sem partidas na semana'),
    // 7.7.4: quem mais perdeu troféu — perda BRUTA no período (soma só
    // das perdas, sem compensar com ganhos). Todos os ativos, sem corte;
    // quem não perdeu ou não jogou vai ao fim marcado, sem posição.
    mostLost: rankBy((r) => r.lost, (r) => r.lost > 0,
      (r) => (r.battles > 0 ? 'não perdeu troféus no período' : 'sem partidas no período')),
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
        category('net', 'Saldo de troféus nas partidas observadas', a.battles ? a.net : null, b.battles ? b.net : null, 'signed'),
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
  const brawlerCountValues = active.map((m) => num(m.playerStats?.brawlerCount));
  const cumulative = { totalObserved: 0, wins: 0, losses: 0, draws: 0, membersWithUsage: 0 };
  const cumulativeBrawlers = new Map(); const cumulativeModes = new Map();
  for (const m of active) {
    const usage = m.battleUsage;
    if (!usage || typeof usage !== 'object') continue;
    cumulative.membersWithUsage += 1;
    cumulative.totalObserved += num(usage.totalObserved) || 0;
    cumulative.wins += num(usage.wins) || 0;
    cumulative.losses += num(usage.losses) || 0;
    cumulative.draws += num(usage.draws) || 0;
    for (const [name, count] of Object.entries(usage.brawlers || {})) {
      const clean = cleanName(name, 80); if (clean) cumulativeBrawlers.set(clean, (cumulativeBrawlers.get(clean) || 0) + (num(count) || 0));
    }
    for (const [name, count] of Object.entries(usage.modes || {})) {
      const clean = cleanName(name, 50); if (clean) cumulativeModes.set(clean, (cumulativeModes.get(clean) || 0) + (num(count) || 0));
    }
  }
  const sortedCounts = (map, key) => [...map.entries()].map(([name, count]) => ({ name, [key]: count }))
    .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'pt-BR'));
  const completeCatalogCounts = (map, key, zeroNote) => {
    const names = [...new Set([...catalogNames, ...map.keys()])];
    return names
      .map((name) => ({ name, [key]: map.get(name) || 0, note: (map.get(name) || 0) > 0 ? null : zeroNote }))
      .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'pt-BR'));
  };
  const trophyTotalsMap = new Map();
  for (const m of active) for (const b of Array.isArray(m.brawlers) ? m.brawlers : []) {
    const name = cleanName(b?.name, 80); const trophies = num(b?.trophies);
    if (name && trophies !== null) trophyTotalsMap.set(name, (trophyTotalsMap.get(name) || 0) + trophies);
  }
  const completeBrawlerCoverage = active.length > 0 && brawlerCountValues.every((v) => v !== null);
  const houseTotals = {
    totalMembers: active.length,
    totalTrophies: sumComplete(trophyValues),
    validTrophyProfiles: validTrophies.length,
    averageTrophies: validTrophies.length ? Math.round(validTrophies.reduce((s, v) => s + v, 0) / validTrophies.length) : null,
    highestProfileTrophies: (active.length && validTrophies.length === active.length)
      ? Math.max(...active.map((m) => num(m.playerStats?.highestTrophies) ?? num(m.currentTrophies))) : null,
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
    totalBrawlersOwned: sumComplete(brawlerCountValues),
    profileCoverage: active.filter((m) => m.playerStats && typeof m.playerStats === 'object').length,
    cumulativeObserved: { ...cumulative, decided: cumulative.wins + cumulative.losses,
      winRate: rate(cumulative.wins, cumulative.wins + cumulative.losses) },
    mostUsedCumulative: sortedCounts(cumulativeBrawlers, 'count')[0] || null,
    // 7.7.3: sem corte de 10 — todos os Brawlers do catálogo, com 0 e
    // marcação honesta para quem não tem registro; modos, todos os observados.
    usageCumulative: completeCatalogCounts(cumulativeBrawlers, 'count', 'sem partidas observadas desde a coleta'),
    modesCumulative: sortedCounts(cumulativeModes, 'count'),
    trophyTotals: completeBrawlerCoverage ? completeCatalogCounts(trophyTotalsMap, 'trophies', 'sem troféus registrados na House') : [],
    mostTrophyBrawler: completeBrawlerCoverage ? (sortedCounts(trophyTotalsMap, 'trophies')[0] || null) : null,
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
      ...(excludedNoTime ? [`${excludedNoTime} batalha(s) guardada(s) sem horário ficaram fora do período.`] : []),
      ...(group.missingTrophyChange ? [`${group.missingTrophyChange} participação(ões) sem variação de troféus informada; ganhou/perdeu soma só o que veio.`] : []),
    ],
  };
}
