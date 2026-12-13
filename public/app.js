'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=v=>v==null?'—':new Intl.NumberFormat('pt-BR').format(v);
const dateTime=v=>{const d=v?new Date(v):null;return d&&!Number.isNaN(d.getTime())?d.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'—'};
const dateLabel=v=>v?new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}):'—';
const initials=v=>String(v||'SP').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// 6.3.0 auditoria: rótulos em português, máscaras e tempo relativo compartilhados.
const plural=(n,one,many)=>`${fmt(n)} ${Number(n)===1?one:many}`;
function relativeTime(v){const d=v?new Date(v):null;if(!d||Number.isNaN(d.getTime()))return null;const diff=Date.now()-d.getTime();if(diff<0)return dateTime(v);const min=Math.floor(diff/60000);if(min<1)return 'agora mesmo';if(min<60)return `há ${min} min`;const h=Math.floor(min/60);if(h<24)return `há ${h}h`;const days=Math.floor(h/24);if(days<30)return days===1?'ontem':`há ${days} dias`;return dateTime(v);}
const MODE_LABELS={soloShowdown:'Combate solo',duoShowdown:'Combate em dupla',trioShowdown:'Combate em trio',gemGrab:'Pique-gema',brawlBall:'Futebol Brawl',heist:'Roubo',bounty:'Caça-estrelas',hotZone:'Zona estratégica',knockout:'Nocaute',siege:'Cerco',wipeout:'Eliminação',payload:'Carga',botDrop:'Entrega de robôs',hunters:'Caçadores',lastStand:'Última resistência',soloRanked:'Ranqueada solo',teamRanked:'Ranqueada em equipe',ranked:'Ranqueada',trophyEscape:'Fuga de troféus',volleyBrawl:'Vôlei Brawl',basketBrawl:'Basquete Brawl',dodgeBrawl:'Queimada Brawl',paintBrawl:'Pintura Brawl',trophyThieves:'Ladrões de troféus',duels:'Duelos',bigGame:'Chefão',bossFight:'Robô Chefão',roboRumble:'Robô Rumble',superCityRampage:'Caos na Supercidade',training:'Treino',friendly:'Amistoso',challenge:'Desafio',powerLeague:'Liga de Poder',clubLeague:'Liga de Clubes',megaPig:'Mega Porco'};
const modeLabel=v=>MODE_LABELS[String(v||'')]||String(v||'Modo não informado').replace(/([a-z])([A-Z])/g,'$1 $2');
const resultLabel=v=>({victory:'Vitória',defeat:'Derrota',draw:'Empate',placement:'Posição final'}[String(v||'').toLowerCase()]||v||'Resultado indisponível');
const RARITY_LABELS={Common:'Comum','Rare':'Raro','Super Rare':'Super raro','Epic':'Épico','Mythic':'Mítico','Legendary':'Lendário','Chromatic':'Cromático','Ultra Legendary':'Ultralendário','Starting Brawler':'Brawler inicial'};
const rarityLabel=v=>RARITY_LABELS[String(v||'')]||v||'Raridade não informada';
const CLASS_LABELS={'Damage Dealer':'Dano','Tank':'Tanque','Assassin':'Assassino','Support':'Suporte','Controller':'Controlador','Artillery':'Artilharia','Marksman':'Atirador','Hybrid':'Híbrido'};
const classLabel=v=>CLASS_LABELS[String(v||'')]||v||'Classe não informada';
const APP_STATUS_LABELS={PENDING:'Pendente',IN_REVIEW:'Em análise',NEEDS_INFORMATION:'Precisa de informações',APPROVED:'Aprovada',AWAITING_WHATSAPP:'Aguardando WhatsApp',ACTIVE:'Ativa',REJECTED:'Recusada',CANCELLED:'Cancelada'};
const syncStatusLabel=v=>({OK:'Atualizado',PARTIAL:'Parcial',STALE:'Desatualizado',RATE_LIMITED:'Limite da API',PENDING:'Aguardando sincronização',UNAVAILABLE:'Indisponível',ERROR:'Falha na consulta'}[String(v||'').toUpperCase()]||v||'Aguardando sincronização');
function maskPhone(v){const d=String(v||'').replace(/\D/g,'');if(d.length<4)return v?'•••':null;return `••• ••••-${d.slice(-4)}`;}
function maskEmail(v){const t=String(v||'');const i=t.indexOf('@');if(i<1)return t?'•••':null;return `${t[0]}•••${t.slice(i)}`;}
function confirmAction(message){return window.confirm(message);}
const contactVault=new Map();const revealedContacts=new Set();
function contactMarkup(kind,id,value){if(!value)return 'não cadastrado ou sem permissão';const key=`${kind}:${id}`;contactVault.set(key,String(value));const shown=revealedContacts.has(key);return `<button type="button" class="contact-reveal" data-reveal-contact="${esc(key)}" title="${shown?'Ocultar':'Revelar'} contato">${esc(shown?value:(kind==='email'?maskEmail(value):maskPhone(value)))} ${shown?'🙈':'👁'}</button>`;}
document.addEventListener('click',e=>{const b=e.target.closest('[data-reveal-contact]');if(!b)return;const key=b.dataset.revealContact;revealedContacts.has(key)?revealedContacts.delete(key):revealedContacts.add(key);api('/api/public/clubs',{cache:'default'}).then(data=>{const spots=data.summary?.availableSpots||0;const host=$('#adminOverview');if(spots>0&&host&&!host.querySelector('[data-club-vacancy-alert]')){const b=document.createElement('button');b.type='button';b.className='admin-alert admin-alert-link';b.dataset.go='admin-clubs';b.setAttribute('data-club-vacancy-alert','');b.textContent=`🏟 ${plural(spots,'vaga disponível','vagas disponíveis')} nos clubes conectados — ver Rede de Clubes`;host.appendChild(b);}}).catch(()=>{});
renderApplications();renderAdminMembers();});
let roster=[],summary={},members=[],events=[],announcements=[],auth={user:null,csrf:null},admin={applications:[],members:[],events:[],announcements:[],users:[],accountRequests:[],audit:[],privacy:[]};
let currentArea='public',currentPage='home',currentRank='trophies',rankingPage=0,toastTimer;
let clubData={items:[],summary:{},siteMembersWithoutClub:[],exitHistory:[],sync:{}};
let publicClubData=null,publicClubLoadedAt=0,publicClubLoading=false,publicClubTimer=null;
let adminDataLoaded=false,adminLoadErrors={},applicationHistoryView=false;
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200);}
async function api(url,options={}){const method=(options.method||'GET').toUpperCase();const headers={...(options.headers||{})};if(options.body&&!headers['Content-Type'])headers['Content-Type']='application/json';if(!['GET','HEAD'].includes(method)&&auth.csrf)headers['X-CSRF-Token']=auth.csrf;const response=await fetch(url,{...options,headers,credentials:'same-origin',cache:options.cache||'no-store'});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||`Erro ${response.status}`);return payload;}
function setFeedback(selector,message,isError=false){const el=$(selector);if(!el)return;el.textContent=message;el.classList.toggle('error',isError);}
function userHasRole(role,user=auth.user){const roles=Array.isArray(user?.roles)?user.roles:[user?.role].filter(Boolean);return roles.includes(role)||(role==='ADMIN'&&roles.some(item=>['OWNER','MODERATOR'].includes(item)));}
window.starParkHasRole=userHasRole;
function setPage(name){
 const isMemberPage=name.startsWith('member-')&&name!=='member-gate';
 const isAdminPage=name.startsWith('admin-')&&name!=='admin-gate';
 if(isMemberPage&&!userHasRole('MEMBER'))name='member-gate';
 if(isAdminPage&&!userHasRole('ADMIN'))name='admin-gate';
 const page=$(`#page-${name}`);if(!page)return;currentPage=name;
 $$('.page').forEach(p=>p.classList.toggle('active',p===page));
 $$('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.page===name));
 const active=$(`.nav-item[data-page="${name}"]`);
 const CRUMBS={'member-gate':'ENTRAR','admin-gate':'ADMINISTRAÇÃO','access':'ACESSO','privacy-public':'PRIVACIDADE'};$('#crumb').textContent=CRUMBS[name]||active?.textContent.trim().toUpperCase()||'STAR PARK';
 $('#sidebar').classList.remove('open');$('#mobileScrim').classList.remove('show');
 window.scrollTo({top:0,behavior:'smooth'});
 if(name!=='admin-applications')applicationHistoryView=false;
 if(name==='admin-clubs'&&auth.user){loadClubData(true);startClubSyncMonitor();}else stopClubSyncMonitor();
 if(name==='clubs'){loadPublicClubs();startPublicClubMonitor();}else stopPublicClubMonitor();
}
$$('.nav-item').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.page)));
document.addEventListener('click',e=>{const go=e.target.closest('[data-go]');if(go)setPage(go.dataset.go);const action=e.target.closest('[data-action]');if(action?.dataset.action==='logout')logout();});
$('#menuToggle').addEventListener('click',()=>{$('#sidebar').classList.add('open');$('#mobileScrim').classList.add('show');});$('#mobileScrim').addEventListener('click',()=>{$('#sidebar').classList.remove('open');$('#mobileScrim').classList.remove('show');});
function roleName(role){return ({OWNER:'Proprietário',ADMIN:'Administrador',MODERATOR:'Administrador',MEMBER:'Membro'}[role]||'Visitante');}
function setIdentity(){
  const u=auth.user;const labels=(u?.roles||[u?.role]).filter(Boolean).map(roleName);$('#sideIdentity').textContent=u?.name||'Visitante';$('#sideRole').textContent=u?labels.join(' + '):'Acesso público';$('#topIdentity').textContent=u?initials(u.name):'SP';
  $('#topAccessButton').textContent=u?'MEU ESPAÇO':'ENTRAR';$('#topLogoutButton').hidden=!u;
  $('#sidebarSectionLabel').textContent=u?(userHasRole('ADMIN')?'ESPAÇOS DA EQUIPE':userHasRole('MEMBER')?'ESPAÇO DO MEMBRO':'EXPLORAR A STAR PARK'):'EXPLORAR A STAR PARK';
  window.dispatchEvent(new Event('starpark:auth-change'));
}
function applyNavigation(){if(!auth.user)currentArea='public';else if(currentArea==='admin'&&!userHasRole('ADMIN'))currentArea=userHasRole('MEMBER')?'member':'public';else if(currentArea==='member'&&!userHasRole('MEMBER'))currentArea=userHasRole('ADMIN')?'admin':'public';if(!['public','member','admin'].includes(currentArea))currentArea=userHasRole('ADMIN')?'admin':userHasRole('MEMBER')?'member':'public';$$('.area-nav').forEach(n=>n.classList.toggle('active',n.id===`${currentArea}Nav`));window.dispatchEvent(new Event('starpark:auth-change'));}
function selectWorkspace(area){if(area==='member'&&!userHasRole('MEMBER'))return setPage('member-gate');if(area==='admin'&&!userHasRole('ADMIN'))return setPage('admin-gate');if(!['public','member','admin'].includes(area))return;currentArea=area;applyNavigation();if(area==='public')setPage('home');else if(area==='member'){setPage('member-home');loadMemberPortal();}else{setPage('admin-home');loadAdminData();}}
window.starParkSelectWorkspace=selectWorkspace;window.starParkCurrentArea=()=>currentArea;
async function loadSession(){try{const s=await api('/api/session');auth.user=s.user;auth.csrf=s.csrf;}catch{auth={user:null,csrf:null};}currentArea=userHasRole('ADMIN')?'admin':userHasRole('MEMBER')?'member':'public';setIdentity();applyNavigation();}
$('#topAccessButton').addEventListener('click',()=>{if(!auth.user){setPage('access');return;}selectWorkspace(userHasRole('ADMIN')?'admin':userHasRole('MEMBER')?'member':'public');});
async function login(form,feedback,expectedRole){
 const values=Object.fromEntries(new FormData(form));
 try{
  const result=await api('/api/login',{method:'POST',body:JSON.stringify(values)});
  if(!result.csrf)throw new Error('O servidor não retornou o token de segurança da sessão. Tente novamente.');
  auth.user=result.user;auth.csrf=result.csrf;
  if(result.user?.usernameSetupRequired){
   const chosen=prompt('Sua conta antiga precisa de um nome de usuário para concluir a migração. Escolha de 3 a 24 caracteres (letras, números, ponto, hífen ou sublinhado):');
   if(chosen===null)throw new Error('Defina seu nome de usuário para continuar.');
   const migrated=await api('/api/account/username',{method:'POST',body:JSON.stringify({username:chosen})});
   auth.user=migrated.user;
  }
  if(expectedRole==='MEMBER'&&!userHasRole('MEMBER',auth.user))throw new Error('Esta identidade não tem vínculo com um membro.');
  if(expectedRole==='ADMIN'&&!userHasRole('ADMIN',auth.user))throw new Error('Esta identidade não tem permissões administrativas.');
  setIdentity();currentArea=expectedRole==='MEMBER'?'member':expectedRole==='ADMIN'?'admin':'public';applyNavigation();form.reset();
  if(expectedRole==='MEMBER'){setPage('member-home');await loadMemberPortal();}else if(expectedRole==='ADMIN'){setPage('admin-home');await loadAdminData();}else setPage('home');
  toast('Acesso autorizado.');
 }catch(error){if(auth.user){try{await api('/api/logout',{method:'POST',body:'{}'});}catch{}auth={user:null,csrf:null};setIdentity();applyNavigation();}setFeedback(feedback,error.message,true);}
}

$$('input[type="password"]').forEach(input=>{const btn=document.createElement('button');btn.type='button';btn.className='mini-action show-password';btn.textContent='MOSTRAR SENHA';btn.addEventListener('click',()=>{const show=input.type==='password';input.type=show?'text':'password';btn.textContent=show?'OCULTAR SENHA':'MOSTRAR SENHA';});input.insertAdjacentElement('afterend',btn);});
$('#memberLoginForm').addEventListener('submit',e=>{e.preventDefault();login(e.currentTarget,'#memberLoginFeedback','MEMBER');});
$('#adminLoginForm').addEventListener('submit',e=>{e.preventDefault();login(e.currentTarget,'#adminLoginFeedback','ADMIN');});
$('#memberAccountRequestForm').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;const body=Object.fromEntries(new FormData(form));
 if(body.password!==body.confirmPassword){setFeedback('#memberAccountRequestFeedback','As senhas não coincidem.',true);return;}
 delete body.confirmPassword;
 const button=form.querySelector('button[type="submit"]');button.disabled=true;
 try{const result=await api('/api/member/account-requests',{method:'POST',body:JSON.stringify(body)});form.reset();setFeedback('#memberAccountRequestFeedback',result.message||'Solicitação enviada. Aguarde a aprovação da administração.');toast('Pedido de acesso enviado.');}
 catch(error){setFeedback('#memberAccountRequestFeedback',error.message,true);}
 finally{button.disabled=false;}
});

