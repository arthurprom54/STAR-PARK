import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runHarness, stageFixture, loadJournalApi } from '../scripts/journal-stage-harness.mjs';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('7.5.6 harness capa + capítulo 4: Rey corpo inteiro, Fang medalhão honesto', () => {
  const result = runHarness();
  assert.equal(result.logicalStage, '390x693');
  assert.deepEqual(
    { kind: result.cover.artKind, brawler: result.cover.artBrawler },
    { kind: 'full-body', brawler: 'Rey' },
  );
  assert.deepEqual(
    { kind: result.chapter4.artKind, brawler: result.chapter4.artBrawler },
    { kind: 'medallion', brawler: 'Fang' },
  );
  for (const layout of [...result.cover.layouts, ...result.chapter4.layouts]) {
    assert.equal(layout.overflow, false, `${layout.width}x${layout.height}`);
    assert.ok(Number.isFinite(layout.artOverlapPx2));
  }
  assert.match(result.screenshots, /celular real da Zilene/);
});

test('7.5.6 arte nunca troca Brawler em silêncio nem amplia retrato', () => {
  const js = read('public/journal-replay.js');
  assert.doesNotMatch(js, /eligibleArt/);
  assert.match(js, /FULL_BODY_RE/);
  assert.match(js, /data-art-kind="medallion"/);
  assert.match(js, /medalhão \(sem corpo inteiro validado\)/);
  const audit = loadJournalApi().auditStage(stageFixture, 'weekly');
  const spotlight = audit.chapters.find((c) => c.base === 'member-spotlight');
  assert.equal(spotlight.htmlHasMedallion, true);
  assert.equal(spotlight.htmlHasFullBody, false);
});

test('7.5.6 mesmo palco lógico na prévia e no público, sem modo computador', () => {
  const js = read('public/journal-replay.js');
  const css = read('public/journal-replay.css');
  assert.match(js, /ar-stage--logical/);
  assert.match(js, /data-stage-logical="390x693"/);
  assert.match(js, /data-stage-surface/);
  assert.match(js, /Mesmo palco 9:16/);
  assert.match(js, /data-ae-fullscreen/);
  assert.doesNotMatch(js, /data-ae-device="desktop"/);
  assert.match(css, /7\.5\.6 Prévia que não mente/);
  assert.match(css, /\.ar-medallion-ring/);
});

test('7.5.6 texto essencial ajusta e mede overflow/overlap', () => {
  const js = read('public/journal-replay.js');
  const css = read('public/journal-replay.css');
  assert.match(js, /fitEssentialText/);
  assert.match(js, /measureStageDom/);
  assert.match(js, /data-ar-fit/);
  assert.match(js, /outsideStage/);
  assert.match(js, /artOverlapPx2/);
  assert.match(css, /-webkit-line-clamp:unset!important/);
  assert.match(css, /overflow-wrap:anywhere/);
});

test('7.5.6 checklist curto e trava de rascunho', () => {
  const js = read('public/journal-replay.js');
  const server = read('server.mjs');
  const sp7 = read('public/starpark-7.js');
  for (const label of ['Música:', 'Arte da capa:', 'Arte do destaque:', 'Parcial nomeado:', 'No ar agora:', 'Rascunho nunca despublica']) {
    assert.ok(js.includes(label), label);
  }
  assert.match(server, /preservedPublishedId/);
  assert.match(server, /partialMembers/);
  assert.match(server, /currentPublished/);
  assert.match(sp7, /partialMembers:data\.partialMembers/);
});

test('7.5.6 versão consistente e privacidade intacta no escopo', () => {
  for (const f of ['package.json', 'server.mjs', 'public/index.html', 'public/sw.js', 'public/starpark-7.js', 'README.md']) {
    assert.match(read(f), /7\.5\.6/, f);
  }
  const diffScope = read('README.md').slice(read('README.md').indexOf('Prévia que não mente'), read('README.md').indexOf('Jornal apresentação'));
  assert.doesNotMatch(diffScope, /WhatsApp|telefone|privacidade/i);
});
