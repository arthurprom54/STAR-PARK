import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 7.6.4 — PDF por link direto, sem COPIAR RELAÇÃO EM TEXTO e cache que nunca
// mistura tela nova com código velho (causa do defeito relatado na 7.6.3:
// index novo + app.js velho no celular = PDF sem ação e lista antiga).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFile(path.join(ROOT, name), 'utf8');
let child, base, tempData, ownerAuth;

async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function wait() { for (let i = 0; i < 80; i++) { try { const r = await fetch(`${base}/api/health`); if (r.ok) return r.json(); } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('Servidor de teste não iniciou.'); }

before(async () => {
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-764-'));
  const store = {
    users: [], applications: [],
    members: [{
      id: 'm-teste', applicationId: null, displayName: 'Pessoa Teste', gameNickname: 'TesteNick',
      playerTag: 'TESTE1', representedBrawlerKey: 'bibi', representedBrawlerName: 'Bibi',
      status: 'ACTIVE', playerStats: null,
    }],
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
  assert.equal(health.appVersion, '7.6.10');
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'dona', password: 'SenhaDaDona!2026' }) });
  assert.equal(login.status, 200);
  ownerAuth = { cookie: login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') };
});
after(async () => { if (child && !child.killed) child.kill('SIGTERM'); if (tempData) await fs.rm(tempData, { recursive: true, force: true }); });

