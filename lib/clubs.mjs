const cleanTag = value => String(value ?? '').replace(/^#/, '').replace(/\s+/g, '').toUpperCase();
const finite = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

// Ordenação oficial da lista de integrantes (6.3.0): troféus do maior para o
// menor; quem não tem troféus conhecidos vai para o fim, sem inventar valor.
export function compareClubMembers(a, b) {
  const at = finite(a?.trophies) ? Number(a.trophies) : null;
  const bt = finite(b?.trophies) ? Number(b.trophies) : null;
  if (at !== null && bt !== null && at !== bt) return bt - at;
  if (at === null && bt !== null) return 1;
  if (at !== null && bt === null) return -1;
  return String(a?.name ?? '').localeCompare(String(b?.name ?? ''), 'pt-BR');
}

const cleanText = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);

export function normalizeClubMembers(payload) {
  const rows = Array.isArray(payload) ? payload
    : Array.isArray(payload?.items) ? payload.items
    : Array.isArray(payload?.members) ? payload.members
    : Array.isArray(payload?.list) ? payload.list : [];
  const unique = new Map();
  for (const row of rows) {
    const tag = cleanTag(row?.tag);
    if (!tag) continue;
    const color = typeof row?.nameColor === 'string' ? row.nameColor : row?.nameColor?.name || row?.nameColor?.id || '';
    unique.set(tag, {
      tag,
      name: String(row?.name ?? 'Jogador').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 40),
      trophies: finite(row?.trophies) ? Number(row.trophies) : null,
      role: String(row?.role ?? 'member').slice(0, 24),
      nameColor: String(color).slice(0, 24) || null,
    });
  }
  return [...unique.values()].sort(compareClubMembers);
}

export function normalizeClubProfile(clubPayload, memberPayload, requestedTag) {
  const club = clubPayload?.club || clubPayload?.item || clubPayload;
  if (!club || typeof club !== 'object') throw new Error('A API não retornou os dados do clube.');
  const tag = cleanTag(club.tag || requestedTag);
  if (!tag) throw new Error('A API não retornou a tag do clube.');
  const apiMembers = normalizeClubMembers(memberPayload);
  const members = apiMembers.length || !Array.isArray(club.members) ? apiMembers : normalizeClubMembers(club.members);
  return {
    name: String(club.name ?? 'Clube sem nome').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80),
    tag,
    badgeId: finite(club.badgeId) ? Number(club.badgeId) : finite(club.badge?.id) ? Number(club.badge.id) : null,
    description: String(club.description ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 500),
    type: String(club.type ?? 'unknown').slice(0, 24),
    requiredTrophies: finite(club.requiredTrophies) ? Number(club.requiredTrophies) : null,
    trophies: finite(club.trophies) ? Number(club.trophies) : null,
    memberCount: members.length,
    memberCapacity: 30,
    members,
  };
}

export function findDepartedClubMembers(previousMembers, currentMembers) {
  const currentTags = new Set((Array.isArray(currentMembers) ? currentMembers : []).map(member => cleanTag(member?.tag)).filter(Boolean));
  const departed = new Map();
  for (const member of (Array.isArray(previousMembers) ? previousMembers : [])) {
    const tag = cleanTag(member?.tag);
    if (tag && !currentTags.has(tag) && !departed.has(tag)) departed.set(tag, { ...member, tag });
  }
  return [...departed.values()];
}

export function appendClubTrophyPoint(history, trophies, capturedAt, limit = 180) {
  const points = Array.isArray(history) ? history.slice() : [];
  if (!finite(trophies)) return points.slice(-limit);
  const value = Number(trophies);
  const last = points.at(-1);
  if (last && Number(last.trophies) === value) return points.slice(-limit);
  const previous = finite(last?.trophies) ? Number(last.trophies) : null;
  points.push({
    trophies: value,
    capturedAt,
    delta: previous === null ? null : value - previous,
    direction: previous === null ? 'initial' : value > previous ? 'up' : 'down',
  });
  return points.slice(-limit);
}

// ---------------------------------------------------------------------------
// STAR PARK 6.3.0 — Rede de Clubes pública.
// Allowlist estrita: somente dados públicos do clube e dos integrantes.
// Telefone, faixa etária, vínculo de cadastro e histórico de saídas nunca
// entram aqui, mesmo que existam nos registros internos.
// ---------------------------------------------------------------------------

export function publicClubMember(member, index) {
  return {
    position: index + 1,
    name: cleanText(member?.name ?? 'Jogador', 40) || 'Jogador',
    tag: cleanTag(member?.tag),
    trophies: finite(member?.trophies) ? Number(member.trophies) : null,
    role: cleanText(member?.role ?? 'member', 24) || 'member',
  };
}

