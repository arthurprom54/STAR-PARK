import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 7.6.3 — COPIAR RELAÇÃO COMPLETA (Conferência do grupo) e listas irmãs.
// A Zilene relatou que a relação "não funciona direito". Casos-limite com
// dados fictícios: candidatura duplicada para a mesma tag, candidatura
// recusada antiga, membro sem tag, telefone legado no próprio membro,
// suspenso/encerrado/oculto e cópia robusta no celular.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, base, tempData, ownerAuth;

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function wait() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return r.json(); } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-relacao-'));
  const member = (id, displayName, extra = {}) => ({
    id, applicationId: null, displayName, gameNickname: null, playerTag: 'PYLQG',
    representedBrawlerKey: 'bibi', representedBrawlerName: 'Bibi', status: 'ACTIVE',
    playerStats: null, ...extra,
  });
  const application = (id, playerTag, phone, status, extra = {}) => ({
    id, displayName: 'Pessoa Teste', gameNickname: null, playerTag, phone, status,
    desiredBrawlerKey: 'bibi', desiredBrawlerName: 'Bibi', history: [],
    submittedAt: '2026-12-01T00:00:00.000Z', createdAt: '2026-12-01T00:00:00.000Z', ...extra,
  });
  const store = {
    users: [],
    applications: [
      // Duas candidaturas para a mesma tag: recusada antiga e ativa nova.
      application('app-duda-velha', 'DUDA1', '+5511900000001', 'REJECTED', { submittedAt: '2026-11-01T00:00:00.000Z' }),
      application('app-duda-nova', 'DUDA1', '+5511900000002', 'ACTIVE', { gameNickname: 'DudaNick', submittedAt: '2026-12-10T00:00:00.000Z' }),
      // Candidatura sem tag não pode casar com membro sem tag.
      application('app-sem-tag', '', '+5511900000003', 'ACTIVE'),
      // Vinculada sem telefone, mas outra candidatura da mesma tag tem.
      application('app-elo-vinculada', 'ELO22', null, 'ACTIVE'),
      application('app-elo-outra', 'ELO22', '+5511900000004', 'APPROVED'),
    ],
    members: [
      member('m-duda', 'Duda Teste', { playerTag: 'DUDA1' }),
      member('m-sem-tag', 'Sem Tag Teste', { playerTag: '' }),
      member('m-elo', 'Elo Teste', { playerTag: 'ELO22', applicationId: 'app-elo-vinculada' }),
      member('m-legado', 'Legado Teste', { playerTag: 'LEG33', phone: '+5511900000005' }),
      member('m-suspenso', 'Suspenso Teste', { playerTag: 'SUS44', status: 'SUSPENDED' }),
      member('m-encerrado', 'Encerrado Teste', { playerTag: 'ENC55', status: 'LEFT' }),
      member('m-oculto', 'Oculto Teste', { playerTag: 'OCU66', status: 'LEFT', hiddenAt: '2026-12-20T00:00:00.000Z' }),
      member('m-acentos', 'Ágata 🦇 Teste', { playerTag: 'AGA77', gameNickname: 'ÁgataNick' }),
    ],
    events: [], announcements: [], weeklyJournal: [], audit: [], privacyRequests: [],
    snapshots: [], messageLogs: [], accountRequests: [], memberExitArchive: [],
    clubs: [], clubExitArchive: [],
    settings: { recruitmentOpen: true, reservationHours: 72 },
  };
  await fs.writeFile(path.join(tempData, 'store.json'), JSON.stringify(store));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_STORAGE_DRIVER: 'json', NODE_ENV: 'test', STAR_PARK_DISABLE_CATALOG_SYNC: '1', BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: 'dona', STAR_PARK_OWNER_PASSWORD: 'SenhaDaDona!2026', STAR_PARK_SESSION_SECRET: crypto.randomBytes(48).toString('hex') },
    stdio: 'ignore',
  });
  const health = await wait();
  assert.equal(health.appVersion, '7.6.4');
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'dona', password: 'SenhaDaDona!2026' }) });
  assert.equal(login.status, 200);
  const cookies = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  ownerAuth = { cookie: cookies };
});
after(async () => { if (child && !child.killed) child.kill('SIGTERM'); if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.3 relação completa: telefone da candidatura certa mesmo com duplicadas', async () => {
  const r = await fetch(`${base}/api/admin/member-roster-export`, { headers: { cookie: ownerAuth.cookie } });
  assert.equal(r.status, 200);
  const body = await r.json();
  const byId = new Map(body.items.map(i => [i.id, i]));
  assert.equal(byId.get('m-duda').phone, '+5511900000002', 'duplicada: vale a candidatura ativa, não some nem pega a recusada');
  assert.equal(byId.get('m-duda').gameNickname, 'DudaNick');
  assert.equal(byId.get('m-sem-tag').phone, null, 'tag vazia não casa com candidatura de outra pessoa');
  assert.equal(byId.get('m-elo').phone, '+5511900000004', 'vinculada sem telefone busca na outra candidatura da mesma tag');
  assert.equal(byId.get('m-legado').phone, '+5511900000005', 'telefone legado no membro é aproveitado');
  assert.ok(byId.has('m-suspenso') && byId.has('m-encerrado'), 'suspenso e encerrado entram');
  assert.ok(!byId.has('m-oculto'), 'oculto continua fora');
  assert.equal(body.hiddenCount, 1, 'quantidade de ocultos fora da relação é informada');
  assert.equal(byId.get('m-acentos').displayName, 'Ágata 🦇 Teste', 'acento e emoji preservados');
});

