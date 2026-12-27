import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 7.6.11 segunda tentativa — fusão DE VERDADE: Gestão de membros +
// Candidaturas + Monitoramento numa lista só de pessoas, sem seções
// trocáveis. Reorganização de tela, sem regra nova.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFile(path.join(ROOT, name), 'utf8');
const peopleSection = (html) => {
  const start = html.indexOf('id="page-admin-people"');
  return html.slice(start, html.indexOf('<section class="page"', start + 1));
};

test('7.6.11 fusão: menu tem uma aba só e as três antigas saíram', async () => {
  const html = await read('public/index.html');
  const nav = html.slice(html.indexOf('id="adminNav"'), html.indexOf('</nav>', html.indexOf('id="adminNav"')));
  assert.match(nav, /data-page="admin-people"[^>]*>.*Membros e candidaturas/s);
  assert.match(nav, /id="pendingCount"/, 'contador segue no menu');
  for (const old of ['admin-applications', 'admin-members', 'admin-monitor']) {
    assert.doesNotMatch(nav, new RegExp(`data-page="${old}"`), `${old} fora do menu`);
    assert.doesNotMatch(html, new RegExp(`id="page-${old}"`), `${old} sem página própria`);
  }
  assert.equal((html.match(/id="page-admin-people"/g) || []).length, 1);
});

