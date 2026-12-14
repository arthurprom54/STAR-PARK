// Música do Jornal 7.2.0: link do YouTube, snapshot, privacidade e palco.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWeeklyJournal, buildPersonalJournal, sanitizeJournalIssue,
  validateJournalIssue, parseJournalSoundtrack, sanitizeJournalSoundtrack,
  extractYouTubeVideoId,
} from '../lib/journal-metrics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ID = 'abcDEF123_-';
const CANONICAL = `https://www.youtube.com/watch?v=${ID}`;
const NOW = '2026-12-14T12:00:00.000Z';
const PERIOD = { periodStart: '2026-12-07', periodEnd: '2026-12-13', now: NOW };
const roster = [{
  id: 16000000, key: 'shelly', name: 'Shelly', rarity: 'Starting',
  class: 'Damage Dealer', modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000000.png',
  imageUrl: null,
}];
function store() {
  return {
    members: [{
      id: 'member-0', displayName: 'Membro 0', gameNickname: 'Nick0',
      playerTag: 'PYLQG28', phone: '+5511999999999', ageRange: '18-24',
      email: 'privado@exemplo.com', status: 'ACTIVE', joinedAt: '2026-01-10T12:00:00.000Z',
      representedBrawlerId: 16000000, representedBrawlerKey: 'shelly',
      representedBrawlerName: 'Shelly', baselineTrophies: 9000, baselineStatus: 'CAPTURED',
      currentTrophies: 10100, currentTrophiesCapturedAt: '2026-12-13T20:00:00.000Z',
      trophyHistory: [
        { trophies: 10000, capturedAt: '2026-12-06T20:00:00.000Z' },
        { trophies: 10100, capturedAt: '2026-12-13T20:00:00.000Z' },
      ],
      brawlers: [{ id: 16000000, name: 'Shelly', trophies: 900, power: 11, rank: 25 }],
      battleHistory: [{ id: 'b-0', battleTime: '20261210T150000.000Z', brawlerName: 'Shelly', mode: 'gemGrab', map: 'Hard Rock Mine', result: 'victory' }],
      publicProfileSettings: { public: true },
    }],
    applications: [], clubs: [], events: [], announcements: [],
    settings: { collectiveGoals: [] }, weeklyJournal: [],
  };
}

test('link: aceita watch, youtu.be, music, shorts, embed e live', () => {
  const links = [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&list=PL123&si=rastreio`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=rastreio`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `www.youtube.com/watch?v=${ID}`,
    `youtu.be/${ID}`,
  ];
  for (const link of links) assert.equal(extractYouTubeVideoId(link), ID, link);
  const parsed = parseJournalSoundtrack({ url: `https://youtu.be/${ID}?t=1m30s&si=x` });
  assert.equal(parsed.error, null);
  assert.deepEqual(parsed.soundtrack, {
    videoId: ID, url: CANONICAL, title: 'Música da edição',
    startSeconds: 90, endSeconds: null, volume: 70, loop: false,
  });
});

test('link: rejeita outro domínio, ID inválido e truques', () => {
  const invalid = [
    `https://youtube.com.evil.example/watch?v=${ID}`,
    `https://evil-youtube.com/watch?v=${ID}`,
    `https://vimeo.com/${ID}`,
    'https://www.youtube.com/watch?v=curto',
    `https://www.youtube.com/watch?v=${ID}extra`,
    `https://youtu.be/${ID}/extra`,
    'https://www.youtube.com/feed/subscriptions',
    `javascript:alert(1)//${ID}`,
    `https://usuario:senha@www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com:8443/watch?v=${ID}`,
    'não é um link',
    `https://www.youtube.com/watch?v=${ID.slice(0, 10)}!`,
  ];
  for (const link of invalid) {
    assert.equal(extractYouTubeVideoId(link), null, link);
    const parsed = parseJournalSoundtrack({ url: link });
    assert.equal(parsed.soundtrack, null, link);
    assert.match(parsed.error, /Link do YouTube inválido/, link);
  }
});