async function logout(){try{await api('/api/logout',{method:'POST',body:'{}'});}catch{}auth={user:null,csrf:null};setIdentity();applyNavigation();setPage('home');toast('Sessão encerrada.');}
function slugKey(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
function safeImageUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&['cdn.brawlify.com','cdn-misc.brawlify.com','cdn.brawlhub.gg'].includes(u.hostname)?u.href:null;}catch{return null;}}
function mapGameBrawler(item,stateMap=new Map()){
 const key=slugKey(item.hash||item.name),state=stateMap.get(key)||{};
 const id=Number(item.id)||null;
 return {id,key,name:item.name,releaseNumber:Number(item.releaseNumber)||(id?id-16000000:null),sortOrder:id??(Number(item.releaseNumber)?16000000+Number(item.releaseNumber):99999999),rarity:item.rarity?.name||item.rarity||null,rarityColor:item.rarity?.color||null,class:item.class?.name||null,description:item.description||'',imageUrl:safeImageUrl(item.imageUrl),imageUrl2:safeImageUrl(item.imageUrl2),imageUrl3:safeImageUrl(item.imageUrl3),modelImageUrl:id?`https://cdn.brawlify.com/brawlers/model/${id}.png`:null,starPowers:Array.isArray(item.starPowers)?item.starPowers:[],gadgets:Array.isArray(item.gadgets)?item.gadgets:[],released:item.released!==false,status:state.status||'AVAILABLE',representative:state.representative||null};
}
async function fetchLiveBrawlerCatalog(serverItems=[]){
 const response=await fetch('https://api.brawlapi.com/v1/brawlers',{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw new Error(`Catálogo público respondeu com HTTP ${response.status}.`);
 const payload=await response.json(),items=Array.isArray(payload?.list)?payload.list:[];
 if(items.length<50)throw new Error('A fonte externa retornou um catálogo incompleto.');
 const supplementResponse=await fetch('./brawlers-supplement.json',{cache:'no-store'}).catch(()=>null);
 const supplements=supplementResponse?.ok?await supplementResponse.json().catch(()=>[]):[];
 const merged=[...items.filter(item=>item?.released!==false),...(Array.isArray(supplements)?supplements:[])];
 const stateMap=new Map(serverItems.map(item=>[item.key||slugKey(item.name),item]));
 const seen=new Set();return merged.map(item=>mapGameBrawler(item,stateMap)).filter(item=>item.name&&item.key&&!seen.has(item.key)&&seen.add(item.key)).sort((x,y)=>(x.sortOrder??99999999)-(y.sortOrder??99999999)||x.name.localeCompare(y.name,'pt-BR'));
}
async function loadBrawlerCatalog(serverResult){
 const serverItems=serverResult?.items||[];
 if(serverItems.length){
  roster=serverItems.map(item=>({...item,modelImageUrl:item.modelImageUrl||(item.id?`https://cdn.brawlify.com/brawlers/model/${item.id}.png`:null)}));
  updateCatalogMeta(serverResult);
 }else{
  try{
   const response=await fetch('./brawlers.json',{cache:'no-store'});
   if(!response.ok)throw new Error('Snapshot local indisponível.');
   const local=await response.json();
   roster=Array.isArray(local)?local.map(item=>({...item,id:item.id||16000000+(item.releaseNumber||0),modelImageUrl:item.modelImageUrl||`https://cdn.brawlify.com/brawlers/model/${16000000+(item.releaseNumber||0)}.png`,imageUrl:null,imageUrl2:null,status:'AVAILABLE'})):[];
   const supplementResponse=await fetch('./brawlers-supplement.json',{cache:'no-store'}).catch(()=>null);
   const supplements=supplementResponse?.ok?await supplementResponse.json().catch(()=>[]):[];
   if(Array.isArray(supplements))roster=[...roster,...supplements.map(item=>mapGameBrawler(item))];
   updateCatalogMeta({count:roster.length,source:'local-fallback'});
  }catch(error){roster=[];updateCatalogMeta({count:0,source:'unavailable',lastSyncError:error.message});}
 }
 void (async()=>{
  try{
   const live=await fetchLiveBrawlerCatalog(serverItems);
   if(live.length<Math.max(100,serverItems.length-10))throw new Error('A fonte pública não confirmou uma lista completa; a lista local foi preservada.');
   roster=live;
   updateCatalogMeta({count:roster.length,source:'brawlapi-live',lastSuccessfulSync:new Date().toISOString(),apiConfigured:serverResult?.apiConfigured===true});
   renderBrawlers();populateBrawlerSelects();renderHeroBrawlerCast();renderHome();renderDirectory();renderRankings();renderStatistics();
  }catch(error){
   if(serverItems.length){roster=serverItems.map(item=>({...item,modelImageUrl:item.modelImageUrl||(item.id?`https://cdn.brawlify.com/brawlers/model/${item.id}.png`:null)}));updateCatalogMeta({...serverResult,source:serverResult?.source||'local-fallback',lastSyncError:error.message});}
  }
 })();
}

async function loadPublic(){
 const results=await Promise.allSettled([api('/api/brawlers'),api('/api/public/summary'),api('/api/public/members'),api('/api/public/events'),api('/api/public/announcements'),api('/api/public/settings')]);
 const catalogResult=results[0].status==='fulfilled'?results[0].value:null;
 await loadBrawlerCatalog(catalogResult);
 renderBrawlers();populateBrawlerSelects();renderHeroBrawlerCast();
 if(results[1].status==='fulfilled')summary=results[1].value;else summary={};
 if(results[2].status==='fulfilled')members=results[2].value.items||[];else members=[];
 if(results[3].status==='fulfilled')events=results[3].value.items||[];else events=[];
 if(results[4].status==='fulfilled')announcements=results[4].value.items||[];else announcements=[];
 if(results[5].status==='fulfilled')updateRecruitSettings(results[5].value);
 renderHome();renderDirectory();renderRankings();renderStatistics();renderEvents();renderAnnouncements();updateHeader();
}
function updateHeader(){const pill=$('#apiPill');api('/api/health').then(h=>{const updated=h.playerSync?.lastSyncAt||h.catalogLastSuccessfulSync;pill.classList.toggle('offline',!h.apiConfigured&&!updated);pill.querySelector('span').textContent=h.apiConfigured?'Dados de jogadores conectados':updated?`Dados atualizados ${relativeTime(updated)||''}`.trim():'Aguardando primeira sincronização';pill.title=h.apiConfigured?'A consulta oficial de jogadores está ativa.':'Mostrando os dados já sincronizados e guardados pela Star Park.';}).catch(()=>{pill.classList.add('offline');pill.querySelector('span').textContent='Servidor indisponível';});}
function renderHome(){
 const brawlerCount=roster.length||summary.brawlerCount||0;
 const represented=summary.representedBrawlers||0;
 const reserved=summary.reservedBrawlers||0;
 const available=summary.availableBrawlers??Math.max(0,brawlerCount-represented-reserved);
 $('#statMembers').textContent=fmt(summary.activeMembers||0);
 $('#statTrophies').textContent=summary.totalTrophies==null?'—':fmt(summary.totalTrophies);
 $('#statRepresented').textContent=`${fmt(represented)}/${fmt(brawlerCount)}`;
 $('#statMostUsed').textContent=summary.mostUsedBrawler?.name||'—';
 $('#brawlerTotal').textContent=fmt(brawlerCount);
 $('#representedPercent').textContent=`${brawlerCount?Math.round((represented/brawlerCount)*100):0}%`;
 $('#availableCount').textContent=plural(available,'disponível','disponíveis');
 $('#reservedCount').textContent=plural(reserved,'reservado','reservados');
 $('#activeBrawlerCount').textContent=plural(represented,'representado','representados');
 const pct=brawlerCount?Math.max(0,Math.min(100,(represented/brawlerCount)*100)):0;
 $('#brawlerDonut').style.background=`conic-gradient(#9d82ef ${pct*3.6}deg,#e8eef3 ${pct*3.6}deg)`;
 $('#updatedAt').innerHTML=summary.updatedAt?`<i></i> Troféus atualizados ${esc(dateTime(summary.updatedAt))}`:'<i></i> Aguardando primeira sincronização';
 const top=summary.topPlayers||[];
 $('#homeTopPlayers').innerHTML=top.length?`<div class="home-rank-list">${top.slice(0,5).map((m,i)=>{
   const b=roster.find(x=>x.name===m.representedBrawlerName);
   return `<article class="home-rank-row"><span class="home-rank-place">${['🥇','🥈','🥉'][i]||String(i+1).padStart(2,'0')}</span><span class="home-rank-avatar">${b?brawlerImageMarkup(b):esc(initials(m.displayName))}</span><span class="home-rank-meta"><b>${esc(m.displayName)}</b><small>${esc(m.representedBrawlerName||'Sem Brawler informado')}</small></span><strong>${fmt(m.currentTrophies)} <small>🏆</small></strong></article>`;
 }).join('')}</div>`:'<div class="empty-box"><span>♛</span><b>O pódio está esperando por vocês.</b><p>Quando os primeiros membros forem cadastrados e sincronizados, o ranking aparece aqui.</p></div>';
 const pinned=announcements.filter(a=>a.pinned);const homeNewsList=(pinned.length?pinned:announcements).slice(0,2);
 $('#homeNews').innerHTML=homeNewsList.map(newsMarkup).join('');
 $('#homeNewsPanel').hidden=!homeNewsList.length;
 const upcoming=events.filter(e=>!e.date||String(e.date)>=new Date().toISOString().slice(0,10)).slice(0,2);
 $('#homeEvents').innerHTML=upcoming.map(eventMarkup).join('');
 $('#homeEventsPanel').hidden=!upcoming.length;
 const pw=summary.playerOfWeek;
 $('#homePlayerWeek').innerHTML=pw?.member?`<article class="game-panel sp-player-week"><div class="panel-head"><div><span class="kicker">JOGADOR DA SEMANA</span><h3>${esc(pw.member.displayName)}</h3></div><span class="status-tag good">+${fmt(pw.gain)} troféus em 7 dias</span></div><p>Maior evolução registrada no histórico da House nos últimos 7 dias${pw.member.representedBrawlerName?` · representa ${esc(pw.member.representedBrawlerName)}`:''}.</p><button type="button" class="mini-action primary" data-player-profile="${esc(pw.member.id)}">VER PERFIL</button></article>`:'';
}
function renderDirectory(){
 const term=($('#directorySearch')?.value||'').trim().toLocaleLowerCase('pt-BR');
 const sort=$('#directorySort')?.value||'trophies';
 const list=members.filter(m=>`${m.displayName||''} ${m.gameNickname||''} ${m.representedBrawlerName||''} ${m.playerTag||''}`.toLocaleLowerCase('pt-BR').includes(term));
 list.sort((a,b)=>sort==='name'?String(a.displayName||'').localeCompare(String(b.displayName||''),'pt-BR'):sort==='joined'?String(b.joinedAt||'').localeCompare(String(a.joinedAt||'')):(b.currentTrophies??-1)-(a.currentTrophies??-1));
 $('#directoryCount').textContent=fmt(members.length);
 $('#directoryGrid').innerHTML=list.length?list.map(m=>{
   const b=roster.find(x=>x.name===m.representedBrawlerName);
   const [a1,a2]=brawlerColor(b?.id||m.displayName?.length||1);
   const evolution=m.currentTrophies!=null&&m.baselineTrophies!=null?m.currentTrophies-m.baselineTrophies:null;const history=(m.trophyHistory||[]).filter(point=>point.trophies!==null&&point.trophies!==undefined&&Number.isFinite(Number(point.trophies))).slice(-24);const values=history.map(point=>Number(point.trophies)),min=values.length?Math.min(...values):0,max=values.length?Math.max(...values):0,span=Math.max(1,max-min),coords=values.map((value,index)=>`${(index/(values.length-1||1)*100).toFixed(2)},${(38-(value-min)/span*30).toFixed(2)}`).join(' '),trend=history.length>=2?`<svg viewBox="0 0 100 42" role="img" aria-label="Histórico público de troféus"><polyline points="${coords}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><small>${history.length} registros públicos</small>`:'<small>Histórico público indisponível</small>';
   return `<article class="player-card" data-player-profile="${esc(m.id)}" tabindex="0" role="button" aria-label="Ver perfil de ${esc(m.displayName)}"><div class="player-card-art" style="--card-a:${a1};--card-b:${a2}">${b?brawlerImageMarkup(b,'player-card-character'):`<span class="player-card-unknown">${esc(initials(m.displayName))}</span>`}<span class="player-card-flag">MEMBRO STAR PARK</span></div><div class="player-card-body"><div class="player-card-name">${esc(m.displayName)}</div><div class="player-card-nickname">${esc(m.gameNickname||'Jogador da House')}</div><div class="player-card-brawler">${esc(m.representedBrawlerName||'Brawler não informado')}</div><div class="player-card-stats"><span><small>TROFÉUS</small><b>${fmt(m.currentTrophies)}</b></span><span><small>EVOLUÇÃO DESDE A ENTRADA</small><b>${evolution==null?'—':`${evolution>0?'+':''}${fmt(evolution)}`}</b></span></div><div class="player-card-trend">${trend}</div><div class="player-card-foot"><span>${m.playerTag?`#${esc(String(m.playerTag).replace(/^#+/,''))}`:'Tag privada'}</span><span>DESDE ${esc(dateLabel(String(m.joinedAt||'').slice(0,10)))}</span><button type="button" class="mini-action" data-share-player="${esc(m.id)}">COMPARTILHAR</button></div></div></article>`;
 }).join(''):`<div class="empty-box" style="grid-column:1/-1"><span>♟</span><b>${term?'Nenhum jogador encontrado.':'Nenhum membro público por enquanto.'}</b><p>${term?'Tente outro nome ou Brawler.':'Os jogadores aparecem após a ativação administrativa e autorização do perfil.'}</p></div>`;
}
$('#directorySearch').addEventListener('input',renderDirectory);
$('#directorySort').addEventListener('change',renderDirectory);
function updateRecruitSettings(settings){
 const isOpen=settings?.recruitmentOpen!==false;
 const message=settings?.recruitmentClosedMessage||'As inscrições estão temporariamente fechadas.';
 const status=$('#recruitStatus');
 status.classList.toggle('is-closed',!isOpen);
 status.classList.toggle('is-open',isOpen);
 status.innerHTML=`<i></i><span><b>${isOpen?'RECRUTAMENTO ABERTO':'RECRUTAMENTO FECHADO'}</b><small>${esc(isOpen?'Envie sua candidatura para análise da administração.':message)}</small></span>`;
 const form=$('#applicationForm');
 [...form.elements].forEach(control=>{if(control.name!=='privacyAcknowledged')control.disabled=!isOpen;});
 $('#submitApplication').disabled=!isOpen;
 $('#applicationFeedback').textContent=isOpen?'':message;
}

function updateCatalogMeta(meta){
 $('#navBrawlerCount').textContent=meta.count??roster.length;$('#catalogCount').textContent=meta.count??roster.length;$('#brawlerTotal').textContent=meta.count??roster.length;
 const source=meta.source||'local-fallback';
 $('#catalogSource').textContent=source==='brawlapi-live'?'Catálogo atual do jogo • BrawlAPI':source==='brawlapi-catalog'?'Catálogo sincronizado • BrawlAPI':source==='cached-brawlapi-catalog'?'Último catálogo sincronizado • BrawlAPI':source==='unavailable'?'Catálogo indisponível':'Catálogo local de contingência';
 $('#catalogSynced').textContent=meta.lastSuccessfulSync?`Última atualização: ${dateTime(meta.lastSuccessfulSync)}${meta.apiConfigured?' • API de jogadores configurada':' • consulta de jogadores independente deste catálogo'}`:meta.lastSyncError?`Não foi possível atualizar agora. ${meta.lastSyncError}`:'A lista ao vivo será carregada quando houver conexão. A API de jogadores é configurada separadamente.';
 fillCatalogFilterOptions();
}
function fillCatalogFilterOptions(){
 const rarity=$('#brawlerRarityFilter'),klass=$('#brawlerClassFilter');if(!rarity||!klass)return;
 const oldR=rarity.value,oldC=klass.value;
 const rarities=[...new Set(roster.map(b=>b.rarity).filter(Boolean))].sort((x,y)=>x.localeCompare(y,'pt-BR'));
 const classes=[...new Set(roster.map(b=>b.class).filter(Boolean))].sort((x,y)=>x.localeCompare(y,'pt-BR'));
 rarity.innerHTML='<option value="all">Todas as raridades</option>'+rarities.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
 klass.innerHTML='<option value="all">Todas as classes</option>'+classes.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
 if(rarities.includes(oldR))rarity.value=oldR;if(classes.includes(oldC))klass.value=oldC;
}
function brawlerColor(id){const colors=[['#7ed8ff','#246ac2'],['#ffcc5c','#e76a3b'],['#c29bff','#7041b6'],['#7be3b2','#249b7d'],['#ff91ad','#b83e75'],['#ffe47b','#e89a34'],['#a4e0eb','#3b7ab0']];return colors[(Number(id)||0)%colors.length];}
function brawlerStateLabel(state){return state==='RESERVED'?'RESERVADO':state==='UNAVAILABLE'?'REPRESENTADO':'DISPONÍVEL';}
function brawlerImageMarkup(b,extraClass=''){
 const hubPortrait=b.key?`https://cdn.brawlhub.gg/assets/brawler-portraits/${slugKey(b.key)}.webp`:null;
 const candidates=[b.modelImageUrl,b.imageUrl2,b.imageUrl,b.imageUrl3,hubPortrait].map(safeImageUrl).filter(Boolean);
 const unique=[...new Set(candidates)];
 if(!unique.length)return `<span class="brawler-character-fallback standalone">${esc(initials(b.name))}</span>`;
 return `<img class="brawler-character ${extraClass}" src="${esc(unique[0])}"${unique.length>1?` data-fallbacks="${esc(JSON.stringify(unique.slice(1)))}"`:''} alt="${esc(b.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span class="brawler-character-fallback" aria-hidden="true">${esc(initials(b.name))}</span>`;
}
function brawlerCard(b){
 const [c1,c2]=brawlerColor(b.id||b.releaseNumber||b.name.length),state=b.status||'AVAILABLE',rarityColor=/^#[0-9a-fA-F]{6}$/.test(b.rarityColor||'')?b.rarityColor:'#f6bd4e';
 return `<article class="brawler-card-v2" style="--card-a:${c1};--card-b:${c2};--rarity-color:${rarityColor}"><button class="brawler-card-hit" type="button" data-brawler-detail="${esc(b.key)}" aria-label="Ver detalhes de ${esc(b.name)}"><span class="brawler-card-top"><span class="brawler-rarity-chip">${esc(rarityLabel(b.rarity).toUpperCase())}</span><span class="brawler-card-number">${b.releaseNumber?`Nº ${b.releaseNumber}`:'★'}</span></span><span class="brawler-card-art">${brawlerImageMarkup(b)}<i class="brawler-art-glow"></i></span><span class="brawler-card-bottom"><span class="brawler-card-name">${esc(b.name)}</span><span class="brawler-card-class">${esc(classLabel(b.class))}</span><span class="brawler-card-state state-${state.toLowerCase()}"><i></i>${brawlerStateLabel(state)}</span></span><span class="brawler-open-label">VER PERSONAGEM ↗</span></button></article>`;
}
function renderBrawlers(){
 const term=($('#brawlerSearch')?.value||'').trim().toLocaleLowerCase('pt-BR'),stateFilter=$('#brawlerStateFilter')?.value||'all',rarity=$('#brawlerRarityFilter')?.value||'all',klass=$('#brawlerClassFilter')?.value||'all',sort=$('#brawlerSort')?.value||'id';
 let list=roster.filter(b=>`${b.name} ${b.id||''} ${b.class||''} ${b.rarity||''}`.toLocaleLowerCase('pt-BR').includes(term)&&(stateFilter==='all'||(b.status||'AVAILABLE')===stateFilter)&&(rarity==='all'||b.rarity===rarity)&&(klass==='all'||b.class===klass));
 list.sort((x,y)=>sort==='name'?x.name.localeCompare(y.name,'pt-BR'):(x.sortOrder??x.id??(16000000+(x.releaseNumber||999999)))-(y.sortOrder??y.id??(16000000+(y.releaseNumber||999999))));
 $('#brawlerGrid').innerHTML=list.length?list.map(brawlerCard).join(''):'<div class="empty-box" style="grid-column:1/-1"><span>⌕</span><b>Nenhum personagem encontrado.</b><p>Limpe algum filtro ou tente outro nome.</p></div>';
 $('#catalogShown').textContent=`${list.length} de ${roster.length} personagens`;
}
$('#brawlerSearch').addEventListener('input',renderBrawlers);$('#brawlerStateFilter').addEventListener('change',renderBrawlers);$('#brawlerSort').addEventListener('change',renderBrawlers);$('#brawlerRarityFilter').addEventListener('change',renderBrawlers);$('#brawlerClassFilter').addEventListener('change',renderBrawlers);
function renderHeroBrawlerCast(){
 const host=$('#heroBrawlerCast');if(!host||!roster.length)return;
 const preferred=['Shelly','Colt','Spike'];const chosen=preferred.map(n=>roster.find(b=>b.name.toLowerCase()===n.toLowerCase())).filter(Boolean);
 const list=(chosen.length>=3?chosen:roster.slice(0,3));
 host.innerHTML=list.slice(0,3).map((b,i)=>`<span class="hero-brawler hero-brawler-${i+1}">${brawlerImageMarkup(b)}</span>`).join('');
 if(list.length)host.closest('.hero-scene')?.classList.add('has-live-brawlers');
}
function openBrawlerDetail(key){
 const b=roster.find(x=>x.key===key);if(!b)return;
 const modal=$('#brawlerModal'),host=$('#brawlerDetailBody');const [c1,c2]=brawlerColor(b.id||b.releaseNumber||1),rarityColor=/^#[0-9a-fA-F]{6}$/.test(b.rarityColor||'')?b.rarityColor:'#f6bd4e';
 const powerUps=(arr,title)=>arr?.length?`<section class="brawler-detail-section"><h3>${title}</h3><div class="brawler-ability-grid">${arr.map(x=>`<article class="brawler-ability">${x.imageUrl?`<img src="${esc(safeImageUrl(x.imageUrl)||'')}" alt="" loading="lazy">`:''}<span><b>${esc(x.name)}</b><small>${esc(x.description||'Descrição não informada.')}</small></span></article>`).join('')}</div></section>`:'';
 host.innerHTML=`<div class="brawler-detail-layout" style="--card-a:${c1};--card-b:${c2};--rarity-color:${rarityColor}"><div class="brawler-detail-art">${brawlerImageMarkup(b,'brawler-detail-character')}<span class="brawler-rarity-chip">${esc(rarityLabel(b.rarity).toUpperCase())}</span></div><div class="brawler-detail-copy"><span class="kicker">ENCICLOPÉDIA DA ARENA</span><h2 id="brawlerModalTitle">${esc(b.name)}</h2><div class="brawler-detail-badges"><span>${esc(classLabel(b.class))}</span><span class="brawler-card-state state-${(b.status||'AVAILABLE').toLowerCase()}"><i></i>${brawlerStateLabel(b.status||'AVAILABLE')}</span></div><p>${esc(String(b.description||'Descrição deste personagem ainda não está disponível no catálogo.').replace(/x%/gi,'').replace(/\s{2,}/g,' ').trim())}</p>${b.representative?`<div class="brawler-representative">Representante da House: <b>${esc(b.representative)}</b></div>`:''}</div></div>${powerUps(b.starPowers,'PODERES DE ESTRELA')}${powerUps(b.gadgets,'ACESSÓRIOS')}<p class="brawler-source-note">Dados do catálogo do jogo. A disponibilidade para representação é controlada pela administração STAR PARK.</p>`;
 modal.hidden=false;document.body.classList.add('modal-open');$('#brawlerModalClose').focus();
}

// 6.3.0 auditoria (11/15): perfil público do jogador + cartão compartilhável.
async function openPlayerProfile(memberId){
 const modal=$('#brawlerModal'),host=$('#brawlerDetailBody');
 host.innerHTML='<div class="empty-box">Carregando perfil…</div>';modal.hidden=false;document.body.classList.add('modal-open');
 try{
  const r=await api(`/api/public/members/${encodeURIComponent(memberId)}`);const m=r.member;
  const b=roster.find(x=>x.name===m.representedBrawlerName);const [c1,c2]=brawlerColor(b?.id||m.displayName?.length||1);
  const evolution=m.currentTrophies!=null&&m.baselineTrophies!=null?m.currentTrophies-m.baselineTrophies:null;
  host.innerHTML=`<div class="brawler-detail-layout" style="--card-a:${c1};--card-b:${c2}"><div class="brawler-detail-art">${b?brawlerImageMarkup(b,'brawler-detail-character'):`<span class="player-card-unknown">${esc(initials(m.displayName))}</span>`}</div><div class="brawler-detail-copy"><span class="kicker">JOGADOR DA HOUSE</span><h2 id="brawlerModalTitle">${esc(m.displayName)}</h2><div class="brawler-detail-badges"><span>${esc(m.representedBrawlerName||'Brawler não informado')}</span><span>${fmt(m.currentTrophies)} troféus</span>${evolution==null?'':`<span>${evolution>=0?'+':''}${fmt(evolution)} desde a entrada</span>`}</div>${m.profileTitle?`<p><b>${esc(m.profileTitle)}</b></p>`:''}${m.bio?`<p>${esc(m.bio)}</p>`:''}<p>Na House desde ${esc(dateLabel(String(m.joinedAt||'').slice(0,10)))}${m.playerTag?` · #${esc(String(m.playerTag).replace(/^#+/,''))}`:''}</p><button type="button" class="btn btn-yellow" data-share-player="${esc(m.id)}">COMPARTILHAR CARTÃO</button></div></div>
  ${r.topBrawlers?.length?`<section class="brawler-detail-section"><h3>BRAWLERS PRINCIPAIS</h3><div class="admin-list compact-list">${r.topBrawlers.map(x=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(x.name)}</b><small>${fmt(x.trophies)} troféus${x.power?` · Poder ${x.power}`:''}${x.rank?` · Rank ${x.rank}`:''}</small></div></article>`).join('')}</div></section>`:''}
  ${r.recentBattles?.length?`<section class="brawler-detail-section"><h3>PARTIDAS RECENTES</h3><div class="admin-list compact-list">${r.recentBattles.map(x=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(x.brawlerName||'Batalha')} · ${esc(modeLabel(x.mode))}</b><small>${esc(x.map||'Mapa não informado')} · ${esc(resultLabel(x.result))}${x.battleTime?` · ${esc(relativeTime(x.battleTime)||dateTime(x.battleTime))}`:''}</small></div><span class="status-tag">${x.trophyChange==null?'':`${x.trophyChange>0?'+':''}${x.trophyChange} troféus`}</span></article>`).join('')}</div></section>`:''}`;
 }catch(e){host.innerHTML=`<div class="empty-box"><b>Perfil indisponível.</b><p>${esc(e.message)}</p></div>`;}
 $('#brawlerModalClose').focus();
}
function shareCardImage({title,subtitle,lines,fileName}){
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1080;const ctx=canvas.getContext('2d');
 const grad=ctx.createLinearGradient(0,0,1080,1080);grad.addColorStop(0,'#137ed1');grad.addColorStop(1,'#0b3d66');
 ctx.fillStyle=grad;ctx.fillRect(0,0,1080,1080);
 ctx.fillStyle='#ffd23f';ctx.beginPath();ctx.arc(540,300,150,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#0b3d66';ctx.font='900 120px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText('★',540,345);
 ctx.fillStyle='#ffffff';ctx.font='900 84px system-ui,sans-serif';
 const wrap=(text,y,size)=>{ctx.font=`900 ${size}px system-ui,sans-serif`;const words=String(text).split(' ');let line='',yy=y;for(const w of words){if(ctx.measureText(line+' '+w).width>920&&line){ctx.fillText(line,540,yy);yy+=size*1.15;line=w;}else line=line?line+' '+w:w;}ctx.fillText(line,540,yy);return yy;};
 let y=wrap(title,580,84);y=wrap(subtitle,y+80,46);
 ctx.font='600 42px system-ui,sans-serif';for(const line of lines){y+=64;ctx.fillText(line,540,y);}
 ctx.font='800 40px system-ui,sans-serif';ctx.fillStyle='#ffd23f';ctx.fillText('STAR PARK · A ARENA É NOSSA',540,1000);
 canvas.toBlob(async blob=>{
  if(!blob)return;const file=new File([blob],fileName,{type:'image/png'});
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'STAR PARK'});return;}catch{}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fileName;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  toast('Cartão baixado como imagem.');
 },'image/png');
}
document.addEventListener('click',e=>{
 const shareClub=e.target.closest('[data-share-club]');
 if(shareClub){const club=[...(publicClubData?.items||[]),...(clubData.items||[])].find(c=>String(c.tag)===shareClub.dataset.shareClub);
  if(club)shareCardImage({title:club.name,subtitle:'Clube da Rede Star Park',lines:[`${fmt(club.trophies)} troféus`,`${(club.members||[]).length} integrantes`],fileName:`star-park-clube-${slugKey(club.name)}.png`});return;}
 const share=e.target.closest('[data-share-player]');
 if(share){e.stopPropagation();const m=members.find(x=>x.id===share.dataset.sharePlayer)||summary.topPlayers?.find(x=>x.id===share.dataset.sharePlayer)||summary.playerOfWeek?.member;
  if(m)shareCardImage({title:m.displayName,subtitle:m.representedBrawlerName||'Jogador da House',lines:[`${fmt(m.currentTrophies)} troféus`],fileName:`star-park-${slugKey(m.displayName)}.png`});return;}
 const card=e.target.closest('[data-player-profile]');
 if(card&&!e.target.closest('button,a'))openPlayerProfile(card.dataset.playerProfile);
 else if(card&&e.target.closest('[data-player-profile]')?.tagName==='BUTTON')openPlayerProfile(card.dataset.playerProfile);
});
function closeBrawlerDetail(){const modal=$('#brawlerModal');if(modal){modal.hidden=true;document.body.classList.remove('modal-open');}}
$('#brawlerModalClose').addEventListener('click',closeBrawlerDetail);$('#brawlerModal').addEventListener('click',e=>{if(e.target===$('#brawlerModal'))closeBrawlerDetail();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeBrawlerDetail();});
document.addEventListener('click',e=>{const card=e.target.closest('[data-brawler-detail]');if(card)openBrawlerDetail(card.dataset.brawlerDetail);});
document.addEventListener('error',e=>{const img=e.target;if(!(img instanceof HTMLImageElement)||!img.classList.contains('brawler-character'))return;let candidates=[];try{candidates=JSON.parse(img.dataset.fallbacks||'[]');}catch{}if(candidates.length){img.src=candidates.shift();img.dataset.fallbacks=JSON.stringify(candidates);}else{img.classList.add('image-unavailable');img.removeAttribute('src');}},true);
function applyBrawlerCatalogFilters(){renderBrawlers();}
$('#publicCatalogRefresh').addEventListener('click',async()=>{const b=$('#publicCatalogRefresh');b.disabled=true;const old=b.textContent;b.textContent='ATUALIZANDO…';try{const server=await api('/api/brawlers').catch(()=>null);roster=[];await loadBrawlerCatalog(server);renderBrawlers();populateBrawlerSelects();renderHeroBrawlerCast();toast(`Catálogo carregado: ${roster.length} personagens.`);}catch(e){toast(e.message);}finally{b.disabled=false;b.textContent=old;}});
function populateBrawlerSelects(){const opts=roster.slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(b=>`<option value="${esc(b.key)}" ${b.status!=='AVAILABLE'?'disabled':''}>${esc(b.name)}${b.status==='RESERVED'?' — reservado':b.status==='UNAVAILABLE'?' — representado':''}</option>`).join('');['#recruitBrawler','#adminBrawlerSelect'].forEach(sel=>{const el=$(sel);if(el){const old=el.value;el.innerHTML='<option value="">Selecione um Brawler</option>'+opts;if(old)el.value=old;}});}

function normalizeRankingName(value){
 return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g,'');
}
function findRosterBrawler(value){
 const needle=normalizeRankingName(value);
 if(!needle)return null;
 return roster.find(item=>normalizeRankingName(item.name)===needle||normalizeRankingName(item.key)===needle)||null;
}

function renderRankings(){
 const query=($('#rankSearch')?.value||'').trim().toLocaleLowerCase('pt-BR');
 const pageSize=Math.max(20,Math.min(100,Number($('#rankPageSize')?.value)||20));
 let rows=[],title='',method='',kind='members';
 if(currentRank==='trophies'){
  title='Ranking de troféus';
  method='Todos os membros com perfil público aparecem. Quem ainda não tem sincronização permanece visível, sem receber zero artificial.';
  rows=members.map(member=>({...member,score:member.currentTrophies!==null&&member.currentTrophies!==undefined&&Number.isFinite(Number(member.currentTrophies))?Number(member.currentTrophies):null}));
 }else if(currentRank==='evolution'){
  title='Evolução desde a entrada';
  method='Diferença entre os troféus atuais e o marco inicial capturado na entrada. Dados incompletos ficam identificados como pendentes.';
  rows=members.map(member=>{
   const valid=member.currentTrophies!==null&&member.currentTrophies!==undefined&&member.baselineTrophies!==null&&member.baselineTrophies!==undefined&&Number.isFinite(Number(member.currentTrophies))&&Number.isFinite(Number(member.baselineTrophies));
   return {...member,score:valid?Number(member.currentTrophies)-Number(member.baselineTrophies):null};
  });
 }else{
  kind='brawlers';
  title='Brawlers mais utilizados';
  method='Contagem de participações encontradas nos Battle Logs coletados pela STAR PARK. Não representa o histórico vitalício de partidas.';
  rows=(summary.usage||[]).map(item=>({...item,score:Number(item.count)||0}));
 }

 const searchable=item=>kind==='brawlers'?String(item.name||''):`${item.displayName||''} ${item.gameNickname||''} ${item.representedBrawlerName||''}`;
 rows=rows.filter(item=>!query||searchable(item).toLocaleLowerCase('pt-BR').includes(query));
 rows.sort((a,b)=>{
  if(a.score===null&&b.score===null)return String(a.displayName||a.name||'').localeCompare(String(b.displayName||b.name||''),'pt-BR');
  if(a.score===null)return 1;
  if(b.score===null)return -1;
  return b.score-a.score||String(a.displayName||a.name||'').localeCompare(String(b.displayName||b.name||''),'pt-BR');
 });

 $('#rankTitle').textContent=title;
 $('#rankMethod').textContent=method;
 $('#rankKicker').textContent=currentRank==='usage'?'PARTIDAS OBSERVADAS':currentRank==='evolution'?'PROGRESSO INDIVIDUAL':'PONTUAÇÃO ATUAL';
 $('#rankCount').textContent=fmt(rows.length);
 $('#rankPopulation').textContent=kind==='members'?`${fmt(members.length)} membros com perfil público`:`${fmt(rows.length)} Brawlers observados`;

 const hasScore=item=>item.score!==null&&item.score!==undefined&&Number.isFinite(Number(item.score));
 const ranked=rows.filter(hasScore);
 const pending=rows.filter(item=>!hasScore(item));
 const podium=ranked.slice(0,3);
 const rest=[...ranked.slice(3),...pending];
 const pageCount=Math.max(1,Math.ceil(rest.length/pageSize));
 rankingPage=Math.max(0,Math.min(rankingPage,pageCount-1));
 const pageRows=rest.slice(rankingPage*pageSize,(rankingPage+1)*pageSize);

 const artFor=item=>{
  const b=findRosterBrawler(kind==='brawlers'?item.name:item.representedBrawlerName);
  return b?brawlerImageMarkup(b,'sp-rank-image'):`<span class="sp-rank-no-image">${esc(initials(item.displayName||item.name))}</span>`;
 };
 const scoreFor=item=>{
  if(!hasScore(item))return currentRank==='evolution'?'Marco inicial pendente':currentRank==='trophies'?'Aguardando sincronização':'Sem partidas observadas';
  if(currentRank==='usage')return `${fmt(item.score)} partidas`;
  if(currentRank==='evolution')return `${item.score>=0?'+':''}${fmt(item.score)} troféus`;
  return `${fmt(item.score)} troféus`;
 };
 const displayName=item=>item.displayName||item.name||'Sem nome';
 const detailName=item=>kind==='brawlers'?'Brawler observado':item.gameNickname||'Membro STAR PARK';

 if(!rows.length){
  $('#rankingContent').innerHTML='<div class="rank-empty"><b>Nenhum resultado encontrado.</b><p>Altere a busca ou aguarde novos dados da comunidade.</p></div>';
  $('#rankPagination').innerHTML='';
  return;
 }

 const podiumHtml=podium.length?`<section class="sp-rank-featured">
   <div class="sp-rank-featured-head"><b>TOP 3</b><span>DESTAQUES DA HOUSE</span></div>
   <div class="sp-rank-featured-grid">${podium.map((item,index)=>{
    const place=index+1;
    return `<article class="sp-rank-top-card" data-place="${place}" ${kind==='members'&&item.id?`data-player-profile="${esc(item.id)}" tabindex="0" role="button"`:kind==='brawlers'?`data-brawler-detail="${esc(findRosterBrawler(item.name)?.key||'')}"`:''}>
     <span class="sp-rank-top-label">${place}º LUGAR</span>
     <span class="sp-rank-top-number">#${String(place).padStart(2,'0')}</span>
     <span class="sp-rank-top-art">${artFor(item)}</span>
     <span class="sp-rank-top-copy"><b>${esc(displayName(item))}</b><small>${esc(kind==='brawlers'?'Brawler em destaque':item.representedBrawlerName||item.gameNickname||'Membro STAR PARK')}</small></span>
     <strong class="sp-rank-top-score">${scoreFor(item)}</strong>
    </article>`;
   }).join('')}</div>
  </section>`:'';

 const standingsHtml=pageRows.length?`<section class="sp-rank-standings">
   <div class="sp-rank-standings-head"><div><b>CLASSIFICAÇÃO</b><small>${fmt(rows.length)} resultados nesta consulta</small></div><span>${kind==='brawlers'?'BRAWLERS':'MEMBROS'}</span></div>
   <div class="sp-rank-standings-list">${pageRows.map(item=>{
    const position=hasScore(item)?ranked.indexOf(item)+1:null;
    return `<article class="sp-rank-row" ${kind==='members'&&item.id?`data-player-profile="${esc(item.id)}" tabindex="0" role="button"`:''}>
     <span class="sp-rank-row-position">${position?'#'+String(position).padStart(2,'0'):'—'}</span>
     <span class="sp-rank-row-art">${artFor(item)}</span>
     <span class="sp-rank-row-person"><b>${esc(displayName(item))}</b><small>${esc(detailName(item))}</small></span>
     <strong class="sp-rank-row-score ${hasScore(item)?'':'is-pending'}">${scoreFor(item)}</strong>
    </article>`;
   }).join('')}</div>
  </section>`:'';

 const pendingNote=pending.length?`<p class="rank-pending-note">${plural(pending.length,'membro continua','membros continuam')} na lista, mas ainda sem dados suficientes para uma posição numérica.</p>`:'';
 $('#rankingContent').innerHTML=podiumHtml+standingsHtml+pendingNote;
 $('#rankPagination').innerHTML=rest.length?`<span>Exibindo ${fmt(Math.min(rest.length,rankingPage*pageSize+1))}–${fmt(Math.min(rest.length,(rankingPage+1)*pageSize))} de ${fmt(rest.length)} fora do Top 3</span><div><button type="button" data-rank-page="${Math.max(0,rankingPage-1)}" ${rankingPage===0?'disabled':''}>ANTERIOR</button><b>PÁGINA ${rankingPage+1} / ${pageCount}</b><button type="button" data-rank-page="${Math.min(pageCount-1,rankingPage+1)}" ${rankingPage>=pageCount-1?'disabled':''}>PRÓXIMA</button></div>`:'';
}


$$('.rank-tab').forEach(b=>b.addEventListener('click',()=>{$$('.rank-tab').forEach(x=>x.classList.toggle('active',x===b));currentRank=b.dataset.rank;rankingPage=0;$('#rankSearch').value='';renderRankings();}));
$('#rankSearch').addEventListener('input',()=>{rankingPage=0;renderRankings();});
$('#rankPageSize').addEventListener('change',()=>{rankingPage=0;renderRankings();});
$('#rankPagination').addEventListener('click',event=>{const button=event.target.closest('[data-rank-page]');if(!button||button.disabled)return;rankingPage=Number(button.dataset.rankPage)||0;renderRankings();});
function renderBars(selector,rows,key){
 const el=$(selector);
 if(!el)return;
 if(!rows?.length){
  el.innerHTML='<div class="empty-box small-empty"><b>Sem dados agregados ainda.</b><p>Os gráficos aparecem quando houver perfis sincronizados.</p></div>';
  return;
 }
 const top=rows.slice(0,7);
 const max=Math.max(...top.map(x=>x[key]||0),1);
 const showBrawlerArt=selector==='#usageChart'||selector==='#trophyBrawlerChart';
 el.innerHTML=top.map(item=>{
  const value=Number(item[key])||0;
  const brawler=showBrawlerArt?findRosterBrawler(item.name):null;
  const portrait=brawler?`<span class="bar-brawler-art">${brawlerImageMarkup(brawler,'bar-brawler-image')}</span>`:'';
  return `<div class="bar-row"><span class="bar-label">${portrait}<span class="bar-label-name">${esc(item.name)}</span></span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2,(value/max)*100)}%"></div></div><strong>${fmt(value)}</strong></div>`;
 }).join('');
}

