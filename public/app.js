'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=v=>{if(v==null||v==='')return '—';const n=Number(v);return Number.isFinite(n)?new Intl.NumberFormat('pt-BR').format(n):'—';};
const dateTime=v=>{const d=typeof parseAnyDate==='function'?parseAnyDate(v):(v?new Date(v):null);return d&&!Number.isNaN(d.getTime())?d.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'Data não informada';};
const dateLabel=v=>{const d=typeof parseAnyDate==='function'?parseAnyDate(v):null;return d?d.toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'}):'Data não informada';};
const initials=v=>String(v||'SP').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cleanDisplayName=value=>String(value??'').replace(/<\/?c\d*>/gi,'').replace(/�/g,'').replace(/\s+/g,' ').trim();
const modeLabel=value=>({soloShowdown:'Combate Solo',duoShowdown:'Combate em Dupla',trioShowdown:'Combate em Trio',gemGrab:'Pique-Gema',brawlBall:'Fute-Brawl',heist:'Roubo',bounty:'Caça-Estrelas',hotZone:'Zona Estratégica',knockout:'Nocaute',wipeout:'Eliminação',basketBrawl:'Basquete-Brawl',volleyBrawl:'Vôlei-Brawl',payload:'Carga',botDrop:'Robô Chefão',siege:'Cerco',presentPlunder:'Roubo de Presentes',trophyThieves:'Ladrões de Troféus',duels:'Duelos',showdown:'Combate',ranked:'Ranqueada',powerLeague:'Liga de Poder',clubLeague:'Liga de Clubes',megaPig:'Mega Pig'}[String(value||'')]||cleanDisplayName(value)||'Modo não informado');
const rarityLabel=value=>({COMMON:'Comum',RARE:'Raro',SUPER_RARE:'Super Raro','SUPER RARE':'Super Raro',EPIC:'Épico',MYTHIC:'Mítico',LEGENDARY:'Lendário',ULTRA_LEGENDARY:'Ultralendário','ULTRA LEGENDARY':'Ultralendário',CHROMATIC:'Cromático',Common:'Comum',Rare:'Raro','Super Rare':'Super Raro',Epic:'Épico',Mythic:'Mítico',Legendary:'Lendário','Ultra Legendary':'Ultralendário',Chromatic:'Cromático'}[String(value||'')]||cleanDisplayName(value)||'Raridade não informada');
const classLabel=value=>({'Damage Dealer':'Causador de Dano',Marksman:'Atirador',Tank:'Tanque',Assassin:'Assassino',Support:'Suporte',Controller:'Controlador',Artillery:'Artilharia',Fighter:'Lutador'}[String(value||'')]||cleanDisplayName(value)||'Classe não informada');
const genericStatusLabel=value=>({PENDING:'Pendente',IN_REVIEW:'Em análise',NEEDS_INFORMATION:'Precisa de informações',APPROVED:'Aprovada',AWAITING_WHATSAPP:'Aguardando WhatsApp',ACTIVE:'Ativo',REJECTED:'Rejeitada',CANCELLED:'Cancelada',SUSPENDED:'Suspenso',LEFT:'Participação encerrada',OPEN:'Aberta',REVIEWED:'Analisada',PUBLISHED:'Publicado',DRAFT:'Rascunho',ARCHIVED:'Arquivado',PUBLIC:'Público',MEMBERS:'Somente membros',OK:'Atualizado',PARTIAL:'Parcial',STALE:'Desatualizado',RATE_LIMITED:'Limite da API',UNAVAILABLE:'Indisponível',ACCESS:'Acesso',CORRECTION:'Correção',DELETION:'Exclusão',OWNER:'Propriedade',ADMIN:'Administração',MEMBER:'Membro',MODERATOR:'Administração',SYSTEM:'Sistema'}[String(value||'')]||cleanDisplayName(value)||'Não informado');
function parseAnyDate(value){if(!value)return null;const raw=String(value);const compact=raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d{1,3}))?Z$/);const parsed=compact?new Date(`${compact[1]}-${compact[2]}-${compact[3]}T${compact[4]}:${compact[5]}:${compact[6]}.${String(compact[7]||'000').padEnd(3,'0')}Z`):new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw)?`${raw}T12:00:00`:raw);return Number.isNaN(parsed.getTime())?null:parsed;}
const tagLabel=value=>{const clean=String(value||'').replace(/^#+/,'').trim();return clean?'#'+clean:'Tag não informada';};window.starParkTagLabel=tagLabel;window.starParkCleanDisplayName=cleanDisplayName;window.starParkModeLabel=modeLabel;window.starParkRarityLabel=rarityLabel;window.starParkClassLabel=classLabel;window.starParkStatusLabel=genericStatusLabel;window.starParkParseDate=parseAnyDate;
document.addEventListener('error',event=>{const img=event.target;if(!(img instanceof HTMLImageElement))return;let candidates=[];try{candidates=JSON.parse(img.dataset.fallbacks||'[]');}catch{}if(candidates.length){img.src=candidates.shift();img.dataset.fallbacks=JSON.stringify(candidates);return;}if(img.classList.contains('brawler-character')){img.classList.add('image-unavailable');img.removeAttribute('src');return;}if(img.classList.contains('season-portrait')||img.classList.contains('sp7-portrait')){img.classList.add('sp-image-failed');img.removeAttribute('src');return;}img.classList.add('sp-image-failed');img.removeAttribute('src');img.setAttribute('aria-hidden','true');},true);

let roster=[],summary={},members=[],events=[],announcements=[],auth={user:null,csrf:null},admin={overview:{},applications:[],members:[],monitoring:[],monitoringSummary:{},events:[],announcements:[],users:[],accountRequests:[],audit:[],privacy:[],gateway:{},settings:{},genderPending:[]};
let currentArea='public',currentPage='home',currentRank='trophies',rankingPage=0,toastTimer;
let clubData={items:[],summary:{},siteMembersWithoutClub:[],exitHistory:[],sync:{}};
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200);}
async function api(url,options={}){const method=(options.method||'GET').toUpperCase();const headers={...(options.headers||{})};if(options.body&&!headers['Content-Type'])headers['Content-Type']='application/json';if(!['GET','HEAD'].includes(method)&&auth.csrf)headers['X-CSRF-Token']=auth.csrf;const response=await fetch(url,{...options,headers,credentials:'same-origin',cache:'no-store'});const payload=await response.json().catch(()=>({}));if(!response.ok){if(payload.code==='MUST_CHANGE_PASSWORD'&&auth.user){auth.user.mustChangePassword=true;void showMustChangePassword();}const requestError=new Error(payload.error||`Erro ${response.status}`);requestError.code=payload.code||null;requestError.status=response.status;throw requestError;}return payload;}
function setFeedback(selector,message,isError=false){const el=$(selector);if(!el)return;el.textContent=message;el.classList.toggle('error',isError);}
function userHasRole(role,user=auth.user){const roles=Array.isArray(user?.roles)?user.roles:[user?.role].filter(Boolean);return roles.includes(role)||(role==='ADMIN'&&roles.some(item=>['OWNER','MODERATOR'].includes(item)));}
window.starParkHasRole=userHasRole;
function isRecruiterOnly(user=auth.user){const roles=Array.isArray(user?.roles)?user.roles:[user?.role].filter(Boolean);return roles.includes('RECRUITER')&&!roles.some(item=>['OWNER','ADMIN','MODERATOR'].includes(item));}
function canOpenAdminArea(user=auth.user){return userHasRole('ADMIN',user)||isRecruiterOnly(user);}
window.starParkIsRecruiterOnly=isRecruiterOnly;
const PAGE_LABELS={home:'INÍCIO',directory:'JOGADORES',brawlers:'BRAWLERS',analytics:'ANALÍTICA DA HOUSE',events:'EVENTOS',announcements:'COMUNICADOS',recruit:'ENTRAR NA STAR PARK','privacy-public':'PRIVACIDADE',access:'ENTRAR','member-gate':'ÁREA DOS MEMBROS','admin-gate':'ÁREA ADMINISTRATIVA','admin-member-correct':'CORRIGIR MEMBRO','admin-people':'MEMBROS E CANDIDATURAS','admin-master':'CONTA PRINCIPAL',journal:'JORNAL ENCERRADO'};
// 7.6.11: fusão de verdade — Gestão de membros + Candidaturas +
// Monitoramento numa lista só de pessoas, sem seções trocáveis.
// Os atalhos antigos caem na lista já filtrada do jeito certo.
const PEOPLE_ALIASES={'admin-applications':'esperando','admin-members':'membros','admin-monitor':'desatualizados'};
const PEOPLE_WAITING=['PENDING','IN_REVIEW','NEEDS_INFORMATION','APPROVED','AWAITING_WHATSAPP'];
let peopleFilter='todos',peoplePeriod=30;
function setPeopleFilter(filter,options={}){
 if(!['todos','esperando','membros','desatualizados'].includes(filter))filter='todos';
 peopleFilter=filter;
 $$('[data-people-filter]').forEach(b=>{const on=b.dataset.peopleFilter===filter;b.classList.toggle('is-active',on);b.setAttribute('aria-pressed',on?'true':'false');});
 if(options.render!==false&&typeof renderPeople==='function')renderPeople();
}
document.addEventListener('click',e=>{const chip=e.target.closest('[data-people-filter]');if(chip)setPeopleFilter(chip.dataset.peopleFilter);});
function setPage(name){
 // 7.7.1: Ranking, Duelo de perfis e Estatísticas antigos vivem dentro da
 // Analítica pública; atalhos antigos caem na aba certa, sem duplicar área.
 const ANALYTICS_ALIASES={rankings:'rankings',statistics:'grupo',compare:'duelo','member-analytics':null};
 if(name in ANALYTICS_ALIASES){if(ANALYTICS_ALIASES[name])houseAnalyticsState.tab=ANALYTICS_ALIASES[name];name='analytics';}
 if(['arena-map','mapa-vivo','mapa-vivo-da-arena','mapa'].includes(name))name='brawlers';
 if(PEOPLE_ALIASES[name]){setPeopleFilter(PEOPLE_ALIASES[name],{render:false});name='admin-people';}
 const isMemberPage=name.startsWith('member-')&&name!=='member-gate';
 const isAdminPage=name.startsWith('admin-')&&name!=='admin-gate';
 if(isMemberPage&&!userHasRole('MEMBER'))name='member-gate';
 if(isAdminPage&&isRecruiterOnly()&&name!=='admin-people')name='admin-people';
 if(isAdminPage&&!canOpenAdminArea())name='admin-gate';
 const page=$(`#page-${name}`);if(!page)return;currentPage=name;document.body.classList.toggle('sp7-replay-active',name==='member-journal');
 $$('.page').forEach(p=>p.classList.toggle('active',p===page));
 $$('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.page===name));
 const active=$(`.nav-item[data-page="${name}"]`);
 const crumbLabel=PAGE_LABELS[name]||(()=>{const clone=active?.cloneNode(true);clone?.querySelectorAll('em,svg,.nav-icon').forEach(el=>el.remove());return clone?.textContent.trim().toUpperCase();})()||name.toUpperCase();
 $('#crumb').textContent=crumbLabel;
 const accessBtn=$('#topAccessButton');if(accessBtn){const gateActive=['access','member-gate','admin-gate'].includes(name);accessBtn.classList.toggle('is-active',gateActive);if(gateActive)accessBtn.setAttribute('aria-current','page');else accessBtn.removeAttribute('aria-current');}
 if(window.starParkCloseMenu)window.starParkCloseMenu();else{$('#sidebar').classList.remove('open');$('#mobileScrim').classList.remove('show');}
 window.scrollTo({top:0,behavior:'smooth'});
 if(name==='admin-clubs'&&auth.user){loadClubData(true);startClubSyncMonitor();}else stopClubSyncMonitor();
 if(name==='admin-master')loadMaster();
 if(name==='analytics')loadHouseAnalytics();
}
$$('.nav-item').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.page)));
document.addEventListener('click',e=>{const go=e.target.closest('[data-go]');if(go){if(go.dataset.analyticsTab)houseAnalyticsState.tab=go.dataset.analyticsTab;setPage(go.dataset.go);}const action=e.target.closest('[data-action]');if(action?.dataset.action==='logout')logout();});
$('#menuToggle').addEventListener('click',()=>{if(window.starParkToggleMenu)window.starParkToggleMenu();else{$('#sidebar').classList.add('open');$('#mobileScrim').classList.add('show');}});$('#mobileScrim').addEventListener('click',()=>{if(window.starParkCloseMenu)window.starParkCloseMenu();else{$('#sidebar').classList.remove('open');$('#mobileScrim').classList.remove('show');}});
function roleName(role,account){if(role==='OWNER')return account?.primaryOwner?'Conta principal':'Propriedade';return ({ADMIN:'Administração',MODERATOR:'Administração',RECRUITER:'Recrutador',MEMBER:'Membro'}[role]||'Visitante');}
function setIdentity(){
  const u=auth.user;const labels=(u?.roles||[u?.role]).filter(Boolean).map(role=>roleName(role,u));$('#sideIdentity').textContent=u?.name||'Visitante';$('#sideRole').textContent=u?labels.join(' + '):'Acesso público';$('#topIdentity').textContent=u?initials(u.name):'SP';
  $('#topAccessButton').textContent=u?'MEU ESPAÇO':'ENTRAR';$('#topLogoutButton').hidden=!u;
  $('#sidebarSectionLabel').textContent=u?(isRecruiterOnly()?'RECRUTAMENTO':userHasRole('ADMIN')?'ESPAÇOS DA EQUIPE':userHasRole('MEMBER')?'ESPAÇO DO MEMBRO':'EXPLORAR A STAR PARK'):'EXPLORAR A STAR PARK';
  window.dispatchEvent(new Event('starpark:auth-change'));
}
function applyNavigation(){if(!auth.user)currentArea='public';else if(currentArea==='admin'&&!canOpenAdminArea())currentArea=userHasRole('MEMBER')?'member':'public';else if(currentArea==='member'&&!userHasRole('MEMBER'))currentArea=canOpenAdminArea()?'admin':'public';if(!['public','member','admin'].includes(currentArea))currentArea=canOpenAdminArea()?'admin':userHasRole('MEMBER')?'member':'public';$$('.area-nav').forEach(n=>n.classList.toggle('active',n.id===`${currentArea}Nav`));window.dispatchEvent(new Event('starpark:auth-change'));}
function selectWorkspace(area){const keepMenu=$('#sidebar')?.classList.contains('open');if(area==='member'&&!userHasRole('MEMBER'))return setPage('member-gate');if(area==='admin'&&!canOpenAdminArea())return setPage('admin-gate');if(!['public','member','admin'].includes(area))return;currentArea=area;applyNavigation();if(area==='public')setPage('home');else if(area==='member'){setPage('member-home');loadMemberPortal();}else{setPage(isRecruiterOnly()?'admin-people':'admin-home');loadAdminData();}if(keepMenu)window.starParkOpenMenu?.({keepScroll:true});}
window.starParkSelectWorkspace=selectWorkspace;window.starParkSetPage=setPage;window.starParkCurrentArea=()=>currentArea;
async function loadSession(){try{const s=await api('/api/session');auth.user=s.user;auth.csrf=s.csrf;renderSupremeAndGhost(s);}catch{auth={user:null,csrf:null};renderSupremeAndGhost(null);}currentArea=canOpenAdminArea()?'admin':userHasRole('MEMBER')?'member':'public';setIdentity();applyNavigation();}
function openMySpace(){if(!auth.user){setPage('access');return;}selectWorkspace(isRecruiterOnly()?'admin':userHasRole('MEMBER')?'member':canOpenAdminArea()?'admin':'public');}
$('#topAccessButton').addEventListener('click',openMySpace);
$('#topIdentity')?.addEventListener('click',openMySpace);
async function login(form,feedback,expectedRole){
 const values=Object.fromEntries(new FormData(form));
 try{
  const result=await api('/api/login',{method:'POST',body:JSON.stringify(values)});
  if(!result.csrf)throw new Error('O servidor não retornou o token de segurança da sessão. Tente novamente.');
  auth.user=result.user;auth.csrf=result.csrf;
  if(result.user?.mustChangePassword){
   const changed=await showMustChangePassword();
   if(!changed)throw new Error('Troque sua senha para continuar.');
  }
  if(auth.user?.usernameSetupRequired){
   const chosen=prompt('Sua conta antiga precisa de um nome de usuário para concluir a migração. Escolha de 3 a 24 caracteres (letras, números, ponto, hífen ou sublinhado):');
   if(chosen===null)throw new Error('Defina seu nome de usuário para continuar.');
   const migrated=await api('/api/account/username',{method:'POST',body:JSON.stringify({username:chosen})});
   auth.user=migrated.user;
  }
  if(expectedRole==='MEMBER'&&!userHasRole('MEMBER',auth.user))throw new Error('Esta identidade não tem vínculo com um membro.');
  if(expectedRole==='ADMIN'&&!canOpenAdminArea(auth.user))throw new Error('Esta identidade não tem permissões administrativas.');
  setIdentity();currentArea=expectedRole==='MEMBER'?'member':expectedRole==='ADMIN'?'admin':'public';applyNavigation();form.reset();
  if(expectedRole==='MEMBER'){setPage('member-home');await loadMemberPortal();}else if(expectedRole==='ADMIN'){setPage(isRecruiterOnly()?'admin-people':'admin-home');await loadAdminData();}else setPage('home');
  toast('Acesso autorizado.');
 }catch(error){if(auth.user){try{await api('/api/logout',{method:'POST',body:'{}'});}catch{}auth={user:null,csrf:null};setIdentity();applyNavigation();}setFeedback(feedback,error.message,true);}
}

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

// 7.6.2: tela obrigatória de troca de senha (senha temporária).
let mustChangeResolver=null;
function showMustChangePassword(){
 const modal=$('#mustChangePasswordModal');
 if(!modal)return Promise.resolve(false);
 if(!modal.hidden&&mustChangeResolver)return new Promise(resolve=>{const previous=mustChangeResolver;mustChangeResolver=changed=>{previous(changed);resolve(changed);};});
 modal.hidden=false;document.body.classList.add('modal-open');
 setFeedback('#mustChangePasswordFeedback','');
 $('#mustChangePasswordForm')?.reset();
 setTimeout(()=>$('#mustChangeCurrentPassword')?.focus(),50);
 return new Promise(resolve=>{mustChangeResolver=resolve;});
}
function closeMustChangePassword(changed){
 const modal=$('#mustChangePasswordModal');
 if(modal)modal.hidden=true;
 document.body.classList.remove('modal-open');
 const resolve=mustChangeResolver;mustChangeResolver=null;
 if(resolve)resolve(changed);
}
$('#mustChangePasswordForm')?.addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.currentTarget,body=Object.fromEntries(new FormData(form));
 if(body.newPassword!==body.confirmPassword){setFeedback('#mustChangePasswordFeedback','A confirmação não é igual à nova senha. Confira e tente de novo.',true);return;}
 const button=form.querySelector('button[type="submit"]');button.disabled=true;
 try{
  const result=await api('/api/account/password',{method:'POST',body:JSON.stringify({currentPassword:body.currentPassword,newPassword:body.newPassword})});
  auth.user=result.user;if(result.csrf)auth.csrf=result.csrf;
  form.reset();closeMustChangePassword(true);
  setIdentity();applyNavigation();
  toast('Senha trocada. Bem-vindo(a) de volta!');
 }catch(error){setFeedback('#mustChangePasswordFeedback',error.message,true);}
 finally{button.disabled=false;}
});
$('#mustChangeLogout')?.addEventListener('click',async()=>{closeMustChangePassword(false);await logout();});
async function logout(){try{await api('/api/logout',{method:'POST',body:'{}'});}catch{}auth={user:null,csrf:null};setIdentity();applyNavigation();setPage('home');toast('Sessão encerrada.');}
function slugKey(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
function safeImageUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&['cdn.brawlify.com','cdn-misc.brawlify.com','cdn.brawlhub.gg'].includes(u.hostname)?u.href:null;}catch{return null;}}
function mapGameBrawler(item,stateMap=new Map()){
 const key=slugKey(item.hash||item.name),state=stateMap.get(key)||{};
 const id=Number(item.id)||null;
 return {id,key,name:item.name,releaseNumber:Number(item.releaseNumber)||(id?id-16000000:null),sortOrder:id??(Number(item.releaseNumber)?17000000+Number(item.releaseNumber):99999999),rarity:item.rarity?.name||item.rarity||null,rarityColor:item.rarity?.color||null,class:item.class?.name||null,description:item.description||'',imageUrl:safeImageUrl(item.imageUrl),imageUrl2:safeImageUrl(item.imageUrl2),imageUrl3:safeImageUrl(item.imageUrl3),modelImageUrl:id?`https://cdn.brawlify.com/brawlers/model/${id}.png`:null,starPowers:Array.isArray(item.starPowers)?item.starPowers:[],gadgets:Array.isArray(item.gadgets)?item.gadgets:[],released:item.released!==false,status:state.status||'AVAILABLE',representative:state.representative||null};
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
function normalizeRoster(list){
 const seen=new Set();
 return (Array.isArray(list)?list:[]).filter(b=>b&&b.name&&(b.key=slugKey(b.key||b.name))&&!seen.has(b.key)&&seen.add(b.key))
  .sort((x,y)=>(x.sortOrder??x.id??99999999)-(y.sortOrder??y.id??99999999)||x.name.localeCompare(y.name,'pt-BR'))
  .map((b,index)=>({...b,orderNumber:index+1}));
}
window.starParkNormalizeRoster=normalizeRoster;
async function loadBrawlerCatalog(serverResult){
 const serverItems=serverResult?.items||[];
 if(serverItems.length){
  roster=normalizeRoster(serverItems.map(item=>({...item,modelImageUrl:item.modelImageUrl||(item.id?`https://cdn.brawlify.com/brawlers/model/${item.id}.png`:null)})));
  updateCatalogMeta(serverResult);
 }else{
  try{
   const response=await fetch('./brawlers.json',{cache:'no-store'});
   if(!response.ok)throw new Error('Snapshot local indisponível.');
   const local=await response.json();
   roster=Array.isArray(local)?local.map(item=>({...item,id:item.id||null,key:slugKey(item.key||item.name),sortOrder:item.id||(item.releaseNumber?17000000+item.releaseNumber:99999999),modelImageUrl:item.id?`https://cdn.brawlify.com/brawlers/model/${item.id}.png`:null,imageUrl:null,imageUrl2:`https://cdn.brawlhub.gg/assets/brawler-portraits/${slugKey(item.key||item.name)}.webp`,status:'AVAILABLE'})):[];
   const supplementResponse=await fetch('./brawlers-supplement.json',{cache:'no-store'}).catch(()=>null);
   const supplements=supplementResponse?.ok?await supplementResponse.json().catch(()=>[]):[];
   if(Array.isArray(supplements))for(const extra of supplements.map(item=>mapGameBrawler(item))){const at=roster.findIndex(b=>b.key===extra.key);if(at>=0)roster[at]={...extra,...roster[at],imageUrl2:extra.imageUrl2||roster[at].imageUrl2,rarity:extra.rarity||roster[at].rarity,class:extra.class||roster[at].class,description:extra.description||roster[at].description};else roster.push(extra);}
   roster=normalizeRoster(roster);
   updateCatalogMeta({count:roster.length,source:'local-fallback'});
  }catch(error){roster=[];updateCatalogMeta({count:0,source:'unavailable',lastSyncError:error.message});}
 }
 void (async()=>{
  try{
   const live=await fetchLiveBrawlerCatalog(serverItems);
   if(live.length<Math.max(100,serverItems.length-10))throw new Error('A fonte pública não confirmou uma lista completa; a lista local foi preservada.');
   roster=normalizeRoster(live);
   updateCatalogMeta({count:roster.length,source:'brawlapi-live',lastSuccessfulSync:new Date().toISOString(),apiConfigured:serverResult?.apiConfigured===true});
   renderBrawlers();populateBrawlerSelects();renderHeroBrawlerCast();renderHome();renderDirectory();
  }catch(error){
   if(serverItems.length){roster=normalizeRoster(serverItems.map(item=>({...item,modelImageUrl:item.modelImageUrl||(item.id?`https://cdn.brawlify.com/brawlers/model/${item.id}.png`:null)})));updateCatalogMeta({...serverResult,source:serverResult?.source||'local-fallback',lastSyncError:error.message});}
  }
 })();
}

let starParkPublicDataReady=false;
window.starPark7GetPublicSnapshot=()=>({ready:starParkPublicDataReady,members,brawlers:roster,events,announcements});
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
 renderHome();renderDirectory();renderEvents();renderAnnouncements();updateHeader();
 starParkPublicDataReady=true;window.starPark7RefreshPublicData=loadPublic;window.dispatchEvent(new Event('starpark:public-data'));
}
function updateHeader(){const pill=$('#apiPill');api('/api/health').then(h=>{pill.classList.toggle('offline',h.status!=='online');pill.querySelector('span').textContent=h.status==='online'?'Site no ar':h.status==='survival'?'Modo sobrevivência':'Manutenção';pill.title='Estado do site. Detalhes de cota e sincronização ficam no painel Cota e Gateway da administração.';}).catch(()=>{pill.classList.add('offline');pill.querySelector('span').textContent='API indisponível';});}
function renderHome(){
 const hasSummary=Boolean(summary&&Object.keys(summary).length);
 const brawlerCount=roster.length||summary.brawlerCount||null;
 const represented=summary.representedBrawlers??null;
 const reserved=summary.reservedBrawlers??null;
 const available=summary.availableBrawlers??(brawlerCount!=null&&represented!=null&&reserved!=null?Math.max(0,brawlerCount-represented-reserved):null);
 $('#statMembers').textContent=fmt(summary.activeMembers);
 $('#statTrophies').textContent=summary.totalTrophies==null?'—':fmt(summary.totalTrophies);
 $('#statRepresented').textContent=`${fmt(represented)}/${fmt(brawlerCount)}`;
 $('#statMostUsed').textContent=summary.mostUsedBrawler?.name||'—';
 $('#brawlerTotal').textContent=fmt(brawlerCount);
 $('#representedPercent').textContent=represented!=null&&brawlerCount?`${Math.round((represented/brawlerCount)*100)}%`:'—';
 $('#availableCount').textContent=`${fmt(available)} disponíveis`;
 $('#reservedCount').textContent=`${fmt(reserved)} reservados`;
 $('#activeBrawlerCount').textContent=`${fmt(represented)} representados`;
 const pct=brawlerCount&&represented!=null?Math.max(0,Math.min(100,(represented/brawlerCount)*100)):0;
 $('#brawlerDonut').style.background=`conic-gradient(#9d82ef ${pct*3.6}deg,#e8eef3 ${pct*3.6}deg)`;
 $('#updatedAt').innerHTML=summary.updatedAt?`<i></i> Última mudança de troféus registrada ${esc(dateTime(summary.updatedAt))}`:hasSummary?'<i></i> Sem mudança de troféus registrada ainda':'<i></i> Dados da House indisponíveis agora';
 const top=summary.topPlayers||[];
 $('#homeTopPlayers').innerHTML=top.length?`<div class="home-rank-list">${top.slice(0,5).map((m)=>{
   const b=findRosterBrawler(m.representedBrawlerName);
   const place=m.currentTrophies==null?null:1+top.filter(x=>x.currentTrophies!=null&&Number(x.currentTrophies)>Number(m.currentTrophies)).length;
   return `<article class="home-rank-row"><span class="home-rank-place">${place?(['🥇','🥈','🥉'][place-1]||String(place).padStart(2,'0')):'—'}</span><span class="home-rank-avatar">${b?brawlerImageMarkup(b,'home-rank-character'):`<span class="brawler-character-fallback standalone unavailable" role="img" aria-label="${esc(m.displayName)}">${esc(initials(m.displayName))}</span>`}</span><span class="home-rank-meta"><b>${esc(m.displayName)}</b><small>${esc(m.representedBrawlerName||'Sem Brawler informado')}</small></span><strong>${fmt(m.currentTrophies)} <small>🏆</small></strong></article>`;
 }).join('')}</div>`:hasSummary?'<div class="empty-box"><span>♛</span><b>O pódio está esperando por vocês.</b><p>Quando os primeiros membros forem cadastrados e sincronizados, o ranking aparece aqui.</p></div>':'<div class="empty-box"><span>♛</span><b>Ranking indisponível agora.</b><p>Não deu para carregar os dados da House; isso não significa que a House esteja vazia.</p></div>';
 $('#homeNews').innerHTML=announcements.slice(0,2).map(newsMarkup).join('')||'<div class="empty-box small-empty"><span>▤</span><b>Nenhum comunicado publicado.</b><p>Os avisos da House aparecerão aqui.</p></div>';
 $('#homeEvents').innerHTML=events.slice(0,2).map(eventMarkup).join('')||'<div class="empty-box small-empty"><span>◷</span><b>A agenda está livre.</b><p>Os próximos desafios aparecerão aqui.</p></div>';
}
function renderDirectory(){
 const term=($('#directorySearch')?.value||'').trim().toLocaleLowerCase('pt-BR');
 const sort=$('#directorySort')?.value||'trophies';
 const list=members.filter(m=>`${m.displayName||''} ${m.gameNickname||''} ${m.representedBrawlerName||''}`.toLocaleLowerCase('pt-BR').includes(term));
 list.sort((a,b)=>sort==='name'?String(a.displayName||'').localeCompare(String(b.displayName||''),'pt-BR'):sort==='joined'?String(b.joinedAt||'').localeCompare(String(a.joinedAt||'')):(b.currentTrophies??-1)-(a.currentTrophies??-1));
 $('#directoryCount').textContent=fmt(members.length);
 $('#directoryGrid').innerHTML=list.length?list.map(m=>{
   const b=roster.find(x=>x.name===m.representedBrawlerName);
   const [a1,a2]=brawlerColor(b?.id||m.displayName?.length||1);
   const evolution=m.currentTrophies!=null&&m.baselineTrophies!=null?m.currentTrophies-m.baselineTrophies:null;const history=(m.trophyHistory||[]).filter(point=>point.trophies!==null&&point.trophies!==undefined&&Number.isFinite(Number(point.trophies))).slice(-24);const values=history.map(point=>Number(point.trophies)),min=values.length?Math.min(...values):0,max=values.length?Math.max(...values):0,span=Math.max(1,max-min),coords=values.map((value,index)=>`${(index/(values.length-1||1)*100).toFixed(2)},${(38-(value-min)/span*30).toFixed(2)}`).join(' '),trend=history.length>=2?`<svg viewBox="0 0 100 42" role="img" aria-label="Histórico público de troféus"><polyline points="${coords}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><small>${history.length} registros públicos</small>`:'<small>Histórico público indisponível</small>';
   return `<article class="player-card" tabindex="0" role="button" data-player-profile="${esc(m.id)}" aria-label="Abrir perfil de ${esc(m.displayName)}"><div class="player-card-art" style="--card-a:${a1};--card-b:${a2}">${b?brawlerImageMarkup(b,'player-card-character'):`<span class="player-card-unknown unavailable">${m.representedBrawlerName?'Retrato indisponível':'Sem representante'}</span>`}<span class="player-card-flag">MEMBRO STAR PARK</span></div><div class="player-card-body"><div class="player-card-name">${esc(m.displayName)}</div><div class="player-card-nickname">${esc(m.gameNickname||'Jogador da House')}</div><div class="player-card-brawler">${esc(m.representedBrawlerName||'Brawler não informado')}</div><div class="player-card-stats"><span><small>TROFÉUS</small><b>${fmt(m.currentTrophies)}</b></span><span><small>EVOLUÇÃO</small><b>${evolution==null?'—':`${evolution>0?'+':''}${fmt(evolution)}`}</b></span></div><div class="player-card-trend">${trend}</div><div class="player-card-foot"><span>${m.playerTag?`${esc(tagLabel(m.playerTag))}`:'Tag privada'}</span><span>DESDE ${esc(dateLabel(String(m.joinedAt||'').slice(0,10)))}</span></div></div></article>`;
 }).join(''):`<div class="empty-box" style="grid-column:1/-1"><span>♟</span><b>${term?'Nenhum jogador encontrado.':'Nenhum membro público por enquanto.'}</b><p>${term?'Tente outro nome ou Brawler.':'Os jogadores aparecem após a ativação administrativa e autorização do perfil.'}</p></div>`;
}

