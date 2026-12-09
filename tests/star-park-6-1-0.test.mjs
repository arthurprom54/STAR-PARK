import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const read=path=>fs.readFile(new URL(path,import.meta.url),'utf8');

test('Rankings usam a lista completa de membros e a página inicial conserva o Top 5',async()=>{
  const app=await read('../public/app.js');
  const html=await read('../public/index.html');
  assert.match(app,/rows=members\.map\(member=>/);
  assert.match(app,/top\.slice\(0,5\)/);
  assert.match(html,/id="rankSearch"/);
  assert.match(html,/id="rankPagination"/);
  assert.match(app,/rankPageSize/);
  assert.match(app,/CANDIDATURA REGISTRADA PELA ADMINISTRAÇÃO/);
  const login=app.slice(app.indexOf('async function login('),app.indexOf("\n$('#memberLoginForm')"));
  assert.match(login,/auth\.csrf=result\.csrf/);
  assert.doesNotMatch(login,/api\('\/api\/session'\)/);
  const loader=app.slice(app.indexOf('async function loadBrawlerCatalog'),app.indexOf("\nasync function loadPublic()"));
  assert.match(loader,/void \(async\(\)=>/);
});

test('cadastro administrativo pede faixa etária, telefone e confirmação de privacidade',async()=>{
  const html=await read('../public/index.html');
  assert.match(html,/<form id="adminMemberForm"[\s\S]*?name="ageRange"[\s\S]*?name="phone"/);
  assert.match(html,/name="privacyAcknowledged"/);
  assert.match(html,/name="whatsappConfirmed"/);
});

test('cadastro administrativo cria e vincula o registro de candidatura aprovado',async()=>{
  const server=await read('../server.mjs');
  assert.match(server,/function makeAdminApprovedApplication\(/);
  assert.match(server,/applicationId:application\.id/);
  assert.match(server,/store\.applications\.unshift\(application\)/);
  assert.match(server,/register-application/);
  assert.match(server,/\['APPROVED'/);
  const application=server.slice(server.indexOf("if(req.method==='POST'&&url.pathname==='/api/applications')"),server.indexOf("if(req.method==='POST'&&url.pathname==='/api/login')"));
  assert.doesNotMatch(application,/await fetchPlayer\(tag\)/);
  assert.match(application,/setImmediate\(\(\)=>enrichApplicationApiData/);
  assert.match(server,/async function enrichApplicationApiData\(/);
});