export function publicClub(club) {
  const members = (Array.isArray(club?.members) ? club.members : [])
    .filter(member => cleanTag(member?.tag))
    .slice()
    .sort(compareClubMembers)
    .map(publicClubMember);
  const capacity = finite(club?.memberCapacity) && Number(club.memberCapacity) > 0
    ? Math.round(Number(club.memberCapacity)) : 30;
  const history = (Array.isArray(club?.trophyHistory) ? club.trophyHistory : [])
    .filter(point => finite(point?.trophies) && point?.capturedAt)
    .slice(-180)
    .map(point => ({
      trophies: Number(point.trophies),
      capturedAt: String(point.capturedAt),
      delta: finite(point?.delta) ? Number(point.delta) : null,
      direction: ['initial', 'up', 'down'].includes(point?.direction) ? point.direction : null,
    }));
  return {
    name: cleanText(club?.name ?? 'Clube sem nome', 80) || 'Clube sem nome',
    tag: cleanTag(club?.tag),
    badgeId: finite(club?.badgeId) ? Number(club.badgeId) : null,
    type: cleanText(club?.type ?? 'unknown', 24) || 'unknown',
    description: cleanText(club?.description ?? '', 500),
    trophies: finite(club?.trophies) ? Number(club.trophies) : null,
    requiredTrophies: finite(club?.requiredTrophies) ? Number(club.requiredTrophies) : null,
    memberCount: members.length,
    memberCapacity: capacity,
    vacancies: Math.max(0, capacity - members.length),
    lastSyncedAt: club?.lastSyncedAt ? String(club.lastSyncedAt) : null,
    lastSyncError: club?.lastSyncError ? cleanText(club.lastSyncError, 220) : null,
    trophyHistory: history,
    historyStatus: history.length >= 2 ? 'ready' : 'forming',
    members,
  };
}

// Evolução geral da rede a partir do histórico real de cada clube: em cada
// instante registrado, soma o último valor conhecido de cada clube até ali
// (carry-forward). Sem histórico suficiente, retorna poucos pontos e quem
// exibe informa que o histórico está em formação — nada é inventado.
export function clubNetworkHistory(clubs) {
  const events = [];
  for (const club of Array.isArray(clubs) ? clubs : []) {
    const key = cleanTag(club?.tag) || String(club?.name ?? '');
    for (const point of Array.isArray(club?.trophyHistory) ? club.trophyHistory : []) {
      if (finite(point?.trophies) && point?.capturedAt) {
        events.push({ key, at: String(point.capturedAt), value: Number(point.trophies) });
      }
    }
  }
  events.sort((a, b) => a.at.localeCompare(b.at));
  const latest = new Map();
  const result = [];
  for (let i = 0; i < events.length;) {
    const at = events[i].at;
    while (i < events.length && events[i].at === at) {
      latest.set(events[i].key, events[i].value);
      i += 1;
    }
    const trophies = [...latest.values()].reduce((sum, value) => sum + value, 0);
    const previous = result.at(-1);
    result.push({
      capturedAt: at,
      trophies,
      delta: previous ? trophies - previous.trophies : null,
      clubsReporting: latest.size,
    });
  }
  return result.slice(-180);
}

export function publicClubNetwork(clubs, syncMeta = {}) {
  const items = (Array.isArray(clubs) ? clubs : [])
    .filter(club => club && !club.archivedAt)
    .map(publicClub)
    .sort((a, b) => {
      if (a.trophies !== null && b.trophies !== null && a.trophies !== b.trophies) return b.trophies - a.trophies;
      if (a.trophies === null && b.trophies !== null) return 1;
      if (a.trophies !== null && b.trophies === null) return -1;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  const uniquePlayers = new Set();
  for (const club of items) for (const member of club.members) uniquePlayers.add(member.tag);
  const knownTrophies = items.filter(club => club.trophies !== null);
  const networkHistory = clubNetworkHistory(items);
  const lastSyncedAt = items.reduce(
    (max, club) => (club.lastSyncedAt && (!max || club.lastSyncedAt > max) ? club.lastSyncedAt : max),
    syncMeta.lastSyncAt ? String(syncMeta.lastSyncAt) : null,
  );
  return {
    generatedAt: syncMeta.generatedAt || new Date().toISOString(),
    lastSyncedAt,
    sync: {
      apiConfigured: Boolean(syncMeta.apiConfigured),
      inProgress: Boolean(syncMeta.inProgress),
      intervalSeconds: finite(syncMeta.intervalSeconds) ? Number(syncMeta.intervalSeconds) : null,
      lastSyncAt: syncMeta.lastSyncAt ? String(syncMeta.lastSyncAt) : null,
      nextRefreshAt: syncMeta.nextRefreshAt ? String(syncMeta.nextRefreshAt) : null,
      lastError: syncMeta.lastError ? cleanText(syncMeta.lastError, 220) : null,
    },
    summary: {
      clubs: items.length,
      players: uniquePlayers.size,
      // Total só é exibido com cobertura completa; soma parcial não é
      // apresentada como se fosse o total da rede.
      totalTrophies: items.length && knownTrophies.length === items.length
        ? knownTrophies.reduce((sum, club) => sum + club.trophies, 0)
        : null,
      trophyCoverage: { known: knownTrophies.length, total: items.length },
      availableSpots: items.reduce((sum, club) => sum + club.vacancies, 0),
    },
    networkHistory,
    historyStatus: networkHistory.length >= 2 ? 'ready' : 'forming',
    items,
  };
}
