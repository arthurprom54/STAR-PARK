import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const read=(p)=>fs.readFile(new URL(`../${p}`,import.meta.url),'utf8');

test('7.5.2 palco reserva progresso toolbar conteúdo arte e controles',async()=>{
 const [js,css]=await Promise.all([read('public/journal-replay.js'),read('public/journal-replay.css')]);
 const layer=css.slice(css.indexOf('7.5.2 Jornal palco'));
 assert.ok(js.includes('class="ar-art-box'));
 assert.ok(js.includes('ar-index-close'));
 assert.ok(js.indexOf('data-ar-paused')<js.indexOf('data-ar-pause aria-label'));
 for(const token of [
  '.ar-stage{display:grid;grid-template-rows:auto auto minmax(0,1fr) auto',
  '.ar-progress{position:relative',
  '.ar-topbar{position:relative',
  '.ar-controls{position:relative',
  '.ar-paused-badge{position:static',
  '.ar-scene{display:grid;grid-template-rows:minmax(0,1fr) auto auto',
  '.ar-art-box{position:relative',
  '.ar-art-box--cover,.arena-replay .ar-art-box--personal-cover{height:clamp(204px,35cqh,326px)',
  '.ar-portrait{width:min(62%,244px);height:clamp(188px,33cqh,272px)',
  '.ar-collect-card{width:min(78%,308px);height:clamp(268px,45cqh,366px)',
 ]) assert.ok(layer.includes(token),token);
 assert.ok(!layer.includes('.ar-hero-img--cover{right:'));
});

test('7.5.2 índice e recibo são diálogos internos sem palco por cima',async()=>{
 const css=await read('public/journal-replay.css');
 const layer=css.slice(css.indexOf('7.5.2 Jornal palco'));
 for(const token of [
  '.ar-index{inset:0;width:100%;z-index:80',
  '.ar-sheet{inset:0;left:0;right:0;bottom:0;width:auto;max-height:none;z-index:90',
  'grid-template-columns:minmax(0,1fr) minmax(92px,auto)',
  'overflow-wrap:normal;word-break:normal',
  '.ar-list-alt{inset:0;z-index:85',
  ':has(.ar-sheet:not([hidden])) .ar-controls',
  '.ae-preview-col{max-height:none;overflow:visible',
  'width:min(100%,380px,calc((100dvh - 205px)*.5625))',
 ]) assert.ok(layer.includes(token),token);
});

test('7.5.2 geometria das faixas cabe em celular e prévia',()=>{
 for(const [w,h] of [[360,740],[390,844],[360,640],[380,676]]){
  const chrome=32+60+76;
  const content=h-chrome;
  const coverArt=Math.max(204,Math.min(326,h*.35));
  const regularArt=Math.max(112,Math.min(186,h*.23));
  const portrait=Math.max(188,Math.min(272,h*.33));
  assert.ok(content>coverArt+180,`${w}x${h} capa`);
  assert.ok(content>regularArt+220,`${w}x${h} capítulo`);
  assert.ok(content>portrait+190,`${w}x${h} spotlight`);
  assert.ok(w-32>=328);
 }
});

test('7.5.2 versão consistente',async()=>{
 const [pkg,server,html,sw,sp7]=await Promise.all([read('package.json'),read('server.mjs'),read('public/index.html'),read('public/sw.js'),read('public/starpark-7.js')]);
 assert.equal(JSON.parse(pkg).version,'7.5.4');
 assert.ok(server.includes("APP_VERSION = '7.5.4'"));
 assert.ok(html.includes('?v=7.5.4'));
 assert.ok(sw.includes('star-park-public-shell-7.5.4'));
 assert.ok(sp7.includes('/journal-replay.js?v=7.5.4'));
});
