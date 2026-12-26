import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFile(path.join(ROOT, name), 'utf8');

test('7.6.2 versão consistente', async () => {
  const [pkg, server, html, sw] = await Promise.all([
    read('package.json'), read('server.mjs'), read('public/index.html'), read('public/sw.js'),
  ]);
  assert.equal(JSON.parse(pkg).version, '7.6.10');
  assert.match(server, /APP_VERSION = '7\.6\.10'/);
  assert.match(html, /\?v=7\.6\.10/);
  assert.doesNotMatch(html, /7\.5\.6/);
  assert.match(sw, /star-park-public-shell-7\.6\.10/);
});

test('7.6.1 Jornal sai da home, do menu e do admin; link antigo cai em página limpa', async () => {
  const sp7 = await read('public/starpark-7.js');
  assert.doesNotMatch(sp7, /sp7-home-journal/);
  assert.doesNotMatch(sp7, /addNav\('publicNav','Jornal da Arena'/);
  assert.doesNotMatch(sp7, /addNav\('adminNav','Jornal da Arena'/);
  assert.doesNotMatch(sp7, /sp7-journal-editor|mountEditor/);
  assert.doesNotMatch(sp7, /\/api\/public\/journal|\/api\/admin\/journal/);
  assert.match(sp7, /O Jornal saiu do site; seu Replay continua\./);
  assert.match(sp7, /addPage\('journal',retiredJournal\)/);
  assert.match(sp7, /addPage\('admin-journal',retiredJournal\)/);
});

test('7.6.1 Replay e Temporada continuam, sem trilha herdada do Jornal', async () => {
  const [sp7, server] = await Promise.all([read('public/starpark-7.js'), read('server.mjs')]);
  assert.match(sp7, /addNav\('memberNav','Meu Replay','member-journal'/);
  assert.match(sp7, /\/api\/member\/journal/);
  assert.match(sp7, /member-season/);
  assert.match(server, /url\.pathname==='\/api\/member\/journal'/);
  assert.match(server, /soundtrack:null/);
  assert.match(server, /soundtrackFromLatestPublished:false/);
  assert.doesNotMatch(server, /latestPublishedSchema2Journal/);
});

test('7.6.1 rotas do Jornal respondem 410 e dados arquivados não são apagados', async () => {
  const server = await read('server.mjs');
  assert.match(server, /sendJSON\(res,410,\{ok:false,retired:true/);
  // Arquivo preservado para backup/reversão: reconciliação e espelho ficam.
  assert.match(server, /function reconcileJournalStore\(\)/);
  assert.match(server, /settings\.journalIssues/);
  assert.doesNotMatch(server, /delete store\.settings\.journalIssues/);
  assert.doesNotMatch(server, /store\.weeklyJournal=\[\]/);
});
