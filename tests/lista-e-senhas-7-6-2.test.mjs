import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 7.6.2 — (1) duas listas de Brawlers para copiar (administradores com
// telefone/nickname/clube; candidato só com nomes) e (2) senha temporária
// gerada só pela conta dona (OWNER), com troca obrigatória no login.
// Todos os dados aqui são fictícios.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, base, tempData;
let ownerAuth, memberTemp, adminTemp;

const ADMIN_PERMISSIONS = ['applications.read','applications.write','applications.phone','members.read','members.write','clubs.read','clubs.write','events.write','announcements.write','messages.write','users.read','users.write','privacy.read','settings.write','api.sync','audit.read'];
function hashed(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, passwordHash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function user(id, name, username, role, password, extra = {}) {
  return { id, name, username, role, roles: [role], memberId: null, permissions: role === 'OWNER' ? ['*'] : role === 'ADMIN' ? [...ADMIN_PERMISSIONS] : ['member.self'], ...hashed(password), createdAt: '2026-12-01T00:00:00.000Z', disabled: false, ...extra };
}

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function wait() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return r.json(); } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }
function authFrom(response) {
  const cookies = response.headers.getSetCookie();
  return { cookie: cookies.map(c => c.split(';')[0]).join('; '), csrf: decodeURIComponent(cookies.find(c => c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1] || '') };
}
async function login(username, password) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  return { response: r, auth: r.ok ? authFrom(r) : null, body: await r.json().catch(() => ({})) };
}
function call(auth, url, body) {
  return fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf }, body: JSON.stringify(body || {}) });
}
function get(auth, url) { return fetch(`${base}${url}`, { headers: { cookie: auth.cookie } }); }

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-762-'));
  const approved = [{ status: 'APPROVED', at: '2026-12-01T00:00:00.000Z', by: 'Teste' }, { status: 'ACTIVE', at: '2026-12-01T01:00:00.000Z', by: 'Teste' }];
  const store = {
    users: [
      user('u-owner', 'Dona Teste', 'dona', 'OWNER', 'SenhaDaDona!2026'),
      user('u-owner2', 'Segunda Dona', 'dona2', 'OWNER', 'SenhaDaDona2!2026'),
      user('u-admin', 'Admin Teste', 'admin.teste', 'ADMIN', 'SenhaDoAdmin!2026', { memberId: 'm-beto', roles: ['ADMIN', 'MEMBER'] }),
      user('u-member', 'Ana Teste', 'ana.teste', 'MEMBER', 'SenhaDaAna!2026', { memberId: 'm-ana' }),
      user('u-disabled', 'Conta Bloqueada', 'bloqueada', 'MEMBER', 'SenhaBloqueada!2026', { disabled: true }),
    ],
    applications: [
      { id: 'app-ana', displayName: 'Ana Teste', gameNickname: 'AnaNick', playerTag: 'PYLQG', phone: '+5511999990001', desiredBrawlerKey: 'bibi', desiredBrawlerName: 'Bibi', status: 'ACTIVE', history: approved },
      { id: 'app-beto', displayName: 'Beto Teste', gameNickname: 'BetoNick', playerTag: 'QRGPL', phone: '+554192480709', desiredBrawlerKey: 'shade', desiredBrawlerName: 'Shade', status: 'ACTIVE', history: approved },
      { id: 'app-reserva', displayName: 'Reserva Teste', gameNickname: null, playerTag: 'JY2P9', phone: '+5511999990003', desiredBrawlerKey: 'thunder-frogs', desiredBrawlerName: 'Thunder Frogs', status: 'PENDING', history: [], reservationExpiresAt: '2099-01-01T00:00:00.000Z' },
    ],
    members: [
      { id: 'm-ana', applicationId: 'app-ana', displayName: 'Ana Teste', gameNickname: 'AnaNick', playerTag: 'PYLQG', representedBrawlerKey: 'bibi', representedBrawlerName: 'Bibi', status: 'ACTIVE', playerStats: { club: { name: 'Clube Teste', tag: 'CLUBTAG' } } },
      { id: 'm-beto', applicationId: 'app-beto', displayName: 'Beto Teste', gameNickname: 'BetoNick', playerTag: 'QRGPL', representedBrawlerKey: 'shade', representedBrawlerName: 'Shade', status: 'ACTIVE', playerStats: null },
      { id: 'm-cida', applicationId: null, displayName: 'Cida Teste', gameNickname: null, playerTag: 'V2P9Q', representedBrawlerKey: 'gray', representedBrawlerName: 'Gray', status: 'ACTIVE', playerStats: null },
    ],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [],
    messageLogs: [], accountRequests: [], memberExitArchive: [],
    clubs: [{ id: 'club-1', name: 'Clube Teste', tag: 'CLUBTAG', members: [{ tag: 'QRGPL', name: 'BetoNick' }], memberCount: 1 }],
    clubExitArchive: [],
    settings: { recruitmentOpen: true, showNickname: true, showTag: false, showEvolution: true, reservationHours: 72 },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', STAR_PARK_DISABLE_CATALOG_SYNC: '1', BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: 'dona', STAR_PARK_OWNER_PASSWORD: 'SenhaDaDona!2026', STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex'), STAR_PARK_DISABLE_CATALOG_SYNC: '1' }, stdio: 'ignore' });
  const health = await wait();
  assert.equal(health.appVersion, '7.6.10');
  const ownerLogin = await login('dona', 'SenhaDaDona!2026');
  assert.equal(ownerLogin.response.status, 200);
  assert.equal(ownerLogin.body.user.mustChangePassword, false);
  ownerAuth = ownerLogin.auth;
});
after(async () => { if (child && !child.killed) child.kill('SIGTERM'); if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.2 formato exato das duas listas (telefone como cadastrado, clube, reservado, sem duplicar)', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const start = app.indexOf('// 7.6.2 listas de Brawlers (inicio)');
  const end = app.indexOf('// 7.6.2 listas de Brawlers (fim)');
  assert.ok(start >= 0 && end > start, 'funções das listas presentes');
  const { buildBrawlerAdminListText, buildBrawlerCandidateListText } = new Function(`${app.slice(start, end)}; return { buildBrawlerAdminListText, buildBrawlerCandidateListText };`)();
  const members = [
    { id: 'm-ana', displayName: 'Ana Teste', gameNickname: 'AnaNick', representedBrawlerName: 'Bibi', status: 'ACTIVE' },
    { id: 'm-beto', displayName: 'Beto Teste', gameNickname: 'BetoNick', representedBrawlerName: 'Shade', status: 'ACTIVE' },
    { id: 'm-cida', displayName: 'Cida Teste', gameNickname: null, representedBrawlerName: 'Gray', status: 'ACTIVE' },
    { id: 'm-fora', displayName: 'Fora', representedBrawlerName: 'Colt', status: 'LEFT' },
  ];
  const exportItems = [
    { id: 'm-ana', displayName: 'Ana Teste', gameNickname: 'AnaNick', phone: '+5511999990001', inClub: true },
    { id: 'm-beto', displayName: 'Beto Teste', gameNickname: 'BetoNick', phone: '+554192480709', inClub: false },
    { id: 'm-cida', displayName: 'Cida Teste', gameNickname: null, phone: null, inClub: false },
  ];
  const roster = [
    { name: 'Shelly', status: 'AVAILABLE' },
    { name: 'Bibi', status: 'UNAVAILABLE' },
    { name: 'Bibi', status: 'AVAILABLE' },
    { name: 'Shade', status: 'UNAVAILABLE' },
    { name: 'Gray', status: 'UNAVAILABLE' },
    { name: 'Thunder Frogs', status: 'RESERVED' },
    { name: 'Nita', status: 'AVAILABLE' },
  ];
  const adminText = buildBrawlerAdminListText(members, exportItems, roster);
  assert.equal(adminText, [
    'Brawlers indisponíveis:',
    '1. Bibi - +5511999990001',
    'AnaNick - Clube: ✅',
    '',
    '2. Shade - +554192480709',
    'BetoNick - Clube: ❌',
    '',
    '3. Gray - sem número cadastrado',
    'Cida Teste - Clube: ❌',
    '',
    '4. Thunder Frogs - sem número cadastrado',
    '',
    'Brawlers disponíveis: Shelly, Nita',
  ].join('\n'));
  const candidateText = buildBrawlerCandidateListText(members, roster);
  assert.equal(candidateText, [
    'Brawlers disponíveis: Shelly, Nita',
    '',
    'Brawlers indisponíveis: Bibi, Shade, Gray, Thunder Frogs',
  ].join('\n'));
  assert.doesNotMatch(candidateText, /\+55|AnaNick|BetoNick|Clube/);
});

