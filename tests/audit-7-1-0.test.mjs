import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanDisplayName, translateClass, translateMode, translateRarity, translateStatus, parseBattleTime } from '../lib/journal-metrics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFile(path.join(ROOT, file), 'utf8');

test('auditoria: traduções, datas e limpeza não expõem inglês cru', () => {
  assert.equal(translateMode('soloShowdown'), 'Combate Solitário');
  assert.equal(translateRarity('EPIC'), 'Épico');
  assert.equal(translateClass('Damage Dealer'), 'Dano');
  assert.equal(translateStatus('vicePresident'), 'Vice-presidente');
  assert.equal(cleanDisplayName('<c9>Clube</c> �'), 'Clube');
  assert.equal(parseBattleTime('20261214T123045.000Z'), Date.parse('2026-12-14T12:30:45.000Z'));
  assert.equal(parseBattleTime('data quebrada'), null);
});

test('auditoria: convite de WhatsApp não fica embutido nem público', async () => {
  const [server, next, sp7] = await Promise.all([
    read('server.mjs'), read('public/starpark-next.js'), read('public/starpark-7.js'),
  ]);
  assert.doesNotMatch(server, /chat\.whatsapp\.com\/[A-Za-z0-9_-]{8,}/);
  assert.doesNotMatch(next, /chat\.whatsapp\.com\/[A-Za-z0-9_-]{8,}/);
  assert.doesNotMatch(sp7, /chat\.whatsapp\.com\/[A-Za-z0-9_-]{8,}/);
  assert.match(server, /STAR_PARK_WHATSAPP_COMMUNITY_URL/);
  assert.doesNotMatch(server, /public\/settings'\)return sendJSON\([^\n]*whatsappCommunityUrl/);
});

test('auditoria: perfil e clubes públicos usam allowlist sanitizada', async () => {
  const server = await read('server.mjs');
  assert.match(server, /\/api\\\/public\\\/members\\\//);
  assert.match(server, /\/api\/public\/clubs/);
  assert.match(server, /function publicClub\(club\)/);
  assert.match(server, /function publicRecentBattles\(member\)/);
  const publicClub = server.slice(server.indexOf('function publicClub'), server.indexOf('function publicRecentBattles'));
  for (const forbidden of ['phone', 'ageRange', 'playerTag', 'member.tag']) assert.ok(!publicClub.includes(forbidden), forbidden);
});

test('auditoria 7.6.1: Jornal revogado, palco fica só para o Replay e cache é 7.6.1', async () => {
  const [html, sp7, sw, pkg] = await Promise.all([
    read('public/index.html'), read('public/starpark-7.js'), read('public/sw.js'), read('package.json'),
  ]);
  assert.match(sp7, /StarParkJournalReplay\.mount/);
  assert.doesNotMatch(sp7, /mountEditor|api\/admin\/journal|api\/public\/journal/);
  assert.match(sp7, /O Jornal saiu do site; seu Replay continua\./);
  assert.match(sp7, /member-journal/);
  assert.doesNotMatch(sp7, /sp7-j-slides|título \| valor/);
  assert.doesNotMatch(html, /journal-replay\.(?:css|js)/); assert.match(sp7, /journal-replay\.css\?v=7\.6\.10/);
  assert.match(html, /app\.js\?v=7\.6\.10/);
  assert.match(sw, /7\.6\.10/);
  assert.equal(JSON.parse(pkg).version, '7.6.10');
});