function playerProfileMarkup(m,recentBattles=[]){
 const b=roster.find(x=>x.name===m.representedBrawlerName);
 const [c1,c2]=brawlerColor(b?.id||m.displayName?.length||1);
 const num=v=>v!=null&&Number.isFinite(Number(v))?Number(v):null;
 const history=(m.trophyHistory||[]).map(point=>num(point.trophies)).filter(v=>v!=null);
 const current=num(m.currentTrophies),baseline=num(m.baselineTrophies);
 const evolution=current!=null&&baseline!=null?current-baseline:null;
 const record=num(m.highestTrophies)??num(m.profileStats?.highestTrophies)??num(m.highestProfileTrophies)??(history.length?Math.max(...history,...(current!=null?[current]:[])):current);
 const winsParts=[num(m.victories3v3),num(m.victoriesSolo),num(m.victoriesDuo)];
 const wins=num(m.totalVictories)??num(m.profileStats?.totalVictories)??(winsParts.every(v=>v!=null)?winsParts.reduce((a,v)=>a+v,0):null);
 const collectionRaw=m.topBrawlers||m.ownedBrawlers||m.collection||m.brawlers||m.profileStats?.topBrawlers||[];
 const collection=(Array.isArray(collectionRaw)?collectionRaw:[]).map(item=>typeof item==='string'?{name:item}:item).filter(item=>item?.name)
   .sort((x,y)=>(num(y.trophies)??-1)-(num(x.trophies)??-1));
 const collectionCount=num(m.brawlerCount)??num(m.profileStats?.brawlerCount)??(collection.length||null);
 const recentWins=recentBattles.filter(x=>x.result==='victory'||x.result==='win').length;
 const stat=(label,value,note='')=>`<span class="athlete-stat"><small>${label}</small><b>${value==null?'—':esc(value)}</b>${note?`<i>${esc(note)}</i>`:''}</span>`;
 const topCards=(collection.length?collection.slice(0,6):(b?[{name:b.name,trophies:null,representative:true}]:[])).map((item,i)=>{
   const art=(item.id&&roster.find(x=>Number(x.id)===Number(item.id)))||findRosterBrawler(item.name);const [a1,a2]=brawlerColor(art?.id||i+3);
   return `<article class="collection-card" style="--card-a:${a1};--card-b:${a2}"><span class="collection-art">${art?brawlerImageMarkup(art,'collection-character'):`<span class="brawler-character-fallback unavailable">Imagem indisponível</span>`}</span><b>${esc(art?.name||item.name)}</b><small>${item.representative?'REPRESENTANTE':num(item.trophies)!=null?fmt(item.trophies)+' troféus':art?esc(rarityLabel(art.rarity)):'Coleção'}</small></article>`;
 }).join('');
 return `<article class="athlete-card" style="--card-a:${c1};--card-b:${c2}">
  <header class="athlete-hero">
    <div class="athlete-copy">
      <span class="athlete-kicker">ARENA REPLAY · CARTA DO ATLETA</span>
      <h2 id="brawlerModalTitle">${esc(m.displayName)}</h2>
      <p class="athlete-nick">${esc(m.gameNickname||'Jogador da House')}${m.profileTitle?` · ${esc(m.profileTitle)}`:''}</p>
      <p class="athlete-rep">Representa <b>${esc(m.representedBrawlerName||'Brawler não informado')}</b>${b?` · ${esc(classLabel(b.class))} · ${esc(rarityLabel(b.rarity))}`:''}</p>
      ${m.bio?`<p class="athlete-bio">${esc(m.bio)}</p>`:''}
      <div class="athlete-tags"><span>NA HOUSE DESDE ${esc(dateLabel(String(m.joinedAt||'').slice(0,10)))}</span>${m.playerTag?`<span>TAG ${esc(tagLabel(m.playerTag))}</span>`:'<span>TAG PRIVADA</span>'}</div>
    </div>
    <div class="athlete-art">${b?brawlerImageMarkup(b,'athlete-character'):'<span class="brawler-character-fallback unavailable">Retrato indisponível</span>'}<span class="athlete-art-name">${esc(m.representedBrawlerName||'STAR PARK')}</span></div>
  </header>
  <div class="athlete-stats">
    ${stat('TROFÉUS ATUAIS',current!=null?fmt(current):null)}
    ${stat('RECORDE',record!=null?fmt(record):null,history.length?'maior marca registrada':'')}
    ${stat('EVOLUÇÃO NA HOUSE',evolution!=null?`${evolution>0?'+':''}${fmt(evolution)}`:null,evolution==null?'aguardando baseline':'desde a entrada')}
    ${stat('VITÓRIAS',wins!=null?fmt(wins):null,wins==null?'aguardando sincronização':'3x3 + Solo + Duo')}
    ${stat('COLEÇÃO',collectionCount!=null?fmt(collectionCount):null,collectionCount==null?'aguardando sincronização':'Brawlers desbloqueados')}
    ${stat('FORMA RECENTE',recentBattles.length?`${recentWins}/${recentBattles.length}`:null,recentBattles.length?'vitórias observadas':'sem partidas públicas')}
  </div>
  <section class="athlete-collection"><div class="athlete-collection-head"><h3>Principais da coleção</h3><span>${collection.length?'MAIORES TROFÉUS POR BRAWLER':'REPRESENTANTE EM DESTAQUE'}</span></div>
  <div class="collection-grid">${topCards||'<p class="athlete-empty">A coleção pública deste jogador ainda não foi sincronizada.</p>'}</div>
  ${collection.length?'':'<p class="athlete-note">Os principais Brawlers da coleção aparecem aqui assim que a sincronização pública trouxer esses dados. Nada é estimado.</p>'}</section>
 </article>`;
}
function openPlayerProfile(id){
 const m=members.find(item=>String(item.id)===String(id));if(!m)return;
 const modal=$('#brawlerModal'),host=$('#brawlerDetailBody');
 host.innerHTML=playerProfileMarkup(m);
 modal.hidden=false;document.body.classList.add('modal-open');$('#brawlerModalClose').focus();
 api('/api/public/members/'+encodeURIComponent(id)).then(data=>{
   if(modal.hidden||!data?.member)return;
   host.innerHTML=playerProfileMarkup({...m,...data.member},Array.isArray(data.recentBattles)?data.recentBattles:[]);
 }).catch(()=>{});
}
window.starParkOpenPlayerProfile=openPlayerProfile;
document.addEventListener('click',event=>{const card=event.target.closest('[data-player-profile]');if(card)openPlayerProfile(card.dataset.playerProfile);});
document.addEventListener('keydown',event=>{const card=event.target.closest?.('[data-player-profile]');if(card&&(event.key==='Enter'||event.key===' ')){event.preventDefault();openPlayerProfile(card.dataset.playerProfile);}});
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
 const badge=$('#navBrawlerCount');const badgeValue=String(meta.count??roster.length);if(badge&&badge.textContent!==badgeValue){badge.textContent=badgeValue;badge.setAttribute('aria-label',badgeValue+' Brawlers no catálogo');}$('#catalogCount').textContent=meta.count??roster.length;$('#brawlerTotal').textContent=meta.count??roster.length;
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
 rarity.innerHTML='<option value="all">Todas as raridades</option>'+rarities.map(x=>`<option value="${esc(x)}">${esc(rarityLabel(x))}</option>`).join('');
 klass.innerHTML='<option value="all">Todas as classes</option>'+classes.map(x=>`<option value="${esc(x)}">${esc(classLabel(x))}</option>`).join('');
 if(rarities.includes(oldR))rarity.value=oldR;if(classes.includes(oldC))klass.value=oldC;
}
function brawlerColor(id){const colors=[['#7ed8ff','#246ac2'],['#ffcc5c','#e76a3b'],['#c29bff','#7041b6'],['#7be3b2','#249b7d'],['#ff91ad','#b83e75'],['#ffe47b','#e89a34'],['#a4e0eb','#3b7ab0']];return colors[(Number(id)||0)%colors.length];}
function brawlerStateLabel(state){return state==='RESERVED'?'RESERVADO':state==='UNAVAILABLE'?'REPRESENTADO':'DISPONÍVEL';}
// 7.7.6 — Banco de imagens da House (mega pack) fora do repositório.
// Principais vêm primeiro do banco nosso; se não responder, a cadeia
// data-fallbacks cai para as URLs externas atuais, sem quebrar nada.
// Hospedagem publicada e conferida em 29/12/2026 (Cloudflare Pages
// gratuito, 6.025 imagens): https://star-park-imagens.pages.dev/
const PACK_IMAGE_BASE=String(window.STAR_PARK_IMAGE_BASE||'https://star-park-imagens.pages.dev/').replace(/\/?$/,'/');
function packImageUrl(key,categoria,file){
 if(!/^[a-z0-9-]+$/.test(key||'')||!/^(principais|skins|pins|habilidades|prestigio)$/.test(categoria)||!/^[a-z0-9-]+\.webp$/i.test(file||''))return null;
 return `${PACK_IMAGE_BASE}${key}/${categoria}/${file}`;
}
function packPrincipaisCandidates(b,extraClass=''){
 const key=slugKey(b?.key||'');
 if(!key)return [];
 const pequeno=/home-rank|sp-person|sp7/.test(extraClass);
 const formas=pequeno?['com-moldura','retrato-hub','pin-padrao']:['corpo-inteiro'];
 return formas.map(forma=>packImageUrl(key,'principais',`${forma}.webp`)).filter(Boolean);
}
function brawlerImageMarkup(b,extraClass=''){
 const hubPortrait=b.key?`https://cdn.brawlhub.gg/assets/brawler-portraits/${slugKey(b.key)}.webp`:null;
 const externas=(/home-rank/.test(extraClass)?[b.imageUrl2,b.imageUrl,b.modelImageUrl,b.imageUrl3,hubPortrait]:[b.modelImageUrl,b.imageUrl2,b.imageUrl,b.imageUrl3,hubPortrait]).map(safeImageUrl).filter(Boolean);
 const candidates=[...packPrincipaisCandidates(b,extraClass),...externas];
 const unique=[...new Set(candidates)];
 const [fc1,fc2]=brawlerColor(b.id||b.releaseNumber||b.name.length);
 const fallback=`<span class="brawler-character-fallback unavailable" style="--fallback-a:${fc1};--fallback-b:${fc2}" role="img" aria-label="Retrato de ${esc(b.name)} indisponível"><b>${esc(initials(b.name))}</b><small>${esc(b.name)}</small></span>`;
 if(!unique.length)return `<span class="brawler-character-fallback standalone unavailable" style="--fallback-a:${fc1};--fallback-b:${fc2}" role="img" aria-label="Retrato de ${esc(b.name)} indisponível"><b>${esc(initials(b.name))}</b><small>${esc(b.name)}</small></span>`;
 const eager=/home-rank|sp-rank|vacancy|duel|athlete|collection|member-profile/.test(extraClass);
 return `<img class="brawler-character ${extraClass}" src="${esc(unique[0])}"${unique.length>1?` data-fallbacks="${esc(JSON.stringify(unique.slice(1)))}"`:''} alt="${esc(b.name)}" loading="${eager?'eager':'lazy'}" decoding="async" referrerpolicy="no-referrer">${fallback}`;
}
window.starParkBrawlerArtCandidates=b=>{if(!b)return[];const hub=b.key?`https://cdn.brawlhub.gg/assets/brawler-portraits/${slugKey(b.key)}.webp`:null;return [...new Set([...packPrincipaisCandidates(b),...[b.modelImageUrl,b.imageUrl2,b.imageUrl,hub,b.imageUrl3].map(safeImageUrl).filter(Boolean)])];};
window.starParkBrawlerPortraitMarkup=(name,extraClass='')=>{const b=findRosterBrawler(name);return b?brawlerImageMarkup(b,extraClass):`<span class="brawler-character-fallback unavailable">${name?'Retrato indisponível':'Sem representante'}</span>`;};
function brawlerOwner(b){return members.find(m=>m.representedBrawlerName===b.name)||null;}
function brawlerCard(b){
 const [c1,c2]=brawlerColor(b.id||b.releaseNumber||b.name.length),state=b.status||'AVAILABLE',rarityColor=/^#[0-9a-fA-F]{6}$/.test(b.rarityColor||'')?b.rarityColor:'#f6bd4e';
 const owner=brawlerOwner(b);
 const ownerLine=owner?`<button class="brawler-card-owner" type="button" data-player-profile="${esc(owner.id)}"><span class="brawler-card-owner-text">Representado por <b>${esc(owner.displayName)}</b></span><span>VER PERFIL</span></button>`
   :state==='UNAVAILABLE'?`<span class="brawler-card-owner is-quiet">Representado · perfil não público</span>`
   :state==='RESERVED'?`<span class="brawler-card-owner is-quiet">Reservado · candidatura em análise</span>`
   :`<span class="brawler-card-owner is-open">Vaga aberta na House</span>`;
 const action=state==='AVAILABLE'
   ?`<button class="brawler-apply-btn" type="button" data-apply-brawler="${esc(b.key)}">CANDIDATAR-ME COM ${esc(b.name.toUpperCase())}</button>`
   :`<span class="brawler-apply-btn is-closed" aria-disabled="true">${state==='RESERVED'?'VAGA RESERVADA':'VAGA OCUPADA'}</span>`;
 return `<article class="brawler-card-v2" style="--card-a:${c1};--card-b:${c2};--rarity-color:${rarityColor}"><button class="brawler-card-hit" type="button" data-brawler-detail="${esc(b.key)}" aria-label="Ver detalhes de ${esc(b.name)}"><span class="brawler-card-top"><span class="brawler-rarity-chip">${esc(rarityLabel(b.rarity))}</span><span class="brawler-card-number">${b.orderNumber?`#${String(b.orderNumber).padStart(2,'0')}`:'★'}</span></span><span class="brawler-card-art" style="--card-a:${c1};--card-b:${c2}">${brawlerImageMarkup(b)}<i class="brawler-art-glow"></i></span><span class="brawler-card-bottom"><span class="brawler-card-name">${esc(b.name)}</span><span class="brawler-card-class">${esc(classLabel(b.class))}</span><span class="brawler-card-state state-${state.toLowerCase()}"><i></i>${brawlerStateLabel(state)}</span></span><span class="brawler-open-label">VER PERSONAGEM</span></button><div class="brawler-card-foot">${ownerLine}${action}</div></article>`;
}
function renderVacancyWall(){
 const host=$('#brawlerVacancyWall');if(!host)return;
 const counts={AVAILABLE:0,RESERVED:0,UNAVAILABLE:0};roster.forEach(b=>{counts[b.status||'AVAILABLE']=(counts[b.status||'AVAILABLE']||0)+1;});
 const open=roster.filter(b=>(b.status||'AVAILABLE')==='AVAILABLE');
 const featured=open.slice(0,3);
 host.innerHTML=`<div class="vacancy-wall-copy"><span class="vacancy-kicker">ARENA REPLAY · MURAL DE VAGAS</span><h2>${fmt(counts.AVAILABLE)} vagas <em>abertas.</em></h2><p>Escolha um Brawler disponível e candidate-se para representar a House. Reservados aguardam análise e representados já têm dono na arena.</p><div class="vacancy-counts"><span class="is-open"><b>${fmt(counts.AVAILABLE)}</b>DISPONÍVEIS</span><span class="is-reserved"><b>${fmt(counts.RESERVED)}</b>RESERVADOS</span><span class="is-taken"><b>${fmt(counts.UNAVAILABLE)}</b>REPRESENTADOS</span></div><button class="vacancy-cta" type="button" data-vacancy-filter>VER SÓ AS VAGAS ABERTAS</button></div><div class="vacancy-wall-art">${featured.map((b,i)=>`<span class="vacancy-star vacancy-star-${i+1}">${brawlerImageMarkup(b,'vacancy-brawler')}<small>${esc(b.name)}</small></span>`).join('')||'<span class="vacancy-empty">Todas as vagas estão ocupadas ou reservadas neste momento.</span>'}</div>`;
}
document.addEventListener('click',event=>{
 const apply=event.target.closest('[data-apply-brawler]');
 if(apply){closeBrawlerDetail();setPage('recruit');const select=$('#recruitBrawler');if(select){select.value=apply.dataset.applyBrawler;select.dispatchEvent(new Event('change',{bubbles:true}));}setTimeout(()=>$('#applicationForm')?.scrollIntoView({behavior:'smooth',block:'start'}),60);return;}
 if(event.target.closest('[data-vacancy-filter]')){const filter=$('#brawlerStateFilter');if(filter){filter.value='AVAILABLE';renderBrawlers();}$('#brawlerGrid')?.scrollIntoView({behavior:'smooth',block:'start'});}
});
function renderBrawlers(){
 const term=($('#brawlerSearch')?.value||'').trim().toLocaleLowerCase('pt-BR'),stateFilter=$('#brawlerStateFilter')?.value||'all',rarity=$('#brawlerRarityFilter')?.value||'all',klass=$('#brawlerClassFilter')?.value||'all',sort=$('#brawlerSort')?.value||'id';
 let list=roster.filter(b=>`${b.name} ${b.id||''} ${classLabel(b.class)} ${rarityLabel(b.rarity)} ${brawlerStateLabel(b.status||'AVAILABLE')} ${b.representative||''}`.toLocaleLowerCase('pt-BR').includes(term)&&(stateFilter==='all'||(b.status||'AVAILABLE')===stateFilter)&&(rarity==='all'||b.rarity===rarity)&&(klass==='all'||b.class===klass));
 list.sort((x,y)=>sort==='name'?x.name.localeCompare(y.name,'pt-BR'):(x.sortOrder??x.id??(16000000+(x.releaseNumber||999999)))-(y.sortOrder??y.id??(16000000+(y.releaseNumber||999999))));
 $('#brawlerGrid').innerHTML=list.length?list.map(brawlerCard).join(''):'<div class="empty-box" style="grid-column:1/-1"><span>⌕</span><b>Nenhum personagem encontrado.</b><p>Limpe algum filtro ou tente outro nome.</p></div>';
 $('#catalogShown').textContent=`${list.length} de ${roster.length} personagens`;renderVacancyWall();
}
$('#brawlerSearch').addEventListener('input',renderBrawlers);$('#brawlerStateFilter').addEventListener('change',renderBrawlers);$('#brawlerSort').addEventListener('change',renderBrawlers);$('#brawlerRarityFilter').addEventListener('change',renderBrawlers);$('#brawlerClassFilter').addEventListener('change',renderBrawlers);
function renderHeroBrawlerCast(){
 const host=$('#heroBrawlerCast');if(!host||!roster.length)return;
 const preferred=['Shelly','Colt','Spike'];const chosen=preferred.map(n=>roster.find(b=>b.name.toLowerCase()===n.toLowerCase())).filter(Boolean);
 const list=(chosen.length>=3?chosen:roster.slice(0,3));
 host.innerHTML=list.slice(0,3).map((b,i)=>`<span class="hero-brawler hero-brawler-${i+1}">${brawlerImageMarkup(b)}</span>`).join('');
 if(list.length)host.closest('.hero-scene')?.classList.add('has-live-brawlers');
}
// 7.7.6 — Banco de imagens completo da House no detalhe do Brawler:
// formas principais, habilidades, prestígio, skins e pins. O catálogo
// compacto só carrega ao abrir o detalhe (zero peso na carga inicial,
// zero cota do Firestore). As imagens moram fora do repositório: a base
// vem do catálogo (hospedagem externa publicada: star-park-imagens.pages.dev).
let bancoImagensCatalog = null, bancoImagensPromise = null, brawlerDetailToken = 0;
function loadBancoImagensCatalog() {
  if (bancoImagensCatalog) return Promise.resolve(bancoImagensCatalog);
  if (!bancoImagensPromise) {
    bancoImagensPromise = fetch('/banco-imagens.json?v=7.7.9')
      .then(r => { if (!r.ok) throw new Error('catálogo indisponível'); return r.json(); })
      .then(catalog => { bancoImagensCatalog = catalog; return catalog; })
      .catch(error => { bancoImagensPromise = null; throw error; });
  }
  return bancoImagensPromise;
}
const FORMA_LABELS = { 'corpo-inteiro': 'Corpo inteiro', 'arte-grande': 'Arte grande', 'arte-quadrada': 'Arte quadrada', 'retrato-largo': 'Retrato largo', 'retrato-largo-2': 'Retrato largo 2', 'retrato-hub': 'Retrato', 'com-moldura': 'Com moldura', 'sem-moldura': 'Sem moldura', 'pin-padrao': 'Pin padrão', 'skin-padrao-quadrada': 'Skin padrão', 'arte-extra': 'Arte extra' };
const HABILIDADE_LABELS = { acessorio: 'Acessório', 'poder-de-estrela': 'Poder de estrela', hipercarga: 'Hipercarga' };
function bancoImagensSectionMarkup(b, entry, base) {
  const img = (categoria, file, alt, cls = '') => `<img class="${cls}" src="${esc(`${base}${b.key}/${categoria}/${file}`)}" alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  const formas = (entry?.m || []).filter(forma => /^[a-z0-9-]+$/.test(forma || ''));
  const habilidades = (entry?.h || []).filter(([tipo, , file]) => HABILIDADE_LABELS[tipo] && /^[a-z0-9-]+\.webp$/i.test(file || ''));
  const prestigio = (entry?.r || []).filter(nivel => Number.isInteger(nivel) && nivel >= 0);
  const skins = (entry?.s || []).filter(([, file]) => /^[a-z0-9-]+\.webp$/i.test(file || ''));
  const pins = (entry?.p || []).filter(id => Number.isInteger(id) && id > 0);
  const head = (title, count, extra = '') => `<div class="skins-pins-head banco-head"><h3>${title} <span class="skins-pins-count">${count}</span></h3>${extra}</div>`;
  const vazio = texto => `<p class="skins-pins-empty">${texto}</p>`;

  const formaTiles = formas.map(forma => `<span class="forma-tile"><span class="forma-art">${img('principais', `${forma}.webp`, `${FORMA_LABELS[forma] || forma} de ${b.name}`)}</span><b>${esc(FORMA_LABELS[forma] || forma)}</b></span>`).join('');
  const habilidadeTiles = habilidades.map(([tipo, nome, file]) => `<span class="habilidade-tile"><span class="habilidade-art">${img('habilidades', file, `${HABILIDADE_LABELS[tipo]} ${nome} de ${b.name}`)}</span><b>${esc(nome)}</b><small>${esc(HABILIDADE_LABELS[tipo])}</small></span>`).join('');
  const prestigioTiles = prestigio.map(nivel => `<span class="prestigio-tile"><span class="prestigio-art">${img('prestigio', `prestigio-${String(nivel).padStart(2, '0')}.webp`, `Prestígio nível ${nivel} de ${b.name}`)}</span><b>Nível ${nivel}</b></span>`).join('');
  const skinCards = skins.map(([name, file]) => {
    const src = `${base}${b.key}/skins/${file}`;
    return `<button class="skin-card" type="button" data-skin-open data-skin-name="${esc(name)}" data-skin-src="${esc(src)}" aria-label="Ampliar a skin ${esc(name)}"><span class="skin-art"><img src="${esc(src)}" alt="Skin ${esc(name)} de ${esc(b.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span><b>${esc(name)}</b></button>`;
  }).join('');
  const pinTiles = pins.map(id => `<span class="pin-tile">${img('pins', `pin-${id}.webp`, `Pin de ${b.name}`)}</span>`).join('');
  const search = skins.length > 12
    ? `<label class="skin-search"><span class="sr-only">Buscar skin de ${esc(b.name)}</span><input type="search" data-skin-search placeholder="Buscar skin…" autocomplete="off"></label>` : '';

  return head('FORMAS', formas.length)
    + (formas.length ? `<div class="forma-grid">${formaTiles}</div>`
      : vazio(`Ainda não tem formas de ${esc(b.name)} no banco da House. Quando chegarem, aparecem aqui.`))
    + head('HABILIDADES', habilidades.length)
    + (habilidades.length ? `<div class="habilidade-grid">${habilidadeTiles}</div>`
      : vazio(`Ainda não tem habilidades de ${esc(b.name)} no banco da House. Quando chegarem, aparecem aqui.`))
    + head('PRESTÍGIO', prestigio.length)
    + (prestigio.length ? `<div class="prestigio-grid">${prestigioTiles}</div>`
      : vazio(`Ainda não tem prestígio de ${esc(b.name)} no banco da House. Quando chegar, aparece aqui.`))
    + head('SKINS', skins.length, search)
    + (skins.length ? `<div class="skin-grid">${skinCards}</div><p class="skins-pins-empty" data-skin-none hidden>Nenhuma skin com esse nome.</p>`
      : vazio(`Ainda não tem skins de ${esc(b.name)} no banco da House. Quando chegarem, aparecem aqui.`))
    + head('PINS', pins.length)
    + (pins.length ? `<div class="pin-grid">${pinTiles}</div>`
      : vazio(`Ainda não tem pins de ${esc(b.name)} no banco da House. Quando chegarem, aparecem aqui.`))
    + `<p class="skins-pins-note">Banco de imagens da House. Toque numa skin para ampliar.</p>`
    + `<div class="skin-lightbox" data-skin-lightbox hidden role="dialog" aria-label="Skin ampliada"><button class="skin-lightbox-close" type="button" data-skin-close aria-label="Fechar skin ampliada">×</button><img alt="" data-skin-lightbox-img><b data-skin-lightbox-name></b></div>`;
}
async function fillBancoImagens(b, token) {
  const host = document.getElementById('bancoImagensSection');
  if (!host) return;
  try {
    const catalog = await loadBancoImagensCatalog();
    if (token !== brawlerDetailToken) return;
    const base = String(window.STAR_PARK_IMAGE_BASE || catalog.base || 'https://star-park-imagens.pages.dev/').replace(/\/?$/, '/');
    host.innerHTML = bancoImagensSectionMarkup(b, catalog.brawlers?.[b.key], base);
  } catch {
    if (token !== brawlerDetailToken) return;
    host.innerHTML = '<h3>BANCO DE IMAGENS</h3><p class="skins-pins-empty">Não consegui carregar o banco de imagens agora. Fecha e abre de novo pra tentar outra vez.</p>';
  }
}
document.addEventListener('click', event => {
  const card = event.target.closest('[data-skin-open]');
  const section = document.getElementById('bancoImagensSection');
  if (card && section) {
    const box = section.querySelector('[data-skin-lightbox]');
    if (box) {
      box.querySelector('[data-skin-lightbox-img]').src = card.dataset.skinSrc;
      box.querySelector('[data-skin-lightbox-img]').alt = `Skin ${card.dataset.skinName}`;
      box.querySelector('[data-skin-lightbox-name]').textContent = card.dataset.skinName;
      box.hidden = false;
    }
    return;
  }
  if (event.target.closest('[data-skin-close]') || event.target.matches('[data-skin-lightbox]')) {
    const box = section?.querySelector('[data-skin-lightbox]');
    if (box) box.hidden = true;
  }
});
document.addEventListener('input', event => {
  const input = event.target.closest('[data-skin-search]');
  if (!input) return;
  const section = document.getElementById('bancoImagensSection');
  const term = input.value.trim().toLocaleLowerCase('pt-BR');
  let visible = 0;
  section?.querySelectorAll('.skin-card').forEach(card => {
    const show = !term || card.dataset.skinName.toLocaleLowerCase('pt-BR').includes(term);
    card.hidden = !show;
    if (show) visible++;
  });
  const none = section?.querySelector('[data-skin-none]');
  if (none) none.hidden = visible > 0;
});
function openBrawlerDetail(key){
 const b=roster.find(x=>x.key===key);if(!b)return;
 const modal=$('#brawlerModal'),host=$('#brawlerDetailBody');const [c1,c2]=brawlerColor(b.id||b.releaseNumber||1),rarityColor=/^#[0-9a-fA-F]{6}$/.test(b.rarityColor||'')?b.rarityColor:'#f6bd4e';
 const powerUps=(arr,title)=>arr?.length?`<section class="brawler-detail-section"><h3>${title}</h3><div class="brawler-ability-grid">${arr.map(x=>`<article class="brawler-ability">${x.imageUrl?`<img class="brawler-ability-icon" src="${esc(safeImageUrl(x.imageUrl)||'')}" alt="${esc(x.name||title)}" loading="lazy">`:''}<span><b>${esc(x.name)}</b><small>${esc(x.description||'Descrição não informada.')}</small></span></article>`).join('')}</div></section>`:'';
 host.innerHTML=`<div class="brawler-detail-layout" style="--card-a:${c1};--card-b:${c2};--rarity-color:${rarityColor}"><div class="brawler-detail-art">${brawlerImageMarkup(b,'brawler-detail-character')}<span class="brawler-rarity-chip">${esc(rarityLabel(b.rarity))}</span></div><div class="brawler-detail-copy"><span class="kicker">ENCICLOPÉDIA DA ARENA ${b.orderNumber?`• #${String(b.orderNumber).padStart(2,'0')}`:''}</span><h2 id="brawlerModalTitle">${esc(b.name)}</h2><div class="brawler-detail-badges"><span>${esc(classLabel(b.class))}</span><span class="brawler-card-state state-${(b.status||'AVAILABLE').toLowerCase()}"><i></i>${brawlerStateLabel(b.status||'AVAILABLE')}</span></div><p>${esc(b.description||'Descrição deste personagem ainda não está disponível no catálogo.')}</p>${b.representative?`<div class="brawler-representative">Representante da House: <b>${esc(b.representative)}</b></div>`:''}${(b.status||'AVAILABLE')==='AVAILABLE'?`<button class="brawler-apply-btn brawler-apply-detail" type="button" data-apply-brawler="${esc(b.key)}">CANDIDATAR-ME COM ${esc(b.name.toUpperCase())}</button>`:''}</div></div>${powerUps(b.starPowers,'PODERES DE ESTRELA')}${powerUps(b.gadgets,'ACESSÓRIOS')}<section class="brawler-detail-section skins-pins" id="bancoImagensSection" style="--card-a:${c1};--card-b:${c2}" aria-live="polite"><h3>BANCO DE IMAGENS</h3><p class="skins-pins-empty">Carregando o banco de imagens da House…</p></section><p class="brawler-source-note">Dados do catálogo do jogo. A disponibilidade para representação é controlada pela administração STAR PARK.</p>`;
 modal.hidden=false;document.body.classList.add('modal-open');$('#brawlerModalClose').focus();fillBancoImagens(b,++brawlerDetailToken);
}
function closeBrawlerDetail(){const modal=$('#brawlerModal');if(modal){modal.hidden=true;document.body.classList.remove('modal-open');}}
$('#brawlerModalClose').addEventListener('click',closeBrawlerDetail);$('#brawlerModal').addEventListener('click',e=>{if(e.target===$('#brawlerModal'))closeBrawlerDetail();});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const box=document.querySelector('[data-skin-lightbox]:not([hidden])');if(box){box.hidden=true;return;}closeBrawlerDetail();});
document.addEventListener('click',e=>{const card=e.target.closest('[data-brawler-detail]');if(card)openBrawlerDetail(card.dataset.brawlerDetail);});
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

const showingNote=(shown,total,label='')=>total>shown?`<p class="ha-note" style="color:inherit;opacity:.8">Mostrando ${fmt(shown)} de ${fmt(total)}${label?' '+label:''}.</p>`:'';
const eventRegistrationsCount=e=>e.registrationsCount??(Array.isArray(e.registrations)?e.registrations.length:null);
function eventMarkup(e){return `<article class="event-card"><div class="event-date"><strong>${esc(String(e.date||'').slice(8,10)||'—')}</strong><small>${esc(dateLabel(e.date).split(' ')[1]||'')}</small></div><div class="event-main"><b>${esc(e.title)}</b><small>${esc(e.type||'Evento')} · ${esc(e.time||'Horário a definir')}</small><p>${esc(e.description||'Sem descrição adicional.')}</p><span class="event-status">${e.limit?`${fmt(eventRegistrationsCount(e))}/${fmt(e.limit)} participantes`:`${fmt(eventRegistrationsCount(e))} participante(s) · inscrições abertas`}</span></div></article>`;}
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
$('#applicationForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;if(!form.reportValidity())return;const body=Object.fromEntries(new FormData(form));body.privacyAcknowledged=form.elements.privacyAcknowledged.checked;const btn=$('#submitApplication');btn.disabled=true;setFeedback('#applicationFeedback','Enviando sua candidatura com segurança…');try{const r=await api('/api/applications',{method:'POST',body:JSON.stringify(body)});form.reset();setFeedback('#applicationFeedback',`Candidatura recebida! Protocolo ${r.protocol||'registrado'}. Guarde o protocolo e o código privado mostrados na tela.`);document.dispatchEvent(new CustomEvent('starpark:application-submitted',{detail:r}));toast('Candidatura enviada.');await loadPublic();}catch(err){setFeedback('#applicationFeedback',err.message,true);}finally{btn.disabled=false;}});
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
  const rarity = rarityLabel(catalog?.rarity);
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
  const equipmentDetails=[...(b.gadgets||[]).map(x=>'Acessório: '+(x.name||'disponível')),...(b.starPowers||[]).map(x=>'Poder de estrela: '+(x.name||'disponível')),...(b.gears||[]).map(x=>'Equipamento: '+(x.name||'disponível'))];
  const equipmentIcons=[...(b.gadgets||[]).map(x=>({item:x,kind:'Acessório',catalog:(catalog?.gadgets||[]).find(y=>Number(y.id)===Number(x.id))})),...(b.starPowers||[]).map(x=>({item:x,kind:'Poder de estrela',catalog:(catalog?.starPowers||[]).find(y=>Number(y.id)===Number(x.id))})),...(b.gears||[]).filter(x=>Number(x.id)>0).map(x=>({item:x,kind:'Equipamento',catalog:{name:x.name,imageUrl:`https://cdn.brawlify.com/gears/regular/${Number(x.id)}.png`}}))].filter(x=>x.catalog?.imageUrl);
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
      <div class="member-brawler-foot"><span>${equipment ? `✦ ${equipment} melhoria(s) informada(s)` : 'Coleção oficial'}</span><span>${catalog?.class ? esc(classLabel(catalog.class)) : 'Brawl Stars'}</span></div>${equipmentIcons.length?`<span class="member-brawler-icons">${equipmentIcons.map(x=>`<img src="${esc(safeImageUrl(x.catalog.imageUrl)||'')}" alt="${esc(x.kind+': '+(x.catalog.name||x.item.name||''))}" title="${esc(x.kind+': '+(x.catalog.name||x.item.name||''))}" loading="lazy">`).join('')}</span>`:''}${equipmentDetails.length?`<small class="member-brawler-equipment-detail">${equipmentDetails.map(esc).join(' · ')}</small>`:''}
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
  $('#memberDashboard').innerHTML=`
   <article class="member-card"><small>TROFÉUS ATUAIS</small><b>${fmt(m.currentTrophies)}</b><p>Última mudança registrada: ${m.lastSyncedAt?dateTime(m.lastSyncedAt):'nunca registrada'}</p></article>
   <article class="member-card"><small>MARCO INICIAL</small><b>${m.baselineTrophies==null?'Pendente':fmt(m.baselineTrophies)}</b><p>${m.baselineCapturedAt?`Capturado em ${dateTime(m.baselineCapturedAt)}`:'Aguardando consulta oficial.'}</p></article>
   <article class="member-card"><small>EVOLUÇÃO</small><b>${evolution==null?'—':`${evolution>=0?'+':''}${fmt(evolution)}`}</b><p>Diferença desde sua entrada na House.</p></article>
   <article class="member-card"><small>RECORDE DE TROFÉUS</small><b>${fmt(stats.highestTrophies)}</b><p>Maior marca informada pela API oficial.</p></article>
   <article class="member-card"><small>VITÓRIAS 3X3</small><b>${fmt(stats.victories3v3)}</b><p>Contador oficial do perfil.</p></article>
   <article class="member-card"><small>VITÓRIAS SOLO / DUO</small><b>${fmt(stats.victoriesSolo!=null&&stats.victoriesDuo!=null?Number(stats.victoriesSolo)+Number(stats.victoriesDuo):null)}</b><p>Solo: ${fmt(stats.victoriesSolo)} · Duo: ${fmt(stats.victoriesDuo)}</p></article>
   <article class="member-card"><small>NÍVEL DE EXPERIÊNCIA</small><b>${fmt(stats.experienceLevel)}</b><p>${fmt(stats.experiencePoints)} pontos de experiência.</p></article>
   <article class="member-card"><small>BRAWLERS DESBLOQUEADOS</small><b>${fmt(stats.brawlerCount)}</b><p>Personagens no perfil oficial.</p></article>
   <article class="member-card"><small>MAIOR TROFÉU EM UM BRAWLER</small><b>${fmt(stats.maxBrawlerTrophies)}</b><p>${esc(stats.maxBrawlerName||'Sem dado de Brawler')}</p></article>
   <article class="member-card"><small>RECORDE NO ROBÔ CHEFÃO</small><b>${fmt(stats.bestRoboRumbleTime)}</b><p>Melhor tempo registrado pelo perfil.</p></article>
   <article class="member-card"><small>RECORDE DE BRAWLER GIGANTE</small><b>${fmt(stats.bestTimeAsBigBrawler)}</b><p>Melhor registro informado pela API.</p></article>
   <article class="member-card"><small>DESAFIO DE CAMPEONATO</small><b>${stats.championshipQualified==null?'—':stats.championshipQualified?'Classificado':'Não classificado'}</b><p>Estado atual no perfil oficial.</p></article>
   <article class="member-card"><small>PARTIDAS OBSERVADAS</small><b>${fmt(battle.totalObserved||0)}</b><p>Histórico capturado pelo Star Park, sem duplicatas.</p></article>`;
  const repArt=findRosterBrawler(m.representedBrawlerName);
  $('#memberProfileContent').innerHTML=`<div class="member-profile-hero"><span class="member-profile-art">${repArt?brawlerImageMarkup(repArt,'member-profile-character'):`<span class="brawler-character-fallback unavailable"><b>${esc(initials(m.representedBrawlerName||m.displayName))}</b><small>${esc(m.representedBrawlerName||'Sem representante')}</small></span>`}<span class="member-profile-art-name">${esc((m.representedBrawlerName||'STAR PARK').toUpperCase())}</span></span><span class="player-meta"><strong>${esc(m.displayName)}</strong><small>${esc(m.gameNickname||'')}</small><small>Representa <b>${esc(m.representedBrawlerName||'Brawler não informado')}</b>${repArt?` · ${esc(classLabel(repArt.class))} · ${esc(rarityLabel(repArt.rarity))}`:''}</small></span></div><p><b>Brawler representante:</b> ${esc(m.representedBrawlerName||'—')}</p><p class="member-representative-note">O Brawler representante é definido pela administração da House. Para pedir ajuste, fale com a administração.</p><p><b>Tag:</b> ${m.playerTag?`${esc(tagLabel(m.playerTag))}`:'Oculta conforme configuração'}</p><p><b>Clube:</b> ${esc(cleanDisplayName(stats.club?.name)||'Sem clube informado')}${stats.club?.tag?` · #${esc(stats.club.tag)}`:''}</p><p><b>Maior troféu individual:</b> ${fmt(stats.maxBrawlerTrophies)} · ${esc(stats.maxBrawlerName||'—')}</p><p><b>Desafio de campeonato:</b> ${stats.championshipQualified==null?'Não informado':stats.championshipQualified?'Classificado':'Não classificado'}</p><p><b>Na House desde:</b> ${dateTime(m.joinedAt)}</p><p><b>Status da sincronização:</b> ${esc(genericStatusLabel(m.apiSyncStatus||'PENDING'))}${m.apiSyncError?` · ${esc(m.apiSyncError)}`:''}</p>`;
  const pf=$('#memberProfileForm');pf.elements.displayName.value=m.displayName||'';if(pf.elements.profileTitle)pf.elements.profileTitle.value=m.profileTitle||'';if(pf.elements.bio)pf.elements.bio.value=m.bio||'';if(pf.elements.avatar&&m.avatar&&['⭐','🏆','🎮','⚡','🌟','🚀'].includes(m.avatar))pf.elements.avatar.value=m.avatar;if(pf.elements.profileTheme)pf.elements.profileTheme.value=m.profileTheme||'blue';$('#memberProfileContent').classList.remove('sp-theme-blue','sp-theme-purple','sp-theme-gold','sp-theme-green');$('#memberProfileContent').classList.add(`sp-theme-${m.profileTheme||'blue'}`);pf.elements.public.checked=m.publicProfileSettings?.public!==false;pf.elements.showNickname.checked=m.publicProfileSettings?.showNickname!==false;pf.elements.showTag.checked=m.publicProfileSettings?.showTag===true;pf.elements.showEvolution.checked=m.publicProfileSettings?.showEvolution!==false;
  $('#memberTrophyContent').innerHTML=`
   <article class="metric-card metric-gold"><div class="metric-top"><span>TROFÉUS ATUAIS</span><b>🏆</b></div><strong>${fmt(m.currentTrophies)}</strong><small>API oficial</small></article>
   <article class="metric-card metric-purple"><div class="metric-top"><span>RECORDE</span><b>✦</b></div><strong>${fmt(stats.highestTrophies)}</strong><small>Maior quantidade de troféus</small></article>
   <article class="metric-card metric-blue"><div class="metric-top"><span>EVOLUÇÃO</span><b>⚡</b></div><strong>${evolution==null?'—':`${evolution>=0?'+':''}${fmt(evolution)}`}</strong><small>Desde sua entrada</small></article>
   <article class="metric-card"><div class="metric-top"><span>VITÓRIAS 3X3</span><b>⚔</b></div><strong>${fmt(stats.victories3v3)}</strong><small>API oficial</small></article>
   <article class="metric-card"><div class="metric-top"><span>VITÓRIAS SOLO</span><b>◈</b></div><strong>${fmt(stats.victoriesSolo)}</strong><small>API oficial</small></article>
   <article class="metric-card"><div class="metric-top"><span>VITÓRIAS DUO</span><b>◈</b></div><strong>${fmt(stats.victoriesDuo)}</strong><small>API oficial</small></article>
   <article class="metric-card"><div class="metric-top"><span>NÍVEL</span><b>★</b></div><strong>${fmt(stats.experienceLevel)}</strong><small>${fmt(stats.experiencePoints)} XP</small></article>
   <article class="metric-card"><div class="metric-top"><span>BRAWLERS</span><b>♟</b></div><strong>${fmt(stats.brawlerCount)}</strong><small>Desbloqueados</small></article>
   <article class="metric-card"><div class="metric-top"><span>PARTIDAS OBSERVADAS</span><b>🎮</b></div><strong>${fmt(battle.totalObserved||0)}</strong><small>Desde a coleta do Star Park</small></article>
   ${memberBrawlerCardsMarkup(m.brawlers||[])}
   <div class="game-panel" style="grid-column:1/-1"><div class="panel-head"><div><span class="kicker">BATALHAS CAPTURADAS</span><h3>Últimas partidas observadas</h3></div><span class="count-bubble">${fmt((m.recentBattleHistory||[]).length)}</span></div><div class="admin-list compact-list">${(m.recentBattleHistory||[]).map(b=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(b.brawlerName)} · ${esc(modeLabel(b.mode))}</b><small>${esc(b.map||'Mapa não informado')} · ${esc(({victory:'Vitória',defeat:'Derrota',draw:'Empate',placement:b.rank?b.rank+'º lugar':'Colocação registrada'}[String(b.result||'').toLowerCase()]||cleanDisplayName(b.result)||'Resultado indisponível'))} · ${dateTime(b.battleTime||b.observedAt)}</small></div><span class="status-tag">${b.trophyChange==null?'':`${b.trophyChange>0?'+':''}${b.trophyChange} troféus`}</span></article>`).join('')||'<div class="empty-box">A API ainda não forneceu partidas para registrar.</div>'}</div><p class="footnote">A API oficial disponibiliza um Battle Log recente, não um histórico vitalício. O Star Park guarda apenas partidas que conseguiu observar após a ativação da coleta.</p></div>`;
  const eventsHtml=(r.events||[]).map(e=>`${eventMarkup(e)}${e.isRegistered?`<button class="mini-action danger" data-cancel-event="${esc(e.id)}">CANCELAR INSCRICAO</button>`:`<button class="mini-action primary" data-register-event="${esc(e.id)}">INSCREVER-SE</button>`}`).join('');
  $('#memberEventContent').innerHTML=eventsHtml||'<div class="empty-box">Nenhum evento publicado.</div>';
  $('#memberNewsContent').innerHTML=(r.announcements||[]).map(newsMarkup).join('')||'<div class="empty-box">Nenhum comunicado interno.</div>';
 }catch(e){toast(e.message);setPage('member-gate');}
}
$('#memberProfileForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body={displayName:f.elements.displayName.value,profileTitle:f.elements.profileTitle?.value||'',bio:f.elements.bio?.value||'',avatar:f.elements.avatar?.value||'',profileTheme:f.elements.profileTheme?.value||'blue',public:f.elements.public.checked,showNickname:f.elements.showNickname.checked,showTag:f.elements.showTag.checked,showEvolution:f.elements.showEvolution.checked};try{await api('/api/member/profile',{method:'POST',body:JSON.stringify(body)});setFeedback('#memberProfileFeedback','Perfil atualizado.');await loadMemberPortal();await loadPublic();}catch(err){setFeedback('#memberProfileFeedback',err.message,true);}});
$('#privacyRequestForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/member/privacy-request',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});e.currentTarget.reset();setFeedback('#privacyMemberFeedback','Solicitação registrada para análise.');}catch(err){setFeedback('#privacyMemberFeedback',err.message,true);}});
document.addEventListener('click',async e=>{const reg=e.target.closest('[data-register-event]');const cancel=e.target.closest('[data-cancel-event]');if(reg||cancel){try{await api(cancel?'/api/member/event-registration/cancel':'/api/member/event-registration',{method:'POST',body:JSON.stringify({eventId:cancel?cancel.dataset.cancelEvent:reg.dataset.registerEvent})});toast(cancel?'Inscricao cancelada.':'Inscricao registrada.');await loadMemberPortal();}catch(err){toast(err.message);}}});
async function loadAdminData(){
 if(!auth.user||!canOpenAdminArea())return;
 if(isRecruiterOnly()){
  const [apps,pending]=await Promise.allSettled([api('/api/admin/applications'),api('/api/admin/recruiter/gender-pending')]);
  admin={...admin,overview:{pendingApplications:apps.status==='fulfilled'?(apps.value.items||[]).length:0,genderRegularizationComplete:pending.status==='fulfilled'&&pending.value.complete===true},applications:apps.status==='fulfilled'?apps.value.items||[]:[],members:[],monitoring:[],monitoringSummary:{},genderPending:pending.status==='fulfilled'?pending.value.items||[]:[]};
  if(apps.status==='rejected')toast(apps.reason.message);
  renderPeople();applyRoleVisibility();return;
 }const first=['overview','applications','members','monitoring'];const rest=['events','announcements','audit','users','account-requests','privacy','settings'];const firstResults=await Promise.allSettled(first.map(p=>api(`/api/admin/${p}`)));const fval=i=>firstResults[i].status==='fulfilled'?firstResults[i].value:{};if(firstResults[0].status==='rejected'){toast(firstResults[0].reason.message);return;}admin={...admin,overview:fval(0),applications:fval(1).items||[],members:fval(2).items||[],monitoring:fval(3).items||[],monitoringSummary:fval(3).summary||{}};renderAdmin();applyRoleVisibility();const results=await Promise.allSettled(rest.map(p=>api(`/api/admin/${p}`)));const val=i=>results[i].status==='fulfilled'?results[i].value:{};admin={...admin,events:val(0).items||[],announcements:val(1).items||[],audit:val(2).items||[],users:val(3).items||[],accountRequests:val(4).items||[],privacy:val(5).items||[],settings:val(6).settings||{}};renderAdmin();applyRoleVisibility();}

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
  clubSyncMonitorTimer=setInterval(()=>{void pollClubData();},30000);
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
    await new Promise(resolve=>setTimeout(resolve,5000));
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
   <text x="4" y="${top+4}" fill="#7890a4" font-size="10">${fmt(max)}</text><text x="4" y="${height-bottom}" fill="#7890a4" font-size="10">${fmt(min)}</text>
   <text x="${left}" y="${height-6}" fill="#91a2b1" font-size="9">${esc(first.label||'Início')}</text><text x="${width-right}" y="${height-6}" text-anchor="end" fill="#91a2b1" font-size="9">${esc(last.label||'Atual')}</text>
  </svg><div class="sp-club-chart-foot"><span>Menor: ${fmt(min)}</span><span>Maior: ${fmt(max)}</span><span>${points.length} registro(s) de variação</span></div></div>`;
}
function clubTypeLabel(value){return ({open:'Aberto',inviteOnly:'Somente convite',closed:'Fechado'}[value]||value||'Não informado');}
function clubRoleLabel(value){return ({president:'Presidente',vicepresident:'Vice-presidente',senior:'Veterano',member:'Membro'}[String(value||'').toLowerCase()]||cleanDisplayName(value)||'Membro');}
function renderClubPage(){
 const items=clubData.items||[],summary=clubData.summary||{},sync=clubData.sync||{};
 const stats=[['CLUBES ATIVOS',summary.clubs||0],['JOGADORES NOS CLUBES',summary.members||0],['CADASTRADOS NO STAR PARK',summary.registeredMembers||0],['NÃO CADASTRADOS',summary.unregisteredMembers||0],['MEMBROS STAR PARK FORA DOS CLUBES',summary.siteMembersWithoutClub||0],['TROFÉUS SOMADOS',fmt(summary.totalTrophies||0)]];
 $('#clubOverview').innerHTML=stats.map(([label,value])=>`<div class="admin-kpi"><small>${esc(label)}</small><b>${value}</b></div>`).join('');
 $('#clubNetworkChart').innerHTML=lineChartMarkup(networkClubTrendPoints(items),'Evolução total de troféus da Rede de Clubes');
 $('#clubSyncStatus').textContent=sync.inProgress?'ATUALIZAÇÃO EM ANDAMENTO':sync.lastSyncAt?'ATUALIZADO EM '+dateTime(sync.lastSyncAt):items.some(club=>club.lastSyncedAt)?'ÚLTIMA ATUALIZAÇÃO '+dateTime(items.map(club=>club.lastSyncedAt).filter(Boolean).sort().at(-1)):'AGUARDANDO PRIMEIRA ATUALIZAÇÃO';
 $('#clubSyncNote').textContent=sync.lastError||`Atualização automática a cada ${sync.intervalMinutes||30} minutos. Última consulta: ${sync.lastSyncAt?dateTime(sync.lastSyncAt):'ainda não realizada'}.`;
 $('#clubList').innerHTML=items.length?items.map(club=>{
  const members=Array.isArray(club.members)?club.members:[],delta=club.trophyHistory?.length>1?Number(club.trophyHistory.at(-1).trophies)-Number(club.trophyHistory.at(-2).trophies):null;
  const deltaLabel=delta===null?'Aguardando variação':delta>0?'+'+fmt(delta):delta<0?'−'+fmt(Math.abs(delta)):'Sem alteração',vacancies=Math.max(0,30-members.length);
  const memberRows=members.map(player=>`<article class="sp-club-member-row"><span class="sp-club-member-initial">${esc(initials(player.name))}</span><span class="sp-club-member-info"><b>${esc(cleanDisplayName(player.name))}</b><small>${esc(tagLabel(player.tag))} · ${fmt(player.trophies)} troféus · ${esc(clubRoleLabel(player.role))}${player.nameColor&&/^#[0-9a-fA-F]{6}$/.test(player.nameColor)?` · <span class="sp-name-color" style="background:${esc(player.nameColor)}" title="Cor do nome no jogo"></span>`:''}</small>
   ${player.registered?`<small>${player.starParkMember?.brawlerName?'Brawler representante: '+esc(player.starParkMember.brawlerName):''}${player.starParkMember?.contactPhone?' · Contato: '+esc(player.starParkMember.contactPhone):''}</small>`:'<span class="sp-club-unregistered">Não cadastrado no Star Park</span>'}</span></article>`).join('');
  return `<article class="sp-club-card"><header class="sp-club-card-head"><span class="sp-club-emblem">✦<small>${club.badgeId===null?'SP':esc(club.badgeId)}</small></span><span class="sp-club-title"><b>${esc(cleanDisplayName(club.name))}</b><small>${esc(tagLabel(club.tag))} · ${esc(clubTypeLabel(club.type))}</small></span><span class="sp-club-trophy-total">🏆 ${fmt(club.trophies)}</span></header>
   <p class="sp-club-description">${esc(cleanDisplayName(club.description)||'Este clube não possui descrição cadastrada.')}</p>
   <div class="sp-club-facts"><span><b>${members.length}/30</b><small>MEMBROS</small></span><span><b>${vacancies}</b><small>VAGAS</small></span><span><b>${fmt(club.requiredTrophies)}</b><small>MÍN. DE TROFÉUS</small></span><span><b class="${delta>0?'is-up':delta<0?'is-down':'is-flat'}">${deltaLabel}</b><small>VARIAÇÃO RECENTE</small></span></div>
   <div class="sp-club-member-meter"><span style="width:${Math.min(100,members.length/30*100)}%"></span></div>
   <details class="sp-club-chart-details" open><summary>EVOLUÇÃO DOS TROFÉUS</summary>${lineChartMarkup(clubTrendPoints(club),`Troféus de ${cleanDisplayName(club.name)}`)}</details>
   <details class="sp-club-members-details" open><summary>MEMBROS DO CLUBE <em>${members.length}</em></summary><div class="sp-club-members-list">${memberRows||'<div class="sp-club-chart-empty">A API não retornou integrantes.</div>'}</div></details>
   <footer class="sp-club-card-foot"><span>Última atualização: ${dateTime(club.lastSyncedAt)}</span><span>${club.lastSyncError?'Falha: '+esc(club.lastSyncError):'API sincronizada'}</span></footer></article>`;
 }).join(''):'<div class="empty-box"><b>Nenhum clube cadastrado ainda.</b><p>Adicione a tag de um clube oficial para acompanhar integrantes, troféus, vagas e histórico de saídas.</p></div>';
 const outside=clubData.siteMembersWithoutClub||[];
 $('#clubOutsideList').innerHTML=outside.length?outside.map(member=>`<div class="sp-club-simple-row"><b>${esc(member.displayName)}</b><small>${esc(tagLabel(member.playerTag))} · ${esc(member.brawlerName||'Brawler não informado')} · ${fmt(member.trophies)} troféus</small></div>`).join(''):'<div class="sp-club-chart-empty">Nenhum membro ativo fora dos clubes registrados, ou ainda não há dados.</div>';
 const exits=clubData.exitHistory||[];
 $('#clubExitList').innerHTML=exits.length?exits.map(exit=>`<div class="sp-club-simple-row"><b>${esc(cleanDisplayName(exit.playerName))} <small>${esc(tagLabel(exit.playerTag))}</small></b><small>Saiu de ${esc(cleanDisplayName(exit.clubName))} (${esc(tagLabel(exit.clubTag))}) · ${dateTime(exit.leftAt)} · ${fmt(exit.trophies)} troféus · ${esc(clubRoleLabel(exit.role))}</small></div>`).join(''):'<div class="sp-club-chart-empty">Nenhuma saída detectada desde o início do monitoramento.</div>';
 $('#clubRosterExportSummary').textContent=`${items.length} clube(s) · ${summary.members||0} jogadores únicos · ${summary.unregisteredMembers||0} sem cadastro Star Park`;
}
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
 let text='';
 try{
  text=buildClubRosterExport();
  await copyMemberRosterText(text);
  setFeedback('#clubRosterExportFeedback','Relação da Rede de Clubes copiada.');toast('Relação dos clubes copiada.');
 }catch(error){
  if(text&&showCopyFallbackText('#clubRosterExportFeedback',text))toast('Copie o texto na caixa abaixo.');
  else setFeedback('#clubRosterExportFeedback','Não foi possível copiar automaticamente. Tente de novo.',true);
 }
});

