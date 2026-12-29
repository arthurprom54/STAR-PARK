import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// 7.7.6 — Banco de imagens completo da House (mega pack inteiro).
// Principais do banco nosso com fallback externo, detalhe com formas,
// habilidades, prestígio, skins e pins, catálogo preguiçoso, imagens fora
// do repositório, Buzz Lightyear fora permanentemente, vazio honesto.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFile(path.join(ROOT, f), 'utf8');
let child, base, tempData, tempPack;

async function freePort() {
  const s = net.createServer();
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  tempData = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-776-data-'));
  tempPack = await fs.mkdtemp(path.join(os.tmpdir(), 'starpark-776-pack-'));
  // WebP mínimo válido (1x1 transparente) em todas as categorias
  const webp = Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=', 'base64');
  for (const rel of [
    'shelly/principais/corpo-inteiro.webp', 'shelly/principais/com-moldura.webp',
    'shelly/skins/padrao.webp', 'shelly/pins/pin-52000151.webp',
    'shelly/habilidades/acessorio-fast-forward-sem-moldura.webp',
    'shelly/prestigio/prestigio-13.webp', 'ruby/principais/corpo-inteiro.webp',
  ]) {
    await fs.mkdir(path.join(tempPack, path.dirname(rel)), { recursive: true });
    await fs.writeFile(path.join(tempPack, rel), webp);
  }
  child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STAR_PARK_DATA_DIR: tempData, STAR_PARK_PACK_DIR: tempPack },
    stdio: 'ignore',
  });
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('Servidor de teste não iniciou.');
});
after(async () => {
  child?.kill('SIGTERM');
  await fs.rm(tempData, { recursive: true, force: true });
  await fs.rm(tempPack, { recursive: true, force: true });
});

test('catálogo completo: 6.025 imagens, contadores exatos, 111 Brawlers, sem Buzz Lightyear', async () => {
  const catalog = JSON.parse(await read('public/banco-imagens.json'));
  assert.deepEqual(catalog.totals, {
    principais: 1007, skins: 1209, pins: 2440,
    habilidades: 925, habilidadesUnicas: 537, prestigio: 444, total: 6025,
  });
  const keys = Object.keys(catalog.brawlers);
  assert.equal(keys.length, 111);
  let m = 0, s = 0, p = 0, h = 0, r = 0;
  for (const [key, entry] of Object.entries(catalog.brawlers)) {
    assert.ok(!/buzz-?lightyear/i.test(key), key);
    m += entry.m.length; s += entry.s.length; p += entry.p.length;
    h += entry.h.length; r += entry.r.length;
    assert.ok(entry.m.includes('corpo-inteiro'), `${key} sem corpo inteiro`);
    for (const [label, file] of entry.s) {
      assert.ok(label && /^[a-z0-9-]+\.webp$/i.test(file), `${key} ${file}`);
      assert.ok(!/buzz[- ]?lightyear/i.test(label + file), label); // Surge Lightyear é skin do Surge
    }
    for (const [tipo, nome, file] of entry.h) {
      assert.ok(['acessorio', 'poder-de-estrela', 'hipercarga'].includes(tipo), tipo);
      assert.ok(nome && /^[a-z0-9-]+\.webp$/i.test(file), `${key} ${file}`);
    }
    assert.deepEqual(entry.r, [0, 4, 9, 13], key);
  }
  assert.equal(m, 1007); assert.equal(s, 1209); assert.equal(p, 2440);
  assert.equal(h, 537); assert.equal(r, 444);
  const shelly = catalog.brawlers.shelly;
  assert.equal(shelly.m.length, 9);
  assert.equal(shelly.s.length, 20);
  assert.equal(shelly.p.length, 23);
  assert.equal(shelly.h.length, 5);
  assert.equal(shelly.s[0][0], 'Padrão');
  assert.ok(catalog.brawlers.buzz.s.length > 0, 'Buzz comum continua');
  assert.equal(catalog.base, 'https://star-park-imagens.pages.dev/');
});

test('os 7 achados com corpo inteiro; vazios honestos sem inventar', async () => {
  const catalog = JSON.parse(await read('public/banco-imagens.json'));
  for (const key of ['vince', 'cosmo', 'wendy', 'nori', 'thunder-frogs', 'rey', 'ruby']) {
    assert.ok(catalog.brawlers[key].m.includes('corpo-inteiro'), key);
  }
  for (const key of ['thunder-frogs', 'rey', 'ruby']) {
    assert.deepEqual(catalog.brawlers[key].s, [], key);
    assert.deepEqual(catalog.brawlers[key].p, [], key);
    assert.deepEqual(catalog.brawlers[key].h, [], key);
    assert.deepEqual(catalog.brawlers[key].r, [0, 4, 9, 13], key);
  }
  const app = await read('public/app.js');
  for (const texto of ['Ainda não tem formas de', 'Ainda não tem habilidades de',
    'Ainda não tem prestígio de', 'Ainda não tem skins de', 'Ainda não tem pins de']) {
    assert.ok(app.includes(texto), texto);
  }
});