test('7.6.2 exportação traz inClub (lista do clube e playerStats) e telefone como cadastrado', async () => {
  const r = await get(ownerAuth, '/api/admin/member-roster-export');
  assert.equal(r.status, 200);
  const items = (await r.json()).items;
  const ana = items.find(i => i.id === 'm-ana');
  const beto = items.find(i => i.id === 'm-beto');
  const cida = items.find(i => i.id === 'm-cida');
  assert.equal(ana.inClub, true, 'Ana pelo playerStats.club.tag');
  assert.equal(beto.inClub, true, 'Beto pela lista de membros do clube');
  assert.equal(cida.inClub, false);
  assert.equal(beto.phone, '+554192480709', 'número sem o 9 sai como cadastrado');
  assert.equal(cida.phone, null);
});

test('7.6.2 botões, seção de senhas e tela de troca existem na interface', async () => {
  const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(html, /id="copyBrawlerAdminList"[^>]*>COPIAR LISTA \(ADMINISTRAÇÃO\)/);
  assert.match(html, /id="copyBrawlerCandidateList"[^>]*>COPIAR LISTA \(CANDIDATO\)/);
  assert.match(html, /id="passwordAccountsPanel"/);
  assert.match(html, /Senhas das contas/);
  assert.match(html, /id="mustChangePasswordModal"/);
  assert.match(html, /Troque sua senha/);
  assert.match(app, /GERAR SENHA TEMPORÁRIA/);
  assert.match(app, /\/temporary-password/);
  assert.match(app, /\/api\/account\/password/);
});

