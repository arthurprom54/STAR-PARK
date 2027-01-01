import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { findLinkableApplication, memberApplicationLinked, syncLinkedApplicationTag } from '../lib/star-park-domain.mjs';

// 7.6.8 — Vínculo membro↔candidatura.
// Casos reais (dados fictícios equivalentes):
// - Karol: tag do membro corrigida, candidatura ficou com a tag antiga.
// - Rick: candidatura idêntica, mas sem vínculo/aprovação localizada.
// - Pereira: nenhuma candidatura; regularização pede idade/telefone reais.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, base, tempData, session;
const ownerPassword = 'Principal!Forte2026';

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function waitHealth() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }
async function post(url, body) {
  return fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: session.cookie, 'x-csrf-token': session.csrf }, body: JSON.stringify(body || {}) });
}
async function getItems(url) {
  const r = await fetch(`${base}${url}`, { headers: { cookie: session.cookie } });
  assert.equal(r.status, 200, url);
  return (await r.json()).items;
}
const member = (id, displayName, playerTag, extra = {}) => ({
  id, displayName, gameNickname: extra.gameNickname || displayName, playerTag, status: 'ACTIVE',
  joinedAt: '2026-11-25T19:22:00.000Z', representedBrawlerId: extra.brawlerId || 'bo',
  representedBrawlerKey: extra.brawlerKey || 'bo', representedBrawlerName: extra.brawlerName || 'Bo',
  baselineTrophies: 30000, baselineStatus: 'CAPTURED', currentTrophies: 30959,
  trophyHistory: [], brawlers: [], battleHistory: [], ...extra.fields,
});
const application = (id, displayName, playerTag, extra = {}) => ({
  id, displayName, gameNickname: extra.gameNickname || displayName, playerTag,
  ageRange: extra.ageRange || '18-24', phone: extra.phone || '+5585987654321',
  desiredBrawlerId: extra.brawlerKey || 'bo', desiredBrawlerKey: extra.brawlerKey || 'bo',
  desiredBrawlerName: extra.brawlerName || 'Bo', status: extra.status || 'ACTIVE',
  submittedAt: '2026-11-25T19:22:00.000Z', createdAt: '2026-11-25T19:22:00.000Z',
  history: extra.history || [{ status: 'PENDING' }, { status: 'APPROVED' }, { status: 'ACTIVE' }],
});

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-vinculo768-'));
  const salt = crypto.randomBytes(16).toString('hex');
  const { promisify } = await import('node:util');
  const passwordHash = (await promisify(crypto.scrypt)(ownerPassword, salt, 64)).toString('hex');
  const store = {
    users: [{ id: 'u-principal', name: 'Conta Principal', username: 'principal', role: 'OWNER', roles: ['OWNER'], memberId: null, permissions: ['*'], salt, passwordHash, createdAt: '2026-01-01T00:00:00.000Z', disabled: false, primaryOwner: true }],
    members: [
      // Karol: membro já corrigido para 2902RPRLY, candidatura com R902RPRLY.
      member('m-karol', 'Karol', '2902RPRLY', { gameNickname: 'karolda.aulas', fields: { applicationId: 'app-karol', previousPlayerTags: ['R902RPRLY'] } }),
      // Rick: sem applicationId; candidatura idêntica sem aprovação no histórico.
      member('m-rick', 'Rick', '2UCG92P9V2', { brawlerId: '8-bit', brawlerKey: '8-bit', brawlerName: '8-Bit' }),
      // Pereira: sem candidatura nenhuma.
      member('m-pereira', 'Pereira', 'RV9V9L9UG', { brawlerId: 'chester', brawlerKey: 'chester', brawlerName: 'Chester' }),
      // Outra pessoa com o mesmo Brawler do Pereira (não pode vincular).
      member('m-outra', 'Outra Pessoa', 'PYLQG', { brawlerId: 'chester', brawlerKey: 'chester', brawlerName: 'Chester', fields: { applicationId: 'app-outra' } }),
      // Membro cuja tag bate com candidatura já vinculada a outra pessoa.
      member('m-sem-roubo', 'Sem Roubo', 'QRGPL', { brawlerId: 'colt', brawlerKey: 'colt', brawlerName: 'Colt' }),
      member('m-dona-app', 'Dona da Candidatura', 'JY2P9', { brawlerId: 'shelly', brawlerKey: 'shelly', brawlerName: 'Shelly', fields: { applicationId: 'app-qr' } }),
    ],
    applications: [
      application('app-karol', 'Karol', 'R902RPRLY', { gameNickname: 'ryota', phone: '+5585999990001' }),
      application('app-rick', 'Rick', '2UCG92P9V2', { brawlerKey: '8-bit', brawlerName: '8-Bit', phone: '+5585999990002', history: [{ status: 'PENDING' }, { status: 'ACTIVE' }] }),
      application('app-outra', 'Outra Pessoa', 'PYLQG', { brawlerKey: 'chester', brawlerName: 'Chester' }),
      application('app-qr', 'Dona da Candidatura', 'QRGPL', { brawlerKey: 'shelly', brawlerName: 'Shelly' }),
    ],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [], snapshots: [],
    messageLogs: [], accountRequests: [], memberExitArchive: [], clubs: [], clubExitArchive: [],
    settings: { recruitmentOpen: true },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: 'principal', STAR_PARK_OWNER_PASSWORD: ownerPassword, STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex'), STAR_PARK_DISABLE_CATALOG_SYNC: '1' },
    stdio: 'ignore',
  });
  await waitHealth();
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'principal', password: ownerPassword }) });
  assert.equal(login.status, 200, 'login principal');
  const cookies = login.headers.getSetCookie();
  session = { cookie: cookies.map(c => c.split(';')[0]).join('; '), csrf: decodeURIComponent(cookies.find(c => c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1] || '') };
  assert.ok(session.csrf);
});
after(async () => { if (child && !child.killed) { child.kill('SIGTERM'); await new Promise(r => setTimeout(r, 250)); } if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.8 Karol: regularizar vincula a candidatura existente e sincroniza a tag, sem duplicar nem pedir dado', async () => {
  const beforeApps = await getItems('/api/admin/applications');
  const r = await post('/api/admin/members/m-karol/register-application', {});
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.linkedExisting, true);
  assert.equal(body.applicationId, 'app-karol');
  const apps = await getItems('/api/admin/applications');
  assert.equal(apps.length, beforeApps.length, 'nenhuma candidatura duplicada');
  const app = apps.find(a => a.id === 'app-karol');
  assert.equal(app.playerTag, '2902RPRLY', 'tag da candidatura sincronizada');
  assert.equal(app.ageRange, '18-24', 'idade preservada');
  assert.equal(app.phone, '+5585999990001', 'telefone preservado');
  assert.equal(app.gameNickname, 'ryota', 'nickname da candidatura preservado');
  const members = await getItems('/api/admin/members');
  const karol = members.find(m => m.id === 'm-karol');
  assert.equal(memberApplicationLinked(karol, apps), true, 'vínculo reconhecido');
  // Repetir não faz nada de novo.
  const again = await post('/api/admin/members/m-karol/register-application', {});
  assert.equal(again.status, 409);
});