function applyRoleVisibility(){const owner=userHasRole('OWNER');const moderator=userHasRole('MODERATOR');const recruiter=isRecruiterOnly();$('#adminNav').querySelectorAll('.nav-item').forEach(item=>{const page=item.dataset.page;const adminOnly=['admin-settings','admin-privacy','admin-api','admin-member-accounts','admin-clubs'];item.style.display=(recruiter&&page!=='admin-people')||(page==='admin-team'&&moderator)||(adminOnly.includes(page)&&moderator)?'none':'';});$('#staffForm').style.display=owner?'':'none';$('#staffList').style.display=owner?'':'none';const passwordPanel=$('#passwordAccountsPanel');if(passwordPanel)passwordPanel.style.display=owner?'':'none';$('#staffMemberLink').style.display='';const memberSelect=$('#staffMemberSelect');if(memberSelect)memberSelect.required=$('#staffRole').value==='MEMBER';}

function renderAdmin(){const o=admin.overview||{};$('#pendingCount').textContent=o.pendingApplications||0;$('#pendingCount').title=`${o.pendingApplications||0} em aberto de ${(admin.applications||[]).length} candidaturas`;$('#adminOverview').innerHTML=`<div class="admin-kpi"><small>CANDIDATURAS EM ABERTO</small><b>${fmt(o.pendingApplications||0)}</b></div><div class="admin-kpi"><small>MEMBROS ATIVOS</small><b>${fmt(o.activeMembers||0)}</b></div><div class="admin-kpi"><small>BRAWLERS REPRESENTADOS</small><b>${fmt(roster.filter(b=>b.status==='UNAVAILABLE').length)}</b></div><div class="admin-kpi"><small>BASELINES PENDENTES</small><b>${fmt(o.baselinePending||0)}</b></div><div class="admin-alert">⚠ ${o.apiFailures?`${o.apiFailures} membro(s) com falha/pendência de sincronização.`:'Sem falhas de sincronização registradas.'} ${o.upcomingEvents||0} evento(s) próximo(s).</div><div class="admin-alert">🔐 Acesso atual: ${esc(roleName(auth.user.role,auth.user))}. Ações são verificadas no servidor.</div>`;renderPeople();renderAdminBrawlers();renderAdminEvents();renderAdminAnnouncements();renderStaff();renderRecruiterAdminPanel();renderPasswordAccounts();renderOwnerPromotion();if(auth.user?.primaryOwner){const nav=$('#masterNavItem');if(nav)nav.hidden=false;renderMaster();}renderAccountRequests();renderAudit();renderPrivacy();renderApiStatus();renderSettings();populateMessageRecipients();}
function statusLabel(s){return ({PENDING:'Pendente',IN_REVIEW:'Em análise',NEEDS_INFORMATION:'Aguardando informação',APPROVED:'Aprovada',AWAITING_WHATSAPP:'Aguardando WhatsApp',ACTIVE:'Ativa',REJECTED:'Rejeitada',CANCELLED:'Cancelada'}[s]||s);}
// 7.6.11 fusão: uma lista só de pessoas. Quem espera (candidatura em
// aberto) vem primeiro, do mais antigo para o mais novo, para ninguém
// ficar esquecido. Depois os membros: ativos primeiro (desatualizados
// na frente, para sincronizar logo), suspensos e participação encerrada.
// Candidaturas rejeitadas/canceladas ficam no fim, com o botão de ocultar.
// O monitoramento mora dentro do cartão do membro; os números gerais
// ficam no "Números da casa", no topo da mesma página.
// 7.6.12: desatualizado DE VERDADE é só quem nunca foi capturado ou cuja
// última conferência falhou (pendente, erro ou limite da API). A data da
// última mudança pode ser antiga sem problema: quando nada muda, a casa
// não grava de novo, para economizar a cota — e o perfil continua certo.
// PARCIAL (perfil conferido, só o histórico de batalhas faltou) não conta.
function peopleIsStale(member){
 if(!member||!member.currentTrophiesCapturedAt)return true;
 return !['OK','PARTIAL'].includes(member.apiSyncStatus||'PENDING');
}
function peopleSyncLabel(member){
 if(peopleIsStale(member))return 'DESATUALIZADO';
 return member.apiSyncStatus==='PARTIAL'?'PARCIAL':'ATUALIZADO';
}
function peopleSearchText(value){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}
function peopleLinkedApplication(member){
 const clean=value=>String(value||'').replace(/^#/,'').replace(/\s+/g,'').toUpperCase();
 const approved=item=>item&&!item.archivedAt&&item.status==='ACTIVE'&&Array.isArray(item.history)&&item.history.slice().reverse().find(entry=>['APPROVED','REJECTED','CANCELLED'].includes(entry?.status))?.status==='APPROVED';
 const app=admin.applications.find(item=>item.id===member.applicationId)||admin.applications.find(item=>approved(item)&&clean(item.playerTag)===clean(member.playerTag));
 const linked=Boolean(app&&approved(app)&&(app.id===member.applicationId||clean(app.playerTag)===clean(member.playerTag)));
 return {app:linked?app:null,linked,tagDiverged:Boolean(linked&&clean(app.playerTag)&&clean(app.playerTag)!==clean(member.playerTag))};
}
function peopleFact(label,value){
 return `<span><small>${label}</small><b>${esc(value==null||value===''?'Não informado':value)}</b></span>`;
}
const GENDER_LABELS={FEMININO:'Feminino',MASCULINO:'Masculino',NAO_BINARIO:'Não binário',OUTRO:'Outro',PREFIRO_NAO_INFORMAR:'Prefiro não informar'};
const genderLabel=value=>GENDER_LABELS[value]||null;
const genderOptionsHtml='<option value="">Escolher gênero…</option>'+Object.entries(GENDER_LABELS).map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
// 7.7.8: lista rápida dos ADMs — só quem ainda não tem gênero registrado
// (candidatura esperando ou membro), sem inventar nada e sem travar ninguém.
function genderRegularizePanel(waiting,members,monitoringById){
 // Lista de uma vez só: depois que todas forem reguladas, nunca mais aparece.
 if(admin.overview?.genderRegularizationComplete)return '';
 if(isRecruiterOnly()){
  const rows=admin.genderPending||[];
  if(!rows.length)return '';
  return `<section class="sp-gender-panel" aria-label="Regularizar gênero"><div class="sp-gender-head"><b>★ Regularizar gênero</b><span>${rows.length} pessoa(s) sem gênero registrado. Escolha e salve — rapidinho, sem travar ninguém.</span></div>${rows.map(r=>`<div class="sp-gender-row" data-gender-row="${r.kind}:${esc(r.id)}"><div><b>${esc(r.name)}</b><small>${esc(r.detail)}</small></div><select data-gender-select aria-label="Gênero de ${esc(r.name)}">${genderOptionsHtml}</select><button type="button" class="mini-action primary" data-regularize-gender="${r.kind}:${esc(r.id)}">SALVAR</button></div>`).join('')}</section>`;
 }
 const rows=[];
 for(const a of waiting){
  if(!('gender' in a)||a.gender)continue;
  rows.push({kind:'application',id:a.id,name:a.displayName,detail:'Candidatura esperando · '+tagLabel(a.playerTag)});
 }
 for(const m of members){
  if(m.status==='LEFT')continue;
  const mon=monitoringById.get(m.id)||{};
  const app=peopleLinkedApplication(m).app;
  const gender=('gender' in mon?mon.gender:(m.gender||app?.gender));
  if(gender===undefined||gender)continue;
  rows.push({kind:'member',id:m.id,name:m.displayName,detail:'Membro · '+tagLabel(m.playerTag)});
 }
 if(!rows.length)return '';
 return `<section class="sp-gender-panel" aria-label="Regularizar gênero"><div class="sp-gender-head"><b>★ Regularizar gênero</b><span>${rows.length} pessoa(s) sem gênero registrado. Escolha e salve — rapidinho, sem travar ninguém.</span></div>${rows.map(r=>`<div class="sp-gender-row" data-gender-row="${r.kind}:${esc(r.id)}"><div><b>${esc(r.name)}</b><small>${esc(r.detail)}</small></div><select data-gender-select aria-label="Gênero de ${esc(r.name)}">${genderOptionsHtml}</select><button type="button" class="mini-action primary" data-regularize-gender="${r.kind}:${esc(r.id)}">SALVAR</button></div>`).join('')}</section>`;
}
function peopleWaitingCard(a){
 let actions='';
 if(a.status==='PENDING')actions='<button class="mini-action primary" data-app-status="IN_REVIEW">INICIAR ANÁLISE</button>';
 if(a.status==='IN_REVIEW')actions='<button class="mini-action" data-app-status="NEEDS_INFORMATION">PEDIR INFO</button><button class="mini-action primary" data-app-status="APPROVED">APROVAR</button><button class="mini-action danger" data-app-status="REJECTED">RECUSAR</button>';
 if(a.status==='NEEDS_INFORMATION')actions='<button class="mini-action primary" data-app-status="IN_REVIEW">RETOMAR ANÁLISE</button><button class="mini-action danger" data-app-status="REJECTED">RECUSAR</button>';
 if(a.status==='APPROVED')actions='<button class="mini-action primary" data-app-status="AWAITING_WHATSAPP">AGUARDAR WHATSAPP</button>';
 if(a.status==='AWAITING_WHATSAPP')actions='<button class="mini-action primary" data-confirm-whatsapp>CONFIRMAR ENTRADA E ATIVAR</button><button class="mini-action danger" data-app-status="REJECTED">RECUSAR</button>';
 if(!isRecruiterOnly()&&['REJECTED','CANCELLED'].includes(a.status))actions+='<button type="button" class="mini-action" data-archive-app="'+esc(a.id)+'">OCULTAR CANDIDATURA</button>';
 const representative=roster.find(item=>String(item.id)===String(a.desiredBrawlerId)||item.key===a.desiredBrawlerKey);
 const representativePack=representative?packPrincipaisCandidates(representative,'sp-person-brawler'):[];
 const representativeExternal=[representative?.imageUrl,representative?.imageUrl2,representative?.imageUrl3,representative?.modelImageUrl].map(safeImageUrl).filter(Boolean);
 const representativeCandidates=[...representativePack,...representativeExternal];
 const representativeImage=representativeCandidates[0];
 const avatar=representativeImage?`<b>${esc(initials(a.displayName))}</b><img src="${esc(representativeImage)}"${representativeCandidates.length>1?` data-fallbacks="${esc(JSON.stringify(representativeCandidates.slice(1)))}"`:''} alt="${esc(representative.name)}" loading="lazy">`:esc(initials(a.displayName));
 const waiting=PEOPLE_WAITING.includes(a.status);
 return `<article class="sp-person-card ${waiting?'is-waiting':'is-closed'}" data-person-kind="application" data-id="${esc(a.id)}">
  <div class="sp-person-head"><span class="sp-person-avatar">${avatar}</span>
   <div class="sp-person-title"><b>${esc(a.displayName)}</b><small>${esc(a.gameNickname||'Sem nickname')} · ${esc(tagLabel(a.playerTag))}</small></div>
   <span class="status-tag ${a.status==='REJECTED'?'warn':''}">${esc(statusLabel(a.status))}</span></div>
  <p class="sp-person-kind">${waiting?'★ Esperando entrar':'Candidatura encerrada'} · enviada em ${esc(dateTime(a.submittedAt))}</p>
  <div class="sp-person-facts">
   ${peopleFact('BRAWLER PEDIDO',a.desiredBrawlerName)}
   ${peopleFact('FAIXA ETÁRIA',a.ageRange)}
   ${'gender' in a?peopleFact('GÊNERO',genderLabel(a.gender)):''}
   ${a.phone?peopleFact('TELEFONE',a.phone):''}
   ${peopleFact('TROFÉUS NA CANDIDATURA',a.trophiesAtApplication==null?null:fmt(a.trophiesAtApplication))}
   ${peopleFact('CLUBE',cleanDisplayName(a.clubAtApplication)||null)}
   ${peopleFact('CONSULTA NA API',genericStatusLabel(a.apiLookupStatus))}
  </div>
  ${a.createdByAdmin?'<span class="application-source-admin">CANDIDATURA REGISTRADA PELA ADMINISTRAÇÃO</span>':''}
  ${a.playerStatsAtApplication?`<details class="application-api-details"><summary>ESTATÍSTICAS DA API</summary><small>Vitórias 3v3: ${fmt(a.playerStatsAtApplication.victories3v3)} · Solo: ${fmt(a.playerStatsAtApplication.victoriesSolo)} · Duo: ${fmt(a.playerStatsAtApplication.victoriesDuo)} · Brawlers: ${fmt(a.playerStatsAtApplication.brawlerCount)} · Nível: ${fmt(a.playerStatsAtApplication.experienceLevel)}</small><small>Brawlers no perfil${(a.brawlersAtApplication||[]).length>6?` (mostrando 6 de ${fmt((a.brawlersAtApplication||[]).length)})`:''}: ${(a.brawlersAtApplication||[]).slice(0,6).map(b=>`${esc(b.name)} (${fmt(b.trophies)})`).join(' · ')||'Não informado'}</small></details>`:''}
  <div class="sp-person-actions">${actions||'<span class="status-tag">Sem ação pendente</span>'}</div>
 </article>`;
}
function peopleTrophyLine(history){
 const data=(Array.isArray(history)?history:[]).filter(item=>item.trophies!==null&&item.trophies!==undefined&&Number.isFinite(Number(item.trophies))&&item.capturedAt).slice(-180);
 if(data.length<2)return '<div class="sp-monitor-empty">Ainda não há dois registros de troféus para desenhar uma linha de evolução.</div>';
 const values=data.map(item=>Number(item.trophies)),min=Math.min(...values),max=Math.max(...values),span=Math.max(1,max-min);
 const coords=values.map((v,i)=>`${(i/(values.length-1)*100).toFixed(2)},${(44-(v-min)/span*36).toFixed(2)}`).join(' ');
 const first=values[0],last=values.at(-1),delta=last-first;
 const yFirst=(44-(first-min)/span*36).toFixed(2),yLast=(44-(last-min)/span*36).toFixed(2);
 return `<div class="sp-monitor-line-wrap"><svg viewBox="0 0 100 50" preserveAspectRatio="none" role="img" aria-label="Evolução de troféus registrada: de ${fmt(first)} para ${fmt(last)} troféus"><polygon points="0,45 ${coords} 100,45" fill="#6852ca" opacity=".16"/><line x1="0" y1="45" x2="100" y2="45" stroke="currentColor" opacity=".18" vector-effect="non-scaling-stroke"/><polyline points="${coords}" fill="none" stroke="currentColor" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><circle cx="0" cy="${yFirst}" r="2.2" fill="#168fe8" stroke="#fff" stroke-width="1"/><circle cx="100" cy="${yLast}" r="2.6" fill="#ffb703" stroke="#fff" stroke-width="1"/></svg><div><small>${fmt(first)} → ${fmt(last)} troféus</small><strong>${delta>0?'+':''}${fmt(delta)}</strong></div><small>${esc(dateTime(data[0].capturedAt))} — ${esc(dateTime(data.at(-1).capturedAt))} · ${data.length} observações</small></div>`;
}
function peopleMemberMonitoring(member,summary){
 const periodDays=peoplePeriod||null;
 const history=(member.trophyHistory||[]).filter(item=>item.trophies!==null&&item.trophies!==undefined&&Number.isFinite(Number(item.trophies))&&item.capturedAt&&(!periodDays||Date.parse(item.capturedAt)>=Date.now()-periodDays*86400000));
 const deltas=history.slice(1).map((item,index)=>Number(item.trophies)-Number(history[index].trophies));
 const gained=deltas.filter(value=>value>0).reduce((sum,value)=>sum+value,0),lost=deltas.filter(value=>value<0).reduce((sum,value)=>sum+Math.abs(value),0);
 const delta=history.length>=2?Number(history.at(-1).trophies)-Number(history[0].trophies):null;
 const comparison=[7,30,90].map(days=>{const points=(member.trophyHistory||[]).filter(item=>item.trophies!==null&&item.trophies!==undefined&&item.capturedAt&&Number.isFinite(Number(item.trophies))&&Date.parse(item.capturedAt)>=Date.now()-days*86400000);return {days,value:points.length>=2?Number(points.at(-1).trophies)-Number(points[0].trophies):null};});
 const battles=(member.battleHistory||[]).filter(item=>!periodDays||Date.parse(item.battleTime||item.observedAt||0)>=Date.now()-periodDays*86400000);
 const wins=battles.filter(item=>String(item.result||'').toLowerCase()==='victory').length;
 const losses=battles.filter(item=>String(item.result||'').toLowerCase()==='defeat').length;
 const owned=Array.isArray(member.brawlers)?member.brawlers:[];
 const lastSync=member.currentTrophiesCapturedAt||null;const lastAttempt=member.lastSyncAttemptAt||null;
 const representativeOptions=roster.map(item=>`<option value="${esc(item.key)}" ${(item.key===member.representedBrawlerKey||(item.id!=null&&String(item.id)===String(member.representedBrawlerId))||item.name===member.representedBrawlerName)?'selected':''}>${esc(item.name)}</option>`).join('');
 return `<details class="sp-person-monitor"><summary>Monitoramento completo <span>Troféus, atividade, coleção e cópias</span></summary>
  <div class="sp-monitor-facts">
   <span><small>SALDO DE TROFÉUS</small><b>${delta===null?'Histórico insuficiente':`${delta>0?'+':''}${fmt(delta)}`}</b></span>
   <span><small>TROFÉUS GANHOS / PERDIDOS</small><b>${history.length<2?'Sem histórico':`+${fmt(gained)} / -${fmt(lost)}`}</b></span>
   <span><small>PARTIDAS OBSERVADAS</small><b>${battles.length||'Sem registros'}</b></span>
   <span><small>VITÓRIAS / DERROTAS</small><b>${battles.length?`${wins} / ${losses}`:'Sem registros'}</b></span>
   <span><small>BRAWLERS NA COLEÇÃO</small><b>${member.playerStats?.brawlerCount==null?'Sem dado':fmt(member.playerStats.brawlerCount)}</b></span>
   <span><small>NÍVEL</small><b>${fmt(member.playerStats?.experienceLevel)}</b></span>
  </div>
  <div class="sp-person-monitor-text">
   <p><b>Vitórias 3x3:</b> ${fmt(member.playerStats?.victories3v3)} · <b>Comparação de troféus:</b> ${comparison.map(x=>`${x.days} dias: ${x.value===null?'histórico insuficiente':`${x.value>0?'+':''}${fmt(x.value)}`}`).join(' · ')}</p>
   <p><b>Comparação com a média dos membros ativos:</b> ${member.currentTrophies==null||summary.averageTrophies==null?'Sem dados suficientes':`${Number(member.currentTrophies)-Number(summary.averageTrophies)>0?'+':''}${fmt(Number(member.currentTrophies)-Number(summary.averageTrophies))} troféus em relação à média de ${fmt(summary.averageTrophies)}`}</p>
   <p><b>Modos observados:</b> ${Object.entries(member.battleUsage?.modes||{}).map(([name,count])=>`${esc(modeLabel(name))} (${fmt(count)})`).join(' · ')||'Sem dados observados'}</p>
   <p><b>Brawlers usados no período coletado:</b> ${Object.entries(member.battleUsage?.brawlers||{}).map(([name,count])=>`${esc(name)} (${fmt(count)})`).join(' · ')||'Sem dados observados'}</p>
   <div class="sp-monitor-owned">${owned.map(b=>`<span><b>${esc(b.name)}</b> · ${b.trophies==null?'—':fmt(b.trophies)} troféus · Poder ${b.power==null?'—':esc(b.power)}<small>${[...(b.gadgets||[]).map(x=>'Acessório: '+(x.name||'disponível')),...(b.starPowers||[]).map(x=>'Poder de estrela: '+(x.name||'disponível')),...(b.gears||[]).map(x=>'Equipamento: '+(x.name||'disponível'))].map(esc).join(' · ')}</small></span>`).join('')||'<small>O perfil não forneceu coleção detalhada nesta consulta.</small>'}</div>
   <p><b>Últimas ações administrativas relacionadas:</b> ${(member.adminHistory||[]).length?(member.adminHistory||[]).map(entry=>`${esc(entry.action)} · ${esc(entry.detail||'')} · ${esc(entry.actorName||'Sistema')} · ${esc(dateTime(entry.at))}`).join(' | '):'Nenhuma ação vinculada encontrada no registro recente de auditoria.'}</p>
   <p><b>Cosméticos, pins, sprays e ícones:</b> ${Array.isArray(member.cosmetics)&&member.cosmetics.length?member.cosmetics.map(x=>esc(x.name||x)).join(' · '):'Inventário completo não disponibilizado pela API nesta consulta; nenhum item é presumido.'}</p>
   <p><b>Última mudança registrada:</b> ${esc(lastSync?dateTime(lastSync):'Nunca registrada')}${lastAttempt&&lastAttempt!==lastSync?` · <b>Última tentativa de conferência:</b> ${esc(dateTime(lastAttempt))}`:''} · <b>Estado:</b> ${esc(genericStatusLabel(member.apiSyncStatus||'PENDING'))} · ${esc(member.apiSyncError||'Sem erro informado')}</p>
   <p>A casa confere os perfis sozinha de tempos em tempos. Quando nada mudou, ela não grava de novo, para economizar a cota — por isso a data da última mudança pode ser antiga mesmo com o perfil atualizado.</p>
   <p><b>Batalhas:</b> são somente registros recentes observados pelo Star Park; o Battle Log oficial pode atrasar e não representa o histórico completo da conta.</p>
  </div>
  <div class="sp-monitor-actions">
   <label>Alterar Brawler representante<select data-representative-select>${representativeOptions}</select></label>
   <button type="button" class="mini-action primary" data-set-representative>ATUALIZAR BRAWLER</button>
   <button type="button" class="mini-action" data-copy-registration>COPIAR FICHA</button>
   <button type="button" class="mini-action" data-copy-exit>COPIAR AVISO DE SAÍDA</button>
   <button type="button" class="mini-action" data-hide-member>OCULTAR</button>
  </div>
 </details>`;
}
function peopleMemberCard(member,monitoring,summary){
 const m={...member,...(monitoring||{})};
 const {app,linked,tagDiverged}=peopleLinkedApplication(member);
 const stale=peopleIsStale(m);
 const lastChange=m.currentTrophiesCapturedAt||null;
 const syncLabel=peopleSyncLabel(m);
 const lastPair=(m.trophyHistory||[]).filter(item=>Number.isFinite(Number(item.trophies))).slice(-2);
 const suddenDrop=lastPair.length===2?Number(lastPair[1].trophies)-Number(lastPair[0].trophies)<-500:false;
 const portrait=window.starParkBrawlerPortraitMarkup?.(m.representedBrawlerName,'sp-person-brawler')||'';
 const avatar=portrait?`<span class="sp-person-avatar sp-person-portrait">${portrait}</span>`:`<span class="sp-person-avatar">${esc(['⭐','🏆','🎮','⚡','🌟','🚀'].includes(m.avatar)?m.avatar:initials(m.displayName))}</span>`;
 const phone=m.contactPhone||app?.phone||null;
 const ageRange=m.ageRange||app?.ageRange||null;
 const club=cleanDisplayName(m.playerStats?.club?.name)||cleanDisplayName(app?.clubAtApplication)||null;
 let actions='';
 if(m.status==='ACTIVE')actions=`<button class="mini-action" data-correct-member="${esc(m.id)}">CORRIGIR</button><button class="mini-action primary" data-sync-member="${esc(m.id)}">SINCRONIZAR</button><button class="mini-action" data-member-status="SUSPENDED" data-id="${esc(m.id)}">SUSPENDER</button><button class="mini-action danger" data-member-status="LEFT" data-id="${esc(m.id)}">ENCERRAR</button>`;
 else if(m.status==='SUSPENDED'){
  const current=roster.find(b=>b.key===m.representedBrawlerKey);
  const taken=current&&current.status!=='AVAILABLE';
  const free=roster.filter(b=>b.status==='AVAILABLE');
  actions=`${taken?`<label class="reactivate-brawler"><small>O Brawler ${esc(m.representedBrawlerName||'atual')} já está com outra pessoa. Escolha um Brawler livre para reativar:</small><select data-reactivate-brawler="${esc(m.id)}"><option value="">Escolher Brawler livre...</option>${free.map(b=>`<option value="${esc(b.key)}">${esc(b.name)}</option>`).join('')}</select></label>`:''}<button class="mini-action" data-correct-member="${esc(m.id)}">CORRIGIR</button><button class="mini-action primary" data-member-status="ACTIVE" data-id="${esc(m.id)}">REATIVAR</button><button class="mini-action danger" data-member-status="LEFT" data-id="${esc(m.id)}">ENCERRAR</button>`;
 }
 else actions=`<button class="mini-action" data-correct-member="${esc(m.id)}">CORRIGIR</button>`;
 if(m.status==='ACTIVE'&&!linked)actions+=`<button type="button" class="mini-action primary" data-register-application="${esc(m.id)}">REGULARIZAR CANDIDATURA</button>`;
 if(m.status==='ACTIVE'&&tagDiverged)actions+=`<button type="button" class="mini-action primary" data-register-application="${esc(m.id)}">SINCRONIZAR TAG DA CANDIDATURA</button>`;
 return `<article class="sp-person-card is-member ${stale&&m.status==='ACTIVE'?'is-stale':''}" data-person-kind="member" data-id="${esc(m.id)}">
  <div class="sp-person-head">${avatar}
   <div class="sp-person-title"><b>${esc(m.displayName)}</b><small>${esc(m.gameNickname||'Nickname não disponível na API')} · ${esc(tagLabel(m.playerTag))}</small></div>
   <span class="sp-person-tags"><span class="status-tag ${m.status==='ACTIVE'?'good':'warn'}">${esc(genericStatusLabel(m.status))}</span><span class="status-tag ${stale?'warn':syncLabel==='PARCIAL'?'':'good'}">${syncLabel}</span></span></div>
  <p class="sp-person-kind">★ Membro da casa · entrada em ${esc(dateTime(m.joinedAt))}</p>
  <div class="sp-person-facts">
   ${peopleFact('REPRESENTANTE',m.representedBrawlerName)}
   ${peopleFact('TROFÉUS',m.currentTrophies==null?null:fmt(m.currentTrophies))}
   ${peopleFact('BASELINE',m.baselineTrophies==null?(m.baselineStatus==='PENDING_CAPTURE'?'Pendente de captura':'Não informado'):`${fmt(m.baselineTrophies)}${m.baselineStatus==='PENDING_CAPTURE'?' · pendente de captura':''}`)}
   ${peopleFact('CLUBE',club)}
   ${peopleFact('FAIXA ETÁRIA (CANDIDATURA VINCULADA)',ageRange)}
   ${('gender' in m||'gender' in (app||{}))?peopleFact('GÊNERO',genderLabel(m.gender||app?.gender)):''}
   ${phone?peopleFact('TELEFONE',phone):''}
   ${peopleFact('ÚLTIMA MUDANÇA REGISTRADA',lastChange?dateTime(lastChange):'Nunca registrado')}
  </div>
  ${stale?`<span class="sp-monitor-alert">A última conferência não deu certo · ${esc(genericStatusLabel(m.apiSyncStatus||'Sem registro'))}</span>`:syncLabel==='PARCIAL'?'<span class="sp-monitor-alert">Perfil atualizado; o histórico de batalhas não veio nesta consulta.</span>':''}
  ${suddenDrop?'<span class="sp-monitor-alert">Queda superior a 500 troféus entre os dois últimos snapshots.</span>':''}
  ${linked?(tagDiverged?'<small class="rank-pending-note">Candidatura vinculada, mas com a tag antiga. Sincronize para deixar tudo igual.</small>':''):'<small class="rank-pending-note">Candidatura não vinculada ou aprovação não localizada.</small>'}
  <div class="sp-person-chart"><div class="sp-person-chart-head"><b>★ Evolução de troféus</b><small>Registros guardados pelo Star Park</small></div>${peopleTrophyLine(m.trophyHistory||[])}</div>
  <div class="sp-person-actions">${actions}</div>
  ${monitoring?peopleMemberMonitoring(m,summary):'<p class="sp-people-note">Monitoramento detalhado indisponível para o seu acesso.</p>'}
 </article>`;
}

// 7.6.11 fusão, rodada dos gráficos: desenhos leves em SVG/CSS com os
// dados que a página já carregou — nada de biblioteca nova, nada de cota.
function peopleDonut(title,note,parts,cap){
 const total=parts.reduce((sum,p)=>sum+p.value,0);
 const radius=34,circumference=2*Math.PI*radius;
 let offset=0;
 const arcs=parts.map(p=>{
  const fraction=total?p.value/total:0;
  const dash=`${(fraction*circumference).toFixed(2)} ${circumference.toFixed(2)}`;
  const arc=`<circle cx="45" cy="45" r="${radius}" fill="none" stroke="${p.color}" stroke-width="13" stroke-dasharray="${dash}" stroke-dashoffset="${(-offset*circumference).toFixed(2)}" transform="rotate(-90 45 45)"/>`;
  offset+=fraction;return arc;
 }).join('');
 const main=parts[0],pct=total?Math.round(main.value/total*100):0;
 const legend=parts.map(p=>`<span><i style="background:${p.color}"></i>${esc(p.label)} <b>${fmt(p.value)}</b></span>`).join('');
 return `<section class="sp-chart-card sp-chart-donut"><h3>${esc(title)}</h3><p>${esc(note)}</p><div class="sp-donut-wrap"><svg viewBox="0 0 90 90" role="img" aria-label="${esc(title)}: ${parts.map(p=>`${esc(p.label)} ${fmt(p.value)}`).join(', ')}"><circle cx="45" cy="45" r="${radius}" fill="none" stroke="#e8f0f7" stroke-width="13"/>${arcs}<text x="45" y="43" text-anchor="middle" class="sp-donut-pct">${total?pct+'%':'—'}</text><text x="45" y="56" text-anchor="middle" class="sp-donut-cap">${esc(cap||main.label)}</text></svg><div class="sp-donut-legend">${legend}</div></div></section>`;
}
function trophyBandsFor(values){
 // Pedido final da Zilene: TODAS as faixas permanentes, sempre
 // visíveis mesmo vazias — 0–15k, 15–30k, 30–45k, 45–60k, 60–75k,
 // 75–90k, 90–100k e uma última faixa única 100k+ juntando todo
 // mundo com mais de cem mil. Nada condicional, nada além de 100k+.
 // Degradê azul→roxo, amarelo nas altas (60k+), destaque na 100k+.
 const defs=[[0,15000],[15000,30000],[30000,45000],[45000,60000],[60000,75000],[75000,90000],[90000,100000],[100000,Infinity]];
 const bands=defs.map(([min,next])=>({label:next===Infinity?'100k+':`${min/1000}–${next/1000}k`,min,max:next===Infinity?Infinity:next-1,count:0,high:min>=60000,top:min>=100000}));
 const low=bands.filter(b=>!b.high);
 bands.forEach((band,i)=>{
  if(band.top){band.color='linear-gradient(180deg,#ffe45c,#ff7a1a)';return;}
  if(band.high){band.color='linear-gradient(180deg,#ffd23f,#ff8a3d)';return;}
  const t=low.length>1?i/(low.length-1):0;
  const mix=(a,b)=>Math.round(a+(b-a)*t);
  band.color=`linear-gradient(180deg,rgb(${mix(53,143)},${mix(196,123)},${mix(243,240)}),rgb(${mix(22,104)},${mix(143,82)},${mix(232,202)}))`;
 });
 return bands;
}
function peopleColumns(title,note,rows){
 const max=Math.max(1,...rows.map(r=>r.value));
 const bars=rows.map(r=>`<div class="sp-column"><b>${fmt(r.value)}</b><div class="sp-column-track"><i style="height:${r.value>0?r.value/max*100:0}%${r.color?`;background:${r.color}`:''}"></i></div><span>${esc(r.label)}</span></div>`).join('');
 return `<section class="sp-chart-card sp-chart-columns sp-chart-wide"><h3>${esc(title)}</h3><p>${esc(note)}</p><div class="sp-columns" style="grid-template-columns:repeat(${rows.length},1fr)" role="img" aria-label="${esc(title)}: ${rows.map(r=>`${esc(r.label)} ${fmt(r.value)}`).join(', ')}">${bars}</div></section>`;
}
function peopleHouseEvolution(active){
 // Soma honesta: em cada dia, entra o último troféu registrado de cada
 // membro até aquele dia. Membro sem registro até o dia fica fora da soma.
 const perMember=active.map(m=>(m.trophyHistory||[])
  .filter(item=>item.capturedAt&&item.trophies!==null&&item.trophies!==undefined&&Number.isFinite(Number(item.trophies)))
  .map(item=>({day:String(item.capturedAt).slice(0,10),value:Number(item.trophies)}))
  .sort((x,y)=>x.day.localeCompare(y.day))).filter(points=>points.length);
 const days=[...new Set(perMember.flatMap(points=>points.map(p=>p.day)))].sort().slice(-60);
 if(days.length<2)return `<section class="sp-chart-card sp-chart-wide"><h3>Evolução dos troféus da casa</h3><p>Aparece quando houver registros em pelo menos dois dias.</p><div class="sp-monitor-empty">Ainda não há dois dias de registros para desenhar a evolução da casa.</div></section>`;
 const series=days.map(day=>{
  let total=0,count=0;
  for(const points of perMember){
   let last=null;
   for(const point of points){if(point.day<=day)last=point.value;else break;}
   if(last!==null){total+=last;count++;}
  }
  return {day,total,count};
 });
 const values=series.map(p=>p.total),min=Math.min(...values),max=Math.max(...values),span=Math.max(1,max-min);
 const coords=series.map((p,i)=>`${(i/(series.length-1)*100).toFixed(2)},${(46-(p.total-min)/span*38).toFixed(2)}`).join(' ');
 const first=series[0],last=series.at(-1),delta=last.total-first.total;
 const dayLabel=day=>{const parts=day.split('-');return `${parts[2]}/${parts[1]}`;};
 return `<section class="sp-chart-card sp-chart-wide"><h3>Evolução dos troféus da casa</h3><p>Soma do último troféu registrado de cada membro até cada dia (${last.count} membro(s) com registro no último dia).</p><div class="sp-house-line"><svg viewBox="0 0 100 52" preserveAspectRatio="none" role="img" aria-label="Evolução dos troféus da casa: de ${fmt(first.total)} para ${fmt(last.total)}"><polygon points="0,47 ${coords} 100,47" fill="#168fe8" opacity=".16"/><polyline points="${coords}" fill="none" stroke="#6852ca" stroke-width="2.6" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><circle cx="100" cy="${(46-(last.total-min)/span*38).toFixed(2)}" r="2.6" fill="#ffb703" stroke="#fff" stroke-width="1"/></svg><div class="sp-house-line-meta"><span>${dayLabel(first.day)} · ${fmt(first.total)}</span><strong class="${delta>0?'is-up':delta<0?'is-down':''}">${delta>0?'+':''}${fmt(delta)} troféus</strong><span>${dayLabel(last.day)} · ${fmt(last.total)}</span></div></div></section>`;
}
// 7.6.12: os clubes oficiais da casa de verdade (Rede de Clubes), com
// jogadores x/30, vagas e troféus — não qualquer clube do perfil.
function peopleOfficialClubsHtml(summary){
 const data=summary&&summary.officialClubs;
 if(!data||!Array.isArray(data.clubs)||!data.clubs.length)
  return '<section class="sp-chart-card"><h3>Clubes oficiais da STAR PARK</h3><p>Nenhum clube oficial cadastrado na Rede de Clubes ainda.</p></section>';
 const rows=data.clubs.map(club=>{
  const players=Number(club.players)||0,capacity=Number(club.capacity)||30;
  const vacancies=Math.max(0,capacity-players);
  return `<div class="sp-club-row"><div class="sp-club-row-head"><b>${esc(club.name)}</b><span>${fmt(players)}/${capacity} jogadores</span></div><div class="sp-club-bar"><i style="width:${Math.min(100,capacity?players/capacity*100:0)}%"></i></div><small>${vacancies?`${vacancies} vaga(s)`:'Lotado'} · ${club.trophies==null?'troféus do clube sem dado':`${fmt(club.trophies)} troféus do clube`} · ${fmt(club.siteMembers||0)} membro(s) da casa aqui</small></div>`;
 }).join('');
 return `<section class="sp-chart-card"><h3>Clubes oficiais da STAR PARK</h3><p>Os clubes cadastrados da casa, com jogadores e vagas. ${fmt(data.siteMembersInside||0)} membro(s) da casa estão nos clubes oficiais e ${fmt(data.siteMembersOutside||0)} estão fora deles.</p>${rows}</section>`;
}
function peopleNumbersHtml(members,monitoring,summary,waitingCount=0){
 const source=monitoring.length?monitoring:members;
 const active=source.filter(m=>m.status==='ACTIVE');
 const ageValues=['12-14','15-17','18-24','25+'].map(age=>({age,count:source.filter(m=>m.ageRange===age).length}));
 const knownAges=ageValues.reduce((sum,x)=>sum+x.count,0);
 const stale=active.filter(peopleIsStale).length;
 const ageChart=ageValues.map(x=>`<div class="sp-monitor-age-row"><span>${x.age}</span><div><i style="width:${knownAges?x.count/knownAges*100:0}%"></i></div><b>${x.count}</b></div>`).join('');
 const trophyValues=active.map(m=>Number(m.currentTrophies)).filter((v,i)=>active[i].currentTrophies!==null&&active[i].currentTrophies!==undefined&&Number.isFinite(v));
 const trophyBands=trophyBandsFor(trophyValues);
 for(const value of trophyValues){const band=trophyBands.find(item=>value>=item.min&&value<=item.max);if(band)band.count++;}
 const knownTrophyMembers=trophyBands.reduce((sum,item)=>sum+item.count,0);
 const updated=active.length-stale;
 const donuts=[
  peopleDonut('Atualizados × desatualizados','Atualizado = a última conferência deu certo, mesmo sem mudança de troféus.',[
   {label:'Atualizados',value:updated,color:'#168fe8'},
   {label:'Desatualizados',value:stale,color:'#ff568b'}],'atualizados'),
  peopleDonut('Esperando × membros','Candidaturas esperando entrar e membros ativos na casa.',[
   {label:'Membros ativos',value:active.length,color:'#6852ca'},
   {label:'Esperando',value:waitingCount,color:'#ffb703'}],'membros')
 ].join('');
 return `<div class="sp-monitor-overview"><article><small>MEMBROS ATIVOS</small><b>${summary.active??active.length}</b></article><article><small>NOVOS (7 DIAS)</small><b>${summary.newLast7Days??'—'}</b></article><article><small>SUSPENSOS</small><b>${summary.suspended??'—'}</b></article><article><small>SAÍDAS REGISTRADAS</small><b>${summary.exitRecords??'—'}</b></article><article><small>TROFÉUS DOS ATIVOS</small><b>${summary.totalTrophies==null?'Sem dado':fmt(summary.totalTrophies)}</b></article><article><small>MÉDIA POR MEMBRO</small><b>${summary.averageTrophies==null?'Sem dado':fmt(summary.averageTrophies)}</b></article></div>
 <div class="sp-charts-grid">${donuts}${peopleOfficialClubsHtml(summary)}${peopleHouseEvolution(active)}${peopleColumns('Distribuição de troféus',`${knownTrophyMembers} membro(s) ativo(s) com troféus conhecidos; dados ausentes ficam fora do cálculo.`,trophyBands.map(item=>({label:item.label,value:item.count,color:item.color})))}
 <section class="sp-chart-card"><h3>Distribuição por faixa etária</h3><p>${monitoring.length?`Fonte: faixa etária da candidatura vinculada de cada membro (todos os status; quem ainda espera e não é membro não entra). ${knownAges} de ${source.length} membro(s) com faixa preenchida.`:'Fonte: faixa etária da candidatura vinculada de cada membro — dado não carregado nesta consulta, então o gráfico não afirma zero.'}</p>${ageChart}</section>
</div>
 <label class="sp-people-period">Período do monitoramento nos cartões<select id="peoplePeriod"><option value="7" ${peoplePeriod===7?'selected':''}>7 dias</option><option value="30" ${peoplePeriod===30?'selected':''}>30 dias</option><option value="90" ${peoplePeriod===90?'selected':''}>90 dias</option><option value="0" ${peoplePeriod===0?'selected':''}>Todo o período coletado</option></select></label>
 <p class="sp-monitor-note">${summary.lastPlayerSync&&summary.lastPlayerSync.at?`Última conferência geral dos perfis: ${esc(dateTime(summary.lastPlayerSync.at))}${summary.lastPlayerSync.ok?' (deu certo)':' (com problema)'}. `:''}Variação = primeiro e último snapshot disponível no período escolhido. “Sem histórico” não significa zero. Batalhas, modos e Brawlers usados são apenas os registros observados pelo Star Park, não estatísticas vitalícias.</p>`;
}
function recruiterAdminPanel(){
 if(isRecruiterOnly()||!userHasRole('ADMIN')||userHasRole('MODERATOR'))return '';
 const accounts=(admin.users||[]).filter(u=>!u.primaryOwner&&!(u.roles||[]).includes('OWNER'));
 if(!accounts.length)return '';
 const rows=accounts.map(u=>{
  const isRec=(u.roles||[]).includes('RECRUITER');
  const label=[...new Set((u.roles||[u.role]).filter(Boolean).map(r=>roleName(r,u)))].join(' + ');
  return `<div class="sp-gender-row"><div><b>${esc(u.name||u.username||'Conta')}</b><small>${u.username?'@'+esc(u.username)+' · ':''}${esc(label)}${u.disabled?' · BLOQUEADA':''}</small></div><button type="button" class="mini-action ${isRec?'danger':'primary'}" data-recruiter-toggle="${esc(u.id)}" data-enabled="${isRec?'0':'1'}" ${!isRec&&u.disabled?'disabled title="Reative a conta antes"':''}>${isRec?'REMOVER RECRUTADOR':'TORNAR RECRUTADOR'}</button></div>`;
 }).join('');
 return `<section class="sp-gender-panel" aria-label="Recrutadores"><div class="sp-gender-head"><b>★ Recrutadores</b><span>Quem tem esse cargo só vê a fila de candidaturas, aprova, confirma a entrada, recusa com motivo e regulariza gênero. Não remove membro, não promove, não apaga e não entra no Gateway.</span></div>${rows}</section>`;
}
function renderRecruiterAdminPanel(){const host=$('#recruiterAdminPanel');if(host)host.innerHTML=recruiterAdminPanel();}
function renderPeople(){
 const host=$('#peopleList');if(!host)return;
 const term=peopleSearchText($('#peopleSearch')?.value||'');
 const monitoringById=new Map((admin.monitoring||[]).map(m=>[m.id,m]));
 const summary=admin.monitoringSummary||{};
 const waiting=admin.applications.filter(a=>PEOPLE_WAITING.includes(a.status))
  .sort((x,y)=>(Date.parse(x.submittedAt||'')||0)-(Date.parse(y.submittedAt||'')||0));
 const closed=admin.applications.filter(a=>['REJECTED','CANCELLED'].includes(a.status))
  .sort((x,y)=>(Date.parse(y.submittedAt||'')||0)-(Date.parse(x.submittedAt||'')||0));
 const statusOrder={ACTIVE:0,SUSPENDED:1,LEFT:2};
 const members=admin.members.slice().sort((x,y)=>{
  const byStatus=(statusOrder[x.status]??3)-(statusOrder[y.status]??3);if(byStatus)return byStatus;
  if(x.status==='ACTIVE'){const staleDiff=Number(peopleIsStale(y))-Number(peopleIsStale(x));if(staleDiff)return staleDiff;}
  return String(x.displayName||'').localeCompare(String(y.displayName||''),'pt-BR');
 });
 const staleActive=members.filter(m=>m.status==='ACTIVE'&&peopleIsStale({...m,...(monitoringById.get(m.id)||{})}));
 const counts={todos:waiting.length+members.length+closed.length,esperando:waiting.length,membros:members.length,desatualizados:staleActive.length};
 const countIds={todos:'#peopleFilterCountTodos',esperando:'#peopleFilterCountEsperando',membros:'#peopleFilterCountMembros',desatualizados:'#peopleFilterCountDesatualizados'};
 for(const [key,selector] of Object.entries(countIds)){const el=$(selector);if(el)el.textContent=counts[key];}
 const pendingEl=$('#peoplePendingCount');if(pendingEl)pendingEl.textContent=waiting.length;
 const activeEl=$('#peopleActiveCount');if(activeEl)activeEl.textContent=members.filter(m=>m.status==='ACTIVE').length;
 const staleEl=$('#peopleStaleCount');if(staleEl)staleEl.textContent=staleActive.length;
 const numbers=$('#peopleNumbers');if(numbers)numbers.innerHTML=isRecruiterOnly()?'':peopleNumbersHtml(members,admin.monitoring||[],summary,waiting.length);
 const matches=(...fields)=>!term||peopleSearchText(fields.filter(Boolean).join(' ')).includes(term);
 let cards=[];
 if(isRecruiterOnly()){
  cards.push(...waiting.filter(a=>matches(a.displayName,a.gameNickname,a.desiredBrawlerName,a.playerTag)).map(a=>peopleWaitingCard(a)));
 } else {
 if(peopleFilter==='todos'||peopleFilter==='esperando')
  cards.push(...waiting.filter(a=>matches(a.displayName,a.gameNickname,a.desiredBrawlerName,a.playerTag)).map(a=>peopleWaitingCard(a)));
 if(peopleFilter==='todos'||peopleFilter==='membros'||peopleFilter==='desatualizados'){
  const pool=peopleFilter==='desatualizados'?staleActive:members;
  cards.push(...pool.filter(m=>matches(m.displayName,m.gameNickname,m.representedBrawlerName,m.playerTag)).map(m=>peopleMemberCard(m,monitoringById.get(m.id),summary)));
 }
 if(peopleFilter==='todos')
  cards.push(...closed.filter(a=>matches(a.displayName,a.gameNickname,a.desiredBrawlerName,a.playerTag)).map(a=>peopleWaitingCard(a)));
 }
 const result=$('#peopleResultCount');
 if(result)result.textContent=`${cards.length} pessoa(s) nesta lista · quem espera vem primeiro, do mais antigo para o mais novo; depois os membros.`;
 const genderPanel=genderRegularizePanel(waiting,members,monitoringById);
 host.innerHTML=genderPanel+(cards.length?cards.join(''):'<div class="empty-box"><span>★</span><b>Ninguém aqui neste filtro.</b><p>Troque o filtro ou limpe a busca para ver todo mundo.</p></div>');
}
function renderApplications(){renderPeople();}
function renderAdminMembers(){renderPeople();}
$('#peopleSearch')?.addEventListener('input',renderPeople);
document.addEventListener('change',e=>{if(e.target.id==='peoplePeriod'){peoplePeriod=Number(e.target.value);renderPeople();}});
$('#spMonitorRefresh')?.addEventListener('click',async()=>{await loadAdminData();toast('Dados atualizados.');});
$('#recruiterAdminPanel')?.addEventListener('click',async e=>{
 const recBtn=e.target.closest('[data-recruiter-toggle]');
 if(!recBtn)return;
 const enabled=recBtn.dataset.enabled==='1';
 if(!confirm(enabled?'Tornar esta conta Recrutadora? Ela só vai mexer com candidaturas.':'Remover o cargo de Recrutador desta conta?'))return;
 recBtn.disabled=true;
 try{await api(`/api/admin/users/${encodeURIComponent(recBtn.dataset.recruiterToggle)}/recruiter`,{method:'POST',body:JSON.stringify({enabled})});toast(enabled?'Cargo de Recrutador concedido.':'Cargo de Recrutador removido.');await loadAdminData();}
 catch(err){toast(err.message);recBtn.disabled=false;}
});
$('#peopleList')?.addEventListener('click',async e=>{
 const genderBtn=e.target.closest('[data-regularize-gender]');
 if(genderBtn){
  const [kind,id]=genderBtn.dataset.regularizeGender.split(/:(.+)/).filter(Boolean);
  const select=genderBtn.closest('[data-gender-row]')?.querySelector('[data-gender-select]');
  const gender=select?.value||'';
  if(!gender){toast('Escolha o gênero primeiro.');select?.focus();return;}
  genderBtn.disabled=true;
  try{
   await api(kind==='member'?`/api/admin/members/${id}/gender`:`/api/admin/applications/${id}/gender`,{method:'POST',body:JSON.stringify({gender})});
   toast('Gênero regularizado. Obrigado!');
   await loadAdminData();
  }catch(err){toast(err.message);genderBtn.disabled=false;}
  return;
 }
 const card=e.target.closest('[data-person-kind]');if(!card)return;
 const btn=e.target.closest('button');if(!btn)return;
 const id=card.dataset.id;
 try{
  if(card.dataset.personKind==='application'){
   if(btn.hasAttribute('data-archive-app')){
    if(!confirm('Ocultar e arquivar esta candidatura? O registro poderá ser restaurado na área de ocultos.'))return;
    await api(`/api/admin/applications/${id}/archive`,{method:'POST',body:'{}'});
   }else if(btn.hasAttribute('data-confirm-whatsapp')){
    if(!confirm('Confirma que este candidato entrou manualmente no grupo de WhatsApp? A ativação captura o baseline agora.'))return;
    await api(`/api/admin/applications/${id}/confirm-whatsapp`,{method:'POST',body:'{}'});
    setPeopleFilter('membros',{render:false});
   }else if(btn.dataset.appStatus){
    const reason=btn.dataset.appStatus==='REJECTED'?prompt('Motivo simples da recusa:')||'':'Ação administrativa';
    await api(`/api/admin/applications/${id}/transition`,{method:'POST',body:JSON.stringify({status:btn.dataset.appStatus,reason})});
   }else return;
   toast('Candidatura atualizada.');
  }else{
   const member=admin.members.find(item=>item.id===id)||{};
   if(btn.hasAttribute('data-register-application')){
    try{const result=await api(`/api/admin/members/${id}/register-application`,{method:'POST',body:'{}'});toast(result.message||'Candidatura vinculada ao membro.');}
    catch(regularizeError){
     if(regularizeError.code!=='REGULARIZATION_DATA_REQUIRED')throw regularizeError;
     const ageRange=prompt('Este membro ainda não tem candidatura. Faixa etária real do jogador (digite exatamente: 12-14, 15-17, 18-24 ou 25+):');if(ageRange===null)return;
     const gender=prompt('Gênero real do jogador (digite exatamente: Feminino, Masculino, Não binário, Outro ou Prefiro não informar):');if(gender===null)return;
     const phone=prompt('Telefone real do jogador com DDD (pode usar parênteses e hífen):');if(phone===null)return;
     if(!confirm('O jogador forneceu os dados e foi informado sobre o uso dessas informações?'))return;
     const result=await api(`/api/admin/members/${id}/register-application`,{method:'POST',body:JSON.stringify({ageRange:ageRange.trim(),gender:gender.trim(),phone:phone.trim(),privacyAcknowledged:true})});
     toast(result.message||'Candidatura aprovada e vinculada ao membro.');
    }
   }else if(btn.hasAttribute('data-sync-member')){
    await api(`/api/admin/members/${id}/sync`,{method:'POST',body:'{}'});toast('Dados do jogador sincronizados.');
   }else if(btn.hasAttribute('data-member-status')){
    const select=card.querySelector('[data-reactivate-brawler]');
    const brawlerId=select?select.value:'';
    if(select&&btn.dataset.memberStatus==='ACTIVE'&&!brawlerId)return toast('Escolha um Brawler livre para reativar este membro.');
    const reason=prompt('Justificativa para esta alteração:')||'';
    if(reason.length<5)return toast('Informe uma justificativa com pelo menos 5 caracteres.');
    await api(`/api/admin/members/${id}/status`,{method:'POST',body:JSON.stringify({status:btn.dataset.memberStatus,reason,...(brawlerId?{brawlerId}:{})})});
    toast(btn.dataset.memberStatus==='ACTIVE'?'Membro reativado.':'Status do membro atualizado.');
   }else if(btn.hasAttribute('data-correct-member')){openMemberCorrect(id);return;}
   else if(btn.hasAttribute('data-set-representative')){
    const select=card.querySelector('[data-representative-select]');
    await api(`/api/admin/members/${encodeURIComponent(id)}/representative-brawler`,{method:'POST',body:JSON.stringify({brawlerId:select.value})});
    toast('Brawler representante atualizado.');
   }else if(btn.hasAttribute('data-copy-registration')){
    await copyMemberRosterText(`# ︴📋୧˙∘˚. 𖥔 𝓕ɪᴄʜᴀ ᴅᴇ Iɴsᴄʀɪçãᴏ — Sᴛᴀʀ Pᴀʀᴋ!\n✦﹒Nome:\n↳ *${member.displayName||''}*\n\n✦﹒Nick no Brawl Stars:\n↳ *${member.gameNickname||'Não disponível na API'}*\n\n✦﹒Brawler Representante:\n↳ *${member.representedBrawlerName||'Não informado'}*\n\n✦﹒Troféus:\n↳ *${member.currentTrophies==null?'Não disponível':fmt(member.currentTrophies)}*\n\n✦﹒Cargo:\n↳ * *\n\n⭐ **Bem-vindo ao Star Park! Sua jornada começa aqui.**`);
    toast('Ficha copiada.');return;
   }else if(btn.hasAttribute('data-copy-exit')){
    await copyMemberRosterText(`╭────── ⋆⋅☆⋅⋆ ──────╮\n👻 STAR PARK — 𝓡ᴇɢɪsᴛʀᴏ ᴅᴇ Sᴀɪ́ᴅᴀ\n╰────── ⋆⋅☆⋅⋆ ──────╯\n\n📢  *COMUNICADO DE SAÍDA*\n\n✦ . Brawler:  *${member.representedBrawlerName||'Não informado'}*\n\n✦ . Agradecemos pela participação e pelo tempo dedicado ao Star Park. Desejamos boa sorte em seus próximos caminhos! ⭐\n\n— **Fundação Starr Park**`);
    toast('Aviso de saída copiado.');return;
   }else if(btn.hasAttribute('data-hide-member')){
    if(!confirm('Ocultar este membro das listas normais? O registro e o histórico serão preservados.'))return;
    await api(`/api/admin/members/${encodeURIComponent(id)}/hide`,{method:'POST',body:'{}'});
    toast('Membro ocultado.');
   }else return;
  }
  window.dispatchEvent(new Event('starpark:people-changed'));
  await loadAdminData();await loadPublic();
 }catch(err){toast(err.message);}
});
// 7.6.3: cópia robusta no celular. Antes a cópia só começava depois da
// busca no servidor; no Android/Chrome o toque "vence" e o navegador recusa
// copiar (erro em inglês na tela, nada copiado), sem tentar o método antigo.
// Agora a cópia começa no próprio clique, com o texto ainda a caminho
// (ClipboardItem com promessa); se a API moderna recusar, cai para o método
// antigo; se nem isso funcionar, quem chamou mostra o texto para copiar na mão.
function copyTextLegacy(value){
 const field=document.createElement('textarea');
 field.value=value;
 field.setAttribute('readonly','');
 field.style.position='fixed';
 field.style.left='0';
 field.style.top='0';
 field.style.opacity='0';
 document.body.appendChild(field);
 const selection=document.getSelection();
 const previousRange=selection&&selection.rangeCount?selection.getRangeAt(0):null;
 field.focus({preventScroll:true});
 field.select();
 try{field.setSelectionRange(0,field.value.length);}catch{}
 let copied=false;
 try{copied=document.execCommand('copy');}catch{copied=false;}
 field.remove();
 if(previousRange&&selection){selection.removeAllRanges();selection.addRange(previousRange);}
 return copied;
}
function copyMemberRosterText(value){
 const textPromise=Promise.resolve(value).then(text=>String(text??''));
 if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){
  try{
   return navigator.clipboard.write([new ClipboardItem({'text/plain':textPromise.then(text=>new Blob([text],{type:'text/plain'}))})])
    .catch(async()=>{const text=await textPromise;if(navigator.clipboard.writeText){try{await navigator.clipboard.writeText(text);return;}catch{}}if(!copyTextLegacy(text))throw new Error('copy-failed');});
  }catch{/* segue para os métodos abaixo */}
 }
 return (async()=>{
  const text=await textPromise;
  if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);return;}catch{}}
  if(!copyTextLegacy(text))throw new Error('copy-failed');
 })();
}
function showCopyFallbackText(feedbackSelector,text){
 const el=$(feedbackSelector);
 if(!el)return false;
 el.classList.add('error');
 el.textContent='Não consegui copiar automaticamente neste aparelho. Toque e segure no texto abaixo, copie e cole onde quiser:';
 const field=document.createElement('textarea');
 field.value=text;
 field.readOnly=true;
 field.rows=8;
 field.style.cssText='display:block;width:100%;margin-top:8px;padding:10px;border-radius:10px;font:inherit;';
 field.setAttribute('aria-label','Texto da lista para copiar manualmente');
 el.appendChild(field);
 field.focus({preventScroll:false});
 field.select();
 try{field.setSelectionRange(0,field.value.length);}catch{}
 return true;
}

