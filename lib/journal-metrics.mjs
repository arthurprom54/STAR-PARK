// Jornal STAR PARK 7.1.0 — métricas puras, sem acesso a rede, disco ou segredos.
// Toda edição é reconstruída a partir dos dados reais do store/roster. Capítulos
// sem dado confiável são omitidos e registrados no receipt, nunca preenchidos
// com números inventados.

const DAY = 86400000;
const ACCENTS = new Set(['blue', 'purple', 'gold', 'green', 'pink', 'cyan', 'orange', 'red']);
const ISSUE_TYPES = new Set(['weekly', 'personal', 'season']);
const ISSUE_STATUSES = new Set(['GENERATED', 'DRAFT', 'PUBLISHED']);
const FORBIDDEN_KEYS = new Set([
  'phone', 'telefone', 'whatsappnumber', 'age', 'agerange', 'idade', 'faixaetaria',
  'playertag', 'tag', 'clubtag', 'email', 'senha', 'password', 'passwordhash',
  'hash', 'salt', 'token', 'secret', 'privatenotes', 'registrations',
  'memberid', 'userid', 'applicationid', 'createdby', 'publishedby', 'updatedby',
  'trackingprotocol', 'trackingcode', 'trackingcodehash',
]);

const MODE_LABELS = {
  gemgrab: 'Pique-Gema', brawlball: 'Fute-Brawl', heist: 'Roubo',
  bounty: 'Caça-Estrelas', soloshowdown: 'Combate Solitário',
  duoshowdown: 'Combate Duplo', trioshowdown: 'Combate em Trio',
  hotzone: 'Zona Estratégica', knockout: 'Nocaute', wipeout: 'Eliminação',
  basketbrawl: 'Basquete Brawl', volleybrawl: 'Vôlei Brawl',
  biggame: 'Chefão', bossfight: 'Luta contra o Chefão',
  roborumble: 'Encrenca Robótica', duels: 'Duelos',
  trophyescape: 'Fuga de Troféus', trophythieves: 'Ladrões de Troféus',
  holdthetrophy: 'Segure o Troféu', dodgebrawl: 'Queimada Brawl',
  paintbrawl: 'Pintura Brawl', botdrop: 'Queda de Robô',
  hunters: 'Caçadores', laststand: 'Última Resistência',
  presentplunder: 'Roubo de Presentes', snowtelthieves: 'Ladrões do Hotel de Neve',
  jellyfishing: 'Pesca de Águas-Vivas', zombieplague: 'Praga Zumbi',
  payload: 'Carga', training: 'Treino', friendly: 'Amistoso',
  ranked: 'Ranqueada', championship: 'Campeonato', unknown: 'Modo não informado',
};
const RARITY_LABELS = {
  common: 'Comum', rare: 'Raro', superrare: 'Super-Raro', epic: 'Épico',
  mythic: 'Mítico', legendary: 'Lendário', chromatic: 'Cromático',
  ultralegendary: 'Ultra Lendário', heroic: 'Heroico', special: 'Especial',
  trophyroad: 'Caminho de Troféus', starting: 'Inicial',
};
const CLASS_LABELS = {
  damagedealer: 'Dano', tank: 'Tanque', assassin: 'Assassino',
  support: 'Suporte', controller: 'Controle', marksman: 'Franco-Atirador',
  artillery: 'Artilharia', thrower: 'Lançador',
};
const STATUS_LABELS = {
  GENERATED: 'Gerada ao vivo', DRAFT: 'Rascunho', PUBLISHED: 'Publicada',
  ACTIVE: 'Ativo', SUSPENDED: 'Suspenso', LEFT: 'Saiu da House',
  PENDING: 'Pendente', IN_REVIEW: 'Em análise', NEEDS_INFORMATION: 'Precisa de informações',
  APPROVED: 'Aprovado', AWAITING_WHATSAPP: 'Aguardando WhatsApp',
  REJECTED: 'Encerrada', CANCELLED: 'Cancelada', CLOSED: 'Encerrada',
  AVAILABLE: 'Disponível', UNAVAILABLE: 'Representado', RESERVED: 'Reservado',
  OK: 'Atualizado', PARTIAL: 'Parcial', STALE: 'Desatualizado',
  RATE_LIMITED: 'Aguardando limite da API', CAPTURED: 'Registrado',
  PENDING_CAPTURE: 'Aguardando registro', OPEN: 'Aberto', REVIEWED: 'Revisado',
  member: 'Membro', senior: 'Veterano', vicepresident: 'Vice-presidente',
  president: 'Presidente', open: 'Aberto', closed: 'Fechado',
  inviteonly: 'Somente com convite',
};

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => Array.isArray(v) ? v : [];
const num = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.round(v)));
const fmt = (v) => num(v) === null ? '—' : Number(v).toLocaleString('pt-BR');
const signed = (v) => `${Number(v) > 0 ? '+' : ''}${fmt(v)}`;
const keyOf = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const compareText = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR');

function redactSensitive(text) {
  return String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[removido]')
    .replace(/\+?\d{1,3}[\s().-]*\(?\d{2}\)?[\s.-]*9?\d{4}[\s.-]*\d{4}\b/g, '[removido]')
    .replace(/#[0289PYLQGRJCUV]{5,15}\b/gi, '[removido]')
    .replace(/\b[a-f0-9]{32,}\b/gi, '[removido]');
}

/** Remove marcação de cor do jogo (<c9>...</c>), tags, � e controles. */
export function cleanDisplayName(value, max = 80) {
  const cleaned = redactSensitive(String(value ?? '')
    .replace(/<c[0-9a-fA-F]*>/g, '')
    .replace(/<\/c>/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/�/g, '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim());
  return cleaned.slice(0, max).trim();
}
export const cleanClubName = cleanDisplayName;

const cleanText = (value, max = 400) => cleanDisplayName(value, max);

function humanize(value) {
  const cleaned = cleanText(value, 80);
  if (!cleaned) return null;
  const spaced = cleaned
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function translateMode(value) {
  if (!value) return null;
  return MODE_LABELS[keyOf(value)] || humanize(value);
}
export function translateRarity(value) {
  const raw = isObject(value) ? value.name : value;
  if (!raw) return null;
  return RARITY_LABELS[keyOf(raw)] || cleanText(raw, 40) || null;
}
export function translateClass(value) {
  const raw = isObject(value) ? value.name : value;
  if (!raw) return null;
  return CLASS_LABELS[keyOf(raw)] || cleanText(raw, 40) || null;
}
export function translateStatus(value) {
  if (!value) return null;
  return STATUS_LABELS[String(value)] || STATUS_LABELS[keyOf(value)] || humanize(value);
}

/**
 * Aceita a data compacta da API ("20261214T123045.000Z"), ISO e só a data.
 * Retorna milissegundos desde a época, ou null quando não é uma data válida.
 */
export function parseBattleTime(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:?\d{2})?$/);
  if (compact) {
    const [, y, mo, d, h, mi, s, frac, zone] = compact;
    const ms = String(frac || '0').padEnd(3, '0').slice(0, 3);
    const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}${zone ? (zone === 'Z' ? 'Z' : zone.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : 'Z'}`;
    const parsed = Date.parse(iso);
    if (!Number.isFinite(parsed)) return null;
    // Rejeita componentes impossíveis que o Date.parse normalizaria (ex.: mês 13).
    const check = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s));
    if (check.getUTCFullYear() !== +y || check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d
      || check.getUTCHours() !== +h || check.getUTCMinutes() !== +mi || check.getUTCSeconds() !== +s) return null;
    return parsed;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsed = Date.parse(`${raw}T00:00:00.000Z`);
    return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === raw ? parsed : null;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

const dateOnly = (value) => {
  const raw = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return parseBattleTime(raw) === null ? null : raw;
  const parsed = parseBattleTime(raw);
  return parsed === null ? null : new Date(parsed).toISOString().slice(0, 10);
};
const isoOrNull = (value) => {
  const parsed = parseBattleTime(value);
  return parsed === null ? null : new Date(parsed).toISOString();
};
// Datas do período são dias em America/Belem (UTC-3, sem horário de verão).
const periodStartMs = (date) => Date.parse(`${date}T03:00:00.000Z`);
const periodEndExclusiveMs = (date) => periodStartMs(date) + DAY;
const formatDateBR = (date) => {
  if (!date) return '';
  const [y, m, d] = String(date).slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : String(date);
};

function coverage(numerator, denominator, label) {
  const den = Math.max(0, Math.round(num(denominator) || 0));
  const numeratorSafe = Math.min(den || Math.max(0, Math.round(num(numerator) || 0)), Math.max(0, Math.round(num(numerator) || 0)));
  const percent = den > 0 ? Math.round((numeratorSafe / den) * 100) : 0;
  return {
    numerator: numeratorSafe,
    denominator: den,
    percent,
    label: cleanText(label || (den > 0 ? `${numeratorSafe} de ${den} (${percent}%)` : 'sem base de cobertura'), 160),
  };
}

function safeImageUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    url.username = ''; url.password = ''; url.search = ''; url.hash = '';
    return url.toString();
  } catch { return null; }
}

function brawlerSlug(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function sanitizeBrawler(value) {
  if (!isObject(value)) return null;
  const name = cleanText(value.name, 80);
  if (!name) return null;
  const key = cleanText(value.key, 90) || brawlerSlug(name) || null;
  // Cadeia de arte: corpo inteiro, retrato sem borda, retrato com borda e,
  // se nada veio no snapshot, o retrato real do catálogo pelo nome. Nunca
  // inventa corpo inteiro a partir do número de lançamento (ID de outro).
  const imageUrl2 = safeImageUrl(value.imageUrl2)
    || (key ? `https://cdn.brawlhub.gg/assets/brawler-portraits/${key}.webp` : null);
  return {
    id: num(value.id),
    key,
    name,
    rarity: translateRarity(value.rarity),
    class: translateClass(value.class),
    releaseNumber: num(value.releaseNumber),
    orderNumber: num(value.orderNumber),
    modelImageUrl: safeImageUrl(value.modelImageUrl),
    imageUrl: safeImageUrl(value.imageUrl),
    imageUrl2,
    imageUrl3: safeImageUrl(value.imageUrl3),
  };
}

// ---------------------------------------------------------------------------
// Música da edição (YouTube incorporado, nunca áudio baixado/extraído)
// Só o ID seguro de 11 caracteres atravessa o snapshot; a URL guardada é
// sempre a canônica, sem parâmetros de rastreio, lista ou conta.
// ---------------------------------------------------------------------------
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtube-nocookie.com', 'www.youtube-nocookie.com',
]);
const YOUTUBE_SHORT_HOSTS = new Set(['youtu.be', 'www.youtu.be']);
export const JOURNAL_SOUNDTRACK_ERROR = 'Link do YouTube inválido. Cole um link de youtube.com, youtu.be, music.youtube.com, Shorts, live ou embed, com um vídeo válido.';

function youtubeStartParam(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw);
  const m = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

/** Extrai o ID de um link aceito do YouTube, ou null. Nunca aceita outro domínio. */
export function extractYouTubeVideoId(value) {
  let raw = String(value ?? '').trim();
  if (!raw || raw.length > 500 || /\s/.test(raw)) return null;
  if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(raw)) raw = `https://${raw}`;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  if (url.username || url.password) return null;
  if (url.port && !['80', '443'].includes(url.port)) return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  let id = null;
  if (YOUTUBE_SHORT_HOSTS.has(host)) {
    if (parts.length !== 1) return null;
    [id] = parts;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (parts.length === 1 && parts[0] === 'watch') id = url.searchParams.get('v');
    else if (parts.length === 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) id = parts[1];
    else return null;
  } else return null;
  try { id = decodeURIComponent(String(id || '')); } catch { return null; }
  return YOUTUBE_ID.test(id) ? id : null;
}

function soundtrackNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Valida a música vinda do editor. Retorna { soundtrack, error }:
 * soundtrack null + error null = edição sem música (válido, inclusive antiga);
 * error em pt-BR = rejeitar no servidor e mostrar no editor.
 */
export function parseJournalSoundtrack(input) {
  if (input === null || input === undefined || input === '') return { soundtrack: null, error: null };
  const source = typeof input === 'string' ? { url: input } : input;
  if (!isObject(source)) return { soundtrack: null, error: JOURNAL_SOUNDTRACK_ERROR };
  const rawUrl = String(source.url ?? source.link ?? '').trim();
  const rawId = String(source.videoId ?? '').trim();
  if (!rawUrl && !rawId) return { soundtrack: null, error: null };
  const videoId = rawUrl ? extractYouTubeVideoId(rawUrl) : (YOUTUBE_ID.test(rawId) ? rawId : null);
  if (!videoId || (rawId && rawId !== videoId)) return { soundtrack: null, error: JOURNAL_SOUNDTRACK_ERROR };

  let urlStart = null;
  if (rawUrl) {
    try {
      const parsed = new URL(/^[a-z][a-z0-9+.-]*:/i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
      urlStart = youtubeStartParam(parsed.searchParams.get('t') ?? parsed.searchParams.get('start'));
    } catch { /* o ID já foi validado acima */ }
  }
  const startRaw = soundtrackNumber(source.startSeconds ?? source.start);
  const startSeconds = startRaw === null ? (urlStart ?? 0) : startRaw;
  if (!Number.isInteger(startSeconds) || startSeconds < 0 || startSeconds > 86400) {
    return { soundtrack: null, error: 'O início da música precisa ser um número de segundos entre 0 e 86400.' };
  }
  const endRaw = soundtrackNumber(source.endSeconds ?? source.end);
  const endSeconds = endRaw === null || endRaw === 0 ? null : endRaw;
  if (endSeconds !== null && (!Number.isInteger(endSeconds) || endSeconds <= startSeconds || endSeconds > 86400)) {
    return { soundtrack: null, error: 'O fim da música precisa ser maior que o início, em segundos, ou ficar vazio.' };
  }
  const volumeRaw = soundtrackNumber(source.volume);
  const volume = volumeRaw === null ? 70 : volumeRaw;
  if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
    return { soundtrack: null, error: 'O volume da música precisa ficar entre 0 e 100.' };
  }
  return {
    soundtrack: {
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title: cleanText(source.title, 120) || 'Música da edição',
      startSeconds,
      endSeconds,
      volume,
      loop: source.loop === true || source.loop === 'true' || source.loop === 1 || source.loop === '1',
    },
    error: null,
  };
}

