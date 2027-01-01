import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFile(path.join(ROOT, name), 'utf8');

function section(html, id) {
  const start = html.indexOf(`id="page-${id}"`);
  assert.ok(start >= 0, `seção ${id} existe`);
  const next = html.indexOf('<section class="page"', start + 1);
  return html.slice(start, next === -1 ? undefined : next);
}

test('7.6.3 lista dos administradores na Gestão de membros, candidato na Gestão de Brawlers', async () => {
  const html = await read('public/index.html');
  const members = section(html, 'admin-people');
  const brawlers = section(html, 'admin-brawlers');
  assert.match(members, /id="copyBrawlerAdminList"[^>]*>COPIAR LISTA \(ADMINISTRAÇÃO\)/);
  assert.match(members, /id="adminListFeedback"/);
  assert.doesNotMatch(brawlers, /copyBrawlerAdminList/);
  assert.doesNotMatch(brawlers, /COPIAR LISTA \(ADMINISTRAÇÃO\)/);
  assert.match(brawlers, /id="copyBrawlerCandidateList"[^>]*>COPIAR LISTA \(CANDIDATO\)/);
  assert.doesNotMatch(members, /copyBrawlerCandidateList/);
});

test('7.6.3 versão consistente em todos os pontos', async () => {
  const [pkg, server, html, sw, sp7, readme] = await Promise.all([
    read('package.json'), read('server.mjs'), read('public/index.html'),
    read('public/sw.js'), read('public/starpark-7.js'), read('README.md'),
  ]);
  const version = JSON.parse(pkg).version;
  assert.equal(version, '7.7.9');
  assert.match(server, new RegExp(`APP_VERSION = '${version.replaceAll('.', '\\.')}'`));
  const versions = [...html.matchAll(/\?v=([0-9.]+)/g)].map((m) => m[1]);
  assert.ok(versions.length >= 9, 'index tem assets versionados');
  assert.deepEqual([...new Set(versions)], [version], 'todos os ?v= do index na mesma versão');
  const sp7Versions = [...sp7.matchAll(/\?v=([0-9.]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(sp7Versions)], [version], 'assets do Replay na mesma versão');
  assert.match(sw, new RegExp(`star-park-public-shell-${version.replaceAll('.', '\\.')}`));
  assert.match(readme, new RegExp(`^# STAR PARK ${version.replaceAll('.', '\\.')}`, 'm'));
});

test('7.6.3 MEU ESPAÇO leva membro ao espaço do membro e avatar do topo é clicável', async () => {
  const app = await read('public/app.js');
  assert.match(app, /function openMySpace\(\)\{.*?isRecruiterOnly\(\)\?'admin':userHasRole\('MEMBER'\)\?'member':canOpenAdminArea\(\)\?'admin':'public'/);
  assert.match(app, /\$\('#topAccessButton'\)\.addEventListener\('click',openMySpace\)/);
  assert.match(app, /\$\('#topIdentity'\)\?\.addEventListener\('click',openMySpace\)/);
});