test('7.6.4 sem COPIAR RELAÇÃO EM TEXTO e PDF como link direto de download', async () => {
  const [html, app] = await Promise.all([read('public/index.html'), read('public/app.js')]);
  assert.doesNotMatch(html, /copyMemberRoster|COPIAR RELAÇÃO EM TEXTO/);
  assert.doesNotMatch(app, /buildMemberRosterText/);
  assert.doesNotMatch(app, /\$\('#copyMemberRoster'\)/);
  // Link direto com download: baixa pela navegação, sem fetch+blob.
  assert.match(html, /<a class="btn btn-yellow sp-roster-export-button" id="downloadMemberRosterPdf" href="\/api\/admin\/member-roster\.pdf" download>/);
  assert.doesNotMatch(app, /fetch\('\/api\/admin\/member-roster\.pdf'/);
  assert.doesNotMatch(app, /createObjectURL/);
  // O aviso de clique existe, mas não pode bloquear o download.
  const pdfClick = app.slice(app.indexOf("$('#downloadMemberRosterPdf')"), app.indexOf('// 7.6.2 listas de Brawlers (inicio)'));
  assert.match(pdfClick, /setFeedback\('#memberRosterExportFeedback'/);
  assert.doesNotMatch(pdfClick, /preventDefault/);
  // O que continua: lista dos administradores e cópia robusta.
  assert.match(html, /id="copyBrawlerAdminList"[^>]*>COPIAR LISTA \(ADMINISTRAÇÃO\)/);
  assert.match(app, /function copyMemberRosterText/);
  assert.match(app, /api\('\/api\/admin\/member-roster-export'\)/);
});

test('7.6.4 PDF baixa pela rota direta, protegido por permissão', async () => {
  const r = await fetch(`${base}/api/admin/member-roster.pdf`, { headers: { cookie: ownerAuth.cookie } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /application\/pdf/);
  assert.match(r.headers.get('content-disposition') || '', /attachment; filename="star-park-relacao-membros-\d{4}-\d{2}-\d{2}\.pdf"/);
  assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 5).toString('latin1'), '%PDF-');
  const anon = await fetch(`${base}/api/admin/member-roster.pdf`);
  assert.ok([401, 403].includes(anon.status), `sem login: ${anon.status}`);
  // A tela servida já traz o link e não traz o botão de texto.
  const page = await (await fetch(`${base}/`)).text();
  assert.match(page, /href="\/api\/admin\/member-roster\.pdf" download/);
  assert.doesNotMatch(page, /COPIAR RELAÇÃO EM TEXTO/);
});

test('7.6.4 service worker network-first, install com reload e registro sem cache', async () => {
  const [sw, sp7] = await Promise.all([read('public/sw.js'), read('public/starpark-7.js')]);
  assert.match(sw, /star-park-public-shell-7\.6\.10/);
  // Install fura o cache HTTP velho.
  assert.match(sw, /fetch\(item,\{cache:'reload'\}\)/);
  // Fetch busca na rede primeiro, revalidando; cache é só reserva offline.
  assert.match(sw, /new Request\(request,\{cache:'no-cache'\}\)/);
  assert.match(sw, /const response=await fetch\(networkRequest\)/);
  assert.match(sw, /catch\{[\s\S]*caches\.match\(request,\{ignoreVary:true\}\)/);
  assert.doesNotMatch(sw, /ignoreSearch\s*:/, 'versão velha nunca responde por pedido novo');
  // Nada de cache-first: responder do cache antes de tentar a rede acabou.
  assert.doesNotMatch(sw, /caches\.match\(request,\{ignoreSearch:true\}\)\.then\(cached=>cached\|\|fetch/);
  // Troca de versão apaga caches antigos e assume as páginas abertas.
  assert.match(sw, /caches\.delete\(key\)/);
  assert.match(sw, /self\.clients\.claim\(\)/);
  assert.match(sw, /self\.skipWaiting\(\)/);
  // API/PDF fora do cache.
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
  // Registro sempre confere o sw.js na rede e recarrega uma vez na troca.
  assert.match(sp7, /register\('\/sw\.js',\{updateViaCache:'none'\}\)/);
  assert.match(sp7, /registration\.update\(\)/);
  assert.match(sp7, /addEventListener\('controllerchange'/);
  assert.match(sp7, /hadController/);
  assert.match(sp7, /visibilitychange[\s\S]*registration\.update\(\)/);
});

test('7.6.4 servidor: asset sem versão é no-cache, versionado continua immutable', async () => {
  const unversioned = await fetch(`${base}/app.js`);
  assert.equal(unversioned.status, 200);
  assert.equal(unversioned.headers.get('cache-control'), 'no-cache');
  await unversioned.arrayBuffer();
  const versioned = await fetch(`${base}/app.js?v=7.6.10`);
  assert.equal(versioned.status, 200);
  assert.match(versioned.headers.get('cache-control') || '', /max-age=31536000, immutable/);
  await versioned.arrayBuffer();
  // Versão errada/antiga no ?v= não ganha cache longo.
  const staleVersion = await fetch(`${base}/app.js?v=7.6.3`);
  assert.equal(staleVersion.headers.get('cache-control'), 'no-cache');
  await staleVersion.arrayBuffer();
  for (const asset of ['/', '/index.html', '/sw.js', '/styles.css']) {
    const r = await fetch(`${base}${asset}`);
    assert.equal(r.headers.get('cache-control'), 'no-cache', asset);
    await r.arrayBuffer();
  }
  const server = await read('server.mjs');
  assert.doesNotMatch(server, /max-age=3600/, "nada de guardar asset sem versão por 1h");
});

test('7.6.4 lista do candidato: dois parágrafos, disponíveis primeiro', async () => {
  const app = await read('public/app.js');
  const start = app.indexOf('// 7.6.2 listas de Brawlers (inicio)');
  const end = app.indexOf('// 7.6.2 listas de Brawlers (fim)');
  assert.ok(start >= 0 && end > start);
  const { buildBrawlerCandidateListText } = new Function(`${app.slice(start, end)}; return { buildBrawlerCandidateListText };`)();
  const members = [
    { id: 'm-ana', representedBrawlerName: 'Bibi', status: 'ACTIVE' },
    { id: 'm-fora', representedBrawlerName: 'Colt', status: 'LEFT' },
  ];
  const roster = [
    { name: 'Shelly', status: 'AVAILABLE' },
    { name: 'Bibi', status: 'UNAVAILABLE' },
    { name: 'Thunder Frogs', status: 'RESERVED' },
    { name: 'Nita', status: 'AVAILABLE' },
    { name: 'Colt', status: 'AVAILABLE' },
  ];
  assert.equal(buildBrawlerCandidateListText(members, roster), [
    'Brawlers disponíveis: Shelly, Nita, Colt',
    '',
    'Brawlers indisponíveis: Bibi, Thunder Frogs',
  ].join('\n'));
});
