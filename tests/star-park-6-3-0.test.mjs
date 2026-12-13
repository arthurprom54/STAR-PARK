import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeClubMembers, publicClubNetwork } from '../lib/clubs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFile(path.join(ROOT, file), 'utf8');

const clubFixture = () => ([
  {
    id: 'interno-1', name: 'Star Park Alpha', tag: 'ABC123', badgeId: 7,
    type: 'inviteOnly', description: 'Clube principal', requiredTrophies: 12000,
    trophies: 500000, memberCapacity: 30, lastSyncedAt: '2026-12-13T10:00:00.000Z',
    lastSyncError: null, contactPhone: '+5511999999999', ageRange: '18-24',
    members: [
      { name: 'Baixo', tag: 'PYLQG', trophies: 10000, role: 'member', phone: '+5511888888888', ageRange: '12-14' },
      { name: 'Topo', tag: 'JY2P9', trophies: 60000, role: 'president' },
      { name: 'Sem dado', tag: 'GRJCU', trophies: null, role: 'senior' },
      { name: 'Meio', tag: 'QGRJC', trophies: 30000, role: 'vicePresident' },
    ],
    trophyHistory: [
      { trophies: 490000, capturedAt: '2026-12-12T10:00:00.000Z', delta: null, direction: 'initial' },
      { trophies: 500000, capturedAt: '2026-12-13T10:00:00.000Z', delta: 10000, direction: 'up' },
    ],
  },
  {
    id: 'interno-2', name: 'Star Park Beta', tag: 'XYZ789', badgeId: null,
    type: 'open', description: '', requiredTrophies: 0,
    trophies: 200000, memberCapacity: 30, lastSyncedAt: '2026-12-13T10:00:00.000Z',
    members: [
      { name: 'Topo', tag: 'JY2P9', trophies: 60000, role: 'member' },
      { name: 'Novo', tag: 'UV028', trophies: 5000, role: 'member' },
    ],
    trophyHistory: [
      { trophies: 200000, capturedAt: '2026-12-13T10:00:00.000Z', delta: null, direction: 'initial' },
    ],
  },
  { id: 'arquivado', name: 'Arquivado', tag: 'QQQQQ', trophies: 1, members: [], archivedAt: '2026-01-01T00:00:00.000Z' },
]);

test('6.3.0: integrantes ordenados por troféus, com posição e sem dados privados', () => {
  const network = publicClubNetwork(clubFixture(), { intervalSeconds: 1800, lastSyncAt: '2026-12-13T10:00:00.000Z' });
  const alpha = network.items.find(club => club.tag === 'ABC123');
  assert.deepEqual(alpha.members.map(m => m.name), ['Topo', 'Meio', 'Baixo', 'Sem dado']);
  assert.deepEqual(alpha.members.map(m => m.position), [1, 2, 3, 4]);
  const serialized = JSON.stringify(network);
  for (const forbidden of ['contactPhone', 'ageRange', 'phone', 'interno-1', 'arquivado', 'registered', 'starParkMember']) {
    assert.ok(!serialized.includes(forbidden), `campo privado vazou: ${forbidden}`);
  }
});

test('6.3.0: indicadores da rede contam jogadores únicos, vagas e troféus com cobertura', () => {
  const network = publicClubNetwork(clubFixture(), {});
  assert.equal(network.summary.clubs, 2);
  assert.equal(network.summary.players, 5);
  assert.equal(network.summary.totalTrophies, 700000);
  assert.equal(network.summary.availableSpots, (30 - 4) + (30 - 2));
  assert.equal(network.historyStatus, 'ready');
  assert.equal(network.networkHistory.at(-1).trophies, 700000);
  assert.equal(network.networkHistory.at(-1).delta, 210000);
});

test('6.3.0: total de troféus não é inventado sem cobertura completa', () => {
  const clubs = clubFixture();
  clubs[1].trophies = null;
  const network = publicClubNetwork(clubs, {});
  assert.equal(network.summary.totalTrophies, null);
  assert.deepEqual(network.summary.trophyCoverage, { known: 1, total: 2 });
});

test('6.3.0: histórico insuficiente é declarado em formação', () => {
  const network = publicClubNetwork([{ name: 'Novo', tag: 'ABC123', trophies: 10, members: [], trophyHistory: [] }], {});
  assert.equal(network.historyStatus, 'forming');
  assert.equal(network.items[0].historyStatus, 'forming');
  assert.deepEqual(network.networkHistory, []);
});

test('6.3.0: normalização de integrantes já ordena por troféus', () => {
  const members = normalizeClubMembers({ items: [
    { name: 'B', tag: '#PYLQG', trophies: 10 },
    { name: 'A', tag: '#JY2P9', trophies: 99 },
    { name: 'C', tag: '#GRJCU', trophies: null },
  ] });
  assert.deepEqual(members.map(m => m.name), ['A', 'B', 'C']);
});

test('6.3.0: intervalos de desempenho e versão estão aplicados', async () => {
  const [server, app, next, pkg, html] = await Promise.all([
    read('server.mjs'), read('public/app.js'), read('public/starpark-next.js'),
    read('package.json'), read('public/index.html'),
  ]);
  assert.equal(JSON.parse(pkg).version, '6.3.0');
  assert.match(server, /APP_VERSION = '6\.3\.0'/);
  assert.match(server, /STAR_PARK_PLAYER_SYNC_INTERVAL_SECONDS \|\| 300/);
  assert.match(server, /Math\.max\(300, Math\.round\(PLAYER_INTERVAL_RAW\)\)/);
  assert.match(app, /pollClubData\(\);\},60000\)/);
  assert.match(app, /setTimeout\(resolve,2500\)/);
  assert.match(app, /refreshLiveData\(\),180_000\)/);
  assert.doesNotMatch(app, /8000\)/);
  assert.doesNotMatch(next, /\}, 30000\)/);
  assert.match(html, /app\.js\?v=6\.3\.0/);
  assert.match(html, /starpark-next\.js\?v=6\.3\.0/);
});

test('6.3.0: página pública da Rede de Clubes e Central de membros existem', async () => {
  const [html, app, server] = await Promise.all([read('public/index.html'), read('public/app.js'), read('server.mjs')]);
  assert.match(html, /data-page="clubs"/);
  assert.match(html, /id="page-clubs"/);
  assert.match(html, /id="publicClubRefresh"/);
  assert.match(html, /CENTRAL DE MEMBROS/);
  assert.match(html, /id="navAdminApplications"/);
  assert.match(html, /id="adminMemberSearch"/);
  assert.match(html, /id="adminMemberStatusFilter"/);
  assert.match(server, /\/api\/public\/clubs/);
  assert.match(server, /\/api\/public\/clubs\/refresh/);
  assert.match(app, /updateApplicationsNav/);
  assert.match(app, /applicationHistoryView/);
  // formulário manual preservado integralmente
  for (const field of ['displayName', 'playerTag', 'ageRange', 'phone', 'brawlerId', 'privacyAcknowledged', 'whatsappConfirmed']) {
    assert.ok(html.includes(`name="${field}"`), `campo do formulário manual ausente: ${field}`);
  }
});