/** Snapshot: música inválida ou adulterada simplesmente some, a edição continua. */
export function sanitizeJournalSoundtrack(value) {
  return parseJournalSoundtrack(value).soundtrack;
}

function sanitizeGeneric(value, depth = 0) {
  if (depth > 4) return null;
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return cleanText(value, 500);
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => sanitizeGeneric(item, depth + 1)).filter((item) => item !== null && item !== '');
  if (isObject(value)) {
    const out = {};
    for (const [rawKey, rawValue] of Object.entries(value).slice(0, 40)) {
      if (FORBIDDEN_KEYS.has(keyOf(rawKey))) continue;
      const key = String(rawKey).replace(/[^A-Za-z0-9_]/g, '').slice(0, 40);
      if (!key) continue;
      if (key === 'brawler' || key === 'heroBrawler') { out[key] = sanitizeBrawler(rawValue); continue; }
      if (/imageurl/i.test(key)) { out[key] = safeImageUrl(rawValue); continue; }
      if (key === 'rarity') { out[key] = translateRarity(rawValue); continue; }
      if (key === 'class') { out[key] = translateClass(rawValue); continue; }
      if (key === 'mode') { out[key] = translateMode(rawValue); continue; }
      const clean = sanitizeGeneric(rawValue, depth + 1);
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  }
  return null;
}

function sanitizeCoverage(value) {
  if (!isObject(value)) return coverage(0, 0);
  return coverage(num(value.numerator) || 0, num(value.denominator) || 0, value.label);
}

const ART_POSES = new Set(['model', 'portrait', 'bordered', 'icon']);
const ART_PLACEMENTS = new Set(['left', 'center', 'right']);
function sanitizeArt(value) {
  const art = isObject(value) ? value : {};
  const pose = cleanText(art.pose, 20).toLowerCase();
  const placement = cleanText(art.placement, 20).toLowerCase();
  return {
    pose: ART_POSES.has(pose) ? pose : 'model',
    placement: ART_PLACEMENTS.has(placement) ? placement : 'right',
    reason: cleanText(art.reason, 180) || null,
  };
}

function sanitizeChapter(value, index = 0) {
  if (!isObject(value)) return null;
  const type = cleanText(value.type, 60).replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'chapter';
  const id = cleanText(value.id, 80).replace(/[^A-Za-z0-9_-]/g, '-') || type;
  const accentRaw = cleanText(value.accent, 20).toLowerCase();
  return {
    id,
    type,
    kicker: cleanText(value.kicker, 80),
    title: cleanText(value.title, 140),
    value: typeof value.value === 'string' ? cleanText(value.value, 80) : num(value.value),
    unit: cleanText(value.unit, 60) || null,
    description: cleanText(value.description, 600),
    accent: ACCENTS.has(accentRaw) || /^#[0-9a-f]{6}$/i.test(accentRaw) ? accentRaw : 'blue',
    coverage: sanitizeCoverage(value.coverage),
    source: cleanText(value.source, 160) || null,
    items: asArray(value.items).slice(0, 30).map((item) => sanitizeGeneric(item)).filter(isObject).map((item) => {
      if (isObject(item.brawler)) {
        if (!item.modelImageUrl && item.brawler.modelImageUrl) item.modelImageUrl = item.brawler.modelImageUrl;
        if (!item.imageUrl && item.brawler.imageUrl) item.imageUrl = item.brawler.imageUrl;
        if (!item.imageUrl2 && item.brawler.imageUrl2) item.imageUrl2 = item.brawler.imageUrl2;
      }
      return item;
    }),
    brawler: sanitizeBrawler(value.brawler),
    art: sanitizeArt(isObject(value.art) ? value.art : {
      pose: type === 'cover' ? 'model' : type === 'final-card' ? 'portrait'
        : ['model', 'portrait', 'bordered', 'icon'][index % 4],
      placement: /cover|spotlight|final/.test(type) ? 'center' : (index % 2 ? 'left' : 'right'),
    }),
    series: asArray(value.series).slice(0, 60).map((point) => sanitizeGeneric(point)).filter(isObject),
  };
}

function sanitizeEditorial(value) {
  const editorial = isObject(value) ? value : {};
  const idList = (list) => [...new Set(asArray(list).map((item) => cleanText(item, 80)).filter(Boolean))].slice(0, 30);
  const textMap = (map, max) => {
    const out = {};
    if (!isObject(map)) return out;
    for (const [key, text] of Object.entries(map).slice(0, 30)) {
      const cleanKey = cleanText(key, 80);
      const cleanValue = cleanText(text, max);
      if (cleanKey && cleanValue) out[cleanKey] = cleanValue;
    }
    return out;
  };
  return {
    title: cleanText(editorial.title, 120) || null,
    subtitle: cleanText(editorial.subtitle, 200) || null,
    periodStart: dateOnly(editorial.periodStart),
    periodEnd: dateOnly(editorial.periodEnd),
    heroBrawlerId: num(editorial.heroBrawlerId) ?? (cleanText(editorial.heroBrawlerId, 90) || null),
    chapterOrder: idList(editorial.chapterOrder),
    hiddenChapterIds: idList(editorial.hiddenChapterIds),
    customTitles: textMap(editorial.customTitles, 140),
    customDescriptions: textMap(editorial.customDescriptions, 600),
    soundtrack: sanitizeJournalSoundtrack(editorial.soundtrack),
  };
}

function sanitizeReceipt(value, { admin = false } = {}) {
  const receipt = isObject(value) ? sanitizeGeneric(value) : {};
  if (!admin) delete receipt.anomalies;
  const coverageMap = isObject(receipt.coverage) ? Object.fromEntries(
    Object.entries(receipt.coverage).slice(0, 12).map(([key, item]) => [key, sanitizeCoverage(item)]),
  ) : {};
  const coverageLabels = { trophies: 'Cobertura de troféus', growth: 'Cobertura de evolução', battles: 'Cobertura de batalhas', collections: 'Cobertura de coleções', clubs: 'Cobertura de clubes' };
  const lines = [
    ...Object.entries(coverageMap).map(([key, item]) => ({ label: coverageLabels[key] || `Cobertura (${key})`, value: item.label })),
    ...asArray(receipt.sources).map((item) => ({ label: 'Fonte', value: cleanText(item, 160) })).filter((item) => item.value),
    ...(asArray(receipt.omittedChapters).length
      ? [{ label: 'Capítulos omitidos', value: `${asArray(receipt.omittedChapters).length} sem dado confiável` }] : []),
    ...(admin && asArray(receipt.anomalies).length
      ? [{ label: 'Revisão administrativa', value: `${asArray(receipt.anomalies).length} anomalia(s) retida(s) do público` }] : []),
    ...asArray(receipt.notes).map((item) => ({ label: 'Nota', value: cleanText(item, 300) })).filter((item) => item.value),
  ].slice(0, 24);
  return {
    lines,
    generatedAt: isoOrNull(receipt.generatedAt),
    periodStart: dateOnly(receipt.periodStart),
    periodEnd: dateOnly(receipt.periodEnd),
    activeMembers: num(receipt.activeMembers),
    registeredClubs: num(receipt.registeredClubs),
    coverage: coverageMap,
    sources: asArray(receipt.sources).map((item) => cleanText(item, 160)).filter(Boolean).slice(0, 12),
    omittedChapters: asArray(receipt.omittedChapters).slice(0, 20).map((item) => sanitizeGeneric(item)).filter(isObject),
    ...(admin ? { anomalies: asArray(receipt.anomalies).slice(0, 20).map((item) => sanitizeGeneric(item)).filter(isObject) } : {}),
    notes: asArray(receipt.notes).map((item) => cleanText(item, 300)).filter(Boolean).slice(0, 12),
    legacy: receipt.legacy === true,
  };
}

function legacyToSchema2(issue, options) {
  const periodStart = dateOnly(issue.periodStart);
  const periodEnd = dateOnly(issue.periodEnd);
  const slides = asArray(issue.slides).slice(0, 12);
  const highlights = asArray(issue.highlights).slice(0, 12);
  const chapters = [{
    id: 'cover', type: 'cover', kicker: 'Jornal STAR PARK',
    title: cleanText(issue.title, 140) || 'Jornal STAR PARK',
    value: null, unit: null,
    description: cleanText(issue.intro || issue.subtitle, 600),
    accent: 'blue', coverage: coverage(0, 0, 'edição anterior'),
    source: 'Edição anterior do Jornal', items: [], brawler: sanitizeBrawler(issue.heroBrawler), series: [],
  }];
  const rows = slides.length ? slides : highlights.map((text, index) => ({ title: `Destaque ${index + 1}`, value: '', description: text }));
  rows.forEach((slide, index) => {
    chapters.push({
      id: `legacy-${index + 1}`, type: 'legacy', kicker: 'Edição anterior',
      title: cleanText(slide?.title, 140) || `Destaque ${index + 1}`,
      value: cleanText(slide?.value, 80) || null, unit: null,
      description: cleanText(slide?.description, 600),
      accent: 'purple', coverage: coverage(0, 0, 'edição anterior'),
      source: 'Edição anterior do Jornal', items: [], brawler: null, series: [],
    });
  });
  chapters.push({
    id: 'final-card', type: 'final-card', kicker: 'Arquivo da House',
    title: 'Edição preservada no arquivo', value: null, unit: null,
    description: 'Esta edição foi publicada no formato anterior e continua legível no arquivo do Jornal.',
    accent: 'gold', coverage: coverage(0, 0, 'edição anterior'),
    source: 'Edição anterior do Jornal', items: [], brawler: null, series: [],
  });
  return sanitizeJournalIssue({
    id: issue.id,
    schemaVersion: 2,
    type: 'weekly',
    status: ISSUE_STATUSES.has(String(issue.status || '').toUpperCase()) ? String(issue.status).toUpperCase() : 'DRAFT',
    title: issue.title,
    subtitle: issue.subtitle,
    periodStart, periodEnd,
    heroBrawlerId: issue.heroBrawlerId ?? issue.heroBrawler?.id ?? null,
    heroBrawler: issue.heroBrawler || null,
    chapters,
    receipt: {
      generatedAt: issue.publishedAt || issue.updatedAt || null,
      periodStart, periodEnd, sources: ['Edição anterior do Jornal'],
      omittedChapters: [], notes: ['Formato antigo convertido apenas para leitura.'],
      legacy: true,
    },
    snapshotAt: issue.snapshotAt || issue.publishedAt || issue.updatedAt || null,
    publishedAt: issue.publishedAt || null,
    updatedAt: issue.updatedAt || issue.publishedAt || null,
    soundtrack: sanitizeJournalSoundtrack(issue.soundtrack ?? issue.editorial?.soundtrack),
    editorial: {
      title: issue.title, subtitle: issue.subtitle, periodStart, periodEnd,
      heroBrawlerId: issue.heroBrawlerId ?? null,
      chapterOrder: [], hiddenChapterIds: [], customTitles: {}, customDescriptions: {},
      soundtrack: sanitizeJournalSoundtrack(issue.soundtrack ?? issue.editorial?.soundtrack),
    },
  }, options);
}

/**
 * Reduz qualquer edição (nova ou antiga) ao schema 2 público/administrativo.
 * Campos privados e administrativos nunca atravessam esta função; anomalias
 * do receipt só aparecem com {admin:true}.
 */
export function sanitizeJournalIssue(issue, options = {}) {
  if (!isObject(issue)) return null;
  const admin = options?.admin === true;
  const isSchema2 = Number(issue.schemaVersion) === 2 && Array.isArray(issue.chapters);
  if (!isSchema2) return legacyToSchema2(issue, options);
  const seenChapterIds = new Set();
  const chapters = issue.chapters.map((chapterItem, index) => sanitizeChapter(chapterItem, index)).filter(Boolean).filter((chapter) => {
    if (seenChapterIds.has(chapter.id)) return false;
    seenChapterIds.add(chapter.id);
    return true;
  }).slice(0, 24);
  const heroBrawler = sanitizeBrawler(issue.heroBrawler);
  const editorial = sanitizeEditorial(issue.editorial);
  // A música mora no snapshot (topo) e no editorial; as duas cópias são a
  // mesma já sanitizada. Edição antiga sem música fica com null e continua.
  const soundtrack = sanitizeJournalSoundtrack(issue.soundtrack) || editorial.soundtrack;
  editorial.soundtrack = soundtrack;
  const statusRaw = String(issue.status || '').toUpperCase();
  const typeRaw = String(issue.type || '').toLowerCase();
  return {
    id: cleanText(issue.id, 100) || null,
    schemaVersion: 2,
    type: ISSUE_TYPES.has(typeRaw) ? typeRaw : 'weekly',
    status: ISSUE_STATUSES.has(statusRaw) ? statusRaw : 'DRAFT',
    title: cleanText(issue.title, 140) || 'Jornal STAR PARK',
    subtitle: cleanText(issue.subtitle, 240),
    periodStart: dateOnly(issue.periodStart),
    periodEnd: dateOnly(issue.periodEnd),
    heroBrawlerId: num(issue.heroBrawlerId) ?? heroBrawler?.id ?? (cleanText(issue.heroBrawlerId, 90) || null),
    heroBrawler,
    chapters,
    receipt: sanitizeReceipt(issue.receipt, { admin }),
    snapshotAt: isoOrNull(issue.snapshotAt),
    publishedAt: isoOrNull(issue.publishedAt),
    updatedAt: isoOrNull(issue.updatedAt),
    soundtrack,
    editorial,
  };
}

function scanForbidden(value, path, errors, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return;
  if (typeof value === 'string') {
    if (/<\/?c[0-9a-fA-F]*>/.test(value) || /�/.test(value)) errors.push(`${path} contém marcação de clube ou caractere de substituição.`);
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(value)) errors.push(`${path} contém e-mail.`);
    if (/\b[a-f0-9]{32,}\b/i.test(value)) errors.push(`${path} contém um hash.`);
    return;
  }
  if (Array.isArray(value)) { value.forEach((item, i) => scanForbidden(item, `${path}[${i}]`, errors, depth + 1)); return; }
  if (isObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(keyOf(key))) errors.push(`${path}.${key} é um campo privado ou administrativo.`);
      scanForbidden(item, `${path}.${key}`, errors, depth + 1);
    }
  }
}