function renderStatistics(){const battle=summary.battleStats||{};const active=Number(summary.activeMembers)||0;const covered=Number(summary.profileStatsCoverage)||0;const winsCovered=Number(summary.officialVictoryProfiles)||0;$('#analyticsCoverageNote').textContent=`Perfis com dados oficiais: ${covered}/${active}. Contadores de vitórias completos: ${winsCovered}/${active}. Dados que ainda não chegaram da API são exibidos como indisponíveis, não como zero.`;$('#analyticsTotal').textContent=summary.totalTrophies==null?'—':fmt(summary.totalTrophies);$('#analyticsUsed').textContent=summary.mostUsedBrawler?.name||'—';$('#analyticsUsedDetail').textContent=summary.mostUsedBrawler?`${fmt(summary.mostUsedBrawler.count)} partidas observadas`:'Nenhuma partida capturada';$('#analyticsTrophyBrawler').textContent=summary.mostTrophyBrawler?.name||'—';$('#analyticsWins').textContent=fmt(summary.totalOfficialVictories);$('#analytics3v3').textContent=fmt(summary.total3v3Victories);$('#analyticsSoloDuo').textContent=`${fmt(summary.totalSoloVictories)} / ${fmt(summary.totalDuoVictories)}`;$('#analyticsAverage').textContent=fmt(summary.averageTrophies);$('#analyticsBrawlers').textContent=fmt(summary.totalBrawlersOwned);$('#analyticsBattles').textContent=fmt(battle.totalObserved??0);$('#analyticsHighest').textContent=fmt(summary.highestProfileTrophies);$('#analyticsXpLevel').textContent=fmt(summary.averageExperienceLevel);$('#analyticsObservedWins').textContent=fmt(battle.wins);$('#analyticsObservedLosses').textContent=fmt(battle.losses);$('#analyticsObservedDraws').textContent=fmt(battle.draws);$('#analyticsProfileCoverage').textContent=`${covered}/${active}`;renderBars('#trophyBrawlerChart',summary.trophyTotals||[],'trophies');renderBars('#usageChart',summary.usage||[],'count');renderBars('#modeChart',(battle.modes||[]).map(m=>({...m,name:modeLabel(m.name)})),'count');const rest=(Number(battle.totalObserved)||0)-((Number(battle.wins)||0)+(Number(battle.losses)||0)+(Number(battle.draws)||0));const note=$('#analyticsBattleNote');if(note)note.textContent=rest>0?`As demais ${fmt(rest)} partidas observadas não têm resultado classificável no registro coletado (ex.: posição final em Combate).`:'Vitórias, derrotas e empates somam todas as partidas observadas.';}
function eventMarkup(e){return `<article class="event-card"><div class="event-date"><strong>${esc(String(e.date||'').slice(8,10)||'—')}</strong><small>${esc(dateLabel(e.date).split(' ')[1]||'')}</small></div><div class="event-main"><b>${esc(e.title)}</b><small>${esc(e.type||'Evento')} · ${esc(e.time||'Horário a definir')}</small><p>${esc(e.description||'Sem descrição adicional.')}</p><span class="event-status">${e.limit?`${e.registrations?.length||0}/${e.limit} participantes`:'Inscrições abertas'}</span></div></article>`;}
function renderEvents(){$('#publicEventList').innerHTML=events.length?events.map(eventMarkup).join(''):'<div class="empty-box"><span>◷</span><b>Nenhum evento publicado.</b><p>Quando a administração criar uma atividade, ela aparecerá aqui.</p></div>';}
function newsMarkup(a){return `<article class="news-card"><span class="news-icon">${a.category==='Notícia'?'✦':'▤'}</span><div class="news-main"><b>${esc(a.title)}</b><small>${esc(a.category||'Comunicado')} · ${dateTime(a.createdAt)} ${a.author?`· ${esc(a.author)}`:''}</small><p>${esc(a.content)}</p></div>${a.pinned?'<span class="news-pin">FIXADO</span>':''}</article>`;}
function renderAnnouncements(){$('#publicNewsList').innerHTML=announcements.length?announcements.map(newsMarkup).join(''):'<div class="empty-box"><span>▤</span><b>O mural está silencioso.</b><p>Os comunicados oficiais aparecerão aqui.</p></div>';}
function formatPhoneField(value){
 const raw=String(value||'').trim(),hasPlus=raw.startsWith('+');let digits=raw.replace(/\D/g,'');
 let country='';
 if(hasPlus){if(digits.startsWith('55')){country='55';digits=digits.slice(2);}else return `+${digits}`;}
 else if(digits.length>11&&digits.startsWith('55')){country='55';digits=digits.slice(2);}
 if(!digits)return country?'+55':'';
 const ddd=digits.slice(0,2),rest=digits.slice(2,11);
 let formatted=`(${ddd}`;
 if(digits.length>=2)formatted+=')';
 if(rest.length){const split=rest.length>8?5:4;formatted+=` ${rest.slice(0,split)}`;if(rest.length>split)formatted+=`-${rest.slice(split,split+4)}`;}
 return `${country?'+55 ':''}${formatted}`;
}
const phoneField=$('#applicationForm [name="phone"]');
phoneField?.addEventListener('input',()=>{const formatted=formatPhoneField(phoneField.value);phoneField.value=formatted;});
phoneField?.addEventListener('blur',()=>{phoneField.value=formatPhoneField(phoneField.value);});
$('#applicationForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;if(!form.reportValidity())return;const body=Object.fromEntries(new FormData(form));body.privacyAcknowledged=form.elements.privacyAcknowledged.checked;const btn=$('#submitApplication');btn.disabled=true;setFeedback('#applicationFeedback','Enviando sua candidatura com segurança…');try{const r=await api('/api/applications',{method:'POST',body:JSON.stringify(body)});form.reset();setFeedback('#applicationFeedback',`Candidatura recebida! Protocolo ${r.applicationId.slice(0,8).toUpperCase()}. A equipe fará a análise.`);document.dispatchEvent(new CustomEvent('starpark:application-submitted',{detail:r}));toast('Candidatura enviada.');await loadPublic();}catch(err){setFeedback('#applicationFeedback',err.message,true);}finally{btn.disabled=false;}});
function updateRecruitFormState(){api('/api/public/settings').then(updateRecruitSettings).catch(()=>{});}

/* STAR_PARK_MEMBER_BRAWLER_CARDS_V1 */
let memberBrawlersCache = [];

function memberBrawlerCardMarkup(b) {
  const catalog = roster.find(x => slugKey(x.name) === slugKey(b.name));
  const image = catalog ? brawlerImageMarkup(catalog, 'member-brawler-character') :
    '<span class="member-brawler-fallback">' + esc(initials(b.name)) + '</span>';
  const rank = b.rank == null ? '—' : String(b.rank);
  const trophies = b.trophies == null ? '—' : fmt(b.trophies);
  const power = b.power == null ? '—' : String(b.power);
  const highest = b.highestTrophies == null ? '—' : fmt(b.highestTrophies);
  const rarity = rarityLabel(catalog?.rarity).toUpperCase();
  const [c1,c2] = brawlerColor(catalog?.id || b.name?.length || 1);
  const progression = Number.isFinite(Number(b.trophies)) && Number.isFinite(Number(b.highestTrophies)) &&
    Number(b.highestTrophies) > 0
    ? Math.max(0, Math.min(100, Math.round(Number(b.trophies) / Number(b.highestTrophies) * 100)))
    : null;
  const equipment = [
    Array.isArray(b.gadgets) ? b.gadgets.length : null,
    Array.isArray(b.starPowers) ? b.starPowers.length : null,
    Array.isArray(b.gears) ? b.gears.length : null
  ].filter(x => x !== null).reduce((sum,x) => sum + x, 0);
  const equipmentIcon=(item,kind,catalogItems)=>{
    const match=(catalogItems||[]).find(x=>slugKey(x.name)===slugKey(item.name||''));
    const label=(kind==='gadget'?'Acessório: ':kind==='star'?'Poder de estrela: ':'Equipamento: ')+(item.name||'disponível');
    const img=match?.imageUrl?safeImageUrl(match.imageUrl):(kind==='gear'&&item.id?`https://cdn.brawlify.com/gears/regular/${Number(item.id)}.png`:null);
    const symbol=kind==='star'?'★':'✦';
    return `<span class="member-brawler-equipment-icon is-${kind}" style="width:42px;height:42px;flex:0 0 42px" title="${esc(label)}" aria-label="${esc(label)}">${img?`<img src="${esc(img)}" alt="" width="42" height="42" style="width:100%;height:100%;object-fit:contain;display:block" loading="lazy">`:`<i>${symbol}</i>`}</span>`;
  };
  const equipmentIcons=[
    ...(b.gadgets||[]).map(x=>equipmentIcon(x,'gadget',catalog?.gadgets)),
    ...(b.starPowers||[]).map(x=>equipmentIcon(x,'star',catalog?.starPowers)),
    ...(b.gears||[]).map(x=>equipmentIcon(x,'gear',null)),
  ].join('');
  return `<article class="member-brawler-card" style="--member-card-a:${c1};--member-card-b:${c2}">
    <div class="member-brawler-art">${image}<span class="member-brawler-rarity">${esc(rarity)}</span></div>
    <div class="member-brawler-info">
      <div class="member-brawler-title"><b>${esc(b.name || 'Brawler')}</b><span>RANK ${esc(rank)}</span></div>
      <div class="member-brawler-stats">
        <span><small>TROFÉUS</small><strong>${trophies}</strong></span>
        <span><small>PODER</small><strong>${esc(power)}</strong></span>
        <span><small>RECORDE</small><strong>${highest}</strong></span>
      </div>
      ${progression === null ? '' : `<div class="member-brawler-progress"><span style="width:${progression}%"></span></div><small class="member-brawler-progress-label">${progression}% do recorde pessoal</small>`}
      <div class="member-brawler-foot"><span>${equipment ? `✦ ${plural(equipment,'melhoria informada','melhorias informadas')}` : 'Coleção oficial'}</span><span>${catalog?.class ? esc(classLabel(catalog.class)) : 'Brawl Stars'}</span></div>${equipmentIcons?`<div class="member-brawler-equipment-icons">${equipmentIcons}</div>`:''}
    </div>
  </article>`;
}

function memberBrawlerCardsMarkup(items) {
  memberBrawlersCache = Array.isArray(items) ? items.slice() : [];
  return `<section class="game-panel member-brawler-collection">
    <div class="panel-head"><div><span class="kicker">COLEÇÃO DO JOGADOR</span><h3>Meus Brawlers</h3></div><span class="count-bubble">${fmt(memberBrawlersCache.length)}</span></div>
    <div class="member-brawler-toolbar">
      <label class="search-control"><span>⌕</span><input id="memberBrawlerSearch" type="search" placeholder="Buscar Brawler..." aria-label="Buscar Brawler na coleção"></label>
      <select id="memberBrawlerSort" aria-label="Ordenar coleção">
        <option value="trophies">Mais troféus</option>
        <option value="rank">Maior rank</option>
        <option value="power">Maior poder</option>
        <option value="name">Nome A–Z</option>
      </select>
    </div>
    <div id="memberBrawlerGrid" class="member-brawler-grid">
      ${memberBrawlersCache.length ? memberBrawlersCache.slice().sort((a,b)=>(Number(b.trophies)||0)-(Number(a.trophies)||0)).map(memberBrawlerCardMarkup).join('') : '<div class="empty-box">Aguarde a primeira consulta oficial do perfil.</div>'}
    </div>
    <p class="footnote">Troféus, poder, rank e recordes são exibidos conforme os campos realmente retornados pelo perfil oficial. Campos ausentes permanecem como indisponíveis.</p>
  </section>`;
}

function renderMemberBrawlerCards() {
  const host = document.querySelector('#memberBrawlerGrid');
  if (!host) return;
  const term = (document.querySelector('#memberBrawlerSearch')?.value || '').trim().toLocaleLowerCase('pt-BR');
  const sort = document.querySelector('#memberBrawlerSort')?.value || 'trophies';
  const list = memberBrawlersCache.filter(b => String(b.name || '').toLocaleLowerCase('pt-BR').includes(term));
  list.sort((a,b) => {
    if (sort === 'name') return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
    const field = sort === 'rank' ? 'rank' : sort === 'power' ? 'power' : 'trophies';
    return (Number(b[field]) || -1) - (Number(a[field]) || -1);
  });
  host.innerHTML = list.length
    ? list.map(memberBrawlerCardMarkup).join('')
    : '<div class="empty-box" style="grid-column:1/-1">Nenhum Brawler encontrado com esse filtro.</div>';
}

document.addEventListener('input', event => {
  if (event.target?.id === 'memberBrawlerSearch') renderMemberBrawlerCards();
});
document.addEventListener('change', event => {
  if (event.target?.id === 'memberBrawlerSort') renderMemberBrawlerCards();
});

async function loadMemberPortal(){
  if(!auth.user||!userHasRole('MEMBER'))return;
 try{
  const r=await api('/api/member/me');const m=r.member;const stats=m.playerStats||{};const battle=m.battleStats||{};
  $('#memberWelcome').textContent=m.displayName;
  const evolution=m.currentTrophies!=null&&m.baselineTrophies!=null?m.currentTrophies-m.baselineTrophies:null;
  const recordTrophies=Math.max(...[stats.highestTrophies,m.currentTrophies,m.baselineTrophies,...(m.trophyHistory||[]).map(x=>x.trophies)].filter(v=>v!=null&&Number.isFinite(Number(v))).map(Number),0)||null;
  $('#memberDashboard').innerHTML=`
   <article class="member-card"><small>TROFÉUS ATUAIS</small><b>${fmt(m.currentTrophies)}</b><p>Última sincronização: ${dateTime(m.lastSyncedAt)}</p></article>
   <article class="member-card"><small>MARCO INICIAL</small><b>${m.baselineTrophies==null?'Pendente':fmt(m.baselineTrophies)}</b><p>${m.baselineCapturedAt?`Capturado em ${dateTime(m.baselineCapturedAt)}`:'Aguardando consulta oficial.'}</p></article>
   <article class="member-card"><small>EVOLUÇÃO</small><b>${evolution==null?'—':`${evolution>=0?'+':''}${fmt(evolution)}`}</b><p>Diferença desde sua entrada na House.</p></article>
   <article class="member-card"><small>RECORDE DE TROFÉUS</small><b>${fmt(recordTrophies)}</b><p>Maior marca conhecida do perfil.</p></article>
   <article class="member-card"><small>VITÓRIAS 3X3</small><b>${fmt(stats.victories3v3)}</b><p>Contador oficial do perfil.</p></article>
   <article class="member-card"><small>VITÓRIAS SOLO / DUO</small><b>${fmt(stats.victoriesSolo!=null&&stats.victoriesDuo!=null?Number(stats.victoriesSolo)+Number(stats.victoriesDuo):null)}</b><p>Solo: ${fmt(stats.victoriesSolo)} · Duo: ${fmt(stats.victoriesDuo)}</p></article>
   <article class="member-card"><small>NÍVEL DE EXPERIÊNCIA</small><b>${fmt(stats.experienceLevel)}</b><p>${fmt(stats.experiencePoints)} pontos de experiência.</p></article>
   <article class="member-card"><small>BRAWLERS DESBLOQUEADOS</small><b>${fmt(stats.brawlerCount)}</b><p>Personagens no perfil oficial.</p></article>
   <article class="member-card"><small>MAIOR TROFÉU EM UM BRAWLER</small><b>${fmt(stats.maxBrawlerTrophies)}</b><p>${esc(stats.maxBrawlerName||'Sem dado de Brawler')}</p></article>
   <article class="member-card"><small>RECORDE ROBO RUMBLE</small><b>${fmt(stats.bestRoboRumbleTime)}</b><p>Melhor tempo registrado pelo perfil.</p></article>
   <article class="member-card"><small>RECORDE CHEFÃO</small><b>${fmt(stats.bestTimeAsBigBrawler)}</b><p>Melhor registro informado pela API.</p></article>
   <article class="member-card"><small>DESAFIO DE CAMPEONATO</small><b>${stats.championshipQualified==null?'—':stats.championshipQualified?'Classificado':'Não classificado'}</b><p>Estado atual no perfil oficial.</p></article>
   <article class="member-card"><small>PARTIDAS OBSERVADAS</small><b>${fmt(battle.totalObserved||0)}</b><p>Histórico capturado pelo Star Park, sem duplicatas.</p></article>`;
  $('#memberProfileContent').innerHTML=`<div class="player-cell"><span class="player-avatar">${esc(['⭐','🏆','🎮','⚡','🌟','🚀'].includes(m.avatar)?m.avatar:initials(m.displayName))}</span><span class="player-meta"><strong>${esc(m.displayName)}</strong><small>${esc(m.gameNickname||'')}</small></span></div><p><b>Brawler representante:</b> ${esc(m.representedBrawlerName||'—')}</p><p><b>Tag:</b> ${m.playerTag?`#${esc(String(m.playerTag).replace(/^#+/,''))}`:'Oculta conforme configuração'}</p><p><b>Clube:</b> ${esc(stats.club?.name||'Sem clube informado')}${stats.club?.tag?` · #${esc(String(stats.club.tag).replace(/^#+/,''))}`:''}</p><p><b>Maior troféu individual:</b> ${fmt(stats.maxBrawlerTrophies)} · ${esc(stats.maxBrawlerName||'—')}</p><p><b>Desafio de campeonato:</b> ${stats.championshipQualified==null?'Não informado':stats.championshipQualified?'Classificado':'Não classificado'}</p><p><b>Na House desde:</b> ${dateTime(m.joinedAt)}</p><p><b>Status da sincronização:</b> ${esc(syncStatusLabel(m.apiSyncStatus))}${m.apiSyncError?` · ${esc(m.apiSyncError)}`:''}</p>`;
  const pf=$('#memberProfileForm');pf.elements.displayName.value=m.displayName||'';if(pf.elements.profileTitle)pf.elements.profileTitle.value=m.profileTitle||'';if(pf.elements.bio)pf.elements.bio.value=m.bio||'';if(pf.elements.avatar&&m.avatar&&['⭐','🏆','🎮','⚡','🌟','🚀'].includes(m.avatar))pf.elements.avatar.value=m.avatar;if(pf.elements.profileTheme)pf.elements.profileTheme.value=m.profileTheme||'blue';$('#memberProfileContent').classList.remove('sp-theme-blue','sp-theme-purple','sp-theme-gold','sp-theme-green');$('#memberProfileContent').classList.add(`sp-theme-${m.profileTheme||'blue'}`);pf.elements.public.checked=m.publicProfileSettings?.public!==false;pf.elements.showNickname.checked=m.publicProfileSettings?.showNickname!==false;pf.elements.showTag.checked=m.publicProfileSettings?.showTag===true;pf.elements.showEvolution.checked=m.publicProfileSettings?.showEvolution!==false;
  $('#memberTrophyContent').innerHTML=`
   <article class="metric-card metric-gold"><div class="metric-top"><span>TROFÉUS ATUAIS</span><b>🏆</b></div><strong>${fmt(m.currentTrophies)}</strong><small>API oficial</small></article>
   <article class="metric-card metric-purple"><div class="metric-top"><span>RECORDE</span><b>✦</b></div><strong>${fmt(recordTrophies)}</strong><small>Maior quantidade de troféus</small></article>
   <article class="metric-card metric-blue"><div class="metric-top"><span>EVOLUÇÃO</span><b>⚡</b></div><strong>${evolution==null?'—':`${evolution>=0?'+':''}${fmt(evolution)}`}</strong><small>Desde sua entrada</small></article>
   <article class="metric-card"><div class="metric-top"><span>VITÓRIAS 3X3</span><b>⚔</b></div><strong>${fmt(stats.victories3v3)}</strong><small>API oficial</small></article>
   <article class="metric-card"><div class="metric-top"><span>VITÓRIAS SOLO</span><b>◈</b></div><strong>${fmt(stats.victoriesSolo)}</strong><small>API oficial</small></article>
   <article class="metric-card"><div class="metric-top"><span>VITÓRIAS DUO</span><b>◈</b></div><strong>${fmt(stats.victoriesDuo)}</strong><small>API oficial</small></article>
   <article class="metric-card"><div class="metric-top"><span>NÍVEL</span><b>★</b></div><strong>${fmt(stats.experienceLevel)}</strong><small>${fmt(stats.experiencePoints)} XP</small></article>
   <article class="metric-card"><div class="metric-top"><span>BRAWLERS</span><b>♟</b></div><strong>${fmt(stats.brawlerCount)}</strong><small>Desbloqueados</small></article>
   <article class="metric-card"><div class="metric-top"><span>PARTIDAS OBSERVADAS</span><b>🎮</b></div><strong>${fmt(battle.totalObserved||0)}</strong><small>Desde a coleta do Star Park</small></article>
   ${memberBrawlerCardsMarkup(m.brawlers||[])}
   <div class="game-panel" style="grid-column:1/-1"><div class="panel-head"><div><span class="kicker">BATALHAS CAPTURADAS</span><h3>Últimas partidas observadas</h3></div><span class="count-bubble">${fmt((m.recentBattleHistory||[]).length)}</span></div><div class="admin-list compact-list">${(m.recentBattleHistory||[]).map(b=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(b.brawlerName)} · ${esc(modeLabel(b.mode))}</b><small>${esc(b.map||'Mapa não informado')} · ${esc(resultLabel(b.result))}${(b.battleTime||b.observedAt)?` · ${esc(relativeTime(b.battleTime||b.observedAt)||dateTime(b.battleTime||b.observedAt))}`:''}</small></div><span class="status-tag">${b.trophyChange==null?'':`${b.trophyChange>0?'+':''}${b.trophyChange} troféus`}</span></article>`).join('')||'<div class="empty-box">A API ainda não forneceu partidas para registrar.</div>'}</div><p class="footnote">A API oficial disponibiliza um Battle Log recente, não um histórico vitalício. O Star Park guarda apenas partidas que conseguiu observar após a ativação da coleta.</p></div>`;
  const eventsHtml=(r.events||[]).map(e=>`${eventMarkup(e)}${e.isRegistered?`<button class="mini-action danger" data-cancel-event="${esc(e.id)}">CANCELAR INSCRICAO</button>`:`<button class="mini-action primary" data-register-event="${esc(e.id)}">INSCREVER-SE</button>`}`).join('');
  $('#memberEventContent').innerHTML=eventsHtml||'<div class="empty-box">Nenhum evento publicado.</div>';
  $('#memberNewsContent').innerHTML=(r.announcements||[]).map(newsMarkup).join('')||'<div class="empty-box">Nenhum comunicado interno.</div>';
 }catch(e){toast(e.message);setPage('member-gate');}
}
$('#memberProfileForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body={displayName:f.elements.displayName.value,profileTitle:f.elements.profileTitle?.value||'',bio:f.elements.bio?.value||'',avatar:f.elements.avatar?.value||'',profileTheme:f.elements.profileTheme?.value||'blue',public:f.elements.public.checked,showNickname:f.elements.showNickname.checked,showTag:f.elements.showTag.checked,showEvolution:f.elements.showEvolution.checked};try{await api('/api/member/profile',{method:'POST',body:JSON.stringify(body)});setFeedback('#memberProfileFeedback','Perfil atualizado.');await loadMemberPortal();await loadPublic();}catch(err){setFeedback('#memberProfileFeedback',err.message,true);}});
$('#privacyRequestForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/member/privacy-request',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});e.currentTarget.reset();setFeedback('#privacyMemberFeedback','Solicitação registrada para análise.');}catch(err){setFeedback('#privacyMemberFeedback',err.message,true);}});
document.addEventListener('click',async e=>{const reg=e.target.closest('[data-register-event]');const cancel=e.target.closest('[data-cancel-event]');if(reg||cancel){try{await api(cancel?'/api/member/event-registration/cancel':'/api/member/event-registration',{method:'POST',body:JSON.stringify({eventId:cancel?cancel.dataset.cancelEvent:reg.dataset.registerEvent})});toast(cancel?'Inscrição cancelada.':'Inscrição registrada.');await loadMemberPortal();}catch(err){toast(err.message);}}});
async function loadAdminData(){if(!auth.user||!userHasRole('ADMIN'))return;const paths=['overview','applications','members','events','announcements','audit','users','account-requests','privacy','settings'];const results=await Promise.allSettled(paths.map(p=>api(`/api/admin/${p}`)));const val=i=>results[i].status==='fulfilled'?results[i].value:{};if(results[0].status==='rejected'){toast(results[0].reason.message);return;}admin={overview:val(0),applications:val(1).items||[],members:val(2).items||[],events:val(3).items||[],announcements:val(4).items||[],audit:val(5).items||[],users:val(6).items||[],accountRequests:val(7).items||[],privacy:val(8).items||[],settings:val(9).settings||{}};adminLoadErrors={};paths.forEach((pathName,index)=>{if(results[index].status==='rejected')adminLoadErrors[pathName]=results[index].reason?.message||'Falha ao carregar.';});adminDataLoaded=true;renderAdmin();applyRoleVisibility();updateApplicationsNav();}

async function loadClubData(silent=false){
 if(!auth.user||!userHasRole('ADMIN'))return;
 try{
  const data=await api('/api/admin/clubs');
  applyClubData(data,true);
 }catch(error){
  if(!silent)toast(error.message);
  const target=$('#clubList');
  if(target)target.innerHTML='<div class="empty-box"><b>Não foi possível carregar a Rede de Clubes.</b><p>Confira a conexão e tente atualizar novamente.</p></div>';
 }
}
function clubDataSignature(data){
  return JSON.stringify({
    items:Array.isArray(data.items)?data.items:[],
    summary:data.summary||{},
    siteMembersWithoutClub:Array.isArray(data.siteMembersWithoutClub)?data.siteMembersWithoutClub:[],
    exitHistory:Array.isArray(data.exitHistory)?data.exitHistory:[],
    sync:data.sync||{},
  });
}
function applyClubData(data,force=false){
  const normalized={
    ...data,
    items:Array.isArray(data.items)?data.items:[],
    siteMembersWithoutClub:Array.isArray(data.siteMembersWithoutClub)?data.siteMembersWithoutClub:[],
    exitHistory:Array.isArray(data.exitHistory)?data.exitHistory:[],
  };
  const signature=clubDataSignature(normalized);
  const changed=force||signature!==clubData._signature;
  clubData={...normalized,_signature:signature};
  if(changed&&currentPage==='admin-clubs')renderClubPage();
  return changed;
}

let clubSyncMonitorTimer=null;
let clubSyncPollRunning=false;
async function pollClubData(){
  if(currentPage!=='admin-clubs'||document.visibilityState!=='visible'||!auth.user||!userHasRole('ADMIN')||clubSyncPollRunning)return;
  clubSyncPollRunning=true;
  try{
    const data=await api('/api/admin/clubs');
    if(currentPage==='admin-clubs')applyClubData(data,false);
  }catch(error){
    // Uma falha temporária não apaga os dados que já estão na tela.
  }finally{
    clubSyncPollRunning=false;
  }
}
function startClubSyncMonitor(){
  if(clubSyncMonitorTimer)return;
  clubSyncMonitorTimer=setInterval(()=>{void pollClubData();},60000);
}
function stopClubSyncMonitor(){
  if(clubSyncMonitorTimer){clearInterval(clubSyncMonitorTimer);clubSyncMonitorTimer=null;}
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&currentPage==='admin-clubs')void pollClubData();
});

async function waitForClubSync(previousSyncAt,timeoutMs=180000){
  const deadline=Date.now()+timeoutMs;
  let observedInProgress=false;
  let consecutiveIdleReads=0;
  let latest=null;
  let lastReadError=null;
  while(Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,2500));
    try{
      latest=await api('/api/admin/clubs');
      lastReadError=null;
      applyClubData(latest,false);
      if(latest.sync&&latest.sync.inProgress){
        observedInProgress=true;
        consecutiveIdleReads=0;
        continue;
      }
      consecutiveIdleReads+=1;
      if(observedInProgress||latest.sync?.lastSyncAt!==previousSyncAt||consecutiveIdleReads>=3){
        applyClubData(latest,true);
        return {completed:true,data:latest};
      }
    }catch(error){
      lastReadError=error;
    }
  }
  if(latest)applyClubData(latest,true);
  return {completed:false,data:latest,error:lastReadError};
}

function clubTrendPoints(club){
 return (Array.isArray(club.trophyHistory)?club.trophyHistory:[]).filter(point=>Number.isFinite(Number(point.trophies))).map(point=>({value:Number(point.trophies),label:dateTime(point.capturedAt)}));
}
function networkClubTrendPoints(clubs){
 const events=[];
 for(const club of clubs)for(const point of (club.trophyHistory||[]))if(Number.isFinite(Number(point.trophies))&&point.capturedAt)events.push({clubId:club.id,at:point.capturedAt,value:Number(point.trophies)});
 events.sort((a,b)=>String(a.at).localeCompare(String(b.at)));
 const latest=new Map(),result=[];
 for(let i=0;i<events.length;){
  const at=events[i].at;
  while(i<events.length&&events[i].at===at){latest.set(events[i].clubId,events[i].value);i++;}
  result.push({value:[...latest.values()].reduce((sum,value)=>sum+value,0),label:dateTime(at)});
 }
 return result;
}
function lineChartMarkup(points,label){
 if(!points.length)return '<div class="sp-club-chart-empty">O gráfico aparecerá assim que a API registrar a primeira medição.</div>';
 const width=720,height=190,left=46,right=14,top=14,bottom=28,values=points.map(point=>point.value),min=Math.min(...values),max=Math.max(...values),range=Math.max(1,max-min);
 const x=i=>points.length===1?(left+width-right)/2:left+(i/(points.length-1))*(width-left-right);
 const y=value=>top+(max-value)/range*(height-top-bottom);
 const coords=points.map((point,index)=>[x(index),y(point.value)]),polyline=coords.map(pair=>pair.join(',')).join(' ');
 const last=points.at(-1),first=points[0],delta=last.value-first.value,deltaText=delta>0?'+'+fmt(delta):delta<0?'−'+fmt(Math.abs(delta)):'0';
 return `<div class="sp-club-chart-wrap"><div class="sp-club-chart-meta"><span>${esc(label)}</span><b class="${delta>0?'is-up':delta<0?'is-down':'is-flat'}">${deltaText} desde a primeira medição</b></div>
  <svg class="sp-club-line-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}: de ${fmt(first.value)} para ${fmt(last.value)} troféus">
   <line x1="${left}" y1="${top}" x2="${left}" y2="${height-bottom}" stroke="#dce7ef"/><line x1="${left}" y1="${height-bottom}" x2="${width-right}" y2="${height-bottom}" stroke="#dce7ef"/>
   <line x1="${left}" y1="${top}" x2="${width-right}" y2="${top}" stroke="#eef3f6" stroke-dasharray="4 5"/><line x1="${left}" y1="${(top+height-bottom)/2}" x2="${width-right}" y2="${(top+height-bottom)/2}" stroke="#eef3f6" stroke-dasharray="4 5"/>
   <polyline points="${polyline}" fill="none" stroke="#1686e7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
   ${coords.map((pair,index)=>`<circle cx="${pair[0]}" cy="${pair[1]}" r="${index===coords.length-1?5:3}" fill="${index===coords.length-1?'#e7b83a':'#1686e7'}"><title>${esc(points[index].label||'')} · ${fmt(points[index].value)} troféus</title></circle>`).join('')}
   <text x="4" y="${top+4}" fill="#46637c" font-size="12">${fmt(max)}</text><text x="4" y="${height-bottom}" fill="#46637c" font-size="12">${fmt(min)}</text>
   <text x="${left}" y="${height-6}" fill="#5b7488" font-size="11">${esc(first.label||'Início')}</text><text x="${width-right}" y="${height-6}" text-anchor="end" fill="#5b7488" font-size="11">${esc(last.label||'Atual')}</text>
  </svg><div class="sp-club-chart-foot"><span>Menor: ${fmt(min)}</span><span>Maior: ${fmt(max)}</span><span>${plural(points.length,'registro de variação','registros de variação')}</span></div></div>`;
}
function clubTypeLabel(value){return ({open:'Aberto',inviteOnly:'Somente convite',closed:'Fechado'}[value]||value||'Não informado');}
function clubRoleLabel(value){return ({president:'Presidente',vicePresident:'Vice-presidente',senior:'Veterano',member:'Membro'}[String(value||'').toLowerCase()]||value||'Membro');}
function renderClubPage(){
 const items=clubData.items||[],summary=clubData.summary||{},sync=clubData.sync||{};
 const stats=[['CLUBES ATIVOS',summary.clubs||0],['JOGADORES NOS CLUBES',summary.members||0],['CADASTRADOS NO STAR PARK',summary.registeredMembers||0],['NÃO CADASTRADOS',summary.unregisteredMembers||0],['MEMBROS STAR PARK FORA DOS CLUBES',summary.siteMembersWithoutClub||0],['TROFÉUS SOMADOS',summary.totalTrophies==null?'—':fmt(summary.totalTrophies)],['VAGAS DISPONÍVEIS',summary.availableSpots||0]];
 $('#clubOverview').innerHTML=stats.map(([label,value])=>`<div class="admin-kpi"><small>${esc(label)}</small><b>${value}</b></div>`).join('');
 $('#clubNetworkChart').innerHTML=lineChartMarkup(networkClubTrendPoints(items),'Evolução total de troféus da Rede de Clubes');
 $('#clubSyncStatus').textContent=sync.inProgress?'ATUALIZAÇÃO EM ANDAMENTO':sync.lastSyncAt?'ATUALIZADO EM '+dateTime(sync.lastSyncAt):'AGUARDANDO PRIMEIRA ATUALIZAÇÃO';
 $('#clubSyncNote').textContent=sync.lastError||`Atualização automática a cada ${sync.intervalMinutes||30} minutos. Última consulta: ${sync.lastSyncAt?dateTime(sync.lastSyncAt):'ainda não realizada'}.`;
 $('#clubList').innerHTML=items.length?items.map(club=>{
  const members=Array.isArray(club.members)?club.members:[],delta=club.trophyHistory?.length>1?Number(club.trophyHistory.at(-1).trophies)-Number(club.trophyHistory.at(-2).trophies):null;
  const deltaLabel=delta===null?'Aguardando variação':delta>0?'+'+fmt(delta):delta<0?'−'+fmt(Math.abs(delta)):'Sem alteração',vacancies=Math.max(0,30-members.length);
  const memberRows=sortedClubMembers(members).map((player,index)=>`<article class="sp-club-member-row"><span class="sp-club-member-initial">${index+1}º</span><span class="sp-club-member-info"><b>${esc(player.name)}</b><small>#${esc(player.tag)} · ${fmt(player.trophies)} troféus · ${esc(clubRoleLabel(player.role))}${player.nameColor?' · Cor: '+esc(player.nameColor):''}</small>
   ${player.registered?`<small>${player.starParkMember?.brawlerName?'Brawler representante: '+esc(player.starParkMember.brawlerName):''}${player.starParkMember?.contactPhone?' · Contato: '+contactMarkup('phone','club-'+player.tag,player.starParkMember.contactPhone):''}</small>`:'<span class="sp-club-unregistered">Não cadastrado no Star Park</span>'}</span></article>`).join('');
  return `<article class="sp-club-card"><header class="sp-club-card-head"><span class="sp-club-emblem">✦<small>SP</small></span><span class="sp-club-title"><b>${esc(club.name)}</b><small>#${esc(club.tag)} · ${esc(clubTypeLabel(club.type))}</small></span><span class="sp-club-trophy-total">🏆 ${fmt(club.trophies)}</span></header>
   <p class="sp-club-description">${esc(club.description||'Este clube não possui descrição cadastrada.')}</p>
   <div class="sp-club-facts"><span><b>${members.length}/30</b><small>MEMBROS</small></span><span><b>${vacancies}</b><small>VAGAS</small></span><span><b>${fmt(club.requiredTrophies)}</b><small>MÍN. DE TROFÉUS</small></span><span><b class="${delta>0?'is-up':delta<0?'is-down':'is-flat'}">${deltaLabel}</b><small>VARIAÇÃO RECENTE</small></span></div>
   <div class="sp-club-member-meter"><span style="width:${Math.min(100,members.length/30*100)}%"></span></div>
   <details class="sp-club-chart-details"><summary>EVOLUÇÃO DOS TROFÉUS</summary>${lineChartMarkup(clubTrendPoints(club),`Troféus de ${club.name}`)}</details>
   <details class="sp-club-members-details"><summary>MEMBROS DO CLUBE <em>${members.length}</em></summary><div class="sp-club-members-list">${memberRows||'<div class="sp-club-chart-empty">A API não retornou integrantes.</div>'}</div></details>
   <footer class="sp-club-card-foot"><button type="button" class="mini-action" data-share-club="${esc(club.tag)}">COMPARTILHAR CARTÃO</button><span>Última atualização: ${dateTime(club.lastSyncedAt)}</span><span>${club.lastSyncError?'Falha: '+esc(club.lastSyncError):'API sincronizada'}</span></footer></article>`;
 }).join(''):'<div class="empty-box"><b>Nenhum clube cadastrado ainda.</b><p>Adicione a tag de um clube oficial para acompanhar integrantes, troféus, vagas e histórico de saídas.</p></div>';
 const outside=clubData.siteMembersWithoutClub||[];
 $('#clubOutsideList').innerHTML=outside.length?outside.map(member=>`<div class="sp-club-simple-row"><b>${esc(member.displayName)}</b><small>#${esc(member.playerTag)} · ${esc(member.brawlerName||'Brawler não informado')} · ${fmt(member.trophies)} troféus</small></div>`).join(''):'<div class="sp-club-chart-empty">Nenhum membro ativo fora dos clubes registrados, ou ainda não há dados.</div>';
 const exits=clubData.exitHistory||[];
 $('#clubExitList').innerHTML=exits.length?exits.map(exit=>`<div class="sp-club-simple-row"><b>${esc(exit.playerName)} <small>#${esc(exit.playerTag)}</small></b><small>Saiu de ${esc(exit.clubName)} (#${esc(exit.clubTag)}) · ${dateTime(exit.leftAt)} · ${fmt(exit.trophies)} troféus · ${esc(clubRoleLabel(exit.role))}</small></div>`).join(''):'<div class="sp-club-chart-empty">Nenhuma saída detectada desde o início do monitoramento.</div>';
 $('#clubRosterExportSummary').textContent=`${plural(items.length,'clube','clubes')} · ${plural(summary.members||0,'jogador único','jogadores únicos')} · ${summary.unregisteredMembers||0} sem cadastro Star Park`;
}
function sortedClubMembers(members){
 return (Array.isArray(members)?members:[]).slice().sort((a,b)=>{
  const at=a.trophies==null?null:Number(a.trophies),bt=b.trophies==null?null:Number(b.trophies);
  if(at!==null&&bt!==null&&at!==bt)return bt-at;
  if(at===null&&bt!==null)return 1;
  if(at!==null&&bt===null)return -1;
  return String(a.name||'').localeCompare(String(b.name||''),'pt-BR');
 });
}
function renderPublicClubs(data){
 publicClubData=data;publicClubLoadedAt=Date.now();
 const items=data.items||[],summary=data.summary||{},sync=data.sync||{};
 const stats=[['CLUBES CONECTADOS',summary.clubs||0],['JOGADORES NOS CLUBES',summary.players||0],['TROFÉUS SOMADOS',summary.totalTrophies==null?'—':fmt(summary.totalTrophies)],['VAGAS DISPONÍVEIS',summary.availableSpots||0]];
 $('#publicClubOverview').innerHTML=stats.map(([label,value])=>`<div class="admin-kpi"><small>${esc(label)}</small><b>${value}</b></div>`).join('');
 const networkPoints=(data.networkHistory||[]).map(point=>({value:Number(point.trophies),label:dateTime(point.capturedAt)}));
 $('#publicClubNetworkChart').innerHTML=data.historyStatus==='ready'&&networkPoints.length>=2
  ?lineChartMarkup(networkPoints,'Evolução total de troféus da Rede de Clubes')
  :'<div class="sp-club-chart-empty">O histórico de evolução da rede ainda está em formação. Assim que houver medições suficientes, o gráfico aparece aqui — sem valores inventados.</div>';
 $('#publicClubSyncStatus').textContent=sync.inProgress?'ATUALIZAÇÃO EM ANDAMENTO':data.lastSyncedAt?'ATUALIZADO EM '+dateTime(data.lastSyncedAt):'AGUARDANDO PRIMEIRA SINCRONIZAÇÃO';
 const intervalMinutes=sync.intervalSeconds?Math.round(sync.intervalSeconds/60):30;
 $('#publicClubSyncNote').textContent=sync.lastError
  ?'Última sincronização com falha parcial: '+sync.lastError+' Exibindo os últimos dados registrados.'
  :`Sincronização automática a cada ${intervalMinutes} minutos${sync.nextRefreshAt?' · próxima prevista: '+dateTime(sync.nextRefreshAt):''}. Última sincronização: ${data.lastSyncedAt?dateTime(data.lastSyncedAt):'ainda não realizada'}.`;
 $('#publicClubList').innerHTML=items.length?items.map(club=>{
  const members=sortedClubMembers(club.members);
  const delta=club.trophyHistory?.length>1?Number(club.trophyHistory.at(-1).trophies)-Number(club.trophyHistory.at(-2).trophies):null;
  const deltaLabel=delta===null?'Aguardando variação':delta>0?'+'+fmt(delta):delta<0?'−'+fmt(Math.abs(delta)):'Sem alteração';
  const memberRows=members.map((player,index)=>`<article class="sp-club-member-row"><span class="sp-club-member-initial">${index+1}º</span><span class="sp-club-member-info"><b>${esc(player.name)}</b><small>#${esc(player.tag)} · ${fmt(player.trophies)} troféus · ${esc(clubRoleLabel(player.role))}</small></span></article>`).join('');
  return `<article class="sp-club-card"><header class="sp-club-card-head"><span class="sp-club-emblem">✦<small>SP</small></span><span class="sp-club-title"><b>${esc(club.name)}</b><small>#${esc(club.tag)} · ${esc(clubTypeLabel(club.type))}</small></span><span class="sp-club-trophy-total">🏆 ${fmt(club.trophies)}</span></header>
   <p class="sp-club-description">${esc(club.description||'Este clube não possui descrição cadastrada.')}</p>
   <div class="sp-club-facts"><span><b>${members.length}/${club.memberCapacity||30}</b><small>INTEGRANTES</small></span><span><b>${club.vacancies??Math.max(0,30-members.length)}</b><small>VAGAS</small></span><span><b>${fmt(club.requiredTrophies)}</b><small>MÍN. DE TROFÉUS</small></span><span><b class="${delta>0?'is-up':delta<0?'is-down':'is-flat'}">${deltaLabel}</b><small>VARIAÇÃO RECENTE</small></span></div>
   <div class="sp-club-member-meter"><span style="width:${Math.min(100,members.length/(club.memberCapacity||30)*100)}%"></span></div>
   <details class="sp-club-chart-details"><summary>EVOLUÇÃO DOS TROFÉUS</summary>${club.historyStatus==='ready'?lineChartMarkup(clubTrendPoints(club),`Troféus de ${club.name}`):'<div class="sp-club-chart-empty">Histórico deste clube ainda em formação.</div>'}</details>
   <details class="sp-club-members-details"><summary>INTEGRANTES DO CLUBE <em>${members.length}</em></summary><div class="sp-club-members-list">${memberRows||'<div class="sp-club-chart-empty">A API não retornou integrantes.</div>'}</div></details>
   <footer class="sp-club-card-foot"><button type="button" class="mini-action" data-share-club="${esc(club.tag)}">COMPARTILHAR CARTÃO</button><span>Última sincronização: ${dateTime(club.lastSyncedAt)}</span><span>${club.lastSyncError?'Falha: '+esc(club.lastSyncError):'API sincronizada'}</span></footer></article>`;
 }).join(''):'<div class="empty-box"><b>Nenhum clube conectado ainda.</b><p>Quando a administração conectar os clubes oficiais, eles aparecem aqui com integrantes, troféus e vagas.</p></div>';
}
async function loadPublicClubs(force=false){
 if(publicClubLoading)return;
 if(!force&&publicClubData&&Date.now()-publicClubLoadedAt<60000)return;
 publicClubLoading=true;
 try{
  const data=await api('/api/public/clubs',{cache:'default'});
  renderPublicClubs(data);
 }catch(error){
  // Falha temporária não apaga os dados que já estão na tela.
  if(publicClubData)setFeedback('#publicClubFeedback','Não foi possível atualizar agora ('+error.message+'). Exibindo os últimos dados carregados.',true);
  else{$('#publicClubList').innerHTML='<div class="empty-box"><b>Não foi possível carregar a Rede de Clubes.</b><p>Confira a conexão e toque em ATUALIZAR CLUBES.</p></div>';$('#publicClubSyncStatus').textContent='FALHA AO CARREGAR';$('#publicClubSyncNote').textContent=error.message;}
 }finally{publicClubLoading=false;}
}
function startPublicClubMonitor(){
 if(publicClubTimer)return;
 // Verificação da página de clubes: 60 s (antes o polling era de 8 s no admin).
 publicClubTimer=setInterval(()=>{if(currentPage==='clubs'&&document.visibilityState==='visible')loadPublicClubs(true);},60000);
}
function stopPublicClubMonitor(){if(publicClubTimer){clearInterval(publicClubTimer);publicClubTimer=null;}}
$('#publicClubRefresh')?.addEventListener('click',async()=>{
 const button=$('#publicClubRefresh');button.disabled=true;
 try{
  const result=await api('/api/public/clubs/refresh',{method:'POST',body:'{}'});
  renderPublicClubs(result);
  setFeedback('#publicClubFeedback',result.message||'Atualização solicitada.');
  if(result.queued||result.sync?.inProgress){
   // Acompanhamento do processo manual a cada 2,5 s, sem travar a página.
   const previousSyncAt=result.sync?.lastSyncAt||null;
   for(let attempt=0;attempt<48;attempt++){
    await new Promise(resolve=>setTimeout(resolve,2500));
    if(currentPage!=='clubs')break;
    try{
     const data=await api('/api/public/clubs',{cache:'no-store'});
     renderPublicClubs(data);
     if(!data.sync?.inProgress&&data.sync?.lastSyncAt!==previousSyncAt){setFeedback('#publicClubFeedback','Rede de Clubes atualizada.');toast('Rede de Clubes atualizada.');break;}
     if(!data.sync?.inProgress&&attempt>=3){setFeedback('#publicClubFeedback','Atualização concluída com os dados mais recentes disponíveis.');break;}
    }catch{/* mantém os dados atuais e tenta de novo */}
   }
  }
 }catch(error){setFeedback('#publicClubFeedback',error.message,true);}
 finally{button.disabled=false;}
});
function buildClubRosterExport(){
 const lines=['STAR PARK','RELAÇÃO DA REDE DE CLUBES',`Gerada em: ${dateTime(clubData.generatedAt)}`,''];
 for(const club of clubData.items||[]){
  const members=club.members||[];
  lines.push(`${club.name} · #${club.tag}`);
  lines.push(`Troféus: ${fmt(club.trophies)} · Membros: ${members.length}/30 · Vagas: ${Math.max(0,30-members.length)} · Mínimo: ${fmt(club.requiredTrophies)}`);
  lines.push(`Tipo: ${clubTypeLabel(club.type)} · Descrição: ${club.description||'Não informada'}`);
  if(!members.length)lines.push('Nenhum integrante retornado pela API.');
  members.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR')).forEach((member,index)=>{
   lines.push(`${String(index+1).padStart(2,'0')}. ${member.name||'Jogador'} · #${member.tag}`);
   lines.push(`    Troféus: ${fmt(member.trophies)} · Cargo: ${clubRoleLabel(member.role)} · Cor do nome: ${member.nameColor||'Não informada'}`);
   if(member.registered){lines.push(`    Brawler representante: ${member.starParkMember?.brawlerName||'Não informado'}`);lines.push(`    Telefone: ${member.starParkMember?.contactPhone||'Não cadastrado ou sem permissão'}`);}
   else lines.push('    Não cadastrado no Star Park');
  });
  lines.push('');
 }
 lines.push('MEMBROS ATIVOS DA STAR PARK FORA DOS CLUBES REGISTRADOS');
 const outside=clubData.siteMembersWithoutClub||[];
 if(!outside.length)lines.push('Nenhum.');
 outside.forEach((member,index)=>lines.push(`${index+1}. ${member.displayName} · #${member.playerTag} · ${member.brawlerName||'Brawler não informado'} · ${fmt(member.trophies)} troféus`));
 lines.push('','STAR PARK • RELAÇÃO INTERNA • DADOS CONSULTADOS PELA API OFICIAL');
 return lines.join('\n');
}
$('#clubForm').addEventListener('submit',async event=>{
 event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]');button.disabled=true;
 try{const result=await api('/api/admin/clubs',{method:'POST',body:JSON.stringify({tag:form.elements.tag.value})});form.reset();toast(`${result.club.name} foi adicionado à Rede de Clubes.`);await loadClubData();}
 catch(error){setFeedback('#clubFormFeedback',error.message,true);}finally{button.disabled=false;}
});
$('#clubRefresh').addEventListener('click',async()=>{
 const button=$('#clubRefresh');button.disabled=true;
 const previousSyncAt=clubData.sync?.lastSyncAt||null;
 try{
  try{
   const result=await api('/api/admin/clubs/sync',{method:'POST',body:'{}'});
   setFeedback('#clubSyncFeedback',result.message||'Atualização solicitada. Aguardando a API oficial...');
  }catch(error){
   if(!/já está em andamento/i.test(error.message))throw error;
   setFeedback('#clubSyncFeedback','Já existe uma sincronização em andamento. Aguardando a conclusão...');
  }
  const outcome=await waitForClubSync(previousSyncAt,180000);
  if(!outcome.completed){
   setFeedback('#clubSyncFeedback','A conclusão ainda não foi confirmada. O painel continuará verificando automaticamente; tente novamente mais tarde.',true);
  }else if(outcome.data?.sync?.lastError){
   setFeedback('#clubSyncFeedback','A consulta terminou com falha parcial: '+outcome.data.sync.lastError,true);
  }else{
   setFeedback('#clubSyncFeedback','Atualização concluída. A lista atual e o histórico foram recarregados.');
   toast('Rede de Clubes atualizada.');
  }
 }catch(error){
  setFeedback('#clubSyncFeedback',error.message,true);
 }finally{
  button.disabled=false;
 }
});
$('#clubRosterExport').addEventListener('click',async()=>{
 try{
  const text=buildClubRosterExport();
  if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(text);
  else{const field=document.createElement('textarea');field.value=text;field.setAttribute('readonly','');field.style.position='fixed';field.style.left='-9999px';document.body.appendChild(field);field.select();const copied=document.execCommand('copy');field.remove();if(!copied)throw new Error('O navegador não permitiu copiar automaticamente.');}
  setFeedback('#clubRosterExportFeedback','Relação da Rede de Clubes copiada.');toast('Relação dos clubes copiada.');
 }catch(error){setFeedback('#clubRosterExportFeedback',error.message,true);}
});