test('7.6.8 Rick: candidatura idêntica sem vínculo é vinculada e ganha aprovação registrada', async () => {
  const r = await post('/api/admin/members/m-rick/register-application', {});
  assert.equal(r.status, 200);
  assert.equal((await r.json()).linkedExisting, true);
  const apps = await getItems('/api/admin/applications');
  const app = apps.find(a => a.id === 'app-rick');
  assert.ok(app.history.some(h => h.status === 'APPROVED'), 'aprovação registrada no histórico');
  assert.equal(app.phone, '+5585999990002', 'telefone preservado');
  const members = await getItems('/api/admin/members');
  const rick = members.find(m => m.id === 'm-rick');
  assert.equal(rick.applicationId, 'app-rick');
  assert.equal(memberApplicationLinked(rick, apps), true);
});

test('7.6.8 Pereira: sem candidatura, regularização pede idade/telefone e não inventa dado', async () => {
  const r = await post('/api/admin/members/m-pereira/register-application', {});
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'REGULARIZATION_DATA_REQUIRED');
  const appsBefore = await getItems('/api/admin/applications');
  assert.ok(!appsBefore.some(a => a.playerTag === 'RV9V9L9UG'), 'nada criado sem dados');
  const ok = await post('/api/admin/members/m-pereira/register-application', { ageRange: '15-17', gender: 'PREFIRO_NAO_INFORMAR', phone: '85988887777', privacyAcknowledged: true });
  assert.equal(ok.status, 201);
  const apps = await getItems('/api/admin/applications');
  const app = apps.find(a => a.playerTag === 'RV9V9L9UG');
  assert.ok(app, 'candidatura criada com os dados informados');
  assert.equal(app.ageRange, '15-17');
  const members = await getItems('/api/admin/members');
  assert.equal(members.find(m => m.id === 'm-pereira').applicationId, app.id);
});

test('7.6.8 não vincula pessoa errada: mesmo Brawler sozinho não vincula e candidatura de outra pessoa não é roubada', async () => {
  // app-qr tem a tag do m-sem-roubo, mas já é da m-dona-app.
  const r = await post('/api/admin/members/m-sem-roubo/register-application', {});
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'REGULARIZATION_DATA_REQUIRED');
  const members = await getItems('/api/admin/members');
  assert.notEqual(members.find(m => m.id === 'm-sem-roubo').applicationId, 'app-qr');
  // Domínio: mesmo Brawler, tag e nome diferentes => nenhum vínculo.
  const found = findLinkableApplication(
    { id: 'x', playerTag: 'RV9V9L9UG', representedBrawlerKey: 'chester' },
    [{ id: 'app-outra', playerTag: 'PYLQG', desiredBrawlerKey: 'chester', status: 'ACTIVE' }],
    [],
  );
  assert.equal(found, null);
});

test('7.6.8 correção de tag sincroniza a candidatura vinculada (e só ela)', () => {
  const apps = [
    { id: 'app-1', playerTag: 'R902RPRLY', status: 'ACTIVE', history: [] },
    { id: 'app-2', playerTag: 'PYLQG', status: 'ACTIVE', history: [] },
  ];
  const synced = syncLinkedApplicationTag({ id: 'm-1', applicationId: 'app-1', playerTag: '2902RPRLY' }, apps, '2902RPRLY', 'Conta Principal', '2026-12-26T21:00:00.000Z');
  assert.equal(synced, true);
  assert.equal(apps[0].playerTag, '2902RPRLY');
  assert.ok(apps[0].history.some(h => /sincronizada/.test(h.reason)));
  assert.equal(apps[1].playerTag, 'PYLQG', 'candidatura de outra pessoa intacta');
  assert.equal(syncLinkedApplicationTag({ id: 'm-2', applicationId: null }, apps, 'QRGPL'), false);
});

test('7.6.8 tela reconhece vínculo por applicationId ou mesma tag e oferece sincronizar tag divergente', async () => {
  const appJs = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(appJs, /SINCRONIZAR TAG DA CANDIDATURA/);
  assert.match(appJs, /REGULARIZATION_DATA_REQUIRED/);
  assert.match(appJs, /app\.id===member\.applicationId\|\|clean\(app\.playerTag\)===clean\(member\.playerTag\)/); // 7.6.11 fusão: mesma regra, no cartão único
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.appVersion, '7.7.9');
});
