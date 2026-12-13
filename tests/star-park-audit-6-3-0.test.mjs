import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFile(path.join(ROOT, file), 'utf8');
let child, base, tempData, sessionSecret;
const ownerPassword = 'VeryStrong!OwnerPass2026';

async function freePort() {
  const s = net.createServer();
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}
async function startServer() {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: 'owner', STAR_PARK_OWNER_PASSWORD: ownerPassword, STAR_PARK_SESSION_SECRET: sessionSecret },
    stdio: 'ignore',
  });
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('Servidor não iniciou.');
}
async function stopServer() {
  if (child && !child.killed) { child.kill('SIGTERM'); await new Promise(r => child.once('exit', r)); }
}
before(async () => {
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-audit-'));
  sessionSecret = crypto.randomBytes(48).toString('hex');
  await startServer();
});
after(async () => { await stopServer(); if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('auditoria: sessão stateless sobrevive a restart do servidor', async () => {
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: ownerPassword }) });
  assert.equal(login.status, 200);
  const cookies = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  await stopServer();
  await startServer();
  const session = await fetch(`${base}/api/session`, { headers: { cookie: cookies } });
  const body = await session.json();
  assert.equal(body.authenticated, true);
  assert.equal(body.user.role, 'OWNER');
  assert.ok(body.csrf);
});

test('auditoria: perfil público inexistente/privado retorna 404 sem vazar dados', async () => {
  const r = await fetch(`${base}/api/public/members/nao-existe`);
  assert.equal(r.status, 404);
  const summary = await (await fetch(`${base}/api/public/summary`)).json();
  assert.ok('playerOfWeek' in summary);
  assert.equal(summary.playerOfWeek, null);
});

test('auditoria: catálogo filtra IDs fora da faixa oficial e deduplica lançamento', async () => {
  const server = await read('server.mjs');
  assert.match(server, /brawlerId<16000000\|\|brawlerId>16000999/);
  assert.match(server, /seenRelease/);
  const snapshot = JSON.parse(await read('public/brawlers.json'));
  const releases = snapshot.map(b => b.releaseNumber);
  assert.equal(new Set(releases).size, releases.length);
});

test('auditoria: cliente sem textos crus da lista da auditoria', async () => {
  const app = await read('public/app.js');
  const next = await read('public/starpark-next.js');
  const html = await read('public/index.html');
  for (const forbidden of ['API de jogadores pendente', 'BRAWL_STARS_API_TOKEN no Render', 'melhoria(s)', 'MEMBER ZONE', 'Notificacoes', 'Aguardando confirmacao']) {
    assert.ok(!app.includes(forbidden) && !next.includes(forbidden) && !html.includes(forbidden), `texto cru restante: ${forbidden}`);
  }
  assert.match(app, /data-player-profile/);
  assert.match(app, /shareCardImage/);
  assert.match(app, /contactMarkup/);
  assert.match(html, /MOSTRAR|Esqueceu a senha/);
});