const OPEN_APPLICATION_STATUSES=['PENDING','IN_REVIEW','NEEDS_INFORMATION','APPROVED','AWAITING_WHATSAPP'];
function openApplicationsCount(list=admin.applications){return (list||[]).filter(a=>OPEN_APPLICATION_STATUSES.includes(a.status)&&!a.archivedAt).length;}
function updateApplicationsNav(list){
 // 6.3.0: sem candidatura pendente ou em andamento, a aba some; quando surge
 // uma nova, ela volta sozinha. O histórico continua guardado e acessível
 // pelo botão em Membros ativos — nada é excluído.
 if(!adminDataLoaded&&!list)return;
 const open=openApplicationsCount(list||admin.applications);
 const nav=$('#navAdminApplications');
 if(nav)nav.hidden=open===0;
 const badge=$('#pendingCount');if(badge)badge.textContent=open;
 if(open===0&&currentPage==='admin-applications'&&!applicationHistoryView)setPage('admin-members');
}
window.starParkApplicationsUpdated=(items)=>{if(Array.isArray(items)){admin.applications=items;updateApplicationsNav(items);}};
function applyRoleVisibility(){const owner=userHasRole('OWNER');const moderator=userHasRole('MODERATOR');$('#adminNav').querySelectorAll('.nav-item').forEach(item=>{const page=item.dataset.page;const ownerOnly=['admin-team'];const adminOnly=['admin-settings','admin-privacy','admin-api','admin-member-accounts','admin-clubs'];item.style.display=(ownerOnly.includes(page)&&!owner)||(adminOnly.includes(page)&&moderator)?'none':'';});$('#staffForm').style.display=owner?'':'none';$('#staffList').style.display=owner?'':'none';$('#staffMemberLink').style.display='';const memberSelect=$('#staffMemberSelect');if(memberSelect)memberSelect.required=$('#staffRole').value==='MEMBER';}

