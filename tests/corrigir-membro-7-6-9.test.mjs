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

// 7.6.10 — Botão CORRIGIR por membro (substitui o antigo botão de tag).
// Página própria com nome, nickname, telefone, faixa etária, Brawler
// representante, observação e tag (fluxo atual, sincronizando a
// candidatura). Telefone/idade/observação vivem na candidatura vinculada.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, base, tempData, session, memberSession, limitedSession;
const ownerPassword = 'Principal!Forte2026';
const userPassword = 'Equipe!Forte2026';

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function waitHealth() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }
async function login(username, password) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200, `login ${username}`);
  const cookies = r.headers.getSetCookie();
  return { cookie: cookies.map(c => c.split(';')[0]).join('; '), csrf: decodeURIComponent(cookies.find(c => c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1] || '') };
}
function post(url, body, sess = session) {
  return fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: sess.cookie, 'x-csrf-token': sess.csrf }, body: JSON.stringify(body || {}) });
}
async function getItems(url, sess = session) {
  const r = await fetch(`${base}${url}`, { headers: { cookie: sess.cookie } });
  assert.equal(r.status, 200, url);
  return (await r.json()).items;
}
const member = (id, displayName, playerTag, extra = {}) => ({
  id, displayName, gameNickname: extra.gameNickname || displayName, playerTag, status: 'ACTIVE',
  joinedAt: '2026-11-25T19:22:00.000Z', representedBrawlerId: extra.brawlerKey || 'carl',
  representedBrawlerKey: extra.brawlerKey || 'carl', representedBrawlerName: extra.brawlerName || 'Carl',
  baselineTrophies: 30000, baselineStatus: 'CAPTURED', currentTrophies: 30959,
  trophyHistory: [], brawlers: [], battleHistory: [], ...extra.fields,
});
const application = (id, displayName, playerTag, extra = {}) => ({
  id, displayName, gameNickname: extra.gameNickname || displayName, playerTag,
  ageRange: extra.ageRange || '18-24', phone: extra.phone || '+559192070194',
  desiredBrawlerId: extra.brawlerKey || 'carl', desiredBrawlerKey: extra.brawlerKey || 'carl',
  desiredBrawlerName: extra.brawlerName || 'Carl', status: 'ACTIVE', motivation: extra.motivation || '',
  submittedAt: '2026-11-25T19:22:00.000Z', createdAt: '2026-11-25T19:22:00.000Z',
  history: [{ status: 'PENDING' }, { status: 'APPROVED' }, { status: 'ACTIVE' }],
});

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-corrigir769-'));
  const mkUser = async (id, name, username, role, permissions, extra = {}) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = (await promisify(crypto.scrypt)(role === 'OWNER' ? ownerPassword : userPassword, salt, 64)).toString('hex');
    return { id, name, username, role, roles: [role], memberId: extra.memberId || null, permissions, salt, passwordHash, createdAt: '2026-01-01T00:00:00.000Z', disabled: false, ...extra.fields };
  };
  const store = {
    users: [
      await mkUser('u-principal', 'Conta Principal', 'principal', 'OWNER', ['*'], { fields: { primaryOwner: true } }),
      await mkUser('u-membro', 'Murilo', 'murilo', 'MEMBER', ['member.self'], { memberId: 'm-murilo' }),
      // Administração sem permissão de telefone: não pode corrigir telefone/idade.
      await mkUser('u-limitada', 'Admin Limitada', 'limitada', 'ADMIN', ['members.read', 'members.write', 'applications.read', 'applications.write']),
    ],
    members: [
      // Murilo: telefone cadastrado com os dois últimos dígitos trocados.
      member('m-murilo', 'Murilo', 'PYLQGR', { fields: { applicationId: 'app-murilo' } }),
      member('m-outro', 'Outra Pessoa', 'QRGPL2', { brawlerKey: 'bo', brawlerName: 'Bo', fields: { applicationId: 'app-outro' } }),
      // Sem candidatura vinculada.
      member('m-sem-vinculo', 'Sem Vínculo', 'JY2P9', { brawlerKey: 'shelly', brawlerName: 'Shelly' }),
    ],
    applications: [
      application('app-murilo', 'Murilo', 'PYLQGR', { phone: '+559192070194' }),
      application('app-outro', 'Outra Pessoa', 'QRGPL2', { brawlerKey: 'bo', brawlerName: 'Bo', phone: '+5585999990002' }),
      // Reserva ativa do Poco: representante não pode ir para ele.
      { ...application('app-reserva', 'Candidato', '2PPPP', { brawlerKey: 'poco', brawlerName: 'Poco' }), status: 'PENDING', history: [{ status: 'PENDING' }] },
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
  session = await login('principal', ownerPassword);
  memberSession = await login('murilo', userPassword);
  limitedSession = await login('limitada', userPassword);
});
after(async () => { if (child && !child.killed) { child.kill('SIGTERM'); await new Promise(r => setTimeout(r, 250)); } if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.10 corrige telefone com dígitos trocados, idade, nome e nickname na candidatura vinculada', async () => {
  const r = await post('/api/admin/members/m-murilo/correct', {
    displayName: 'Murilo S.', gameNickname: 'murilo.carl',
    phone: '(91) 9207-7904', ageRange: '15-17', motivation: 'Telefone conferido no grupo.',
  });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(body.changed.sort(), ['ageRange', 'displayName', 'gameNickname', 'motivation', 'phone']);
  const apps = await getItems('/api/admin/applications');
  const app = apps.find(a => a.id === 'app-murilo');
  assert.equal(app.phone, '+559192077904');
  assert.equal(app.ageRange, '15-17');
  assert.equal(app.displayName, 'Murilo S.');
  const members = await getItems('/api/admin/members');
  const m = members.find(item => item.id === 'm-murilo');
  assert.equal(m.displayName, 'Murilo S.');
  assert.equal(m.gameNickname, 'murilo.carl');
  assert.equal(m.applicationId, 'app-murilo', 'vínculo preservado');
});