test('validação: início, fim, volume, repetir e edição sem música', () => {
  assert.deepEqual(parseJournalSoundtrack(null), { soundtrack: null, error: null });
  assert.deepEqual(parseJournalSoundtrack({ url: '' }), { soundtrack: null, error: null });
  const ok = parseJournalSoundtrack({
    url: CANONICAL, title: 'Tema da arena', startSeconds: 12,
    endSeconds: 95, volume: 40, loop: true,
  });
  assert.equal(ok.error, null);
  assert.deepEqual(ok.soundtrack, {
    videoId: ID, url: CANONICAL, title: 'Tema da arena',
    startSeconds: 12, endSeconds: 95, volume: 40, loop: true,
  });
  for (const [input, pattern] of [
    [{ url: CANONICAL, startSeconds: -1 }, /início da música/],
    [{ url: CANONICAL, startSeconds: 1.5 }, /início da música/],
    [{ url: CANONICAL, startSeconds: 50, endSeconds: 50 }, /fim da música/],
    [{ url: CANONICAL, startSeconds: 50, endSeconds: 10 }, /fim da música/],
    [{ url: CANONICAL, volume: 101 }, /volume da música/],
    [{ url: CANONICAL, volume: -5 }, /volume da música/],
    [{ url: CANONICAL, volume: 'alto' }, /volume da música/],
  ]) {
    const parsed = parseJournalSoundtrack(input);
    assert.equal(parsed.soundtrack, null);
    assert.match(parsed.error, pattern);
  }
  assert.equal(sanitizeJournalSoundtrack({ url: 'https://example.com/x' }), null);
});

test('snapshot: música sanitizada no topo e no editorial, antiga sem música continua', () => {
  const issue = buildWeeklyJournal(store(), roster, {
    ...PERIOD,
    editorial: {
      title: 'Edição com música',
      soundtrack: {
        url: `https://music.youtube.com/watch?v=${ID}&si=rastreio`,
        title: 'Tema <b>da</b> arena', startSeconds: 5, endSeconds: 80,
        volume: 55, loop: true, token: 'nao-pode-vazar', phone: '+5511999999999',
      },
    },
  });
  assert.equal(issue.soundtrack.videoId, ID);
  assert.equal(issue.soundtrack.url, CANONICAL);
  assert.equal(issue.soundtrack.title, 'Tema da arena');
  assert.deepEqual(issue.editorial.soundtrack, issue.soundtrack);
  assert.equal(validateJournalIssue(issue).valid, true);
  const text = JSON.stringify(issue);
  for (const forbidden of ['nao-pode-vazar', '+5511999999999', 'privado@exemplo.com', 'PYLQG28', 'si=rastreio']) {
    assert.ok(!text.includes(forbidden), forbidden);
  }

  const semMusica = buildWeeklyJournal(store(), roster, PERIOD);
  assert.equal(semMusica.soundtrack, null);
  assert.equal(semMusica.editorial.soundtrack, null);
  assert.equal(validateJournalIssue(semMusica).valid, true);

  // Snapshot adulterado: música inválida some, a edição continua legível.
  const adulterada = sanitizeJournalIssue({
    ...semMusica,
    soundtrack: { videoId: 'invalido!', url: 'https://evil.example/x', volume: 999 },
    editorial: { ...semMusica.editorial, soundtrack: { url: 'https://evil.example/x' } },
  });
  assert.equal(adulterada.soundtrack, null);
  assert.ok(adulterada.chapters.length >= 5);
  assert.equal(validateJournalIssue(adulterada).valid, true);

  // Validação não corrige: soundtrack fora do formato sanitizado é erro.
  const foraDoFormato = {
    ...issue,
    soundtrack: { ...issue.soundtrack, url: `https://youtu.be/${ID}?si=x` },
  };
  const validation = validateJournalIssue(foraDoFormato);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some((e) => e.includes('soundtrack')));
});

test('Meu Replay: reaproveita a música passada e abre normal sem ela', () => {
  const s = store();
  const soundtrack = parseJournalSoundtrack({ url: CANONICAL, title: 'Tema', volume: 30 }).soundtrack;
  const comMusica = buildPersonalJournal(s.members[0], { store: s, roster, now: NOW, soundtrack });
  assert.deepEqual(comMusica.soundtrack, soundtrack);
  assert.deepEqual(comMusica.editorial.soundtrack, soundtrack);
  assert.equal(validateJournalIssue(comMusica).valid, true);
  const semMusica = buildPersonalJournal(s.members[0], { store: s, roster, now: NOW });
  assert.equal(semMusica.soundtrack, null);
  assert.ok(semMusica.chapters.length >= 5);
});

