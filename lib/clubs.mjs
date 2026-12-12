const cleanTag = value => String(value ?? '').replace(/^#/, '').replace(/\s+/g, '').toUpperCase();
const finite = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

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
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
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