test('7.6.2 dona gera temporária de membro: sessões caem, login trava e troca libera', async () => {
  const before = await login('ana.teste', 'SenhaDaAna!2026');
  assert.equal(before.response.status, 200);
  const oldAuth = before.auth;

  const reset = await call(ownerAuth, '/api/admin/users/u-member/temporary-password', {});
  assert.equal(reset.status, 200);
  assert.match(reset.headers.get('cache-control') || '', /no-store/);
  const resetBody = await reset.json();
  memberTemp = resetBody.temporaryPassword;
  assert.match(memberTemp, /^[a-z]+\d{4}$/, 'palavra simples + 4 dígitos');
  assert.equal(resetBody.user.mustChangePassword, true);
  assert.ok(resetBody.revokedSessions >= 1);

  const oldSession = await get(oldAuth, '/api/member/me');
  assert.equal(oldSession.status, 401, 'sessão antiga invalidada');
  const oldPassword = await login('ana.teste', 'SenhaDaAna!2026');
  assert.equal(oldPassword.response.status, 401, 'senha antiga para de funcionar');

  const tempLogin = await login('ana.teste', memberTemp);
  assert.equal(tempLogin.response.status, 200);
  assert.equal(tempLogin.body.user.mustChangePassword, true);
  const tempAuth = tempLogin.auth;

  const blocked = await get(tempAuth, '/api/member/me');
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).code, 'MUST_CHANGE_PASSWORD');
  const session = await get(tempAuth, '/api/session');
  assert.equal(session.status, 200);
  assert.equal((await session.json()).user.mustChangePassword, true);

  const wrong = await call(tempAuth, '/api/account/password', { currentPassword: 'errada123', newPassword: 'NovaSenhaDaAna!2026' });
  assert.equal(wrong.status, 401);
  const same = await call(tempAuth, '/api/account/password', { currentPassword: memberTemp, newPassword: memberTemp });
  assert.equal(same.status, 400);
  const short = await call(tempAuth, '/api/account/password', { currentPassword: memberTemp, newPassword: 'abc' });
  assert.equal(short.status, 400);

  const changed = await call(tempAuth, '/api/account/password', { currentPassword: memberTemp, newPassword: 'NovaSenhaDaAna!2026' });
  assert.equal(changed.status, 200);
  const changedBody = await changed.json();
  assert.equal(changedBody.user.mustChangePassword, false);
  const newAuth = authFrom(changed);
  assert.ok(newAuth.csrf && newAuth.csrf !== tempAuth.csrf, 'sessão rotacionada');
  const me = await get(newAuth, '/api/member/me');
  assert.equal(me.status, 200, 'segue logada sem entrar de novo');

  const tempAgain = await login('ana.teste', memberTemp);
  assert.equal(tempAgain.response.status, 401, 'temporária não funciona depois da troca');
  const newLogin = await login('ana.teste', 'NovaSenhaDaAna!2026');
  assert.equal(newLogin.response.status, 200);
  assert.equal(newLogin.body.user.mustChangePassword, false);
});