test('palco e editor: player oficial visível, portão Abrir, capítulos e origem', async () => {
  const [js, css, server] = await Promise.all([
    fs.readFile(path.join(ROOT, 'public/journal-replay.js'), 'utf8'),
    fs.readFile(path.join(ROOT, 'public/journal-replay.css'), 'utf8'),
    fs.readFile(path.join(ROOT, 'server.mjs'), 'utf8'),
  ]);
  // Tocador oficial nocookie, sem script externo e sem baixar áudio.
  assert.ok(js.includes('https://www.youtube-nocookie.com/embed/'));
  assert.ok(js.includes("postMessage(JSON.stringify({"));
  assert.ok(js.includes("'playVideo'") && js.includes("'pauseVideo'"));
  assert.ok(js.includes("'mute'") && js.includes("'setVolume'"));
  assert.ok(!js.includes('youtube.com/iframe_api'));
  assert.ok(!/yt-dlp|youtube-dl|extract.*audio/i.test(js));
  assert.match(css, /\.ar-soundtrack-frame iframe \{[^}]*width: 200px; height: 200px;/s);
  assert.match(css, /min-width: 200px; min-height: 200px;/);
  // Começa após o gesto Abrir; falha vira aviso e o Jornal continua.
  assert.ok(js.includes('data-ar-open'));
  assert.ok(js.includes('Abrir a retrospectiva'));
  assert.ok(js.includes('Abrir sem música'));
  assert.ok(js.includes('O Jornal continua normal'));
  // Editor: link, título, início/fim, volume, repetir e testar.
  for (const marker of ['data-ae-st-url', 'data-ae-st-title', 'data-ae-st-start',
    'data-ae-st-end', 'data-ae-st-volume', 'data-ae-st-loop', 'data-ae-st-test',
    'Testar música', 'Link do YouTube']) assert.ok(js.includes(marker), marker);
  // Capítulos com rótulo próprio, sem hambúrguer de menu principal.
  assert.ok(js.includes('<span>Capítulos</span>'));
  assert.ok(!js.includes('data-ar-index-toggle aria-label="Abrir índice de capítulos" aria-expanded="false">☰'));
  // Sair volta à origem guardada.
  assert.ok(js.includes("sessionStorage"));
  assert.ok(js.includes('sp7-journal-origin'));
  assert.ok(js.includes('starpark:journal-exit'));
  // Carregamento claro.
  assert.match(css, /\.sp7-journal-host \.sp7-journal-loading,[^{]*\{[^}]*background:[^}]*#dff3fd;[^}]*color: #0a1f3d;/s);
  // CSP mínima: só frame-src do YouTube.
  assert.ok(server.includes('frame-src https://www.youtube-nocookie.com https://www.youtube.com'));
  assert.ok(!server.includes("frame-src *"));
  assert.ok(server.includes('parseJournalSoundtrack'));
  assert.ok(server.includes('soundtrackFromLatestPublished'));
});

// ---------------------------------------------------------------------------
// Integração: admin publica com música, público recebe, Meu Replay herda.
// ---------------------------------------------------------------------------
let child; let base; let tempData;
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}
function cookieHeader(response) {
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  return cookies.map((cookie) => cookie.split(';')[0]).join('; ');
}
function csrfFrom(cookies) {
  const match = cookies.match(/sp_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}
async function login(identifier, password) {
  const response = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  assert.equal(response.status, 200);
  return cookieHeader(response);
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-musica-'));
  const today = new Date();
  const day = (offset) => new Date(today.getTime() + offset * 86400000).toISOString();
  const members = [{
    id: 'member-0', displayName: 'Membro 0', gameNickname: 'Nick0',
    playerTag: 'PYLQG28', phone: '+5511999999999', ageRange: '18-24',
    status: 'ACTIVE', joinedAt: day(-30), representedBrawlerName: 'Shelly',
    representedBrawlerKey: 'shelly', baselineTrophies: 9000, baselineStatus: 'CAPTURED',
    currentTrophies: 10100, currentTrophiesCapturedAt: day(-1),
    trophyHistory: [
      { trophies: 10000, capturedAt: day(-8) },
      { trophies: 10100, capturedAt: day(-1) },
    ],
    brawlers: [{ id: 16000000, name: 'Shelly', trophies: 900, power: 11, rank: 25 }],
    battleHistory: [{ id: 'b-0', battleTime: day(-2), brawlerName: 'Shelly', mode: 'gemGrab', map: 'Hard Rock Mine', result: 'victory' }],
    publicProfileSettings: { public: true },
  }];
  const salt = 'musica-test-salt';
  const passwordHash = crypto.scryptSync('senha-de-teste', salt, 64).toString('hex');
  const seeded = {
    users: [{ id: 'user-member-0', name: 'Membro 0', username: 'membro0', role: 'MEMBER', roles: ['MEMBER'], memberId: 'member-0', permissions: ['member.self'], salt, passwordHash, disabled: false, createdAt: day(-30) }],
    applications: [], members, events: [], announcements: [], weeklyJournal: [],
    audit: [], privacyRequests: [], snapshots: [], messageLogs: [], accountRequests: [],
    memberExitArchive: [], clubs: [], clubExitArchive: [],
    settings: { recruitmentOpen: true, showNickname: true, showTag: false, showEvolution: true },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(seeded));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData,
      BRAWL_STARS_API_TOKEN: '',
      STAR_PARK_OWNER_USERNAME: 'owner-teste', STAR_PARK_OWNER_PASSWORD: 'senha-owner-teste',
      STAR_PARK_SESSION_SECRET: 'segredo-de-teste-musica',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i += 1) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch { /* sobe */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Servidor de teste não iniciou.');
});
after(async () => {
  if (child && !child.killed) child.kill('SIGTERM');
  if (tempData) await fs.rm(tempData, { recursive: true, force: true });
});

