import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 7.7.8 — Gênero na candidatura, igual à cópia Cloudflare.
// Nova exige da própria pessoa; existente sem gênero não trava e os ADMs
// regularizam pela lista rápida; privado, só administração com permissão.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, base, tempData, adm, membro;
const admPassword = 'Adm!Forte2026';
const membroPassword = 'Membro!Forte2026';

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function waitHealth() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }
async function login(username, password) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200, `login ${username}`);
  const cookies = r.headers.getSetCookie();
  return { cookie: cookies.map(c => c.split(';')[0]).join('; '), csrf: decodeURIComponent(cookies.find(c => c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1] || '') };
}
const post = (session, url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: session.cookie, 'x-csrf-token': session.csrf }, body: JSON.stringify(body || {}) });
async function getItems(session, url) {
  const r = await fetch(`${base}${url}`, { headers: { cookie: session.cookie } });
  assert.equal(r.status, 200, url);
  return (await r.json()).items;
}
const member = (id, displayName, playerTag, extra = {}) => ({
  id, displayName, gameNickname: displayName, playerTag, status: 'ACTIVE',
  joinedAt: '2026-11-25T19:22:00.000Z', representedBrawlerId: extra.brawlerKey || 'bo',
  representedBrawlerKey: extra.brawlerKey || 'bo', representedBrawlerName: extra.brawlerName || 'Bo',
  baselineTrophies: 30000, baselineStatus: 'CAPTURED', currentTrophies: 30959,
  trophyHistory: [], brawlers: [], battleHistory: [], applicationId: extra.applicationId || null,
  publicProfileSettings: { public: true, showNickname: true, showTag: false, showEvolution: true },
  ...(extra.gender ? { gender: extra.gender } : {}),
});
const application = (id, displayName, playerTag, extra = {}) => ({
  id, displayName, gameNickname: displayName, playerTag, ageRange: '18-24',
  phone: '+5585987654321', desiredBrawlerId: extra.brawlerKey || 'bo',
  desiredBrawlerKey: extra.brawlerKey || 'bo', desiredBrawlerName: extra.brawlerName || 'Bo',
  status: extra.status || 'ACTIVE', submittedAt: '2026-11-25T19:22:00.000Z',
  createdAt: '2026-11-25T19:22:00.000Z',
  history: [{ status: 'PENDING' }, { status: 'APPROVED' }, { status: 'ACTIVE' }],
  ...(extra.gender ? { gender: extra.gender } : {}),
});

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-genero778-'));
  const { promisify } = await import('node:util');
  const hash = async password => {
    const salt = crypto.randomBytes(16).toString('hex');
    return { salt, passwordHash: (await promisify(crypto.scrypt)(password, salt, 64)).toString('hex') };
  };
  const store = {
    users: [
      { id: 'u-adm', name: 'Adm Teste', username: 'adm', role: 'ADMIN', roles: ['ADMIN'], memberId: null, permissions: ['applications.read', 'applications.write', 'applications.phone', 'members.read', 'members.write', 'audit.read'], ...(await hash(admPassword)), createdAt: '2026-01-01T00:00:00.000Z', disabled: false },
      { id: 'u-membro', name: 'Com Genero', username: 'membro', role: 'MEMBER', roles: ['MEMBER'], memberId: 'm-com', permissions: ['member.self'], ...(await hash(membroPassword)), createdAt: '2026-01-01T00:00:00.000Z', disabled: false },
    ],
    members: [
      member('m-antiga', 'Antiga Sem Genero', 'PYLQG28', { applicationId: 'app-antiga' }),
      member('m-com', 'Com Genero', 'QRGPL28', { brawlerKey: 'colt', brawlerName: 'Colt', applicationId: 'app-com', gender: 'FEMININO' }),
    ],
    applications: [
      application('app-antiga', 'Antiga Sem Genero', 'PYLQG28'),
      application('app-com', 'Com Genero', 'QRGPL28', { brawlerKey: 'colt', brawlerName: 'Colt', gender: 'FEMININO' }),
      application('app-espera', 'Esperando Antiga', 'JY2P928', { brawlerKey: 'shelly', brawlerName: 'Shelly', status: 'PENDING', history: [{ status: 'PENDING' }] }),
    ],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [],
    messageLogs: [], accountRequests: [], memberExitArchive: [], clubs: [], clubExitArchive: [],
    settings: { recruitmentOpen: true },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', BRAWL_STARS_API_TOKEN: '', STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex'), STAR_PARK_DISABLE_CATALOG_SYNC: '1' },
    stdio: 'ignore',
  });
  await waitHealth();
  adm = await login('adm', admPassword);
  membro = await login('membro', membroPassword);
});
after(async () => { if (child && !child.killed) { child.kill('SIGTERM'); await new Promise(r => setTimeout(r, 250)); } if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

const newApplication = { displayName: 'Pessoa Nova', playerTag: '8LQCUYPYL', ageRange: '18-24', phone: '+5511988887777', desiredBrawlerId: 'poco', privacyAcknowledged: true };

test('7.7.8 candidatura nova exige gênero da própria pessoa e guarda com a candidatura', async () => {
  const missing = await fetch(`${base}/api/applications`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(newApplication) });
  assert.equal(missing.status, 400);
  assert.match((await missing.json()).error, /gênero/);
  const invalid = await fetch(`${base}/api/applications`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...newApplication, gender: 'inventado' }) });
  assert.equal(invalid.status, 400);
  const created = await fetch(`${base}/api/applications`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...newApplication, gender: 'Não binário' }) });
  assert.equal(created.status, 201);
  const apps = await getItems(adm, '/api/admin/applications');
  const app = apps.find(a => a.displayName === 'Pessoa Nova');
  assert.equal(app.gender, 'NAO_BINARIO');
});

