import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';import os from 'node:os';import path from 'node:path';
import fs from 'node:fs/promises';import crypto from 'node:crypto';
import {promisify} from 'node:util';import {fileURLToPath} from 'node:url';
// 7.6.11 Pacote Mestre da Conta principal.
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let child,base,tempData,principal,propriedade,admin,membro;
const PW='Principal!Forte2026',PW2='Equipe!Forte2026';
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function waitHealth(){for(let i=0;i<80;i++){try{const r=await fetch(`${base}/api/health`);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('sem servidor');}
async function login(u,p){const r=await fetch(`${base}/api/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:u,password:p})});assert.equal(r.status,200,`login ${u}`);const c=r.headers.getSetCookie();return{cookie:c.map(x=>x.split(';')[0]).join('; '),csrf:decodeURIComponent(c.find(x=>x.startsWith('sp_csrf='))?.split(';')[0].split('=')[1]||'')};}
const post=(url,body,sess=principal)=>fetch(`${base}${url}`,{method:'POST',headers:{'content-type':'application/json',cookie:sess.cookie,'x-csrf-token':sess.csrf},body:JSON.stringify(body||{})});
const get=(url,sess=principal)=>fetch(`${base}${url}`,{headers:{cookie:sess.cookie}});
before(async()=>{
  const port=await freePort();base=`http://127.0.0.1:${port}`;
  tempData=await fs.mkdtemp(path.join(os.tmpdir(),'starpark-mestre7610-'));
  const mk=async(id,name,username,role,extra={})=>{const salt=crypto.randomBytes(16).toString('hex');const passwordHash=(await promisify(crypto.scrypt)(role==='OWNER'&&extra.primaryOwner?PW:PW2,salt,64)).toString('hex');return{id,name,username,role,roles:extra.roles||[role],memberId:extra.memberId||null,permissions:role==='OWNER'?['*']:[],salt,passwordHash,createdAt:'2026-01-01T00:00:00.000Z',disabled:false,...extra.fields};};
  const member=(id,name,tag,key,bname,extra={})=>({id,displayName:name,gameNickname:name,playerTag:tag,status:extra.status||'ACTIVE',hiddenAt:extra.hiddenAt||undefined,joinedAt:'2026-11-25T19:22:00.000Z',representedBrawlerId:key,representedBrawlerKey:key,representedBrawlerName:bname,baselineStatus:'CAPTURED',currentTrophies:1000,trophyHistory:[],brawlers:[],battleHistory:[],applicationId:extra.applicationId||null});
  const store={
    users:[
      await mk('u-principal','Principal','principal','OWNER',{primaryOwner:true,fields:{primaryOwner:true}}),
      await mk('u-prop','Propriedade','prop','OWNER',{roles:['OWNER','ADMIN']}),
      await mk('u-admin','Admin','admin','ADMIN'),
      await mk('u-membro','Murilo','murilo','MEMBER',{memberId:'m1'}),
    ],
    members:[member('m1','Murilo','PYLQGR','carl','Carl',{applicationId:'a1'}),member('m2','Saiu','QRGPL2','bo','Bo',{status:'LEFT',hiddenAt:'2026-01-02T00:00:00.000Z'})],
    applications:[
      {id:'a1',displayName:'Murilo',gameNickname:'Murilo',playerTag:'PYLQGR',ageRange:'18-24',phone:'+5591999990001',desiredBrawlerId:'carl',desiredBrawlerKey:'carl',desiredBrawlerName:'Carl',status:'ACTIVE',history:[{status:'APPROVED'}]},
      {id:'a2',displayName:'Velha',playerTag:'2PPPP',ageRange:'18-24',phone:'+5591999990002',desiredBrawlerKey:'poco',status:'REJECTED',archivedAt:'2026-01-02T00:00:00.000Z',history:[]},
    ],
    events:[],announcements:[],weeklyJournal:[],audit:[{id:'aud-old',actorName:'Sistema',action:'Registro antigo',detail:'não reversível',at:'2026-01-01T00:00:00.000Z'}],
    privacyRequests:[],snapshots:[],messageLogs:[],accountRequests:[],memberExitArchive:[{id:'x1',at:'2026-01-02T00:00:00.000Z'}],clubs:[],clubExitArchive:[],
    settings:{recruitmentOpen:true},
  };
  await fs.writeFile(path.join(tempData,'store.json'),JSON.stringify(store));
  child=spawn(process.execPath,['server.mjs'],{cwd:ROOT,env:{...process.env,PORT:String(port),STAR_PARK_DATA_DIR:tempData,STAR_PARK_STORAGE_DRIVER:'json',NODE_ENV:'test',BRAWL_STARS_API_TOKEN:'',STAR_PARK_OWNER_USERNAME:'principal',STAR_PARK_OWNER_PASSWORD:PW,STAR_PARK_SESSION_SECRET:crypto.randomBytes(48).toString('hex'),STAR_PARK_DISABLE_CATALOG_SYNC:'1'},stdio:'ignore'});
  await waitHealth();
  principal=await login('principal',PW);propriedade=await login('prop',PW2);admin=await login('admin',PW2);membro=await login('murilo',PW2);
});
after(async()=>{if(child&&!child.killed){child.kill('SIGTERM');await new Promise(r=>setTimeout(r,250));}if(tempData)await fs.rm(tempData,{recursive:true,force:true});});

test('área mestre recusa Propriedade, Administração e Membro',async()=>{
  for(const sess of [propriedade,admin,membro]){
    assert.equal((await get('/api/admin/master',sess)).status,403);
    assert.equal((await post('/api/admin/master/freeze',{message:'x'},sess)).status,403);
    assert.equal((await get('/api/admin/master/backup',sess)).status,403);
  }
  assert.equal((await get('/api/admin/master')).status,200);
});
test('aviso supremo aparece para todos e some ao remover',async()=>{
  assert.equal((await post('/api/admin/master/notice',{text:'Amistoso hoje às 19h',days:1})).status,200);
  const pub=await (await fetch(`${base}/api/public/supreme-notice`)).json();
  assert.equal(pub.notice.text,'Amistoso hoje às 19h');
  await post('/api/admin/master/notice',{text:''});
  assert.equal((await (await fetch(`${base}/api/public/supreme-notice`)).json()).notice,null);
});
test('congelar trava os outros, principal entra e descongela',async()=>{
  await post('/api/admin/master/freeze',{message:'Volto já, gente!'});
  assert.equal((await get('/api/admin/members',admin)).status,503);
  assert.equal((await get('/api/admin/master')).status,200);
  const loginAdmin=await fetch(`${base}/api/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'admin',password:PW2})});
  assert.equal(loginAdmin.status,503);
  assert.equal((await post('/api/admin/master/unfreeze',{})).status,200);
  admin=await login('admin',PW2);
});
test('backup baixa, restaura com cópia automática e principal preservada',async()=>{
  const r=await get('/api/admin/master/backup');assert.equal(r.status,200);
  const backup=await r.json();assert.equal(backup.kind,'star-park-backup');
  backup.store.members[0].displayName='Nome Restaurado';
  backup.checksum=crypto.createHash('sha256').update(JSON.stringify(backup.store)).digest('hex');
  const bad=await post('/api/admin/master/restore',{backup:{...backup,checksum:'errado'},confirmation:'RESTAURAR BACKUP',password:PW});
  assert.equal(bad.status,400);
  const ok=await post('/api/admin/master/restore',{backup,confirmation:'RESTAURAR BACKUP',password:PW});
  assert.equal(ok.status,200);const body=await ok.json();
  assert.equal(body.autoBackupAvailable,true);const auto=await (await get('/api/admin/master/auto-backup')).json();assert.equal(auto.kind,'star-park-backup');
  const members=await (await get('/api/admin/members')).json();
  assert.equal(members.items.find(m=>m.id==='m1').displayName,'Nome Restaurado');
  // sessões dos outros caíram; principal continua
  assert.equal((await get('/api/admin/master')).status,200);
  propriedade=await login('prop',PW2);admin=await login('admin',PW2);membro=await login('murilo',PW2);
});
test('desfazer correção e status; antigo não reversível',async()=>{
  await post('/api/admin/members/m1/correct',{displayName:'Outro Nome'});
  let master=await (await get('/api/admin/master')).json();
  const entry=master.audit.find(a=>a.action.startsWith('Correção de membro')&&a.reversible);
  assert.ok(entry);
  assert.equal((await post('/api/admin/master/undo',{auditId:entry.id,confirmation:'DESFAZER AÇÃO'})).status,200);
  const members=await (await get('/api/admin/members')).json();
  assert.equal(members.items.find(m=>m.id==='m1').displayName,'Nome Restaurado');
  assert.equal((await post('/api/admin/master/undo',{auditId:'aud-old',confirmation:'DESFAZER AÇÃO'})).status,409);
});
test('modo fantasma somente leitura',async()=>{
  assert.equal((await post('/api/admin/master/ghost/start',{memberId:'m1'})).status,200);
  const me=await get('/api/member/me');assert.equal(me.status,200);
  assert.equal((await post('/api/admin/master/notice',{text:'não pode'})).status,403);
  assert.equal((await post('/api/admin/master/ghost/exit',{})).status,200);
});
test('apagar dados antigos sem tocar ativo nem principal',async()=>{
  const r=await post('/api/admin/master/delete-old',{categories:['archivedApplications','leftMembers','exitArchive'],olderThanDays:0,confirmation:'APAGAR DADOS ANTIGOS',password:PW});
  assert.equal(r.status,200);const body=await r.json();
  assert.deepEqual(body.removed,{archivedApplications:1,leftMembers:1,exitArchive:1});
  const master=await (await get('/api/admin/master')).json();
  assert.equal(master.counts.members,1);
});
test('gateway: limites só principal; emergência liga e desliga',async()=>{
  const gw=await post('/api/admin/gateway/actions',{action:'set-limits',reads:5000},propriedade);
  assert.equal(gw.status,403);
  assert.equal((await post('/api/admin/master/gateway',{action:'enter-emergency',confirmation:'MODO DE EMERGÊNCIA'})).status,200);
  assert.equal((await (await get('/api/admin/master')).json()).survival,true);
  assert.equal((await post('/api/admin/master/gateway',{action:'exit-emergency'})).status,200);
  assert.equal((await (await get('/api/admin/master')).json()).survival,false);
});
test('derrubar sessões mantém a principal',async()=>{
  const r=await post('/api/admin/master/sessions/revoke-all',{confirmation:'DERRUBAR SESSÕES'});
  assert.equal(r.status,200);assert.ok((await r.json()).revokedSessions>=1);
  assert.equal((await get('/api/admin/master')).status,200);
  propriedade=await login('prop',PW2);
});
test('pânico congela e derruba; desfazer exige frase e senha',async()=>{
  assert.equal((await post('/api/admin/master/panic',{confirmation:'BOTÃO DE PÂNICO'})).status,200);
  assert.equal((await get('/api/admin/master',propriedade)).status,503);
  assert.equal((await post('/api/admin/master/unfreeze',{confirmation:'errada',password:PW})).status,400);
  assert.equal((await post('/api/admin/master/unfreeze',{confirmation:'DESFAZER PÂNICO',password:PW})).status,200);
  propriedade=await login('prop',PW2);
});
test('transferência com espera, pular só principal, proteção muda de lado',async()=>{
  const start=await post('/api/admin/master/transfer/start',{targetId:'u-prop',confirmation:'TRANSFERIR CONTA PRINCIPAL',password:PW});
  assert.equal(start.status,200);
  assert.ok((await start.json()).transfer.effectiveAt);
  const skip=await post('/api/admin/master/transfer/skip-wait',{confirmation:'TRANSFERIR CONTA PRINCIPAL',password:PW});
  assert.equal(skip.status,200);
  // antiga principal não é mais principal
  assert.equal((await get('/api/admin/master')).status,403);
  // nova principal acessa
  assert.equal((await get('/api/admin/master',propriedade)).status,200);
  const master=await (await get('/api/admin/master',propriedade)).json();
  assert.equal(master.owners.filter(o=>o.primaryOwner).length,1);
  assert.ok(master.alerts.length>=1,'alertas registrados');
  assert.ok(master.accessLog.length>=1,'mapa de acessos registrado');
});
test('tela: área Conta principal, sem itens excluídos',async()=>{
  const html=await fs.readFile(path.join(ROOT,'public/index.html'),'utf8');
  const app=await fs.readFile(path.join(ROOT,'public/app.js'),'utf8');
  assert.match(html,/admin-master/);assert.match(app,/Pacote Mestre da Conta principal/);
  for(const banned of ['Relógio da casa','Chave mestra','Tribunal da principal','Arquivo eterno','Perdão supremo','Tesouro da casa','Evento relâmpago','Coroação'])
    assert.ok(!app.includes(banned),banned);
});
