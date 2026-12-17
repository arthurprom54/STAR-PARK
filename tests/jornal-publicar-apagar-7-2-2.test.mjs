import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFile(path.join(ROOT, file), 'utf8');
let child; let tempData; let base; let cookie = ''; let csrf = '';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function req(pathname, options = {}) {
  const response = await fetch(base + pathname, {
    ...options,
    headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(options.headers || {}) },
  });
  for (const setCookie of (response.headers.getSetCookie ? response.headers.getSetCookie() : [])) {
    const pair = setCookie.split(';')[0];
    const name = pair.split('=')[0];
    cookie = cookie.split('; ').filter((x) => x && !x.startsWith(name + '=')).concat(pair).join('; ');
  }
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-jornal-722-'));
  const today = new Date();
  const day = (offset) => new Date(today.getTime() + offset * 86400000).toISOString();
  const members = Array.from({ length: 4 }, (_, i) => ({
    id: `member-${i}`, displayName: `Membro ${i}`, gameNickname: `Nick${i}`,
    playerTag: 'PYLQG28', phone: '+5511999999999', ageRange: '18-24',
    status: 'ACTIVE', joinedAt: day(-30),
    representedBrawlerName: 'Shelly', representedBrawlerKey: 'shelly',
    baselineTrophies: 9000 + i * 1000, baselineStatus: 'CAPTURED',
    currentTrophies: 10100 + i * 1000, currentTrophiesCapturedAt: day(-1),
    trophyHistory: [
      { trophies: 10000 + i * 1000, capturedAt: day(-8) },
      { trophies: 10100 + i * 1000, capturedAt: day(-1) },
    ],
    brawlers: [{ id: 16000000, name: 'SHELLY', trophies: 900, power: 11, rank: 25, gadgets: [], starPowers: [], gears: [] }],
    battleHistory: [{ id: `b-${i}`, battleTime: day(-2), brawlerName: 'Shelly', mode: 'gemGrab', map: 'Hard Rock Mine', result: 'victory' }],
    publicProfileSettings: { public: true },
  }));
  const salt = 'jornal-722-salt';
  const passwordHash = crypto.scryptSync('senha-membro-722', salt, 64).toString('hex');
  const store = {
    users: [{ id: 'user-member-0', name: 'Membro 0', username: 'membro0', role: 'MEMBER', roles: ['MEMBER'], memberId: 'member-0', permissions: ['member.self'], salt, passwordHash, disabled: false, createdAt: day(-30) }],
    applications: [], members, events: [], announcements: [],
    weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [], messageLogs: [],
    accountRequests: [], memberExitArchive: [], clubs: [], clubExitArchive: [],
    settings: { recruitmentOpen: true, showNickname: true, showTag: false, showEvolution: true },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData,
      STAR_PARK_STORAGE_DRIVER: 'json', BRAWL_STARS_API_TOKEN: '',
      STAR_PARK_OWNER_USERNAME: 'owner-teste', STAR_PARK_OWNER_PASSWORD: 'senha-owner-teste-722',
      STAR_PARK_SESSION_SECRET: 'segredo-de-teste-722-local',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) break; } catch { /* sobe */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const login = await req('/api/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'owner-teste', password: 'senha-owner-teste-722' }),
  });
  assert.equal(login.status, 200);
  csrf = (await req('/api/session')).data.csrf;
  assert.ok(csrf);
});

after(async () => {
  if (child && !child.killed) child.kill('SIGTERM');
  if (tempData) await fs.rm(tempData, { recursive: true, force: true });
});

function compactPayload(issue, status, extra = {}) {
  const soundtrack = {
    url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Música da edição',
    startSeconds: 5, endSeconds: null, volume: 40, loop: false,
  };
  return JSON.stringify({
    title: 'Jornal STAR PARK', subtitle: 'A semana da House em números reais.',
    periodStart: issue.periodStart, periodEnd: issue.periodEnd,
    heroBrawlerId: 'rey', soundtrack,
    chapters: issue.chapters.map((ch) => ({
      id: ch.id, enabled: true, title: ch.title, description: ch.description || '',
    })),
    editorial: { status, season: null, updatedAt: new Date().toISOString(), soundtrack },
    status: status === 'published' ? 'PUBLISHED' : 'DRAFT',
    ...extra,
  });
}

