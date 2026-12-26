import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read=path=>fs.readFile(new URL(path,import.meta.url),'utf8');

test('exportação contém apenas estados solicitados e protege os telefones',async()=>{
  const server=await read('../server.mjs');
  const route=server.slice(server.indexOf("const memberRosterExportData"),server.indexOf("url.pathname==='/api/admin/members'")); // 7.6.3: dados compartilhados entre JSON e PDF
  assert.match(route,/requirePermission\(user,'members\.read'\)/);
  assert.match(route,/requirePermission\(user,'applications\.phone'\)/);
  assert.match(route,/\['ACTIVE','SUSPENDED','LEFT'\]/);
  assert.match(route,/!member\.hiddenAt/);
  assert.match(route,/withPhone\?\.phone/); // 7.6.3: telefone da melhor candidatura da tag
});

test('lista de conferência é PDF direto (sem copiar em texto) e separa os três grupos',async()=>{
  const html=await read('../public/index.html');
  const app=await read('../public/app.js');
  const pdf=await read('../lib/member-roster-pdf.mjs');
  // 7.6.4: COPIAR RELAÇÃO EM TEXTO saiu; o PDF baixa por link direto.
  assert.doesNotMatch(html,/copyMemberRoster|COPIAR RELAÇÃO EM TEXTO/);
  assert.match(html,/<a[^>]*id="downloadMemberRosterPdf"[^>]*href="\/api\/admin\/member-roster\.pdf"[^>]*download/);
  assert.match(pdf,/MEMBROS ATIVOS/);
  assert.match(pdf,/MEMBROS SUSPENSOS/);
  assert.match(pdf,/PARTICIPAÇÃO ENCERRADA/);
  assert.match(app,/member-roster-export/); // lista dos administradores continua usando
});

test('rankings usam nomes normalizados e mantêm todos os membros, sem alterar o Top 5 inicial',async()=>{
  const app=await read('../public/app.js');
  const html=await read('../public/index.html');
  assert.match(app,/function normalizeRankingName/);
  assert.match(app,/function findRosterBrawler/);
  assert.match(app,/rows=members\.map\(member=>/);
  assert.match(app,/top\.slice\(0,5\)/);
  assert.match(html,/id="rankPagination"/);
});

test('gráficos e ranking de Brawlers utilizam a rotina real de retratos do catálogo',async()=>{
  const app=await read('../public/app.js');
  assert.match(app,/findRosterBrawler\(kind==='brawlers'\?item\.name:item\.representedBrawlerName\)/);
  assert.match(app,/findRosterBrawler\(item\.name\)/);
  assert.match(app,/brawlerImageMarkup\(brawler,'bar-brawler-image'\)/);
});
