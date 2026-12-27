import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFile(path.join(ROOT, name), 'utf8');
let child; let base; let tempData; let headers;

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}
const cookiesOf = (response) => (response.headers.getSetCookie ? response.headers.getSetCookie() : [])
  .map((cookie) => cookie.split(';')[0]).join('; ');
async function change(memberId, brawlerId) {
  const response = await fetch(`${base}/api/admin/members/${memberId}/representative-brawler`, {
    method: 'POST', headers, body: JSON.stringify({ brawlerId }),
  });
  return { status: response.status, data: await response.json() };
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-representante-'));
  const member = (id, displayName, key, name) => ({
    id, displayName, gameNickname: displayName, playerTag: 'PYLQG28', status: 'ACTIVE',
    joinedAt: '2026-01-10T12:00:00.000Z', representedBrawlerId: null,
    representedBrawlerKey: key, representedBrawlerName: name,
    baselineTrophies: 9000, baselineStatus: 'CAPTURED', currentTrophies: 10000,
    trophyHistory: [], brawlers: [], battleHistory: [],
  });
  const store = {
    users: [], applications: [{
      id: 'app-reserva', displayName: 'Reserva', playerTag: 'QY9YQY9', status: 'PENDING',
      desiredBrawlerKey: 'thunder-frogs', desiredBrawlerName: 'Thunder Frogs',
      createdAt: '2026-12-19T12:00:00.000Z',
    }],
    members: [
      member('sophii', 'Sophii', 'kaze', 'Kaze'),
      member('king', 'King.VKZ', 'rey', 'Rey'),
    ],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [],
    snapshots: [], messageLogs: [], accountRequests: [], memberExitArchive: [],
    clubs: [], clubExitArchive: [], settings: { recruitmentOpen: true },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', STAR_PARK_DISABLE_CATALOG_SYNC: '1',
      BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: 'owner-teste',
      STAR_PARK_OWNER_PASSWORD: 'senha-owner-teste', STAR_PARK_SESSION_SECRET: 'segredo-de-teste',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i += 1) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) break; } catch { /* sobe */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const login = await fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: 'owner-teste', password: 'senha-owner-teste' }),
  });
  assert.equal(login.status, 200);
  const cookies = cookiesOf(login);
  const csrf = decodeURIComponent(cookies.match(/sp_csrf=([^;]+)/)[1]);
  headers = { 'content-type': 'application/json', cookie: cookies, 'x-csrf-token': csrf };
});
after(async () => {
  if (child && !child.killed) child.kill('SIGTERM');
  if (tempData) await fs.rm(tempData, { recursive: true, force: true });
});

test('7.6.1 seletor do Monitoramento usa a chave estável do Brawler', async () => {
  const next = await read('public/app.js'); // 7.6.11 fusão: o seletor mora no cartão do membro, na lista única
  assert.match(next, /<option value="\$\{esc\(item\.key\)\}"/);
  assert.match(next, /item\.key===member\.representedBrawlerKey/);
  assert.doesNotMatch(next, /representativeOptions=.*<option value="\$\{esc\(item\.id\)\}"/);
});

test('7.6.1 catálogo reconhece Thunder Frogs, Rey e Ruby sem ID oficial', async () => {
  const supplement = JSON.parse(await read('public/brawlers-supplement.json'));
  const items = Array.isArray(supplement) ? supplement : supplement.items;
  for (const key of ['thunder-frogs', 'rey', 'ruby']) {
    const item = items.find((entry) => entry.key === key);
    assert.ok(item, key);
    assert.equal(item.id ?? null, null, key);
  }
});

test('7.6.1 Sophii troca Kaze para Ruby, persiste e audita', async () => {
  const result = await change('sophii', 'ruby');
  assert.equal(result.status, 200);
  assert.equal(result.data.brawler, 'Ruby');
  const store = JSON.parse(await fs.readFile(path.join(tempData, 'store.json'), 'utf8'));
  const sophii = store.members.find((item) => item.id === 'sophii');
  assert.equal(sophii.representedBrawlerKey, 'ruby');
  assert.equal(sophii.representedBrawlerName, 'Ruby');
  assert.ok(store.audit.some((entry) => entry.detail === 'Sophii: Kaze → Ruby'));
});

test('7.6.1 Brawler ocupado e reservado continuam bloqueados', async () => {
  assert.equal((await change('sophii', 'rey')).status, 409);
  assert.equal((await change('sophii', 'thunder-frogs')).status, 409);
});

test('7.6.1 erro de catálogo só para inexistente ou valor vazio', async () => {
  for (const value of ['', 'null', 'undefined', 'brawler-que-nao-existe']) {
    const result = await change('sophii', value);
    assert.equal(result.status, 400, value);
    assert.match(result.data.error, /Brawler não encontrado no catálogo atual/);
  }
});