// 7.6.4: o PDF é um link direto (<a href download> no index.html). O download
// acontece pela navegação do próprio navegador, sem fetch+blob nem handler
// obrigatório — no Android isso baixa de verdade mesmo se algum JS falhar.
// Este clique só mostra o aviso; ele NÃO pode impedir o download.
$('#downloadMemberRosterPdf')?.addEventListener('click',()=>{
 setFeedback('#memberRosterExportFeedback','Gerando o PDF da relação completa. Veja o download no seu aparelho.');
 toast('Baixando o PDF da relação.');
});

// 7.6.2 listas de Brawlers (inicio)
function brawlerListParts(members,rosterList){
 const active=(members||[]).filter(member=>member.status==='ACTIVE');
 const unavailable=[];const seen=new Set();
 for(const member of active){
  const name=member.representedBrawlerName;
  if(!name||seen.has(name))continue;
  seen.add(name);unavailable.push({name,member});
 }
 for(const brawler of rosterList||[]){
  if(brawler.status==='RESERVED'&&!seen.has(brawler.name)){seen.add(brawler.name);unavailable.push({name:brawler.name,member:null});}
 }
 const available=[];
 for(const brawler of rosterList||[]){
  if(brawler.status==='AVAILABLE'&&!seen.has(brawler.name)){seen.add(brawler.name);available.push(brawler.name);}
 }
 return {unavailable,available};
}
function buildBrawlerAdminListText(members,exportItems,rosterList){
 const byId=new Map((exportItems||[]).map(item=>[item.id,item]));
 const {unavailable,available}=brawlerListParts(members,rosterList);
 const items=unavailable.map((entry,index)=>{
  if(!entry.member)return `${index+1}. ${entry.name} - sem número cadastrado`;
  const info=byId.get(entry.member.id)||{};
  const phone=info.phone||'sem número cadastrado';
  const nickname=info.gameNickname||entry.member.gameNickname||info.displayName||entry.member.displayName||'Sem nickname';
  return `${index+1}. ${entry.name} - ${phone}\n${nickname} - Clube: ${info.inClub?'✅':'❌'}`;
 });
 return ['Brawlers indisponíveis:',items.join('\n\n'),'','Brawlers disponíveis: '+available.join(', ')].join('\n');
}
function buildBrawlerCandidateListText(members,rosterList){
 const {unavailable,available}=brawlerListParts(members,rosterList);
 return ['Brawlers disponíveis: '+available.join(', '),'','Brawlers indisponíveis: '+unavailable.map(entry=>entry.name).join(', ')].join('\n');
}
// 7.6.2 listas de Brawlers (fim)
async function copyBrawlerList(kind,button){
 const original=button.textContent;
 const feedback=kind==='admin'?'#adminListFeedback':'#brawlerListFeedback';
 button.disabled=true;button.textContent='MONTANDO LISTA...';
 let text='';
 try{
  const textPromise=kind==='admin'
   ?api('/api/admin/member-roster-export').then(result=>buildBrawlerAdminListText(admin.members,Array.isArray(result.items)?result.items:[],roster))
   :Promise.resolve(buildBrawlerCandidateListText(admin.members,roster));
  const copyPromise=copyMemberRosterText(textPromise);
  text=await textPromise;
  await copyPromise;
  setFeedback(feedback,kind==='admin'?'Lista da administração copiada, com número, nickname e clube. Cole no grupo da administração.':'Lista do candidato copiada, só com os nomes dos Brawlers. Pode enviar para quem vai se candidatar.');
  toast('Lista copiada.');
 }catch(error){
  if(text&&showCopyFallbackText(feedback,text))toast('Copie o texto na caixa abaixo.');
  else setFeedback(feedback,error.message==='copy-failed'?'Não foi possível copiar automaticamente. Tente de novo.':error.message,true);
 }
 finally{button.disabled=false;button.textContent=original;}
}
$('#copyBrawlerAdminList')?.addEventListener('click',event=>copyBrawlerList('admin',event.currentTarget));
$('#copyBrawlerCandidateList')?.addEventListener('click',event=>copyBrawlerList('candidate',event.currentTarget));

$('#adminMemberForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]');const body=Object.fromEntries(new FormData(form));body.whatsappConfirmed=form.elements.whatsappConfirmed.checked;body.privacyAcknowledged=form.elements.privacyAcknowledged.checked;button.disabled=true;try{const r=await api('/api/admin/members',{method:'POST',body:JSON.stringify(body)});form.reset();setFeedback('#memberCreateFeedback',`Candidatura registrada e aprovada pela administração. Membro ativo e vinculado à candidatura. Baseline: ${r.member.baselineStatus==='CAPTURED'?'capturado':'pendente de captura'}.`);toast('Candidatura e membro registrados.');setPeopleFilter('membros',{render:false});window.dispatchEvent(new Event('starpark:people-changed'));await loadAdminData();await loadPublic();}catch(err){setFeedback('#memberCreateFeedback',err.message,true);}finally{button.disabled=false;}});
// 7.6.11 fusão: a lista de membros é a lista única de pessoas (renderPeople).

function renderAdminBrawlers(){const counts={AVAILABLE:roster.filter(b=>b.status==='AVAILABLE').length,RESERVED:roster.filter(b=>b.status==='RESERVED').length,UNAVAILABLE:roster.filter(b=>b.status==='UNAVAILABLE').length};$('#adminBrawlerSummary').innerHTML=`<article class="metric-card metric-blue"><div class="metric-top"><span>DISPONÍVEIS</span><b>✦</b></div><strong>${counts.AVAILABLE}</strong><small>Prontos para reserva</small></article><article class="metric-card metric-gold"><div class="metric-top"><span>RESERVADOS</span><b>⌛</b></div><strong>${counts.RESERVED}</strong><small>Candidaturas ativas</small></article><article class="metric-card metric-purple"><div class="metric-top"><span>REPRESENTADOS</span><b>♟</b></div><strong>${counts.UNAVAILABLE}</strong><small>Membros ativos</small></article>`;$('#adminBrawlerList').innerHTML=roster.map((b,index)=>`<article class="admin-row"><span class="player-avatar">${esc(initials(b.name))}</span><div class="admin-row-main"><b>${esc(b.name)}</b><small>Brawler nº ${index+1} · ${esc(rarityLabel(b.rarity))} · ${esc(classLabel(b.class))}</small></div><span class="status-tag ${b.status==='AVAILABLE'?'good':b.status==='RESERVED'?'warn':''}">${b.status==='AVAILABLE'?'Disponível':b.status==='RESERVED'?'Reservado':'Representado'}</span></article>`).join('');}

