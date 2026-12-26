export function normalizePlayerTag(value) {
  return String(value ?? '').replace(/^#/, '').replace(/\s+/g, '').toUpperCase();
}

export function applicationWasApproved(application) {
  if (!Array.isArray(application?.history)) return false;
  const finalDecision = application.history.slice().reverse().find(entry => ['APPROVED', 'REJECTED', 'CANCELLED'].includes(entry?.status));
  return finalDecision?.status === 'APPROVED';
}

// 7.6.8: tags que já pertenceram ao membro (atual + correções registradas).
export function memberKnownTags(member) {
  return [...new Set([
    normalizePlayerTag(member?.playerTag),
    ...(Array.isArray(member?.previousPlayerTags) ? member.previousPlayerTags.map(normalizePlayerTag) : []),
    ...(Array.isArray(member?.tagHistory) ? member.tagHistory.map(item => normalizePlayerTag(item?.playerTag)) : []),
  ].filter(Boolean))];
}

const LINKABLE_APPLICATION_STATUSES = new Set(['PENDING', 'IN_REVIEW', 'NEEDS_INFORMATION', 'APPROVED', 'AWAITING_WHATSAPP', 'ACTIVE']);

// 7.6.8: encontra a candidatura que é da pessoa, sem vincular pessoa errada.
// Prioridade: applicationId já apontado > mesma tag atual > tag antiga
// registrada no histórico de correções do membro. Mesmo Brawler sozinho
// NUNCA vincula. Candidatura arquivada, recusada/cancelada ou já vinculada a
// outro membro não é candidata. Retorna {application, via}, {ambiguous:true}
// quando há mais de uma no mesmo nível, ou null.
export function findLinkableApplication(member, applications, members = []) {
  if (!member || !Array.isArray(applications)) return null;
  const currentTag = normalizePlayerTag(member.playerTag);
  const previousTags = new Set(memberKnownTags(member).filter(tag => tag !== currentTag));
  const linkedToOther = application => (Array.isArray(members) ? members : [])
    .some(other => other && other.id !== member.id && other.applicationId === application.id && other.status === 'ACTIVE' && !other.hiddenAt);
  const candidates = applications.filter(application => application
    && !application.archivedAt
    && LINKABLE_APPLICATION_STATUSES.has(application.status)
    && !linkedToOther(application));
  const levels = [
    ['applicationId', application => Boolean(member.applicationId) && application.id === member.applicationId],
    ['tag-atual', application => Boolean(currentTag) && normalizePlayerTag(application.playerTag) === currentTag],
    ['tag-antiga', application => previousTags.has(normalizePlayerTag(application.playerTag))],
  ];
  for (const [via, matches] of levels) {
    const found = candidates.filter(matches);
    if (found.length === 1) return { application: found[0], via };
    if (found.length > 1) return { ambiguous: true, via, applications: found };
  }
  return null;
}

// 7.6.8: vínculo exibido/considerado válido. applicationId apontando para
// candidatura ativa e aprovada conta como vinculado mesmo se a tag dela
// divergir por correção antiga (a sincronização corrige a tag). Sem
// applicationId, candidatura ativa e aprovada com a mesma tag também conta.
export function memberApplicationLinked(member, applications) {
  if (!member || !Array.isArray(applications)) return false;
  const currentTag = normalizePlayerTag(member.playerTag);
  return applications.some(application => application
    && !application.archivedAt
    && application.status === 'ACTIVE'
    && applicationWasApproved(application)
    && ((member.applicationId && application.id === member.applicationId)
      || (currentTag && normalizePlayerTag(application.playerTag) === currentTag)));
}

export function memberAccountEligible(member, applications) {
  if (!member || member.status !== 'ACTIVE' || !member.applicationId || !Array.isArray(applications)) return false;
  const application = applications.find(item => item?.id === member.applicationId);
  if (!application || application.archivedAt || application.status !== 'ACTIVE' || !applicationWasApproved(application)) return false;
  // 7.6.8: o vínculo é pelo applicationId; tag divergente por correção antiga
  // não bloqueia mais a conta (a tag da candidatura é sincronizada na
  // correção/regularização).
  return true;
}

// 7.6.8: sincroniza a tag da candidatura vinculada quando a tag do membro é
// corrigida. Retorna true se sincronizou. Não toca candidatura de outra
// pessoa: só a apontada pelo applicationId do membro.
export function syncLinkedApplicationTag(member, applications, newTag, actorName = 'Administração STAR PARK', at = new Date().toISOString()) {
  if (!member?.applicationId || !Array.isArray(applications)) return false;
  const tag = normalizePlayerTag(newTag);
  const application = applications.find(item => item?.id === member.applicationId && !item.archivedAt);
  if (!application || !tag || normalizePlayerTag(application.playerTag) === tag) return false;
  const oldTag = normalizePlayerTag(application.playerTag);
  application.playerTag = tag;
  application.updatedAt = at;
  application.history = Array.isArray(application.history) ? application.history : [];
  application.history.push({ status: application.status, at, by: actorName, reason: `Tag da candidatura sincronizada com a correção da tag do membro: #${oldTag} → #${tag} (7.6.8).` });
  return true;
}

export function accountRoles(user) {
  const roles = new Set(Array.isArray(user?.roles) ? user.roles : []);
  if (user?.role) roles.add(user.role);
  if (user?.memberId) roles.add('MEMBER');
  return [...roles];
}