test('7.6.4 relação em texto saiu: sem botão, sem handler e sem montador de texto', async () => {
  const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.doesNotMatch(html, /copyMemberRoster|COPIAR RELAÇÃO EM TEXTO/);
  assert.doesNotMatch(app, /buildMemberRosterText/);
  assert.doesNotMatch(app, /\$\('#copyMemberRoster'\)/);
  assert.match(app, /function copyMemberRosterText/);
  assert.match(app, /api\('\/api\/admin\/member-roster-export'\)/);
});

test('7.6.3 cópia no celular: gesto preservado, reserva e cópia manual se tudo falhar', async () => {
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  // A cópia começa no clique, com o texto ainda a caminho (ClipboardItem com
  // promessa), para o Android/Chrome não recusar por perder o gesto do toque.
  assert.match(app, /new ClipboardItem\(/);
  assert.match(app, /navigator\.clipboard\.write\(/);
  // Se a API moderna recusar, cai para o método antigo em vez de só dar erro.
  assert.match(app, /execCommand\('copy'\)/);
  // Se nem isso funcionar, o texto aparece numa caixa para copiar na mão.
  assert.match(app, /showCopyFallbackText/);
  // As listas (administradores e candidato) usam a mesma cópia robusta, e a
  // cópia começa no clique, sem esperar o fetch terminar.
  const listHandler = app.slice(app.indexOf('async function copyBrawlerList'), app.indexOf("$('#copyBrawlerAdminList')"));
  assert.match(listHandler, /copyMemberRosterText\(textPromise\)/);
  assert.doesNotMatch(listHandler, /await api\('\/api\/admin\/member-roster-export'\)[^]*await copyMemberRosterText/, 'cópia não espera o fetch terminar para começar');
});

test('7.6.3 relação completa em PDF para baixar (decisão da Zilene)', async () => {
  const r = await fetch(`${base}/api/admin/member-roster.pdf`, { headers: { cookie: ownerAuth.cookie } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /application\/pdf/);
  assert.match(r.headers.get('content-disposition') || '', /attachment; filename="star-park-relacao-membros-\d{4}-\d{2}-\d{2}\.pdf"/);
  const pdf = Buffer.from(await r.arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
  const text = pdf.toString('latin1');
  assert.match(text, /STAR PARK/);
  assert.match(text, /MEMBROS ATIVOS/);
  assert.match(text, /MEMBROS SUSPENSOS/);
  assert.match(text, /PARTICIPA/);
  assert.match(text, /\+5511900000002/, 'telefone certo da candidatura ativa no PDF');
  assert.match(text, /DOCUMENTO INTERNO/);
  assert.doesNotMatch(text, /Oculto Teste/, 'oculto fora do PDF');
  // Sem login não baixa (telefones protegidos).
  const anon = await fetch(`${base}/api/admin/member-roster.pdf`);
  assert.ok([401, 403].includes(anon.status), `sem login: ${anon.status}`);
  const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  // 7.6.4: link direto de download (sem fetch+blob) e nada de copiar em texto.
  assert.match(html, /<a[^>]*id="downloadMemberRosterPdf"[^>]*href="\/api\/admin\/member-roster\.pdf"[^>]*download[^>]*>[\s\S]{0,80}BAIXAR RELAÇÃO COMPLETA \(PDF\)/);
  assert.doesNotMatch(html, /copyMemberRoster|COPIAR RELAÇÃO EM TEXTO/);
  const app = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.doesNotMatch(app, /fetch\('\/api\/admin\/member-roster\.pdf'/, 'PDF não depende mais de fetch');
  assert.doesNotMatch(app, /createObjectURL/, 'PDF não depende mais de blob');
});