test('7.2.2 editor manda só o editorial compacto e mostra o erro real', async () => {
  const [editor, sp7] = await Promise.all([read('public/journal-replay.js'), read('public/starpark-7.js')]);
  assert.match(editor, /Só o editorial viaja/);
  assert.doesNotMatch(editor, /var editorial = clone\(issue\)/);
  assert.match(editor, /Não foi possível salvar: ' \+ \(e && e\.message/);
  assert.doesNotMatch(editor, /Não deu para salvar agora\. Tente de novo\./);
  assert.match(editor, /data-ae-delete-archive/);
  assert.match(editor, /some da home e da página do Jornal/);
  assert.match(sp7, /method:'DELETE'/);
  assert.match(sp7, /host\.hidden=!issue/);
});

test('7.2.2 salvar rascunho, publicar com música, apagar, sumir e republicar', async () => {
  const admin = await req('/api/admin/journal');
  assert.equal(admin.status, 200);
  const suggested = admin.data.suggested;
  assert.ok(suggested.chapters.length >= 5);

  // payload do editor antigo (edição inteira) não estoura mais o limite
  const whole = JSON.stringify({ ...suggested, status: 'DRAFT' });
  assert.ok(compactPayload(suggested, 'draft').length < whole.length / 2,
    'o editorial compacto é bem menor que a edição inteira, que estourava o limite antigo de 16 KB');

  let result = await req('/api/admin/journal', {
    method: 'POST', headers: { 'X-CSRF-Token': csrf }, body: compactPayload(suggested, 'draft'),
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.issue.status, 'DRAFT');
  const draftId = result.data.issue.id;

  result = await req('/api/admin/journal', {
    method: 'POST', headers: { 'X-CSRF-Token': csrf },
    body: compactPayload(suggested, 'published', { id: draftId }),
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.issue.status, 'PUBLISHED');
  assert.equal(result.data.issue.soundtrack.videoId, 'dQw4w9WgXcQ');
  assert.equal(result.data.issue.heroBrawler.name, 'Rey');
  const publishedId = result.data.issue.id;

  result = await req('/api/public/journal');
  assert.equal(result.data.available, true);
  assert.equal(result.data.issue.id, publishedId);

  // apagar sem CSRF é recusado com causa específica
  result = await req('/api/admin/journal/' + encodeURIComponent(publishedId), { method: 'DELETE' });
  assert.equal(result.status, 403);

  result = await req('/api/admin/journal/' + encodeURIComponent(publishedId), {
    method: 'DELETE', headers: { 'X-CSRF-Token': csrf },
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.suppressed, true);

  // some do público com estado honesto, sem gerar edição ao vivo por cima
  result = await req('/api/public/journal');
  assert.equal(result.data.available, false);
  assert.equal(result.data.issue, null);
  assert.equal(result.data.suppressed, true);
  assert.equal(result.data.archive.length, 0);

  // Meu Replay continua de pé, sem música da edição apagada
  const ownerCookie = cookie; const ownerCsrf = csrf;
  cookie = '';
  result = await req('/api/login', {
    method: 'POST', body: JSON.stringify({ identifier: 'membro0', password: 'senha-membro-722' }),
  });
  assert.equal(result.status, 200);
  result = await req('/api/member/journal');
  assert.equal(result.status, 200);
  assert.equal(result.data.available, true);
  assert.equal(result.data.soundtrackFromLatestPublished, false);
  cookie = ownerCookie; csrf = ownerCsrf;

  // republicar nova edição normalmente depois de apagar
  result = await req('/api/admin/journal', {
    method: 'POST', headers: { 'X-CSRF-Token': csrf }, body: compactPayload(suggested, 'published'),
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  result = await req('/api/public/journal');
  assert.equal(result.data.available, true);
  assert.equal(result.data.issue.soundtrack.videoId, 'dQw4w9WgXcQ');
  const liveId = result.data.issue.id;

  // 7.5.6: salvar rascunho com o id da publicada nunca despublica
  result = await req('/api/admin/journal', {
    method: 'POST', headers: { 'X-CSRF-Token': csrf },
    body: compactPayload(suggested, 'draft', { id: liveId }),
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.issue.status, 'DRAFT');
  assert.notEqual(result.data.issue.id, liveId);
  assert.equal(result.data.preservedPublishedId, liveId);
  result = await req('/api/public/journal');
  assert.equal(result.data.available, true);
  assert.equal(result.data.issue.id, liveId);

  // erros específicos em português, nunca genérico
  result = await req('/api/admin/journal', {
    method: 'POST', headers: { 'X-CSRF-Token': csrf },
    body: JSON.stringify({ title: 'X', soundtrack: { url: 'https://exemplo.com/video' }, status: 'DRAFT' }),
  });
  assert.equal(result.status, 400);
  assert.match(result.data.error, /Link do YouTube inválido/);
  result = await req('/api/admin/journal/nao-existe', {
    method: 'DELETE', headers: { 'X-CSRF-Token': csrf },
  });
  assert.equal(result.status, 404);
  assert.match(result.data.error, /não encontrada/);
});