function renderAdmin(){const o=admin.overview||{};$('#pendingCount').textContent=openApplicationsCount();$('#applicationTotal').textContent=admin.applications.length;$('#adminMemberCount').textContent=admin.members.filter(m=>m.status==='ACTIVE').length;$('#rosterCount').textContent=admin.members.length;$('#adminOverview').innerHTML=`<button type="button" class="admin-kpi admin-kpi-link" data-go="admin-applications"><small>CANDIDATURAS EM ABERTO</small><b>${fmt(openApplicationsCount())}</b></button><button type="button" class="admin-kpi admin-kpi-link" data-go="admin-members"><small>MEMBROS ATIVOS</small><b>${fmt(o.activeMembers||0)}</b></button><div class="admin-kpi"><small>BRAWLERS RESERVADOS</small><b>${fmt(o.reservedBrawlers||0)}</b></div><div class="admin-kpi"><small>MARCOS INICIAIS PENDENTES</small><b>${fmt(o.baselinePending||0)}</b></div>${(()=>{const alerts=[];const now=Date.now();const staleApps=admin.applications.filter(a=>OPEN_APPLICATION_STATUSES.includes(a.status)&&!a.archivedAt);if(staleApps.length){const oldest=staleApps.slice().sort((a,b)=>String(a.submittedAt||a.createdAt).localeCompare(String(b.submittedAt||b.createdAt)))[0];const days=Math.max(0,Math.floor((now-Date.parse(oldest.submittedAt||oldest.createdAt||now))/86400000));alerts.push(`<button type="button" class="admin-alert admin-alert-link" data-go="admin-applications">⚠ ${plural(staleApps.length,'candidatura em aberto','candidaturas em aberto')}${days?`, a mais antiga há ${plural(days,'dia','dias')}`:''} — abrir fila</button>`);}const unsynced=admin.members.filter(m=>m.status==='ACTIVE'&&m.apiSyncStatus&&m.apiSyncStatus!=='OK');if(unsynced.length)alerts.push(`<button type="button" class="admin-alert admin-alert-link" data-go="admin-members">⚠ ${plural(unsynced.length,'membro sem sincronização atualizada','membros sem sincronização atualizada')} — ver membros</button>`);const pendingAccounts=(admin.accountRequests||[]).filter(r=>r.status==='PENDING');if(pendingAccounts.length)alerts.push(`<button type="button" class="admin-alert admin-alert-link" data-go="admin-member-accounts">⚠ ${plural(pendingAccounts.length,'pedido de conta aguardando','pedidos de conta aguardando')} — revisar</button>`);if(o.upcomingEvents)alerts.push(`<div class="admin-alert">📅 ${plural(o.upcomingEvents,'evento próximo','eventos próximos')}.</div>`);return alerts.join('')||'<div class="admin-alert">✓ Nenhuma pendência acionável agora.</div>';})()}<div class="admin-alert">🔐 Acesso atual: ${esc(roleName(auth.user.role))}. Ações são verificadas no servidor.</div>`;api('/api/public/clubs',{cache:'default'}).then(data=>{const spots=data.summary?.availableSpots||0;const host=$('#adminOverview');if(spots>0&&host&&!host.querySelector('[data-club-vacancy-alert]')){const b=document.createElement('button');b.type='button';b.className='admin-alert admin-alert-link';b.dataset.go='admin-clubs';b.setAttribute('data-club-vacancy-alert','');b.textContent=`🏟 ${plural(spots,'vaga disponível','vagas disponíveis')} nos clubes conectados — ver Rede de Clubes`;host.appendChild(b);}}).catch(()=>{});
renderApplications();renderAdminMembers();renderAdminBrawlers();renderAdminEvents();renderAdminAnnouncements();renderStaff();renderAccountRequests();renderAudit();renderPrivacy();renderApiStatus();renderSettings();populateMessageRecipients();}
function statusLabel(s){return ({PENDING:'Pendente',IN_REVIEW:'Em análise',NEEDS_INFORMATION:'Aguardando informação',APPROVED:'Aprovada',AWAITING_WHATSAPP:'Aguardando WhatsApp',ACTIVE:'Ativa',REJECTED:'Rejeitada',CANCELLED:'Cancelada'}[s]||s);}
let applicationsShowAll=false;
function renderApplications(){const term=($('#applicationSearch')?.value||'').toLowerCase();const filter=$('#applicationStatusFilter')?.value||'all';const list=admin.applications.filter(a=>(filter==='all'||a.status===filter)&&`${a.displayName} ${a.gameNickname} ${a.playerTag}`.toLowerCase().includes(term)).slice().sort((a,b)=>(OPEN_APPLICATION_STATUSES.includes(b.status)-OPEN_APPLICATION_STATUSES.includes(a.status))||String(a.submittedAt||a.createdAt||'').localeCompare(String(b.submittedAt||b.createdAt||'')));const visible=applicationsShowAll?list:list.slice(0,30);$('#applicationList').innerHTML=list.length?visible.map(a=>{let actions='';if(a.status==='PENDING')actions='<button class="mini-action primary" data-app-status="IN_REVIEW">INICIAR ANÁLISE</button>';if(a.status==='IN_REVIEW')actions='<button class="mini-action" data-app-status="NEEDS_INFORMATION">PEDIR INFO</button><button class="mini-action primary" data-app-status="APPROVED">APROVAR</button><button class="mini-action danger" data-app-status="REJECTED">REJEITAR</button>';if(a.status==='NEEDS_INFORMATION')actions='<button class="mini-action primary" data-app-status="IN_REVIEW">RETOMAR ANÁLISE</button><button class="mini-action danger" data-app-status="REJECTED">REJEITAR</button>';if(a.status==='APPROVED')actions='<button class="mini-action primary" data-app-status="AWAITING_WHATSAPP">AGUARDAR WHATSAPP</button>';if(a.status==='AWAITING_WHATSAPP')actions='<button class="mini-action primary" data-confirm-whatsapp>CONFIRMAR ENTRADA E ATIVAR</button>';const representative=roster.find(item=>String(item.id)===String(a.desiredBrawlerId)||item.key===a.desiredBrawlerKey);const representativeImage=representative?.imageUrl||representative?.imageUrl2||representative?.imageUrl3||representative?.modelImageUrl;const avatar=representativeImage?`<img src="${esc(representativeImage)}" alt="${esc(representative.name)}" loading="lazy">`:esc(initials(a.displayName));if(['REJECTED','CANCELLED'].includes(a.status))actions+='<button type="button" class="mini-action" data-archive-app="'+esc(a.id)+'">OCULTAR CANDIDATURA</button>';return `<article class="admin-row application-row" data-id="${esc(a.id)}"><span class="player-avatar application-avatar">${avatar}</span><div class="admin-row-main"><b>${esc(a.displayName)} · ${esc(a.gameNickname)}</b><small>#${esc(a.playerTag)} · ${esc(a.desiredBrawlerName)} · ${esc(a.ageRange)} · ${dateTime(a.submittedAt)}</small>${a.createdByAdmin?'<span class="application-source-admin">CANDIDATURA REGISTRADA PELA ADMINISTRAÇÃO</span>':''}<small>Consulta oficial: ${esc(syncStatusLabel(a.apiLookupStatus))} · Troféus: ${fmt(a.trophiesAtApplication)} · Clube: ${esc(String(a.clubAtApplication||'Não informado').replace(/<c[0-9a-fA-F]+>|<\/c>/g,''))}${a.phone?` · Contato: ${contactMarkup('phone',a.id,a.phone)}`:''}</small>${a.playerStatsAtApplication?`<details class="application-api-details"><summary>ESTATÍSTICAS DA API</summary><small>Vitórias 3v3: ${fmt(a.playerStatsAtApplication.victories3v3)} · Solo: ${fmt(a.playerStatsAtApplication.victoriesSolo)} · Duo: ${fmt(a.playerStatsAtApplication.victoriesDuo)} · Brawlers: ${fmt(a.playerStatsAtApplication.brawlerCount)} · Nível: ${fmt(a.playerStatsAtApplication.experienceLevel)}</small><small>Brawlers no perfil: ${(a.brawlersAtApplication||[]).slice(0,6).map(b=>`${esc(b.name)} (${fmt(b.trophies)})`).join(' · ')||'Não informado'}</small></details>`:''}<span class="status-tag ${a.status==='ACTIVE'?'good':a.status==='REJECTED'?'warn':''}">${statusLabel(a.status)}</span>${Array.isArray(a.history)&&a.history.length?`<details class="application-api-details"><summary>HISTÓRICO DA CANDIDATURA</summary>${a.history.map(entry=>`<small>${dateTime(entry.at)} · ${esc(statusLabel(entry.status))} · ${esc(entry.by||'Sistema')}${entry.reason?' — '+esc(entry.reason):''}</small>`).join('')}</details>`:''}</div><div class="admin-row-actions">${actions}</div></article>`;}).join('')+(list.length>visible.length?`<button type="button" class="btn btn-outline" id="applicationsShowAll">MOSTRAR TODAS (${fmt(list.length)})</button>`:''):'<div class="empty-box"><span>▣</span><b>Nenhuma candidatura nesta lista.</b><p>Novas inscrições públicas serão exibidas aqui.</p></div>';}
$('#applicationSearch').addEventListener('input',renderApplications);$('#applicationStatusFilter').addEventListener('change',renderApplications);
$('#applicationList').addEventListener('click',async e=>{if(e.target.closest('#applicationsShowAll')){applicationsShowAll=true;renderApplications();return;}const row=e.target.closest('.application-row');if(!row)return;const btn=e.target.closest('button');if(!btn)return;try{if(btn.hasAttribute('data-archive-app')){if(!confirm('Ocultar e arquivar esta candidatura? O registro poderá ser restaurado na área de ocultos.'))return;await api(`/api/admin/applications/${row.dataset.id}/archive`,{method:'POST',body:'{}'});}else if(btn.hasAttribute('data-confirm-whatsapp')){if(!confirm('Confirma que este candidato entrou manualmente no grupo de WhatsApp? A ativação captura o marco inicial agora.'))return;await api(`/api/admin/applications/${row.dataset.id}/confirm-whatsapp`,{method:'POST',body:'{}'});}else{const reason=btn.dataset.appStatus==='REJECTED'?prompt('Informe o motivo da rejeição (interno):')||'Decisão administrativa':'Ação administrativa';await api(`/api/admin/applications/${row.dataset.id}/transition`,{method:'POST',body:JSON.stringify({status:btn.dataset.appStatus,reason})});}toast('Candidatura atualizada.');await loadAdminData();await loadPublic();}catch(err){toast(err.message);}});
function buildMemberRosterText(items,generatedAt){
 const date=new Date(generatedAt);
 const stamp=Number.isNaN(date.getTime())?'Data não informada':new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(date);
 const groups=[
  {status:'ACTIVE',title:'MEMBROS ATIVOS'},
  {status:'SUSPENDED',title:'MEMBROS SUSPENSOS'},
  {status:'LEFT',title:'PARTICIPAÇÃO ENCERRADA'}
 ];
 const lines=['STAR PARK','RELAÇÃO OFICIAL DE MEMBROS',`Gerada em: ${stamp}`,''];
 for(const group of groups){
  const selected=items.filter(item=>item.status===group.status).slice().sort((a,b)=>String(a.displayName||'').localeCompare(String(b.displayName||''),'pt-BR'));
  lines.push(`${group.title} (${selected.length})`);
  if(!selected.length)lines.push('Nenhum membro nesta situação.');
  selected.forEach((item,index)=>{
   lines.push(`${String(index+1).padStart(2,'0')}. ${item.displayName||'Nome não informado'}`);
   lines.push(`    Brawler: ${item.brawlerName||'Não informado'}`);
   lines.push(`    Nickname Brawl Stars: ${item.gameNickname||'Ainda não sincronizado'}`);
   lines.push(`    Telefone: ${item.phone||'Telefone não cadastrado'}`);
  });
  lines.push('');
 }
 lines.push('STAR PARK • DOCUMENTO INTERNO • CONFERÊNCIA DE MEMBROS');
 return lines.join('\n');
}