test('7.6.2 dona gera temporária de administrador e a troca libera o admin', async () => {
  const reset = await call(ownerAuth, '/api/admin/users/u-admin/temporary-password', {});
  assert.equal(reset.status, 200);
  adminTemp = (await reset.json()).temporaryPassword;
  assert.match(adminTemp, /^[a-z]+\d{4}$/);

  const tempLogin = await login('admin.teste', adminTemp);
  assert.equal(tempLogin.response.status, 200);
  assert.equal(tempLogin.body.user.mustChangePassword, true);
  const blocked = await get(tempLogin.auth, '/api/admin/overview');
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).code, 'MUST_CHANGE_PASSWORD');

  const changed = await call(tempLogin.auth, '/api/account/password', { currentPassword: adminTemp, newPassword: 'NovaSenhaDoAdmin!2026' });
  assert.equal(changed.status, 200);
  const overview = await get(authFrom(changed), '/api/admin/overview');
  assert.equal(overview.status, 200);
});

test('7.6.2 administrador e membro NÃO geram senha temporária', async () => {
  const adminLogin = await login('admin.teste', 'NovaSenhaDoAdmin!2026');
  assert.equal(adminLogin.response.status, 200);
  const byAdmin = await call(adminLogin.auth, '/api/admin/users/u-member/temporary-password', {});
  assert.equal(byAdmin.status, 403);
  const memberLogin = await login('ana.teste', 'NovaSenhaDaAna!2026');
  assert.equal(memberLogin.response.status, 200);
  const byMember = await call(memberLogin.auth, '/api/admin/users/u-admin/temporary-password', {});
  assert.equal(byMember.status, 403);
});

test('7.6.2 alvo dona, própria conta, bloqueada e inexistente são recusados', async () => {
  // 7.6.7: a conta principal pode gerar senha temporária de outro owner
  // (promovido); a proteção total é só da conta principal.
  const ownerTarget = await call(ownerAuth, '/api/admin/users/u-owner2/temporary-password', {});
  assert.equal(ownerTarget.status, 200);
  const self = await call(ownerAuth, '/api/admin/users/u-owner/temporary-password', {});
  assert.equal(self.status, 409);
  const disabled = await call(ownerAuth, '/api/admin/users/u-disabled/temporary-password', {});
  assert.equal(disabled.status, 409);
  const missing = await call(ownerAuth, '/api/admin/users/nao-existe/temporary-password', {});
  assert.equal(missing.status, 404);
});

test('7.6.2 auditoria registra sem senha e nada em texto puro no disco', async () => {
  const audit = await (await get(ownerAuth, '/api/admin/audit')).json();
  const entries = audit.items.filter(e => e.action === 'Senha temporária gerada');
  assert.equal(entries.length, 3);
  const auditText = JSON.stringify(audit.items);
  assert.ok(!auditText.includes(memberTemp) && !auditText.includes(adminTemp), 'auditoria sem a senha');
  const onDisk = await fs.readFile(path.join(tempData, 'store.json'), 'utf8');
  assert.ok(!onDisk.includes(memberTemp) && !onDisk.includes(adminTemp), 'temporária não fica em texto puro');
  assert.ok(!onDisk.includes('NovaSenhaDaAna!2026'), 'senha nova também só como hash');
});