test('integração: publicar com música, rejeitar link inválido e herdar no Meu Replay', async () => {
  const ownerCookies = await login('owner-teste', 'senha-owner-teste');
  const headers = {
    'content-type': 'application/json', cookie: ownerCookies,
    'x-csrf-token': csrfFrom(ownerCookies),
  };

  const invalid = await fetch(`${base}/api/admin/journal`, {
    method: 'POST', headers,
    body: JSON.stringify({
      status: 'DRAFT',
      editorial: { title: 'Com link errado', soundtrack: { url: 'https://example.com/video' } },
    }),
  });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /Link do YouTube inválido/);

  const publish = await fetch(`${base}/api/admin/journal`, {
    method: 'POST', headers,
    body: JSON.stringify({
      status: 'PUBLISHED',
      soundtrack: { url: `https://youtu.be/${ID}?si=x`, title: 'Tema da semana', startSeconds: 7, endSeconds: 77, volume: 45, loop: true },
      editorial: {
        title: 'Edição com trilha',
        soundtrack: { url: `https://youtu.be/${ID}?si=x`, title: 'Tema da semana', startSeconds: 7, endSeconds: 77, volume: 45, loop: true },
      },
    }),
  });
  assert.equal(publish.status, 200);
  const published = await publish.json();
  assert.deepEqual(published.issue.soundtrack, {
    videoId: ID, url: CANONICAL, title: 'Tema da semana',
    startSeconds: 7, endSeconds: 77, volume: 45, loop: true,
  });
  assert.deepEqual(published.issue.editorial.soundtrack, published.issue.soundtrack);

  const publicData = await (await fetch(`${base}/api/public/journal`)).json();
  assert.equal(publicData.issue.soundtrack.videoId, ID);
  assert.equal(publicData.archive[0].soundtrack.videoId, ID);
  const publicText = JSON.stringify(publicData);
  for (const forbidden of ['+5511999999999', 'PYLQG28', '18-24', 'si=x']) {
    assert.ok(!publicText.includes(forbidden), forbidden);
  }

  const memberCookies = await login('membro0', 'senha-de-teste');
  const personal = await (await fetch(`${base}/api/member/journal`, {
    headers: { cookie: memberCookies },
  })).json();
  assert.equal(personal.soundtrackFromLatestPublished, true);
  assert.deepEqual(personal.personal.soundtrack, published.issue.soundtrack);

  // Trocar a música por edição: republicar sem link tira a trilha.
  const republish = await fetch(`${base}/api/admin/journal`, {
    method: 'POST', headers,
    body: JSON.stringify({
      id: published.issue.id, status: 'PUBLISHED',
      editorial: { title: 'Edição sem trilha', soundtrack: null },
    }),
  });
  assert.equal(republish.status, 200);
  assert.equal((await republish.json()).issue.soundtrack, null);
  const personalAfter = await (await fetch(`${base}/api/member/journal`, {
    headers: { cookie: memberCookies },
  })).json();
  assert.equal(personalAfter.soundtrackFromLatestPublished, false);
  assert.equal(personalAfter.personal.soundtrack, null);
  assert.ok(personalAfter.personal.chapters.length >= 5);
});
