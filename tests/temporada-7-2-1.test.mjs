import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');

test('7.2.1 Temporada da House no estilo Arena Replay, todas as partes', async () => {
  const [sp7, css] = await Promise.all([read('public/starpark-7.js'), read('public/replay-7-2.css')]);
  // capa, meta coletiva, missoes/conquistas, colecao, estados
  assert.match(sp7, /season-hero/);
  assert.match(sp7, /TEMPORADA<br><span>DA HOUSE<\/span>/);
  assert.match(sp7, /STAR PARK APRESENTA/);
  assert.match(sp7, /MISSÕES<br>DA ARENA/);
  assert.match(sp7, /season-mission-card season-mission-collective/);
  assert.match(sp7, /MISSÃO COLETIVA/);
  assert.match(sp7, /Nenhuma meta coletiva ativa agora/);
  assert.match(sp7, /season-medal/);
  assert.match(sp7, /Ainda não <em>registrados\.<\/em>/);
  assert.match(sp7, /Catálogo completo na sua conta/);
  assert.match(sp7, /Brawlers com poder 10 ou superior/);
  assert.match(sp7, /Preparando sua temporada/);
  assert.match(sp7, /Não deu para carregar agora/);
  assert.match(sp7, /season-teaser/);
  assert.match(css, /\.season-hero\{[^}]*border:4px solid var\(--rp-navy\)/);
  assert.match(css, /\.season-hero-copy h1\{[^}]*Lilita One/);
  assert.match(css, /\.season-mission-card\{[^}]*box-shadow:6px 6px 0 var\(--rp-navy\)/);
  assert.match(css, /@media\(max-width:640px\)\{[\s\S]*\.season-hero\{grid-template-columns:minmax\(0,1fr\) 128px/);
  // sem painel generico antigo na temporada
  assert.doesNotMatch(sp7, /sp7-form-panel|sp7-goal-grid|sp7-missing-grid/);
  // sem onerror inline (CSP bloqueia)
  assert.doesNotMatch(sp7, /onerror=/);
});

test('7.2.1 membro nao troca Brawler representante; administracao continua', async () => {
  const [sp7, app, server, next] = await Promise.all([
    read('public/starpark-7.js'), read('public/app.js'), read('server.mjs'), read('public/starpark-next.js'),
  ]);
  assert.doesNotMatch(sp7, /addNav\('memberNav','Meu representante'/);
  assert.doesNotMatch(sp7, /addPage\('member-representative'/);
  assert.doesNotMatch(sp7, /data-sp-pick-brawler|ESCOLHER COMO REPRESENTANTE|loadRepresentative|renderRepresentative/);
  // link antigo cai no Meu perfil
  assert.match(sp7, /name==='member-representative'.*member-profile/s);
  // servidor bloqueia a rota do membro com mensagem em portugues
  assert.match(server, /\/api\/member\/representative'\)\{\s*checkCsrf\(req\);requirePermission\(user,'member\.self'\);\s*throw httpError\(403,'O Brawler representante só pode ser alterado pela administração/);
  assert.doesNotMatch(server, /Brawler representante alterado pelo membro/);
  // administracao preservada
  assert.match(server, /api\\\/admin\\\/members\\\/\(\[\^\/\]\+\)\\\/representative-brawler/);
  assert.match(app, /data-set-representative/); // 7.6.11 fusão: administração troca pelo cartão, na lista única
  assert.match(app, /Alterar Brawler representante/);
  // perfil do membro explica a regra
  assert.match(app, /member-representative-note/);
  assert.match(app, /definido pela administração da House/);
});

test('7.2.1 versao consistente', async () => {
  const [pkg, server, html, sw] = await Promise.all([
    read('package.json'), read('server.mjs'), read('public/index.html'), read('public/sw.js'),
  ]);
  assert.equal(JSON.parse(pkg).version, '7.6.12');
  assert.match(server, /APP_VERSION = '7\.6\.12'/);
  assert.match(html, /replay-7-2\.css\?v=7\.6\.12/);
  assert.match(sw, /star-park-public-shell-7\.6\.12/);
});

test('7.2.1 imagens da Temporada e icones sem quadrado vazio', async () => {
  const [sp7, app, css, html] = await Promise.all([
    read('public/starpark-7.js'), read('public/app.js'), read('public/replay-7-2.css'), read('public/index.html'),
  ]);
  // artes dos cartoes da Temporada carregam de imediato, sem esperar rolagem
  assert.match(sp7, /season-portrait \$\{extraClass\}"[\s\S]{0,220}?loading="eager"/);
  assert.doesNotMatch(sp7, /season-portrait \$\{extraClass\}"[\s\S]{0,220}?loading="lazy"/);
  // fallback em cadeia e letra bonita se todas as fontes falharem
  assert.match(sp7, /data-fallbacks/);
  assert.match(css, /\.season-portrait\.is-broken \+ \.season-portrait-fallback-hidden\{display:grid\}/); assert.match(app, /contains\('season-portrait'\)\|\|img\.classList\.contains\('sp7-portrait'\)\)\{img\.classList\.add\('sp-image-failed'\)/);
  // acessorio, poder de estrela e equipamento com imagem natural do jogo
  assert.match(app, /brawler-ability-icon/);
  assert.match(app, /member-brawler-icons/);
  assert.match(app, /cdn\.brawlify\.com\/gears\/regular\//);
  assert.match(css, /\.member-brawler-icons img\{[^}]*background:#fff;border:0;box-shadow:none\}/);
  assert.match(css, /\.brawler-ability-icon\{background:#fff;border:0;box-shadow:none\}/);
  // home sem atributo duplicado
  assert.doesNotMatch(html, /aria-hidden="true" aria-hidden="true"/);
});

test('7.2.1 tratador global nao apaga arte com fallback proprio', async () => {
  const app = await read('public/app.js');
  assert.match(app, /classList\.contains\('season-portrait'\)/);
  assert.match(app, /classList\.contains\('sp7-portrait'\)/);
});
