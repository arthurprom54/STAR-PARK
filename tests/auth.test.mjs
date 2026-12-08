import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let child,base,tempData,ownerCookies,csrf,memberId,memberCookies,memberCsrf;
const ownerUsername='owner',ownerPassword='VeryStrong!OwnerPass2026';
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function wait(){for(let i=0;i<80;i++){try{const r=await fetch(`${base}/api/health`);if(r.ok)return await r.json();}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Servidor de autenticação não iniciou.');}
function cookieHeader(cookies){return cookies.map(c=>c.split(';')[0]).join('; ');}
async function request(url,opts={}){return fetch(`${base}${url}`,opts);}
before(async()=>{const port=await freePort();base=`http://127.0.0.1:${port}`;tempData=await fs.mkdtemp(path.join(os.tmpdir(),'starpark-auth-'));child=spawn(process.execPath,['server.mjs'],{cwd:ROOT,env:{...process.env,PORT:String(port),STAR_PARK_DATA_DIR:tempData,BRAWL_STARS_API_TOKEN:'',STAR_PARK_OWNER_USERNAME:ownerUsername,STAR_PARK_OWNER_PASSWORD:ownerPassword,STAR_PARK_SESSION_SECRET:crypto.randomBytes(48).toString('hex'),STAR_PARK_RECRUITMENT_OPEN_ON_BOOT:'true'},stdio:'ignore'});const health=await wait();assert.equal(health.ownerConfigured,true);});
after(async()=>{if(child&&!child.killed)child.kill('SIGTERM');if(tempData)await fs.rm(tempData,{recursive:true,force:true});});
test('OWNER autentica, envia candidatura, aprova, confirma WhatsApp e cria membro',async()=>{
 const login=await request('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:ownerUsername,password:ownerPassword})});assert.equal(login.status,200);ownerCookies=login.headers.getSetCookie();assert.ok(ownerCookies.some(c=>c.startsWith('sp_session=')));csrf=ownerCookies.find(c=>c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1];assert.ok(csrf);
 const session=await request('/api/session',{headers:{cookie:cookieHeader(ownerCookies)}});assert.equal((await session.json()).user.role,'OWNER');
 const submitted=await request('/api/applications',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({displayName:'Membro de Teste',playerTag:'PYLQG',ageRange:'18-24',phone:'+5511999999999',desiredBrawlerId:'shelly',privacyAcknowledged:true})});assert.equal(submitted.status,201);const application=await submitted.json();assert.equal(application.status,'PENDING');
 const early=await request('/api/member/account-requests',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({playerTag:'#PYLQG',username:'early_user',password:'StrongEarlyPass!2026'})});assert.equal(early.status,409,'conta não pode ser solicitada antes de aprovação e ativação');
 for(const status of ['IN_REVIEW','APPROVED','AWAITING_WHATSAPP']){const transition=await request(`/api/admin/applications/${application.applicationId}/transition`,{method:'POST',headers:{'content-type':'application/json','cookie':cookieHeader(ownerCookies),'x-csrf-token':decodeURIComponent(csrf)},body:JSON.stringify({status,reason:'Teste automatizado do fluxo de recrutamento.'})});assert.equal(transition.status,200,`falha ao avançar para ${status}`);}
 const activation=await request(`/api/admin/applications/${application.applicationId}/confirm-whatsapp`,{method:'POST',headers:{'content-type':'application/json','cookie':cookieHeader(ownerCookies),'x-csrf-token':decodeURIComponent(csrf)},body:'{}'});assert.equal(activation.status,200);memberId=(await activation.json()).memberId;
});
test('membro solicita a própria conta, OWNER aprova e acesso fica vinculado ao membro ativo',async()=>{
 const submitted=await request('/api/member/account-requests',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({playerTag:'#PYLQG',username:'member_user',password:'StrongMemberPass!2026'})});
 assert.equal(submitted.status,202);
 const queue=await request('/api/admin/account-requests',{headers:{cookie:cookieHeader(ownerCookies)}});assert.equal(queue.status,200);
 const requests=(await queue.json()).items;assert.equal(requests.length,1);assert.equal(requests[0].status,'PENDING');assert.equal('passwordHash' in requests[0],false);assert.equal('salt' in requests[0],false);
 const approval=await request(`/api/admin/account-requests/${requests[0].id}/approve`,{method:'POST',headers:{'content-type':'application/json','cookie':cookieHeader(ownerCookies),'x-csrf-token':decodeURIComponent(csrf)},body:'{}'});assert.equal(approval.status,200);
 const duplicate=await request('/api/member/account-requests',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({playerTag:'PYLQG',username:'other_user',password:'StrongOtherPass!2026'})});assert.equal(duplicate.status,409);
 const login=await request('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'member_user',password:'StrongMemberPass!2026'})});assert.equal(login.status,200);
 const cookies=login.headers.getSetCookie();memberCookies=cookies;memberCsrf=decodeURIComponent(cookies.find(c=>c.startsWith('sp_csrf='))?.split(';')[0].split('=')[1]||'');
 const me=await request('/api/member/me',{headers:{cookie:cookieHeader(cookies)}});assert.equal(me.status,200);assert.equal((await me.json()).member.displayName,'Membro de Teste');
 const admin=await request('/api/admin/applications',{headers:{cookie:cookieHeader(cookies)}});assert.equal(admin.status,403);
});

