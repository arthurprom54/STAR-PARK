import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('7.2.0: entrada do Jornal restaura cartão aprovado e Meu Replay combina sem repetir', async () => {
  const [js, css, replayCss, pkg] = await Promise.all([
    readFile(new URL('../public/starpark-7.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/starpark-7.css', import.meta.url), 'utf8'),
    readFile(new URL('../public/replay-7-2.css', import.meta.url), 'utf8'),
    readFile(new URL('../package.json', import.meta.url), 'utf8'),
  ]);
  assert.equal(JSON.parse(pkg).version, '7.4.0');
  assert.match(js, /sp7-replay-entry/);
  assert.match(js, /ABRIR A RETROSPECTIVA/);
  assert.match(js, /sp7-member-replay-entry/);
  assert.match(js, /REVER MINHA SEMANA/);
  assert.match(js, /house-growth/);
  assert.match(css, /Lilita One/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /min-height:640px|min-height:430px/);
  assert.match(replayCss, /CARTÃO APROVADO/);
  assert.match(replayCss, /grid-template-columns:minmax\(0,1fr\) 118px/);
  assert.match(js, /STAR PARK APRESENTA/);
  assert.doesNotMatch(replayCss, /\.sp7-entry-presenter[^{]*\{[^}]*display:none/);
});