async function copyMemberRosterText(value){
 if(navigator.clipboard?.writeText){
  await navigator.clipboard.writeText(value);
  return;
 }
 const field=document.createElement('textarea');
 field.value=value;
 field.setAttribute('readonly','');
 field.style.position='fixed';
 field.style.left='-9999px';
 field.style.top='0';
 document.body.appendChild(field);
 field.select();
 const copied=document.execCommand('copy');
 field.remove();
 if(!copied)throw new Error('O navegador não permitiu copiar automaticamente. Tente novamente pelo navegador.');
}

$('#copyMemberRoster')?.addEventListener('click',async event=>{
 const button=event.currentTarget;
 const summaryNode=$('#memberRosterExportSummary');
 const feedback='#memberRosterExportFeedback';
 const original=button.textContent;
 button.disabled=true;
 button.textContent='MONTANDO RELAÇÃO...';
 try{
  if(!confirmAction('A relação inclui telefones dos membros. Copie somente para uso interno da administração. Continuar?'))return;
  const result=await api('/api/admin/member-roster-export');
  const items=Array.isArray(result.items)?result.items:[];
  const counts={
   ACTIVE:items.filter(item=>item.status==='ACTIVE').length,
   SUSPENDED:items.filter(item=>item.status==='SUSPENDED').length,
   LEFT:items.filter(item=>item.status==='LEFT').length
  };
  const text=buildMemberRosterText(items,result.generatedAt);
  await copyMemberRosterText(text);
  if(summaryNode)summaryNode.textContent=`${items.length} registros • ${counts.ACTIVE} ativos • ${counts.SUSPENDED} suspensos • ${counts.LEFT} com participação encerrada`;
  setFeedback(feedback,'Relação completa copiada. A lista inclui somente membros ativos, suspensos e com participação encerrada.');
  toast('Relação de membros copiada.');
 }catch(error){
  setFeedback(feedback,error.message||'Não foi possível gerar a relação.',true);
 }finally{
  button.disabled=false;
  button.textContent=original;
 }
});

