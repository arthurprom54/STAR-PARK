import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

// 7.6.7 — Promoção de administrador a owner.
// Regras da Zilene: qualquer owner inicia (pré-requisitos: administrador há
// pelo menos 7 dias + ativo; confirmação forte frase+senha); espera de 3 dias
// com cronômetro; só a conta principal pula a espera; cancelar = quem iniciou
// ou a principal; principal protegida; principal rebaixa promovidos.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scrypt = promisify(crypto.scrypt);
let child, base, tempData, port;
const DAY = 86400000;
const daysAgo = n => new Date(Date.now() - n * DAY).toISOString();
const passwords = {
  principal: 'Principal!Forte2026',
  velho: 'AdminVelho!2026',
  novo: 'AdminNovo!2026',
  sete: 'AdminSete!2026',
  membro: 'MembroComum!2026',
};

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function waitHealth() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }
async function startServer(extraEnv = {}) {
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: 'principal', STAR_PARK_OWNER_PASSWORD: passwords.principal, STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex'), STAR_PARK_DISABLE_CATALOG_SYNC: '1', ...extraEnv },
    stdio: 'ignore',
  });
  await waitHealth();
}
async function stopServer() { if (child && !child.killed) { child.kill('SIGTERM'); await new Promise(r => setTimeout(r, 250)); } }
async function login(username, password) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200, `login ${username}`);
  const cookies = r.headers.getSetCookie();
  const csrf = decodeURIComponent(cookies.find(c => c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1] || '');
  assert.ok(csrf);
  return { cookie: cookies.map(c => c.split(';')[0]).join('; '), csrf, user: (await r.json()).user };
}
async function post(session, url, body) {
  return fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: session.cookie, 'x-csrf-token': session.csrf }, body: JSON.stringify(body || {}) });
}
async function getUsers(session) {
  const r = await fetch(`${base}/api/admin/users`, { headers: { cookie: session.cookie } });
  assert.equal(r.status, 200);
  return (await r.json()).items;
}
const byUsername = (items, username) => items.find(u => u.username === username);

let principal, promovido;

before(async () => {
  port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-owner767-'));
  const mkUser = async (id, name, username, role, password, extra = {}) => {
    const salt = crypto.randomBytes(16).toString('hex');
    return { id, name, username, role, roles: extra.roles || [role], memberId: extra.memberId || null, permissions: role === 'OWNER' ? ['*'] : [], salt, passwordHash: (await scrypt(password, salt, 64)).toString('hex'), createdAt: extra.createdAt || daysAgo(60), disabled: false, ...(extra.adminSince ? { adminSince: extra.adminSince } : {}) };
  };
  const member = (id, displayName, playerTag) => ({ id, displayName, gameNickname: displayName, playerTag, status: 'ACTIVE', joinedAt: daysAgo(50), representedBrawlerKey: 'shelly', representedBrawlerName: 'Shelly', baselineTrophies: 9000, baselineStatus: 'CAPTURED', currentTrophies: 10000, trophyHistory: [], brawlers: [], battleHistory: [] });
  const store = {
    users: [
      // Principal SEM a marca primaryOwner: a migração tem que marcar a owner mais antiga.
      await mkUser('u-principal', 'Dona Principal', 'principal', 'OWNER', passwords.principal, { createdAt: daysAgo(300) }),
      await mkUser('u-velho', 'Admin Velho', 'velho', 'ADMIN', passwords.velho, { memberId: 'm-velho', roles: ['ADMIN', 'MEMBER'], adminSince: daysAgo(40) }),
      await mkUser('u-novo', 'Admin Novo', 'novo', 'ADMIN', passwords.novo, { adminSince: daysAgo(3) }),
      await mkUser('u-sete', 'Admin Sete', 'sete', 'ADMIN', passwords.sete, { memberId: 'm-sete', roles: ['ADMIN', 'MEMBER'], adminSince: daysAgo(8) }),
      await mkUser('u-membro', 'Membro Comum', 'membro', 'MEMBER', passwords.membro, {}),
    ],
    applications: [], members: [member('m-velho', 'Admin Velho', 'PYLQG'), member('m-sete', 'Admin Sete', 'QRGPL')],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [], messageLogs: [], accountRequests: [], memberExitArchive: [],
    clubs: [{ id: 'clube-1', name: 'Clube da Casa', tag: '2PP0', members: [{ tag: 'PYLQG' }, { tag: 'QRGPL' }] }],
    clubExitArchive: [], settings: { recruitmentOpen: true },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  await startServer();
  principal = await login('principal', passwords.principal);
});
after(async () => { await stopServer(); if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.7 migração marca a owner mais antiga como conta principal', async () => {
  assert.equal(principal.user.primaryOwner, true);
  const items = await getUsers(principal);
  assert.equal(byUsername(items, 'principal').primaryOwner, true);
  assert.equal(byUsername(items, 'velho').ownerPromotionEligibility.eligible, true);
  assert.equal(byUsername(items, 'novo').ownerPromotionEligibility.eligible, false);
});

test('7.6.7 pré-requisito de 7 dias barra administrador novo', async () => {
  const r = await post(principal, '/api/admin/users/u-novo/promote-owner', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.principal });
  assert.equal(r.status, 409);
  assert.match((await r.json()).error, /7 dias/);
});