test('7.6.11 fusão: lista única, sem seções trocáveis', async () => {
  const [html, app, next] = await Promise.all([
    read('public/index.html'), read('public/app.js'), read('public/starpark-next.js'),
  ]);
  const people = peopleSection(html);
  // Uma lista só de pessoas; nada de partes/painéis trocáveis.
  assert.equal((people.match(/id="peopleList"/g) || []).length, 1, 'uma lista só');
  assert.doesNotMatch(people, /data-people-panel|data-people-part|sp-people-tabs|sp-people-part/);
  assert.doesNotMatch(app, /setPeoplePart|data-people-panel|data-people-part/);
  // As três listas antigas não existem mais como listas separadas.
  for (const gone of ['applicationList', 'adminMemberList', 'spAwaitingList', 'spAdminMemberMonitoring']) {
    assert.doesNotMatch(html, new RegExp(`id="${gone}"`), `${gone} fundido na lista única`);
  }
  assert.doesNotMatch(next, /setupAdminMemberMonitoring|setupMemberQueue/, 'monitoramento e fila moram no cartão');
  // Filtros sobre a mesma lista, numa linha só.
  const filters = [...people.matchAll(/data-people-filter="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(filters, ['todos', 'esperando', 'membros', 'desatualizados']);
  // Busca única por nome, nickname ou Brawler.
  assert.match(people, /id="peopleSearch"[^>]*placeholder="Buscar nome, nickname ou Brawler\.\.\."/);
  assert.equal((people.match(/type="search"/g) || []).length, 1, 'busca única');
});

test('7.6.11 fusão: contador grande de esperando e números no topo', async () => {
  const [html, css, app] = await Promise.all([
    read('public/index.html'), read('public/styles.css'), read('public/app.js'),
  ]);
  const people = peopleSection(html);
  for (const id of ['peoplePendingCount', 'peopleActiveCount', 'peopleStaleCount']) {
    assert.match(people, new RegExp(`id="${id}"`), id);
  }
  assert.match(people, /CANDIDATURAS ESPERANDO/);
  assert.match(css, /\.sp-people-counter\.is-pending b\{font-size:52px/, 'contador grande');
  assert.match(css, /linear-gradient\(115deg,#0871c9 0%,#168fe8 50%,#6852ca 100%\)/, 'degradê aprovado');
  // PDF e lista de copiar acessíveis no topo, antes da lista.
  assert.ok(people.indexOf('downloadMemberRosterPdf') < people.indexOf('id="peopleList"'));
  assert.ok(people.indexOf('copyBrawlerAdminList') < people.indexOf('id="peopleList"'));
  assert.match(people, /BAIXAR RELAÇÃO COMPLETA \(PDF\)/);
  assert.match(people, /COPIAR LISTA \(ADMINISTRAÇÃO\)/);
  // Contadores alimentados pela própria lista fundida.
  assert.match(app, /peoplePendingCount/);
  assert.match(app, /peopleStaleCount/);
});

test('7.6.11 fusão: cartão completo de quem espera', async () => {
  const app = await read('public/app.js');
  const card = app.slice(app.indexOf('function peopleWaitingCard'), app.indexOf('function peopleTrophyLine'));
  for (const label of ['BRAWLER PEDIDO', 'FAIXA ETÁRIA', 'TELEFONE', 'TROFÉUS NA CANDIDATURA', 'CLUBE']) {
    assert.match(card, new RegExp(label), label);
  }
  // Todas as ações de candidatura continuam, inclusive rejeitar aguardando WhatsApp.
  for (const action of ['INICIAR ANÁLISE', 'PEDIR INFO', 'APROVAR', 'REJEITAR', 'RETOMAR ANÁLISE',
    'AGUARDAR WHATSAPP', 'CONFIRMAR ENTRADA E ATIVAR', 'OCULTAR CANDIDATURA']) {
    assert.match(card, new RegExp(action), action);
  }
  assert.match(app, /confirm-whatsapp[\s\S]{0,300}setPeopleFilter\('membros'/,
    'ativou, o cartão vira membro na mesma lista');
});

test('7.6.11 fusão: cartão completo de membro, com monitoramento dentro', async () => {
  const app = await read('public/app.js');
  const card = app.slice(app.indexOf('function peopleMemberCard'), app.indexOf('function peopleNumbersHtml'));
  for (const label of ['REPRESENTANTE', 'TROFÉUS', 'BASELINE', 'CLUBE', 'FAIXA ETÁRIA',
    // 7.6.12: a data é da última mudança registrada; selo vem de peopleSyncLabel.
    'TELEFONE', 'ÚLTIMA MUDANÇA REGISTRADA', 'syncLabel', 'PARCIAL']) {
    assert.match(card, new RegExp(label), label);
  }
  for (const action of ['CORRIGIR', 'SINCRONIZAR', 'SUSPENDER', 'REATIVAR', 'ENCERRAR',
    'REGULARIZAR CANDIDATURA', 'SINCRONIZAR TAG DA CANDIDATURA']) {
    assert.match(card, new RegExp(action), action);
  }
  assert.match(card, /is-stale/, 'desatualizado com destaque no cartão');
  // Monitoramento dentro do cartão, não em outra tela.
  const monitor = app.slice(app.indexOf('function peopleMemberMonitoring'), app.indexOf('function peopleMemberCard'));
  for (const label of ['Monitoramento completo', 'SALDO DE TROFÉUS', 'PARTIDAS OBSERVADAS',
    'Alterar Brawler representante', 'COPIAR FICHA',
    'COPIAR AVISO DE SAÍDA', 'OCULTAR']) {
    assert.match(monitor, new RegExp(label), label);
  }
  // Números gerais do monitoramento no topo da mesma página.
  const numbers = app.slice(app.indexOf('function peopleOfficialClubsHtml'), app.indexOf('function renderPeople'));
  for (const label of ['NOVOS \\(7 DIAS\\)', 'Distribuição por faixa etária',
    'Distribuição de troféus',
    'Atualizados × desatualizados', 'Esperando × membros', 'Clubes oficiais da STAR PARK']) {
    assert.match(numbers, new RegExp(label), label);
  }
});

test('7.6.11 fusão: ordenação, filtro de desatualizados e busca', async () => {
  const app = await read('public/app.js');
  const render = app.slice(app.indexOf('function renderPeople'), app.indexOf('function renderApplications'));
  // Esperando primeiro, do mais antigo para o mais novo; depois membros.
  assert.match(render, /PEOPLE_WAITING\.includes\(a\.status\)/);
  assert.match(render, /Date\.parse\(x\.submittedAt/);
  assert.match(render, /statusOrder=\{ACTIVE:0,SUSPENDED:1,LEFT:2\}/);
  assert.match(render, /peopleIsStale\(y\)\)-Number\(peopleIsStale\(x\)\)/, 'desatualizados na frente entre os ativos');
  // Filtro desatualizados = membros ativos desatualizados, mesmo número do contador.
  assert.match(render, /staleActive=members\.filter\(m=>m\.status==='ACTIVE'&&peopleIsStale/);
  assert.match(render, /peopleFilter==='desatualizados'\?staleActive:members/);
  // Busca cobre nome, nickname e Brawler dos dois tipos de cartão.
  assert.match(render, /matches\(a\.displayName,a\.gameNickname,a\.desiredBrawlerName/);
  assert.match(render, /matches\(m\.displayName,m\.gameNickname,m\.representedBrawlerName/);
  // 7.6.12: desatualizado só por falha/sem captura, sem limite de minutos.
  assert.doesNotMatch(app.slice(app.indexOf('function peopleIsStale'), app.indexOf('function peopleSearchText')), /10\*60\*1000/);
});

test('7.6.11 fusão: atalhos antigos caem na lista já filtrada', async () => {
  const app = await read('public/app.js');
  assert.match(app,
    /PEOPLE_ALIASES=\{'admin-applications':'esperando','admin-members':'membros','admin-monitor':'desatualizados'\}/);
  assert.match(app, /if\(PEOPLE_ALIASES\[name\]\)\{setPeopleFilter\(PEOPLE_ALIASES\[name\],\{render:false\}\);name='admin-people';\}/);
  // Voltar do CORRIGIR continua apontando para o atalho antigo de membros.
  assert.match(app, /data-go="admin-members">← VOLTAR PARA A LISTA/);
  // Adicionar pela equipe cai no filtro Membros da mesma lista.
  assert.match(app, /Candidatura e membro registrados\.'\);setPeopleFilter\('membros'/);
});

test('7.6.11 fusão: tudo que existia continua na página', async () => {
  const html = await read('public/index.html');
  const people = peopleSection(html);
  for (const id of [
    'downloadMemberRosterPdf', 'copyBrawlerAdminList', 'spMonitorRefresh',
    'peopleSearch', 'peopleNumbers', 'peopleList',
    'adminMemberForm', 'adminBrawlerSelect', 'memberCreateFeedback',
    'spHiddenArchive', 'spHiddenArchiveContent',
  ]) assert.match(people, new RegExp(`id="${id}"`), id);
  assert.match(people, /Adicionar pessoa pela equipe/);
  assert.match(people, /Ocultos e arquivados/);
  assert.match(people, /Números da casa/);
});

test('7.6.11 fusão: gráficos visíveis no topo, sem esconder em bloco fechado', async () => {
  const [html, app, css] = await Promise.all([
    read('public/index.html'), read('public/app.js'), read('public/styles.css'),
  ]);
  const people = peopleSection(html);
  // Gráficos abertos na página, não atrás de um details fechado.
  assert.match(people, /GRÁFICOS DA CASA/);
  assert.match(people, /<section class="sp-people-numbers sp-people-charts"/);
  assert.doesNotMatch(people, /<details class="sp-people-numbers"/);
  assert.ok(people.indexOf('peopleNumbers') < people.indexOf('id="peopleList"'),
    'gráficos antes da lista');
  // Três rosquinhas + evolução da casa + colunas de troféus, em SVG/CSS leve.
  for (const fn of ['function peopleDonut', 'function peopleColumns', 'function peopleHouseEvolution']) {
    assert.match(app, new RegExp(fn), fn);
  }
  assert.match(app, /peopleDonut\('Atualizados × desatualizados'/);
  assert.match(app, /peopleDonut\('Esperando × membros'/);
  assert.match(app, /peopleOfficialClubsHtml\(summary\)/); // 7.6.12: clubes oficiais no lugar do gráfico antigo
  assert.match(app, /peopleColumns\('Distribuição de troféus'/);
  assert.match(app, /peopleHouseEvolution\(active\)/);
  // Esperando vem da mesma lista fundida.
  assert.match(app, /peopleNumbersHtml\(members,admin\.monitoring\|\|\[\],summary,waiting\.length\)/);
  // Evolução da casa é honesta: soma do último registro de cada membro.
  assert.match(app, /Soma do último troféu registrado de cada membro até cada dia/);
  assert.match(app, /Ainda não há dois dias de registros/);
  // Design dos gráficos nas cores da casa.
  for (const cls of ['.sp-people-charts{', '.sp-donut-wrap', '.sp-columns', '.sp-house-line']) {
    assert.match(css, new RegExp(cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), cls);
  }
});

test('7.6.11 fusão: gráfico de troféus aberto dentro do cartão do membro', async () => {
  const app = await read('public/app.js');
  const card = app.slice(app.indexOf('function peopleMemberCard'), app.indexOf('function peopleDonut'));
  assert.match(card, /sp-person-chart/);
  assert.match(card, /★ Evolução de troféus/);
  assert.match(card, /peopleTrophyLine\(m\.trophyHistory\|\|\[\]\)/);
  // Sem repetir o mesmo gráfico dentro do monitoramento fechado.
  const monitor = app.slice(app.indexOf('function peopleMemberMonitoring'), app.indexOf('function peopleMemberCard'));
  assert.doesNotMatch(monitor, /sp-monitor-chart/);
  // Linha com área preenchida e pontos de início/fim; sem histórico não quebra.
  const line = app.slice(app.indexOf('function peopleTrophyLine'), app.indexOf('function peopleMemberMonitoring'));
  assert.match(line, /<polygon/);
  assert.match(line, /Ainda não há dois registros de troféus/);
});

test('7.6.11 fusão: sem gráfico de Brawlers representantes em lugar nenhum', async () => {
  // Pedido da Zilene: gráfico de quantidade de representantes não faz
  // sentido — sai da página fundida e dos Indicadores da administração.
  const [app, next] = await Promise.all([
    read('public/app.js'), read('public/starpark-next.js'),
  ]);
  for (const source of [app, next]) {
    assert.doesNotMatch(source, /Brawlers representantes/);
    assert.doesNotMatch(source, /repChart|brawlerRows/);
  }
  // Informação de representante que não é gráfico continua no cartão.
  assert.match(app, /REPRESENTANTE/);
});

test('7.6.11 fusão: distribuição com 8 faixas permanentes e 100k+ agregando', async () => {
  const [app, next] = await Promise.all([
    read('public/app.js'), read('public/starpark-next.js'),
  ]);
  // Pedido final da Zilene: TODAS as faixas permanentes, sempre
  // visíveis mesmo vazias, e uma última faixa única 100k+ com todo
  // mundo acima de cem mil. Nada condicional, nada além de 100k+.
  assert.match(app, /function trophyBandsFor\(values\)/);
  for (const source of [app, next]) {
    assert.match(source, /\[90000,100000\],\[100000,Infinity\]/, 'faixas 90–100k e 100k+ nos dois gráficos');
    assert.doesNotMatch(source, /Math\.floor\((?:maxValue|trophyMax)\/15000\)\+1/, 'nada de faixa condicional');
    assert.doesNotMatch(source, /condicionai/i, 'sem condicionais');
  }
  assert.match(app, /high:min>=60000/);
  assert.match(app, /#ffd23f/, 'amarelo nas faixas mais altas');
  // Comportamento de verdade, executando a função da página.
  const fn = app.match(/function trophyBandsFor\(values\)\{[\s\S]*?\n\}/)[0];
  const trophyBandsFor = new Function(`${fn}; return trophyBandsFor;`)();
  const permanentes = ['0–15k', '15–30k', '30–45k', '45–60k', '60–75k', '75–90k', '90–100k', '100k+'];
  // Sempre as 8, com ou sem gente, sem dados e com casa pequena.
  assert.deepEqual(trophyBandsFor([]).map((b) => b.label), permanentes);
  assert.deepEqual(trophyBandsFor([30959, 12000]).map((b) => b.label), permanentes);
  assert.deepEqual(trophyBandsFor([82000]).map((b) => b.label), permanentes);
  // 100k+ agrega todo mundo acima de cem mil numa faixa só.
  const bands = trophyBandsFor([100000, 150000, 999999]);
  assert.equal(bands.length, 8, 'nenhuma faixa além de 100k+');
  const count = (value) => bands.find((b) => value >= b.min && value <= b.max)?.label;
  assert.equal(count(99999), '90–100k');
  assert.equal(count(100000), '100k+');
  assert.equal(count(150000), '100k+');
  assert.equal(count(999999), '100k+');
  assert.equal(bands.at(-1).high, true, '100k+ em amarelo de destaque');
  assert.equal(bands.at(-1).top, true);
  // Coluna com o número de membros em cima, cartão largo no topo.
  assert.match(app, /sp-chart-columns sp-chart-wide/);
  assert.match(app, /grid-template-columns:repeat\(\$\{rows\.length\},1fr\)/);
  assert.match(app, /color:item\.color/);
});

test('7.6.11 fusão: novos contam 7 dias, não 30', async () => {
  const [app, server] = await Promise.all([read('public/app.js'), read('server.mjs')]);
  assert.match(server, /Date\.parse\(member\.joinedAt\)>=Date\.now\(\)-7\*86400000/);
  assert.match(server, /newLast7Days:joinedRecently/);
  assert.match(app, /NOVOS \(7 DIAS\)/);
  assert.match(app, /summary\.newLast7Days/);
  for (const source of [app, server]) assert.doesNotMatch(source, /newLast30Days|NOVOS \(30 DIAS\)/);
});
