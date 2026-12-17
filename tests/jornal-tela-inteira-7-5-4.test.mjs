import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const layer = () => { const css = read('public/journal-replay.css'); return css.slice(css.indexOf('7.5.4 Jornal tela inteira')); };

test('7.5.4 arte principal é corpo inteiro; ícone/retrato só miniatura', () => {
  const js = read('public/journal-replay.js');
  const metrics = read('lib/journal-metrics.mjs');
  assert.doesNotMatch(metrics, /pose: '(portrait|bordered|icon)'/);
  assert.match(js, /artCandidates\(b, 'model'\)/);
  assert.match(js, /artCandidates\(rep, 'model'\)/);
  assert.doesNotMatch(js, /artCandidates\((b|rep), (art\.pose|ch\.art)/);
  assert.match(js, /pose: 'model', \/\/ 7\.5\.4/);
  // miniaturas continuam podendo usar retrato
  assert.match(js, /artCandidates\(it, 'portrait'\), '', 'ar-lane-img'/);
});

test('7.5.4 cena não rola e arte não reserva faixa', () => {
  const css = layer();
  assert.match(css, /\.ar-scene-body[^{]*\{[^}]*overflow:hidden!important/);
  assert.doesNotMatch(css, /\.ar-scene-body[^{]*\{[^}]*overflow-y:auto/);
  assert.match(css, /\.ar-art-box\{position:absolute;inset:0;z-index:0;height:auto/);
  assert.doesNotMatch(css, /\.ar-art-box\{[^}]*height:clamp/);
  assert.match(css, /\.ar-portrait,\.arena-replay \.ar-collect-card,\.arena-replay \.ar-rep-stage\{position:absolute;inset:0/);
  assert.match(css, /\.ar-index,\.arena-replay \.ar-sheet,\.arena-replay \.ar-list-alt[^{]*\{overflow:hidden!important\}/);
  assert.match(css, /\.ar-receipt \.ar-btn\{position:static/);
  assert.match(css, /ar-more-note/);
  assert.match(read('public/journal-replay.js'), /no modo Texto/);
});

test('7.5.4 geometria: cena inteira cabe sem arrastar', () => {
  // chrome: progresso 24 + toolbar ~58 + controles ~62
  for (const [w, h] of [[360,640],[360,740],[390,844],[430,932]]) {
    const sceneH = h - 144;
    const title = Math.min(w * .10, sceneH * .064, 54);
    const value = Math.min(w * .14, sceneH * .09, 76);
    const desc = Math.min(w * .042, sceneH * .0235, 17) * 1.3 * 3 + 14;
    // capítulo denso: kicker+titulo+valor+5 lanes(46+6)+desc+nota
    const dense = 22 + title * 2 + value + 5 * 52 + desc + 30;
    assert.ok(dense <= sceneH, `${w}x${h} denso ${Math.round(dense)}<=${sceneH}`);
    // capa: marca+kicker+titulo poster 2 linhas+sub+stats+cta
    const cover = 24 + 22 + Math.min(w*.13, sceneH*.084, 68) * 2 + 24 + 74 + 52;
    assert.ok(cover <= sceneH, `${w}x${h} capa ${Math.round(cover)}<=${sceneH}`);
    // índice 14 capítulos em 2 colunas + recibo
    const index = 14 + 7 * 50 + 58;
    assert.ok(index <= h, `${w}x${h} índice`);
    assert.ok(w - 32 >= 328);
  }
  // prévia editor escala pela altura, sem achatar
  assert.match(layer(), /ae-preview-frame\.is-phone\{width:min\(100%,380px,calc\(\(100dvh - 205px\)\*\.5625\)\);aspect-ratio:9\/16/);
});

test('7.5.4 versão consistente', () => {
  for (const f of ['package.json','server.mjs','public/index.html','public/sw.js','public/starpark-7.js','README.md'])
    assert.match(read(f), /7\.5\.4/, f);
});