$('#adminMemberForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');const body=Object.fromEntries(new FormData(form));body.whatsappConfirmed=form.elements.whatsappConfirmed.checked;body.privacyAcknowledged=form.elements.privacyAcknowledged.checked;button.disabled=true;try{const r=await api('/api/admin/members',{method:'POST',body:JSON.stringify(body)});form.reset();setFeedback('#memberCreateFeedback',`Candidatura registrada e aprovada pela administração. Membro ativo e vinculado à candidatura. Marco inicial: ${r.member.baselineStatus==='CAPTURED'?'capturado':'pendente de captura'}.`);toast('Candidatura e membro registrados.');await loadAdminData();await loadPublic();}catch(err){setFeedback('#memberCreateFeedback',err.message,true);}finally{button.disabled=false;}});
function memberStatusLabel(status){return ({ACTIVE:'Ativo',SUSPENDED:'Suspenso',LEFT:'Participação encerrada'}[status]||status||'—');}
function renderAdminMembers(){
 const term=($('#adminMemberSearch')?.value||'').trim().toLowerCase();
 const filter=$('#adminMemberStatusFilter')?.value||'ACTIVE';
 if(adminLoadErrors.members){$('#adminMemberList').innerHTML=`<div class="empty-box"><b>Não foi possível carregar os membros.</b><p>${esc(adminLoadErrors.members)} Atualize a página para tentar de novo.</p></div>`;$('#rosterCount').textContent='—';return;}
 const list=admin.members.filter(m=>{
   if(filter!=='all'&&m.status!==filter)return false;
   if(!term)return true;
   return `${m.displayName||''} ${m.gameNickname||''} ${m.playerTag||''} ${m.representedBrawlerName||''}`.toLowerCase().includes(term);
 }).slice().sort((a,b)=>String(a.displayName||'').localeCompare(String(b.displayName||''),'pt-BR'));
 $('#rosterCount').textContent=list.length;
 $('#adminMemberList').innerHTML=list.length?list.map(m=>{
  const app=admin.applications.find(item=>item.id===m.applicationId)||admin.applications.find(item=>String(item.playerTag||'').replace(/^#/,'').toUpperCase()===String(m.playerTag||'').replace(/^#/,'').toUpperCase());
  const decision=Array.isArray(app?.history)?app.history.slice().reverse().find(entry=>['APPROVED','REJECTED','CANCELLED'].includes(entry?.status)):null;
  const tagA=String(app?.playerTag||'').replace(/^#/,'').replace(/\s+/g,'').toUpperCase(),tagM=String(m.playerTag||'').replace(/^#/,'').replace(/\s+/g,'').toUpperCase();
  const linked=app?.status==='ACTIVE'&&decision?.status==='APPROVED'&&tagA===tagM;
  const ageRange=m.ageRange||app?.ageRange||null;
  const phone=m.contactPhone||app?.phone||null;
  const facts=[
   ['Nome',m.displayName||'—'],['Nickname no jogo',m.gameNickname||'Ainda não sincronizado'],
   ['Tag',m.playerTag?'#'+m.playerTag:'—'],['Brawler representante',m.representedBrawlerName||'Não informado'],
   ['Troféus atuais',fmt(m.currentTrophies)],['Faixa etária',ageRange||'Não informada'],
   ['Telefone',phone?(revealedContacts.has('phone:'+m.id)?phone:maskPhone(phone)):'Não cadastrado ou sem permissão'],['Situação da conta',memberStatusLabel(m.status)],
   ['Marco inicial',`${fmt(m.baselineTrophies)} · ${m.baselineStatus==='CAPTURED'?'capturado':'pendente'}`],
   ['Entrada na House',m.joinedAt?dateTime(m.joinedAt):'—'],
   ['Última sincronização',m.currentTrophiesCapturedAt?dateTime(m.currentTrophiesCapturedAt):'—'],
   ['Sincronização',syncStatusLabel(m.apiSyncStatus)],
  ];
  return `<article class="admin-row sp-member-row"><span class="player-avatar">${esc(['⭐','🏆','🎮','⚡','🌟','🚀'].includes(m.avatar)?m.avatar:initials(m.displayName))}</span><div class="admin-row-main"><b>${esc(m.displayName)} · ${esc(m.gameNickname||'nickname pendente')}</b><small>#${esc(m.playerTag)} · ${esc(m.representedBrawlerName||'Brawler não informado')} · ${fmt(m.currentTrophies)} troféus</small><small>Faixa etária: ${esc(ageRange||'não informada')} · Telefone: ${contactMarkup('phone',m.id,phone)}</small><span class="status-tag ${m.status==='ACTIVE'?'good':'warn'}">${esc(memberStatusLabel(m.status))}</span>${linked?'':'<small class="rank-pending-note">Candidatura não vinculada ou aprovação não localizada.</small>'}<details class="sp-member-details"><summary>VER FICHA COMPLETA</summary><dl class="sp-member-facts">${facts.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></details></div><div class="admin-row-actions">${m.status==='ACTIVE'?`<button class="mini-action primary" data-sync-member="${esc(m.id)}">SINCRONIZAR</button><button class="mini-action" data-member-status="SUSPENDED" data-id="${esc(m.id)}">SUSPENDER</button><button class="mini-action danger" data-member-status="LEFT" data-id="${esc(m.id)}">ENCERRAR</button>`:m.status==='SUSPENDED'?`<button class="mini-action primary" data-member-status="ACTIVE" data-id="${esc(m.id)}">REATIVAR</button><button class="mini-action danger" data-member-status="LEFT" data-id="${esc(m.id)}">ENCERRAR</button>`:m.status==='LEFT'?`<button class="mini-action primary" data-member-status="ACTIVE" data-id="${esc(m.id)}">REATIVAR</button>`:''}${m.status==='ACTIVE'&&!linked?`<button type="button" class="mini-action primary" data-register-application="${esc(m.id)}">REGULARIZAR CANDIDATURA</button>`:''}<button type="button" class="mini-action" data-correct-player-tag="${esc(m.id)}">CORRIGIR TAG</button></div></article>`;
 }).join(''):`<div class="empty-box"><b>Nenhum membro nesta lista.</b><p>${filter==='ACTIVE'?'Nenhum membro ativo encontrado com esse filtro. Use o formulário para registrar uma candidatura e adicionar o jogador.':'Nenhum registro com essa situação ou busca.'}</p></div>`;
}
$('#adminMemberSearch')?.addEventListener('input',renderAdminMembers);
$('#adminMemberStatusFilter')?.addEventListener('change',renderAdminMembers);
$('#openApplicationHistory')?.addEventListener('click',()=>{applicationHistoryView=true;const filter=$('#applicationStatusFilter');if(filter)filter.value='all';renderApplications();setPage('admin-applications');});
$('#adminMemberList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{if(b.hasAttribute('data-register-application')){const ageRange=prompt('Faixa etária do jogador (digite exatamente: 12-14, 15-17, 18-24 ou 25+):');if(ageRange===null)return;const phone=prompt('Telefone do jogador com DDD (pode usar parênteses e hífen):');if(phone===null)return;if(!confirm('O jogador forneceu os dados e foi informado sobre o uso dessas informações?'))return;await api(`/api/admin/members/${b.dataset.registerApplication}/register-application`,{method:'POST',body:JSON.stringify({ageRange:ageRange.trim(),phone:phone.trim(),privacyAcknowledged:true})});toast('Candidatura aprovada e vinculada ao membro.');}else if(b.hasAttribute('data-sync-member')){await api(`/api/admin/members/${b.dataset.syncMember}/sync`,{method:'POST',body:'{}'});toast('Dados do jogador sincronizados.');}else if(b.hasAttribute('data-member-status')){const label=b.dataset.memberStatus==='SUSPENDED'?'Suspender este membro?':b.dataset.memberStatus==='LEFT'?'Encerrar a participação deste membro?':'Reativar este membro?';if(!confirmAction(label))return;const reason=prompt('Justificativa para esta alteração:')||'';if(reason.length<5)return toast('Informe uma justificativa com pelo menos 5 caracteres.');await api(`/api/admin/members/${b.dataset.id}/status`,{method:'POST',body:JSON.stringify({status:b.dataset.memberStatus,reason})});toast('Status do membro atualizado.');}else if(b.hasAttribute('data-correct-player-tag')){const nextTag=prompt('Informe a nova tag do Brawl Stars (com ou sem #):');if(nextTag===null)return;const preview=await api(`/api/player/${encodeURIComponent(nextTag.replace(/^#/,'').replace(/\s+/g,'').toUpperCase())}`);const found=preview.player||{};if(!found.name)throw new Error('A API não encontrou um jogador para esta tag.');const confirmed=prompt(`A API encontrou: ${found.name}. Digite o nickname exatamente como aparece no jogo para confirmar:`);if(confirmed===null)return;if(confirmed.trim().toLocaleLowerCase('pt-BR')!==String(found.name).trim().toLocaleLowerCase('pt-BR'))throw new Error('O nickname de confirmação não corresponde ao perfil encontrado.');const reason=prompt('Justificativa da correção (mínimo 5 caracteres):')||'';if(reason.trim().length<5)return toast('Informe uma justificativa com pelo menos 5 caracteres.');await api(`/api/admin/members/${b.dataset.correctPlayerTag}/player-tag`,{method:'POST',body:JSON.stringify({playerTag:nextTag,confirmNickname:confirmed,reason})});toast('Tag corrigida. O perfil foi sincronizado sem misturar o histórico da conta anterior.');}await loadAdminData();await loadPublic();}catch(err){toast(err.message);}});

function renderAdminBrawlers(){const counts={AVAILABLE:roster.filter(b=>b.status==='AVAILABLE').length,RESERVED:roster.filter(b=>b.status==='RESERVED').length,UNAVAILABLE:roster.filter(b=>b.status==='UNAVAILABLE').length};$('#adminBrawlerSummary').innerHTML=`<article class="metric-card metric-blue"><div class="metric-top"><span>DISPONÍVEIS</span><b>✦</b></div><strong>${counts.AVAILABLE}</strong><small>Prontos para reserva</small></article><article class="metric-card metric-gold"><div class="metric-top"><span>RESERVADOS</span><b>⌛</b></div><strong>${counts.RESERVED}</strong><small>Candidaturas ativas</small></article><article class="metric-card metric-purple"><div class="metric-top"><span>REPRESENTADOS</span><b>♟</b></div><strong>${counts.UNAVAILABLE}</strong><small>Membros ativos</small></article>`;$('#adminBrawlerList').innerHTML=roster.map(b=>`<article class="admin-row"><span class="player-avatar">${brawlerImageMarkup(b)}</span><div class="admin-row-main"><b>${esc(b.name)}</b><small>${b.releaseNumber?`Brawler nº ${b.releaseNumber}`:'Número não informado'} · ${esc(rarityLabel(b.rarity))} · ${esc(classLabel(b.class))}</small></div><span class="status-tag ${b.status==='AVAILABLE'?'good':b.status==='RESERVED'?'warn':''}">${b.status==='AVAILABLE'?'Disponível':b.status==='RESERVED'?'Reservado':'Representado'}</span></article>`).join('');}
$('#adminEventForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body=Object.fromEntries(new FormData(f));const eventId=body.eventId;try{await api(eventId?`/api/admin/events/${eventId}`:'/api/admin/events',{method:eventId?'PUT':'POST',body:JSON.stringify(body)});f.reset();f.querySelector('.kicker').textContent='NOVO EVENTO';f.querySelector('h3').textContent='Criar atividade';f.querySelector('button[type=submit]').textContent='PUBLICAR EVENTO';setFeedback('#eventAdminFeedback',eventId?'Evento atualizado.':'Evento criado.');await loadAdminData();await loadPublic();}catch(err){setFeedback('#eventAdminFeedback',err.message,true);}});
function renderAdminEvents(){$('#adminEventList').innerHTML=admin.events.length?admin.events.map(e=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(e.title)}</b><small>${dateLabel(e.date)} · ${esc(e.type)} · ${e.status==='PUBLISHED'?'Publicado':'Rascunho'} · ${plural(e.registrations?.length||0,'inscrito','inscritos')}</small></div><div class="admin-row-actions"><button class="mini-action" data-edit-event="${esc(e.id)}">EDITAR</button><button class="mini-action danger" data-delete-event="${esc(e.id)}">REMOVER</button></div></article>`).join(''):'<div class="empty-box"><b>Nenhum evento criado.</b></div>'; }
$('#adminEventList').addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-event]');if(edit){const item=admin.events.find(x=>x.id===edit.dataset.editEvent);if(!item)return;const f=$('#adminEventForm');f.elements.eventId.value=item.id;f.elements.title.value=item.title;f.elements.type.value=item.type;f.elements.date.value=item.date;f.elements.time.value=item.time||'';f.elements.limit.value=item.limit||'';f.elements.status.value=item.status;f.elements.description.value=item.description||'';f.querySelector('.kicker').textContent='EDITAR EVENTO';f.querySelector('h3').textContent='Atualizar atividade';f.querySelector('button[type=submit]').textContent='SALVAR ALTERAÇÕES';f.scrollIntoView({behavior:'smooth',block:'center'});return;}const b=e.target.closest('[data-delete-event]');if(!b||!confirm('Remover este evento?'))return;try{await api(`/api/admin/events/${b.dataset.deleteEvent}`,{method:'DELETE'});await loadAdminData();await loadPublic();}catch(err){toast(err.message);}});
$('#adminAnnouncementForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body=Object.fromEntries(new FormData(f));const announcementId=body.announcementId;body.pinned=f.elements.pinned.checked;try{await api(announcementId?`/api/admin/announcements/${announcementId}`:'/api/admin/announcements',{method:announcementId?'PUT':'POST',body:JSON.stringify(body)});f.reset();f.querySelector('.kicker').textContent='NOVO COMUNICADO';f.querySelector('h3').textContent='Publicar notícia';f.querySelector('button[type=submit]').textContent='PUBLICAR COMUNICADO';setFeedback('#announcementAdminFeedback',announcementId?'Comunicado atualizado.':'Comunicado publicado.');await loadAdminData();await loadPublic();}catch(err){setFeedback('#announcementAdminFeedback',err.message,true);}});
function renderAdminAnnouncements(){$('#adminAnnouncementList').innerHTML=admin.announcements.length?admin.announcements.map(a=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(a.title)}</b><small>${a.visibility==='PUBLIC'?'Público':'Interno'} · ${esc(a.category)} · ${dateTime(a.createdAt)} · ${a.status==='PUBLISHED'?'Publicado':'Arquivado'}</small></div><div class="admin-row-actions">${a.status==='PUBLISHED'?`<button class="mini-action" data-edit-announcement="${esc(a.id)}">EDITAR</button><button class="mini-action" data-archive-announcement="${esc(a.id)}">ARQUIVAR</button>`:''}<button class="mini-action danger" data-delete-announcement="${esc(a.id)}">REMOVER</button></div></article>`).join(''):'<div class="empty-box"><b>Nenhum comunicado criado.</b></div>'; }
$('#adminAnnouncementList').addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-announcement]');if(edit){const item=admin.announcements.find(x=>x.id===edit.dataset.editAnnouncement);if(!item)return;const f=$('#adminAnnouncementForm');f.elements.announcementId.value=item.id;f.elements.title.value=item.title;f.elements.visibility.value=item.visibility;f.elements.category.value=item.category;f.elements.content.value=item.content;f.elements.pinned.checked=item.pinned===true;f.querySelector('.kicker').textContent='EDITAR COMUNICADO';f.querySelector('h3').textContent='Atualizar notícia';f.querySelector('button[type=submit]').textContent='SALVAR ALTERAÇÕES';f.scrollIntoView({behavior:'smooth',block:'center'});return;}const archive=e.target.closest('[data-archive-announcement]');if(archive){if(!confirm('Arquivar este comunicado? Ele deixará de aparecer no mural público.'))return;try{await api(`/api/admin/announcements/${archive.dataset.archiveAnnouncement}/archive`,{method:'POST',body:'{}'});await loadAdminData();await loadPublic();}catch(err){toast(err.message);}return;}const b=e.target.closest('[data-delete-announcement]');if(!b||!confirm('Remover este comunicado permanentemente?'))return;try{await api(`/api/admin/announcements/${b.dataset.deleteAnnouncement}`,{method:'DELETE'});await loadAdminData();await loadPublic();}catch(err){toast(err.message);}});
function renderStaff(){
const select=$('#staffMemberSelect');
if(select){const old=select.value;select.innerHTML='<option value="">Selecione um membro ativo</option>'+admin.members.filter(m=>m.status==='ACTIVE').map(m=>`<option value="${esc(m.id)}">${esc(m.displayName)} · ${esc(m.playerTag)}</option>`).join('');if(old)select.value=old;}
const owner=userHasRole('OWNER');
$('#staffList').innerHTML=admin.users.length?admin.users.map(u=>{
 const roles=(Array.isArray(u.roles)?u.roles:[u.role]).filter(Boolean);
 const roleLabel=roles.map(r=>roleName(r)).join(' + ')||'Sem cargo';
 const ownerAccount=u.role==='OWNER'||roles.includes('OWNER');
 const adminAccount=u.role==='ADMIN'||roles.includes('ADMIN');
 const isSelf=u.id===auth.user?.id;
 let actions='';
 if(owner&&!ownerAccount&&!isSelf){
  if(u.disabled){actions=`<button type="button" class="mini-action primary" data-user-action="reactivate" data-user-id="${esc(u.id)}">REATIVAR ACESSO</button>`;}
  else{
   actions=adminAccount?`<button type="button" class="mini-action danger" data-user-action="remove-admin" data-user-id="${esc(u.id)}">REMOVER ADMIN</button>`:`<button type="button" class="mini-action primary" data-user-action="make-admin" data-user-id="${esc(u.id)}">PROMOVER A ADMIN</button>`;
   actions+=`<button type="button" class="mini-action danger" data-user-action="suspend" data-user-id="${esc(u.id)}">BLOQUEAR CONTA</button>`;
  }
 }
 const statusClass=u.disabled?'warn':'good';
 const statusText=u.disabled?'BLOQUEADA':'ATIVA';
 return `<article class="admin-row"><span class="player-avatar">${esc(initials(u.name))}</span><div class="admin-row-main"><b>${esc(u.name||u.username||'Conta sem nome')}</b><small>@${esc(u.username||'sem-usuário')} · ${esc(roleLabel)}${u.memberId?' · Membro vinculado':''}</small><span class="status-tag ${statusClass}">${statusText}</span></div><div class="admin-row-actions">${actions}</div></article>`;
}).join(''):'<div class="empty-box"><b>Nenhuma conta adicional.</b></div>';
}

// STAR_PARK_OWNER_ACCOUNT_CONTROLS_V1
$('#staffList').addEventListener('click',async e=>{
 const button=e.target.closest('[data-user-action]');
 if(!button||!userHasRole('OWNER'))return;
 const target=admin.users.find(item=>item.id===button.dataset.userId);
 if(!target)return;
 const action=button.dataset.userAction;
 const reason=prompt('Informe a justificativa desta alteração (mínimo 5 caracteres):')||'';
 if(reason.trim().length<5){toast('A justificativa precisa ter pelo menos 5 caracteres.');return;}
 const labels={suspend:'Bloquear esta conta e encerrar suas sessões?',reactivate:'Reativar esta conta? O usuário precisará entrar novamente.', 'remove-admin':'Remover o cargo ADMIN desta conta?', 'make-admin':'Conceder o cargo ADMIN a esta conta?'};
 if(!confirm(`${labels[action]||'Confirmar alteração?'}\n\nConta: ${target.name||target.username||target.email}\nJustificativa: ${reason}`))return;
 const endpoint=action==='remove-admin'||action==='make-admin'?'role':action;
 const body={reason};
 if(action==='remove-admin')body.role='REMOVE_ADMIN';
 if(action==='make-admin')body.role='ADMIN';
 button.disabled=true;
 try{
  await api(`/api/admin/users/${encodeURIComponent(target.id)}/${endpoint}`,{method:'POST',body:JSON.stringify(body)});
  toast(action==='suspend'?'Conta bloqueada e sessões encerradas.':action==='reactivate'?'Conta reativada.':action==='remove-admin'?'Cargo ADMIN removido.':'Cargo ADMIN concedido.');
  await loadAdminData();
 }catch(error){toast(error.message);button.disabled=false;}
});

function renderAccountRequests(){
 const term=($('#accountRequestSearch')?.value||'').toLowerCase();const list=(admin.accountRequests||[]).filter(r=>!term||`${r.displayName} ${r.username} ${r.playerTag}`.toLowerCase().includes(term)).slice().sort((a,b)=>(b.status==='PENDING')-(a.status==='PENDING')||String(a.createdAt||'').localeCompare(String(b.createdAt||'')));const pending=(admin.accountRequests||[]).filter(r=>r.status==='PENDING');
 $('#pendingAccountCount').textContent=pending.length;$('#accountRequestTotal').textContent=list.length;$('#accountRequestPending').textContent=pending.length;
 $('#accountRequestList').innerHTML=list.length?list.map(r=>`<article class="admin-row"><span class="player-avatar">${esc(initials(r.displayName))}</span><div class="admin-row-main"><b>${esc(r.displayName)} · @${esc(r.username||'usuário pendente')}</b><small>Tag #${esc(r.playerTag)} · Pedido em ${dateTime(r.createdAt)}</small><span class="status-tag ${r.status==='APPROVED'?'good':r.status==='PENDING'?'warn':''}">${esc(r.status==='PENDING'?'AGUARDANDO':r.status==='APPROVED'?'APROVADA':'REJEITADA')}</span>${r.reviewReason?`<small>Motivo: ${esc(r.reviewReason)}</small>`:''}</div><div class="admin-row-actions">${r.status==='PENDING'?`<button class="mini-action primary" data-approve-account="${esc(r.id)}">APROVAR E LIBERAR</button><button class="mini-action danger" data-reject-account="${esc(r.id)}">REJEITAR</button>`:''}</div></article>`).join(''):'<div class="empty-box"><b>Nenhum pedido de primeiro acesso.</b><p>Quando um membro solicitar conta, o pedido aparecerá aqui para aprovação.</p></div>';
}
$('#accountRequestList').addEventListener('click',async e=>{
 const approve=e.target.closest('[data-approve-account]');const reject=e.target.closest('[data-reject-account]');if(!approve&&!reject)return;
 try{
  if(approve){if(!confirm('Aprovar este pedido e criar a conta de membro vinculada à tag ativa?'))return;await api(`/api/admin/account-requests/${approve.dataset.approveAccount}/approve`,{method:'POST',body:'{}'});toast('Conta aprovada e liberada.');}
  if(reject){const reason=prompt('Motivo da rejeição (opcional):')||'';await api(`/api/admin/account-requests/${reject.dataset.rejectAccount}/reject`,{method:'POST',body:JSON.stringify({reason})});toast('Pedido rejeitado.');}
  await loadAdminData();
 }catch(error){toast(error.message);}
});
$('#staffRole').addEventListener('change',()=>{const memberSelect=$('#staffMemberSelect');if(memberSelect)memberSelect.required=$('#staffRole').value==='MEMBER';$('#staffMemberLink').style.display='';});$('#staffForm').addEventListener('submit',async e=>{e.preventDefault();try{const body=Object.fromEntries(new FormData(e.currentTarget));await api('/api/admin/users',{method:'POST',body:JSON.stringify(body)});e.currentTarget.reset();setFeedback('#staffFeedback','Conta criada com sucesso.');await loadAdminData();}catch(err){setFeedback('#staffFeedback',err.message,true);}});
function renderAudit(){const term=($('#auditSearch')?.value||'').toLowerCase();const list=(admin.audit||[]).filter(a=>!term||`${a.action} ${a.actorName} ${a.detail}`.toLowerCase().includes(term)).slice().sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));$('#auditList').innerHTML=list.length?list.map(a=>`<article class="admin-row"><span class="news-icon">◈</span><div class="admin-row-main"><b>${esc(a.action)}</b><small>${esc(a.actorName)} · ${esc(roleName(a.role))} · ${dateTime(a.at)}</small><small>${esc(String(a.detail||'').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,m=>maskEmail(m)))}</small></div></article>`).join(''):'<div class="empty-box"><b>Nenhuma ação registrada.</b></div>';}
$('#auditSearch')?.addEventListener('input',renderAudit);$('#accountRequestSearch')?.addEventListener('input',renderAccountRequests);
function renderPrivacy(){const term=($('#privacySearch')?.value||'').toLowerCase();const typeLabel=t=>({ACCESS:'Acesso aos dados',CORRECTION:'Correção de dados',DELETION:'Exclusão de dados',EXPORT:'Exportação',ANONYMIZE:'Anonimização'}[String(t||'').toUpperCase()]||t);const list=(admin.privacy||[]).filter(p=>!term||`${typeLabel(p.type)} ${p.details}`.toLowerCase().includes(term)).slice().sort((a,b)=>(b.status==='OPEN')-(a.status==='OPEN')||String(a.createdAt||'').localeCompare(String(b.createdAt||'')));$('#privacyAdminList').innerHTML=list.length?list.map(p=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(typeLabel(p.type))} · ${p.status==='OPEN'?'Aberta':'Analisada'}</b><small>${dateTime(p.createdAt)} · ${esc(p.details)}</small></div><div class="admin-row-actions">${p.status==='OPEN'?`<button class="mini-action primary" data-resolve-privacy="${esc(p.id)}">MARCAR ANALISADA</button>`:''}</div></article>`).join(''):'<div class="empty-box"><b>Nenhuma solicitação de privacidade.</b></div>';}
$('#privacySearch')?.addEventListener('input',renderPrivacy);
$('#privacyAdminList').addEventListener('click',async e=>{const b=e.target.closest('[data-resolve-privacy]');if(!b)return;try{await api('/api/admin/privacy/resolve',{method:'POST',body:JSON.stringify({id:b.dataset.resolvePrivacy})});await loadAdminData();}catch(err){toast(err.message);}});
function renderApiStatus(){api('/api/health').then(h=>{const p=h.playerSync||{};$('#apiAdminStatus').innerHTML=[['API SUPERCELL (JOGADORES)',h.apiConfigured?'Conectada':(p.lastSyncAt?'Dados guardados · consulta pausada':'Aguardando configuração')],['ATUALIZAÇÃO DOS JOGADORES',`${p.intervalSeconds||300} segundos`],['ESPAÇAMENTO ENTRE CHAMADAS',`${p.minRequestIntervalMs||300} ms`],['ÚLTIMO CICLO DE JOGADORES',dateTime(p.lastSyncAt)],['PERFIS ATIVOS',fmt(p.activeMembers||0)],['PERFIS ATUALIZADOS',fmt(p.updatedMembers||0)],['PERFIS PARCIAIS',fmt(p.partialMembers||0)],['PERFIS COM FALHA / DESATUALIZADOS',fmt(p.staleMembers||0)],['CATÁLOGO VISUAL',`${h.catalogCount??h.brawlerCount??roster.length} Brawlers`],['FONTE DO CATÁLOGO',h.catalogSource||'—'],['ÚLTIMA ATUALIZAÇÃO DO CATÁLOGO',dateTime(h.catalogLastSuccessfulSync)],['DURAÇÃO DO ÚLTIMO CICLO',p.durationMs==null?'—':`${(p.durationMs/1000).toFixed(1)} s`]].map(x=>`<div class="api-stat"><small>${esc(x[0])}</small><b>${esc(x[1])}</b></div>`).join('');const parts=[];if(!h.apiConfigured)parts.push(p.lastSyncAt?'A consulta oficial está pausada; o site mostra os dados já sincronizados e guardados. Para retomar, o responsável deve configurar a chave da API no painel do servidor.':'A chave da API oficial ainda não foi configurada pelo responsável no painel do servidor.');if(p.lastError)parts.push(`Último ciclo: ${p.lastError}`);if(p.apiCooldownUntil)parts.push(`Pausa da API até ${dateTime(p.apiCooldownUntil)}.`);parts.push(`Perfis consultados em ciclo de ${p.intervalSeconds||300} segundos; o servidor distribui as chamadas e pausa ao receber limite 429.`);parts.push(`Catálogo visual independente da chave Supercell: atualização a cada ${h.catalogAutomaticSyncHours||6} horas.`);$('#apiAdminFeedback').textContent=parts.join(' ');}).catch(e=>$('#apiAdminStatus').textContent=e.message);}
function renderSettings(){const f=$('#settingsForm'),s=admin.settings;f.elements.recruitmentOpen.checked=s.recruitmentOpen!==false;f.elements.showNickname.checked=s.showNickname!==false;f.elements.showTag.checked=s.showTag===true;f.elements.showEvolution.checked=s.showEvolution!==false;f.elements.reservationHours.value=s.reservationHours||72;}
$('#settingsForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body={recruitmentOpen:f.elements.recruitmentOpen.checked,showNickname:f.elements.showNickname.checked,showTag:f.elements.showTag.checked,showEvolution:f.elements.showEvolution.checked,reservationHours:Number(f.elements.reservationHours.value)};try{await api('/api/admin/settings',{method:'POST',body:JSON.stringify(body)});setFeedback('#settingsFeedback','Configurações salvas.');await loadPublic();await loadAdminData();}catch(err){setFeedback('#settingsFeedback',err.message,true);}});
function populateMessageRecipients(){const sel=$('#messageRecipient');const previous=sel.value;const candidates=admin.applications.map(a=>({id:a.id,name:`${a.displayName} · ${a.playerTag}`,phone:a.phone,kind:'application',data:a}));const players=admin.members.map(m=>({id:m.id,name:`${m.displayName} · ${m.playerTag}`,phone:null,kind:'member',data:m}));sel.innerHTML='<option value="">Selecione candidato ou membro</option>'+[...candidates,...players].map(x=>`<option value="${x.kind}:${esc(x.id)}">${esc(x.name)}</option>`).join('');if(previous)sel.value=previous;updateMessagePreview();}
const templates={welcome:'Olá, {nome}! Recebemos sua candidatura para a Star Park. Vamos analisar seus dados e em breve retornaremos. A arena é nossa! ⭐',approved:'Olá, {nome}! Sua candidatura foi aprovada. Seu Brawler representante será {brawler}. O próximo passo é combinar sua entrada no grupo da House.',rejected:'Olá, {nome}. Obrigado pelo interesse na Star Park. Neste momento não seguiremos com a candidatura. Agradecemos seu tempo e desejamos boas partidas!',info:'Olá, {nome}! Para continuar a análise da sua candidatura, precisamos confirmar algumas informações. Pode falar com a administração?',whatsapp:'Olá, {nome}! Sua candidatura foi aprovada. Vamos organizar sua entrada no grupo da Star Park pelo WhatsApp. Seu Brawler será {brawler}.',active:'Olá, {nome}! Sua entrada na Star Park foi confirmada. Bem-vindo(a) à House! A arena é nossa! 🏆',general:'Olá, {nome}! A equipe da Star Park gostaria de falar com você sobre a House.',admin:'Olá, {nome}. Este é um comunicado da administração da Star Park.'};
function selectedRecipient(){const [kind,id]=($('#messageRecipient').value||'').split(':');return kind==='application'?admin.applications.find(x=>x.id===id):kind==='member'?admin.members.find(x=>x.id===id):null;}
function updateMessagePreview(){const recipient=selectedRecipient();const template=$('#messageTemplate').value;let text=templates[template]||'';const values={nome:recipient?.displayName||'jogador',nickname:recipient?.gameNickname||'',tag:recipient?.playerTag||'',brawler:recipient?.desiredBrawlerName||recipient?.representedBrawlerName||'seu Brawler',troféus:recipient?.currentTrophies==null?'':fmt(recipient.currentTrophies),troféus_iniciais:recipient?.baselineTrophies==null?'':fmt(recipient.baselineTrophies),status:recipient?.status||''};text=text.replace(/\{(\w+)\}/g,(_,k)=>values[k]??'');$('#messageBody').value=text;$('#messagePreview').textContent=text||'Selecione um destinatário e um modelo para gerar a prévia.';}
$('#messageRecipient').addEventListener('change',updateMessagePreview);$('#messageTemplate').addEventListener('change',updateMessagePreview);$('#messageBody').addEventListener('input',()=>$('#messagePreview').textContent=$('#messageBody').value);
$('#copyMessage').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('#messageBody').value);setFeedback('#messageFeedback','Mensagem copiada.');}catch{setFeedback('#messageFeedback','Não foi possível copiar automaticamente. Selecione e copie o texto.',true);}});
$('#openWhatsApp').addEventListener('click',()=>{const recipient=selectedRecipient();if(!recipient){setFeedback('#messageFeedback','Selecione um destinatário.',true);return;}const phone=recipient.phone;if(!phone){setFeedback('#messageFeedback','Telefone indisponível para sua permissão ou não cadastrado. Não é possível abrir o WhatsApp.',true);return;}const url=`https://wa.me/${phone.replace(/\D/g,'')}?text=${encodeURIComponent($('#messageBody').value)}`;const win=window.open(url,'_blank','noopener,noreferrer');if(win){const [kind,id]=($('#messageRecipient').value||'').split(':');api('/api/admin/messages/log',{method:'POST',body:JSON.stringify({recipientType:kind,recipientId:id,state:'CHAT_OPENED',template:$('#messageTemplate').value})}).catch(()=>{});setFeedback('#messageFeedback','Conversa aberta. O envio deve ser feito manualmente no WhatsApp; abrir o link não marca a mensagem como enviada.');}else setFeedback('#messageFeedback','O navegador bloqueou a nova janela. Permita pop-ups para abrir o WhatsApp.',true);});
$('#recordMessageSent').addEventListener('click',async()=>{const recipient=selectedRecipient();if(!recipient){setFeedback('#messageFeedback','Selecione um destinatário.',true);return;}if(!confirm('Você confirma que enviou esta mensagem manualmente pelo WhatsApp?'))return;const [kind,id]=($('#messageRecipient').value||'').split(':');try{await api('/api/admin/messages/log',{method:'POST',body:JSON.stringify({recipientType:kind,recipientId:id,state:'SENT_CONFIRMED_MANUALLY',template:$('#messageTemplate').value})});setFeedback('#messageFeedback','Envio manual registrado pela administração.');}catch(e){setFeedback('#messageFeedback',e.message,true);}});
$('#adminSyncPlayers').addEventListener('click',async()=>{const b=$('#adminSyncPlayers');b.disabled=true;try{const r=await api('/api/admin/sync-players',{method:'POST',body:'{}'});setFeedback('#apiAdminFeedback',r.message||'Sincronização iniciada. Acompanhe o painel.');toast('Sincronização de jogadores iniciada.');}catch(e){setFeedback('#apiAdminFeedback',e.message,true);}finally{b.disabled=false;renderApiStatus();}});
$('#adminSyncBrawlers').addEventListener('click',async()=>{const b=$('#adminSyncBrawlers');b.disabled=true;try{const r=await api('/api/admin/sync-brawlers',{method:'POST',body:'{}'});setFeedback('#apiAdminFeedback',`Catálogo atualizado: ${r.count} Brawlers.`);await loadPublic();await loadAdminData();}catch(e){setFeedback('#apiAdminFeedback',e.message,true);}finally{b.disabled=false;}});
$('#refreshAll').addEventListener('click',async()=>{await loadPublic();if(auth.user&&currentArea==='member'&&userHasRole('MEMBER'))await loadMemberPortal();else if(auth.user&&currentArea==='admin'&&userHasRole('ADMIN'))await loadAdminData();toast('Dados atualizados.');});
let liveRefreshInProgress=false;
async function refreshLiveData(){
 if(liveRefreshInProgress||document.visibilityState!=='visible')return;
 liveRefreshInProgress=true;lastLiveRefreshAt=Date.now();
 try{
  const [summaryResult,membersResult]=await Promise.allSettled([api('/api/public/summary'),api('/api/public/members')]);
  if(summaryResult.status==='fulfilled')summary=summaryResult.value;
  if(membersResult.status==='fulfilled')members=membersResult.value.items||[];
  if(summaryResult.status==='fulfilled'||membersResult.status==='fulfilled'){
   updateHeader();
   if(currentPage==='home')renderHome();
   else if(currentPage==='directory')renderDirectory();
   else if(currentPage==='rankings')renderRankings();
   else if(currentPage==='statistics')renderStatistics();
   else if(currentPage==='clubs')await loadPublicClubs(true);
   if(userHasRole('MEMBER')&&currentPage.startsWith('member-'))await loadMemberPortal();
   if(auth.user&&currentPage==='admin-api')renderApiStatus();
   if(auth.user&&currentPage==='admin-clubs')await loadClubData(true);
  }
 }catch(error){console.warn('[STAR PARK] Atualização visual automática falhou:',error.message);}
 finally{liveRefreshInProgress=false;}
}
setInterval(()=>refreshLiveData(),180_000);
let lastLiveRefreshAt=0;document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastLiveRefreshAt>60000)refreshLiveData();});
async function init(){await loadSession();await loadPublic();if(userHasRole('ADMIN')){currentArea='admin';applyNavigation();setPage('admin-home');await loadAdminData();}else if(userHasRole('MEMBER')){currentArea='member';applyNavigation();setPage('member-home');await loadMemberPortal();}else{applyNavigation();setPage('home');}updateRecruitFormState();}
init();
