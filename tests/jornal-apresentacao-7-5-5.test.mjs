import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const layer = () => { const css = read('public/journal-replay.css'); const start = css.indexOf('7.5.5 Jornal apresentação'); const end = css.indexOf('7.5.6 Prévia que não mente'); return css.slice(start, end > start ? end : undefined); };

test('7.5.5 arte principal é corpo inteiro; ícone/retrato só miniatura', () => {
  const js = read('public/journal-replay.js');
  const metrics = read('lib/journal-metrics.mjs');
  assert.doesNotMatch(metrics, /pose: '(portrait|bordered|icon)'/);
  assert.match(js, /hasValidatedFullBody\(b\)/);
  assert.match(js, /artDecision\(rep\)/);
  assert.doesNotMatch(js, /artCandidates\((b|rep), (art\.pose|ch\.art)/);
  assert.match(js, /artCandidates\(it, 'portrait'\), '', 'ar-lane-img'/);
});

test('7.5.5 story segura: arte inteira atrás, cena e diálogos sem rolagem', () => {
  const css = layer();
  assert.match(css, /height:100svh/);
  assert.match(css, /height:100dvh/);
  assert.match(css, /safe-area-inset-top/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /\.ar-art-box\{inset:24% 12px 12%\}/);
  assert.match(css, /\.ar-art-box \.ar-hero-img\{[^}]*width:100%;height:100%[^}]*object-fit:contain/);
  assert.match(css, /\.ar-portrait-img,[^}]*object-fit:contain/);
  assert.doesNotMatch(css, /object-fit:cover/);
  assert.match(css, /\.ar-scene-body,[^}]*overflow:hidden!important/);
  assert.match(css, /\.ar-index\{overflow-y:auto!important\}/);
  assert.match(css, /\.ar-index-close\{position:sticky/);
  assert.match(css, /\.ar-receipt \.ar-btn,[^}]*position:sticky/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('7.5.5 uma ideia por cena e detalhe no Texto', () => {
  const js = read('public/journal-replay.js');
  assert.match(js, /var items = ch\.items\.slice\(0, 4\)/);
  assert.match(js, /var cards = ch\.items\.slice\(0, 4\)/);
  assert.match(js, /var stickers = ch\.items\.slice\(0, 6\)/);
  assert.match(js, /receiptAll\.slice\(0, 8\)/);
  assert.match(js, /no modo Texto/);
});

test('7.5.5 geometria story cabe em celulares e prévia escala', () => {
  for (const [w, h] of [[360,640],[360,740],[390,844],[430,932]]) {
    const sceneH = h - 150; // progresso, toolbar e controles
    const title = Math.min(w * .105, sceneH * .062, 56);
    const value = Math.min(w * .15, sceneH * .086, 80);
    const desc = Math.min(w * .043, sceneH * .0245, 17) * 1.32 * 3 + 14;
    const dense = 24 + title * 2 + value + 4 * 58 + desc + 28;
    assert.ok(dense <= sceneH, `${w}x${h} denso ${Math.round(dense)}<=${sceneH}`);
    const cover = 26 + 24 + Math.min(w*.14, sceneH*.082, 72) * 2 + 26 + 82 + 54;
    assert.ok(cover <= sceneH, `${w}x${h} capa ${Math.round(cover)}<=${sceneH}`);
    const index = 54 + 7 * 50 + 58;
    assert.ok(index <= h, `${w}x${h} índice ${index}<=${h}`);
    const receipt = 92 + 9 * 24 + 62;
    assert.ok(receipt <= h, `${w}x${h} recibo ${receipt}<=${h}`);
    // arte segura: 92% largura x 92% altura da cena, contain nunca corta
    assert.ok(w * .92 > 300 && sceneH * .92 > 420);
  }
  assert.match(layer(), /ae-preview-frame\.is-phone\{[^}]*100dvh - 230px[^}]*aspect-ratio:9\/16/);
  assert.match(layer(), /ae-preview-host \.arena-replay\{height:100%;min-height:0;overflow:hidden\}/);
});

test('7.5.5 versão consistente', () => {
  for (const f of ['package.json','server.mjs','public/index.html','public/sw.js','public/starpark-7.js','README.md'])
    assert.match(read(f), /7\.5\.6/, f);
});

test('7.5.5 tribunal: full-body comprovado, lazy atual+próxima, acessibilidade', () => {
  const js = read('public/journal-replay.js'); const css = layer();
  assert.match(js, /model: \['modelImageUrl'\]/);
  assert.match(js, /artDecision/); assert.doesNotMatch(js, /eligibleArt/);
  assert.match(js, /data-src=/);
  assert.match(js, /\[next, next \+ 1\]/);
  assert.match(js, /aria-modal="true"/);
  assert.match(js, /inert/);
  assert.match(css, /opacity:\.92/);
  assert.match(css, /font-size:max\(16px/);
  assert.match(css, /ar-soundtrack-dock\{max-height:64px!important/);
  assert.match(read('public/index.html'), /viewport-fit=cover/);
});
