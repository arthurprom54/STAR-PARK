import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFile(path.join(ROOT, file), 'utf8');
let child, base, tempData;

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-jornal-simples-'));
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData,
      BRAWL_STARS_API_TOKEN: '', STAR_PARK_OWNER_USERNAME: '',
      STAR_PARK_OWNER_PASSWORD: '', STAR_PARK_SESSION_SECRET: '',
      STAR_PARK_DISABLE_CATALOG_SYNC: '1',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i += 1) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Servidor de teste não iniciou.');
});

after(async () => {
  if (child && !child.killed) child.kill('SIGTERM');
  if (tempData) await fs.rm(tempData, { recursive: true, force: true });
});

test('7.5.2 editor guiado recolhe o avançado e mostra os quatro passos', async () => {
  const [js, css, sp7] = await Promise.all([
    read('public/journal-replay.js'), read('public/journal-replay.css'), read('public/starpark-7.js'),
  ]);
  for (const marker of [
    'PASSO 1 DE 4', 'Confira a edição pronta', 'PASSO 2 DE 4',
    'Coloque ou troque a música', 'PASSO 3 DE 4', 'Veja como fica no celular',
    'PASSO 4 DE 4', 'Publique quando estiver certo', 'Publicar para todo mundo',
    'Salvar rascunho e terminar depois', 'Opções avançadas: capítulos e edições anteriores',
    'Ajustes finos da música (opcional)', 'data-ae-device="phone"',
    'data-ae-device="desktop"', 'data-ae-checklist',
  ]) assert.ok(js.includes(marker), marker);
  assert.match(css, /\.ae-step\{/);
  assert.match(css, /\.ae-preview-frame\.is-phone/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.ok(sp7.includes('Conferir, colocar música e'));
});

test('7.5.2 música começa pelo toque e não fica preguiçosa abaixo da tela', async () => {
  const [js, server] = await Promise.all([read('public/journal-replay.js'), read('server.mjs')]);
  assert.ok(js.includes('Abrir com música'));
  assert.ok(js.includes('loading="eager"'));
  assert.ok(!js.includes('loading="lazy" referrerpolicy'));
  assert.ok(js.includes('pendingPlay'));
  assert.ok(js.includes('Se o som não começar, toque em Tocar'));
  assert.ok(server.includes('autoplay=(self "https://www.youtube-nocookie.com" "https://www.youtube.com")'));
  assert.ok(server.includes('frame-src https://www.youtube-nocookie.com https://www.youtube.com'));
});

test('7.5.2 Jornal sai da abertura e carrega sob demanda com tentar de novo', async () => {
  const [html, sp7, sw] = await Promise.all([
    read('public/index.html'), read('public/starpark-7.js'), read('public/sw.js'),
  ]);
  assert.ok(!html.includes('/journal-replay.js'));
  assert.ok(!html.includes('/journal-replay.css'));
  assert.ok(sp7.includes('ensureJournalAssets'));
  assert.ok(sp7.includes('/journal-replay.js?v=7.5.5'));
  assert.ok(sp7.includes('data-journal-retry')); assert.ok(sp7.includes('Ainda não há edição publicada.')); assert.ok(sp7.includes('Voltar para o início')); assert.ok(sp7.includes("classList.remove('sp7-replay-active')"));
  assert.ok(!sw.split('\n')[2].includes('journal-replay'));
  assert.ok(sw.includes('journalAsset'));
});

test('7.5.2 texto usa Brotli/gzip, cache por versão e ETag', async () => {
  const raw = await fs.readFile(path.join(ROOT, 'public/app.js'));
  const br = await fetch(`${base}/app.js?v=7.5.5`, { headers: { 'accept-encoding': 'br' } });
  assert.equal(br.status, 200);
  assert.equal(br.headers.get('content-encoding'), 'br');
  assert.match(br.headers.get('cache-control'), /immutable/);
  assert.ok(br.headers.get('etag'));
  assert.match(br.headers.get('permissions-policy'), /youtube-nocookie/);
  const brBody = Buffer.from(await br.arrayBuffer());
  assert.ok(Number(br.headers.get('content-length')) < raw.length / 2);
  assert.deepEqual(brBody, raw); // fetch já entrega descomprimido; o tamanho vem do Content-Length

  const gz = await fetch(`${base}/styles.css?v=7.5.5`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(gz.headers.get('content-encoding'), 'gzip');
  assert.ok(Number(gz.headers.get('content-length')) < (await fs.stat(path.join(ROOT, 'public/styles.css'))).size / 2); await gz.arrayBuffer();

  const etag = br.headers.get('etag');
  const cached = await fetch(`${base}/app.js?v=7.5.5`, {
    headers: { 'accept-encoding': 'br', 'if-none-match': etag },
  });
  assert.equal(cached.status, 304);

  const home = await fetch(`${base}/`, { headers: { 'accept-encoding': 'br' } });
  assert.equal(home.headers.get('content-encoding'), 'br');
  assert.equal(home.headers.get('cache-control'), 'no-cache');
});