test('principais do banco nosso primeiro, fallback externo honesto depois', async () => {
  const app = await read('public/app.js');
  assert.match(app, /const PACK_IMAGE_BASE=String\(window\.STAR_PARK_IMAGE_BASE\|\|'https:\/\/star-park-imagens\.pages\.dev\/'\)/);
  assert.ok(app.includes("catalog.base || 'https://star-park-imagens.pages.dev/'"));
  assert.match(app, /function packPrincipaisCandidates/);
  assert.match(app, /\['com-moldura','retrato-hub','pin-padrao'\]/);
  assert.match(app, /\['corpo-inteiro'\]/);
  // cadeia: pack primeiro, externas atuais depois, no mesmo data-fallbacks
  assert.match(app, /const candidates=\[\.\.\.packPrincipaisCandidates\(b,extraClass\),\.\.\.externas\]/);
  assert.ok(app.includes('starParkBrawlerArtCandidates=b=>') && app.includes('...packPrincipaisCandidates(b),...[b.modelImageUrl'));
  // pódio/rankings e avatar de candidatura também preferem o banco nosso
  assert.match(app, /fullBodyCandidates = brawler \? \[\.\.\.packPrincipaisCandidates\(brawler\), safeImageUrl\(brawler\.modelImageUrl\)\]/);
  assert.match(app, /representativePack=representative\?packPrincipaisCandidates\(representative,'sp-person-brawler'\)/);
  // validação de caminho no cliente: só slug/categoria/arquivo seguros
  assert.match(app, /principais\|skins\|pins\|habilidades\|prestigio/);
});

test('preguiçoso: catálogo só ao abrir o detalhe, imagens lazy, zero Firestore', async () => {
  const [app, html] = await Promise.all([read('public/app.js'), read('public/index.html')]);
  assert.ok(!html.includes('banco-imagens'), 'catálogo fora da carga inicial');
  assert.equal((app.match(/banco-imagens\.json/g) || []).length, 1);
  assert.equal((app.match(/fillBancoImagens\(b,\+\+brawlerDetailToken\)/g) || []).length, 1);
  assert.ok(app.indexOf('fillBancoImagens(b,++brawlerDetailToken)') > app.indexOf('function openBrawlerDetail'));
  const ui = app.slice(app.indexOf('7.7.6 — Banco de imagens completo'), app.indexOf('function openBrawlerDetail'));
  assert.ok(!ui.includes('/api/'), 'sem chamada de API nova');
  assert.equal((ui.match(/fetch\(/g) || []).length, 1, 'um único fetch: o catálogo');
  for (const secao of ["head('FORMAS'", "head('HABILIDADES'", "head('PRESTÍGIO'", "head('SKINS'", "head('PINS'"]) {
    assert.ok(ui.includes(secao), secao);
  }
  assert.match(ui, /data-skin-open/);
  assert.match(ui, /data-skin-search/);
  assert.match(ui, /loading="lazy"/);
});

test('servidor: catálogo e todas as categorias servidos, trava de caminho, CSP com banco novo', async () => {
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.appVersion, '7.7.6');
  const catalogRes = await fetch(`${base}/banco-imagens.json?v=7.7.6`);
  assert.equal(catalogRes.status, 200);
  assert.match(catalogRes.headers.get('cache-control') || '', /immutable/);
  for (const rel of [
    'shelly/principais/corpo-inteiro.webp', 'shelly/principais/com-moldura.webp',
    'shelly/skins/padrao.webp', 'shelly/pins/pin-52000151.webp',
    'shelly/habilidades/acessorio-fast-forward-sem-moldura.webp',
    'shelly/prestigio/prestigio-13.webp', 'ruby/principais/corpo-inteiro.webp',
  ]) {
    const img = await fetch(`${base}/mega-pack/${rel}`);
    assert.equal(img.status, 200, rel);
    assert.equal(img.headers.get('content-type'), 'image/webp');
    assert.match(img.headers.get('cache-control') || '', /immutable/);
  }
  for (const bad of ['/mega-pack/../server.mjs', '/mega-pack/shelly/skins/padrao.png',
    '/mega-pack/catalogo.json', '/mega-pack/shelly/outra/padrao.webp',
    '/mega-pack/buzz-lightyear/principais/corpo-inteiro.webp']) {
    const r = await fetch(`${base}${bad}`);
    assert.notEqual(r.status, 200, bad);
  }
  const server = await read('server.mjs');
  assert.match(server, /STAR_PARK_PACK_DIR/);
  assert.match(server, /'\/banco-imagens\.json'/);
  assert.match(server, /principais\|skins\|pins\|habilidades\|prestigio/);
  // CSP: só ganhou o host do banco novo, publicado e conferido
  assert.match(server, /img-src 'self' data: https:\/\/cdn\.brawlify\.com https:\/\/cdn-misc\.brawlify\.com https:\/\/cdn\.brawlhub\.gg https:\/\/star-park-imagens\.pages\.dev;/);
});
