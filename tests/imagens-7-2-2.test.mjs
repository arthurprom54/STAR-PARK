import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sanitizeJournalIssue } from '../lib/journal-metrics.mjs';

const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');

test('7.2.2 cadeia de arte única: corpo inteiro, retrato sem borda, com borda, catálogo, emoji', async () => {
  const [app, sp7, journal] = await Promise.all([
    read('public/app.js'), read('public/starpark-7.js'), read('public/journal-replay.js'),
  ]);
  // app.js expõe a cadeia e o tratador global avança qualquer img com reservas
  assert.match(app, /starParkBrawlerArtCandidates=b=>\{[\s\S]*?\[b\.modelImageUrl,b\.imageUrl2,b\.imageUrl,hub,b\.imageUrl3\]/);
  assert.match(app, /cdn\.brawlhub\.gg\/assets\/brawler-portraits/);
  assert.match(app, /candidates=JSON\.parse\(img\.dataset\.fallbacks\|\|'\[\]'\);\}catch\{\}if\(candidates\.length\)\{img\.src=candidates\.shift\(\)/);
  // nenhum módulo usa mais fonte única sem reserva nos pontos citados
  assert.doesNotMatch(sp7, /hero\.modelImageUrl\|\|hero\.imageUrl/);
  assert.doesNotMatch(sp7, /rep\.modelImageUrl\|\|rep\.imageUrl/);
  assert.doesNotMatch(journal, /b\.modelImageUrl \|\| b\.imageUrl/);
  assert.doesNotMatch(journal, /it\.modelImageUrl \|\| it\.imageUrl/);
  // jornal: erro avança a cadeia em vez de remover e deixar área vazia
  assert.match(journal, /corpo inteiro quebrado cai para o retrato real/);
  assert.match(journal, /data-fallbacks/);
  assert.doesNotMatch(journal, /img\.addEventListener\('error', function \(\) \{ img\.remove\(\); \}/);
  // 7.6.0: entrada do Jornal saiu; Meu Replay mantém protagonista com reserva
  assert.doesNotMatch(sp7, /sp7-home-journal/);
  assert.match(sp7, /populateMemberEntryArt/);
  assert.match(sp7, /findBrawler\(repName\)\|\|state\.brawlers\.find\(item=>artCandidates\(item\)\.length\)/);
});

test('7.2.2 suplemento sem ID inventado e ordem única 1 a 111', async () => {
  const [app, sp7, server] = await Promise.all([
    read('public/app.js'), read('public/starpark-7.js'), read('server.mjs'),
  ]);
  // corpo inteiro só com ID oficial real, nunca derivado do lançamento
  assert.match(server, /const modelImageUrl=brawlerId\?`https:\/\/cdn\.brawlify\.com\/brawlers\/model\/\$\{brawlerId\}\.png`:null/);
  assert.doesNotMatch(server, /16000000\+Math\.max\(0,releaseNumber-1\)/);
  assert.doesNotMatch(app, /16000000\+Math\.max\(0,\(item\.releaseNumber\|\|1\)-1\)/);
  // suplemento ordena depois dos IDs oficiais, sem colidir
  assert.match(server, /17000000\+releaseNumber/);
  assert.match(app, /17000000\+Number\(item\.releaseNumber\)/);
  // número exibido é a posição única no catálogo
  assert.match(server, /orderNumber:index\+1/);
  assert.match(app, /orderNumber:index\+1/);
  assert.match(app, /brawler-card-number">\$\{b\.orderNumber/);
  assert.match(sp7, /ORDEM NO JOGO',a:items\[0\]\.orderNumber/);
  assert.doesNotMatch(sp7, /releaseNumber\?\?null/);
});

test('7.2.2 Duelo funciona para Rey, Ruby e Thunder Frogs pela chave única', async () => {
  const sp7 = await read('public/starpark-7.js');
  assert.match(sp7, /const value=item=>type==='players'\?item\.id:\(item\.key\|\|item\.id\)/);
  assert.match(sp7, /state\.brawlers\.find\(x=>String\(x\.key\|\|x\.id\)===String\(id\)\|\|String\(x\.id\)===String\(id\)\)/);
  assert.match(sp7, /artImg\(item,'duel-character',item\.name\)/);
  assert.doesNotMatch(sp7, /duel-art">\$\{\(item\.modelImageUrl/);
});

test('7.2.2 Principais da coleção e Meu perfil com arte real', async () => {
  const [app, css] = await Promise.all([read('public/app.js'), read('public/replay-7-2.css')]);
  // API oficial devolve SHELLY em maiúsculas: busca normalizada e por ID
  assert.match(app, /const art=\(item\.id&&roster\.find\(x=>Number\(x\.id\)===Number\(item\.id\)\)\)\|\|findRosterBrawler\(item\.name\)/);
  assert.match(app, /const b=findRosterBrawler\(m\.representedBrawlerName\)/);
  // Meu perfil: representante protagonista, sem estrela gigante de avatar
  assert.match(app, /member-profile-hero/);
  assert.match(app, /brawlerImageMarkup\(repArt,'member-profile-character'\)/);
  assert.match(css, /\.member-profile-art\{[^}]*border:3\.5px solid var\(--rp-navy\)/);
  // catálogo: placeholder reservado decorado, nunca cartão branco
  assert.match(css, /\.brawler-card-art::before\{content:"★"/);
  assert.match(css, /@keyframes sp-art-in/);
});

test('7.2.2 snapshot congelado do Jornal ganha retrato real pelo nome', () => {
  const issue = sanitizeJournalIssue({
    id: 'teste-722', schemaVersion: 2, status: 'PUBLISHED', type: 'weekly',
    title: 'Jornal STAR PARK', periodStart: '2026-12-08', periodEnd: '2026-12-14',
    heroBrawler: {
      name: 'Rey', key: 'rey', releaseNumber: 110,
      modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000109.png',
      imageUrl: null, imageUrl2: null,
    },
    chapters: [{
      id: 'top-brawlers', type: 'top-brawlers', title: 'Os Brawlers da semana',
      brawler: { name: 'Ruby' },
      items: [{ name: 'Thunder Frogs', brawler: { name: 'Thunder Frogs' } }],
    }],
  });
  assert.equal(issue.heroBrawler.imageUrl2, 'https://cdn.brawlhub.gg/assets/brawler-portraits/rey.webp');
  assert.equal(issue.chapters[0].brawler.imageUrl2, 'https://cdn.brawlhub.gg/assets/brawler-portraits/ruby.webp');
  assert.equal(issue.chapters[0].items[0].imageUrl2, 'https://cdn.brawlhub.gg/assets/brawler-portraits/thunder-frogs.webp');
});
