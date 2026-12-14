import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('7.1.1: entrada do Jornal é capa de retrospectiva e Meu Replay combina sem repetir', async () => {
  const [js, css, pkg] = await Promise.all([
    readFile(new URL('../public/starpark-7.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/starpark-7.css', import.meta.url), 'utf8'),
    readFile(new URL('../package.json', import.meta.url), 'utf8'),
  ]);
  assert.equal(JSON.parse(pkg).version, '7.1.1');
  assert.match(js, /sp7-replay-entry/);
  assert.match(js, /ABRIR A RETROSPECTIVA/);
  assert.match(js, /sp7-member-replay-entry/);
  assert.match(js, /REVER MINHA SEMANA/);
  assert.match(js, /house-growth/);
  assert.match(css, /Lilita One/);
  assert.match(css, /prefers-reduced-motion/);
});