// 7.6.9: página CORRIGIR do membro — tudo corrigível num lugar só.
// O botão CORRIGIR substitui o antigo botão de tag da lista; a correção
// de tag vive aqui dentro, com o mesmo fluxo de confirmação pela API.
function memberLinkedApplication(m){
  const clean=value=>String(value||'').replace(/^#/,'').replace(/\s+/g,'').toUpperCase();
  const approved=item=>item&&!item.archivedAt&&item.status==='ACTIVE'&&Array.isArray(item.history)&&item.history.slice().reverse().find(entry=>['APPROVED','REJECTED','CANCELLED'].includes(entry?.status))?.status==='APPROVED';
  const app=admin.applications.find(item=>item.id===m.applicationId)||admin.applications.find(item=>approved(item)&&clean(item.playerTag)===clean(m.playerTag));
  return app&&approved(app)&&(app.id===m.applicationId||clean(app.playerTag)===clean(m.playerTag))?app:null;
}
function openMemberCorrect(memberId){
  const m=admin.members.find(item=>item.id===memberId);
  if(!m)return toast('Membro não encontrado. Atualize a lista.');
  const app=memberLinkedApplication(m);
  const freeBrawlers=roster.filter(b=>b.status==='AVAILABLE'||b.key===m.representedBrawlerKey);
  const ageOptions=[['12-14','12 a 14 anos'],['15-17','15 a 17 anos'],['18-24','18 a 24 anos'],['25+','25 anos ou mais']];
  $('#memberCorrectContent').innerHTML=`
  <div class="sp-correct-panel">
    <div class="sp-owner-hero">
      <span class="sp-owner-star" aria-hidden="true">★</span>
      <span class="sp-owner-kicker">MEMBROS E CANDIDATURAS</span>
      <h3>Corrigir <em>${esc(m.displayName)}</em></h3>
      <p>${esc(m.representedBrawlerName||'Sem Brawler')} · ${esc(tagLabel(m.playerTag))} · ${esc(genericStatusLabel(m.status))}</p>
    </div>
    <div class="sp-correct-body">
      <button type="button" class="btn btn-outline sp-correct-back" data-go="admin-members">← VOLTAR PARA A LISTA</button>
      ${app?'':`<div class="sp-correct-warning"><b>Sem candidatura vinculada.</b><p>Telefone, faixa etária e observação ficam na candidatura. Regularize primeiro para corrigir esses dados.</p><button type="button" class="btn btn-yellow" id="correctRegularize">REGULARIZAR CANDIDATURA</button></div>`}
      <form id="memberCorrectForm" class="sp-correct-form">
        <div class="sp-owner-form-head"><h4>Dados do membro</h4><p>Confira o valor atual e corrija só o que estiver errado.</p></div>
        <label>Nome de exibição<input name="displayName" required maxlength="40" value="${esc(m.displayName||'')}"></label>
        <label>Nickname no jogo<input name="gameNickname" required maxlength="40" value="${esc(m.gameNickname||'')}"></label>
        <label>Telefone com DDD<input name="phone" type="tel" inputmode="tel" maxlength="20" placeholder="(85) 98765-4321" value="${esc(app?.phone||'')}" ${app?'':'disabled'}></label>
        <label>Faixa etária<select name="ageRange" ${app?'':'disabled'}><option value="">Selecione</option>${ageOptions.map(([value,label])=>`<option value="${value}" ${app?.ageRange===value?'selected':''}>${label}</option>`).join('')}</select></label>
        <label>Gênero<select name="gender" ${app?'':'disabled'}><option value="">Selecione</option>${Object.entries(GENDER_LABELS).map(([value,label])=>`<option value="${value}" ${(m.gender||app?.gender)===value?'selected':''}>${label}</option>`).join('')}</select><small>Só a administração vê.</small></label>
        <label>Brawler representante<select name="brawlerId">${freeBrawlers.map(b=>`<option value="${esc(b.key)}" ${b.key===m.representedBrawlerKey?'selected':''}>${esc(b.name)}${b.key===m.representedBrawlerKey?' (atual)':''}</option>`).join('')}</select></label>
        <label>Observação da candidatura<textarea name="motivation" rows="2" maxlength="500" ${app?'':'disabled'}>${esc(app?.motivation||'')}</textarea></label>
        <div class="form-feedback" id="memberCorrectFeedback" role="status" aria-live="polite"></div>
        <button class="btn btn-yellow btn-block sp-owner-cta" type="submit">SALVAR CORREÇÕES <span>★</span></button>
      </form>
      <form id="memberCorrectTagForm" class="sp-correct-form">
        <div class="sp-owner-form-head"><h4>Tag do Brawl Stars</h4><p>Atual: <b>${esc(tagLabel(m.playerTag))}</b>. A nova tag é conferida na API e a candidatura é sincronizada junto.</p></div>
        <label>Nova tag<input name="playerTag" maxlength="16" placeholder="#ABC123" autocapitalize="characters"></label>
        <button type="button" class="btn btn-outline btn-block" id="correctTagVerify">VERIFICAR NA API</button>
        <div class="form-feedback" id="correctTagFound" role="status" aria-live="polite"></div>
        <label>Confirme o nickname encontrado<input name="confirmNickname" maxlength="40" placeholder="Digite igual ao jogo"></label>
        <label>Justificativa<input name="reason" maxlength="250" placeholder="Ex.: tag cadastrada errada"></label>
        <div class="form-feedback" id="memberCorrectTagFeedback" role="status" aria-live="polite"></div>
        <button class="btn btn-navy btn-block sp-owner-cta" type="submit">CORRIGIR A TAG</button>
      </form>
    </div>
  </div>`;
  setPage('admin-member-correct');
  $$('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.page==='admin-people'));
  const regularize=$('#correctRegularize');
  if(regularize)regularize.addEventListener('click',async()=>{
    try{
      try{const result=await api(`/api/admin/members/${m.id}/register-application`,{method:'POST',body:'{}'});toast(result.message||'Candidatura vinculada ao membro.');}
      catch(regularizeError){
        if(regularizeError.code!=='REGULARIZATION_DATA_REQUIRED')throw regularizeError;
        const ageRange=prompt('Este membro ainda não tem candidatura. Faixa etária real do jogador (digite exatamente: 12-14, 15-17, 18-24 ou 25+):');
        if(ageRange===null)return;
        const gender=prompt('Gênero real do jogador (digite exatamente: Feminino, Masculino, Não binário, Outro ou Prefiro não informar):');
        if(gender===null)return;
        const phone=prompt('Telefone real do jogador com DDD (pode usar parênteses e hífen):');
        if(phone===null)return;
        if(!confirm('O jogador forneceu os dados e foi informado sobre o uso dessas informações?'))return;
        const result=await api(`/api/admin/members/${m.id}/register-application`,{method:'POST',body:JSON.stringify({ageRange:ageRange.trim(),gender:gender.trim(),phone:phone.trim(),privacyAcknowledged:true})});
        toast(result.message||'Candidatura aprovada e vinculada ao membro.');
      }
      await loadAdminData();openMemberCorrect(m.id);
    }catch(err){toast(err.message);}
  });
  $('#memberCorrectForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const form=e.currentTarget,button=form.querySelector('button[type="submit"]');
    const body={displayName:form.elements.displayName.value.trim(),gameNickname:form.elements.gameNickname.value.trim(),brawlerId:form.elements.brawlerId.value};
    if(app){body.phone=form.elements.phone.value.trim();body.ageRange=form.elements.ageRange.value;if(form.elements.gender.value)body.gender=form.elements.gender.value;body.motivation=form.elements.motivation.value.trim();}
    button.disabled=true;
    try{
      const result=await api(`/api/admin/members/${m.id}/correct`,{method:'POST',body:JSON.stringify(body)});
      toast(result.message||'Correções salvas.');
      await loadAdminData();await loadPublic();openMemberCorrect(m.id);
    }catch(err){
      // Erro claro sem perder o que foi digitado: o formulário fica como está.
      setFeedback('#memberCorrectFeedback',err.message,true);
    }finally{button.disabled=false;}
  });
  const tagForm=$('#memberCorrectTagForm');
  $('#correctTagVerify').addEventListener('click',async()=>{
    const nextTag=tagForm.elements.playerTag.value.replace(/^#/,'').replace(/\s+/g,'').toUpperCase();
    if(!nextTag)return setFeedback('#correctTagFound','Informe a nova tag primeiro.',true);
    try{
      const preview=await api(`/api/player/${encodeURIComponent(nextTag)}`);
      const found=preview.player||{};
      if(!found.name)throw new Error('A API não encontrou um jogador para esta tag.');
      setFeedback('#correctTagFound',`A API encontrou: ${found.name}. Digite esse nickname abaixo para confirmar.`);
    }catch(err){setFeedback('#correctTagFound',err.message,true);}
  });
  tagForm.addEventListener('submit',async e=>{
    e.preventDefault();
    const button=tagForm.querySelector('button[type="submit"]');
    const nextTag=tagForm.elements.playerTag.value.trim();
    const confirmed=tagForm.elements.confirmNickname.value.trim();
    const reason=tagForm.elements.reason.value.trim();
    if(!nextTag)return setFeedback('#memberCorrectTagFeedback','Informe a nova tag.',true);
    if(!confirmed)return setFeedback('#memberCorrectTagFeedback','Verifique na API e confirme o nickname encontrado.',true);
    if(reason.length<5)return setFeedback('#memberCorrectTagFeedback','Informe uma justificativa com pelo menos 5 caracteres.',true);
    button.disabled=true;
    try{
      await api(`/api/admin/members/${m.id}/player-tag`,{method:'POST',body:JSON.stringify({playerTag:nextTag,confirmNickname:confirmed,reason})});
      toast('Tag corrigida e candidatura sincronizada.');
      await loadAdminData();await loadPublic();openMemberCorrect(m.id);
    }catch(err){setFeedback('#memberCorrectTagFeedback',err.message,true);}
    finally{button.disabled=false;}
  });
}

$('#adminEventForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body=Object.fromEntries(new FormData(f));const eventId=body.eventId;try{await api(eventId?`/api/admin/events/${eventId}`:'/api/admin/events',{method:eventId?'PUT':'POST',body:JSON.stringify(body)});f.reset();f.querySelector('.kicker').textContent='NOVO EVENTO';f.querySelector('h3').textContent='Criar atividade';f.querySelector('button[type=submit]').textContent='PUBLICAR EVENTO';setFeedback('#eventAdminFeedback',eventId?'Evento atualizado.':'Evento criado.');await loadAdminData();await loadPublic();}catch(err){setFeedback('#eventAdminFeedback',err.message,true);}});
function renderAdminEvents(){$('#adminEventList').innerHTML=admin.events.length?admin.events.map(e=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(e.title)}</b><small>${dateLabel(e.date)} · ${esc(e.type)} · ${esc(genericStatusLabel(e.status))} · ${fmt(eventRegistrationsCount(e))} inscritos</small></div><div class="admin-row-actions"><button class="mini-action" data-edit-event="${esc(e.id)}">EDITAR</button><button class="mini-action danger" data-delete-event="${esc(e.id)}">REMOVER</button></div></article>`).join(''):'<div class="empty-box"><b>Nenhum evento criado.</b></div>'; }
$('#adminEventList').addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-event]');if(edit){const item=admin.events.find(x=>x.id===edit.dataset.editEvent);if(!item)return;const f=$('#adminEventForm');f.elements.eventId.value=item.id;f.elements.title.value=item.title;f.elements.type.value=item.type;f.elements.date.value=item.date;f.elements.time.value=item.time||'';f.elements.limit.value=item.limit||'';f.elements.status.value=item.status;f.elements.description.value=item.description||'';f.querySelector('.kicker').textContent='EDITAR EVENTO';f.querySelector('h3').textContent='Atualizar atividade';f.querySelector('button[type=submit]').textContent='SALVAR ALTERAÇÕES';f.scrollIntoView({behavior:'smooth',block:'center'});return;}const b=e.target.closest('[data-delete-event]');if(!b||!confirm('Remover este evento?'))return;try{await api(`/api/admin/events/${b.dataset.deleteEvent}`,{method:'DELETE'});await loadAdminData();await loadPublic();}catch(err){toast(err.message);}});
$('#adminAnnouncementForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body=Object.fromEntries(new FormData(f));const announcementId=body.announcementId;body.pinned=f.elements.pinned.checked;try{await api(announcementId?`/api/admin/announcements/${announcementId}`:'/api/admin/announcements',{method:announcementId?'PUT':'POST',body:JSON.stringify(body)});f.reset();f.querySelector('.kicker').textContent='NOVO COMUNICADO';f.querySelector('h3').textContent='Publicar notícia';f.querySelector('button[type=submit]').textContent='PUBLICAR COMUNICADO';setFeedback('#announcementAdminFeedback',announcementId?'Comunicado atualizado.':'Comunicado publicado.');await loadAdminData();await loadPublic();}catch(err){setFeedback('#announcementAdminFeedback',err.message,true);}});
function renderAdminAnnouncements(){$('#adminAnnouncementList').innerHTML=admin.announcements.length?admin.announcements.map(a=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(a.title)}</b><small>${esc(genericStatusLabel(a.visibility))} · ${esc(a.category)} · ${dateTime(a.createdAt)} · ${esc(genericStatusLabel(a.status))}</small></div><div class="admin-row-actions">${a.status==='PUBLISHED'?`<button class="mini-action" data-edit-announcement="${esc(a.id)}">EDITAR</button><button class="mini-action" data-archive-announcement="${esc(a.id)}">ARQUIVAR</button>`:''}<button class="mini-action danger" data-delete-announcement="${esc(a.id)}">REMOVER</button></div></article>`).join(''):'<div class="empty-box"><b>Nenhum comunicado criado.</b></div>'; }
$('#adminAnnouncementList').addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-announcement]');if(edit){const item=admin.announcements.find(x=>x.id===edit.dataset.editAnnouncement);if(!item)return;const f=$('#adminAnnouncementForm');f.elements.announcementId.value=item.id;f.elements.title.value=item.title;f.elements.visibility.value=item.visibility;f.elements.category.value=item.category;f.elements.content.value=item.content;f.elements.pinned.checked=item.pinned===true;f.querySelector('.kicker').textContent='EDITAR COMUNICADO';f.querySelector('h3').textContent='Atualizar notícia';f.querySelector('button[type=submit]').textContent='SALVAR ALTERAÇÕES';f.scrollIntoView({behavior:'smooth',block:'center'});return;}const archive=e.target.closest('[data-archive-announcement]');if(archive){if(!confirm('Arquivar este comunicado? Ele deixará de aparecer no mural público.'))return;try{await api(`/api/admin/announcements/${archive.dataset.archiveAnnouncement}/archive`,{method:'POST',body:'{}'});await loadAdminData();await loadPublic();}catch(err){toast(err.message);}return;}const b=e.target.closest('[data-delete-announcement]');if(!b||!confirm('Remover este comunicado permanentemente?'))return;try{await api(`/api/admin/announcements/${b.dataset.deleteAnnouncement}`,{method:'DELETE'});await loadAdminData();await loadPublic();}catch(err){toast(err.message);}});
function renderStaff(){
const select=$('#staffMemberSelect');
if(select){const old=select.value;select.innerHTML='<option value="">Selecione um membro ativo</option>'+(admin.members||[]).filter(m=>m.status==='ACTIVE').map(m=>`<option value="${esc(m.id)}">${esc(m.displayName)} · ${esc(m.playerTag)}</option>`).join('');if(old)select.value=old;}
const owner=userHasRole('OWNER');
const uniqueUsers=[...new Map(admin.users.map(u=>[String(u.username||u.id).toLocaleLowerCase('pt-BR'),u])).values()];$('#staffList').innerHTML=uniqueUsers.length?uniqueUsers.map(u=>{
 const roles=(Array.isArray(u.roles)?u.roles:[u.role]).filter(Boolean);
 const roleLabel=[...new Set(roles.map(role=>roleName(role,u)))].join(' + ')||'Sem cargo';
 const ownerAccount=u.role==='OWNER'||roles.includes('OWNER');
 const adminAccount=u.role==='ADMIN'||roles.includes('ADMIN');
 const isSelf=u.id===auth.user?.id;
 let actions='';
 if(owner&&!ownerAccount&&!isSelf){
  if(u.disabled){actions=`<button type="button" class="mini-action primary" data-user-action="reactivate" data-user-id="${esc(u.id)}">REATIVAR ACESSO</button>`;}
  else{
   actions=adminAccount?`<button type="button" class="mini-action danger" data-user-action="remove-admin" data-user-id="${esc(u.id)}">REMOVER DA ADMINISTRAÇÃO</button>`:`<button type="button" class="mini-action primary" data-user-action="make-admin" data-user-id="${esc(u.id)}">PROMOVER A ADMINISTRAÇÃO</button>`;
   actions+=`<button type="button" class="mini-action danger" data-user-action="suspend" data-user-id="${esc(u.id)}">BLOQUEAR CONTA</button>`;
  }
 }
 const statusClass=u.disabled?'warn':'good';
 const statusText=u.disabled?'BLOQUEADA':'ATIVA';
 return `<article class="admin-row"><span class="player-avatar">${esc(initials(u.name))}</span><div class="admin-row-main"><b>${esc(u.name||u.username||'Conta sem nome')}</b><small>${u.username?'@'+esc(u.username):'Usuário pendente de definição'} · ${esc(roleLabel)}${u.memberId?' · Membro vinculado':''}</small><span class="status-tag ${statusClass}">${statusText}</span></div><div class="admin-row-actions">${actions}</div></article>`;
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
 const labels={suspend:'Bloquear esta conta e encerrar suas sessões?',reactivate:'Reativar esta conta? O usuário precisará entrar novamente.', 'remove-admin':'Remover esta conta da administração?', 'make-admin':'Promover esta conta à administração?'};
 if(!confirm(`${labels[action]||'Confirmar alteração?'}\n\nConta: ${target.name||target.username||'conta selecionada'}\nJustificativa: ${reason}`))return;
 const endpoint=action==='remove-admin'||action==='make-admin'?'role':action;
 const body={reason};
 if(action==='remove-admin')body.role='REMOVE_ADMIN';
 if(action==='make-admin')body.role='ADMIN';
 button.disabled=true;
 try{
  await api(`/api/admin/users/${encodeURIComponent(target.id)}/${endpoint}`,{method:'POST',body:JSON.stringify(body)});
  toast(action==='suspend'?'Conta bloqueada e sessões encerradas.':action==='reactivate'?'Conta reativada.':action==='remove-admin'?'Conta removida da administração.':'Conta promovida à administração.');
  await loadAdminData();
 }catch(error){toast(error.message);button.disabled=false;}
});

// 7.6.2: senhas temporárias, só para a conta dona (OWNER).
function renderPasswordAccounts(){
 const panel=$('#passwordAccountsPanel'),host=$('#passwordAccountList');
 if(!panel||!host)return;
 const owner=userHasRole('OWNER');
 panel.style.display=owner?'':'none';
 if(!owner){host.innerHTML='';return;}
 const accounts=(admin.users||[])
  .filter(u=>!u.primaryOwner&&u.id!==auth.user?.id&&(auth.user?.primaryOwner||(u.role!=='OWNER'&&!(Array.isArray(u.roles)&&u.roles.includes('OWNER')))))
  .slice()
  .sort((a,b)=>((b.role==='ADMIN')-(a.role==='ADMIN'))||String(a.name||a.username||'').localeCompare(String(b.name||b.username||''),'pt-BR'));
 host.innerHTML=accounts.length?accounts.map(u=>{
  const roles=(Array.isArray(u.roles)?u.roles:[u.role]).filter(Boolean);
  const roleLabel=[...new Set(roles.map(role=>roleName(role,u)))].join(' + ')||'Sem cargo';
  return `<article class="admin-row"><span class="player-avatar">${esc(initials(u.name))}</span><div class="admin-row-main"><b>${esc(u.name||u.username||'Conta sem nome')}</b><small>${u.username?'@'+esc(u.username):'Usuário pendente de definição'} · ${esc(roleLabel)}${u.mustChangePassword?' · aguardando troca da senha temporária':''}</small><span class="status-tag ${u.disabled?'warn':'good'}">${u.disabled?'BLOQUEADA':'ATIVA'}</span></div><div class="admin-row-actions"><button type="button" class="mini-action primary" data-temp-password="${esc(u.id)}" ${u.disabled?'disabled title="Reative a conta antes"':''}>GERAR SENHA TEMPORÁRIA</button></div></article>`;
 }).join(''):'<div class="empty-box"><b>Nenhuma conta de membro ou da administração.</b></div>';
}
$('#passwordAccountList')?.addEventListener('click',async e=>{
 const button=e.target.closest('[data-temp-password]');
 if(!button||button.disabled||!userHasRole('OWNER'))return;
 const target=(admin.users||[]).find(item=>item.id===button.dataset.tempPassword);
 if(!target)return;
 const label=`${target.name||target.username||'conta selecionada'}${target.username?' (@'+target.username+')':''}`;
 if(!confirm(`Gerar uma senha temporária para ${label}?\n\nA senha atual dessa pessoa para de funcionar na hora, e as sessões dela são encerradas. Ela entra com a senha temporária e o site pede para trocar.`))return;
 button.disabled=true;
 try{
  const result=await api(`/api/admin/users/${encodeURIComponent(target.id)}/temporary-password`,{method:'POST',body:'{}'});
  const box=$('#temporaryPasswordResult');
  if(box){
   box.hidden=false;
   box.innerHTML=`<b>Senha temporária de ${esc(label)}</b><div class="sp-temp-password">${esc(result.temporaryPassword)}</div><p>Envie essa senha para a pessoa agora. Ela só aparece esta vez aqui; quando a pessoa entrar com ela, o site pede para trocar por uma senha nova.</p><div class="row-actions"><button type="button" class="btn btn-yellow" id="copyTemporaryPassword">COPIAR SENHA</button><button type="button" class="btn btn-outline" id="closeTemporaryPassword">FECHAR</button></div>`;
   $('#copyTemporaryPassword')?.addEventListener('click',async()=>{try{await copyMemberRosterText(result.temporaryPassword);toast('Senha temporária copiada.');}catch(error){toast(error.message);}});
   $('#closeTemporaryPassword')?.addEventListener('click',()=>{box.hidden=true;box.innerHTML='';});
   box.scrollIntoView({behavior:'smooth',block:'center'});
  }
  toast('Senha temporária gerada.');
  await loadAdminData();
 }catch(error){toast(error.message);button.disabled=false;}
});

// 7.6.7: promoção da administração a Propriedade (espera de
// 3 dias com cronômetro ao vivo no navegador, sem gastar cota).
let ownerCountdownTimer=null;
function ownerCountdownParts(ms){
 const total=Math.max(0,Math.floor(ms/1000));
 const pad=n=>String(n).padStart(2,'0');
 return {days:String(Math.floor(total/86400)),hours:pad(Math.floor(total%86400/3600)),minutes:pad(Math.floor(total%3600/60)),seconds:pad(total%60)};
}
function formatOwnerCountdown(ms){
 const p=ownerCountdownParts(ms);
 return `${p.days} dia(s) ${p.hours}:${p.minutes}:${p.seconds}`;
}
function ownerCountdownMarkup(effectiveAt,requestedAt,targetId){
 const p=ownerCountdownParts(Date.parse(effectiveAt)-Date.now());
 const start=Date.parse(requestedAt||''),end=Date.parse(effectiveAt);
 const pct=Number.isFinite(start)&&end>start?Math.min(100,Math.max(0,((Date.now()-start)/(end-start))*100)):0;
 const unit=(value,label,key)=>`<div class="sp-owner-unit"><strong data-owner-unit="${key}">${value}</strong><small>${label}</small></div>`;
 return `<div class="sp-owner-countdown" data-owner-countdown="${esc(effectiveAt)}" data-owner-target="${esc(targetId||'')}" role="timer" aria-label="Tempo restante da espera">${unit(p.days,'DIAS','days')}<span class="sp-owner-sep" aria-hidden="true">:</span>${unit(p.hours,'HORAS','hours')}<span class="sp-owner-sep" aria-hidden="true">:</span>${unit(p.minutes,'MIN','minutes')}<span class="sp-owner-sep" aria-hidden="true">:</span>${unit(p.seconds,'SEG','seconds')}</div><div class="sp-owner-progress" aria-hidden="true"><i data-owner-progress style="width:${pct.toFixed(2)}%"></i></div>`;
}
function renderOwnerPromotion(){
 const panel=$('#ownerPromotionPanel');if(!panel)return;
 const isPrimary=Boolean(auth.user?.primaryOwner);
 const pending=(admin.users||[]).filter(u=>u.ownerPromotionPending);
 const isOwner=userHasRole('OWNER');panel.hidden=!(isOwner||pending.length);
 if(panel.hidden){if(ownerCountdownTimer){clearInterval(ownerCountdownTimer);ownerCountdownTimer=null;}return;}
 const host=$('#ownerPromotionPending');
 host.innerHTML=pending.length?pending.map(u=>`<article class="sp-owner-pending"><div class="sp-owner-pending-head"><span class="sp-owner-pending-star" aria-hidden="true">★</span><div><b>${esc(u.name||u.username||'Administração')}</b><small>em espera para virar Propriedade</small></div></div>${ownerCountdownMarkup(u.ownerPromotionPending.effectiveAt,u.ownerPromotionPending.requestedAt,u.id)}<p class="sp-owner-release">Libera em <strong>${esc(dateTime(u.ownerPromotionPending.effectiveAt))}</strong>${u.ownerPromotionPending.requestedByName?` · iniciada por ${esc(u.ownerPromotionPending.requestedByName)}`:''}</p>${(isPrimary||u.ownerPromotionPending.requestedById===auth.user?.id)?`<div class="sp-owner-pending-actions">${isPrimary?`<div class="sp-owner-skip"><p><strong>Só a conta principal pula a espera.</strong></p><div class="sp-owner-confirm"><label>Confirmação<input data-skip-phrase="${esc(u.id)}" placeholder="PROMOVER A PROPRIEDADE" autocomplete="off"></label><label>Sua senha<input data-skip-password="${esc(u.id)}" type="password" autocomplete="current-password"></label></div><button type="button" class="btn btn-yellow btn-block" data-owner-skip="${esc(u.id)}">PULAR ESPERA E PROMOVER AGORA</button></div>`:''}<button type="button" class="sp-owner-cancel" data-owner-cancel="${esc(u.id)}">Cancelar promoção</button></div>`:''}</article>`).join(''):'';
 if(ownerCountdownTimer)clearInterval(ownerCountdownTimer);
 if(pending.length){
  const tick=()=>{
   let finished=false;
   document.querySelectorAll('[data-owner-countdown]').forEach(el=>{
    const left=Date.parse(el.dataset.ownerCountdown)-Date.now();
    const parts=ownerCountdownParts(left);
    el.querySelectorAll('[data-owner-unit]').forEach(unit=>{unit.textContent=parts[unit.dataset.ownerUnit];});
    const bar=el.parentElement?.querySelector('[data-owner-progress]');
    if(bar){const total=3*86400000;bar.style.width=`${Math.min(100,Math.max(0,(1-left/total)*100)).toFixed(2)}%`;}
    if(left<=0&&!el.dataset.done){el.dataset.done='1';finished=true;api(`/api/admin/users/${encodeURIComponent(el.dataset.ownerTarget)}/promote-owner/effectivate`,{method:'POST',body:'{}'}).then(()=>{toast('Promoção a Propriedade liberada.');loadAdminData();}).catch(()=>loadAdminData());}
   });
   if(finished&&ownerCountdownTimer){clearInterval(ownerCountdownTimer);ownerCountdownTimer=null;}
  };
  tick();ownerCountdownTimer=setInterval(tick,1000);
 }
 const form=$('#ownerPromotionForm'),select=$('#ownerPromotionSelect');
 if(form&&select){
  form.hidden=!isOwner;
  const admins=(admin.users||[]).filter(u=>(u.role==='ADMIN'||(Array.isArray(u.roles)&&u.roles.includes('ADMIN')))&&!u.ownerPromotionPending);
  select.innerHTML=admins.length?admins.map(u=>{
   const e=u.ownerPromotionEligibility;
   const label=e?.eligible?`${u.name||u.username} · pronto`:`${u.name||u.username} · ainda não`;
   return `<option value="${esc(u.id)}" data-eligible="${e?.eligible?'1':''}" data-missing="${esc((e?.missing||[]).join('; '))}">${esc(label)}</option>`;
  }).join(''):'<option value="">Ninguém na administração</option>';
  const hint=$('#ownerPromotionEligibility');
  const paintHint=()=>{if(!hint)return;const opt=select.selectedOptions?.[0];if(!opt||!opt.value){hint.textContent='';hint.className='sp-owner-eligibility';return;}const ok=opt.dataset.eligible==='1';hint.className=`sp-owner-eligibility ${ok?'is-ready':'is-missing'}`;hint.textContent=ok?'★ Pronto: 7 dias de Administração e ativo.':`Ainda falta: ${opt.dataset.missing||'cumprir os requisitos'}.`;};
  select.onchange=paintHint;paintHint();
 }
 const demoteForm=$('#ownerDemotionForm'),demoteSelect=$('#ownerDemotionSelect');
 if(demoteForm&&demoteSelect){
  const promoted=(admin.users||[]).filter(u=>(u.role==='OWNER'||(Array.isArray(u.roles)&&u.roles.includes('OWNER')))&&!u.primaryOwner);
  demoteForm.hidden=!(isPrimary&&promoted.length);
  demoteSelect.innerHTML=promoted.map(u=>`<option value="${esc(u.id)}">${esc(u.name||u.username||'Propriedade promovida')}</option>`).join('');
 }
}
$('#ownerPromotionForm')?.addEventListener('submit',async e=>{
 e.preventDefault();
 const targetId=$('#ownerPromotionSelect').value;
 if(!targetId)return toast('Escolha alguém da administração pronto para promover.');
 if(!confirm('Iniciar a promoção a Propriedade? A espera é de 3 dias, com cronômetro na tela, e você pode cancelar quando quiser.'))return;
 try{
  await api(`/api/admin/users/${encodeURIComponent(targetId)}/promote-owner`,{method:'POST',body:JSON.stringify({confirmation:$('#ownerPromotionPhrase').value,password:$('#ownerPromotionPassword').value})});
  toast('Promoção iniciada. O cronômetro de 3 dias já está correndo.');
  e.currentTarget.reset();await loadAdminData();
 }catch(error){setFeedback('#ownerPromotionFeedback',error.message,true);toast(error.message);}
});
$('#ownerPromotionPending')?.addEventListener('click',async e=>{
 const skip=e.target.closest('[data-owner-skip]'),cancel=e.target.closest('[data-owner-cancel]');
 if(!skip&&!cancel)return;
 const targetId=(skip||cancel).dataset.ownerSkip||(skip||cancel).dataset.ownerCancel;
 try{
  if(cancel){
   if(!confirm('Cancelar esta promoção a Propriedade?'))return;
   await api(`/api/admin/users/${encodeURIComponent(targetId)}/promote-owner/cancel`,{method:'POST',body:'{}'});
   toast('Promoção cancelada.');
  }else{
   const phrase=document.querySelector(`[data-skip-phrase="${CSS.escape(targetId)}"]`)?.value||'';
   const password=document.querySelector(`[data-skip-password="${CSS.escape(targetId)}"]`)?.value||'';
   if(!confirm('Pular a espera e promover a Propriedade agora? Só a conta principal pode fazer isso.'))return;
   await api(`/api/admin/users/${encodeURIComponent(targetId)}/promote-owner/skip-wait`,{method:'POST',body:JSON.stringify({confirmation:phrase,password})});
   toast('Promoção efetivada. Nova conta de Propriedade na casa.');
  }
  await loadAdminData();
 }catch(error){toast(error.message);}
});
$('#ownerDemotionForm')?.addEventListener('submit',async e=>{
 e.preventDefault();
 const targetId=$('#ownerDemotionSelect').value;
 if(!targetId)return;
 if(!confirm('Rebaixar esta conta de Propriedade de volta para a administração? As sessões dela serão encerradas.'))return;
 try{
  await api(`/api/admin/users/${encodeURIComponent(targetId)}/demote-owner`,{method:'POST',body:JSON.stringify({confirmation:$('#ownerDemotionPhrase').value,password:$('#ownerDemotionPassword').value})});
  toast('Conta rebaixada para a administração.');
  e.currentTarget.reset();await loadAdminData();
 }catch(error){toast(error.message);}
});
function renderAccountRequests(){
 const list=admin.accountRequests||[];const pending=list.filter(r=>r.status==='PENDING');
 $('#pendingAccountCount').textContent=pending.length;$('#pendingAccountCount').title=`${pending.length} aguardando análise de ${list.length} pedidos`;$('#accountRequestTotal').textContent=list.length;$('#accountRequestPending').textContent=pending.length;
 $('#accountRequestList').innerHTML=list.length?list.map(r=>`<article class="admin-row"><span class="player-avatar">${esc(initials(r.displayName))}</span><div class="admin-row-main"><b>${esc(r.displayName)} · @${esc(r.username||'usuário pendente')}</b><small>Tag ${esc(tagLabel(r.playerTag))} · Pedido em ${dateTime(r.createdAt)}</small><span class="status-tag ${r.status==='APPROVED'?'good':r.status==='PENDING'?'warn':''}">${esc(r.status==='PENDING'?'AGUARDANDO':r.status==='APPROVED'?'APROVADA':'REJEITADA')}</span>${r.reviewReason?`<small>Motivo: ${esc(r.reviewReason)}</small>`:''}</div><div class="admin-row-actions">${r.status==='PENDING'?`<button class="mini-action primary" data-approve-account="${esc(r.id)}">APROVAR E LIBERAR</button><button class="mini-action danger" data-reject-account="${esc(r.id)}">RECUSAR</button>`:''}</div></article>`).join(''):'<div class="empty-box"><b>Nenhum pedido de primeiro acesso.</b><p>Quando um membro solicitar conta, o pedido aparecerá aqui para aprovação.</p></div>';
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
function renderAudit(){const host=$('#auditList');if(!host)return;let toolbar=$('#auditToolbar');if(!toolbar){toolbar=document.createElement('div');toolbar.id='auditToolbar';toolbar.className='toolbar audit-toolbar';toolbar.innerHTML='<label class="search-control"><span>⌕</span><input id="auditSearch" type="search" placeholder="Buscar ação, pessoa ou detalhe..." aria-label="Buscar na auditoria"></label><select id="auditRoleFilter" aria-label="Filtrar por papel"><option value="all">Todos os papéis</option><option value="OWNER">Propriedade</option><option value="ADMIN">Administração</option><option value="MEMBER">Membro</option><option value="SYSTEM">Sistema</option></select>';host.before(toolbar);toolbar.addEventListener('input',renderAudit);toolbar.addEventListener('change',renderAudit);}const term=($('#auditSearch')?.value||'').toLocaleLowerCase('pt-BR'),role=$('#auditRoleFilter')?.value||'all';const filtered=admin.audit.slice().sort((a,b)=>String(b.at||'').localeCompare(String(a.at||''))).filter(a=>(role==='all'||a.role===role)&&`${a.action||''} ${a.actorName||''} ${a.detail||''}`.toLocaleLowerCase('pt-BR').includes(term));const list=filtered.slice(0,80);host.innerHTML=(list.length?showingNote(list.length,filtered.length,'ações neste filtro'):'')+(list.length?list.map(a=>`<article class="admin-row"><span class="news-icon">◈</span><div class="admin-row-main"><b>${esc(cleanDisplayName(a.action))}</b><small>${esc(cleanDisplayName(a.actorName))} · ${esc(genericStatusLabel(a.role))} · ${dateTime(a.at)}</small><small>${esc(cleanDisplayName(a.detail))}</small></div></article>`).join(''):'<div class="empty-box"><b>Nenhuma ação encontrada.</b><p>Altere a busca ou o filtro.</p></div>');}
function renderPrivacy(){$('#privacyAdminList').innerHTML=admin.privacy.length?admin.privacy.map(p=>`<article class="admin-row"><div class="admin-row-main"><b>${esc(genericStatusLabel(p.type))} · ${esc(genericStatusLabel(p.status))}</b><small>${dateTime(p.createdAt)} · ${esc(p.details)}</small></div><div class="admin-row-actions">${p.status==='OPEN'?`<button class="mini-action primary" data-resolve-privacy="${esc(p.id)}">MARCAR ANALISADA</button>`:''}</div></article>`).join(''):'<div class="empty-box"><b>Nenhuma solicitação aberta.</b></div>';}
$('#privacyAdminList').addEventListener('click',async e=>{const b=e.target.closest('[data-resolve-privacy]');if(!b)return;try{await api('/api/admin/privacy/resolve',{method:'POST',body:JSON.stringify({id:b.dataset.resolvePrivacy})});await loadAdminData();}catch(err){toast(err.message);}});
// ===== Painel único API & sincronização (7.4.1) =====
// Uma única fonte para cada número: resumo contextualiza, cada seção detalha
// a sua métrica uma vez. Gráficos SVG/CSS próprios, sem biblioteca externa.
let gatewayPanelData = null;
let gatewayHourlyMetric = 'total';
let gatewayHistoryDays = 7;
const GW_COLORS = { reads: '#1686e7', writes: '#34b88b', deletes: '#e85d3c', warn: '#ffb224', danger: '#e5484d', muted: '#9db4c6', navy: '#173752', yellow: '#ffe629' };
const GW_ORIGIN_NAMES = { boot: 'Abertura do deploy', deploy: 'Deploy', players: 'Jogadores', clubs: 'Clubes', catalog: 'Catálogo de Brawlers', admin: 'Administração', application: 'Candidaturas', member: 'Membros', queue: 'Fila de escrita', survival: 'Sobrevivência', refresh: 'Verificação de revisão', script: 'Scripts', other: 'Outros' };
const GW_ORIGIN_COLORS = ['#1686e7', '#34b88b', '#ffb224', '#e85d3c', '#7c5cff', '#00a6a6', '#e5484d', '#5b8c5a', '#b5651d', '#386b94', '#c2188b', '#607d8b', '#9db4c6'];
const gwNum = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const gwPct = (part, total) => total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
const gwPctLabel = (v) => `${String(v).replace('.', ',')}%`;
function gwDuration(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return '—';
  const totalSeconds = Math.max(0, Math.round(Number(ms) / 1000));
  if (totalSeconds < 60) return `${totalSeconds} s`;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) return `${minutes} min ${totalSeconds % 60} s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}
function gwUntil(iso) {
  if (!iso) return '—';
  const diff = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diff)) return dateTime(iso);
  return diff <= 0 ? `vencido há ${gwDuration(-diff)}` : `em ${gwDuration(diff)}`;
}
function gwSection(id, kicker, title, note, inner) {
  return `<section class="gw-section" id="${id}" aria-labelledby="${id}-title"><div class="gw-section-head"><div><span class="kicker">${esc(kicker)}</span><h4 id="${id}-title">${esc(title)}</h4></div>${note ? `<p>${esc(note)}</p>` : ''}</div>${inner}</section>`;
}
function gwEmpty(text) { return `<div class="gw-empty">${esc(text)}</div>`; }
function gwDonut(parts, centerLabel, centerValue, ariaLabel) {
  const total = parts.reduce((sum, part) => sum + gwNum(part.value), 0);
  const radius = 42, circumference = 2 * Math.PI * radius;
  let offset = 0;
  const circles = total > 0 ? parts.filter((part) => gwNum(part.value) > 0).map((part) => {
    const fraction = gwNum(part.value) / total;
    const dash = Math.max(0, fraction * circumference - 2);
    const circle = `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="${part.color}" stroke-width="17" stroke-dasharray="${dash} ${circumference - dash}" stroke-dashoffset="${-offset * circumference}" transform="rotate(-90 60 60)"><title>${esc(part.label)}: ${fmt(part.value)} (${gwPctLabel(gwPct(part.value, total))})</title></circle>`;
    offset += fraction;
    return circle;
  }).join('') : `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="#e3edf5" stroke-width="17"></circle>`;
  const legend = parts.map((part) => `<li><i style="background:${part.color}"></i><span>${esc(part.label)}</span><b>${fmt(part.value)}</b><small>${total ? gwPctLabel(gwPct(part.value, total)) : '—'}</small></li>`).join('');
  return `<div class="gw-donut-wrap"><svg class="gw-donut" viewBox="0 0 120 120" role="img" aria-label="${esc(ariaLabel)}">${circles}<text x="60" y="57" text-anchor="middle" class="gw-donut-value">${esc(centerValue)}</text><text x="60" y="73" text-anchor="middle" class="gw-donut-label">${esc(centerLabel)}</text></svg><ul class="gw-legend">${legend}</ul></div>`;
}
function gwQuotaCard(label, usage, forecast, pace, color) {
  const used = gwNum(usage?.used), limit = gwNum(usage?.limit), percent = gwNum(usage?.percent);
  const projected = gwNum(forecast?.projected), projectedPercent = gwNum(forecast?.projectedPercent);
  const barPercent = Math.min(100, percent);
  const forecastLeft = limit > 0 ? Math.min(100, (projected / limit) * 100) : 0;
  const ticks = [50, 70, 85, 100].map((mark) => `<span class="gw-tick" style="left:${mark}%"><i></i><small>${mark}%</small></span>`).join('');
  return `<article class="gw-quota-card">
    <div class="gw-quota-top"><small>${esc(label)}</small><strong>${percent}%</strong></div>
    <div class="gw-quota-used"><b>${fmt(used)}</b><span>de ${fmt(limit)} no dia</span></div>
    <div class="gw-meter" role="img" aria-label="${esc(label)}: ${fmt(used)} de ${fmt(limit)}, ${percent} por cento usados. Previsão de fechamento ${fmt(projected)}.">
      <span class="gw-meter-fill" style="width:${barPercent}%;background:${color}"></span>
      <span class="gw-forecast-marker" style="left:${forecastLeft}%" title="Previsão de fechamento: ${fmt(projected)}"></span>${ticks}
    </div>
    <dl class="gw-facts">
      <div><dt>Restam</dt><dd>${fmt(usage?.remaining)}</dd></div>
      <div><dt>Previsão de fechamento</dt><dd>${fmt(projected)} (${projectedPercent}%)</dd></div>
      <div><dt>Ritmo atual</dt><dd>${fmt(pace?.excludingBoot)}/hora</dd></div>
      <div><dt>Ritmo com abertura</dt><dd>${fmt(pace?.total)}/hora</dd></div>
    </dl>
    <p class="gw-note">A marca vertical é a previsão. As marcas 50/70/85/100 são os degraus de proteção.</p>
  </article>`;
}
function gwHourlyChart(hourly) {
  const buckets = Array.isArray(hourly?.buckets) ? hourly.buckets : [];
  const metric = gatewayHourlyMetric;
  const valueOf = (bucket) => metric === 'total'
    ? gwNum(bucket.reads) + gwNum(bucket.writes) + gwNum(bucket.deletes)
    : metric === 'economy'
      ? gwNum(bucket.cacheHits) + gwNum(bucket.duplicateRequestsAvoided) + gwNum(bucket.writesAvoided)
      : gwNum(bucket[metric]);
  const max = Math.max(1, ...buckets.map(valueOf));
  const width = 720, height = 230, base = 190, top = 18, slot = width / 24, barWidth = Math.min(20, slot - 6);
  const bars = buckets.map((bucket, index) => {
    const value = valueOf(bucket);
    const x = index * slot + (slot - barWidth) / 2;
    const label = `${String(bucket.hour).padStart(2, '0')}h`;
    if (bucket.future) {
      return `<g><rect x="${x}" y="${base - 8}" width="${barWidth}" height="8" rx="3" class="gw-bar-future"><title>${label}: ainda não chegou</title></rect><text x="${x + barWidth / 2}" y="${base + 18}" text-anchor="middle" class="gw-axis">${bucket.hour % 3 === 0 ? label : ''}</text></g>`;
    }
    if (!bucket.collected) {
      return `<g><rect x="${x}" y="${top + 12}" width="${barWidth}" height="${base - top - 12}" rx="3" fill="url(#gwHatch)" class="gw-bar-uncollected"><title>${label}: sem coleta detalhada por hora</title></rect><text x="${x + barWidth / 2}" y="${base + 18}" text-anchor="middle" class="gw-axis">${bucket.hour % 3 === 0 ? label : ''}</text></g>`;
    }
    let y = base;
    const segments = metric === 'total'
      ? [['reads', GW_COLORS.reads], ['writes', GW_COLORS.writes], ['deletes', GW_COLORS.deletes]]
      : metric === 'economy'
        ? [['cacheHits', '#7c5cff'], ['duplicateRequestsAvoided', GW_COLORS.warn], ['writesAvoided', GW_COLORS.writes]]
        : [[metric, GW_COLORS[metric] || GW_COLORS.reads]];
    const rects = segments.map(([key, color]) => {
      const segmentValue = gwNum(bucket[key]);
      const segmentHeight = segmentValue > 0 ? (segmentValue / max) * (base - top) : 0;
      y -= segmentHeight;
      return segmentHeight ? `<rect x="${x}" y="${y}" width="${barWidth}" height="${segmentHeight}" rx="2" fill="${color}"><title>${label} · ${esc(key)}: ${fmt(segmentValue)}</title></rect>` : '';
    }).join('');
    const zeroMark = value === 0 ? `<rect x="${x}" y="${base - 3}" width="${barWidth}" height="3" rx="2" fill="#c7dce9"><title>${label}: zero medido</title></rect>` : '';
    const valueLabel = value > 0 && (value === max || bucket.hour === hourly.currentHour)
      ? `<text x="${x + barWidth / 2}" y="${Math.max(11, y - 5)}" text-anchor="middle" class="gw-bar-value">${fmt(value)}</text>` : '';
    return `<g>${rects}${zeroMark}${valueLabel}<text x="${x + barWidth / 2}" y="${base + 18}" text-anchor="middle" class="gw-axis">${bucket.hour % 3 === 0 ? label : ''}</text></g>`;
  }).join('');
  const buttons = [['total', 'Tudo'], ['reads', 'Leituras'], ['writes', 'Gravações'], ['deletes', 'Exclusões'], ['economy', 'Economia']]
    .map(([key, label]) => `<button type="button" class="gw-chip ${metric === key ? 'active' : ''}" data-gw-hourly="${key}" aria-pressed="${metric === key}">${label}</button>`).join('');
  const remainder = hourly?.uncollectedRemainder || {};
  const remainderTotal = gwNum(remainder.reads) + gwNum(remainder.writes) + gwNum(remainder.deletes);
  const rows = buckets.map((bucket) => {
    const topOrigin = Object.entries(bucket.origins || {}).sort((a, b) =>
      (gwNum(b[1].reads) + gwNum(b[1].writes) + gwNum(b[1].deletes)) - (gwNum(a[1].reads) + gwNum(a[1].writes) + gwNum(a[1].deletes)))[0];
    const state = bucket.future ? 'Ainda não chegou' : !bucket.collected ? 'Sem coleta detalhada' : bucket.partial ? 'Coleta parcial' : 'Coletada';
    return `<tr><th scope="row">${String(bucket.hour).padStart(2, '0')}h–${String((bucket.hour + 1) % 24).padStart(2, '0')}h</th><td>${bucket.collected ? fmt(bucket.reads) : '—'}</td><td>${bucket.collected ? fmt(bucket.writes) : '—'}</td><td>${bucket.collected ? fmt(bucket.deletes) : '—'}</td><td>${bucket.collected ? fmt(gwNum(bucket.cacheHits) + gwNum(bucket.duplicateRequestsAvoided) + gwNum(bucket.writesAvoided)) : '—'}</td><td>${topOrigin ? esc(GW_ORIGIN_NAMES[topOrigin[0]] || topOrigin[0]) : '—'}</td><td>${state}</td></tr>`;
  }).join('');
  return `<div class="gw-toolbar" role="group" aria-label="Métrica do gráfico por hora">${buttons}</div>
    <div class="gw-chart-scroll"><svg class="gw-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Gráfico de consumo por hora no fuso do Firestore. Hora atual ${hourly?.currentHour ?? '—'}h. Pico ${hourly?.peakHour ? `${hourly.peakHour.hour}h com ${fmt(hourly.peakHour.total)} operações` : 'ainda sem pico medido'}.">
      <defs><pattern id="gwHatch" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#eef4f9"></rect><line x1="0" y1="0" x2="0" y2="7" stroke="#b9cddd" stroke-width="2"></line></pattern></defs>
      <line x1="0" y1="${base}" x2="${width}" y2="${base}" class="gw-baseline"></line>${bars}
    </svg></div>
    <ul class="gw-inline-legend"><li><i style="background:${GW_COLORS.reads}"></i>Leituras</li><li><i style="background:${GW_COLORS.writes}"></i>Gravações</li><li><i style="background:${GW_COLORS.deletes}"></i>Exclusões</li><li><i class="gw-hatch-key"></i>Sem coleta detalhada</li><li><i style="background:#e3edf5"></i>Hora futura</li></ul>
    <div class="gw-mini-stats">
      <span><small>COLETA DETALHADA DESDE</small><b>${dateTime(hourly?.startedAt)}</b></span>
      <span><small>HORA DE PICO</small><b>${hourly?.peakHour ? `${String(hourly.peakHour.hour).padStart(2, '0')}h · ${fmt(hourly.peakHour.total)} operações` : 'Ainda sem pico'}</b></span>
      <span><small>DISTRIBUÍDO POR HORA</small><b>${fmt(gwNum(hourly?.totals?.reads) + gwNum(hourly?.totals?.writes) + gwNum(hourly?.totals?.deletes))} operações</b></span>
      <span><small>ANTES DA COLETA DETALHADA</small><b>${fmt(remainderTotal)} operações</b></span>
    </div>
    ${remainderTotal ? `<p class="gw-note">Antes da coleta detalhada houve ${fmt(remainder.reads)} leitura(s), ${fmt(remainder.writes)} gravação(ões) e ${fmt(remainder.deletes)} exclusão(ões). Elas contam na cota do dia, mas não são distribuídas por hora porque o passado não foi medido assim.</p>` : ''}
    <details class="gw-details"><summary>Ver os números exatos de cada hora</summary><div class="gw-table-scroll"><table class="gw-table"><caption>Consumo por hora no fuso America/Los_Angeles</caption><thead><tr><th>Hora</th><th>Leituras</th><th>Gravações</th><th>Exclusões</th><th>Economia</th><th>Maior origem</th><th>Estado</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}
function gwOrigins(gateway) {
  const entries = Object.entries(gateway?.origins || {})
    .map(([key, value], index) => ({ key, ...value, total: gwNum(value.reads) + gwNum(value.writes) + gwNum(value.deletes), color: GW_ORIGIN_COLORS[index % GW_ORIGIN_COLORS.length] }))
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total);
  if (!entries.length) return gwEmpty('Nenhum gasto registrado ainda hoje. Quando algo consumir cota, a origem aparece aqui com nome e participação.');
  const total = entries.reduce((sum, item) => sum + item.total, 0);
  const donut = gwDonut(entries.map((item) => ({ label: GW_ORIGIN_NAMES[item.key] || item.key, value: item.total, color: item.color })), 'operações', fmt(total), 'Participação de cada origem no consumo de hoje');
  const rows = entries.map((item) => `<tr><th scope="row"><i class="gw-dot" style="background:${item.color}"></i>${esc(GW_ORIGIN_NAMES[item.key] || item.key)}</th><td>${fmt(item.reads)}</td><td>${fmt(item.writes)}</td><td>${fmt(item.deletes)}</td><td><b>${fmt(item.total)}</b></td><td><span class="gw-share"><i style="width:${gwPct(item.total, total)}%;background:${item.color}"></i></span>${gwPctLabel(gwPct(item.total, total))}</td></tr>`).join('');
  return `<div class="gw-two-col"><div>${donut}</div><div class="gw-table-scroll"><table class="gw-table"><caption>Quem gastou o quê hoje</caption><thead><tr><th>Origem</th><th>Leituras</th><th>Gravações</th><th>Exclusões</th><th>Total</th><th>Participação</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}
function gwHistory(gateway) {
  const days = gatewayHistoryDays;
  const byDay = new Map((gateway?.history || []).map((item) => [item.day, item]));
  const todayKey = gateway?.period;
  const today = { day: todayKey, reads: gwNum(gateway?.usage?.reads?.used), writes: gwNum(gateway?.usage?.writes?.used), deletes: gwNum(gateway?.usage?.deletes?.used), today: true };
  const series = [];
  const anchor = todayKey ? new Date(`${todayKey}T12:00:00Z`) : new Date();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(anchor.getTime() - offset * 86_400_000);
    const key = date.toISOString().slice(0, 10);
    series.push(offset === 0 ? today : (byDay.has(key) ? { ...byDay.get(key), recorded: true } : { day: key, recorded: false }));
  }
  const recorded = series.filter((item) => item.recorded || item.today);
  const max = Math.max(1, ...recorded.map((item) => gwNum(item.reads) + gwNum(item.writes) + gwNum(item.deletes)));
  const width = 720, height = 220, base = 182, top = 16, slot = width / days, barWidth = Math.min(34, slot - 8);
  const bars = series.map((item, index) => {
    const x = index * slot + (slot - barWidth) / 2;
    const dayLabel = item.day ? item.day.slice(8, 10) + '/' + item.day.slice(5, 7) : '—';
    if (!item.recorded && !item.today) {
      return `<g><rect x="${x}" y="${top + 20}" width="${barWidth}" height="${base - top - 20}" rx="4" fill="url(#gwHatch)"><title>${esc(item.day)}: sem registro</title></rect><text x="${x + barWidth / 2}" y="${base + 18}" text-anchor="middle" class="gw-axis">${days === 7 || index % 5 === 0 || index === days - 1 ? dayLabel : ''}</text></g>`;
    }
    let y = base;
    const rects = [['reads', GW_COLORS.reads], ['writes', GW_COLORS.writes], ['deletes', GW_COLORS.deletes]].map(([key, color]) => {
      const value = gwNum(item[key]);
      const segmentHeight = value > 0 ? (value / max) * (base - top) : 0;
      y -= segmentHeight;
      return segmentHeight ? `<rect x="${x}" y="${y}" width="${barWidth}" height="${segmentHeight}" rx="3" fill="${color}" ${item.today ? 'stroke="#173752" stroke-width="1.5"' : ''}><title>${esc(item.day)}${item.today ? ' (hoje, parcial)' : ''} · ${key}: ${fmt(value)}</title></rect>` : '';
    }).join('');
    const total = gwNum(item.reads) + gwNum(item.writes) + gwNum(item.deletes);
    return `<g>${rects}${total === 0 ? `<rect x="${x}" y="${base - 3}" width="${barWidth}" height="3" rx="2" fill="#c7dce9"><title>${esc(item.day)}: zero medido</title></rect>` : ''}<text x="${x + barWidth / 2}" y="${base + 18}" text-anchor="middle" class="gw-axis ${item.today ? 'gw-axis-today' : ''}">${days === 7 || index % 5 === 0 || index === days - 1 ? dayLabel : ''}</text></g>`;
  }).join('');
  const average = (key) => recorded.length ? Math.round(recorded.reduce((sum, item) => sum + gwNum(item[key]), 0) / recorded.length) : 0;
  const busiest = recorded.slice().sort((a, b) => (gwNum(b.reads) + gwNum(b.writes) + gwNum(b.deletes)) - (gwNum(a.reads) + gwNum(a.writes) + gwNum(a.deletes)))[0];
  const rows = series.slice().reverse().map((item) => `<tr><th scope="row">${esc(item.day)}${item.today ? ' · hoje (parcial)' : ''}</th><td>${item.recorded || item.today ? fmt(item.reads) : 'Sem registro'}</td><td>${item.recorded || item.today ? fmt(item.writes) : '—'}</td><td>${item.recorded || item.today ? fmt(item.deletes) : '—'}</td><td>${item.recorded || item.today ? fmt(gwNum(item.reads) + gwNum(item.writes) + gwNum(item.deletes)) : '—'}</td></tr>`).join('');
  return `<div class="gw-toolbar" role="group" aria-label="Período do histórico">
      <button type="button" class="gw-chip ${days === 7 ? 'active' : ''}" data-gw-history="7" aria-pressed="${days === 7}">7 dias</button>
      <button type="button" class="gw-chip ${days === 30 ? 'active' : ''}" data-gw-history="30" aria-pressed="${days === 30}">30 dias</button>
    </div>
    <div class="gw-chart-scroll"><svg class="gw-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Histórico de consumo dos últimos ${days} dias. Dias hachurados não têm registro; hoje está parcial e contornado.">
      <defs><pattern id="gwHatch" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#eef4f9"></rect><line x1="0" y1="0" x2="0" y2="7" stroke="#b9cddd" stroke-width="2"></line></pattern></defs>
      <line x1="0" y1="${base}" x2="${width}" y2="${base}" class="gw-baseline"></line>${bars}
    </svg></div>
    <div class="gw-mini-stats">
      <span><small>DIAS COM REGISTRO</small><b>${recorded.length} de ${days}</b></span>
      <span><small>MÉDIA DE LEITURAS/DIA</small><b>${fmt(average('reads'))}</b></span>
      <span><small>MÉDIA DE GRAVAÇÕES/DIA</small><b>${fmt(average('writes'))}</b></span>
      <span><small>DIA MAIS MOVIMENTADO</small><b>${busiest ? `${esc(busiest.day)} · ${fmt(gwNum(busiest.reads) + gwNum(busiest.writes) + gwNum(busiest.deletes))}` : '—'}</b></span>
    </div>
    <p class="gw-note">Dia hachurado significa “sem registro”, não zero. Hoje entra parcial, com contorno, e fecha na virada do fuso do Firestore.</p>
    <details class="gw-details"><summary>Ver a tabela do histórico</summary><div class="gw-table-scroll"><table class="gw-table"><caption>Histórico diário do Gateway</caption><thead><tr><th>Dia</th><th>Leituras</th><th>Gravações</th><th>Exclusões</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}
function gwEconomy(gateway) {
  const economy = gateway?.economy || {};
  const hits = gwNum(economy.cacheHits ?? gateway?.cache?.hits);
  const misses = gwNum(economy.cacheMisses ?? gateway?.cache?.misses);
  const duplicates = gwNum(economy.duplicateRequestsAvoided ?? gateway?.duplicateRequestsAvoided);
  const writesAvoided = gwNum(economy.writesAvoided ?? gateway?.writesAvoided);
  const donut = gwDonut([
    { label: 'Acertos de cache', value: hits, color: '#7c5cff' },
    { label: 'Erros de cache', value: misses, color: '#d7e4ef' },
  ], 'de acerto', hits + misses ? `${gwPctLabel(gwPct(hits, hits + misses))}` : '—', 'Acertos e erros do cache hoje');
  const maxBar = Math.max(1, hits, misses, duplicates, writesAvoided);
  const bar = (label, value, color, note) => `<div class="gw-hbar"><span>${esc(label)}</span><div><i style="width:${(value / maxBar) * 100}%;background:${color}"></i></div><b>${fmt(value)}</b><small>${esc(note)}</small></div>`;
  return `<div class="gw-two-col"><div>${donut}</div><div class="gw-hbars">
    ${bar('Acertos de cache', hits, '#7c5cff', 'Resposta reaproveitada sem nova consulta.')}
    ${bar('Erros de cache', misses, '#9db4c6', 'Precisou buscar a informação de verdade.')}
    ${bar('Duplicidades evitadas', duplicates, GW_COLORS.warn, 'Pedidos iguais ao mesmo tempo viraram um só.')}
    ${bar('Gravações evitadas', writesAvoided, GW_COLORS.writes, 'Nada mudou, então nada foi gravado de novo.')}
    <div class="gw-callout"><b>${fmt(duplicates + writesAvoided)} operações evitadas hoje</b><span>Somando duplicidades e gravações que não precisaram acontecer.</span></div>
  </div></div>`;
}
function gwSyncHealth(data) {
  const player = data?.playerSync || {};
  const parts = [
    { label: 'Atualizados', value: gwNum(player.updatedMembers), color: GW_COLORS.writes },
    { label: 'Parciais', value: gwNum(player.partialMembers), color: GW_COLORS.warn },
    { label: 'Desatualizados', value: gwNum(player.staleMembers), color: '#f76b15' },
    { label: 'Limite da API', value: gwNum(player.rateLimitedMembers), color: GW_COLORS.danger },
    { label: 'Pendentes', value: gwNum(player.pendingMembers), color: GW_COLORS.muted },
  ];
  const active = gwNum(player.activeMembers);
  const stacked = active > 0 ? `<div class="gw-stacked" role="img" aria-label="Perfis ativos por estado de sincronização">${parts.filter((part) => part.value > 0).map((part) => `<span style="width:${(part.value / active) * 100}%;background:${part.color}" title="${esc(part.label)}: ${fmt(part.value)}"></span>`).join('')}</div>
    <ul class="gw-legend gw-legend-inline">${parts.map((part) => `<li><i style="background:${part.color}"></i><span>${esc(part.label)}</span><b>${fmt(part.value)}</b><small>${gwPctLabel(gwPct(part.value, active))}</small></li>`).join('')}</ul>`
    : gwEmpty('Nenhum membro ativo para sincronizar agora.');
  const baselineTotal = gwNum(player.baselineCapturedMembers) + gwNum(player.baselinePendingMembers);
  const taskNames = { players: 'Jogadores', clubs: 'Clubes', catalog: 'Catálogo de Brawlers' };
  const tasks = (data?.syncScheduler?.tasks || []).map((task) => `<article class="gw-task-card">
      <div class="gw-task-head"><b>${esc(taskNames[task.name] || task.name)}</b><span class="status-tag ${task.running ? 'warn' : task.enabled ? 'good' : ''}">${task.running ? 'EXECUTANDO' : task.enabled ? 'ATIVA' : 'DESATIVADA'}</span></div>
      <dl class="gw-facts">
        <div><dt>Última tentativa</dt><dd>${dateTime(task.lastAttemptAt)}</dd></div>
        <div><dt>Último sucesso</dt><dd>${dateTime(task.lastSuccessAt)}</dd></div>
        <div><dt>Próxima prevista</dt><dd>${dateTime(task.nextDueAt)} <small>(${gwUntil(task.nextDueAt)})</small></dd></div>
        <div><dt>Falhas seguidas</dt><dd>${fmt(task.failures)}</dd></div>
        <div><dt>Ciclos concluídos</dt><dd>${fmt(task.completed)}</dd></div>
        <div><dt>Intervalo ativo / econômico</dt><dd>${fmt(task.intervalsMinutes?.active)} min / ${fmt(task.intervalsMinutes?.economic)} min</dd></div>
      </dl>
      ${task.lastError ? `<p class="gw-error">Último erro: ${esc(task.lastError)}</p>` : '<p class="gw-note">Sem erro registrado nesta tarefa.</p>'}
    </article>`).join('') || gwEmpty('Nenhuma tarefa automática registrada.');
  const official = data?.officialApi || {};
  return `${stacked}
    <div class="gw-mini-stats">
      <span><small>MEMBROS ATIVOS</small><b>${fmt(active)}</b></span>
      <span><small>BASELINE CAPTURADA</small><b>${fmt(player.baselineCapturedMembers)} de ${fmt(baselineTotal)}</b></span>
      <span><small>ÚLTIMO CICLO DE JOGADORES</small><b>${dateTime(player.lastSyncAt)}</b></span>
      <span><small>DURAÇÃO DO ÚLTIMO CICLO</small><b>${player.durationMs == null ? '—' : gwDuration(player.durationMs)}</b></span>
      <span><small>INTERVALO ENTRE PERFIS</small><b>${fmt(player.minRequestIntervalMs)} ms</b></span>
      <span><small>CICLO AUTOMÁTICO</small><b>a cada ${fmt(player.intervalSeconds)} s em atividade</b></span>
    </div>
    ${player.inProgress ? '<p class="gw-note">Um ciclo de jogadores está executando agora.</p>' : ''}
    ${player.lastError ? `<p class="gw-error">Último erro do ciclo de jogadores: ${esc(player.lastError)}</p>` : ''}
    <h5 class="gw-subtitle">Tarefas automáticas</h5><div class="gw-card-grid">${tasks}</div>
    <div class="gw-card-grid">
      <article class="gw-info-card"><small>CATÁLOGO DE BRAWLERS</small><b>${fmt(data?.catalogSync?.brawlers)} Brawlers</b><p>Fonte: ${esc(data?.catalogSync?.source || '—')} · última atualização ${dateTime(data?.catalogSync?.lastSyncAt)} · rotina a cada ${fmt(data?.catalogSync?.intervalHours)} h.${data?.catalogSync?.inProgress ? ' Atualizando agora.' : ''}</p>${data?.catalogSync?.lastError ? `<p class="gw-error">${esc(data.catalogSync.lastError)}</p>` : ''}</article>
      <article class="gw-info-card"><small>CLUBES</small><b>${fmt(data?.clubSync?.clubs)} clube(s) ativo(s)</b><p>Última sincronização ${dateTime(data?.clubSync?.lastSyncAt)} · rotina a cada ${fmt(data?.clubSync?.intervalMinutes)} min.${data?.clubSync?.inProgress ? ' Sincronizando agora.' : ''}</p>${data?.clubSync?.lastError ? `<p class="gw-error">${esc(data.clubSync.lastError)}</p>` : ''}</article>
      <article class="gw-info-card"><small>API OFICIAL BRAWL STARS</small><b>${official.configured ? 'Configurada' : 'Não configurada'}</b><p>Último sucesso ${dateTime(official.lastSuccessAt)} · última falha ${dateTime(official.lastFailureAt)} · falhas seguidas ${fmt(official.consecutiveFailures)}.</p>${official.cooldownUntil ? `<p class="gw-error">Pausa de proteção até ${dateTime(official.cooldownUntil)} (${gwUntil(official.cooldownUntil)}). ${esc(official.cooldownMessage || '')}</p>` : '<p>Sem pausa de proteção ativa.</p>'}</article>
    </div>`;
}
function gwVaultSurvival(data) {
  const survival = data?.survival || {}, vault = data?.vault || {}, queue = data?.writeQueue || {}, storage = data?.storage || {};
  const charge = survival.active ? gwNum(survival.chargePercent) : 100;
  const queueItems = (queue.items || []).map((item) => `<li><b>${esc(item.label || 'Gravação aguardando')}</b><span>${esc(GW_ORIGIN_NAMES[item.origin] || item.origin || '—')} · desde ${dateTime(item.at)} · tentativas ${fmt(item.attempts)}${item.lastError ? ` · ${esc(item.lastError)}` : ''}</span></li>`).join('');
  const history = (data?.survivalHistory || []).slice().reverse().map((item) => `<li><b>${dateTime(item.startedAt)} → ${dateTime(item.endedAt)}</b><span>Durou ${gwDuration(item.durationMs)} · ${fmt(item.queuedDelivered)} gravação(ões) entregues na volta.</span></li>`).join('');
  const reconciliations = (data?.reconciliations || []).slice().reverse().map((item) => `<li><b>${dateTime(item.at)}</b><span>${fmt(item.queued)} gravação(ões) reconciliadas · regra: ${esc(item.rule || 'mais recente vence')}.</span></li>`).join('');
  return `<div class="gw-two-col">
    <article class="gw-info-card gw-charge-card">
      <small>${survival.active ? 'MODO SOBREVIVÊNCIA ATIVO' : 'CARGA DE SOBREVIVÊNCIA'}</small>
      <div class="gw-charge"><svg viewBox="0 0 120 120" role="img" aria-label="Carga de funcionamento sem o banco: ${charge} por cento de 12 horas">
        <circle cx="60" cy="60" r="46" fill="none" stroke="#e3edf5" stroke-width="14"></circle>
        <circle cx="60" cy="60" r="46" fill="none" stroke="${charge <= 25 ? GW_COLORS.danger : charge <= 50 ? GW_COLORS.warn : GW_COLORS.writes}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${(charge / 100) * 289} 289" transform="rotate(-90 60 60)"></circle>
        <text x="60" y="59" text-anchor="middle" class="gw-donut-value">${charge}%</text>
        <text x="60" y="75" text-anchor="middle" class="gw-donut-label">de 12 horas</text></svg>
        <div>${survival.active
          ? `<b>Funcionando sem o banco desde ${dateTime(survival.startedAt)}</b><p>${esc(survival.reason || '')}</p><p>Decorrido ${gwDuration(survival.elapsedMs)} · restante ${gwDuration(survival.remainingMs)} · carga acaba ${dateTime(survival.endsAt)}.</p>`
          : '<b>Banco respondendo</b><p>A carga está cheia. Se o banco parar, a contagem de 12 horas começa sozinha naquele instante — ela mede quanto tempo o site continua funcionando, não é contagem de cota.</p>'}</div>
      </div>
    </article>
    <div class="gw-card-grid gw-card-grid-one">
      <article class="gw-info-card"><small>COFRE</small><b>${vault.present ? 'Íntegro' : 'Ausente neste disco'}</b><p>${vault.savedAt ? `Cópia de ${dateTime(vault.savedAt)} (há ${gwDuration(vault.ageMs)}).` : 'Sem cópia registrada.'} Fonte: ${esc(vault.source || '—')}.</p>${vault.error ? `<p class="gw-error">${esc(vault.error)}</p>` : ''}</article>
      <article class="gw-info-card"><small>ARMAZENAMENTO</small><b>${esc(storage.driver || '—')} · revisão ${storage.revision ?? '—'}</b><p>Última gravação confirmada: ${dateTime(storage.lastWriteAt)}.</p>${storage.lastWriteError ? `<p class="gw-error">${esc(storage.lastWriteError)}</p>` : ''}</article>
      <article class="gw-info-card"><small>FILA DE ESCRITA</small><b>${fmt(queue.size)} aguardando</b><p>${queue.oldestAt ? `Mais antiga desde ${dateTime(queue.oldestAt)} (há ${gwDuration(queue.oldestAgeMs)}).` : 'Fila vazia — nenhuma gravação aguardando o banco.'}</p>${queueItems ? `<ul class="gw-list">${queueItems}</ul>` : ''}</article>
    </div>
  </div>
  ${history ? `<h5 class="gw-subtitle">Histórico de sobrevivência</h5><ul class="gw-list">${history}</ul>` : '<p class="gw-note">Nenhum episódio de sobrevivência registrado ainda.</p>'}
  ${reconciliations ? `<h5 class="gw-subtitle">Reconciliações da fila</h5><ul class="gw-list">${reconciliations}</ul>` : ''}`;
}
function gwEvents(data) {
  const gateway = data?.gateway || {};
  const deploys = data?.deploysToday || [];
  const maxBoot = Math.max(1, ...deploys.map((item) => gwNum(item.bootReads)));
  const deployRows = deploys.map((item) => `<div class="gw-hbar"><span>${dateTime(item.at)} · ${esc(item.version || '')}</span><div><i style="width:${(gwNum(item.bootReads) / maxBoot) * 100}%;background:${GW_COLORS.reads}"></i></div><b>${item.bootReads == null ? '—' : `${fmt(item.bootReads)} leituras`}</b><small>${esc(item.source || '')}</small></div>`).join('');
  const alerts = (gateway.alerts || []).slice().reverse().map((item) => `<li><b>${dateTime(item.at)}</b><span>${esc(item.cause || '')}</span></li>`).join('');
  const problems = (data?.syncProblems || []).map((item) => `<li><b>${esc(item.displayName || 'Membro')} (${esc(tagLabel(item.playerTag))}) · ${esc(genericStatusLabel(item.status))}</b><span>${esc(item.reason || '')}${item.since ? ` · desde ${dateTime(item.since)} (há ${gwDuration(item.ageMs)})` : ''}</span></li>`).join('');
  const pending = (data?.baselinePending || []).map((item) => `<li><b>${esc(item.displayName || 'Membro')} (${esc(tagLabel(item.playerTag))})</b><span>Baseline pendente${item.since ? ` desde ${dateTime(item.since)} (há ${gwDuration(item.ageMs)})` : ''}${item.captureQueued ? ' · captura automática na fila' : ''}</span><button type="button" class="mini-action primary" data-gateway-capture="${esc(item.id)}">CAPTURAR AGORA</button></li>`).join('');
  const captures = (data?.pendingCaptures || []).map((item) => `<li><b>${esc(item.displayName || item.memberId || 'Membro')}</b><span>Na fila desde ${dateTime(item.queuedAt)} · tentativas ${fmt(item.attempts)}${item.nextAttemptAt ? ` · próxima ${dateTime(item.nextAttemptAt)}` : ''}${item.lastError ? ` · ${esc(item.lastError)}` : ''}</span></li>`).join('');
  return `<div class="gw-mini-stats">
      <span><small>ABERTURA DESTE DEPLOY</small><b>${data?.boot?.bootReads == null ? '—' : `${fmt(data.boot.bootReads)} leitura(s)`}</b></span>
      <span><small>FONTE DA ABERTURA</small><b>${esc(data?.boot?.source || '—')}</b></span>
      <span><small>ORÇAMENTO DE ABERTURA</small><b>${fmt(data?.deployReadBudget)} leituras</b></span>
      <span><small>DEPLOYS HOJE</small><b>${fmt(deploys.length)}</b></span>
      <span><small>COLEÇÕES ADIADAS</small><b>${(data?.boot?.deferredCollections || []).length ? esc(data.boot.deferredCollections.join(', ')) : 'Nenhuma'}</b></span>
    </div>
    ${deployRows ? `<h5 class="gw-subtitle">Custo de abertura dos deploys de hoje</h5><div class="gw-hbars">${deployRows}</div>` : gwEmpty('Nenhum deploy registrado hoje.')}
    <div class="gw-two-col">
      <div><h5 class="gw-subtitle">Alertas recentes</h5>${alerts ? `<ul class="gw-list">${alerts}</ul>` : gwEmpty('Nenhum alerta de cota registrado.')}</div>
      <div><h5 class="gw-subtitle">Problemas de sincronização, com nome</h5>${problems ? `<ul class="gw-list gw-list-warn">${problems}</ul>` : gwEmpty('Nenhum perfil com problema de sincronização.')}</div>
      <div><h5 class="gw-subtitle">Baselines pendentes</h5>${pending ? `<ul class="gw-list">${pending}</ul>` : gwEmpty('Nenhuma baseline pendente.')}</div>
      <div><h5 class="gw-subtitle">Fila de captura automática</h5>${captures ? `<ul class="gw-list">${captures}</ul>` : gwEmpty('Fila de captura vazia.')}</div>
    </div>`;
}
function renderGatewayPanel(data) {
  const body = $('#gatewayPanelBody');
  if (!body) return;
  gatewayPanelData = data || {};
  const d = gatewayPanelData;
  const gateway = d.gateway || {}, usage = gateway.usage || {}, forecast = gateway.forecast || {};
  const survival = d.survival || {}, activity = d.activity || {}, controls = d.controls || {};
  const level = d.protectionLevel || gateway.level || '—';
  const levelLabel = { NORMAL: 'NORMAL', ATTENTION: 'ATENÇÃO', RESTRICTED: 'RESTRITO', CRITICAL: 'CRÍTICO', PROTECTED: 'PROTEGIDO' }[level] || level;
  const lvl = $('#gatewayLevel');
  if (lvl) {
    lvl.textContent = survival.active ? `SOBREVIVÊNCIA · carga ${survival.chargePercent ?? 0}%` : levelLabel;
    lvl.className = `status-tag ${survival.active || ['CRITICAL', 'PROTECTED'].includes(level) ? 'warn' : level === 'NORMAL' ? 'good' : 'warn'}`;
  }
  const maxPercent = Math.max(gwNum(usage.reads?.percent), gwNum(usage.writes?.percent), gwNum(usage.deletes?.percent));
  const modeLabel = { ACTIVE: 'Ativo — gente usando agora', ECONOMIC: 'Econômico — pouco movimento', REST: 'Descanso — sem movimento recente' }[activity.mode] || activity.mode || '—';
  const running = d.syncScheduler?.running || [];
  const summary = `<div class="gw-summary">
      <div class="gw-summary-main"><span class="gw-health-dot ${survival.active ? 'warn' : 'good'}" aria-hidden="true"></span>
        <div><b>${survival.active ? 'Site funcionando pelo cofre' : 'Plataforma respondendo'}</b>
        <p>Proteção em <strong>${esc(levelLabel)}</strong>. ${gateway.backgroundWorkAllowed ? 'Trabalhos de fundo liberados.' : 'Trabalhos de fundo pausados pela proteção de cota.'} ${controls.syncsPaused ? 'Sincronizações pausadas manualmente.' : ''} ${controls.forceEconomic ? 'Modo econômico forçado manualmente.' : ''}</p></div>
      </div>
      <div class="gw-mini-stats">
        <span><small>VERSÃO</small><b>${esc(d.appVersion || '—')}</b></span>
        <span><small>MODO DE ATIVIDADE</small><b>${esc(modeLabel)}</b></span>
        <span><small>ÚLTIMA ATIVIDADE HUMANA</small><b>${dateTime(activity.lastHumanActivityAt)}</b></span>
        <span><small>TAREFAS EXECUTANDO</small><b>${running.length ? esc(running.join(', ')) : 'Nenhuma'}</b></span>
        <span><small>VIRADA DA COTA</small><b>${dateTime(gateway.resetAt)} (${gwUntil(gateway.resetAt)})</b></span>
        <span><small>PAINEL GERADO</small><b>${dateTime(d.generatedAt)}</b></span>
      </div>
      ${d.deployWarning ? `<p class="gw-alert">⚠ ${esc(d.deployWarning)}</p>` : ''}
      ${d.boot?.warning ? `<p class="gw-alert">⚠ ${esc(d.boot.warning)}</p>` : ''}
      ${gateway.persistenceError ? `<p class="gw-alert">⚠ Persistência do contador: ${esc(gateway.persistenceError)}</p>` : ''}
    </div>
    <nav class="gw-nav" aria-label="Seções do painel">
      <a href="#gw-quota">Cota</a><a href="#gw-hourly">Por hora</a><a href="#gw-origins">Origens</a><a href="#gw-history">Histórico</a><a href="#gw-economy">Economia</a><a href="#gw-sync">Sincronizações</a><a href="#gw-vault">Cofre</a><a href="#gw-events">Eventos</a><a href="#gw-controls">Controles</a>
    </nav>`;
  const quota = gwSection('gw-quota', 'ORÇAMENTO DO DIA', 'Cota do Gateway', `Dia ${gateway.period || '—'} no fuso ${gateway.timezone || 'America/Los_Angeles'}. Números internos do Gateway; o oficial fica no Firebase.`, `
    <div class="gw-quota-grid">
      ${gwQuotaCard('LEITURAS', usage.reads, forecast.reads, gateway.pacePerHour?.reads, GW_COLORS.reads)}
      ${gwQuotaCard('GRAVAÇÕES', usage.writes, forecast.writes, gateway.pacePerHour?.writes, GW_COLORS.writes)}
      ${gwQuotaCard('EXCLUSÕES', usage.deletes, forecast.deletes, gateway.pacePerHour?.deletes, GW_COLORS.deletes)}
    </div>
    <div class="gw-protection">
      <div class="gw-protection-head"><b>Escala de proteção</b><span>Maior uso agora: ${maxPercent}%</span></div>
      <div class="gw-protection-track" role="img" aria-label="Escala de proteção: 50 por cento atenção, 70 fundo para, 85 só essencial, 100 somente leitura. Maior uso atual ${maxPercent} por cento.">
        <span class="gw-zone gw-zone-ok" style="width:50%"></span><span class="gw-zone gw-zone-attention" style="width:20%"></span><span class="gw-zone gw-zone-restricted" style="width:15%"></span><span class="gw-zone gw-zone-critical" style="width:15%"></span>
        <i class="gw-protection-marker" style="left:${Math.min(100, maxPercent)}%"></i>
      </div>
      <ul class="gw-protection-labels"><li>Até 50% · normal</li><li>50% · atenção</li><li>70% · fundo para</li><li>85% · só essencial</li><li>100% · somente leitura</li></ul>
      <p class="gw-note">A previsão projeta o ritmo fora da abertura do deploy pelo resto do dia. Ela não é cobrança e não fecha a cota sozinha.</p>
    </div>`);
  const hourly = gwSection('gw-hourly', 'TELEMETRIA NOVA', 'Consumo por hora', 'Cada barra é uma hora no fuso do Firestore. Hora hachurada é sem coleta detalhada — nunca zero inventado.', gwHourlyChart(gateway.hourly));
  const origins = gwSection('gw-origins', 'TRANSPARÊNCIA', 'Quem gastou o quê', 'Participação de cada origem no total de operações de hoje.', gwOrigins(gateway));
  const history = gwSection('gw-history', 'MEMÓRIA DO GATEWAY', 'Histórico diário', 'O contador guarda até 30 dias, incluindo os buckets por hora de cada dia fechado.', gwHistory(gateway));
  const economy = gwSection('gw-economy', 'ECONOMIA', 'Cache e operações evitadas', 'Quanto o Gateway deixou de gastar reaproveitando respostas e cortando duplicidades.', gwEconomy(gateway));
  const sync = gwSection('gw-sync', 'API OFICIAL', 'Saúde das sincronizações', 'Perfis, tarefas automáticas, catálogo, clubes e a pausa de proteção da API.', gwSyncHealth(d));
  const vault = gwSection('gw-vault', 'RESILIÊNCIA', 'Cofre, fila e sobrevivência', 'A cópia que mantém o parque aberto se o banco parar, com a carga de 12 horas.', gwVaultSurvival(d));
  const events = gwSection('gw-events', 'REGISTRO', 'Deploys, alertas e pendências', 'Custo de abertura, alertas de cota e tudo que precisa de nome e sobrenome.', gwEvents(d));
  const controlsSection = gwSection('gw-controls', 'CONTROLES', 'Ações do Gateway', 'Cada botão age uma vez e o painel recarrega com os números novos.', `
    <div class="gw-controls">
      <button type="button" class="btn btn-outline" data-gateway-action="${controls.syncsPaused ? 'resume-syncs' : 'pause-syncs'}">${controls.syncsPaused ? 'RETOMAR SINCRONIZAÇÕES' : 'PAUSAR SINCRONIZAÇÕES'}</button>
      <button type="button" class="btn btn-outline" data-gateway-action="${controls.forceEconomic ? 'release-economic' : 'force-economic'}">${controls.forceEconomic ? 'SAIR DO MODO ECONÔMICO' : 'FORÇAR MODO ECONÔMICO'}</button>
      <button type="button" class="btn btn-outline" data-gateway-action="release-update-lock">LIBERAR TRAVA DE ATUALIZAÇÃO</button>
      <button type="button" class="btn btn-outline" data-gateway-action="reconnect">TENTAR RECONECTAR NO BANCO</button>
      <a class="btn btn-navy" href="${esc(d.firebaseUsageUrl || 'https://console.firebase.google.com/')}" target="_blank" rel="noopener">COTA OFICIAL NO FIREBASE ↗</a>
    </div>
    <ul class="gw-control-notes">
      <li><b>Pausar sincronizações:</b> para as rotinas automáticas sem desligar o site.</li>
      <li><b>Modo econômico:</b> espaça as rotinas e reduz consumo em dia apertado.</li>
      <li><b>Trava de atualização:</b> libera um deploy mesmo com o aviso de muitos deploys no dia.</li>
      <li><b>Reconectar:</b> tenta voltar ao banco agora, sem esperar a reconexão espaçada.</li>
    </ul>
    <p class="gw-note">${esc(d.note || '')} Contador persistido em: ${esc(gateway.statePersistence || '—')} · atualizado em ${dateTime(gateway.updatedAt)}.</p>`);
  body.innerHTML = summary + quota + hourly + origins + history + economy + sync + vault + events + controlsSection;
  body.querySelectorAll('[data-gw-hourly]').forEach((button) => button.addEventListener('click', () => {
    gatewayHourlyMetric = button.dataset.gwHourly;
    renderGatewayPanel(gatewayPanelData);
    $('#gw-hourly')?.scrollIntoView({ block: 'start' });
  }));
  body.querySelectorAll('[data-gw-history]').forEach((button) => button.addEventListener('click', () => {
    gatewayHistoryDays = Number(button.dataset.gwHistory) || 7;
    renderGatewayPanel(gatewayPanelData);
    $('#gw-history')?.scrollIntoView({ block: 'start' });
  }));
  body.querySelectorAll('[data-gateway-action]').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const result = await api('/api/admin/gateway/actions', { method: 'POST', body: JSON.stringify({ action: button.dataset.gatewayAction }) });
      renderGatewayPanel(result);
      toast('Painel atualizado.');
    } catch (error) { toast(error.message); } finally { button.disabled = false; }
  }));
  body.querySelectorAll('[data-gateway-capture]').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const result = await api('/api/admin/gateway/actions', { method: 'POST', body: JSON.stringify({ action: 'capture-baseline', memberId: button.dataset.gatewayCapture }) });
      renderGatewayPanel(result);
      toast('Captura de baseline agendada.');
    } catch (error) { toast(error.message); } finally { button.disabled = false; }
  }));
}
function renderApiStatus() {
  const body = $('#gatewayPanelBody');
  if (body && !gatewayPanelData) body.innerHTML = '<div class="gw-loading" role="status">Carregando o painel completo…</div>';
  api('/api/admin/gateway').then((data) => {
    renderGatewayPanel(data);
    const feedback = $('#apiAdminFeedback');
    if (feedback && !feedback.textContent) feedback.textContent = 'Painel único atualizado. Cada número aparece uma vez, na sua seção.';
  }).catch((error) => {
    if (body) body.innerHTML = `<div class="gw-empty gw-empty-error" role="alert"><b>Painel indisponível agora.</b><p>${esc(error.message)}</p><button type="button" class="btn btn-outline" data-gw-retry>TENTAR DE NOVO</button></div>`;
    body?.querySelector('[data-gw-retry]')?.addEventListener('click', renderApiStatus);
    const lvl = $('#gatewayLevel');
    if (lvl) { lvl.textContent = 'INDISPONÍVEL'; lvl.className = 'status-tag warn'; }
  });
}
function renderSettings(){const f=$('#settingsForm'),s=admin.settings||{};f.elements.recruitmentOpen.checked=s.recruitmentOpen!==false;f.elements.showNickname.checked=s.showNickname!==false;f.elements.showTag.checked=s.showTag===true;const tagNote=f.elements.showTag.closest('.toggle-row')?.querySelector('small');if(tagNote)tagNote.textContent=s.showTag===true?'Ativado pela administração. Cada membro ainda precisa autorizar no próprio perfil.':'Desativado por padrão. Exige autorização do membro.';f.elements.showEvolution.checked=s.showEvolution!==false;f.elements.reservationHours.value=s.reservationHours||72;}
$('#settingsForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const body={recruitmentOpen:f.elements.recruitmentOpen.checked,showNickname:f.elements.showNickname.checked,showTag:f.elements.showTag.checked,showEvolution:f.elements.showEvolution.checked,reservationHours:Number(f.elements.reservationHours.value)};try{await api('/api/admin/settings',{method:'POST',body:JSON.stringify(body)});setFeedback('#settingsFeedback','Configurações salvas.');await loadPublic();await loadAdminData();}catch(err){setFeedback('#settingsFeedback',err.message,true);}});
function populateMessageRecipients(){const sel=$('#messageRecipient');const previous=sel.value;const byTag=new Map();for(const a of admin.applications){const key=String(a.playerTag||a.id).replace(/^#/,'').toUpperCase();byTag.set(key,{id:a.id,name:`${a.displayName} · ${tagLabel(a.playerTag)}`,phone:a.phone,kind:'application',data:a});}for(const m of admin.members){const key=String(m.playerTag||m.id).replace(/^#/,'').toUpperCase();const existing=byTag.get(key);byTag.set(key,{id:m.id,name:`${m.displayName} · ${tagLabel(m.playerTag)}`,phone:existing?.phone||m.phone||null,kind:'member',data:{...m,phone:existing?.phone||m.phone||null}});}const recipients=[...byTag.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));window.starParkMessageRecipients=recipients;sel.innerHTML='<option value="">Selecione candidato ou membro</option>'+recipients.map(x=>`<option value="${x.kind}:${esc(x.id)}">${esc(x.name)}</option>`).join('');if(previous)sel.value=previous;updateMessagePreview();}
const templates={welcome:'Olá, {nome}! Recebemos sua candidatura para a Star Park. Vamos analisar seus dados e em breve retornaremos. A arena é nossa! ⭐',approved:'Olá, {nome}! Sua candidatura foi aprovada. Seu Brawler representante será {brawler}. O próximo passo é combinar sua entrada no grupo da House.',rejected:'Olá, {nome}. Obrigado pelo interesse na Star Park. Neste momento não seguiremos com a candidatura. Agradecemos seu tempo e desejamos boas partidas!',info:'Olá, {nome}! Para continuar a análise da sua candidatura, precisamos confirmar algumas informações. Pode falar com a administração?',whatsapp:'Olá, {nome}! Sua candidatura foi aprovada. Vamos organizar sua entrada no grupo da Star Park pelo WhatsApp. Seu Brawler será {brawler}.',active:'Olá, {nome}! Sua entrada na Star Park foi confirmada. Bem-vindo(a) à House! A arena é nossa! 🏆',general:'Olá, {nome}! A equipe da Star Park gostaria de falar com você sobre a House.',admin:'Olá, {nome}. Este é um comunicado da administração da Star Park.'};
function selectedRecipient(){const [kind,id]=($('#messageRecipient').value||'').split(':');const cached=(window.starParkMessageRecipients||[]).find(x=>x.kind===kind&&String(x.id)===String(id));if(cached)return cached.data;return kind==='application'?admin.applications.find(x=>x.id===id):kind==='member'?admin.members.find(x=>x.id===id):null;}
function updateMessagePreview(){const recipient=selectedRecipient();const template=$('#messageTemplate').value;let text=templates[template]||'';const values={nome:recipient?.displayName||'jogador',nickname:recipient?.gameNickname||'',tag:recipient?.playerTag||'',brawler:recipient?.desiredBrawlerName||recipient?.representedBrawlerName||'seu Brawler',trofeus:recipient?.currentTrophies==null?'':fmt(recipient.currentTrophies),trofeus_iniciais:recipient?.baselineTrophies==null?'':fmt(recipient.baselineTrophies),status:genericStatusLabel(recipient?.status||'')};text=text.replace(/\{(\w+)\}/g,(_,k)=>values[k]??'');$('#messageBody').value=text;$('#messagePreview').textContent=text||'Selecione um destinatário e um modelo para gerar a prévia.';}
$('#messageRecipient').addEventListener('change',updateMessagePreview);$('#messageTemplate').addEventListener('change',updateMessagePreview);$('#messageBody').addEventListener('input',()=>$('#messagePreview').textContent=$('#messageBody').value);
$('#copyMessage').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('#messageBody').value);setFeedback('#messageFeedback','Mensagem copiada.');}catch{setFeedback('#messageFeedback','Não foi possível copiar automaticamente. Selecione e copie o texto.',true);}});
$('#openWhatsApp').addEventListener('click',()=>{const recipient=selectedRecipient();if(!recipient){setFeedback('#messageFeedback','Selecione um destinatário.',true);return;}const phone=recipient.phone;if(!phone){setFeedback('#messageFeedback','Telefone indisponível para sua permissão ou não cadastrado. Não é possível abrir o WhatsApp.',true);return;}const url=`https://wa.me/${phone.replace(/\D/g,'')}?text=${encodeURIComponent($('#messageBody').value)}`;const win=window.open(url,'_blank','noopener,noreferrer');if(win){const [kind,id]=($('#messageRecipient').value||'').split(':');api('/api/admin/messages/log',{method:'POST',body:JSON.stringify({recipientType:kind,recipientId:id,state:'CHAT_OPENED',template:$('#messageTemplate').value})}).catch(()=>{});setFeedback('#messageFeedback','Conversa aberta. O envio deve ser feito manualmente no WhatsApp; abrir o link não marca a mensagem como enviada.');}else setFeedback('#messageFeedback','O navegador bloqueou a nova janela. Permita pop-ups para abrir o WhatsApp.',true);});
$('#recordMessageSent').addEventListener('click',async()=>{const recipient=selectedRecipient();if(!recipient){setFeedback('#messageFeedback','Selecione um destinatário.',true);return;}if(!confirm('Você confirma que enviou esta mensagem manualmente pelo WhatsApp?'))return;const [kind,id]=($('#messageRecipient').value||'').split(':');try{await api('/api/admin/messages/log',{method:'POST',body:JSON.stringify({recipientType:kind,recipientId:id,state:'SENT_CONFIRMED_MANUALLY',template:$('#messageTemplate').value})});setFeedback('#messageFeedback','Envio manual registrado pela administração.');}catch(e){setFeedback('#messageFeedback',e.message,true);}});
$('#adminSyncPlayers').addEventListener('click',async()=>{const b=$('#adminSyncPlayers');b.disabled=true;try{const r=await api('/api/admin/sync-players',{method:'POST',body:'{}'});setFeedback('#apiAdminFeedback',r.message||'Sincronização iniciada. Acompanhe o painel.');toast('Sincronização de jogadores iniciada.');}catch(e){setFeedback('#apiAdminFeedback',e.message,true);}finally{b.disabled=false;renderApiStatus();}});
$('#adminSyncBrawlers').addEventListener('click',async()=>{const b=$('#adminSyncBrawlers');b.disabled=true;try{const r=await api('/api/admin/sync-brawlers',{method:'POST',body:'{}'});setFeedback('#apiAdminFeedback',`Catálogo atualizado: ${r.count} Brawlers.`);await loadPublic();await loadAdminData();}catch(e){setFeedback('#apiAdminFeedback',e.message,true);}finally{b.disabled=false;}});
$('#refreshAll').addEventListener('click',async()=>{try{await loadPublic();if(auth.user&&currentArea==='member'&&userHasRole('MEMBER'))await loadMemberPortal();else if(auth.user&&currentArea==='admin'&&userHasRole('ADMIN'))await loadAdminData();toast('Dados atualizados.');}catch(error){toast(error.message||'Não foi possível atualizar agora.');}});
let liveRefreshInProgress=false;
async function refreshLiveData(){
 if(liveRefreshInProgress||document.visibilityState!=='visible')return;
 liveRefreshInProgress=true;
 try{
  const [summaryResult,membersResult]=await Promise.allSettled([api('/api/public/summary'),api('/api/public/members')]);
  if(summaryResult.status==='fulfilled')summary=summaryResult.value;
  if(membersResult.status==='fulfilled')members=membersResult.value.items||[];
  if(summaryResult.status==='fulfilled'||membersResult.status==='fulfilled'){
   renderHome();renderDirectory();updateHeader();
   if(userHasRole('MEMBER')&&currentPage.startsWith('member-'))await loadMemberPortal();
   if(auth.user&&currentPage==='admin-api')renderApiStatus();
   if(auth.user&&currentPage==='admin-clubs')await loadClubData(true);
  }
 }catch(error){console.warn('[STAR PARK] Atualização visual automática falhou:',error.message);}
 finally{liveRefreshInProgress=false;}
}
setInterval(()=>refreshLiveData(),300_000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshLiveData();});
async function init(){if(['#arena-map','#mapa-vivo','#mapa-vivo-da-arena','#mapa'].includes(location.hash))history.replaceState({},'',location.pathname+location.search+'#brawlers');await loadSession();if(auth.user?.mustChangePassword)await showMustChangePassword();if(userHasRole('ADMIN')){currentArea='admin';applyNavigation();setPage('admin-home');await loadAdminData();void loadPublic().then(()=>{if(currentArea==='admin')renderAdmin();});}else if(userHasRole('MEMBER')){currentArea='member';applyNavigation();setPage('member-home');await loadMemberPortal();void loadPublic();}else{applyNavigation();const hashPage=location.hash.replace('#','');setPage(['brawlers','analytics','rankings','statistics','compare','member-analytics'].includes(hashPage)?hashPage:'home');await loadPublic();}updateRecruitFormState();}