test('membro pode editar apenas seu perfil e controlar visibilidade pública',async()=>{const update=await request('/api/member/profile',{method:'POST',headers:{'content-type':'application/json','cookie':cookieHeader(memberCookies),'x-csrf-token':memberCsrf},body:JSON.stringify({displayName:'Membro Atualizado',public:false,showNickname:true,showTag:false,showEvolution:true})});assert.equal(update.status,200);const me=await request('/api/member/me',{headers:{cookie:cookieHeader(memberCookies)}});assert.equal((await me.json()).member.displayName,'Membro Atualizado');const directory=await request('/api/public/members');assert.equal((await directory.json()).items.length,0);});
test('OWNER consegue editar evento e arquivar comunicado',async()=>{const event=await request('/api/admin/events',{method:'POST',headers:{'content-type':'application/json','cookie':cookieHeader(ownerCookies),'x-csrf-token':decodeURIComponent(csrf)},body:JSON.stringify({title:'Evento teste',date:'2026-12-01',time:'18:00',type:'Treino',status:'PUBLISHED'})});assert.equal(event.status,201);const events=await request('/api/admin/events',{headers:{cookie:cookieHeader(ownerCookies)}});const eventId=(await events.json()).items[0].id;const edited=await request(`/api/admin/events/${eventId}`,{method:'PUT',headers:{'content-type':'application/json','cookie':cookieHeader(ownerCookies),'x-csrf-token':decodeURIComponent(csrf)},body:JSON.stringify({title:'Evento atualizado',date:'2026-12-02',time:'19:00',type:'Campeonato',status:'PUBLISHED'})});assert.equal(edited.status,200);const announcement=await request('/api/admin/announcements',{method:'POST',headers:{'content-type':'application/json','cookie':cookieHeader(ownerCookies),'x-csrf-token':decodeURIComponent(csrf)},body:JSON.stringify({title:'Aviso teste',content:'Conteúdo do aviso',category:'Aviso',visibility:'PUBLIC',pinned:false})});assert.equal(announcement.status,201);const anns=await request('/api/admin/announcements',{headers:{cookie:cookieHeader(ownerCookies)}});const announcementId=(await anns.json()).items[0].id;const archive=await request(`/api/admin/announcements/${announcementId}/archive`,{method:'POST',headers:{'content-type':'application/json','cookie':cookieHeader(ownerCookies),'x-csrf-token':decodeURIComponent(csrf)},body:'{}'});assert.equal(archive.status,200);});