test('7.7.8 gênero não aparece no público nem para quem não tem permissão', async () => {
  const pub = await (await fetch(`${base}/api/public/members`)).json();
  assert.ok(pub.items.length >= 2);
  for (const item of pub.items) assert.equal(item.gender, undefined);
  // Membro comum nem entra na administração.
  const appsMembro = await fetch(`${base}/api/admin/applications`, { headers: { cookie: membro.cookie } });
  assert.equal(appsMembro.status, 403);
  const membersMembro = await fetch(`${base}/api/admin/members`, { headers: { cookie: membro.cookie } });
  assert.equal(membersMembro.status, 403);
  const appsAdm = await getItems(adm, '/api/admin/applications');
  assert.equal(appsAdm.find(a => a.id === 'app-com').gender, 'FEMININO');
  // Antiga sem gênero vem null explícito para a lista de regularização.
  assert.equal(appsAdm.find(a => a.id === 'app-espera').gender, null);
  const membersAdm = await getItems(adm, '/api/admin/members');
  assert.equal(membersAdm.find(m => m.id === 'm-com').gender, 'FEMININO');
  assert.equal(membersAdm.find(m => m.id === 'm-antiga').gender, null);
});

test('7.7.8 ADMs regularizam as existentes rapidinho, com registro', async () => {
  const r1 = await post(adm, '/api/admin/applications/app-espera/gender', { gender: 'MASCULINO' });
  assert.equal(r1.status, 200);
  const apps = await getItems(adm, '/api/admin/applications');
  const espera = apps.find(a => a.id === 'app-espera');
  assert.equal(espera.gender, 'MASCULINO');
  assert.equal(espera.genderRegularizedBy, 'Adm Teste');
  assert.ok(espera.genderRegularizedAt);
  const r2 = await post(adm, '/api/admin/members/m-antiga/gender', { gender: 'PREFIRO_NAO_INFORMAR' });
  assert.equal(r2.status, 200);
  const members = await getItems(adm, '/api/admin/members');
  assert.equal(members.find(m => m.id === 'm-antiga').gender, 'PREFIRO_NAO_INFORMAR');
  const apps2 = await getItems(adm, '/api/admin/applications');
  assert.equal(apps2.find(a => a.id === 'app-antiga').gender, 'PREFIRO_NAO_INFORMAR', 'candidatura vinculada acompanha');
  const audit = await getItems(adm, '/api/admin/audit');
  assert.ok(audit.some(a => /Gênero regularizado/.test(a.action)));
  const bad = await post(adm, '/api/admin/members/m-antiga/gender', { gender: '' });
  assert.equal(bad.status, 400);
});

test('7.7.8 membro comum não regula gênero', async () => {
  const r = await post(membro, '/api/admin/applications/app-com/gender', { gender: 'OUTRO' });
  assert.equal(r.status, 403);
  const apps = await getItems(adm, '/api/admin/applications');
  assert.equal(apps.find(a => a.id === 'app-com').gender, 'FEMININO');
});

test('7.7.8 cadastro pela administração também exige e guarda o gênero', async () => {
  const body = { displayName: 'Cadastro Adm', playerTag: '2PPPP28', ageRange: '18-24', phone: '+5511977776666', brawlerId: 'nita', privacyAcknowledged: true, whatsappConfirmed: true };
  const missing = await post(adm, '/api/admin/members', body);
  assert.equal(missing.status, 400);
  assert.match((await missing.json()).error, /gênero/);
  const created = await post(adm, '/api/admin/members', { ...body, gender: 'FEMININO' });
  assert.equal(created.status, 201);
  const members = await getItems(adm, '/api/admin/members');
  const novo = members.find(m => m.displayName === 'Cadastro Adm');
  assert.equal(novo.gender, 'FEMININO');
  const apps = await getItems(adm, '/api/admin/applications');
  assert.equal(apps.find(a => a.id === novo.applicationId).gender, 'FEMININO');
});

test('7.7.8 formulários pedem gênero e a lista rápida existe', async () => {
  const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.equal((html.match(/name="gender" required/g) || []).length, 2);
  for (const label of ['Feminino', 'Masculino', 'Não binário', 'Outro', 'Prefiro não informar']) assert.match(html, new RegExp(label));
  assert.match(html, /Só a administração vê\. Não aparece no seu perfil público\./);
  const js = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(js, /Regularizar gênero/);
  assert.match(js, /data-regularize-gender/);
  assert.doesNotMatch(js, /\/api\/member\/gender/);
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '7.7.9');
});

test('7.7.8 lista de regularizar gênero some depois da última e nunca mais aparece', async () => {
  // Nos testes acima todas as pendências foram reguladas: a conclusão fica
  // gravada e a visão geral avisa a tela para nunca mais mostrar a lista.
  const overview = await (await fetch(`${base}/api/admin/overview`, { headers: { cookie: adm.cookie } })).json();
  assert.equal(overview.genderRegularizationComplete, true);
  const js = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(js, /genderRegularizationComplete\)return ''/);
});