// Sinal de atividade humana: no máximo uma chamada por minuto, sem escritas/leituras no Firestore.
let lastActivityReportAt=0;
function reportHumanActivity(){
 if(document.visibilityState!=='visible')return;
 const now=Date.now();if(now-lastActivityReportAt<60_000)return;lastActivityReportAt=now;
 fetch('/api/activity',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'X-Requested-With':'StarParkActivity'}}).catch(()=>{});
}
for(const eventName of ['pointerdown','keydown','touchstart','wheel'])window.addEventListener(eventName,reportHumanActivity,{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reportHumanActivity();});
if(document.visibilityState==='visible')reportHumanActivity();
init().catch(error=>toast(error.message||'Não foi possível carregar o site. Atualize a página.'));

// 7.6.11: Pacote Mestre da Conta principal — área invisível para os outros cargos.
let masterData=null;
async function loadMaster(){
  if(!auth.user?.primaryOwner)return;
  try{masterData=await api('/api/admin/master');}catch(error){toast(error.message);return;}
  renderMaster();
}
function masterCard(title,body){return `<article class="sp-master-card"><h3>${title}</h3>${body}</article>`;}
function renderMaster(){
  const host=$('#masterContent');if(!host||!auth.user?.primaryOwner)return;
  const nav=$('#masterNavItem');if(nav)nav.hidden=false;
  if(!masterData){host.innerHTML='<div class="empty-box"><b>Carregando a Conta principal…</b></div>';loadMaster();return;}
  const d=masterData;
  const badge=$('#masterAlertCount');if(badge){badge.hidden=!d.unreadAlerts;badge.textContent=d.unreadAlerts;}
  const owners=d.owners.filter(o=>!o.primaryOwner);
  host.innerHTML=`
  <div class="sp-master-hero"><span class="sp-master-star" aria-hidden="true">★</span><div><span class="kicker">SOMENTE A CONTA PRINCIPAL</span><h1>Conta <em>principal</em></h1><p>Os poderes mestres da casa, num lugar só. Nenhuma Propriedade vê esta área.</p></div></div>
  ${d.frozen?`<div class="sp-master-frozen"><b>${d.frozen.panic?'🚨 Modo seguro ligado':'❄️ Casa congelada'}</b><p>${esc(d.frozen.message||'')}</p><label>Para desfazer o pânico, digite DESFAZER PÂNICO<input id="masterUnfreezePhrase" autocomplete="off"></label><label>Sua senha<input id="masterUnfreezePassword" type="password" autocomplete="current-password"></label><button class="btn btn-yellow btn-block" data-master="unfreeze" type="button">DESCONGELAR A CASA</button></div>`:''}
  <div class="sp-master-grid">
  ${masterCard('❄️ Congelar a casa',`<p>Trava o site inteiro com a sua mensagem. Só você entra e descongela.</p><label>Mensagem para todo mundo<input id="masterFreezeMessage" maxlength="200" placeholder="Voltamos já!"></label><button class="btn btn-yellow btn-block" data-master="freeze" type="button">CONGELAR</button>`)}
  ${masterCard('🚨 Botão de pânico',`<p>Congela, derruba todas as sessões e liga o modo seguro. Desfazer só com frase e senha.</p><label>Digite BOTÃO DE PÂNICO<input id="masterPanicPhrase" autocomplete="off"></label><button class="btn btn-block sp-master-danger" data-master="panic" type="button">ACIONAR PÂNICO</button>`)}
  ${masterCard('💾 Backup e restauração',`<p>Cópia completa da casa: ${d.counts.members} membros, ${d.counts.applications} candidaturas, ${d.counts.users} contas.</p><div class="row-actions"><a class="btn btn-yellow" href="/api/admin/master/backup" download>BAIXAR BACKUP</a><a class="btn btn-outline" href="/api/admin/master/export" download>EXPORTAR DADOS</a></div><label>Arquivo de backup<input id="masterRestoreFile" type="file" accept="application/json"></label><label>Digite RESTAURAR BACKUP<input id="masterRestorePhrase" autocomplete="off"></label><label>Sua senha<input id="masterRestorePassword" type="password" autocomplete="current-password"></label><button class="btn btn-block sp-master-danger" data-master="restore" type="button">RESTAURAR</button><small>Antes de restaurar, o site guarda uma cópia automática do estado atual. Sua conta principal nunca é perdida.</small>${d.autoBackupAvailable?'<a class="btn btn-outline btn-block" href="/api/admin/master/auto-backup" download>BAIXAR CÓPIA AUTOMÁTICA</a>':''}`)}
  ${masterCard('👑 Transferir a Conta principal',d.transfer?`<p>Transferência em espera para <b>${esc(d.transfer.targetName||'')}</b>, libera em ${esc(dateTime(d.transfer.effectiveAt))}.</p><label>Digite TRANSFERIR CONTA PRINCIPAL<input id="masterTransferPhrase" autocomplete="off"></label><label>Sua senha<input id="masterTransferPassword" type="password" autocomplete="current-password"></label><div class="row-actions"><button class="btn btn-yellow" data-master="transfer-skip" type="button">PULAR ESPERA</button><button class="btn btn-outline" data-master="transfer-cancel" type="button">CANCELAR</button></div>`:`<p>Passa o posto de principal para uma Propriedade, com 3 dias de espera cancelável.</p><label>Propriedade de destino<select id="masterTransferTarget">${owners.map(o=>`<option value="${esc(o.id)}">${esc(o.name)} (@${esc(o.username||'')})</option>`).join('')||'<option value="">Nenhuma Propriedade ainda</option>'}</select></label><label>Digite TRANSFERIR CONTA PRINCIPAL<input id="masterTransferPhrase" autocomplete="off"></label><label>Sua senha<input id="masterTransferPassword" type="password" autocomplete="current-password"></label><button class="btn btn-yellow btn-block" data-master="transfer-start" type="button">INICIAR TRANSFERÊNCIA</button>`)}
  ${masterCard('🔌 Sessões',`<p>${d.sessions} sessão(ões) ativa(s) agora, contando a sua.</p><label>Digite DERRUBAR SESSÕES<input id="masterSessionsPhrase" autocomplete="off"></label><button class="btn btn-yellow btn-block" data-master="revoke-sessions" type="button">DERRUBAR TODAS</button>`)}
  ${masterCard('📣 Aviso supremo',`<p>${d.notice?`No ar: “${esc(d.notice.text)}”`:'Nenhum aviso no ar.'}</p><label>Texto do aviso<input id="masterNoticeText" maxlength="300" value="${esc(d.notice?.text||'')}"></label><label>Prazo em dias (0 = sem prazo)<input id="masterNoticeDays" type="number" min="0" max="90" value="0"></label><div class="row-actions"><button class="btn btn-yellow" data-master="notice-save" type="button">PUBLICAR AVISO</button><button class="btn btn-outline" data-master="notice-remove" type="button">REMOVER</button></div>`)}
  ${masterCard('👻 Modo fantasma',`<p>Veja o site como um membro, somente leitura, sem agir por ele.</p><label>Membro<select id="masterGhostMember">${d.members.map(m=>`<option value="${esc(m.id)}">${esc(m.displayName)} · ${esc(m.representedBrawlerName||'')}</option>`).join('')}</select></label><button class="btn btn-yellow btn-block" data-master="ghost-start" type="button">ENTRAR COMO FANTASMA</button>`)}
  ${masterCard('🛡️ Gateway e emergência',`<p>Limites de cota e modo de emergência, só da conta principal. Emergência agora: <b>${d.survival?'ligada':'desligada'}</b>.</p><div class="form-grid"><label>Leituras<input id="masterLimitReads" type="number" min="100"></label><label>Gravações<input id="masterLimitWrites" type="number" min="100"></label><label>Exclusões<input id="masterLimitDeletes" type="number" min="50"></label></div><button class="btn btn-outline btn-block" data-master="gateway-limits" type="button">AJUSTAR LIMITES</button><label>Digite MODO DE EMERGÊNCIA<input id="masterEmergencyPhrase" autocomplete="off"></label><div class="row-actions"><button class="btn sp-master-danger" data-master="emergency-on" type="button">FORÇAR EMERGÊNCIA</button><button class="btn btn-yellow" data-master="emergency-off" type="button">SAIR DA EMERGÊNCIA</button></div>`)}
  ${masterCard('🗑️ Apagar dados antigos',`<p>Hoje apagaria: ${d.oldCounts.archivedApplications} candidatura(s) arquivada(s), ${d.oldCounts.leftMembers} membro(s) encerrado(s), ${d.oldCounts.exitArchive} registro(s) de saída. Membro ativo e conta principal nunca são apagados.</p><label class="check-row"><input type="checkbox" id="masterDeleteApps" checked><span>Candidaturas arquivadas</span></label><label class="check-row"><input type="checkbox" id="masterDeleteLeft" checked><span>Membros encerrados</span></label><label class="check-row"><input type="checkbox" id="masterDeleteExit" checked><span>Registros de saída</span></label><label>Mais antigos que (dias)<input id="masterDeleteDays" type="number" min="0" value="0"></label><label>Digite APAGAR DADOS ANTIGOS<input id="masterDeletePhrase" autocomplete="off"></label><label>Sua senha<input id="masterDeletePassword" type="password" autocomplete="current-password"></label><button class="btn btn-block sp-master-danger" data-master="delete-old" type="button">APAGAR</button>`)}
  ${masterCard('🔔 Alertas silenciosos',`${d.unreadAlerts?`<p><b>${d.unreadAlerts} alerta(s) novo(s).</b></p>`:''}${showingNote(Math.min(20,d.alerts.length),d.alerts.length,'alertas')}${d.alerts.slice(0,20).map(a=>`<div class="sp-master-row ${a.readAt?'':'is-unread'}"><b>${esc(a.detail)}</b><small>${esc(dateTime(a.at))}</small></div>`).join('')||'<p>Nenhum alerta.</p>'}<button class="btn btn-outline btn-block" data-master="alerts-read" type="button">MARCAR COMO LIDOS</button>`)}
  ${masterCard('🗺️ Mapa de acessos',showingNote(Math.min(20,d.accessLog.length),d.accessLog.length,'acessos')+d.accessLog.slice(0,20).map(a=>`<div class="sp-master-row"><b>${esc(a.name)} · ${esc(a.role)}</b><small>${esc(dateTime(a.at))} · ${esc(a.origin)}</small></div>`).join('')||'<p>Nenhum acesso registrado ainda.</p>')}
  </div>
  ${masterCard('📜 Auditoria completa e desfazer',`<div class="toolbar"><label class="search-control"><span>⌕</span><input id="masterAuditSearch" type="search" placeholder="Buscar na auditoria..."></label><a class="btn btn-outline" href="/api/admin/master/audit/export" download>EXPORTAR</a></div><div id="masterAuditList">${showingNote(Math.min(60,d.audit.length),d.audit.length,'registros de auditoria')}${d.audit.slice(0,60).map(a=>masterAuditRow(a)).join('')}</div><small>Registro intocável: nenhum cargo apaga ou edita. Ações reversíveis têm botão de desfazer; as outras aparecem como não reversíveis.</small>`)}
  <div id="masterFeedback" class="form-feedback" role="status"></div>`;
  const search=$('#masterAuditSearch');
  if(search)search.addEventListener('input',()=>{const q=search.value.toLowerCase();const found=masterData.audit.filter(a=>`${a.action} ${a.detail} ${a.actorName}`.toLowerCase().includes(q));$('#masterAuditList').innerHTML=found.length?showingNote(Math.min(60,found.length),found.length,'registros neste filtro')+found.slice(0,60).map(a=>masterAuditRow(a)).join(''):'<p>Nada encontrado.</p>';});
}
function masterAuditRow(a){
  return `<div class="sp-master-row"><b>${esc(a.action)}</b><small>${esc(a.actorName)} · ${esc(dateTime(a.at))} · ${esc(a.detail)}</small>${a.reversible?`<span class="row-actions"><input data-undo-phrase="${esc(a.id)}" placeholder="DESFAZER AÇÃO" autocomplete="off"><button class="mini-action primary" data-master-undo="${esc(a.id)}" type="button">DESFAZER</button></span>`:`<small>${a.undoneAt?'Já desfeita.':'Não reversível.'}</small>`}</div>`;
}
async function masterPost(path,body){
  const result=await api(path,{method:'POST',body:JSON.stringify(body||{})});
  masterData=null;await loadMaster();return result;
}
document.addEventListener('click',async event=>{
  const undoBtn=event.target.closest('[data-master-undo]');
  if(undoBtn){
    const phrase=document.querySelector(`[data-undo-phrase="${undoBtn.dataset.masterUndo}"]`)?.value||'';
    try{await masterPost('/api/admin/master/undo',{auditId:undoBtn.dataset.masterUndo,confirmation:phrase});toast('Ação desfeita.');}catch(error){toast(error.message);}
    return;
  }
  const btn=event.target.closest('[data-master]');if(!btn)return;
  const action=btn.dataset.master;const val=id=>document.getElementById(id)?.value||'';
  try{
    if(action==='freeze')await masterPost('/api/admin/master/freeze',{message:val('masterFreezeMessage')});
    else if(action==='unfreeze')await masterPost('/api/admin/master/unfreeze',{confirmation:val('masterUnfreezePhrase'),password:val('masterUnfreezePassword')});
    else if(action==='panic')await masterPost('/api/admin/master/panic',{confirmation:val('masterPanicPhrase')});
    else if(action==='revoke-sessions'){const r=await masterPost('/api/admin/master/sessions/revoke-all',{confirmation:val('masterSessionsPhrase')});toast(`${r.revokedSessions} sessão(ões) derrubadas.`);}
    else if(action==='notice-save')await masterPost('/api/admin/master/notice',{text:val('masterNoticeText'),days:Number(val('masterNoticeDays'))||0});
    else if(action==='notice-remove')await masterPost('/api/admin/master/notice',{text:''});
    else if(action==='ghost-start'){await api('/api/admin/master/ghost/start',{method:'POST',body:JSON.stringify({memberId:val('masterGhostMember')})});await loadSession();setPage('member-home');}
    else if(action==='transfer-start')await masterPost('/api/admin/master/transfer/start',{targetId:val('masterTransferTarget'),confirmation:val('masterTransferPhrase'),password:val('masterTransferPassword')});
    else if(action==='transfer-cancel')await masterPost('/api/admin/master/transfer/cancel',{});
    else if(action==='transfer-skip'){await masterPost('/api/admin/master/transfer/skip-wait',{confirmation:val('masterTransferPhrase'),password:val('masterTransferPassword')});await loadSession();}
    else if(action==='gateway-limits')await masterPost('/api/admin/master/gateway',{action:'set-limits',reads:val('masterLimitReads')?Number(val('masterLimitReads')):null,writes:val('masterLimitWrites')?Number(val('masterLimitWrites')):null,deletes:val('masterLimitDeletes')?Number(val('masterLimitDeletes')):null});
    else if(action==='emergency-on')await masterPost('/api/admin/master/gateway',{action:'enter-emergency',confirmation:val('masterEmergencyPhrase')});
    else if(action==='emergency-off')await masterPost('/api/admin/master/gateway',{action:'exit-emergency'});
    else if(action==='alerts-read')await masterPost('/api/admin/master/alerts/read',{});
    else if(action==='delete-old'){
      const categories=[];if($('#masterDeleteApps')?.checked)categories.push('archivedApplications');if($('#masterDeleteLeft')?.checked)categories.push('leftMembers');if($('#masterDeleteExit')?.checked)categories.push('exitArchive');
      const r=await masterPost('/api/admin/master/delete-old',{categories,olderThanDays:Number(val('masterDeleteDays'))||0,confirmation:val('masterDeletePhrase'),password:val('masterDeletePassword')});
      toast(`Apagado: ${JSON.stringify(r.removed)}`);
    }
    else if(action==='restore'){
      const file=$('#masterRestoreFile')?.files?.[0];if(!file)throw new Error('Escolha o arquivo de backup.');
      const backup=JSON.parse(await file.text());
      await masterPost('/api/admin/master/restore',{backup,confirmation:val('masterRestorePhrase'),password:val('masterRestorePassword')});
      toast('Backup restaurado. A cópia automática do estado anterior ficou guardada no cartão de backup.');
    }
    toast('Feito.');
  }catch(error){toast(error.message);}
});
function renderSupremeAndGhost(session){
  const bar=$('#supremeNoticeBar');
  if(bar){const notice=session?.supremeNotice;bar.hidden=!notice;bar.textContent=notice?`⭐ ${notice.text}`:'';}
  const ghost=$('#ghostBar');
  if(ghost){
    const g=session?.ghost;ghost.hidden=!g;
    if(g)ghost.innerHTML=`<span>👻 Modo fantasma: vendo como <b>${esc(g.displayName)}</b> (somente leitura)</span><button class="mini-action primary" id="ghostExit" type="button">SAIR DO MODO FANTASMA</button>`;
    const exit=$('#ghostExit');
    if(exit)exit.onclick=async()=>{try{await api('/api/admin/master/ghost/exit',{method:'POST',body:'{}'});await loadSession();setPage('admin-master');}catch(error){toast(error.message);}};
  }
}