/** Valida o schema 2 sem corrigir nada. Retorna {valid, errors}. */
export function validateJournalIssue(issue) {
  const errors = [];
  if (!isObject(issue)) return { valid: false, errors: ['A edição precisa ser um objeto.'] };
  scanForbidden(issue, 'issue', errors);
  if (Number(issue.schemaVersion) !== 2) errors.push('schemaVersion precisa ser 2.');
  if (!ISSUE_TYPES.has(issue.type)) errors.push('type precisa ser weekly, personal ou season.');
  if (!ISSUE_STATUSES.has(issue.status)) errors.push('status precisa ser GENERATED, DRAFT ou PUBLISHED.');
  if (!cleanText(issue.title, 140)) errors.push('title é obrigatório.');
  const periodStart = dateOnly(issue.periodStart);
  const periodEnd = dateOnly(issue.periodEnd);
  if (!periodStart || !periodEnd) errors.push('periodStart e periodEnd precisam ser datas válidas.');
  else if (periodStart > periodEnd) errors.push('periodStart não pode ser depois de periodEnd.');
  if (!Array.isArray(issue.chapters) || issue.chapters.length === 0) errors.push('chapters precisa ter ao menos um capítulo.');
  if (Array.isArray(issue.chapters) && issue.chapters.length > 24) errors.push('chapters excede o limite de 24 capítulos.');
  const ids = new Set();
  for (const [index, chapter] of asArray(issue.chapters).entries()) {
    const at = `chapters[${index}]`;
    if (!isObject(chapter)) { errors.push(`${at} precisa ser um objeto.`); continue; }
    for (const field of ['id', 'type', 'kicker', 'title', 'value', 'unit', 'description', 'accent', 'coverage', 'source', 'items', 'brawler', 'series']) {
      if (!(field in chapter)) errors.push(`${at}.${field} está ausente.`);
    }
    if (!chapter.id || ids.has(chapter.id)) errors.push(`${at}.id precisa ser único e não vazio.`);
    ids.add(chapter.id);
    if (!Array.isArray(chapter.items)) errors.push(`${at}.items precisa ser uma lista.`);
    if (!Array.isArray(chapter.series)) errors.push(`${at}.series precisa ser uma lista.`);
    const cov = chapter.coverage;
    if (!isObject(cov) || num(cov.numerator) === null || num(cov.denominator) === null
      || num(cov.percent) === null || typeof cov.label !== 'string') {
      errors.push(`${at}.coverage precisa de numerator, denominator, percent e label.`);
    } else {
      if (cov.numerator < 0 || cov.denominator < 0 || cov.numerator > cov.denominator) errors.push(`${at}.coverage é inconsistente.`);
      const expected = cov.denominator > 0 ? Math.round((cov.numerator / cov.denominator) * 100) : 0;
      if (Math.abs(cov.percent - expected) > 1) errors.push(`${at}.coverage.percent não corresponde à fração.`);
    }
  }
  for (const [at, value] of [['soundtrack', issue.soundtrack], ['editorial.soundtrack', issue.editorial?.soundtrack]]) {
    if (value === null || value === undefined) continue;
    const parsed = parseJournalSoundtrack(value);
    if (parsed.error || !parsed.soundtrack) { errors.push(`${at}: ${parsed.error || JOURNAL_SOUNDTRACK_ERROR}`); continue; }
    const clean = parsed.soundtrack;
    if (value.videoId !== clean.videoId || value.url !== clean.url
      || value.title !== clean.title || value.startSeconds !== clean.startSeconds
      || (value.endSeconds ?? null) !== clean.endSeconds
      || value.volume !== clean.volume || value.loop !== clean.loop) {
      errors.push(`${at} precisa estar sanitizada (ID, URL canônica, título, início, fim, volume e repetir).`);
    }
  }
  if (issue.soundtrack && issue.editorial?.soundtrack
    && JSON.stringify(issue.soundtrack) !== JSON.stringify(issue.editorial.soundtrack)) {
    errors.push('soundtrack e editorial.soundtrack precisam ser a mesma música.');
  }
  if (!isObject(issue.receipt)) errors.push('receipt precisa ser um objeto.');
  if (!isObject(issue.editorial)) errors.push('editorial precisa ser um objeto.');
  if (issue.heroBrawler && issue.heroBrawlerId !== null && issue.heroBrawlerId !== undefined
    && issue.heroBrawler.id !== null && issue.heroBrawler.id !== undefined
    && String(issue.heroBrawler.id) !== String(issue.heroBrawlerId)) {
    errors.push('heroBrawler não corresponde a heroBrawlerId.');
  }
  if (issue.status === 'PUBLISHED' && (!isoOrNull(issue.publishedAt) || !isoOrNull(issue.snapshotAt))) {
    errors.push('Edição publicada precisa de snapshotAt e publishedAt congelados.');
  }
  if (['DRAFT', 'GENERATED'].includes(issue.status) && issue.publishedAt) {
    errors.push('Rascunho ou edição gerada não pode ter publishedAt.');
  }
  return { valid: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Entradas flexíveis: (store, roster, options) ou ({store, roster, ...options})
// ---------------------------------------------------------------------------
function normalizeStoreArgs(a, b, c) {
  let store = {}; let roster = []; let options = {};
  if (isObject(a) && (isObject(a.store) || Array.isArray(a.roster) || a.now || a.editorial || a.periodStart)) {
    store = isObject(a.store) ? a.store : a;
    roster = asArray(a.roster);
    options = a;
  } else {
    store = isObject(a) ? a : {};
    if (Array.isArray(b)) { roster = b; options = isObject(c) ? c : {}; }
    else if (isObject(b)) { options = b; roster = asArray(b.roster); }
  }
  if (Array.isArray(c)) roster = c;
  return { store, roster: asArray(roster), options: isObject(options) ? options : {} };
}

function rosterIndex(roster) {
  const byId = new Map(); const byKey = new Map(); const byName = new Map();
  for (const entry of asArray(roster)) {
    if (!isObject(entry) || !entry.name) continue;
    if (entry.id !== null && entry.id !== undefined) byId.set(String(entry.id), entry);
    if (entry.key) byKey.set(String(entry.key).toLowerCase(), entry);
    byName.set(String(entry.name).toLowerCase(), entry);
  }
  return {
    find(value) {
      if (value === null || value === undefined || value === '') return null;
      return byId.get(String(value)) || byKey.get(String(value).toLowerCase()) || byName.get(String(value).toLowerCase()) || null;
    },
  };
}

function publicBrawler(entry, fallbackName = null) {
  if (entry) return sanitizeBrawler(entry);
  if (fallbackName) return sanitizeBrawler({ name: fallbackName });
  return null;
}

const activeMembers = (store) => asArray(store?.members).filter((m) => m?.status === 'ACTIVE' && !m.hiddenAt);
const namedMembers = (members) => members.filter((m) => m.publicProfileSettings?.public !== false);
const memberName = (member) => cleanDisplayName(member?.displayName || member?.gameNickname || 'Membro da House', 60) || 'Membro da House';

function chapter({ id, type, kicker, title, value = null, unit = null, description = '', accent = 'blue', coverage: cov, source = null, items = [], brawler = null, art = null, series = [] }) {
  return sanitizeChapter({ id: id || type, type, kicker, title, value, unit, description, accent, coverage: cov || coverage(0, 0), source, items, brawler, art, series });
}

const brawlerIdentity = (brawler) => brawler
  ? String(brawler.key || brawler.id || brawler.name || '').toLowerCase()
  : '';
const distinctBrawlers = (list) => {
  const seen = new Set(); const out = [];
  for (const brawler of list.flat(Infinity)) {
    const id = brawlerIdentity(brawler);
    if (!id || seen.has(id)) continue;
    seen.add(id); out.push(brawler);
  }
  return out;
};
const POSE_CYCLE = ['model', 'portrait', 'bordered', 'icon'];
function distributeChapterArt(chapters, plans, { hero = null, pool = [] } = {}) {
  const heroId = brawlerIdentity(hero);
  const fallbackPool = distinctBrawlers([pool, hero]);
  let previous = null;
  let previousPose = null;
  chapters.forEach((chapterItem, index) => {
    const plan = plans[chapterItem.type] || {};
    const candidates = distinctBrawlers([plan.candidates || [], chapterItem.brawler, fallbackPool]);
    const previousId = brawlerIdentity(previous);
    let chosen = null;
    if (plan.fixed) chosen = candidates[0] || null;
    else {
      chosen = candidates.find((brawler) => {
        const id = brawlerIdentity(brawler);
        return id !== previousId && (plan.allowHero || id !== heroId);
      }) || candidates.find((brawler) => brawlerIdentity(brawler) !== previousId)
        || candidates[0] || null;
    }
    let pose = plan.pose || POSE_CYCLE[index % POSE_CYCLE.length];
    if (chosen && previous && brawlerIdentity(chosen) === previousId && pose === previousPose) {
      pose = POSE_CYCLE[(POSE_CYCLE.indexOf(pose) + 1) % POSE_CYCLE.length];
    }
    const semanticIds = new Set(distinctBrawlers([plan.candidates || []]).map(brawlerIdentity));
    chapterItem.brawler = chosen;
    chapterItem.art = sanitizeArt({
      pose,
      placement: plan.placement || (index % 3 === 0 ? 'center' : index % 2 ? 'left' : 'right'),
      reason: chosen && semanticIds.size && !semanticIds.has(brawlerIdentity(chosen))
        ? 'Outra presença real da House, para não repetir a cena anterior.'
        : plan.reason || 'Arte escolhida pelos dados desta cena.',
    });
    if (chosen) { previous = chosen; previousPose = pose; }
  });
  return chapters;
}

function historyPoints(member) {
  const points = [];
  for (const point of asArray(member?.trophyHistory)) {
    const at = parseBattleTime(point?.capturedAt || point?.at);
    const trophies = num(point?.trophies);
    if (at !== null && trophies !== null) points.push({ at, trophies });
  }
  const currentAt = parseBattleTime(member?.currentTrophiesCapturedAt);
  const current = num(member?.currentTrophies);
  if (currentAt !== null && current !== null) points.push({ at: currentAt, trophies: current });
  points.sort((a, b) => a.at - b.at);
  const deduped = [];
  for (const point of points) {
    if (deduped.length && deduped.at(-1).at === point.at) deduped[deduped.length - 1] = point;
    else deduped.push(point);
  }
  return deduped;
}

/**
 * Evolução na janela usando o ponto fronteira (último registro até 14 dias
 * antes do início, ou o primeiro dentro da janela) e o último registro dentro
 * da janela. Sem dois pontos distintos, não há evolução confiável.
 */
function windowGain(points, startMs, endExclusiveMs) {
  const inside = points.filter((p) => p.at >= startMs && p.at < endExclusiveMs);
  if (!inside.length) return null;
  const boundary = points.filter((p) => p.at <= startMs && p.at >= startMs - 14 * DAY).at(-1) || null;
  const startPoint = boundary || inside[0];
  const endPoint = inside.at(-1);
  if (endPoint.at <= startPoint.at) return null;
  return {
    gain: endPoint.trophies - startPoint.trophies,
    startTrophies: startPoint.trophies,
    endTrophies: endPoint.trophies,
    startAt: new Date(startPoint.at).toISOString(),
    endAt: new Date(endPoint.at).toISOString(),
    samples: inside.length + (boundary && boundary.at < startMs ? 1 : 0),
    usedBoundary: Boolean(boundary && boundary.at < startMs),
  };
}

function battleAt(battle) {
  return parseBattleTime(battle?.battleTime) ?? parseBattleTime(battle?.observedAt);
}
function battlesInWindow(members, startMs, endExclusiveMs) {
  const records = [];
  const membersWithRecords = new Set();
  for (const member of members) {
    const seen = new Set();
    for (const battle of asArray(member.battleHistory)) {
      if (!isObject(battle)) continue;
      const at = battleAt(battle);
      if (at === null || at < startMs || at >= endExclusiveMs) continue;
      const identity = battle.id || `${at}|${battle.brawlerName}|${battle.mode}|${battle.map}|${battle.result}`;
      if (seen.has(identity)) continue;
      seen.add(identity);
      records.push({ ...battle, _at: at, _member: member });
      membersWithRecords.add(member.id || memberName(member));
    }
  }
  return { records, membersWithRecords: membersWithRecords.size };
}

function countBy(records, pick) {
  const counts = new Map();
  for (const record of records) {
    const raw = pick(record);
    const name = cleanText(raw, 80);
    if (!name) continue;
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || compareText(a.name, b.name));
}

function ownedBrawlers(member) {
  const seen = new Map();
  for (const owned of asArray(member?.brawlers)) {
    const name = cleanText(owned?.name, 80);
    if (!name) continue;
    const key = owned.id !== null && owned.id !== undefined ? `id:${owned.id}` : `name:${name.toLowerCase()}`;
    if (!seen.has(key)) seen.set(key, owned);
  }
  return [...seen.values()];
}
const hasCollectionData = (member) => Array.isArray(member?.brawlers)
  && (member.brawlers.length > 0 || num(member.playerStats?.brawlerCount) === 0);

function applyEditorialToIssue(issue, editorialInput, roster) {
  const editorial = sanitizeEditorial(editorialInput);
  const index = rosterIndex(roster);
  let chapters = issue.chapters.map((item) => ({ ...item }));
  const hidden = new Set(editorial.hiddenChapterIds);
  if (hidden.size) chapters = chapters.filter((item) => !hidden.has(item.id) && !hidden.has(item.type));
  if (editorial.chapterOrder.length) {
    const order = new Map(editorial.chapterOrder.map((id, i) => [id, i]));
    chapters = chapters
      .map((item, i) => ({ item, rank: order.has(item.id) ? order.get(item.id) : order.has(item.type) ? order.get(item.type) : 1000 + i }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ item }) => item);
  }
  let heroBrawler = issue.heroBrawler;
  let heroBrawlerId = issue.heroBrawlerId;
  if (editorial.heroBrawlerId !== null && editorial.heroBrawlerId !== undefined) {
    const entry = index.find(editorial.heroBrawlerId);
    if (entry) { heroBrawler = publicBrawler(entry); heroBrawlerId = entry.id ?? editorial.heroBrawlerId; }
    else if (!editorial.heroBrawlerId) { heroBrawler = null; heroBrawlerId = null; }
  }
  chapters = chapters.map((item) => ({
    ...item,
    ...(item.type === 'cover' || item.type === 'final-card'
      ? { brawler: editorial.heroBrawlerId === null || editorial.heroBrawlerId === undefined ? item.brawler : heroBrawler }
      : {}),
    title: editorial.customTitles[item.id] || editorial.customTitles[item.type] || item.title,
    description: editorial.customDescriptions[item.id] || editorial.customDescriptions[item.type] || item.description,
  }));
  const knownChapterKeys = new Set(issue.chapters.flatMap((item) => [item.id, item.type]));
  const pruneMap = (map) => Object.fromEntries(Object.entries(map).filter(([key]) => knownChapterKeys.has(key)));
  const prunedEditorial = {
    ...editorial,
    chapterOrder: editorial.chapterOrder.filter((id) => knownChapterKeys.has(id)),
    hiddenChapterIds: editorial.hiddenChapterIds.filter((id) => knownChapterKeys.has(id)),
    customTitles: pruneMap(editorial.customTitles),
    customDescriptions: pruneMap(editorial.customDescriptions),
  };
  return sanitizeJournalIssue({
    ...issue,
    title: editorial.title || issue.title,
    subtitle: editorial.subtitle ?? issue.subtitle,
    periodStart: editorial.periodStart || issue.periodStart,
    periodEnd: editorial.periodEnd || issue.periodEnd,
    heroBrawlerId,
    heroBrawler,
    chapters,
    soundtrack: editorial.soundtrack,
    editorial: {
      ...prunedEditorial,
      title: editorial.title || issue.title,
      subtitle: editorial.subtitle ?? issue.subtitle,
      periodStart: editorial.periodStart || issue.periodStart,
      periodEnd: editorial.periodEnd || issue.periodEnd,
      heroBrawlerId,
    },
  }, { admin: true });
}
export const applyJournalEditorial = applyEditorialToIssue;

function resolvePeriod(options, nowMs, defaultDays = 7) {
  const editorial = isObject(options.editorial) ? options.editorial : {};
  let periodEnd = dateOnly(options.periodEnd || editorial.periodEnd) || new Date(nowMs).toISOString().slice(0, 10);
  let periodStart = dateOnly(options.periodStart || editorial.periodStart)
    || new Date(Date.parse(`${periodEnd}T00:00:00Z`) - (defaultDays - 1) * DAY).toISOString().slice(0, 10);
  if (periodStart > periodEnd) [periodStart, periodEnd] = [periodEnd, periodStart];
  return { periodStart, periodEnd };
}

// ---------------------------------------------------------------------------
// Temporada
// ---------------------------------------------------------------------------
export function getSeasonState(settingsOrStore, nowValue) {
  const settings = isObject(settingsOrStore?.settings) ? settingsOrStore.settings : (isObject(settingsOrStore) ? settingsOrStore : {});
  const season = isObject(settings.season) ? settings.season : {};
  const name = cleanText(season.name || season.title, 100) || null;
  const start = dateOnly(season.start || season.startDate || season.startsAt || season.periodStart);
  const end = dateOnly(season.end || season.endDate || season.endsAt || season.periodEnd);
  const missing = [];
  if (!name) missing.push('nome');
  if (!start) missing.push('início');
  if (!end) missing.push('fim');
  if (start && end && start > end) missing.push('período válido');
  const available = missing.length === 0;
  const nowMs = parseBattleTime(nowValue) ?? Date.now();
  let daysRemaining = null; let elapsedPercent = null; let phase = null;
  if (available) {
    const startMs = periodStartMs(start); const endMs = periodEndExclusiveMs(end);
    daysRemaining = Math.max(0, Math.ceil((endMs - nowMs) / DAY));
    elapsedPercent = clampInt(((nowMs - startMs) / Math.max(1, endMs - startMs)) * 100, 0, 100);
    phase = nowMs < startMs ? 'upcoming' : nowMs >= endMs ? 'finished' : 'active';
  }
  return {
    available,
    configured: available,
    name,
    start,
    end,
    periodStart: start,
    periodEnd: end,
    missing,
    phase,
    phaseLabel: phase === 'active' ? 'Em andamento' : phase === 'upcoming' ? 'Ainda não começou' : phase === 'finished' ? 'Encerrada' : null,
    daysRemaining,
    elapsedPercent,
    message: available
      ? `Temporada ${name}: ${formatDateBR(start)} a ${formatDateBR(end)}.`
      : `Temporada ainda não configurada: falta ${missing.join(', ')}. Nenhuma data foi inventada.`,
  };
}

export function buildSeasonJournal(a, b, c) {
  const { store, roster, options } = normalizeStoreArgs(a, b, c);
  const season = getSeasonState(store, options.now);
  if (!season.available) return null;
  return buildWeeklyJournal(store, roster, {
    ...options,
    type: 'season',
    periodStart: season.start,
    periodEnd: season.end,
    title: options.title || `Temporada ${season.name}`,
    subtitle: options.subtitle || `Retrospectiva da temporada ${season.name}, de ${formatDateBR(season.start)} a ${formatDateBR(season.end)}.`,
  });
}

// ---------------------------------------------------------------------------
// Edição semanal (e de temporada, com type:'season')
// ---------------------------------------------------------------------------
export function buildWeeklyJournal(a, b, c) {
  const { store, roster, options } = normalizeStoreArgs(a, b, c);
  const nowMs = parseBattleTime(options.now) ?? Date.now();
  const nowISO = new Date(nowMs).toISOString();
  const type = options.type === 'season' ? 'season' : 'weekly';
  const { periodStart, periodEnd } = resolvePeriod(options, nowMs, 7);
  const startMs = periodStartMs(periodStart);
  const endExclusiveMs = periodEndExclusiveMs(periodEnd);
  const index = rosterIndex(roster);
  const members = activeMembers(store);
  const named = namedMembers(members);
  const omitted = [];
  const anomalies = [];
  const chapters = [];
  const omit = (chapterType, reason) => omitted.push({ type: chapterType, reason });

  // Troféus atuais e cobertura
  const withTrophies = members.filter((m) => num(m.currentTrophies) !== null);
  const totalTrophies = withTrophies.reduce((sum, m) => sum + Number(m.currentTrophies), 0);
  const trophyCoverage = coverage(withTrophies.length, members.length,
    `${withTrophies.length} de ${members.length} perfis ativos com leitura de troféus`);

  // Evolução por membro
  const gains = [];
  for (const member of members) {
    const result = windowGain(historyPoints(member), startMs, endExclusiveMs);
    if (result) gains.push({ member, name: memberName(member), ...result });
  }
  const growthCoverage = coverage(gains.length, members.length,
    `${gains.length} de ${members.length} perfis com evolução comparável no período`);
  const growthPercent = members.length ? gains.length / members.length : 0;
  const houseGrowthClosed = growthPercent >= 0.9 && gains.length >= 1;
  const houseGrowthSample = !houseGrowthClosed && gains.length >= 3 && growthPercent >= 0.5;
  const totalGain = gains.reduce((sum, item) => sum + item.gain, 0);
  const sortedGains = gains.slice().sort((x, y) => y.gain - x.gain
    || (num(y.member.currentTrophies) ?? -1) - (num(x.member.currentTrophies) ?? -1)
    || compareText(x.name, y.name)
    || compareText(x.member.id, y.member.id));
  const positiveNamedGains = sortedGains.filter((item) => item.gain > 0 && item.member.publicProfileSettings?.public !== false);

  // Batalhas observadas
  const { records: battleRecords, membersWithRecords } = battlesInWindow(members, startMs, endExclusiveMs);
  const battleCoverage = coverage(membersWithRecords, members.length,
    `${membersWithRecords} de ${members.length} perfis com registros de batalha no período`);
  const brawlerCounts = countBy(battleRecords, (r) => r.brawlerName);
  const modeCounts = countBy(battleRecords, (r) => r.mode);

  // Coleções
  const withCollection = members.filter(hasCollectionData);
  const collectionCoverage = coverage(withCollection.length, members.length,
    `${withCollection.length} de ${members.length} perfis com coleção sincronizada`);
  const ownedTotals = new Map();
  for (const member of withCollection) {
    for (const owned of ownedBrawlers(member)) {
      const name = cleanText(owned.name, 80);
      const current = ownedTotals.get(name) || { name, trophies: 0, owners: 0, withTrophies: 0 };
      current.owners += 1;
      if (num(owned.trophies) !== null) { current.trophies += Number(owned.trophies); current.withTrophies += 1; }
      ownedTotals.set(name, current);
    }
  }
  const ownedRanking = [...ownedTotals.values()]
    .sort((x, y) => y.trophies - x.trophies || y.owners - x.owners || compareText(x.name, y.name));

  // Representantes ocupados / reservados / disponíveis
  const occupiedKeys = new Set(members.map((m) => m.representedBrawlerKey).filter(Boolean));
  const occupiedNames = new Set(members.map((m) => String(m.representedBrawlerName || '').toLowerCase()).filter(Boolean));
  const occupied = roster.filter((entry) => occupiedKeys.has(entry.key) || occupiedNames.has(String(entry.name).toLowerCase())).length;
  const activeApplicationStatuses = new Set(['PENDING', 'IN_REVIEW', 'NEEDS_INFORMATION', 'APPROVED', 'AWAITING_WHATSAPP']);
  const reservedKeys = new Set(asArray(store.applications)
    .filter((app) => activeApplicationStatuses.has(app?.status) && !app.archivedAt)
    .map((app) => app.desiredBrawlerKey).filter(Boolean));
  const reserved = roster.filter((entry) => reservedKeys.has(entry.key)
    && !occupiedKeys.has(entry.key) && !occupiedNames.has(String(entry.name).toLowerCase())).length;
  const available = Math.max(0, roster.length - occupied - reserved);

  const spotlightBrawlerName = brawlerCounts[0]?.name || ownedRanking[0]?.name || null;
  const heroEntry = index.find(options.heroBrawlerId || options.editorial?.heroBrawlerId)
    || index.find(spotlightBrawlerName)
    || index.find(positiveNamedGains[0]?.member.representedBrawlerId || positiveNamedGains[0]?.member.representedBrawlerName)
    || roster[0] || null;
  const heroBrawler = publicBrawler(heroEntry);

  const periodLabel = `${formatDateBR(periodStart)} a ${formatDateBR(periodEnd)}`;
  const title = cleanText(options.title || options.editorial?.title, 140)
    || (type === 'season' ? 'Temporada STAR PARK' : 'Jornal STAR PARK');
  const subtitle = cleanText(options.subtitle || options.editorial?.subtitle, 240)
    || `A semana da House em números reais, de ${periodLabel}.`;

  // 1. Capa
  chapters.push(chapter({
    type: 'cover',
    kicker: type === 'season' ? 'Retrospectiva da temporada' : 'Edição da semana',
    title,
    value: members.length || null,
    unit: members.length ? 'membros ativos' : null,
    description: subtitle,
    accent: 'blue',
    coverage: trophyCoverage,
    source: 'Perfis ativos da House',
    items: [
      { label: 'Período', value: periodLabel },
      { label: 'Membros ativos', value: members.length },
      ...(battleRecords.length ? [{ label: 'Registros de batalha observados', value: battleRecords.length }] : []),
      { label: 'Representantes ocupados', value: occupied },
    ],
    brawler: heroBrawler,
  }));

  // 2. Números da House
  if (members.length) {
    chapters.push(chapter({
      type: 'house-numbers',
      kicker: 'A House em números',
      title: withTrophies.length === members.length
        ? 'A força da House em troféus'
        : 'Troféus somados nos perfis com leitura',
      value: withTrophies.length ? totalTrophies : members.length,
      unit: withTrophies.length ? 'troféus' : 'membros ativos',
      description: withTrophies.length === members.length
        ? `Soma dos troféus atuais dos ${members.length} perfis ativos.`
        : `Soma parcial e honesta: ${withTrophies.length} de ${members.length} perfis ativos têm leitura válida de troféus. O restante não entrou na conta.`,
      accent: 'purple',
      coverage: trophyCoverage,
      source: 'Troféus atuais sincronizados dos perfis ativos',
      items: [
        { label: 'Membros ativos', value: members.length },
        { label: 'Perfis com leitura de troféus', value: withTrophies.length },
        ...(withTrophies.length ? [{ label: 'Média por perfil com leitura', value: Math.round(totalTrophies / withTrophies.length), unit: 'troféus' }] : []),
        { label: 'Representantes ocupados', value: occupied },
        { label: 'Brawlers reservados', value: reserved },
        { label: 'Brawlers disponíveis', value: available },
        { label: 'Brawlers no catálogo', value: roster.length },
      ],
      brawler: heroBrawler,
    }));
  } else omit('house-numbers', 'Nenhum membro ativo no período.');

  // 3. Crescimento da House
  if (houseGrowthClosed || houseGrowthSample) {
    chapters.push(chapter({
      type: 'house-growth',
      kicker: 'Evolução do período',
      title: houseGrowthClosed
        ? (totalGain >= 0 ? 'A House andou para frente' : 'A semana pediu fôlego')
        : 'Evolução entre os perfis cobertos',
      value: totalGain,
      unit: 'troféus',
      description: houseGrowthClosed
        ? `Fechamento com cobertura de ${growthCoverage.percent}%: ${gains.length} de ${members.length} perfis têm registros comparáveis entre o início e o fim do período.`
        : `Amostra parcial, sem fechar a House: a soma vale só para os ${gains.length} perfis com evolução comparável, de ${members.length} ativos (${growthCoverage.percent}%).`,
      accent: totalGain >= 0 ? 'green' : 'orange',
      coverage: growthCoverage,
      source: 'Histórico de troféus com ponto fronteira antes ou dentro do período',
      items: [
        { label: 'Perfis comparáveis', value: gains.length },
        { label: 'Perfis ativos', value: members.length },
        { label: 'Cobertura', value: growthCoverage.percent, unit: '%' },
        { label: 'Fechamento da House', value: houseGrowthClosed ? 'Sim, cobertura de pelo menos 90%' : 'Não, amostra parcial' },
      ],
      brawler: heroBrawler,
      series: [
        { label: formatDateBR(periodStart), at: periodStart, value: 0 },
        { label: formatDateBR(periodEnd), at: periodEnd, value: totalGain },
      ],
    }));
  } else omit('house-growth', `Cobertura de evolução insuficiente (${gains.length} de ${members.length} perfis comparáveis).`);

  // 4. Destaque de membro (maior evolução)
  const spotlight = positiveNamedGains[0] || null;
  if (spotlight) {
    const repEntry = index.find(spotlight.member.representedBrawlerId || spotlight.member.representedBrawlerKey || spotlight.member.representedBrawlerName);
    chapters.push(chapter({
      type: 'member-spotlight',
      kicker: 'Maior evolução',
      title: 'O nome da semana',
      value: spotlight.gain,
      unit: 'troféus',
      description: `De ${fmt(spotlight.startTrophies)} para ${fmt(spotlight.endTrophies)} troféus entre ${formatDateBR(spotlight.startAt.slice(0, 10))} e ${formatDateBR(spotlight.endAt.slice(0, 10))}, com ${spotlight.samples} registro(s) comparável(is). Empates são resolvidos por troféus atuais e nome.`,
      accent: 'gold',
      coverage: growthCoverage,
      source: 'Histórico de troféus do perfil',
      items: [
        { label: 'Membro', name: spotlight.name, value: spotlight.gain, unit: 'troféus' },
        { label: 'Início do período', value: spotlight.startTrophies, date: spotlight.startAt.slice(0, 10) },
        { label: 'Fim do período', value: spotlight.endTrophies, date: spotlight.endAt.slice(0, 10) },
        ...(spotlight.member.representedBrawlerName ? [{ label: 'Representante', name: cleanText(spotlight.member.representedBrawlerName, 80) }] : []),
      ],
      brawler: publicBrawler(repEntry, spotlight.member.representedBrawlerName) || heroBrawler,
    }));
  } else omit('member-spotlight', 'Nenhuma evolução positiva comparável no período.');

  // 5. Top 5 evolução
  if (positiveNamedGains.length) {
    chapters.push(chapter({
      type: 'top-growth',
      kicker: 'Ranking de evolução',
      title: 'Quem mais subiu no período',
      value: positiveNamedGains[0].gain,
      unit: 'troféus',
      description: `Top ${Math.min(5, positiveNamedGains.length)} entre os perfis com evolução comparável. Empates seguem troféus atuais, nome e identificador interno, sempre na mesma ordem.`,
      accent: 'cyan',
      coverage: growthCoverage,
      source: 'Histórico de troféus dos perfis ativos',
      items: positiveNamedGains.slice(0, 5).map((item, i) => ({
        rank: i + 1,
        name: item.name,
        value: item.gain,
        unit: 'troféus',
        trophies: num(item.member.currentTrophies),
        detail: item.member.representedBrawlerName ? `Representa ${cleanText(item.member.representedBrawlerName, 80)}` : null,
        brawler: publicBrawler(index.find(item.member.representedBrawlerId || item.member.representedBrawlerKey || item.member.representedBrawlerName), item.member.representedBrawlerName),
      })),
      brawler: heroBrawler,
    }));
  } else omit('top-growth', 'Nenhuma evolução positiva comparável no período.');

  // 6. Brawler em destaque
  if (brawlerCounts.length) {
    const top = brawlerCounts[0];
    const entry = index.find(top.name);
    chapters.push(chapter({
      type: 'brawler-spotlight',
      kicker: 'Brawler em destaque',
      title: `${cleanText(top.name, 80)} foi o mais observado`,
      value: top.count,
      unit: 'registros de batalha',
      description: `Registros observados no período${entry ? ` · ${translateRarity(entry.rarity) || 'raridade não informada'} · ${translateClass(entry.class) || 'classe não informada'}` : ''}. Registros observados não são partidas únicas.`,
      accent: 'pink',
      coverage: battleCoverage,
      source: 'Registros de batalha observados no período',
      items: [
        { label: 'Brawler', name: cleanText(top.name, 80), value: top.count, unit: 'registros' },
        ...(entry ? [{ label: 'Raridade', value: translateRarity(entry.rarity) }, { label: 'Classe', value: translateClass(entry.class) }] : []),
      ],
      brawler: publicBrawler(entry, top.name),
    }));
  } else if (ownedRanking.length && ownedRanking[0].withTrophies > 0) {
    const top = ownedRanking[0];
    const entry = index.find(top.name);
    chapters.push(chapter({
      type: 'brawler-spotlight',
      kicker: 'Brawler em destaque',
      title: `${cleanText(top.name, 80)} soma mais troféus nas coleções`,
      value: top.trophies,
      unit: 'troféus nas coleções',
      description: `Sem registros de batalha no período, o destaque vem das coleções sincronizadas, somando troféus em ${top.owners} perfil(is).`,
      accent: 'pink',
      coverage: collectionCoverage,
      source: 'Coleções sincronizadas dos perfis ativos',
      items: [
        { label: 'Brawler', name: cleanText(top.name, 80), value: top.trophies, unit: 'troféus' },
        { label: 'Perfis que têm o Brawler', value: top.owners },
      ],
      brawler: publicBrawler(entry, top.name),
    }));
  } else omit('brawler-spotlight', 'Sem registros de batalha nem coleções sincronizadas no período.');

  // 7. Top Brawlers observados
  if (brawlerCounts.length) {
    chapters.push(chapter({
      type: 'top-brawlers',
      kicker: 'Mais observados',
      title: 'Os Brawlers da semana',
      value: brawlerCounts[0].count,
      unit: 'registros',
      description: 'Contagem de registros de batalha observados por Brawler. A mesma partida pode aparecer em mais de um perfil, então não são partidas únicas.',
      accent: 'purple',
      coverage: battleCoverage,
      source: 'Registros de batalha observados no período',
      items: brawlerCounts.slice(0, 5).map((item, i) => {
        const entry = index.find(item.name);
        return {
          rank: i + 1, name: cleanText(item.name, 80), value: item.count, unit: 'registros',
          rarity: translateRarity(entry?.rarity), class: translateClass(entry?.class),
          brawler: publicBrawler(entry, item.name),
        };
      }),
      brawler: publicBrawler(index.find(brawlerCounts[0].name), brawlerCounts[0].name),
    }));
  } else omit('top-brawlers', 'Sem registros de batalha no período.');

  // 8. Modo em destaque
  if (modeCounts.length) {
    const top = modeCounts[0];
    chapters.push(chapter({
      type: 'mode',
      kicker: 'Modo em destaque',
      title: modeCounts.length > 1 && modeCounts[1].count === top.count ? 'Empate no topo dos registros' : `${translateMode(top.name)} liderou os registros`,
      value: top.count,
      unit: 'registros',
      description: modeCounts.length > 1 && modeCounts[1].count === top.count ? 'Dois ou mais modos dividiram a maior presença nos registros observados.' : `De ${fmt(battleRecords.length)} registros observados, o modo mais presente foi ${translateMode(top.name)}.`,
      accent: 'orange',
      coverage: battleCoverage,
      source: 'Registros de batalha observados no período',
      items: modeCounts.slice(0, 5).map((item, i) => ({
        rank: i + 1, name: translateMode(item.name), mode: translateMode(item.name),
        value: item.count, unit: 'registros',
        percent: battleRecords.length ? Math.round((item.count / battleRecords.length) * 100) : 0,
      })),
      brawler: heroBrawler,
    }));
  } else omit('mode', 'Sem registros de batalha com modo no período.');

  // 9. Batalhas observadas
  if (battleRecords.length) {
    let wins = 0; let losses = 0; let draws = 0; let decided = 0;
    for (const record of battleRecords) {
      const result = String(record.result || '').toLowerCase();
      if (result === 'victory' || result === 'win') { wins += 1; decided += 1; }
      else if (result === 'defeat' || result === 'loss') { losses += 1; decided += 1; }
      else if (result === 'draw') { draws += 1; decided += 1; }
    }
    chapters.push(chapter({
      type: 'battles',
      kicker: 'Ritmo de batalha',
      title: 'O ritmo da batalha',
      value: battleRecords.length,
      unit: 'registros observados',
      description: 'São registros observados nos históricos dos membros, não partidas únicas: a mesma partida pode ser vista em mais de um perfil e o histórico guarda só os registros recentes.',
      accent: 'red',
      coverage: battleCoverage,
      source: 'Históricos de batalha sincronizados',
      items: [
        { label: 'Registros observados', value: battleRecords.length },
        { label: 'Vitórias registradas', value: wins },
        { label: 'Derrotas registradas', value: losses },
        { label: 'Empates registrados', value: draws },
        ...(decided ? [{ label: 'Vitórias entre resultados decididos', value: Math.round((wins / decided) * 100), unit: '%' }] : []),
        { label: 'Perfis com registros', value: membersWithRecords },
      ],
      brawler: heroBrawler,
    }));
  } else omit('battles', 'Sem registros de batalha observados no período.');

  // 10. Movimentação de clubes (anomalias fora do público, quedas sem celebração)
  const clubs = asArray(store.clubs).filter((club) => club && !club.archivedAt);
  const clubMovements = [];
  let clubsComparable = 0;
  for (const club of clubs) {
    const points = asArray(club.trophyHistory)
      .map((point) => ({ at: parseBattleTime(point?.capturedAt || point?.at), trophies: num(point?.trophies) }))
      .filter((point) => point.at !== null && point.trophies !== null)
      .sort((x, y) => x.at - y.at);
    const result = windowGain(points, startMs, endExclusiveMs);
    if (!result) continue;
    clubsComparable += 1;
    const percentChange = result.startTrophies > 0 ? (result.gain / result.startTrophies) * 100 : null;
    const anomalous = Math.abs(result.gain) > 50000 || (percentChange !== null && Math.abs(percentChange) > 25);
    if (anomalous) {
      anomalies.push({
        type: 'club-movement',
        clubName: cleanDisplayName(club.name || 'Clube sem nome', 80),
        delta: result.gain,
        percent: percentChange === null ? null : Math.round(percentChange * 10) / 10,
        startTrophies: result.startTrophies,
        endTrophies: result.endTrophies,
        reason: 'Variação extrema exige revisão administrativa antes de qualquer publicação.',
        status: 'REQUIRES_REVIEW',
        statusLabel: 'Exige revisão',
      });
      continue;
    }
    clubMovements.push({ club, name: cleanDisplayName(club.name || 'Clube sem nome', 80), ...result, percentChange });
  }
  const clubCoverage = coverage(clubsComparable, clubs.length,
    `${clubsComparable} de ${clubs.length} clubes com movimentação comparável`);
  const positiveClubs = clubMovements.filter((item) => item.gain > 0)
    .sort((x, y) => y.gain - x.gain || compareText(x.name, y.name));
  if (positiveClubs.length) {
    chapters.push(chapter({
      type: 'club-movement',
      kicker: 'Rede de Clubes',
      title: `${positiveClubs[0].name} puxou a rede`,
      value: positiveClubs[0].gain,
      unit: 'troféus',
      description: 'Somente altas confiáveis entram no Jornal. Quedas não são celebradas e variações extremas ficam fora do público até revisão administrativa.',
      accent: 'green',
      coverage: clubCoverage,
      source: 'Histórico de troféus dos clubes cadastrados',
      items: positiveClubs.slice(0, 5).map((item, i) => ({
        rank: i + 1, name: item.name, clubName: item.name, value: item.gain, unit: 'troféus',
        trophies: item.endTrophies,
        percent: item.percentChange === null ? null : Math.round(item.percentChange * 10) / 10,
        detail: item.club.type ? translateStatus(item.club.type) : null,
      })),
      brawler: heroBrawler,
    }));
  } else omit('club-movement', anomalies.length
    ? 'Movimentação de clubes retida para revisão ou sem alta confiável no período.'
    : 'Sem alta confiável de clube no período.');

  // 11. Novos membros
  const newMembers = named.filter((member) => {
    const at = parseBattleTime(member.joinedAt);
    return at !== null && at >= startMs && at < endExclusiveMs;
  }).sort((x, y) => parseBattleTime(x.joinedAt) - parseBattleTime(y.joinedAt) || compareText(memberName(x), memberName(y)));
  if (newMembers.length) {
    chapters.push(chapter({
      type: 'new-members',
      kicker: 'Gente nova na House',
      title: newMembers.length === 1 ? 'Uma cara nova na arena' : 'Gente nova na arena',
      value: newMembers.length,
      unit: newMembers.length === 1 ? 'novo membro' : 'novos membros',
      description: 'Entradas registradas no período, pela data oficial de entrada de cada perfil.',
      accent: 'cyan',
      coverage: coverage(newMembers.length, members.length, `${newMembers.length} entradas entre ${members.length} membros ativos`),
      source: 'Data de entrada dos perfis ativos',
      items: newMembers.slice(0, 10).map((member) => ({
        name: memberName(member),
        joinedAt: dateOnly(member.joinedAt),
        date: dateOnly(member.joinedAt),
        detail: member.representedBrawlerName ? `Representa ${cleanText(member.representedBrawlerName, 80)}` : null,
        brawler: publicBrawler(index.find(member.representedBrawlerId || member.representedBrawlerKey || member.representedBrawlerName), member.representedBrawlerName),
      })),
      brawler: publicBrawler(index.find(newMembers[0].representedBrawlerId || newMembers[0].representedBrawlerName), newMembers[0].representedBrawlerName) || heroBrawler,
    }));
  } else omit('new-members', 'Nenhuma entrada registrada no período.');

  // 12. Meta coletiva
  const goals = asArray(store.settings?.collectiveGoals)
    .filter((goal) => goal?.status === 'ACTIVE' && num(goal.target) > 0 && cleanText(goal.title, 100))
    .sort((x, y) => compareText(x.createdAt, y.createdAt) || compareText(x.title, y.title));
  const goal = goals[0] || null;
  if (goal) {
    const target = Number(goal.target);
    const current = goal.metric === 'members' ? members.length : (withTrophies.length ? totalTrophies : null);
    if (current !== null) {
      const progress = clampInt((current / target) * 100, 0, 100);
      const goalCoverage = goal.metric === 'members'
        ? coverage(members.length, members.length, 'contagem completa de membros ativos')
        : trophyCoverage;
      chapters.push(chapter({
        type: 'goal',
        kicker: 'Meta coletiva',
        title: cleanText(goal.title, 120),
        value: progress,
        unit: '% da meta',
        description: cleanText(goal.description, 400)
          || (goal.metric === 'members'
            ? `${fmt(current)} de ${fmt(target)} membros.`
            : `${fmt(current)} de ${fmt(target)} troféus${withTrophies.length < members.length ? `, somados nos ${withTrophies.length} perfis com leitura` : ''}.`),
        accent: 'gold',
        coverage: goalCoverage,
        source: 'Meta coletiva ativa configurada pela administração',
        items: [
          { label: 'Atual', value: current, current },
          { label: 'Meta', value: target, target },
          { label: 'Faltam', value: Math.max(0, target - current), remaining: Math.max(0, target - current) },
          { label: 'Progresso', value: progress, unit: '%', percent: progress },
        ],
        brawler: heroBrawler,
        series: [{ label: 'Progresso', value: progress }],
      }));
    } else omit('goal', 'Meta ativa sem leitura atual confiável.');
  } else omit('goal', 'Nenhuma meta coletiva ativa configurada.');

  // 13. Próximo evento
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const upcoming = asArray(store.events)
    .filter((event) => event?.status === 'PUBLISHED' && dateOnly(event.date) && dateOnly(event.date) >= today && cleanText(event.title, 120))
    .sort((x, y) => compareText(x.date, y.date) || compareText(x.time, y.time) || compareText(x.title, y.title))[0] || null;
  if (upcoming) {
    chapters.push(chapter({
      type: 'next-event',
      kicker: 'Próximo encontro',
      title: cleanText(upcoming.title, 120),
      value: formatDateBR(upcoming.date),
      unit: cleanText(upcoming.time, 10) ? `às ${cleanText(upcoming.time, 10)}` : null,
      description: cleanText(upcoming.description, 500) || 'Evento publicado no calendário da House.',
      accent: 'orange',
      coverage: coverage(1, 1, 'evento publicado no calendário'),
      source: 'Calendário de eventos publicado',
      items: [
        { label: 'Evento', name: cleanText(upcoming.title, 120), date: dateOnly(upcoming.date), time: cleanText(upcoming.time, 10) || null },
        ...(upcoming.type ? [{ label: 'Tipo', value: cleanText(upcoming.type, 60) }] : []),
      ],
      brawler: heroBrawler,
    }));
  } else omit('next-event', 'Nenhum próximo evento publicado.');

  // 14. Carta final
  chapters.push(chapter({
    type: 'final-card',
    kicker: 'Carta final',
    title: 'A Arena é nossa',
    value: null,
    unit: null,
    description: spotlight
      ? `O período fica marcado pela subida de ${spotlight.name}. Cada número desta edição veio dos registros reais da House, com a cobertura mostrada capítulo a capítulo.`
      : 'Cada número desta edição veio dos registros reais da House, com a cobertura mostrada capítulo a capítulo. O que não tinha dado confiável ficou de fora.',
    accent: 'blue',
    coverage: trophyCoverage,
    source: 'Resumo dos capítulos desta edição',
    items: [
      { label: 'Período', value: periodLabel },
      { label: 'Membros ativos', value: members.length },
      ...(houseGrowthClosed || houseGrowthSample ? [{ label: houseGrowthClosed ? 'Evolução da House' : 'Evolução entre perfis cobertos', value: totalGain, unit: 'troféus' }] : []),
      ...(battleRecords.length ? [{ label: 'Registros de batalha observados', value: battleRecords.length }] : []),
      ...(newMembers.length ? [{ label: 'Novos membros', value: newMembers.length }] : []),
      { label: 'Representantes ocupados', value: occupied },
      { label: 'Brawlers disponíveis', value: available },
    ],
    brawler: heroBrawler,
  }));

  const occupiedCounts = countBy(members, (member) => member.representedBrawlerName);
  const occupiedBrawlers = occupiedCounts.map((item) => publicBrawler(index.find(item.name), item.name));
  const battleBrawlers = brawlerCounts.map((item) => publicBrawler(index.find(item.name), item.name));
  const ownedArtBrawlers = ownedRanking.map((item) => publicBrawler(index.find(item.name), item.name));
  const gainBrawlers = positiveNamedGains.map((item) => publicBrawler(
    index.find(item.member.representedBrawlerId || item.member.representedBrawlerKey || item.member.representedBrawlerName),
    item.member.representedBrawlerName,
  ));
  const winnerCounts = countBy(battleRecords.filter((record) => ['victory', 'win'].includes(String(record.result || '').toLowerCase())), (record) => record.brawlerName);
  const winnerBrawlers = winnerCounts.map((item) => publicBrawler(index.find(item.name), item.name));
  const topMode = modeCounts[0]?.name || null;
  const modeRecords = topMode ? battleRecords.filter((record) => record.mode === topMode) : [];
  const modeWinnerBrawlers = countBy(modeRecords.filter((record) => ['victory', 'win'].includes(String(record.result || '').toLowerCase())), (record) => record.brawlerName)
    .map((item) => publicBrawler(index.find(item.name), item.name));
  const modeBrawlers = countBy(modeRecords, (record) => record.brawlerName)
    .map((item) => publicBrawler(index.find(item.name), item.name));
  const clubBrawlers = positiveClubs.length
    ? countBy(members.filter((member) => cleanDisplayName(member.playerStats?.club?.name || '', 80) === positiveClubs[0].name),
      (member) => member.representedBrawlerName).map((item) => publicBrawler(index.find(item.name), item.name))
    : [];
  const newBrawlers = newMembers.map((member) => publicBrawler(
    index.find(member.representedBrawlerId || member.representedBrawlerKey || member.representedBrawlerName),
    member.representedBrawlerName,
  ));
  distributeChapterArt(chapters, {
    cover: { candidates: [heroBrawler], fixed: true, allowHero: true, pose: 'model', placement: 'center', reason: 'Brawler escolhido para a capa.' },
    'house-numbers': { candidates: [occupiedBrawlers, ownedArtBrawlers, battleBrawlers], pose: 'portrait', placement: 'right', reason: 'Representante mais ocupado da House.' },
    'house-growth': { candidates: [gainBrawlers.slice(1), gainBrawlers, occupiedBrawlers], pose: 'bordered', placement: 'left', reason: 'Representante de uma das maiores evoluções, sem repetir o destaque seguinte.' },
    'member-spotlight': { candidates: [gainBrawlers[0]], fixed: true, pose: 'model', placement: 'center', reason: 'Representante do membro de maior evolução.' },
    'top-growth': { candidates: [gainBrawlers.slice(1), gainBrawlers], pose: 'portrait', placement: 'right', reason: 'Arte de apoio do ranking; cada linha mostra o representante do membro.' },
    'brawler-spotlight': { candidates: [battleBrawlers[0] || ownedArtBrawlers[0]], fixed: true, pose: 'model', placement: 'center', reason: 'Brawler em destaque nos registros ou nas coleções.' },
    'top-brawlers': { candidates: [battleBrawlers.slice(1), battleBrawlers], pose: 'portrait', placement: 'left', reason: 'Cada carta usa o próprio Brawler; o fundo evita repetir o destaque anterior.' },
    mode: { candidates: [modeWinnerBrawlers, modeBrawlers, battleBrawlers], pose: 'bordered', placement: 'left', reason: 'Brawler com mais vitórias registradas no modo em destaque.' },
    battles: { candidates: [winnerBrawlers, battleBrawlers], pose: 'model', placement: 'right', reason: 'Brawler com mais vitórias registradas no período.' },
    'club-movement': { candidates: [clubBrawlers, occupiedBrawlers, ownedArtBrawlers], pose: 'portrait', placement: 'left', reason: 'Representante mais comum entre membros do clube em alta.' },
    'new-members': { candidates: [newBrawlers], fixed: true, pose: 'model', placement: 'right', reason: 'Representante de quem chegou; cada adesivo mostra o seu.' },
    goal: { candidates: [ownedArtBrawlers, occupiedBrawlers, battleBrawlers], pose: 'bordered', placement: 'right', reason: 'Brawler que mais soma troféus nas coleções.' },
    'next-event': { candidates: [battleBrawlers, ownedArtBrawlers, occupiedBrawlers], pose: 'portrait', placement: 'left', reason: 'Presença forte da semana convidando para o próximo encontro.' },
    'final-card': { candidates: [heroBrawler], fixed: true, allowHero: true, pose: 'portrait', placement: 'center', reason: 'Brawler da capa volta só como assinatura do fechamento, em outra pose.' },
  }, { hero: heroBrawler, pool: [battleBrawlers, ownedArtBrawlers, occupiedBrawlers, gainBrawlers, newBrawlers, roster.map((entry) => publicBrawler(entry))] });

  const issue = sanitizeJournalIssue({
    id: options.id || null,
    schemaVersion: 2,
    type,
    status: ISSUE_STATUSES.has(String(options.status || '').toUpperCase()) ? String(options.status).toUpperCase() : 'GENERATED',
    title,
    subtitle,
    periodStart,
    periodEnd,
    heroBrawlerId: heroEntry?.id ?? options.heroBrawlerId ?? options.editorial?.heroBrawlerId ?? null,
    heroBrawler,
    chapters,
    receipt: {
      generatedAt: nowISO,
      periodStart,
      periodEnd,
      activeMembers: members.length,
      registeredClubs: clubs.length,
      coverage: {
        trophies: trophyCoverage,
        growth: growthCoverage,
        battles: battleCoverage,
        collections: collectionCoverage,
        clubs: clubCoverage,
      },
      sources: [
        'Perfis ativos e histórico de troféus',
        'Registros de batalha observados',
        'Coleções sincronizadas',
        'Histórico de troféus dos clubes cadastrados',
        'Calendário e metas configurados pela administração',
      ],
      omittedChapters: omitted,
      anomalies,
      notes: [
        houseGrowthClosed
          ? 'Crescimento da House fechado com cobertura de pelo menos 90%.'
          : 'Crescimento da House não fechado: cobertura abaixo de 90% ou amostra fraca.',
        'Batalhas são registros observados, não partidas únicas.',
        ...(anomalies.length ? ['Há movimentação de clube retida para revisão administrativa.'] : []),
      ],
      legacy: false,
    },
    snapshotAt: nowISO,
    publishedAt: null,
    updatedAt: nowISO,
    editorial: {
      title, subtitle, periodStart, periodEnd,
      heroBrawlerId: heroEntry?.id ?? null,
      chapterOrder: [], hiddenChapterIds: [], customTitles: {}, customDescriptions: {}, soundtrack: null,
    },
  }, { admin: true });

  return options.editorial ? applyEditorialToIssue(issue, {
    ...options.editorial,
    title: options.editorial.title || title,
    subtitle: options.editorial.subtitle ?? subtitle,
    periodStart, periodEnd,
  }, roster) : issue;
}

// ---------------------------------------------------------------------------
// Edição pessoal (privada, só do próprio membro)
// ---------------------------------------------------------------------------
export function buildPersonalJournal(a, b, c) {
  let member = null; let store = {}; let roster = []; let options = {};
  if (isObject(a) && isObject(a.member)) {
    member = a.member; store = isObject(a.store) ? a.store : {}; roster = asArray(a.roster); options = a;
  } else {
    member = isObject(a) ? a : {};
    if (isObject(b) && (Array.isArray(b.members) || isObject(b.settings))) { store = b; options = isObject(c) ? c : {}; roster = asArray(options.roster); }
    else if (isObject(b)) { options = b; store = isObject(b.store) ? b.store : {}; roster = asArray(b.roster); }
    if (Array.isArray(c)) roster = c;
    if (Array.isArray(b)) roster = b;
  }
  const nowMs = parseBattleTime(options.now) ?? Date.now();
  const nowISO = new Date(nowMs).toISOString();
  const index = rosterIndex(roster);
  const members = activeMembers(store);
  const name = memberName(member);
  const omitted = [];
  const omit = (chapterType, reason) => omitted.push({ type: chapterType, reason });
  const chapters = [];

  const joinedDate = dateOnly(member.joinedAt);
  const periodEnd = dateOnly(options.periodEnd) || new Date(nowMs).toISOString().slice(0, 10);
  const periodStart = dateOnly(options.periodStart) || joinedDate
    || new Date(nowMs - 29 * DAY).toISOString().slice(0, 10);
  const startMs = periodStartMs(periodStart);
  const endExclusiveMs = periodEndExclusiveMs(periodEnd);

  const repEntry = index.find(member.representedBrawlerId || member.representedBrawlerKey || member.representedBrawlerName);
  const repBrawler = publicBrawler(repEntry, member.representedBrawlerName);
  const currentTrophies = num(member.currentTrophies);
  const baselineTrophies = num(member.baselineTrophies);
  const owned = ownedBrawlers(member);
  const ownedSorted = owned.slice().sort((x, y) => (num(y.trophies) ?? -1) - (num(x.trophies) ?? -1)
    || (num(y.power) ?? -1) - (num(x.power) ?? -1)
    || (num(y.rank) ?? -1) - (num(x.rank) ?? -1)
    || compareText(x.name, y.name));
  const numberOne = ownedSorted.find((item) => num(item.trophies) !== null) || null;
  const heroBrawler = repBrawler || (numberOne ? publicBrawler(index.find(numberOne.id || numberOne.name), numberOne.name) : null)
    || publicBrawler(roster[0]);

  const allBattles = asArray(member.battleHistory).filter(isObject)
    .map((battle) => ({ ...battle, _at: battleAt(battle), _battleAt: parseBattleTime(battle.battleTime) }))
    .filter((battle) => battle._at === null || (battle._at >= startMs && battle._at < endExclusiveMs));
  const battleCoverage = coverage(allBattles.length ? 1 : 0, 1,
    allBattles.length ? `${allBattles.length} registros de batalha observados do perfil` : 'sem registros de batalha observados');
  const modeCounts = countBy(allBattles, (r) => r.mode);
  const brawlerCounts = countBy(allBattles, (r) => r.brawlerName);
  const mapRecords = allBattles.filter((r) => cleanText(r.map, 80));
  const mapCounts = countBy(mapRecords, (r) => r.map);
  const points = historyPoints(member).filter((p) => p.at < endExclusiveMs);

  const title = cleanText(options.title, 140) || `Seu Jornal, ${name}`;
  const subtitle = cleanText(options.subtitle, 240)
    || (joinedDate ? `Sua trajetória na House desde ${formatDateBR(joinedDate)}, só com os seus registros.` : 'Sua trajetória na House, só com os seus registros.');

  chapters.push(chapter({
    type: 'cover', kicker: 'Edição pessoal', title,
    value: currentTrophies, unit: currentTrophies !== null ? 'troféus atuais' : null,
    description: subtitle, accent: 'blue', coverage: battleCoverage,
    source: 'Seu perfil na House',
    items: [
      { label: 'Membro', name },
      ...(joinedDate ? [{ label: 'Entrada na House', value: formatDateBR(joinedDate), date: joinedDate }] : []),
      ...(member.representedBrawlerName ? [{ label: 'Representante', name: cleanText(member.representedBrawlerName, 80) }] : []),
      { label: 'Registros de batalha observados', value: allBattles.length },
    ],
    brawler: heroBrawler,
  }));

  // Representante
  chapters.push(chapter({
    type: 'representative', kicker: 'Seu representante',
    title: member.representedBrawlerName ? `Você representa ${cleanText(member.representedBrawlerName, 80)}` : 'Você ainda não tem representante',
    value: member.representedBrawlerName ? cleanText(member.representedBrawlerName, 80) : null,
    unit: null,
    description: repEntry
      ? `${translateRarity(repEntry.rarity) || 'Raridade não informada'} · ${translateClass(repEntry.class) || 'classe não informada'}. É o Brawler que leva o seu nome na House.`
      : member.representedBrawlerName
        ? 'É o Brawler que leva o seu nome na House.'
        : 'Quando você escolher um Brawler da sua coleção, ele aparece aqui como seu representante.',
    accent: 'purple', coverage: coverage(member.representedBrawlerName ? 1 : 0, 1, 'representante registrado no perfil'),
    source: 'Representante registrado no seu perfil',
    items: repEntry ? [
      { label: 'Brawler', name: cleanText(repEntry.name, 80) },
      { label: 'Raridade', value: translateRarity(repEntry.rarity) },
      { label: 'Classe', value: translateClass(repEntry.class) },
    ] : [],
    brawler: repBrawler || heroBrawler,
  }));

  // Seu número
  if (currentTrophies !== null) {
    const highest = num(member.playerStats?.highestTrophies);
    chapters.push(chapter({
      type: 'number', kicker: 'Seu número',
      title: 'Seu número agora',
      value: currentTrophies, unit: 'troféus',
      description: highest !== null
        ? 'Esse é o seu total na última leitura do perfil.'
        : 'Troféus atuais da última leitura do seu perfil.',
      accent: 'gold', coverage: coverage(1, 1, 'leitura atual do perfil'),
      source: 'Troféus atuais sincronizados',
      items: [
        ...(highest !== null ? [{ label: 'Recorde registrado', value: highest }] : []),
        ...(num(member.playerStats?.experienceLevel) !== null ? [{ label: 'Nível de experiência', value: Number(member.playerStats.experienceLevel) }] : []),
      ],
      brawler: heroBrawler,
      series: points.slice(-30).map((point) => ({
        label: formatDateBR(new Date(point.at).toISOString().slice(0, 10)),
        at: new Date(point.at).toISOString(), value: point.trophies,
      })),
    }));
  } else omit('number', 'Sem leitura válida de troféus atuais.');

  // Desde o baseline
  if (currentTrophies !== null && baselineTrophies !== null) {
    const gain = currentTrophies - baselineTrophies;
    const percent = baselineTrophies > 0 ? Math.round((gain / baselineTrophies) * 1000) / 10 : null;
    chapters.push(chapter({
      type: 'baseline', kicker: 'Desde a sua chegada',
      title: gain >= 0 ? 'Você subiu desde a chegada' : 'Sua trajetória desde a chegada',
      value: gain, unit: 'troféus',
      description: `Você chegou com ${fmt(baselineTrophies)} troféus registrados e está em ${fmt(currentTrophies)}${percent !== null ? `, uma variação de ${percent.toLocaleString('pt-BR')}%` : ''}.`,
      accent: gain >= 0 ? 'green' : 'orange',
      coverage: coverage(1, 1, 'registro inicial e leitura atual disponíveis'),
      source: 'Registro inicial e troféus atuais do perfil',
      items: [
        { label: 'Registro inicial', value: baselineTrophies, date: dateOnly(member.baselineCapturedAt) },
        { label: 'Agora', value: currentTrophies },
        { label: 'Variação', value: gain, unit: 'troféus', percent },
      ],
      brawler: heroBrawler,
      series: [
        { label: 'Registro inicial', at: dateOnly(member.baselineCapturedAt), value: baselineTrophies },
        { label: 'Agora', at: periodEnd, value: currentTrophies },
      ],
    }));
  } else omit('baseline', 'Registro inicial ou leitura atual indisponível.');

  // Melhor subida entre registros consecutivos
  let bestClimb = null;
  for (let i = 1; i < points.length; i += 1) {
    const delta = points[i].trophies - points[i - 1].trophies;
    if (!bestClimb || delta > bestClimb.delta) {
      bestClimb = { delta, from: points[i - 1], to: points[i] };
    }
  }
  if (bestClimb && bestClimb.delta > 0) {
    chapters.push(chapter({
      type: 'best-climb', kicker: 'Sua melhor subida',
      title: 'Sua maior subida',
      value: bestClimb.delta, unit: 'troféus',
      description: `Maior alta entre dois registros consecutivos: de ${fmt(bestClimb.from.trophies)} em ${formatDateBR(new Date(bestClimb.from.at).toISOString().slice(0, 10))} para ${fmt(bestClimb.to.trophies)} em ${formatDateBR(new Date(bestClimb.to.at).toISOString().slice(0, 10))}.`,
      accent: 'green', coverage: coverage(points.length >= 2 ? 1 : 0, 1, `${points.length} registros de troféus no histórico`),
      source: 'Histórico de troféus do perfil',
      items: [
        { label: 'De', value: bestClimb.from.trophies, date: new Date(bestClimb.from.at).toISOString().slice(0, 10) },
        { label: 'Para', value: bestClimb.to.trophies, date: new Date(bestClimb.to.at).toISOString().slice(0, 10) },
        { label: 'Subida', value: bestClimb.delta, unit: 'troféus' },
      ],
      brawler: heroBrawler,
    }));
  } else omit('best-climb', 'Sem alta entre registros consecutivos de troféus.');

  // Brawler nº 1 e Top 5 da coleção
  if (numberOne) {
    const entry = index.find(numberOne.id || numberOne.name);
    chapters.push(chapter({
      type: 'brawler-number-one', kicker: 'Seu Brawler nº 1',
      title: `${cleanText(numberOne.name, 80)} lidera a sua coleção`,
      value: Number(numberOne.trophies), unit: 'troféus',
      description: `Coleção liderada por ele${num(numberOne.power) !== null ? ` · poder ${fmt(numberOne.power)}` : ''}${num(numberOne.rank) !== null ? ` · patente ${fmt(numberOne.rank)}` : ''}${entry ? ` · ${translateRarity(entry.rarity) || ''} · ${translateClass(entry.class) || ''}` : ''}.`,
      accent: 'pink', coverage: coverage(owned.length ? 1 : 0, 1, `${owned.length} Brawlers na coleção sincronizada`),
      source: 'Coleção sincronizada do perfil',
      items: [
        { label: 'Brawler', name: cleanText(numberOne.name, 80), value: Number(numberOne.trophies), unit: 'troféus' },
        ...(num(numberOne.highestTrophies) !== null ? [{ label: 'Recorde com o Brawler', value: Number(numberOne.highestTrophies) }] : []),
        ...(num(numberOne.power) !== null ? [{ label: 'Poder', value: Number(numberOne.power) }] : []),
        ...(num(numberOne.rank) !== null ? [{ label: 'Patente', value: Number(numberOne.rank) }] : []),
      ],
      brawler: publicBrawler(entry, numberOne.name),
    }));
    const topOwned = ownedSorted.filter((item) => num(item.trophies) !== null).slice(0, 5);
    if (topOwned.length > 1) {
      chapters.push(chapter({
        type: 'top-brawlers', kicker: 'Top 5 da sua coleção',
        title: 'Seus Brawlers mais fortes em troféus',
        value: Number(topOwned[0].trophies), unit: 'troféus',
        description: 'Ordenados por troféus atuais na coleção; empates por poder, patente e nome.',
        accent: 'purple', coverage: coverage(1, 1, `${owned.length} Brawlers na coleção sincronizada`),
        source: 'Coleção sincronizada do perfil',
        items: topOwned.map((item, i) => {
          const entry = index.find(item.id || item.name);
          return {
            rank: i + 1, name: cleanText(item.name, 80), value: Number(item.trophies), unit: 'troféus',
            power: num(item.power), rarity: translateRarity(entry?.rarity), class: translateClass(entry?.class),
            brawler: publicBrawler(entry, item.name),
          };
        }),
        brawler: publicBrawler(index.find(topOwned[0].id || topOwned[0].name), topOwned[0].name),
      }));
    } else omit('top-brawlers', 'Coleção com menos de dois Brawlers com troféus.');
  } else {
    omit('brawler-number-one', 'Sem coleção sincronizada com troféus.');
    omit('top-brawlers', 'Sem coleção sincronizada com troféus.');
  }

  // Modo mais observado
  if (modeCounts.length) {
    const top = modeCounts[0];
    chapters.push(chapter({
      type: 'mode', kicker: 'Seu modo',
      title: modeCounts.length > 1 && modeCounts[1].count === top.count ? 'Empate entre os seus modos' : `${translateMode(top.name)} é o seu modo mais observado`,
      value: top.count, unit: 'registros',
      description: modeCounts.length > 1 && modeCounts[1].count === top.count ? 'Dois ou mais modos dividiram a maior presença. Registros observados não são partidas únicas.' : `De ${fmt(allBattles.length)} registros observados, esse foi o modo mais presente. Registros observados não são partidas únicas.`,
      accent: 'orange', coverage: battleCoverage,
      source: 'Registros de batalha observados do perfil',
      items: modeCounts.slice(0, 5).map((item, i) => ({
        rank: i + 1, name: translateMode(item.name), mode: translateMode(item.name),
        value: item.count, unit: 'registros',
        percent: allBattles.length ? Math.round((item.count / allBattles.length) * 100) : 0,
      })),
      brawler: heroBrawler,
    }));
  } else omit('mode', 'Sem registros de batalha com modo.');

  // Mapa (amostra mínima de 5 registros com mapa)
  if (mapRecords.length >= 5 && mapCounts.length) {
    const top = mapCounts[0];
    chapters.push(chapter({
      type: 'map', kicker: 'Seu mapa',
      title: mapCounts.length > 1 && mapCounts[1].count === top.count ? 'Empate entre os seus mapas' : `${cleanText(top.name, 80)} é o mapa mais observado`,
      value: top.count, unit: 'registros',
      description: `Amostra de ${fmt(mapRecords.length)} registros com mapa; o capítulo só aparece com pelo menos 5.`,
      accent: 'cyan', coverage: coverage(mapRecords.length, Math.max(mapRecords.length, 5), `${mapRecords.length} registros com mapa (mínimo 5)`),
      source: 'Registros de batalha observados do perfil',
      items: mapCounts.slice(0, 5).map((item, i) => ({
        rank: i + 1, name: cleanText(item.name, 80), map: cleanText(item.name, 80), value: item.count, unit: 'registros',
      })),
      brawler: heroBrawler,
    }));
  } else omit('map', `Amostra de mapa abaixo do mínimo de 5 registros (${mapRecords.length}).`);

  // Ritmo dia/hora em America/Belem (amostra mínima de 10 com horário da batalha)
  const timed = allBattles.filter((battle) => battle._battleAt !== null);
  if (timed.length >= 10) {
    const weekdayFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem', weekday: 'long' });
    const hourFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', hour12: false });
    const weekdayCounts = countBy(timed, (battle) => weekdayFmt.format(new Date(battle._battleAt)));
    const hourCounts = countBy(timed, (battle) => `${hourFmt.format(new Date(battle._battleAt)).replace(/\D/g, '').padStart(2, '0')}h`);
    chapters.push(chapter({
      type: 'rhythm', kicker: 'Seu ritmo',
      title: `${weekdayCounts[0].name} por volta das ${hourCounts[0].name}`,
      value: timed.length, unit: 'registros com horário',
      description: `Dia e hora mais frequentes nos ${fmt(timed.length)} registros com horário de batalha, no fuso de Belém (America/Belem). O capítulo só aparece com pelo menos 10 registros.`,
      accent: 'blue', coverage: coverage(timed.length, Math.max(timed.length, 10), `${timed.length} registros com horário (mínimo 10)`),
      source: 'Horário das batalhas observadas, convertido para America/Belem',
      items: [
        ...weekdayCounts.slice(0, 3).map((item, i) => ({ rank: i + 1, label: 'Dia', name: item.name, weekday: item.name, value: item.count, unit: 'registros' })),
        ...hourCounts.slice(0, 3).map((item, i) => ({ rank: i + 1, label: 'Hora', name: item.name, hour: item.name, value: item.count, unit: 'registros' })),
      ],
      brawler: heroBrawler,
    }));
  } else omit('rhythm', `Amostra de horário abaixo do mínimo de 10 registros (${timed.length}).`);

  // Coleção
  if (hasCollectionData(member) && roster.length) {
    const rarityCounts = new Map();
    for (const item of owned) {
      const entry = index.find(item.id || item.name);
      const rarity = translateRarity(entry?.rarity);
      if (rarity) rarityCounts.set(rarity, (rarityCounts.get(rarity) || 0) + 1);
    }
    const percent = clampInt((owned.length / roster.length) * 100, 0, 100);
    chapters.push(chapter({
      type: 'collection', kicker: 'Sua coleção',
      title: 'Sua coleção na arena',
      value: owned.length, unit: 'Brawlers',
      description: `Você tem ${percent}% do catálogo atual da House na coleção sincronizada.`,
      accent: 'green', coverage: coverage(1, 1, 'coleção sincronizada do perfil'),
      source: 'Coleção sincronizada e catálogo de Brawlers',
      items: [
        { label: 'Catálogo da House', value: roster.length },
        { label: 'Percentual do catálogo', value: percent, unit: '%', percent, hideInRows: true },
        ...[...rarityCounts.entries()].sort((x, y) => y[1] - x[1] || compareText(x[0], y[0]))
          .map(([rarity, count]) => ({ label: rarity, rarity, value: count, unit: 'Brawlers' })),
      ],
      brawler: heroBrawler,
    }));

    // Arsenal
    const gadgets = owned.reduce((sum, item) => sum + asArray(item.gadgets).length, 0);
    const starPowers = owned.reduce((sum, item) => sum + asArray(item.starPowers).length, 0);
    const gears = owned.reduce((sum, item) => sum + asArray(item.gears).length, 0);
    const maxPower = owned.filter((item) => num(item.power) !== null && Number(item.power) >= 11).length;
    chapters.push(chapter({
      type: 'arsenal', kicker: 'Seu arsenal',
      title: 'Seu arsenal equipado',
      value: gadgets + starPowers + gears, unit: 'itens',
      description: 'Acessórios, Poderes de Estrela e Engrenagens que aparecem na sua coleção sincronizada.',
      accent: 'red', coverage: coverage(1, 1, 'coleção sincronizada do perfil'),
      source: 'Itens da coleção sincronizada',
      items: [
        { label: 'Acessórios', value: gadgets },
        { label: 'Poderes de Estrela', value: starPowers },
        { label: 'Engrenagens', value: gears },
        { label: 'Brawlers no poder 11 ou acima', value: maxPower },
      ],
      brawler: heroBrawler,
    }));
  } else {
    omit('collection', 'Sem coleção sincronizada ou catálogo indisponível.');
    omit('arsenal', 'Sem coleção sincronizada.');
  }

  // Posição e percentil na House
  const ranked = members.filter((item) => num(item.currentTrophies) !== null);
  let position = null;
  if (currentTrophies !== null && ranked.length) {
    const greater = ranked.filter((item) => Number(item.currentTrophies) > currentTrophies).length;
    const below = ranked.filter((item) => Number(item.currentTrophies) < currentTrophies).length;
    const rank = greater + 1;
    const percentile = ranked.length > 1 ? Math.round((below / (ranked.length - 1)) * 100) : 100;
    position = { rank, total: ranked.length, percentile, below, greater };
    chapters.push(chapter({
      type: 'position', kicker: 'Sua posição na House',
      title: 'Seu lugar na House',
      value: rank, unit: 'posição',
      description: `Você está à frente de ${percentile}% dos perfis com leitura de troféus (percentil ${percentile}). Empates dividem a mesma posição.`,
      accent: 'gold', coverage: coverage(ranked.length, members.length, `${ranked.length} de ${members.length} perfis ativos com leitura de troféus`),
      source: 'Troféus atuais dos perfis ativos',
      items: [
        { label: 'Perfis com leitura', value: ranked.length },
        { label: 'Percentil', value: percentile, unit: '%', percent: percentile },
        { label: 'Perfis à sua frente', value: greater },
        { label: 'Perfis atrás de você', value: below },
      ],
      brawler: heroBrawler,
    }));
  } else omit('position', 'Sem leitura de troféus para posicionar o perfil.');

  // Personalidade por regra transparente
  const distinctModes = modeCounts.length;
  const distinctBrawlers = brawlerCounts.length;
  const topBrawlerShare = allBattles.length && brawlerCounts[0] ? brawlerCounts[0].count / allBattles.length : 0;
  const collectionPercent = roster.length ? owned.length / roster.length : 0;
  const baselineGain = currentTrophies !== null && baselineTrophies !== null ? currentTrophies - baselineTrophies : null;
  let personality = null;
  if (allBattles.length >= 10 && distinctModes >= 4) {
    personality = {
      title: 'Explorador de modos',
      rule: `Regra: pelo menos 10 registros e 4 modos diferentes. Você tem ${allBattles.length} registros em ${distinctModes} modos.`,
    };
  } else if (allBattles.length >= 10 && topBrawlerShare >= 0.5) {
    personality = {
      title: 'Especialista',
      rule: `Regra: um Brawler em pelo menos metade dos registros. ${cleanText(brawlerCounts[0].name, 80)} aparece em ${Math.round(topBrawlerShare * 100)}% dos seus ${allBattles.length} registros.`,
    };
  } else if (roster.length && collectionPercent >= 0.8) {
    personality = {
      title: 'Colecionador',
      rule: `Regra: pelo menos 80% do catálogo na coleção. Você tem ${owned.length} de ${roster.length} Brawlers (${Math.round(collectionPercent * 100)}%).`,
    };
  } else if (baselineGain !== null && baselineGain >= 500 && baselineTrophies > 0 && baselineGain / baselineTrophies >= 0.1) {
    personality = {
      title: 'Em ascensão',
      rule: `Regra: alta de pelo menos 500 troféus e 10% desde o registro inicial. Você subiu ${fmt(baselineGain)} troféus (${Math.round((baselineGain / baselineTrophies) * 100)}%).`,
    };
  } else if (allBattles.length >= 10 && distinctBrawlers >= 5) {
    personality = {
      title: 'Versátil',
      rule: `Regra: pelo menos 10 registros com 5 Brawlers diferentes. Você tem ${allBattles.length} registros com ${distinctBrawlers} Brawlers.`,
    };
  } else {
    personality = {
      title: 'Perfil em construção',
      rule: `Nenhuma regra anterior fechou com os dados atuais: ${allBattles.length} registros observados, ${distinctModes} modo(s), ${owned.length} Brawler(s) na coleção. Com mais registros, o perfil ganha um título.`,
    };
  }
  chapters.push(chapter({
    type: 'personality', kicker: 'Seu estilo na Arena',
    title: personality.title,
    value: personality.title, unit: null,
    description: personality.rule,
    accent: 'purple', coverage: battleCoverage,
    source: 'Regra transparente sobre registros, coleção e evolução',
    items: [
      { label: 'Registros observados', value: allBattles.length },
      { label: 'Modos diferentes', value: distinctModes },
      { label: 'Brawlers diferentes nos registros', value: distinctBrawlers },
      { label: 'Brawlers na coleção', value: owned.length },
    ],
    brawler: heroBrawler,
  }));

  // Próximo marco
  if (currentTrophies !== null) {
    const ladder = [1000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 30000, 40000, 50000, 60000, 75000, 100000];
    const nextThreshold = ladder.find((step) => step > currentTrophies) || null;
    const above = ranked
      .filter((item) => Number(item.currentTrophies) > currentTrophies)
      .sort((x, y) => Number(x.currentTrophies) - Number(y.currentTrophies) || compareText(memberName(x), memberName(y)))[0] || null;
    const items = [];
    if (nextThreshold !== null) items.push({ label: 'Próxima marca de troféus', value: nextThreshold, remaining: nextThreshold - currentTrophies, unit: 'troféus' });
    if (above) items.push({ label: 'Próximo perfil à frente', name: memberName(above), value: Number(above.currentTrophies), remaining: Number(above.currentTrophies) - currentTrophies + 1, unit: 'troféus para passar' });
    if (items.length) {
      const nearest = items.slice().sort((x, y) => x.remaining - y.remaining)[0];
      chapters.push(chapter({
        type: 'next-milestone', kicker: 'Seu próximo marco',
        title: 'Seu próximo marco',
        value: nearest.remaining, unit: 'troféus',
        description: nearest.label === 'Próxima marca de troféus'
          ? `A próxima marca é ${fmt(nextThreshold)} troféus.`
          : `Passar ${nearest.name}, que está com ${fmt(nearest.value)} troféus, pede ${fmt(nearest.remaining)} troféus a mais.`,
        accent: 'cyan', coverage: coverage(ranked.length, Math.max(members.length, 1), `${ranked.length} perfis com leitura de troféus`),
        source: 'Troféus atuais e ranking interno da House',
        items,
        brawler: heroBrawler,
      }));
    } else omit('next-milestone', 'Nenhum marco seguinte calculável.');
  } else omit('next-milestone', 'Sem leitura de troféus atuais.');

  // Carta final
  chapters.push(chapter({
    type: 'final-card', kicker: 'Carta final',
    title: 'A Arena também é sua',
    value: currentTrophies, unit: currentTrophies !== null ? 'troféus atuais' : null,
    description: `Esta edição é só sua: nenhum número aqui foi inventado e o que faltava de dado ficou de fora. ${personality.title} — ${personality.rule}`,
    accent: 'blue', coverage: battleCoverage,
    source: 'Resumo dos capítulos desta edição pessoal',
    items: [
      { label: 'Membro', name },
      ...(position ? [{ label: 'Posição na House', value: position.rank }, { label: 'Percentil', value: position.percentile, unit: '%' }] : []),
      ...(numberOne ? [{ label: 'Brawler nº 1', name: cleanText(numberOne.name, 80), value: Number(numberOne.trophies), unit: 'troféus' }] : []),
      { label: 'Registros de batalha observados', value: allBattles.length },
    ],
    brawler: heroBrawler,
  }));

  const ownedArt = ownedSorted.map((item) => publicBrawler(index.find(item.id || item.name), item.name));
  const battleArt = brawlerCounts.map((item) => publicBrawler(index.find(item.name), item.name));
  const topModePersonal = modeCounts[0]?.name || null;
  const modeArt = countBy(allBattles.filter((battle) => battle.mode === topModePersonal), (battle) => battle.brawlerName)
    .map((item) => publicBrawler(index.find(item.name), item.name));
  const topMapPersonal = mapCounts[0]?.name || null;
  const mapArt = countBy(allBattles.filter((battle) => battle.map === topMapPersonal), (battle) => battle.brawlerName)
    .map((item) => publicBrawler(index.find(item.name), item.name));
  const arsenalArt = ownedSorted.slice().sort((x, y) =>
    (asArray(y.gadgets).length + asArray(y.starPowers).length + asArray(y.gears).length)
    - (asArray(x.gadgets).length + asArray(x.starPowers).length + asArray(x.gears).length)
    || compareText(x.name, y.name)).map((item) => publicBrawler(index.find(item.id || item.name), item.name));
  distributeChapterArt(chapters, {
    cover: { candidates: [repBrawler || heroBrawler], fixed: true, allowHero: true, pose: 'model', placement: 'center', reason: 'Representante abre o Meu Replay.' },
    representative: { candidates: [repBrawler || heroBrawler], fixed: true, allowHero: true, pose: 'portrait', placement: 'center', reason: 'Representante em retrato, diferente da pose da capa.' },
    number: { candidates: [ownedArt.slice(1), ownedArt, battleArt], pose: 'bordered', placement: 'right', reason: 'Outro Brawler forte da coleção acompanha o número.' },
    baseline: { candidates: [repBrawler, ownedArt], fixed: true, allowHero: true, pose: 'model', placement: 'left', reason: 'Representante marca a trajetória desde a chegada.' },
    'best-climb': { candidates: [battleArt, ownedArt.slice(1), ownedArt], pose: 'portrait', placement: 'right', reason: 'Brawler mais observado nos registros da subida.' },
    'brawler-number-one': { candidates: [ownedArt[0]], fixed: true, pose: 'model', placement: 'center', reason: 'Brawler número um da coleção.' },
    'top-brawlers': { candidates: [ownedArt.slice(1), ownedArt], pose: 'portrait', placement: 'left', reason: 'Cada carta usa o próprio Brawler da coleção.' },
    mode: { candidates: [modeArt, battleArt, ownedArt], pose: 'bordered', placement: 'left', reason: 'Brawler mais observado no seu modo principal.' },
    map: { candidates: [mapArt, battleArt, ownedArt], pose: 'model', placement: 'right', reason: 'Brawler mais observado no mapa em destaque.' },
    rhythm: { candidates: [ownedArt.slice(2), battleArt, ownedArt], pose: 'portrait', placement: 'left', reason: 'Arte alternada da coleção para o seu ritmo.' },
    collection: { candidates: [ownedArt.slice(2), ownedArt], pose: 'bordered', placement: 'right', reason: 'Um dos Brawlers fortes representa a coleção inteira.' },
    arsenal: { candidates: [arsenalArt, ownedArt], pose: 'model', placement: 'left', reason: 'Brawler com mais itens equipados na coleção.' },
    position: { candidates: [repBrawler, ownedArt], fixed: true, allowHero: true, pose: 'portrait', placement: 'right', reason: 'Representante assinala o seu lugar na House.' },
    personality: { candidates: [battleArt, ownedArt], pose: 'model', placement: 'left', reason: 'Brawler mais presente nos registros do seu estilo.' },
    'next-milestone': { candidates: [ownedArt[0], repBrawler, ownedArt], pose: 'bordered', placement: 'right', reason: 'Brawler número um aponta o próximo marco.' },
    'final-card': { candidates: [repBrawler || heroBrawler], fixed: true, allowHero: true, pose: 'portrait', placement: 'center', reason: 'Representante fecha como assinatura, em pose diferente da capa.' },
  }, { hero: heroBrawler, pool: [ownedArt, battleArt, repBrawler, roster.map((entry) => publicBrawler(entry))] });

  return sanitizeJournalIssue({
    id: options.id || 'personal-current',
    schemaVersion: 2,
    type: 'personal',
    status: 'GENERATED',
    title,
    subtitle,
    periodStart,
    periodEnd,
    heroBrawlerId: heroBrawler?.id ?? null,
    heroBrawler,
    chapters,
    receipt: {
      generatedAt: nowISO,
      periodStart,
      periodEnd,
      activeMembers: members.length,
      registeredClubs: asArray(store.clubs).filter((club) => club && !club.archivedAt).length,
      coverage: { battles: battleCoverage },
      sources: ['Seu perfil, coleção e registros de batalha observados', 'Ranking interno por troféus atuais'],
      omittedChapters: omitted,
      notes: [
        'Edição pessoal e privada, gerada ao vivo para o próprio membro.',
        'Mapa exige pelo menos 5 registros com mapa; ritmo exige pelo menos 10 registros com horário.',
      ],
      legacy: false,
    },
    snapshotAt: nowISO,
    publishedAt: null,
    updatedAt: nowISO,
    // Meu Replay reaproveita a música da edição publicada mais recente
    // (quem chama passa options.soundtrack); sem ela, abre normal, sem música.
    soundtrack: sanitizeJournalSoundtrack(options.soundtrack),
    editorial: {
      title, subtitle, periodStart, periodEnd,
      heroBrawlerId: heroBrawler?.id ?? null,
      chapterOrder: [], hiddenChapterIds: [], customTitles: {}, customDescriptions: {},
      soundtrack: sanitizeJournalSoundtrack(options.soundtrack),
    },
  });
}
