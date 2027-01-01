import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');

test('7.3.2 perfil parcial não faz o scheduler repetir a sincronização', async () => {
  const server = await read('server.mjs');
  assert.match(server, /return \{ok:failed\.length===0,activeMembers:activeAll\.length/);
  assert.doesNotMatch(server, /ok:failed\.length===0&&partial===0/);
});

test('7.3.2 sinal de atividade não dispara sincronização no carregamento', async () => {
  const server = await read('server.mjs');
  const activityRoute = server.slice(server.indexOf("url.pathname==='/api/activity'"), server.indexOf("url.pathname==='/api/health'"));
  assert.doesNotMatch(activityRoute, /syncScheduler\.tick/);
});

test('7.3.2 leituras não esperam a fila de atualização do Firestore', async () => {
  const server = await read('server.mjs');
  assert.match(server, /if\(req\.method==='GET'\)\{void refreshStoreIfNeeded\(\)\.catch/);
  assert.match(server, /if\(refreshInFlight\)return refreshInFlight/);
});

test('7.3.2 lista de membros do admin não carrega históricos pesados', async () => {
  const server = await read('server.mjs');
  // 7.7.9: a lista continua sem históricos pesados e ainda esconde o gênero
  // de quem não tem permissão de dados privados.
  assert.match(server, /api\/admin\/members'\)\{requirePermission\(user,'members\.read'\);const canPrivate=hasPermission\(user,'applications\.phone'\);return sendJSON\(res,200,\{items:store\.members\.filter\(member=>!member\.hiddenAt\)\.map\(\(\{battleHistory,trophyHistory,brawlers,tagHistory,recentBattles,playerStats,battleUsage,\.\.\.member\}\)=>\{if\(!canPrivate\)return stripPrivateGender\(member\);/);
});

test('7.3.2 admin carrega antes da parte pública e em duas etapas', async () => {
  const app = await read('public/app.js');
  const init = app.slice(app.indexOf('async function init()'));
  assert.ok(init.indexOf('await loadAdminData()') < init.indexOf('void loadPublic()'));
  assert.match(app, /const first=\['overview','applications','members','monitoring'\]/); // 7.6.11 fusão: monitoramento entra na primeira etapa, para a lista única já nascer completa
  assert.match(app, /const rest=\['events','announcements','audit','users','account-requests','privacy','settings'\]/);
});

test('renderização inicial do admin não quebra sem settings carregado (regressão 7.3.2)', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /admin=\{overview:\{\},applications:\[\],members:\[\],monitoring:\[\],monitoringSummary:\{\},events:\[\],announcements:\[\],users:\[\],accountRequests:\[\],audit:\[\],privacy:\[\],gateway:\{\},settings:\{\},genderPending:\[\]\}/); // 7.6.11 fusão
  assert.match(app, /function renderSettings\(\)\{const f=\$\('#settingsForm'\),s=admin\.settings\|\|\{\};/);
});