// 7.7.1 — Analítica da House pública. Só leitura: busca o resultado
// pronto do servidor, calculado dos dados que a sincronização já guarda.
let houseAnalyticsState = { period: '7', data: null, ranking: 'trophies', duelA: '', duelB: '', tab: 'grupo' };
const HA_RANKINGS = {
  trophies: { label: 'Mais troféus', format: (v) => fmt(v) },
  evolution7: { label: 'Evolução em 7 dias', format: (v) => (v > 0 ? '+' : '') + fmt(v) },
  evolution30: { label: 'Evolução em 30 dias', format: (v) => (v > 0 ? '+' : '') + fmt(v) },
  evolutionSinceEntry: { label: 'Evolução desde a entrada', format: (v) => (v > 0 ? '+' : '') + fmt(v) },
  winRate: { label: 'Melhor taxa de vitória', format: (v, e) => `${String(v).replace('.', ',')}% (${e.wins} de ${e.decided})` },
  mostPlayed: { label: 'Quem mais jogou no período', format: (v) => `${fmt(v)} partidas` },
  collection: { label: 'Maior coleção', format: (v) => `${fmt(v)} Brawlers` },
  weekGain: { label: 'Maior saldo da semana', format: (v) => (v > 0 ? '+' : '') + fmt(v) },
  mostLost: { label: 'Quem mais perdeu troféu', format: (v) => `−${fmt(v)} troféus` },
};
const haSigned = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '—' : (Number(v) > 0 ? '+' : '') + fmt(v));
const haPct = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '—' : String(v).replace('.', ',') + '%');
const haDayLabel = (day) => {
  const d = new Date(day + 'T12:00:00');
  return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
};
let houseAnalyticsRequestSeq = 0;
async function loadHouseAnalytics() {
  const box = $('#houseAnalyticsContent');
  if (!box) return;
  const seq = ++houseAnalyticsRequestSeq;
  const { period, duelA, duelB } = houseAnalyticsState;
  const query = new URLSearchParams({ period });
  if (duelA && duelB && duelA !== duelB) { query.set('a', duelA); query.set('b', duelB); }
  try {
    const data = await api(`/api/public/analytics?${query.toString()}`);
    if (seq !== houseAnalyticsRequestSeq) return; // resposta antiga: uma busca mais nova ja assumiu a tela
    houseAnalyticsState.data = data;
    renderHouseAnalytics();
  } catch (error) {
    if (seq !== houseAnalyticsRequestSeq) return;
    box.innerHTML = `<div class="empty-box"><b>Não deu para carregar a Analítica da House.</b><p>${esc(error.message)}</p></div>`;
  }
}
// ---- Gráficos da Analítica da House (SVG/CSS próprios, sem biblioteca) ----
const haRateColor = (rate) => (rate == null ? '#8fb6d9' : rate >= 60 ? '#2ee6a8' : rate >= 50 ? '#42c5f1' : rate >= 42 ? '#ffb03a' : '#ff6b9d');

