import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');

test('7.2.0 menu: uma rolagem, abre no topo, fecha X/Escape/fora/item, aba nao fecha', async () => {
  const [html, js, css, app, next] = await Promise.all([
    read('public/index.html'), read('public/replay-7-2.js'), read('public/replay-7-2.css'),
    read('public/app.js'), read('public/starpark-next.js'),
  ]);
  assert.match(html, /id="sidebarScroll"/);
  assert.match(html, /id="sidebarClose"[^>]*aria-label="Fechar menu"/);
  assert.match(html, /id="menuToggle"[^>]*aria-expanded="false"[^>]*aria-controls="sidebar"/);
  assert.match(html, /id="sidebarMore"[^>]*>.*MAIS ITENS ABAIXO/s);
  assert.match(css, /\.sidebar\{overflow:hidden!important/);
  assert.match(css, /\.sidebar-scroll\{[^}]*overflow-y:auto/);
  assert.match(css, /\.sidebar-bottom\{position:static!important/);
  assert.match(js, /scroller\.scrollTop = 0/);
  assert.match(js, /event\.key !== 'Escape'/);
  assert.match(js, /pointerdown/);
  assert.match(js, /closest\('\[data-sp-workspace\]'\)\) return/);
  assert.match(js, /sidebar\.inert = !visible/);
  assert.match(js, /aria-expanded/);
  assert.match(css, /#spWorkspaceSwitch\[data-count="1"\]\{grid-template-columns:1fr\}/);
  assert.match(next, /host\.dataset\.count/);
  assert.match(app, /keepMenu/);
  assert.match(app, /starParkOpenMenu\?\.\(\{keepScroll:true\}\)/);
  // icones SVG proprios, sem glifo de fonte no menu
  assert.match(js, /ICON_BY_PAGE/);
  assert.match(js, /<svg viewBox="0 0 24 24"/);
  assert.doesNotMatch(html, /data-page="home"><span>⌂<\/span>/);
  // badge estavel e crumb sem repetir o numero
  assert.match(css, /#navBrawlerCount\{[^}]*animation:none!important/);
  assert.match(app, /badge\.textContent!==badgeValue/);
  assert.match(app, /PAGE_LABELS/);
  assert.match(app, /'member-gate':'ÁREA DOS MEMBROS'/);
  assert.match(app, /access:'ENTRAR'/);
  assert.doesNotMatch(app, /MEMBER-GATE|ACCESS HUB/);
  assert.doesNotMatch(html, /ACCESS<br>HUB|Membro<br>ZONE/);
});

test('7.2.0 topo: uma linha, busca em linha propria so no celular', async () => {
  const css = await read('public/replay-7-2.css');
  assert.match(css, /\.topbar\{display:flex;flex-wrap:nowrap/);
  assert.match(css, /@media\(max-width:640px\)\{[\s\S]*\.sp7-search-wrap\{order:5;flex:1 1 100%/);
  assert.match(css, /\.top-avatar\{flex:0 0 42px;width:42px;height:42px/);
});

test('7.2.0 Brawlers unificado: sem Mapa vivo no menu, hash antigo redireciona', async () => {
  const [html, app, sp7, js] = await Promise.all([
    read('public/index.html'), read('public/app.js'), read('public/starpark-7.js'), read('public/replay-7-2.js'),
  ]);
  assert.doesNotMatch(sp7, /addNav\('publicNav','Mapa vivo/);
  assert.doesNotMatch(sp7, /addPage\('arena-map'/);
  assert.doesNotMatch(html, /Mapa vivo/);
  assert.match(app, /\['arena-map','mapa-vivo'/);
  assert.match(js, /#mapa-vivo/);
  assert.match(html, /CATÁLOGO E MAPA DA ARENA/);
  assert.match(html, /id="brawlerVacancyWall"/);
  assert.match(html, /Todas as situações/);
  assert.match(app, /renderVacancyWall/);
  assert.match(app, /MURAL DE VAGAS/);
  assert.match(app, /data-apply-brawler/);
  assert.match(app, /CANDIDATAR-ME COM/);
  assert.match(app, /classLabel\(b\.class\)\} \$\{rarityLabel\(b\.rarity\)\}/);
});

test('7.2.0 Duelo cartaz e Rankings podio', async () => {
  const [sp7, app, css] = await Promise.all([
    read('public/starpark-7.js'), read('public/app.js'), read('public/replay-7-2.css'),
  ]);
  assert.match(sp7, /duel-poster/);
  assert.match(sp7, /class="duel-vs"/);
  assert.match(sp7, /duelBars\(\[/);
  assert.match(sp7, /LADO AZUL/);
  assert.match(css, /\.duel-vs\{[^}]*width:92px;height:92px/);
  assert.match(css, /\.duel-art\{[^}]*height:230px/);
  assert.match(app, /PÓDIO DA ARENA/);
  assert.match(app, /CAMPEÃO DA ARENA/);
  assert.match(app, /sp-rank-bar/);
  assert.match(css, /sp-rank-top-card\[data-place="1"\]\{order:2/);
});

test('7.2.0 perfil carta de atleta sem dado privado', async () => {
  const app = await read('public/app.js');
  const start = app.indexOf('function playerProfileMarkup');
  const end = app.indexOf('window.starParkOpenPlayerProfile');
  const profile = app.slice(start, end);
  assert.match(profile, /CARTA DO ATLETA/);
  assert.match(profile, /TROFÉUS ATUAIS/);
  assert.match(profile, /RECORDE/);
  assert.match(profile, /EVOLUÇÃO NA HOUSE/);
  assert.match(profile, /VITÓRIAS/);
  assert.match(profile, /COLEÇÃO/);
  assert.match(profile, /Principais da coleção/);
  assert.match(profile, /m\.playerTag\?/);
  for (const forbidden of ['phone', 'ageRange', 'telefone', 'faixa etária']) {
    assert.ok(!profile.toLowerCase().includes(forbidden), forbidden);
  }
});

test('7.6.1 entrada do Meu Replay mantem composicao aprovada em cartao, sem Jornal', async () => {
  const [css, sp7css, js] = await Promise.all([
    read('public/replay-7-2.css'),
    read('public/starpark-7.css'),
    read('public/starpark-7.js'),
  ]);
  assert.doesNotMatch(sp7css, /min-height:640px/);
  assert.doesNotMatch(sp7css, /min-height:430px/);
  assert.match(js, /SEU<br><span>REPLAY<\/span>/);
  assert.doesNotMatch(js, /sp7-home-journal|JORNAL<br><span>STAR PARK<\/span>/);
  assert.match(css, /\.sp7-replay-entry\{grid-template-columns:minmax\(0,1\.08fr\) minmax\(330px,\.92fr\);[\s\S]*min-height:468px/);
  assert.match(css, /\.sp7-entry-copy h2\{font-size:clamp\(54px,4\.7vw,66px\)/);
  assert.match(css, /\.sp7-entry-copy h2 br\{display:block\}/);
  assert.match(css, /\.sp7-entry-art img\{right:-14px;bottom:-30px;width:min\(405px,108%\);max-height:398px/);
  assert.match(css, /@media\(max-width:760px\)\{[\s\S]*\.sp7-entry-copy\{display:contents\}/);
  assert.match(css, /\.sp7-entry-presenter\{grid-column:1;grid-row:2/);
  assert.match(css, /\.sp7-entry-subtitle\{grid-column:1;grid-row:4/);
  assert.match(css, /\.sp7-entry-chips\{grid-column:1\/-1;grid-row:6/);
  assert.doesNotMatch(css, /\.sp7-entry-presenter[^{]*\{[^}]*display:none/);
  assert.doesNotMatch(css, /\.sp7-entry-subtitle\{[^}]*display:none/);
  assert.doesNotMatch(css, /\.sp7-entry-chips\{display:none/);
});

test('7.2.0 index carrega replay com cache 7.2.0', async () => {
  const html = await read('public/index.html');
  assert.match(html, /replay-7-2\.css\?v=7\.6\.10/);
  assert.match(html, /replay-7-2\.js\?v=7\.6\.10/);
  assert.match(html, /app\.js\?v=7\.6\.10/);
  assert.doesNotMatch(html, /\?v=7\.1\.1/);
});
