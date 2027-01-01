import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
import fs from 'node:fs/promises'; import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 7.7.9 — Recrutador (pacote enxuto). Regressão central, confirmada por
// Arthur: Recrutador NÃO remove membro (nem suspende, encerra, oculta,
// corrige ou apaga). Só fila de candidaturas + regularizar gênero.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child, base, tempData, adm, rec, membro;
const pw = { adm: 'Adm!Forte2026', rec: 'Rec!Forte2026', membro: 'Membro!Forte2026' };
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function waitHealth(){for(let i=0;i<80;i++){try{const r=await fetch(`${base}/api/health`);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Servidor não iniciou');}
async function login(u,p){const r=await fetch(`${base}/api/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:u,password:p})});assert.equal(r.status,200,u);const c=r.headers.getSetCookie();return{cookie:c.map(x=>x.split(';')[0]).join('; '),csrf:decodeURIComponent(c.find(x=>x.startsWith('sp_csrf='))?.split(';')[0].split('=')[1]||'')};}
const post=(s,u,b)=>fetch(`${base}${u}`,{method:'POST',headers:{'content-type':'application/json',cookie:s.cookie,'x-csrf-token':s.csrf},body:JSON.stringify(b||{})});
const get=(s,u)=>fetch(`${base}${u}`,{headers:{cookie:s.cookie}});
const app=(id,name,tag,extra={})=>({id,displayName:name,gameNickname:name,playerTag:tag,ageRange:'18-24',phone:'+5585987654321',desiredBrawlerId:extra.k||'bo',desiredBrawlerKey:extra.k||'bo',desiredBrawlerName:extra.n||'Bo',status:extra.status||'ACTIVE',submittedAt:'2026-11-25T19:22:00.000Z',createdAt:'2026-11-25T19:22:00.000Z',history:[],...(extra.gender?{gender:extra.gender}:{}),...(extra.memberId?{memberId:extra.memberId}:{})});

before(async()=>{
 const port=await freePort();base=`http://127.0.0.1:${port}`;
 tempData=await fs.mkdtemp(path.join(os.tmpdir(),'starpark-rec779-'));
 const {promisify}=await import('node:util');
 const hash=async p=>{const salt=crypto.randomBytes(16).toString('hex');return{salt,passwordHash:(await promisify(crypto.scrypt)(p,salt,64)).toString('hex')};};
 const store={
  users:[
   {id:'u-adm',name:'Adm Teste',username:'adm',role:'ADMIN',roles:['ADMIN'],memberId:null,permissions:['applications.read','applications.write','applications.phone','members.read','members.write','audit.read','users.manage'],...(await hash(pw.adm)),createdAt:'2026-01-01T00:00:00.000Z',disabled:false},
   {id:'u-rec',name:'Recruta Teste',username:'recruta',role:'MEMBER',roles:['MEMBER'],memberId:'m-antiga',permissions:['member.self'],...(await hash(pw.rec)),createdAt:'2026-01-01T00:00:00.000Z',disabled:false},
   {id:'u-membro',name:'Membro Comum',username:'membro',role:'MEMBER',roles:['MEMBER'],memberId:'m-outra',permissions:['member.self'],...(await hash(pw.membro)),createdAt:'2026-01-01T00:00:00.000Z',disabled:false},
  ],
  members:[
   {id:'m-antiga',displayName:'Antiga',gameNickname:'Antiga',playerTag:'PYLQG28',status:'ACTIVE',joinedAt:'2026-11-25T19:22:00.000Z',representedBrawlerId:'bo',representedBrawlerKey:'bo',representedBrawlerName:'Bo',baselineTrophies:30000,baselineStatus:'CAPTURED',currentTrophies:30959,trophyHistory:[],brawlers:[],battleHistory:[],applicationId:'app-antiga',publicProfileSettings:{public:true,showNickname:true,showTag:false,showEvolution:true}},
   {id:'m-outra',displayName:'Outra',gameNickname:'Outra',playerTag:'QRGPL28',status:'ACTIVE',gender:'FEMININO',joinedAt:'2026-11-25T19:22:00.000Z',representedBrawlerId:'colt',representedBrawlerKey:'colt',representedBrawlerName:'Colt',baselineTrophies:30000,baselineStatus:'CAPTURED',currentTrophies:30959,trophyHistory:[],brawlers:[],battleHistory:[],applicationId:'app-outra',publicProfileSettings:{public:true,showNickname:true,showTag:false,showEvolution:true}},
  ],
  applications:[
   app('app-antiga','Antiga','PYLQG28',{memberId:'m-antiga'}),
   app('app-outra','Outra','QRGPL28',{k:'colt',n:'Colt',gender:'FEMININO',memberId:'m-outra'}),
   app('app-espera','Esperando','JY2P928',{k:'shelly',n:'Shelly',status:'PENDING'}),
   app('app-recusa','Para Recusar','2Y8Q9C0',{k:'poco',n:'Poco',status:'PENDING'}),
  ],
  events:[],announcements:[],weeklyJournal:[],audit:[],privacyRequests:[],snapshots:[],messageLogs:[],accountRequests:[],memberExitArchive:[],clubs:[],clubExitArchive:[],settings:{recruitmentOpen:true},
 };
 await fs.writeFile(path.join(tempData,'store.json'),JSON.stringify(store));
 child=spawn(process.execPath,['server.mjs'],{cwd:ROOT,env:{...process.env,PORT:String(port),STAR_PARK_DATA_DIR:tempData,STAR_PARK_STORAGE_DRIVER:'json',NODE_ENV:'test',BRAWL_STARS_API_TOKEN:'',STAR_PARK_SESSION_SECRET:crypto.randomBytes(48).toString('hex'),STAR_PARK_DISABLE_CATALOG_SYNC:'1'},stdio:'ignore'});
 await waitHealth();
 adm=await login('adm',pw.adm); rec=await login('recruta',pw.rec); membro=await login('membro',pw.membro);
});
after(async()=>{if(child&&!child.killed){child.kill('SIGTERM');await new Promise(r=>setTimeout(r,250));}if(tempData)await fs.rm(tempData,{recursive:true,force:true});});

test('só administração concede; membro e próprio não concedem',async()=>{
 assert.equal((await post(membro,'/api/admin/users/u-rec/recruiter',{enabled:true})).status,403);
 assert.equal((await post(rec,'/api/admin/users/u-rec/recruiter',{enabled:true})).status,403);
 const r=await post(adm,'/api/admin/users/u-rec/recruiter',{enabled:true});
 assert.equal(r.status,200); const j=await r.json();
 assert.ok(j.user.roles.includes('RECRUITER'));
 rec=await login('recruta',pw.rec);
});

test('fila só com candidatos, telefone só deles',async()=>{
 const r=await get(rec,'/api/admin/applications');assert.equal(r.status,200);
 const items=(await r.json()).items;
 assert.deepEqual(items.map(i=>i.id).sort(),['app-espera','app-recusa']);
 assert.ok(items.every(i=>i.phone));
});

test('aprova no fluxo e confirma entrada ativando membro novo',async()=>{
 for(const status of ['IN_REVIEW','APPROVED','AWAITING_WHATSAPP']){
  const r=await post(rec,'/api/admin/applications/app-espera/transition',{status});
  assert.equal(r.status,200,status);
 }
 const r=await post(rec,'/api/admin/applications/app-espera/confirm-whatsapp',{});
 assert.equal(r.status,200,await r.text());
 const items=(await (await get(adm,'/api/admin/applications')).json()).items;
 assert.equal(items.find(i=>i.id==='app-espera').status,'ACTIVE');
});

test('recusa exige motivo simples; cancelar é proibido',async()=>{
 await post(rec,'/api/admin/applications/app-recusa/transition',{status:'IN_REVIEW'});
 assert.equal((await post(rec,'/api/admin/applications/app-recusa/transition',{status:'REJECTED'})).status,400);
 assert.equal((await post(rec,'/api/admin/applications/app-recusa/transition',{status:'CANCELLED',reason:'x'})).status,403);
 assert.equal((await post(rec,'/api/admin/applications/app-recusa/transition',{status:'REJECTED',reason:'Sem vaga agora'})).status,200);
});

test('regulariza gênero sem receber telefone de membro',async()=>{
 const r=await get(rec,'/api/admin/recruiter/gender-pending');assert.equal(r.status,200);
 const items=(await r.json()).items;
 assert.ok(items.some(i=>i.kind==='member'&&i.id==='m-antiga'));
 assert.ok(items.every(i=>!('phone' in i)));
 const save=await post(rec,'/api/admin/members/m-antiga/gender',{gender:'MASCULINO'});
 assert.equal(save.status,200);
 assert.ok(!('phone' in await save.json()));
});

test('REGRESSÃO: Recrutador NÃO remove membro',async()=>{
 const attempts=[
  ['/api/admin/members/m-outra/status',{status:'LEFT'}],
  ['/api/admin/members/m-outra/status',{status:'SUSPENDED'}],
  ['/api/admin/members/m-outra/hide',{}],
  ['/api/admin/members/m-outra/correct',{displayName:'X'}],
  ['/api/admin/members/m-outra/delete-hidden',{confirm:'APAGAR'}],
  ['/api/admin/applications/app-outra/archive',{}],
  ['/api/admin/users/u-membro/suspend',{}],
  ['/api/admin/users/u-membro/role',{role:'ADMIN'}],
  ['/api/admin/users/u-membro/recruiter',{enabled:true}],
 ];
 for(const [url,body] of attempts){
  const r=await post(rec,url,body);
  assert.ok([401,403,404,405].includes(r.status),`${url} -> ${r.status}`);
 }
 for(const url of ['/api/admin/members','/api/admin/monitoring','/api/admin/overview','/api/admin/users','/api/admin/audit','/api/admin/settings','/api/admin/relation-pdf','/api/admin/gateway']){
  const r=await get(rec,url);
  assert.ok([401,403,404].includes(r.status),`${url} -> ${r.status}`);
 }
 const members=(await (await get(adm,'/api/admin/members')).json()).items;
 const outra=members.find(m=>m.id==='m-outra');
 assert.equal(outra.status,'ACTIVE'); assert.ok(!outra.hiddenAt);
});

test('auditoria com nome do Recrutador; remover cargo fecha a porta',async()=>{
 const audit=(await (await get(adm,'/api/admin/audit')).json());
 const rows=audit.items||audit.audit||[];
 assert.ok(rows.some(a=>/Recrutador/.test(a.action||'')&&(a.actorName==='Recruta Teste'||a.actor==='Recruta Teste'||a.by==='Recruta Teste')),JSON.stringify(rows.slice(0,3)));
 assert.equal((await post(adm,'/api/admin/users/u-rec/recruiter',{enabled:false})).status,200);
 rec=await login('recruta',pw.rec);
 assert.equal((await get(rec,'/api/admin/applications')).status,403);
});

test('7.7.9 Tornar Recrutador fica em Equipe e permissões; lista de gênero encerra para sempre', async () => {
  const html = await fs.readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const teamStart = html.indexOf('id="page-admin-team"');
  const host = html.indexOf('id="recruiterAdminPanel"');
  const staffForm = html.indexOf('id="staffForm"');
  assert.ok(teamStart >= 0 && host > teamStart && host < staffForm, 'painel dentro de Equipe e permissões');
  const js = await fs.readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const people = js.slice(js.indexOf('function renderPeople()'), js.indexOf('function renderApplications()'));
  assert.equal(people.includes('recruiterAdminPanel()'), false, 'Membros e candidaturas sem o painel');
  assert.match(js, /#recruiterAdminPanel'\)\?\.addEventListener\('click'/);
  assert.equal(js.includes("const ownerOnly=['admin-team']"), false);
  assert.match(js, /page==='admin-team'&&moderator/);
  assert.match(js, /\$\('#staffForm'\)\.style\.display=owner\?'':'none'/);
  // Concede de novo, regula tudo que falta e a lista encerra para sempre.
  assert.equal((await post(adm, '/api/admin/users/u-rec/recruiter', { enabled: true })).status, 200);
  rec = await login('recruta', pw.rec);
  let pending = await (await get(rec, '/api/admin/recruiter/gender-pending')).json();
  for (const item of pending.items) {
    const url = item.kind === 'member' ? `/api/admin/members/${item.id}/gender` : `/api/admin/applications/${item.id}/gender`;
    assert.equal((await post(rec, url, { gender: 'OUTRO' })).status, 200, url);
  }
  pending = await (await get(rec, '/api/admin/recruiter/gender-pending')).json();
  assert.deepEqual(pending.items, []);
  assert.equal(pending.complete, true, 'lista encerrada e nunca mais aparece');
  const overview = await (await get(adm, '/api/admin/overview')).json();
  assert.equal(overview.genderRegularizationComplete, true);
  assert.equal((await post(adm, '/api/admin/users/u-rec/recruiter', { enabled: false })).status, 200);
});