function haDonut(g) {
  const decided = Math.max(0, g.decided || 0);
  const r = 74; const c = 2 * Math.PI * r;
  const winFrac = decided ? g.wins / decided : 0;
  const lossFrac = decided ? g.losses / decided : 0;
  return `<svg class="ha-donut" viewBox="0 0 190 190" role="img" aria-label="${esc(haPct(g.winRate))} de vitórias, ${fmt(g.wins)} vitórias e ${fmt(g.losses)} derrotas em ${fmt(decided)} partidas decididas">
    <defs>
      <linearGradient id="haWinGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7dffce"/><stop offset="1" stop-color="#12b981"/></linearGradient>
      <linearGradient id="haLossGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9dbd"/><stop offset="1" stop-color="#e83e7e"/></linearGradient>
      <radialGradient id="haDonutGlow"><stop offset="0" stop-color="#ffd83f" stop-opacity=".28"/><stop offset="1" stop-color="#ffd83f" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="95" cy="95" r="90" fill="url(#haDonutGlow)"/>
    <circle cx="95" cy="95" r="${r}" fill="rgba(4,10,38,.55)" stroke="#ffffff2e" stroke-width="26"/>
    <circle cx="95" cy="95" r="${r}" fill="none" stroke="url(#haWinGrad)" stroke-width="26" stroke-linecap="round"
      stroke-dasharray="${(winFrac * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 95 95)"/>
    <circle cx="95" cy="95" r="${r}" fill="none" stroke="url(#haLossGrad)" stroke-width="26" stroke-linecap="round"
      stroke-dasharray="${(lossFrac * c).toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-winFrac * c).toFixed(1)}" transform="rotate(-90 95 95)"/>
    <circle cx="95" cy="95" r="58" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="1.5" stroke-dasharray="3 5"/>
    <text x="95" y="96" text-anchor="middle" class="ha-donut-pct">${esc(haPct(g.winRate))}</text>
    <text x="95" y="120" text-anchor="middle" class="ha-donut-sub">de vitórias</text>
  </svg>`;
}

function haAreaChart(days) {
  const pts = [];
  let acc = 0;
  for (const d of days) { acc += d.net; pts.push({ day: d.day, acc, net: d.net }); }
  if (!pts.length) return '';
  const W = 350; const H = 168; const padL = 24; const padR = 24; const padT = 22; const padB = 26;
  const vals = [0, ...pts.map((p) => p.acc)];
  const min = Math.min(...vals); const max = Math.max(...vals);
  const span = Math.max(1, max - min);
  const x = (i) => padL + (pts.length === 1 ? (W - padL - padR) / 2 : (i / (pts.length - 1)) * (W - padL - padR));
  const y = (v) => padT + (1 - (v - min) / span) * (H - padT - padB);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.acc).toFixed(1)}`).join(' ');
  const area = `${line} L${x(pts.length - 1).toFixed(1)},${y(Math.max(min, 0)).toFixed(1)} L${x(0).toFixed(1)},${y(Math.max(min, 0)).toFixed(1)} Z`;
  const last = pts.at(-1);
  const labelEvery = Math.ceil(pts.length / 6);
  return `<svg class="ha-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Saldo acumulado de troféus no período, terminando em ${esc(haSigned(last.acc))}">
    <defs><linearGradient id="haAreaFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2ee6a8" stop-opacity=".55"/><stop offset="1" stop-color="#1686e7" stop-opacity=".08"/>
    </linearGradient>
    <linearGradient id="haLineGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#42c5f1"/><stop offset=".55" stop-color="#2ee6a8"/><stop offset="1" stop-color="#ffd83f"/></linearGradient></defs>
    ${[0.25, 0.5, 0.75].map((f) => `<line x1="${padL}" x2="${W - padR}" y1="${(padT + f * (H - padT - padB)).toFixed(1)}" y2="${(padT + f * (H - padT - padB)).toFixed(1)}" class="ha-grid"/>`).join('')}
    ${min < 0 ? `<line x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}" class="ha-zero"/>` : ''}
    <path d="${area}" fill="url(#haAreaFill)"/>
    <path d="${line}" fill="none" stroke="url(#haLineGrad)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${x(pts.length - 1).toFixed(1)}" cy="${y(last.acc).toFixed(1)}" r="11" fill="#ffd83f" opacity=".25"/>
    ${pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.acc).toFixed(1)}" r="${i === pts.length - 1 ? 5 : 3}" fill="${p.net >= 0 ? '#2ee6a8' : '#ff5c8a'}" stroke="#07142e" stroke-width="1.6"/>`).join('')}
    <text x="${Math.min(x(pts.length - 1), W - 34)}" y="${Math.max(14, y(last.acc) - 12)}" text-anchor="middle" class="ha-chart-end">${esc(haSigned(last.acc))}</text>
    ${pts.map((p, i) => (i % labelEvery === 0 || i === pts.length - 1)
      ? `<text x="${x(i).toFixed(1)}" y="${H - 7}" text-anchor="middle" class="ha-chart-label">${esc(haDayLabel(p.day).split(',')[1]?.trim() || haDayLabel(p.day))}</text>` : '').join('')}
  </svg>`;
}

function haColumnChart(rows, emptyText, noun = 'itens') {
  const all = rows || [];
  const top = all.slice(0, 6);
  if (!top.length) return `<div class="empty-box small-empty">${esc(emptyText)}</div>`;
  return `<p class="ha-note ha-note-center">Mostrando ${fmt(top.length)} de ${fmt(all.length)} ${esc(noun)} (os com mais partidas no período).</p>
  <div class="ha-columns">${top.map((row) => {
    const name = modeLabel(row.name) === row.name ? row.name : modeLabel(row.name);
    const height = row.winRate == null || !Number.isFinite(Number(row.winRate)) ? 0 : Math.max(0, Math.min(100, Number(row.winRate)));
    return `<div class="ha-col">
      <b class="ha-col-pct" style="color:${haRateColor(row.winRate)}">${esc(haPct(row.winRate))}</b>
      <div class="ha-col-track"><i style="height:${height}%;${height?'':'border-top:0;'}background:linear-gradient(180deg,${haRateColor(row.winRate)},${haRateColor(row.winRate)}bb)"></i></div>
      <span class="ha-col-name">${esc(name)}</span>
      <small>${row.decided ? `${row.wins} de ${row.decided}` : 'sem decisão'}<br>${fmt(row.battles)} partidas</small>
    </div>`;
  }).join('')}</div>`;
}

function haStrengthNote(strength, noun, labelOf) {
  const min = strength?.minDecided ?? 5;
  const strong = strength?.strong || null;
  const weak = strength?.weak || null;
  if (!strong) return `<p class="ha-note">Sem forte/fraco: nenhum ${esc(noun)} com o mínimo de ${fmt(min)} partidas decididas no período.</p>`;
  const strongText = `Forte: <b>${esc(labelOf(strong.name))}</b> ${haPct(strong.winRate)} (${fmt(strong.wins)}/${fmt(strong.decided)})`;
  const weakDistinct = weak && weak.name !== strong.name && Number(weak.winRate) < Number(strong.winRate);
  return `<p class="ha-note">${strongText}${weakDistinct ? ` · fraco: <b>${esc(labelOf(weak.name))}</b> ${haPct(weak.winRate)} (${fmt(weak.wins)}/${fmt(weak.decided)})` : ' · sem fraco distinto'} (mínimo de ${fmt(min)} partidas decididas por ${esc(noun)}).</p>`;
}
function haBrawlerBars(rows, catalogTotal) {
  const all = rows || [];
  if (!all.length) return '<div class="empty-box small-empty">Sem Brawlers no catálogo.</div>';
  const max = Math.max(1, all[0].battles);
  const withBattles = all.filter((r) => r.battles > 0).length;
  const palette = ['#8662e8', '#1686e7', '#ff568b', '#ff8a32', '#1db584', '#42c5f1'];
  return `<p class="ha-note ha-note-center">${fmt(all.length)} de ${fmt(catalogTotal ?? all.length)} Brawlers do catálogo · ${fmt(withBattles)} com partidas no período · role para ver todos</p>
  <div class="ha-hbars ha-hbars-scroll">${all.map((row, i) => `
    <div class="ha-hbar${row.battles > 0 ? '' : ' ha-hbar-zero'}">
      <span class="ha-hbar-name">${row.position ? row.position + 'º ' : ''}${esc(row.name)}</span>
      <span class="ha-hbar-track"><i style="width:${row.battles > 0 ? (row.battles / max * 100).toFixed(2) : 0}%;background:linear-gradient(90deg,${palette[i % palette.length]},${palette[i % palette.length]}99)"></i></span>
      <b>${fmt(row.battles)}</b>
      <span class="ha-rate-chip" style="background:${haRateColor(row.winRate)}">${row.battles === 0 ? 'sem partidas no período' : row.decided ? `${esc(haPct(row.winRate))} · ${row.wins}/${row.decided}` : 'sem decisão'}</span>
    </div>`).join('')}</div>`;
}

function haHeatmap(heat) {
  if (!heat || !heat.max) return '';
  const short = { 'segunda-feira': 'seg', 'terça-feira': 'ter', 'quarta-feira': 'qua', 'quinta-feira': 'qui', 'sexta-feira': 'sex', 'sábado': 'sáb', 'domingo': 'dom' };
  return `<div class="ha-heat" role="img" aria-label="Mapa de calor do ritmo da House por dia da semana e faixa de horário">
    <span></span>${heat.blocks.map((b) => `<span class="ha-heat-head">${esc(b)}</span>`).join('')}
    ${heat.rows.map((row) => `<span class="ha-heat-day">${esc(short[row.weekday] || row.weekday)}</span>${row.cells.map((n) => {
      const t = n / heat.max;
      const bg = n === 0 ? 'rgba(255,255,255,.06)' : `rgba(255,216,63,${(0.16 + t * 0.84).toFixed(2)})`;
      return `<span class="ha-heat-cell ${t > 0.55 ? 'is-hot' : ''}" style="background:${bg}">${n || ''}</span>`;
    }).join('')}`).join('')}
  </div>`;
}

function haDailyChart(days) {
  if (!days.length) return '';
  const W = 350; const H = 238; const padT = 24; const padB = 26; const padX = 6;
  const max = Math.max(1, ...days.map((d) => Math.max(d.gained, d.lost, Math.abs(d.net))));
  const midY = padT + (H - padT - padB) / 2;
  const scale = (H - padT - padB) / 2 / max;
  const slot = (W - padX * 2) / days.length;
  const barW = Math.min(20, slot * 0.34);
  const netLine = days.map((d, i) => `${i ? 'L' : 'M'}${(padX + slot * i + slot / 2).toFixed(1)},${(midY - d.net * scale).toFixed(1)}`).join(' ');
  const labelEvery = Math.ceil(days.length / 7);
  const labelY = Math.min(H - 6, midY + Math.max(...days.map((d) => d.lost)) * scale + 20);
  return `<svg class="ha-chart ha-daily-chart" viewBox="0 0 ${W} ${labelY + 8}" role="img" aria-label="Gráfico dia a dia: troféus ganhos para cima, perdidos para baixo, linha do saldo">
    <defs>
      <linearGradient id="haGainGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dffce"/><stop offset="1" stop-color="#12b981"/></linearGradient>
      <linearGradient id="haLossBarGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5c8a"/><stop offset="1" stop-color="#c9184a"/></linearGradient>
    </defs>
    <line x1="${padX}" x2="${W - padX}" y1="${midY}" y2="${midY}" class="ha-zero"/>
    ${days.map((d, i) => {
      const cx = padX + slot * i + slot / 2;
      const gainH = d.gained * scale; const lossH = d.lost * scale;
      return `<rect x="${(cx - barW - 1).toFixed(1)}" y="${(midY - gainH).toFixed(1)}" width="${barW.toFixed(1)}" height="${gainH.toFixed(1)}" rx="4" fill="url(#haGainGrad)" ${d.isToday ? 'stroke="#ffd83f" stroke-width="2"' : ''}/>
      <rect x="${(cx + 1).toFixed(1)}" y="${midY}" width="${barW.toFixed(1)}" height="${lossH.toFixed(1)}" rx="4" fill="url(#haLossBarGrad)" ${d.isToday ? 'stroke="#ffd83f" stroke-width="2"' : ''}/>
      ${i % labelEvery === 0 || i === days.length - 1 ? `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="ha-chart-label">${esc(haDayLabel(d.day).split(',')[1]?.trim() || '')}</text>` : ''}`;
    }).join('')}
    <path d="${netLine}" fill="none" stroke="#ffd83f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    ${days.map((d, i) => `<circle cx="${(padX + slot * i + slot / 2).toFixed(1)}" cy="${(midY - d.net * scale).toFixed(1)}" r="${d.isToday ? 4.6 : 3.4}" fill="#ffd83f" stroke="#101d32" stroke-width="1.5"/>`).join('')}
    ${days.map((d, i) => (days.length <= 8 || i % labelEvery === 0 || i === days.length - 1)
      ? `<text x="${(padX + slot * i + slot / 2).toFixed(1)}" y="${Math.max(11, midY - d.net * scale - 9).toFixed(1)}" text-anchor="middle" class="ha-net-label ${d.net >= 0 ? 'is-up' : 'is-down'}">${esc(haSigned(d.net))}</text>` : '').join('')}
  </svg>
  <p class="ha-legend"><span><i class="ha-dot ha-dot-gain"></i>ganhou</span><span><i class="ha-dot ha-dot-loss"></i>perdeu</span><span><i class="ha-dot ha-dot-net"></i>saldo do dia</span></p>`;
}

function haRepresentativeArt(entry, extraClass) {
  // Pódio só com corpo inteiro: banco da House primeiro, modelo externo de
  // reserva. Nada de retrato/medalhão de reserva — sem corpo inteiro,
  // cai no fallback elegante de estrela + inicial.
  const brawler = entry.representedBrawlerName ? findRosterBrawler(entry.representedBrawlerName) : null;
  const fullBodyCandidates = brawler ? [...packPrincipaisCandidates(brawler), safeImageUrl(brawler.modelImageUrl)].filter(Boolean) : [];
  const fullBody = fullBodyCandidates[0] || null;
  const label = entry.representedBrawlerName || cleanDisplayName(entry.displayName);
  const fallback = `<span class="ha-art-fallback" role="img" aria-label="Imagem de corpo inteiro de ${esc(label)} indisponível"><i aria-hidden="true">★</i><b>${esc(initials(label))}</b></span>`;
  if (!fullBody) return fallback;
  return `<img class="brawler-character ${extraClass}" src="${esc(fullBody)}"${fullBodyCandidates.length>1?` data-fallbacks="${esc(JSON.stringify(fullBodyCandidates.slice(1)))}"`:''} alt="${esc(brawler.name)} de corpo inteiro" loading="eager" decoding="async" referrerpolicy="no-referrer">${fallback}`;
}

function haPodium(rows, meta) {
  const top = rows.filter((e) => e.ranked && e.value != null && e.position != null && e.position <= 3);
  if (!top.length) return '';
  const classic = top.length === 3 && top[0].position === 1 && top[1].position === 2 && top[2].position === 3;
  const order = classic ? [top[1], top[0], top[2]] : top;
  const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
  const tied = (entry) => top.filter((e) => e.position === entry.position).length > 1;
  return `<div class="ha-podium">${order.map((entry) => `
    <div class="ha-podium-place is-${entry.position}">
      ${entry.position === 1 ? '<span class="ha-podium-crown" aria-hidden="true">👑</span>' : ''}
      <span class="ha-podium-medal" aria-hidden="true">${medals[entry.position] || ''}</span>
      <b>${esc(cleanDisplayName(entry.displayName))}</b>
      <small>${entry.representedBrawlerName ? esc(entry.representedBrawlerName) : ''}${tied(entry) ? `${entry.representedBrawlerName ? ' · ' : ''}empate` : ''}</small>
      <strong>${esc(meta.format(entry.value, entry))}</strong>
      <span class="ha-podium-art">${haRepresentativeArt(entry, 'ha-podium-character')}</span>
      <div class="ha-podium-block">${entry.position}º</div>
    </div>`).join('')}</div>`;
}

function haRankingList(rows, meta, totalMembers) {
  if (!rows.length) return '<div class="empty-box small-empty">Ainda não há membros ativos para este ranking.</div>';
  const maxAbs = Math.max(1, ...rows.map((e) => Math.abs(e.value || 0)));
  const rankedCount = rows.filter((e) => e.ranked).length;
  return `${haPodium(rows, meta)}
  <p class="ha-note ha-note-center">${fmt(rows.length)} de ${fmt(totalMembers ?? rows.length)} membros ativos · ${fmt(rankedCount)} com dados neste ranking${rankedCount < rows.length ? ' · quem não tem dados suficientes aparece no fim, marcado' : ''}</p>
  <ol class="ha-ranking">${rows.map((entry) => `
    <li${entry.ranked ? '' : ' class="ha-rank-unranked"'}>
      <span class="ha-rank-pos">${entry.position ? entry.position + 'º' : '—'}</span>
      <span class="ha-rank-art">${haRepresentativeArt(entry, 'ha-rank-character')}</span>
      <span class="ha-rank-main"><b>${esc(cleanDisplayName(entry.displayName))}</b>
      <small>${entry.representedBrawlerName ? esc(entry.representedBrawlerName) + ' · ' : ''}${entry.ranked ? fmt(entry.battles) + ' partidas no período' + (entry.partialBase ? ' · base parcial' : '') : esc(entry.note || 'sem dados suficientes')}</small>
      <span class="ha-rank-track"><i style="width:${entry.ranked && entry.value ? (Math.abs(entry.value) / maxAbs * 100).toFixed(2) : 0}%" class="${(entry.value || 0) < 0 ? 'is-negative' : ''}"></i></span></span>
      <strong>${entry.ranked ? esc(meta.format(entry.value, entry)) : '—'}</strong>
    </li>`).join('')}</ol>`;
}

function haDuelBars(duel) {
  return `<div class="ha-duel-rows">${duel.categories.map((c) => {
    const format = (v) => v == null ? 'sem dados' : c.format === 'percent' ? haPct(v) : c.format === 'signed' ? haSigned(v) : fmt(v);
    const aAbs = Math.abs(c.aValue || 0); const bAbs = Math.abs(c.bValue || 0);
    const max = Math.max(1, aAbs, bAbs);
    const aW = c.aValue == null || !aAbs ? 0 : (aAbs / max * 100).toFixed(2);
    const bW = c.bValue == null || !bAbs ? 0 : (bAbs / max * 100).toFixed(2);
    const note = c.note ? (c.id === 'strongMode' ? c.note.split(' × ').map((n) => modeLabel(n)).join(' × ') : c.note) : '';
    return `<div class="ha-duel-row">
      <span class="ha-duel-val ${c.winner === 'a' ? 'is-winner' : ''}">${esc(format(c.aValue))}</span>
      <span class="ha-duel-mirror">
        <span class="ha-duel-side is-a"><i style="width:${aW}%" class="${c.winner === 'a' ? 'is-winner' : ''}"></i></span>
        <span class="ha-duel-side is-b"><i style="width:${bW}%" class="${c.winner === 'b' ? 'is-winner' : ''}"></i></span>
      </span>
      <span class="ha-duel-val ${c.winner === 'b' ? 'is-winner' : ''}">${esc(format(c.bValue))}</span>
      <small class="ha-duel-label">${esc(c.label)}${note ? ` · ${esc(note)}` : ''}${c.winner === 'tie' ? ' · empate' : ''}</small>
    </div>`;
  }).join('')}</div>`;
}

function haPeriodText(data) {
  const label = data.period === 'all' ? 'tudo observado' : `${data.period} dias`;
  const range = data.range?.startDay && data.range?.endDay ? ` (${dateLabel(data.range.startDay)} a ${dateLabel(data.range.endDay)})` : '';
  return `${label}${range}`;
}
function haComparableCount(duel) {
  return (duel?.categories || []).filter((c) => c.winner != null).length;
}
function renderHouseAnalytics() {
  const box = $('#houseAnalyticsContent');
  const data = houseAnalyticsState.data;
  if (!box || !data) return;
  const g = data.group;
  const tab = houseAnalyticsState.tab || 'grupo';
  const periodLabel = data.period === 'all' ? 'tudo guardado' : `${data.period} dias`;
  const rankingMeta = HA_RANKINGS[houseAnalyticsState.ranking];
  const rankingRows = data.rankings[houseAnalyticsState.ranking] || [];
  const duel = data.duel;
  const memberOptions = (selected) => '<option value="">Escolher membro</option>' + data.members
    .map((m) => `<option value="${esc(m.id)}" ${m.id === selected ? 'selected' : ''}>${esc(cleanDisplayName(m.displayName))}</option>`).join('');
  const tabs = [['grupo', 'Grupo'], ['diaadia', 'Dia a dia'], ['rankings', 'Rankings'], ['duelo', 'Duelo']];
  const groupTab = `
  <section class="ha-screen ha-screen-group">
    <div class="ha-hero">
      <img class="ha-hero-crew" src="/assets/hero-crew.svg" alt="" aria-hidden="true">
      <div class="ha-hero-shade" aria-hidden="true"></div>
      <div class="ha-hero-copy">
        <span class="ha-kicker">A HOUSE JOGANDO JUNTA</span>
        <div class="ha-hero-main">
          ${haDonut(g)}
          <div class="ha-hero-numbers">
            <small>SALDO DE TROFÉUS</small>
            <strong class="${g.net >= 0 ? 'ha-up' : 'ha-down'}">${haSigned(g.net)}</strong>
            <span class="ha-hero-pills"><b class="ha-pill is-gain">+${fmt(g.gained)} ganhou</b><b class="ha-pill is-loss">−${fmt(g.lost)} perdeu</b></span>
          </div>
        </div>
        <p class="ha-hero-line"><b>${fmt(g.wins)} vitórias</b> em ${fmt(g.decided)} decididas · ${fmt(g.losses)} derrotas</p>
        <div class="ha-stat-strip">
          <div><b>${fmt(g.battles)}</b><small>partidas</small></div>
          <div><b>${fmt(data.sample.activeMembers)}/${fmt(data.sample.totalMembers)}</b><small>membros</small></div>
          <div><b>${data.rhythm.peakHour ? esc(data.rhythm.peakHour.name) : '—'}</b><small>${data.rhythm.peakWeekday ? esc(data.rhythm.peakWeekday.name.replace('-feira','')) : 'ritmo'}</small></div>
        </div>
      </div>
    </div>
    <div class="ha-block">
      <h4>Totais da House</h4>
      ${data.houseTotals ? `<div class="ha-stat-strip">
        <div><b>${fmt(data.houseTotals.totalTrophies)}</b><small>troféus totais${data.houseTotals.totalTrophies == null ? ` (${fmt(data.houseTotals.validTrophyProfiles)}/${fmt(data.houseTotals.totalMembers)} perfis)` : ''}</small></div>
        <div><b>${fmt(data.houseTotals.averageTrophies)}</b><small>média por perfil</small></div>
        <div><b>${fmt(data.houseTotals.highestProfileTrophies)}</b><small>maior recorde</small></div>
      </div>
      <div class="ha-stat-strip">
        <div><b>${fmt(data.houseTotals.officialVictories.total)}</b><small>vitórias oficiais${data.houseTotals.officialVictories.total == null ? ` (${fmt(data.houseTotals.officialVictories.profilesComplete)}/${fmt(data.houseTotals.totalMembers)} perfis)` : ''}</small></div>
        <div><b>${fmt(data.houseTotals.officialVictories.victories3v3)} · ${fmt(data.houseTotals.officialVictories.victoriesSolo)} · ${fmt(data.houseTotals.officialVictories.victoriesDuo)}</b><small>3x3 · Solo · Duo</small></div>
        <div><b>${fmt(data.houseTotals.averageExperienceLevel)}</b><small>nível médio de XP</small></div>
      </div>
      <div class="ha-stat-strip">
        <div><b>${fmt(data.houseTotals.totalBrawlersOwned)}</b><small>Brawlers desbloqueados (soma)</small></div>
        <div><b>${fmt(data.houseTotals.cumulativeObserved.totalObserved)}</b><small>partidas observadas desde a coleta (${fmt(data.houseTotals.cumulativeObserved.wins)}V × ${fmt(data.houseTotals.cumulativeObserved.losses)}D × ${fmt(data.houseTotals.cumulativeObserved.draws)}E)</small></div>
        <div><b>${fmt(data.houseTotals.profileCoverage)}/${fmt(data.houseTotals.totalMembers)}</b><small>perfis com dados</small></div>
      </div>
      <p class="ha-note">Brawler mais usado desde a coleta: <b>${data.houseTotals.mostUsedCumulative ? esc(data.houseTotals.mostUsedCumulative.name) + ' (' + fmt(data.houseTotals.mostUsedCumulative.count) + ')' : '—'}</b> · maior soma de troféus por Brawler: <b>${data.houseTotals.mostTrophyBrawler ? esc(data.houseTotals.mostTrophyBrawler.name) + ' (' + fmt(data.houseTotals.mostTrophyBrawler.trophies) + ')' : '—'}</b>. Soma da House inteira só aparece com todos os perfis; faltando perfil, fica — com a cobertura ao lado, nunca zero inventado.</p>` : ''}
    </div>
    <div class="ha-block">
      <h4>Saldo acumulado</h4>
      ${haAreaChart(data.daily.days)}
    </div>
    <div class="ha-block">
      <h4>Modos</h4>
      ${haStrengthNote(data.modeStrength, 'modo', modeLabel)}
      ${haColumnChart(data.modes, 'Sem partidas observadas neste período.', 'modos')}
    </div>
    <div class="ha-block">
      <h4>Mapas</h4>
      ${haStrengthNote(data.mapStrength, 'mapa', (name) => name)}
      ${haColumnChart(data.maps, 'Sem partidas observadas neste período.', 'mapas')}
    </div>
    <div class="ha-block">
      <h4>Brawlers em partida</h4>
      ${haBrawlerBars(data.brawlersUsed, data.brawlerCatalogTotal)}
    </div>
    <div class="ha-block">
      <h4>Ritmo da House</h4>
      ${haHeatmap(data.rhythm.heatmap)}
      ${data.collection ? `<p class="ha-note">Coleção: <b>${String(data.collection.averageBrawlers).replace('.', ',')} Brawlers</b> por membro · ${fmt(data.collection.gadgets)} acessórios · ${fmt(data.collection.starPowers)} poderes estrela · ${fmt(data.collection.gears)} equipamentos</p>` : ''}
    </div>
  </section>`;
  const dailyTab = `
  <section class="ha-screen">
    <div class="ha-block ha-block-hero">
      <span class="ha-kicker">DIA A DIA · 00:00–23:59</span>
      <h3 class="ha-screen-title">Ganhou, perdeu, saldo</h3>
      ${haDailyChart(data.daily.days)}
      <p class="ha-note ha-note-center">${data.daily.bestDay ? `Melhor: <b>${esc(haDayLabel(data.daily.bestDay.day))}</b> ${haSigned(data.daily.bestDay.net)}` : 'Sem dias com partidas neste período.'}${data.daily.worstDay ? ` · pior: <b>${esc(haDayLabel(data.daily.worstDay.day))}</b> ${haSigned(data.daily.worstDay.net)}` : ''}${data.daily.positiveStreak ? ` · <b>${fmt(data.daily.positiveStreak)} dias no positivo</b>` : ''}</p>
    </div>
    <div class="ha-days">
      ${[...data.daily.days].reverse().map((d) => `
      <div class="ha-day ${d.isToday ? 'is-today' : ''}">
        <div class="ha-day-head"><b>${esc(haDayLabel(d.day))}${d.isToday ? ' · hoje, ainda contando' : ''}</b><strong class="${d.net >= 0 ? 'ha-up' : 'ha-down'}">${haSigned(d.net)}</strong></div>
        <small>ganhou <b class="ha-up">+${fmt(d.gained)}</b> · perdeu <b class="ha-down">−${fmt(d.lost)}</b> · ${fmt(d.battles)} partidas (${fmt(d.wins)}V × ${fmt(d.losses)}D) · ${fmt(d.activeMembers)} membros</small>
      </div>`).join('')}
    </div>
  </section>`;
  const rankingsTab = `
  <section class="ha-screen">
    <div class="ha-block ha-block-hero ha-ranking-hero">
      <div class="ha-block-head"><div><span class="ha-kicker">RANKINGS DA HOUSE</span><h3 class="ha-screen-title">${esc(rankingMeta.label)}</h3></div>
      <button type="button" class="ha-copy" data-ha-copy-ranking>Copiar</button></div>
      <div class="ha-chip-row" role="group" aria-label="Tipo de ranking">
        ${Object.entries(HA_RANKINGS).map(([key, meta]) => `<button type="button" class="ha-chip ${houseAnalyticsState.ranking === key ? 'is-active' : ''}" data-ha-ranking="${key}">${esc(meta.label)}</button>`).join('')}
      </div>
      ${houseAnalyticsState.ranking === 'winRate' ? `<p class="ha-note">Mínimo de ${fmt(data.rankings.winRateMinDecided)} partidas decididas.</p>` : ''}
      ${houseAnalyticsState.ranking === 'mostLost' ? `<p class="ha-note">Perda bruta no período: soma só das perdas, sem compensar com os ganhos.</p>` : ''}
      ${haRankingList(rankingRows, rankingMeta, data.rankings.totalMembers)}
    </div>
  </section>`;
  const duelTab = `
  <section class="ha-screen">
    <div class="ha-block ha-block-hero">
      <div class="ha-block-head"><div><span class="ha-kicker">DUELO DE PERFIL</span><h3 class="ha-screen-title">Um de frente pro outro</h3></div>
      ${duel ? '<button type="button" class="ha-copy" data-ha-copy-duel>Copiar</button>' : ''}</div>
      <div class="ha-duel-pickers">
        <label>Primeiro<select id="haDuelA">${memberOptions(houseAnalyticsState.duelA)}</select></label>
        <span class="ha-vs">VS</span>
        <label>Segundo<select id="haDuelB">${memberOptions(houseAnalyticsState.duelB)}</select></label>
      </div>
      ${duel ? `
      <div class="ha-duel-score">
        <div class="ha-duel-side-name is-a"><b>${esc(cleanDisplayName(duel.a.displayName))}</b><small>${duel.a.representedBrawlerName ? esc(duel.a.representedBrawlerName) + ' · ' : ''}${fmt(duel.a.battles)} partidas no período</small></div>
        <strong>${duel.scoreA}<span>×</span>${duel.scoreB}</strong>
        <div class="ha-duel-side-name is-b"><b>${esc(cleanDisplayName(duel.b.displayName))}</b><small>${duel.b.representedBrawlerName ? esc(duel.b.representedBrawlerName) + ' · ' : ''}${fmt(duel.b.battles)} partidas no período</small></div>
      </div>
      <p class="ha-note ha-note-center">Categorias comparáveis: ${fmt(haComparableCount(duel))} de ${fmt(duel.categories.length)}${duel.ties ? ` · ${fmt(duel.ties)} empate(s)` : ''}. Categoria sem dado de um dos lados não entra no placar.</p>
      ${haDuelBars(duel)}
      <p class="ha-note">Nem tudo é do período selecionado (${esc(haPeriodText(data))}): evolução, saldo, vitórias, taxa, modo forte e Brawler mais usado são do período; troféus atuais, coleção, evolução desde a entrada, recorde, vitórias oficiais e nível de XP são do perfil atual (foto de agora), sem recorte de período. Empate é empate.</p>` : '<p class="ha-note ha-note-center">Escolha dois membros. As categorias de partidas usam o período selecionado; as de perfil (troféus atuais, coleção, recorde, vitórias oficiais e XP) são a foto atual, sem recorte de período. Empate é empate.</p>'}
    </div>
  </section>`;
  box.innerHTML = `
  <div class="ha-arena">
    <nav class="ha-tabs" aria-label="Analítica da House">
      ${tabs.map(([key, label]) => `<button type="button" class="${tab === key ? 'is-active' : ''}" data-ha-tab="${key}" aria-pressed="${tab === key}">${label}</button>`).join('')}
    </nav>
    <div class="ha-controls">
      <div class="ha-chip-row" role="group" aria-label="Período">
        ${[['7', '7 dias'], ['30', '30 dias'], ['all', 'Tudo observado']].map(([value, label]) => `<button type="button" class="ha-chip ${data.period === value ? 'is-active' : ''}" data-ha-period="${value}">${label}</button>`).join('')}
      </div>
      <p class="ha-sample">★ ${fmt(data.sample.uniqueBattles)} partidas observadas · dia 00:00–23:59</p>
    </div>
    ${tab === 'diaadia' ? dailyTab : tab === 'rankings' ? rankingsTab : tab === 'duelo' ? duelTab : groupTab}
    <div class="ha-warnings">${data.warnings.map((w) => `<p>• ${esc(w)}</p>`).join('')}</div>
  </div>`;
}
function haCopyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => toast('Resultado copiado.'));
  toast('Não deu para copiar neste navegador.');
  return Promise.resolve();
}
document.addEventListener('click', (event) => {
  const tabButton = event.target.closest('[data-ha-tab]');
  if (tabButton) { houseAnalyticsState.tab = tabButton.dataset.haTab; renderHouseAnalytics(); return; }
  const periodButton = event.target.closest('[data-ha-period]');
  if (periodButton) { houseAnalyticsState.period = periodButton.dataset.haPeriod; loadHouseAnalytics(); return; }
  const rankingButton = event.target.closest('[data-ha-ranking]');
  if (rankingButton) { houseAnalyticsState.ranking = rankingButton.dataset.haRanking; renderHouseAnalytics(); return; }
  const data = houseAnalyticsState.data;
  if (!data) return;
  if (event.target.closest('[data-ha-copy-ranking]')) {
    const meta = HA_RANKINGS[houseAnalyticsState.ranking];
    const rows = data.rankings[houseAnalyticsState.ranking] || [];
    const rankedCount = rows.filter((e) => e.ranked).length;
    const lines = rows.map((e) => e.ranked
      ? `${e.position}º ${cleanDisplayName(e.displayName)} — ${meta.format(e.value, e)}`
      : `— ${cleanDisplayName(e.displayName)} — ${e.note || 'sem dados suficientes'}`);
    haCopyText(`⭐ STAR PARK · ${meta.label}\nPeríodo selecionado: ${haPeriodText(data)} · gerado em ${dateTime(data.generatedAt)}\nAmostra: ${fmt(data.sample?.uniqueBattles)} partidas observadas no período · ${fmt(rankedCount)} de ${fmt(data.rankings.totalMembers ?? rows.length)} membros ativos com dados neste ranking\n${lines.join('\n')}`);
  }
  if (event.target.closest('[data-ha-copy-duel]') && data.duel) {
    const d = data.duel;
    haCopyText(`⚔️ Duelo de perfil STAR PARK\n${cleanDisplayName(d.a.displayName)} ${d.scoreA} × ${d.scoreB} ${cleanDisplayName(d.b.displayName)}${d.ties ? ` (${d.ties} empate(s))` : ''}\nCategorias comparáveis: ${fmt(haComparableCount(d))} de ${fmt(d.categories.length)}\nPeríodo selecionado: ${haPeriodText(data)} · gerado em ${dateTime(data.generatedAt)}\nAmostra: ${fmt(data.sample?.uniqueBattles)} partidas observadas da House no período · ${cleanDisplayName(d.a.displayName)} ${fmt(d.a.battles)} × ${fmt(d.b.battles)} ${cleanDisplayName(d.b.displayName)} partidas no período\nCategorias de perfil (troféus atuais, coleção, recorde, vitórias oficiais e XP) são a foto atual, sem recorte de período.`);
  }
});
document.addEventListener('change', (event) => {
  if (event.target.id === 'haDuelA' || event.target.id === 'haDuelB') {
    houseAnalyticsState.duelA = $('#haDuelA')?.value || '';
    houseAnalyticsState.duelB = $('#haDuelB')?.value || '';
    if (houseAnalyticsState.duelA && houseAnalyticsState.duelA === houseAnalyticsState.duelB) { toast('Escolha dois membros diferentes.'); return; }
    loadHouseAnalytics();
  }
});
