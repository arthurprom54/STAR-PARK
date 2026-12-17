import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read = (p) => fs.readFile(new URL(`../${p}`, import.meta.url), 'utf8');

test('7.5.2 spotlight usa representante e não inventa retrato pelo nome do membro', async () => {
  const js = await read('public/journal-replay.js');
  assert.ok(js.includes("var key = slugOf(b.key || '');"));
  assert.ok(!js.includes("slugOf(b.key || b.name)"));
  assert.ok(js.includes('artCandidates(rep, ch.art && ch.art.pose)'));
  assert.ok(js.includes('ar-portrait-fallback'));
  assert.ok(js.includes('ar-rep-fallback'));
});

test('7.5.2 Brawler mantém tamanho e muda âncora para dentro do palco', async () => {
  const css = await read('public/journal-replay.css');
  const layer = css.slice(css.indexOf('7.5.1 Jornal mobile enquadrado'));
  assert.ok(layer.includes('.ar-hero-img--cover{right:1%;bottom:96px;max-width:64%;max-height:40%}'));
  assert.ok(layer.includes('.ar-hero-img--personal-cover{right:0;bottom:92px;max-width:78%;max-height:50%}'));
  assert.ok(!layer.includes('right:-18%'));
  assert.ok(!layer.includes('right:-24%'));
  assert.ok(layer.includes('max-width:46%;max-height:30%'));
});

test('7.5.2 toolbar mobile mostra rótulos e capítulos cabem sem controles sobre conteúdo', async () => {
  const css = await read('public/journal-replay.css');
  const layer = css.slice(css.indexOf('7.5.1 Jornal mobile enquadrado'));
  for (const token of [
    '@container (max-width:430px)',
    '.ar-icon-btn span{display:block!important',
    '.ar-scene{padding:112px 16px 92px}',
    '.ar-portrait{width:min(46%,190px)',
    '.ar-collect-card{width:min(70%,300px)',
    '.ar-final-rows{width:100%',
    '.ar-index{width:min(88%,330px)',
    '.ar-paused-badge{top:auto;bottom:calc(92px',
    '@container (min-width:700px)',
  ]) assert.ok(layer.includes(token), token);
});

test('7.5.2 versão consistente nos arquivos vivos', async () => {
  const [pkg, server, html, sw, sp7] = await Promise.all([
    read('package.json'), read('server.mjs'), read('public/index.html'),
    read('public/sw.js'), read('public/starpark-7.js'),
  ]);
  assert.equal(JSON.parse(pkg).version, '7.5.3');
  assert.ok(server.includes("APP_VERSION = '7.5.3'"));
  assert.ok(html.includes('?v=7.5.3'));
  assert.ok(sw.includes('star-park-public-shell-7.5.3'));
  assert.ok(sp7.includes('/journal-replay.js?v=7.5.3'));
});