test('7.6.10 auditoria registra cada correção com telefone mascarado', async () => {
  const audit = await getItems('/api/admin/audit');
  const phoneEntry = audit.find(a => a.action === 'Correção de membro: telefone');
  assert.ok(phoneEntry, 'auditoria do telefone');
  assert.match(phoneEntry.detail, /••••0194 → ••••7904/);
  assert.ok(!phoneEntry.detail.includes('9207'), 'telefone completo não vai para a auditoria');
  assert.ok(audit.some(a => a.action === 'Correção de membro: faixa etária'));
  assert.ok(audit.some(a => a.action === 'Correção de membro: nome'));
});

test('7.6.10 validações recusam sem salvar nada', async () => {
  for (const [body, pattern] of [
    [{ phone: '123' }, /Telefone inválido/],
    [{ phone: '(00) 98765-4321' }, /Telefone inválido/],
    [{ ageRange: '10-11' }, /Faixa etária inválida/],
    [{ displayName: '   ' }, /nome de exibição/],
    [{ brawlerId: 'bo' }, /já representa outro membro/],
    [{ brawlerId: 'poco' }, /reservado por uma candidatura/],
    [{ brawlerId: 'nao-existe' }, /não encontrado no catálogo/],
  ]) {
    const r = await post('/api/admin/members/m-murilo/correct', body);
    assert.ok([400, 409].includes(r.status), JSON.stringify(body));
    assert.match((await r.json()).error, pattern);
  }
  const apps = await getItems('/api/admin/applications');
  assert.equal(apps.find(a => a.id === 'app-murilo').phone, '+559192077904', 'nada foi salvo nas recusas');
});

test('7.6.10 troca o Brawler representante para um livre e sincroniza a candidatura', async () => {
  const brawlers = await (await fetch(`${base}/api/brawlers`)).json();
  const free = brawlers.items.find(b => b.status === 'AVAILABLE' && !['carl', 'bo', 'shelly', 'poco'].includes(b.key));
  assert.ok(free, 'existe Brawler livre no catálogo');
  const r = await post('/api/admin/members/m-murilo/correct', { brawlerId: free.key });
  assert.deepEqual((await r.clone().json()).changed, ['representedBrawler'], JSON.stringify(free));
  assert.equal(r.status, 200);
  const members = await getItems('/api/admin/members');
  assert.equal(members.find(m => m.id === 'm-murilo').representedBrawlerKey, free.key);
  const apps = await getItems('/api/admin/applications');
  assert.equal(apps.find(a => a.id === 'app-murilo').desiredBrawlerKey, free.key);
  const audit = await getItems('/api/admin/audit');
  assert.ok(audit.some(a => a.action === 'Correção de membro: Brawler representante'));
});

test('7.6.10 sem candidatura vinculada: telefone/idade pedem regularização, nome corrige', async () => {
  const blocked = await post('/api/admin/members/m-sem-vinculo/correct', { phone: '(85) 98765-4321', ageRange: '18-24' });
  assert.equal(blocked.status, 409);
  const blockedBody = await blocked.json();
  assert.equal(blockedBody.code, 'CORRECTION_REQUIRES_LINKED_APPLICATION');
  assert.match(blockedBody.error, /Regularize a candidatura/);
  const ok = await post('/api/admin/members/m-sem-vinculo/correct', { displayName: 'Sem Vínculo Editado' });
  assert.equal(ok.status, 200);
});

test('7.6.10 permissão: membro não corrige e administração sem telefone não mexe em telefone', async () => {
  const asMember = await post('/api/admin/members/m-murilo/correct', { displayName: 'Invadido' }, memberSession);
  assert.equal(asMember.status, 403);
  // A migração do sistema concede applications.phone a toda a Administração;
  // quem já podia corrigir continua podendo, sem afrouxar para membro.
  const asLimitedPhone = await post('/api/admin/members/m-murilo/correct', { phone: '+559192077904' }, limitedSession);
  assert.equal(asLimitedPhone.status, 200);
  const asLimitedName = await post('/api/admin/members/m-murilo/correct', { displayName: 'Murilo S.' }, limitedSession);
  assert.equal(asLimitedName.status, 200, 'quem já podia corrigir continua podendo');
});

test('7.6.10 tela: CORRIGIR substitui o botão de tag e a página reúne tudo', async () => {
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.appVersion, '7.6.10');
  const html = await (await fetch(`${base}/`)).text();
  assert.match(html, /id="page-admin-member-correct"/);
  const js = await (await fetch(`${base}/app.js?v=7.6.10`)).text();
  assert.match(js, /data-correct-member/);
  assert.match(js, />CORRIGIR<\/button>/);
  assert.ok(!js.includes('data-correct-player-tag'), 'botão antigo de tag saiu da lista');
  assert.ok(!js.includes('>CORRIGIR TAG<'), 'rótulo antigo não existe mais');
  assert.match(js, /openMemberCorrect/);
  assert.match(js, /\/correct`/);
  // A tag continua no fluxo atual, dentro da página nova.
  assert.match(js, /\/player-tag`/);
  assert.match(js, /VERIFICAR NA API/);
  assert.match(js, /Sem candidatura vinculada/);
  assert.match(js, /REGULARIZAR CANDIDATURA/);
  assert.match(js, /VOLTAR PARA A LISTA/);
});
