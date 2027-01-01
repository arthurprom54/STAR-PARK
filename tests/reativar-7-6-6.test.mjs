import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 7.6.6 — Restaurar/reativar membro sem beco sem saída.
// Fluxo: ENCERRAR (LEFT) -> oculto -> RESTAURAR -> SUSPENDED -> REATIVAR.
// Defeito: se o Brawler representante foi tomado/reservado enquanto a pessoa
// estava fora, reativar retornava 409 e trocar de Brawler só funcionava para
// membro já ACTIVE. Agora reativar aceita escolher um Brawler livre ali mesmo.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, base, tempData, cookies, csrf;
let voltaId, livreId, reservaId;
const ownerUsername = 'owner', ownerPassword = 'VeryStrong!OwnerPass2026';

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function wait() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }
const cookieHeader = () => cookies.map(c => c.split(';')[0]).join('; ');
async function admin(url, body) {
  return fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieHeader(), 'x-csrf-token': csrf }, body: JSON.stringify(body) });
}
async function makeMember(displayName, playerTag, desiredBrawlerId, phone) {
  const submitted = await fetch(`${base}/api/applications`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName, playerTag, ageRange: '18-24', gender: 'OUTRO', phone, desiredBrawlerId, privacyAcknowledged: true }) });
  assert.equal(submitted.status, 201, `candidatura ${displayName}`);
  const { applicationId } = await submitted.json();
  for (const status of ['IN_REVIEW', 'APPROVED', 'AWAITING_WHATSAPP']) {
    const r = await admin(`/api/admin/applications/${applicationId}/transition`, { status, reason: 'Teste automatizado 7.6.6.' });
    assert.equal(r.status, 200, `transição ${status}`);
  }
  const activation = await admin(`/api/admin/applications/${applicationId}/confirm-whatsapp`, {});
  assert.equal(activation.status, 200, `ativação ${displayName}`);
  return (await activation.json()).memberId;
}
async function memberState(id) {
  const r = await fetch(`${base}/api/admin/members`, { headers: { cookie: cookieHeader() } });
  assert.equal(r.status, 200);
  const data = await r.json();
  return (data.items || data.members || []).find(m => m.id === id);
}

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-reativar766-'));
  child = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: ownerUsername, STAR_PARK_OWNER_PASSWORD: ownerPassword, STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex'), STAR_PARK_DISABLE_CATALOG_SYNC: '1', STAR_PARK_RECRUITMENT_OPEN_ON_BOOT: 'true' }, stdio: 'ignore' });
  await wait();
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: ownerUsername, password: ownerPassword }) });
  assert.equal(login.status, 200);
  cookies = login.headers.getSetCookie();
  csrf = decodeURIComponent(cookies.find(c => c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1] || '');
  assert.ok(csrf);

  // Volta representava a Shelly, saiu (LEFT -> oculto) e foi restaurada (SUSPENDED).
  voltaId = await makeMember('Volta Teste', 'PYLQG', 'shelly', '+5511999999991');
  let r = await admin(`/api/admin/members/${voltaId}/status`, { status: 'LEFT', reason: 'Saiu da casa (teste).' });
  assert.equal(r.status, 200, 'encerrar Volta');
  // Outra pessoa tomou a Shelly enquanto ela estava fora.
  await makeMember('Nova Dona', 'QRGPL', 'shelly', '+5511999999992');
  r = await admin(`/api/admin/members/${voltaId}/restore`, {});
  assert.equal(r.status, 200, 'restaurar Volta');
  assert.equal((await memberState(voltaId)).status, 'SUSPENDED', 'restaurada fica suspensa');

  // Livre representava o Colt, saiu e voltou; ninguém tomou o Colt.
  livreId = await makeMember('Livre Teste', 'JY2P9', 'colt', '+5511999999993');
  r = await admin(`/api/admin/members/${livreId}/status`, { status: 'LEFT', reason: 'Saiu da casa (teste).' });
  assert.equal(r.status, 200);
  r = await admin(`/api/admin/members/${livreId}/restore`, {});
  assert.equal(r.status, 200);

  // Reserva representava a Ruby; uma candidatura nova reservou a Ruby.
  reservaId = await makeMember('Reserva Teste', 'G9Q2L', 'ruby', '+5511999999994');
  r = await admin(`/api/admin/members/${reservaId}/status`, { status: 'LEFT', reason: 'Saiu da casa (teste).' });
  assert.equal(r.status, 200);
  const cand = await fetch(`${base}/api/applications`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: 'Candidata Ruby', playerTag: 'L8P0R', ageRange: '18-24', gender: 'FEMININO', phone: '+5511999999995', desiredBrawlerId: 'ruby', privacyAcknowledged: true }) });
  assert.equal(cand.status, 201, 'candidatura reserva a Ruby');
  r = await admin(`/api/admin/members/${reservaId}/restore`, {});
  assert.equal(r.status, 200);
});
after(async () => { if (child && !child.killed) child.kill('SIGTERM'); if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.6 reativar mantendo Brawler ocupado recusa com mensagem clara', async () => {
  const r = await admin(`/api/admin/members/${voltaId}/status`, { status: 'ACTIVE', reason: 'Voltou para a casa.' });
  assert.equal(r.status, 409);
  const data = await r.json();
  assert.match(data.error, /Shelly/);
  assert.match(data.error, /livre/i);
  assert.equal((await memberState(voltaId)).status, 'SUSPENDED');
});

test('7.6.6 reativar escolhendo Brawler livre funciona e audita a troca', async () => {
  const r = await admin(`/api/admin/members/${voltaId}/status`, { status: 'ACTIVE', reason: 'Voltou para a casa.', brawlerId: 'kaze' });
  assert.equal(r.status, 200, await r.clone().text());
  const member = await memberState(voltaId);
  assert.equal(member.status, 'ACTIVE');
  assert.equal(member.representedBrawlerName, 'Kaze');
  const auditRes = await fetch(`${base}/api/admin/audit`, { headers: { cookie: cookieHeader() } });
  assert.equal(auditRes.status, 200);
  const audit = await auditRes.json();
  const items = audit.items || audit.audit || [];
  assert.ok(items.some(e => /Shelly → Kaze/.test(e.detail || '')), 'auditoria registra Shelly → Kaze');
});

test('7.6.6 reativar com Brawler livre continua direto, sem troca', async () => {
  const r = await admin(`/api/admin/members/${livreId}/status`, { status: 'ACTIVE', reason: 'Voltou para a casa.' });
  assert.equal(r.status, 200, await r.clone().text());
  const member = await memberState(livreId);
  assert.equal(member.status, 'ACTIVE');
  assert.equal(member.representedBrawlerName, 'Colt');
});

test('7.6.6 Brawler reservado também pede troca ao reativar', async () => {
  let r = await admin(`/api/admin/members/${reservaId}/status`, { status: 'ACTIVE', reason: 'Voltou para a casa.' });
  assert.equal(r.status, 409);
  assert.match((await r.json()).error, /Ruby/);
  r = await admin(`/api/admin/members/${reservaId}/status`, { status: 'ACTIVE', reason: 'Voltou para a casa.', brawlerId: 'rey' });
  assert.equal(r.status, 200, await r.clone().text());
  const member = await memberState(reservaId);
  assert.equal(member.status, 'ACTIVE');
  assert.equal(member.representedBrawlerName, 'Rey');
});

test('7.6.6 tela de Gestão de membros oferece seletor de Brawler livre ao reativar', async () => {
  const js = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(js, /data-reactivate-brawler/, 'seletor de Brawler na reativação');
  assert.match(js, /brawlerId/, 'reativação envia o Brawler escolhido');
});