test('7.6.7 confirmação forte errada barra a promoção', async () => {
  let r = await post(principal, '/api/admin/users/u-velho/promote-owner', { confirmation: 'promover', password: passwords.principal });
  assert.equal(r.status, 400);
  r = await post(principal, '/api/admin/users/u-velho/promote-owner', { confirmation: 'PROMOVER A PROPRIEDADE', password: 'senha-errada' });
  assert.equal(r.status, 403);
});

test('7.6.7 promoção entra em espera de 3 dias e não efetiva antes da hora', async () => {
  const before = Date.now();
  const r = await post(principal, '/api/admin/users/u-velho/promote-owner', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.principal });
  assert.equal(r.status, 200);
  const data = await r.json();
  const wait = Date.parse(data.effectiveAt) - before;
  assert.ok(wait > 3 * DAY - 60000 && wait < 3 * DAY + 60000, `espera de 3 dias: ${wait}`);
  const pending = byUsername(await getUsers(principal), 'velho');
  assert.ok(pending.ownerPromotionPending, 'pendente visível');
  assert.equal(pending.ownerPromotionPending.effectiveAt, data.effectiveAt);
  const early = await post(principal, '/api/admin/users/u-velho/promote-owner/effectivate', {});
  assert.equal(early.status, 409);
  assert.match((await early.json()).error, /3 dias/);
});

test('7.6.7 principal cancela e depois pula a espera com confirmação forte', async () => {
  let r = await post(principal, '/api/admin/users/u-velho/promote-owner/cancel', {});
  assert.equal(r.status, 200);
  assert.equal(byUsername(await getUsers(principal), 'velho').ownerPromotionPending, null);
  r = await post(principal, '/api/admin/users/u-velho/promote-owner', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.principal });
  assert.equal(r.status, 200);
  r = await post(principal, '/api/admin/users/u-velho/promote-owner/skip-wait', { confirmation: 'PROMOVER A PROPRIEDADE', password: 'errada' });
  assert.equal(r.status, 403);
  r = await post(principal, '/api/admin/users/u-velho/promote-owner/skip-wait', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.principal });
  assert.equal(r.status, 200);
  const promotedUser = byUsername(await getUsers(principal), 'velho');
  assert.equal(promotedUser.role, 'OWNER');
  assert.ok(promotedUser.roles.includes('OWNER'));
  assert.equal(promotedUser.primaryOwner, false);
  promovido = await login('velho', passwords.velho);
  assert.equal(promovido.user.role, 'OWNER');
});

test('7.6.7 owner promovido inicia promoção, mas não pula a espera; quem iniciou cancela', async () => {
  let r = await post(promovido, '/api/admin/users/u-sete/promote-owner', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.velho });
  assert.equal(r.status, 200, 'promovido inicia');
  r = await post(promovido, '/api/admin/users/u-sete/promote-owner/skip-wait', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.velho });
  assert.equal(r.status, 403, 'promovido não pula');
  assert.match((await r.json()).error, /principal/);
  r = await post(promovido, '/api/admin/users/u-sete/promote-owner/cancel', {});
  assert.equal(r.status, 200, 'quem iniciou cancela');
  // Principal inicia; promovido (que não iniciou) não cancela; principal cancela.
  r = await post(principal, '/api/admin/users/u-sete/promote-owner', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.principal });
  assert.equal(r.status, 200);
  r = await post(promovido, '/api/admin/users/u-sete/promote-owner/cancel', {});
  assert.equal(r.status, 403, 'terceiro não cancela');
  r = await post(principal, '/api/admin/users/u-sete/promote-owner/cancel', {});
  assert.equal(r.status, 200, 'principal cancela');
});

test('7.6.7 promovido não mexe na principal, mas usa Senhas das contas nos outros', async () => {
  let r = await post(promovido, '/api/admin/users/u-principal/temporary-password', {});
  assert.equal(r.status, 403);
  r = await post(promovido, '/api/admin/users/u-principal/suspend', { reason: 'tentativa de teste' });
  assert.equal(r.status, 403);
  r = await post(promovido, '/api/admin/users/u-principal/demote-owner', { confirmation: 'REBAIXAR PROPRIEDADE', password: passwords.velho });
  assert.equal(r.status, 403);
  r = await post(promovido, '/api/admin/users/u-membro/temporary-password', {});
  assert.equal(r.status, 200, 'promovido gera senha temporária de membro');
  assert.ok((await r.json()).temporaryPassword);
});

test('7.6.7 principal gera senha do promovido e rebaixa promovido a administrador', async () => {
  let r = await post(principal, '/api/admin/users/u-velho/temporary-password', {});
  assert.equal(r.status, 200, 'principal gera senha do promovido');
  r = await post(principal, '/api/admin/users/u-velho/demote-owner', { confirmation: 'REBAIXAR PROPRIEDADE', password: 'errada' });
  assert.equal(r.status, 403);
  r = await post(principal, '/api/admin/users/u-velho/demote-owner', { confirmation: 'REBAIXAR PROPRIEDADE', password: passwords.principal });
  assert.equal(r.status, 200);
  const demoted = byUsername(await getUsers(principal), 'velho');
  assert.equal(demoted.role, 'ADMIN');
  // Auditoria completa do ciclo.
  const auditRes = await fetch(`${base}/api/admin/audit`, { headers: { cookie: principal.cookie } });
  const actions = (await auditRes.json()).items.map(a => a.action);
  for (const expected of ['Promoção a Propriedade iniciada', 'Promoção a Propriedade cancelada', 'Espera de promoção a Propriedade pulada', 'Conta promovida a Propriedade', 'Propriedade rebaixada à administração', 'Conta principal marcada']) {
    assert.ok(actions.includes(expected), `auditoria: ${expected}`);
  }
});

test('7.6.7 espera vencida efetiva sozinha na consulta (relógio adiantado 3 dias)', async () => {
  let r = await post(principal, '/api/admin/users/u-sete/promote-owner', { confirmation: 'PROMOVER A PROPRIEDADE', password: passwords.principal });
  assert.equal(r.status, 200);
  await stopServer();
  await startServer({ STAR_PARK_CLOCK_OFFSET_MS: String(3 * DAY + 60000) });
  principal = await login('principal', passwords.principal);
  const sete = byUsername(await getUsers(principal), 'sete');
  assert.equal(sete.role, 'OWNER', 'efetivou após os 3 dias');
  assert.equal(sete.ownerPromotionPending, null);
});

test('7.6.7 tela tem painel, cronômetro segundo a segundo e textos das regras', async () => {
  const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(html, /Promoção a <em>Propriedade<\/em>/);
  assert.match(html, /PROMOVER A PROPRIEDADE/);
  assert.match(html, /REBAIXAR PROPRIEDADE/);
  assert.doesNotMatch(app, /DONA PRINCIPAL|PROMOÇÃO EM ESPERA|ownerBadge/);
  assert.match(app, /Conta principal/);
  assert.match(app, /Propriedade/);
  assert.match(app, /Administração/);
  assert.match(html, /Só a conta principal pula a espera/);
  assert.match(html, /sp-owner-hero/);
  assert.match(app, /ownerCountdownParts/);
  assert.match(app, /data-owner-unit/);
  assert.match(app, /sp-owner-progress/);
  const css = await fs.readFile(path.join(ROOT, 'public/styles.css'), 'utf8');
  assert.match(css, /\.sp-owner-countdown/);
  assert.match(css, /linear-gradient\(115deg,#0871c9/);
  assert.match(app, /data-owner-countdown/);
  assert.match(app, /setInterval\(tick,1000\)/);
  assert.match(app, /formatOwnerCountdown/);
});
