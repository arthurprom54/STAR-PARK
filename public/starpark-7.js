
(() => {
  'use strict';
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const fmt = value => value == null ? '—' : new Intl.NumberFormat('pt-BR').format(Number(value));
  const date = value => value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value))?String(value)+'T12:00:00':value).toLocaleDateString('pt-BR') : '—';
  const statusNames = {PENDING:'Aguardando análise',IN_REVIEW:'Em análise',NEEDS_INFORMATION:'Precisa de informações',APPROVED:'Aprovada',AWAITING_WHATSAPP:'Aguardando WhatsApp',REJECTED:'Encerrada'};
  const state = {csrf:null,session:null,members:[],brawlers:[],events:[],announcements:[],clubs:[],clubsLoaded:false,journal:null,journalDraftSuggestion:null,journalSlides:[],journalIndex:0,member:null,captain:[],teams:[],queryTimer:null};
            function artCandidates(b){if(!b)return[];if(window.starParkBrawlerArtCandidates)return window.starParkBrawlerArtCandidates(b);const hub=b.key?`https://cdn.brawlhub.gg/assets/brawler-portraits/${b.key}.webp`:null;return [...new Set([b.modelImageUrl,b.imageUrl2,b.imageUrl,hub,b.imageUrl3].filter(Boolean))];}
            function artImg(b,cls,alt){const list=artCandidates(b);if(!list.length)return '';return `<img class="${cls}" src="${esc(list[0])}"${list.length>1?` data-fallbacks="${esc(JSON.stringify(list.slice(1)))}"`:''} alt="${esc(alt||b.name||'')}" loading="eager" decoding="async">`;}
            function findBrawler(name){const needle=String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');if(!needle)return null;return state.brawlers.find(item=>String(item.name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')===needle||String(item.key||'').replace(/[^a-z0-9]/g,'')===needle)||null;}
            function brawlerPortraitMarkup(name,extraClass=''){const b=findBrawler(name);if(!name)return '<span class="sp7-portrait-fallback">Sem representante</span>';const img=b?artImg(b,`sp7-portrait ${extraClass}`,name):'';return img?`${img}<span class="sp7-portrait-fallback sp7-image-fallback" role="img" aria-label="Retrato de ${esc(name)} indisponível">${esc(String(name).slice(0,1))}</span>`:`<span class="sp7-portrait-fallback">${esc(String(name).slice(0,1))}</span>`; }
  async function api(url, options={}) {
    const method=(options.method||'GET').toUpperCase();
    const headers={...(options.headers||{})};
    if(options.body && !headers['Content-Type']) headers['Content-Type']='application/json';
    if(!['GET','HEAD'].includes(method)) {
      if(!state.csrf) await loadSession();
      if(state.csrf) headers['X-CSRF-Token']=state.csrf;
    }
    const response=await fetch(url,{...options,headers,credentials:'same-origin',cache:options.cache||'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||('Erro '+response.status));
    return data;
  }
  async function loadSession(){
    try { const data=await api('/api/session'); state.session=data;state.csrf=data.csrf||null;return data; }
    catch { state.session={authenticated:false,user:null};state.csrf=null;return state.session; }
  }
  function hasRole(role){
    const roles=state.session?.user?.roles||[state.session?.user?.role].filter(Boolean);
    return roles.includes(role)||(role==='ADMIN'&&roles.some(item=>['OWNER','MODERATOR'].includes(item)));
  }
  function notify(message){
    const toast=$('#toast');
    if(toast){toast.textContent=message;toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),3000);}
    else window.alert(message);
  }
  const ROUTE_LABELS={journal:'JORNAL DA ARENA',compare:'DUELO DE PERFIS','member-journal':'MEU REPLAY','member-season':'TEMPORADA DA HOUSE','admin-journal':'JORNAL DA ARENA','admin-captain':'PAINEL DO CAPITÃO',brawlers:'BRAWLERS'};
  function route(name, area='public'){
    if(['arena-map','mapa-vivo','mapa-vivo-da-arena','mapa'].includes(name)){const nav=$('[data-page="brawlers"]');if(nav)nav.click();return;}
    if(name==='member-representative'){const nav=$('[data-page="member-profile"]');if(nav)nav.click();return;}
    if(area==='member'&&!hasRole('MEMBER')){const gate=$('[data-page="member-gate"]');if(gate)gate.click();return;}
    if(area==='admin'&&!hasRole('ADMIN')){const gate=$('[data-page="admin-gate"]');if(gate)gate.click();return;}
    const page=$('#page-'+name);if(!page)return;document.body.classList.toggle('sp7-replay-active',name==='journal'||name==='member-journal');
    $$('.page').forEach(item=>item.classList.toggle('active',item===page));
    $$('.nav-item').forEach(item=>item.classList.toggle('active',item.dataset.spRoute===name||item.dataset.page===name));
    $$('.area-nav').forEach(item=>item.classList.toggle('active',item.id===(area==='member'?'memberNav':area==='admin'?'adminNav':'publicNav')));
    const nav=$('[data-sp-route="'+name+'"]');
    const crumb=$('#crumb');if(crumb)crumb.textContent=ROUTE_LABELS[name]||name.toUpperCase();
    if(window.starParkCloseMenu)window.starParkCloseMenu();else{$('#sidebar')?.classList.remove('open');$('#mobileScrim')?.classList.remove('show');}
    window.scrollTo({top:0,behavior:'smooth'});
    if(name==='journal')loadJournal();
    if(name==='admin-journal')loadJournalAdmin();
    if(name==='member-season')loadMemberSeason();
    if(name==='member-journal')loadMemberJournal();
    if(name==='compare')loadCompare();
    if(name==='admin-captain')loadCaptain();
  }
  function addNav(navId,label,name,area,icon='★'){
    const nav=$('#'+navId);if(!nav||$('[data-sp-route="'+name+'"]'))return;
    const button=document.createElement('button');button.type='button';button.className='nav-item sp7-nav-item';button.dataset.spRoute=name;button.dataset.page=name;button.innerHTML='<span aria-hidden="true">'+esc(icon)+'</span>'+esc(label);
    nav.appendChild(button);
  }
  function addPage(name,html){
    if($('#page-'+name))return;
    const page=document.createElement('section');page.className='page sp7-page';page.id='page-'+name;page.innerHTML=html;
    $('.content-wrap')?.appendChild(page);
  }
  function buildPages(){
    addNav('publicNav','Jornal da Arena','journal','public','◉');
    addNav('publicNav','Duelo de perfis','compare','public','⚔');
    addNav('memberNav','Temporada da House','member-season','member','★');
    addNav('memberNav','Meu Replay','member-journal','member','◉');
    addNav('adminNav','Jornal da Arena','admin-journal','admin','◉');
    addNav('adminNav','Painel do Capitão','admin-captain','admin','♜');
    addPage('journal',`<div id="sp7-journal-public" class="sp7-journal-host" aria-live="polite"><div class="sp7-journal-loading">Preparando a retrospectiva da semana…</div></div>`);
    addPage('compare',`<header class="sp7-page-head duel-head"><div><span class="sp7-kicker">ARENA REPLAY · FRENTE A FRENTE</span><h1>Duelo de <em>perfis.</em></h1><p>Dois lados, um cartaz. Compare jogadores e Brawlers somente com informações do catálogo e dos perfis públicos.</p></div><span class="duel-head-vs" aria-hidden="true">VS</span></header><section class="sp7-panel duel-panel"><div class="sp7-compare-controls"><label class="duel-field duel-field-type"><span class="duel-field-label">Tipo de duelo</span><select id="sp7-compare-type"><option value="players">Jogadores</option><option value="brawlers">Brawlers</option></select></label><label class="duel-field duel-field-a"><span class="duel-field-label">Lado azul · buscar</span><input id="sp7-compare-search-a" type="search" placeholder="Digite para filtrar" list="sp7-compare-list-a"><datalist id="sp7-compare-list-a"></datalist><select id="sp7-compare-a" aria-label="Primeiro lado do duelo"></select></label><label class="duel-field duel-field-b"><span class="duel-field-label">Lado rosa · buscar</span><input id="sp7-compare-search-b" type="search" placeholder="Digite para filtrar" list="sp7-compare-list-b"><datalist id="sp7-compare-list-b"></datalist><select id="sp7-compare-b" aria-label="Segundo lado do duelo"></select></label><button class="sp7-button duel-go" id="sp7-compare-go">LUTAR</button></div><div id="sp7-compare-result" aria-live="polite"></div></section>`);
    addPage('member-season',`<div id="sp7-season-content" aria-live="polite"><div class="season-state season-state-loading"><span class="season-state-seal">ARENA REPLAY</span><h1>Preparando sua temporada…</h1><p>Buscando seus registros sincronizados e as metas da House.</p><div class="season-loading-bar" aria-hidden="true"><i></i></div></div></div>`);
    addPage('member-journal',`<div id="sp7-member-journal" class="sp7-journal-host" aria-live="polite"><div class="sp7-journal-loading">Preparando seu Replay da Arena…</div></div>`);
    addPage('admin-journal',`<header class="sp7-page-head"><div><span class="sp7-kicker">JORNAL SIMPLES</span><h1>Conferir, colocar música e <em>publicar.</em></h1><p>A edição já vem pronta com os números reais. Você só confere, escolhe a música, olha a prévia no celular e publica. Nada muda no site até tocar em publicar.</p></div></header><div id="sp7-journal-editor" class="sp7-journal-editor-host"><div class="sp7-journal-loading">Carregando a redação…</div></div><p id="sp7-j-feedback" class="sp7-feedback" aria-live="polite"></p>`);
    addPage('admin-captain',`<header class="sp7-page-head"><div><span class="sp7-kicker">ORGANIZAÇÃO E RETENÇÃO</span><h1>Painel do <em>Capitão.</em></h1><p>Monte equipes equilibradas e acompanhe a atualização dos dados. Ausência de sincronização não significa abandono.</p></div></header><section class="sp7-panel"><div class="sp7-team-controls"><label>Quantidade de equipes<select id="sp7-team-count"><option>2</option><option>3</option><option>4</option><option>5</option></select></label><label>Máximo de jogadores por equipe<input id="sp7-team-size" type="number" min="2" max="8" value="3"></label><button class="sp7-button" id="sp7-team-balance">EQUILIBRAR EQUIPES</button><button class="sp7-button sp7-secondary" id="sp7-team-save">SALVAR FORMAÇÕES</button><button class="sp7-button sp7-ghost" id="sp7-team-copy">COPIAR ESCALAÇÃO</button></div><div id="sp7-team-groups" class="sp7-team-grid"></div><p id="sp7-team-feedback" class="sp7-feedback"></p></section><section class="sp7-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">SINAIS OBSERVÁVEIS</span><h2>Radar de retenção</h2></div><span class="sp7-muted">Somente registros de sincronização e partidas</span></div><div id="sp7-retention" class="sp7-retention-grid"></div></section>`);
  }
  function insertHomeAndCandidatePanels(){
    const home=$('#page-home .hero-panel');
    if(home&&!$('#sp7-home-journal'))home.insertAdjacentHTML('afterend',`<section id="sp7-home-journal" class="sp7-replay-entry" hidden aria-labelledby="sp7-entry-title"><div class="sp7-entry-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="sp7-entry-star" aria-hidden="true">★</div><div class="sp7-entry-copy"><div class="sp7-entry-topline"><span class="sp7-entry-seal">ARENA REPLAY</span><span class="sp7-entry-period" id="sp7-entry-period">EDIÇÃO DA SEMANA</span></div><p class="sp7-entry-presenter">STAR PARK APRESENTA</p><h2 id="sp7-entry-title">JORNAL<br><span>STAR PARK</span></h2><p class="sp7-entry-subtitle" id="sp7-entry-subtitle">A semana da House em números reais.</p><div class="sp7-entry-stat" id="sp7-entry-stat" hidden><strong id="sp7-entry-stat-value"></strong><span id="sp7-entry-stat-label"></span></div><div class="sp7-entry-chips" id="sp7-entry-chips" aria-label="Destaques da edição"></div><button class="sp7-entry-button" type="button" data-sp-route="journal"><span>ABRIR A RETROSPECTIVA</span><b aria-hidden="true">▶</b></button></div><div class="sp7-entry-art"><span class="sp7-entry-stamp" id="sp7-entry-stamp">EDIÇÃO<br>SEMANAL</span><img id="sp7-home-brawler" alt="" loading="lazy" decoding="async"><span class="sp7-entry-art-name" id="sp7-entry-art-name"></span></div></section>`);
    const form=$('#applicationForm');
    if(form&&!$('#sp7-track-wrap'))form.insertAdjacentHTML('afterend',`<section id="sp7-track-wrap" class="sp7-panel sp7-track-wrap"><span class="sp7-kicker">JÁ ENVIOU SUA CANDIDATURA?</span><h2>Acompanhe seu protocolo.</h2><p>Use o protocolo e o código privado recebidos ao concluir a inscrição. A consulta não revela seus dados pessoais.</p><form id="sp7-track-form" class="sp7-track-form"><label>Protocolo<input name="protocol" placeholder="SP-2026-XXXXXXXX" required maxlength="32" autocomplete="off"></label><label>Código de acesso<input name="code" placeholder="32 caracteres" required maxlength="32" autocomplete="off"></label><button class="sp7-button" type="submit">CONSULTAR</button></form><div id="sp7-track-result" aria-live="polite"></div></section>`);
    const memberHome=$('#page-member-home');
    if(memberHome&&!$('#sp7-member-replay-entry'))memberHome.insertAdjacentHTML('beforeend',`<section id="sp7-member-replay-entry" class="sp7-replay-entry sp7-replay-entry-personal" aria-labelledby="sp7-member-entry-title"><div class="sp7-entry-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="sp7-entry-star" aria-hidden="true">★</div><div class="sp7-entry-copy"><div class="sp7-entry-topline"><span class="sp7-entry-seal">MEU REPLAY</span><span class="sp7-entry-period">SÓ SEUS REGISTROS</span></div><p class="sp7-entry-presenter">SUA SEMANA NA ARENA</p><h2 id="sp7-member-entry-title">SEU<br><span>REPLAY</span></h2><p class="sp7-entry-subtitle">Seu representante, sua subida, sua coleção e o próximo marco.</p><div class="sp7-entry-chips"><span>REPRESENTANTE</span><span>EVOLUÇÃO</span><span>COLEÇÃO</span></div><button class="sp7-entry-button" type="button" data-sp-route="member-journal"><span>REVER MINHA SEMANA</span><b aria-hidden="true">▶</b></button></div><div class="sp7-entry-art"><span class="sp7-entry-stamp">EDIÇÃO<br>PESSOAL</span><img id="sp7-member-entry-brawler" alt="" loading="lazy" decoding="async"><span class="sp7-entry-art-name" id="sp7-member-entry-art-name"></span></div></section>`);
    if(memberHome&&!$('#sp7-member-season-teaser'))memberHome.insertAdjacentHTML('beforeend',`<section id="sp7-member-season-teaser" class="season-teaser" aria-labelledby="sp7-season-teaser-title"><div class="season-teaser-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><div class="season-teaser-copy"><span class="season-teaser-seal">ARENA REPLAY · TEMPORADA</span><h2 id="sp7-season-teaser-title">TEMPORADA<br><span>DA HOUSE</span></h2><p>Sua evolução, a meta coletiva, suas conquistas e os Brawlers que ainda faltam na coleção.</p><div class="season-teaser-chips"><span>META COLETIVA</span><span>CONQUISTAS</span><span>COLEÇÃO</span></div><button class="season-teaser-button" type="button" data-sp-route="member-season"><span>ABRIR MINHA TEMPORADA</span><b aria-hidden="true">▶</b></button></div><div class="season-teaser-art"><span class="season-teaser-stamp">MISSÕES<br>DA ARENA</span><span class="season-teaser-star" aria-hidden="true">★</span></div></section>`);
  }
  document.addEventListener('pointerdown',event=>{if(event.target.closest?.('[data-sp-route="journal"],[data-sp-route="member-journal"],[data-sp-route="admin-journal"]'))ensureJournalAssets().catch(()=>{});},{passive:true});
  document.addEventListener('focusin',event=>{if(event.target.closest?.('[data-sp-route="journal"],[data-sp-route="member-journal"],[data-sp-route="admin-journal"]'))ensureJournalAssets().catch(()=>{});});
  async function loadPublicData(forceRefresh=false){
    if(forceRefresh&&window.starPark7RefreshPublicData)await window.starPark7RefreshPublicData();
    let snapshot=window.starPark7GetPublicSnapshot?.();
    if(!snapshot?.ready){
      await new Promise(resolve=>{
        const finish=()=>resolve();
        window.addEventListener('starpark:public-data',finish,{once:true});
        if(window.starPark7GetPublicSnapshot?.().ready)resolve();
      });
      snapshot=window.starPark7GetPublicSnapshot?.();
    }
    if(snapshot?.ready){state.members=snapshot.members||[];state.brawlers=snapshot.brawlers||[];state.events=snapshot.events||[];state.announcements=snapshot.announcements||[];}
    try{const journal=await api('/api/public/journal');state.journal=journal.issue||null;}catch{}
    renderJournalTeaser();renderUnreadCount();populateJournalHero();
  }
  function renderJournalTeaser(){
    const host=$('#sp7-home-journal');if(!host)return;
    const issue=state.journal;
    host.hidden=!issue;
    if(!issue)return;
    const chapters=Array.isArray(issue?.chapters)?issue.chapters:[];
    const cover=chapters.find(chapter=>chapter.type==='cover')||chapters[0]||null;
    const numbers=chapters.find(chapter=>chapter.type==='house-numbers')||null;
    const growth=chapters.find(chapter=>chapter.type==='house-growth')||null;
    const period=cover?.items?.find(item=>item.label==='Período')?.value||(issue?.periodStart&&issue?.periodEnd?`${date(issue.periodStart)} a ${date(issue.periodEnd)}`:null);
    const periodEl=$('#sp7-entry-period');if(periodEl)periodEl.textContent=period?String(period).toUpperCase():'EDIÇÃO DA SEMANA';
    const subtitle=$('#sp7-entry-subtitle');
    if(subtitle)subtitle.textContent=issue?.subtitle||cover?.description||'A próxima edição está sendo preparada com os registros reais da House.';
    const stat=$('#sp7-entry-stat'),statValue=$('#sp7-entry-stat-value'),statLabel=$('#sp7-entry-stat-label');
    const headline=growth&&Number(growth.value)>0?growth:numbers;
    if(stat&&headline&&headline.value!=null){stat.hidden=false;statValue.textContent=(headline===growth?'+':'')+fmt(headline.value);statLabel.textContent=headline===growth?'TROFÉUS DE EVOLUÇÃO NA SEMANA':String(headline.unit||'NA HOUSE').toUpperCase();}
    else if(stat)stat.hidden=true;
    const chips=$('#sp7-entry-chips');
    if(chips){
      const labels=[];
      if(cover?.value!=null)labels.push(`${fmt(cover.value)} MEMBROS ATIVOS`);
      const battles=cover?.items?.find(item=>/registros de batalha/i.test(item.label||''))?.value;
      if(battles!=null)labels.push(`${fmt(battles)} REGISTROS OBSERVADOS`);
      if(chapters.length)labels.push(`${fmt(chapters.length)} CAPÍTULOS`);
      chips.innerHTML=labels.slice(0,3).map(label=>`<span>${esc(label)}</span>`).join('');
    }
    const heroRaw=issue?.heroBrawler||cover?.brawler||numbers?.brawler||null;
    const hero=(heroRaw&&(findBrawler(heroRaw.name)||heroRaw))||findBrawler('Brock')||state.brawlers.find(item=>artCandidates(item).length)||null;
    const img=$('#sp7-home-brawler'),artName=$('#sp7-entry-art-name');
    const setEntryArt=(el,b,alt)=>{if(!el||!b)return;const list=artCandidates(b);if(!list.length)return;el.classList.remove('sp-image-failed');el.dataset.fallbacks=JSON.stringify(list.slice(1));el.src=list[0];el.alt=alt;};
    setEntryArt(img,hero,hero?.name||'Brawler de capa do Jornal');
    if(artName)artName.textContent=hero?.name?String(hero.name).toUpperCase():'';
    const memberImg=$('#sp7-member-entry-brawler'),memberName=$('#sp7-member-entry-art-name');
    const repName=state.member?.representedBrawlerName||state.session?.user?.representedBrawlerName||null;
    const rep=findBrawler(repName)||hero;
    setEntryArt(memberImg,rep,rep?.name||'Seu representante');
    if(memberName)memberName.textContent=rep?.name?String(rep.name).toUpperCase():'';
  }
  function populateJournalHero(){
    const select=$('#sp7-j-hero');if(!select)return;
    select.innerHTML='<option value="">Sem Brawler de capa</option>'+state.brawlers.map(b=>`<option value="${esc(b.id??b.key)}">${esc(b.name)}</option>`).join('');
  }
  function readIds(){try{return JSON.parse(localStorage.getItem('sp7-read-announcements')||'[]');}catch{return [];}}
  function renderUnreadCount(){
    const read=new Set(readIds()),unread=state.announcements.filter(item=>!read.has(item.id));
    const nav=$('[data-page="announcements"]');
    if(nav){let badge=nav.querySelector('.sp7-unread-badge');if(!badge){badge=document.createElement('em');badge.className='sp7-unread-badge';nav.appendChild(badge);}badge.textContent=unread.length?String(unread.length):'';badge.hidden=!unread.length;}
    const announcementPage=$('#page-announcements');
    if(announcementPage&&!$('#sp7-read-announcements'))announcementPage.insertAdjacentHTML('afterbegin',`<div class="sp7-read-strip" id="sp7-read-announcements"><span>COMUNICADOS NOVOS</span><b id="sp7-unread-number">${unread.length}</b><button type="button" id="sp7-mark-read">MARCAR TODOS COMO LIDOS</button></div>`);
    $('#sp7-unread-number')?.replaceChildren(document.createTextNode(String(unread.length)));
  }
  function markAnnouncementsRead(){
    localStorage.setItem('sp7-read-announcements',JSON.stringify(state.announcements.map(item=>item.id)));
    renderUnreadCount();notify('Comunicados marcados como lidos.');
  }

  let journalAssetsPromise=null;
  function ensureJournalAssets(){
    if(window.StarParkJournalReplay)return Promise.resolve(window.StarParkJournalReplay);
    if(journalAssetsPromise)return journalAssetsPromise;
    journalAssetsPromise=new Promise((resolve,reject)=>{
      const css=document.createElement('link');css.rel='stylesheet';css.href='/journal-replay.css?v=7.5.6';css.dataset.journalAsset='css';
      const script=document.createElement('script');script.src='/journal-replay.js?v=7.5.6';script.defer=true;script.dataset.journalAsset='js';
      let cssDone=false,jsDone=false;
      const done=()=>{if(cssDone&&jsDone&&window.StarParkJournalReplay)resolve(window.StarParkJournalReplay);};
      const fail=()=>{journalAssetsPromise=null;css.remove();script.remove();reject(new Error('Não foi possível carregar o Jornal agora. Confira a conexão e toque em tentar de novo.'));};
      css.addEventListener('load',()=>{cssDone=true;done();});css.addEventListener('error',fail);
      script.addEventListener('load',()=>{jsDone=true;done();});script.addEventListener('error',fail);
      document.head.append(css,script);
    });
    return journalAssetsPromise;
  }
  function journalEmpty(host,title,text,retry){
    document.body.classList.remove('sp7-replay-active');
    host.innerHTML='<div class="sp7-empty sp7-journal-empty" role="status"><span class="sp7-kicker">JORNAL DA ARENA</span><h2>'+esc(title)+'</h2><p>'+esc(text)+'</p><div class="sp7-journal-empty-actions"><button type="button" class="sp7-button" data-journal-back>Voltar para o início</button>'+(retry?'<button type="button" class="sp7-button sp7-secondary" data-journal-retry>Tentar de novo</button>':'')+'</div></div>';
    host.querySelector('[data-journal-back]')?.addEventListener('click',()=>route('home','public'),{once:true});
    if(retry)host.querySelector('[data-journal-retry]')?.addEventListener('click',retry,{once:true});
  }
  function journalLoadError(host,error,retry){
    journalEmpty(host,'O Jornal não abriu agora.',error.message||'Confira a conexão e tente de novo.',retry);
  }
  async function loadJournal(){
    const host=$('#sp7-journal-public');if(!host)return;
    host.innerHTML='<div class="sp7-journal-loading">Preparando a retrospectiva da semana…</div>';
    try{
      const [data]=await Promise.all([api('/api/public/journal'),ensureJournalAssets()]);state.journal=data.issue||null;state.journalArchive=data.archive||[];state.journalSeason=data.season||null;
      if(!state.journal?.chapters?.length||!window.StarParkJournalReplay){journalEmpty(host,'Ainda não há edição publicada.','A administração ainda não publicou a retrospectiva desta semana. Quando publicar, ela aparece aqui e no cartão da página inicial.');return;}
      window.StarParkJournalReplay.mount(host,{issue:state.journal,mode:'weekly'});
    }catch(error){journalLoadError(host,error,loadJournal);}
  }
  async function loadMemberJournal(){
    const host=$('#sp7-member-journal');if(!host||!hasRole('MEMBER'))return;
    host.innerHTML='<div class="sp7-journal-loading">Preparando seu Replay da Arena…</div>';
    try{
      const [data]=await Promise.all([api('/api/member/journal'),ensureJournalAssets()]);const issue=data.issue||data.personal||null;
      if(!issue?.chapters?.length||!window.StarParkJournalReplay){journalEmpty(host,'Seu Replay ainda está ganhando forma.','Ele aparece quando houver registros suficientes do seu perfil. Você pode voltar e continuar usando o site normalmente.');return;}
      window.StarParkJournalReplay.mount(host,{issue,mode:'personal'});
    }catch(error){journalLoadError(host,error,loadMemberJournal);}
  }
  function journalText(){
    const issue=state.journal;if(!issue)return '';
    const lines=(issue.chapters||[]).slice(0,8).map(chapter=>[chapter.title,chapter.value,chapter.unit].filter(Boolean).join(' '));
    return 'STAR PARK, JORNAL DA ARENA\n'+issue.title+'\n'+(issue.subtitle||'')+'\n\n'+lines.join('\n')+'\n\nA ARENA É NOSSA!';
  }
  async function copyText(value){
    try{await navigator.clipboard.writeText(value);notify('Texto copiado.');}
    catch{const area=document.createElement('textarea');area.value=value;document.body.appendChild(area);area.select();document.execCommand('copy');area.remove();notify('Texto copiado.');}
  }
  async function loadJournalAdmin(){
    if(!hasRole('ADMIN'))return;
    const host=$('#sp7-journal-editor'),feedback=$('#sp7-j-feedback');if(!host)return;
    host.innerHTML='<div class="sp7-journal-loading">Carregando dados reais da semana…</div>';
    try{
      const [data]=await Promise.all([api('/api/admin/journal'),ensureJournalAssets()]);
      state.journalDraftSuggestion=data.suggested||null;state.journalArchive=data.archive||data.items||[];state.journalSeason=data.season||null;
      const draft=(data.items||[]).find(item=>item.status==='DRAFT')||null;
      state.editingJournalId=draft?.id||null;
      if(!window.StarParkJournalReplay?.mountEditor)throw new Error('Editor do Jornal indisponível nesta versão.');
      window.StarParkJournalReplay.mountEditor(host,{
        issue:draft||data.suggested,
        suggested:data.suggested,
        archive:data.items||data.archive||[],
        season:data.season||null,
        brawlers:state.brawlers,currentPublished:data.currentPublished||null,partialMembers:data.partialMembers||[],
        onSave:async(editorial,status)=>{
          const payload={...editorial,id:state.editingJournalId||undefined,status:status==='published'?'PUBLISHED':'DRAFT'};
          const result=await api('/api/admin/journal',{method:'POST',body:JSON.stringify(payload)});
          state.editingJournalId=result.issue?.id||state.editingJournalId;
          if(feedback)feedback.textContent=status==='published'?'Edição publicada e congelada na área pública.':(result.preservedPublishedId?'Rascunho salvo em cópia própria. A edição publicada continua no ar.':'Rascunho salvo. A edição ainda não está pública.');
          if(status==='published'){state.journal=result.issue;await loadPublicData();}
          return result;
        },
        onDelete:async(edition)=>{
          const result=await api('/api/admin/journal/'+encodeURIComponent(edition.id),{method:'DELETE'});
          if(state.editingJournalId===edition.id)state.editingJournalId=null;
          if(feedback)feedback.textContent=edition.status==='PUBLISHED'
            ?'Edição publicada apagada. A entrada do Jornal saiu da home e a página do Jornal ficou sem edição publicada. Você pode criar e publicar uma nova edição.'
            :'Rascunho apagado.';
          await loadPublicData();
          await loadJournalAdmin();
          return result;
        }
      });
      if(feedback)feedback.textContent='Dados reais carregados. Revise os capítulos e a prévia antes de publicar.';
    }catch(error){journalLoadError(host,error,loadJournalAdmin);if(feedback)feedback.textContent=error.message;}
  }
  function seasonPortrait(name,extraClass='',preferModel=false){
    const b=state.brawlers.find(item=>String(item.name||'').toLocaleLowerCase('pt-BR')===String(name||'').toLocaleLowerCase('pt-BR'));
    const sources=artCandidates(b||findBrawler(name));
    if(!sources.length)return `<span class="season-portrait-fallback ${extraClass}" role="img" aria-label="Arte de ${esc(name||'Brawler')} indisponível">${esc(String(name||'?').slice(0,1))}</span>`;
    return `<img class="season-portrait ${extraClass}" src="${esc(sources[0])}"${sources.length>1?` data-fallbacks="${esc(JSON.stringify(sources.slice(1)))}"`:''} alt="${esc(name)}" loading="eager" decoding="async"><span class="season-portrait-fallback season-portrait-fallback-hidden" role="img" aria-label="Arte de ${esc(name||'Brawler')} indisponível">${esc(String(name||'?').slice(0,1))}</span>`;
  }
  function seasonProgress(pct,label){
    const value=pct==null||!Number.isFinite(Number(pct))?null:Math.max(0,Math.min(100,Number(pct)));
    return `<div class="season-progress" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" ${value==null?'':`aria-valuenow="${Math.round(value)}"`}><i style="width:${value==null?0:value}%"></i><span>${value==null?'SEM DADO':Math.round(value)+'%'}</span></div>`;
  }
  async function loadMemberSeason(){
    const host=$('#sp7-season-content');if(!host||!hasRole('MEMBER'))return;
    host.innerHTML=`<div class="season-state season-state-loading"><span class="season-state-seal">ARENA REPLAY</span><h1>Preparando sua temporada…</h1><p>Buscando seus registros sincronizados e as metas da House.</p><div class="season-loading-bar" aria-hidden="true"><i></i></div></div>`;
    try{
      const [profile,goals]=await Promise.all([api('/api/member/me'),api('/api/public/goals')]);
      const m=profile.member||{},owned=Array.isArray(m.brawlers)?m.brawlers:[],stats=m.playerStats||{},battle=m.battleStats||{};
      const milestones=[1000,5000,10000,15000,20000,25000,30000,40000,50000],trophies=Number(m.currentTrophies)||0,nearest=milestones.find(mark=>mark>trophies),winRate=Number(battle.totalObserved||0)>0?Math.round(Number(battle.wins||0)/Number(battle.totalObserved)*100):null;
      const medals=[{name:'Primeiros passos',description:'Perfil sincronizado pela API',earned:Boolean(m.lastSyncedAt)},{name:'Coleção em movimento',description:'Pelo menos 20 Brawlers registrados',earned:owned.length>=20},{name:'Dez partidas observadas',description:'O Star Park registrou dez partidas',earned:Number(battle.totalObserved||0)>=10},{name:'Marco dos 25 mil',description:'Alcançar 25.000 troféus',earned:trophies>=25000}];
      const missing=state.brawlers.filter(b=>!owned.some(x=>String(x.id)===String(b.id)||String(x.name||'').toLowerCase()===String(b.name).toLowerCase()));
      const highPower=owned.filter(b=>Number(b.power)>=10).sort((a,b)=>Number(b.power)-Number(a.power)).slice(0,8);
      const nextStep=nearest?'Faltam '+fmt(nearest-trophies)+' troféus para seu próximo marco.':missing.length?'Confira os Brawlers ainda não registrados na sua coleção.':'Continue acompanhando seus registros de evolução e partidas.';
      const activeGoals=(goals.items||[]).filter(g=>g.status==='ACTIVE');
      const repName=m.representedBrawlerName||'';
      const evolution=m.baselineTrophies==null?null:trophies-Number(m.baselineTrophies);
      const collectionPct=state.brawlers.length?owned.length/state.brawlers.length*100:null;
      const goalsHtml=activeGoals.map((g,i)=>`<article class="season-mission-card season-mission-collective tone-${i%3}"><span class="season-mission-seal">MISSÃO COLETIVA</span><span class="season-mission-star" aria-hidden="true">★</span><h3>${esc(g.title)}</h3><p>${esc(g.description||'Meta da House nesta temporada.')}</p><strong class="season-mission-number">${g.current==null?'—':fmt(g.current)}<small>${g.current==null?'DADOS INSUFICIENTES':'DE '+fmt(g.target)}</small></strong>${seasonProgress(g.progress,'Progresso da meta coletiva '+g.title)}<span class="season-mission-foot">${g.current==null?'Aguardando registros para calcular':'Faltam '+fmt(Math.max(0,Number(g.target)-Number(g.current)))+' para fechar a missão'}</span></article>`).join('');
      const medalsHtml=medals.map((item,i)=>`<article class="season-mission-card season-medal tone-${i%3} ${item.earned?'is-earned':'is-locked'}"><span class="season-mission-seal">${item.earned?'CONQUISTADA':'EM ABERTO'}</span><span class="season-medal-badge" aria-hidden="true">★</span><h3>${esc(item.name)}</h3><p>${esc(item.description)}</p><span class="season-mission-foot">${item.earned?'Carimbo da House garantido':'Ainda não conquistada'}</span></article>`).join('');
      host.innerHTML=`
      <section class="season-hero" aria-labelledby="season-title">
        <div class="season-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="season-hero-copy">
          <div class="season-topline"><span class="season-seal">ARENA REPLAY</span><span class="season-period">TEMPORADA DA HOUSE</span></div>
          <p class="season-presenter">STAR PARK APRESENTA</p>
          <h1 id="season-title">TEMPORADA<br><span>DA HOUSE</span></h1>
          <p class="season-subtitle">Suas missões, a meta coletiva e a coleção, só com registros reais da sua conta sincronizada.</p>
          <div class="season-hero-stat"><strong>${fmt(m.currentTrophies)}</strong><span>TROFÉUS<br>ATUAIS</span></div>
          <div class="season-chips"><span>${fmt(owned.length)} NA COLEÇÃO</span><span>${fmt(battle.totalObserved||0)} PARTIDAS OBSERVADAS</span><span>${fmt(medals.filter(x=>x.earned).length)} DE ${fmt(medals.length)} CONQUISTAS</span></div>
        </div>
        <div class="season-hero-art">
          <span class="season-stamp">MISSÕES<br>DA ARENA</span>
          ${repName?seasonPortrait(repName,'season-hero-brawler',true):'<span class="season-hero-star" aria-hidden="true">★</span>'}
          ${repName?`<span class="season-art-name">${esc(repName.toUpperCase())}</span>`:''}
        </div>
      </section>

      <section class="season-section season-form" aria-labelledby="season-form-title">
        <header class="season-section-head"><div><span class="season-kicker">RADAR DE FORMA</span><h2 id="season-form-title">Partidas <em>observadas.</em></h2></div><span class="season-head-seal">${fmt(battle.totalObserved||0)} REGISTROS</span></header>
        <div class="season-form-grid">
          <article class="season-number-card tone-blue"><strong>${winRate===null?'—':winRate+'%'}</strong><span>TAXA DE VITÓRIA</span>${seasonProgress(winRate,'Taxa de vitória observada')}</article>
          <article class="season-number-card tone-green"><strong>${fmt(battle.wins||0)}</strong><span>VITÓRIAS OBSERVADAS</span></article>
          <article class="season-number-card tone-pink"><strong>${fmt(battle.losses||0)}</strong><span>DERROTAS OBSERVADAS</span></article>
          <article class="season-number-card tone-orange"><strong>${fmt(battle.draws||0)}</strong><span>EMPATES OBSERVADOS</span></article>
        </div>
        <p class="season-note">Indicadores calculados apenas sobre partidas que a API registrou. Partida não observada não entra na conta.</p>
      </section>

      <div class="season-stat-grid">
        <article class="season-stat tone-blue"><small>TROFÉUS ATUAIS</small><strong>${fmt(m.currentTrophies)}</strong></article>
        <article class="season-stat tone-green"><small>EVOLUÇÃO DESDE A ENTRADA</small><strong>${evolution==null?'—':(evolution>=0?'+':'')+fmt(evolution)}</strong></article>
        <article class="season-stat tone-purple"><small>BRAWLERS NA COLEÇÃO</small><strong>${fmt(owned.length)}<span>/${fmt(state.brawlers.length||owned.length)}</span></strong></article>
        <article class="season-stat tone-orange"><small>PARTIDAS OBSERVADAS</small><strong>${fmt(battle.totalObserved||0)}</strong></article>
      </div>

      <div class="season-two">
        <section class="season-section season-next" aria-labelledby="season-next-title">
          <header class="season-section-head"><div><span class="season-kicker">SEU PRÓXIMO MARCO</span><h2 id="season-next-title">Progresso <em>individual.</em></h2></div><span class="season-head-seal">${nearest?fmt(nearest):'COMPLETO'}</span></header>
          <p class="season-big-line">${nearest?'Faltam <b>'+fmt(nearest-trophies)+' troféus</b> para o marco de '+fmt(nearest)+'.':'Você alcançou todos os marcos exibidos.'}</p>
          ${seasonProgress(nearest?trophies/nearest*100:100,'Progresso até o próximo marco')}
          <div class="season-facts">
            <span><small>MAIOR BRAWLER</small><b>${esc(stats.maxBrawlerName||'Não informado pela API')}</b><i>${fmt(stats.maxBrawlerTrophies)} troféus</i></span>
            <span><small>NÍVEL DE EXPERIÊNCIA</small><b>${fmt(stats.experienceLevel)}</b><i>vitórias 3x3: ${fmt(stats.victories3v3)}</i></span>
          </div>
        </section>
        <section class="season-section season-collection-progress" aria-labelledby="season-collection-title">
          <header class="season-section-head"><div><span class="season-kicker">SUA COLEÇÃO</span><h2 id="season-collection-title">Quase <em>completa?</em></h2></div><span class="season-head-seal">${fmt(missing.length)} FALTANDO</span></header>
          <p class="season-big-line"><b>${fmt(owned.length)} de ${fmt(state.brawlers.length||owned.length)} Brawlers</b> registrados na última sincronização.</p>
          ${seasonProgress(collectionPct,'Progresso da coleção')}
          <p class="season-note">A coleção vem da sincronização do seu perfil. Brawler sem registro pode ainda não ter aparecido na consulta.</p>
        </section>
      </div>

      <section class="season-section" aria-labelledby="season-goals-title">
        <header class="season-section-head"><div><span class="season-kicker">MISSÕES DA HOUSE</span><h2 id="season-goals-title">Meta <em>coletiva.</em></h2></div><span class="season-head-seal">${activeGoals.length?fmt(activeGoals.length)+' ATIVA'+(activeGoals.length>1?'S':''):'EM PREPARAÇÃO'}</span></header>
        ${goalsHtml?`<div class="season-mission-grid">${goalsHtml}</div>`:`<div class="season-empty"><span class="season-empty-star" aria-hidden="true">★</span><div><h3>Nenhuma meta coletiva ativa agora.</h3><p>A temporada continua valendo pelas suas missões individuais. Quando a administração abrir uma meta da House, ela aparece aqui como carta de missão.</p></div></div>`}
      </section>

      <section class="season-section" aria-labelledby="season-medals-title">
        <header class="season-section-head"><div><span class="season-kicker">MEDALHAS DA HOUSE</span><h2 id="season-medals-title">Suas <em>conquistas.</em></h2></div><span class="season-head-seal">${fmt(medals.filter(x=>x.earned).length)}/${fmt(medals.length)}</span></header>
        <div class="season-mission-grid season-medal-grid">${medalsHtml}</div>
      </section>

      <section class="season-section" aria-labelledby="season-missing-title">
        <header class="season-section-head"><div><span class="season-kicker">ENCICLOPÉDIA DA SUA CONTA</span><h2 id="season-missing-title">Ainda não <em>registrados.</em></h2></div><span class="season-head-seal">${fmt(missing.length)} DISPONÍVEIS</span></header>
        ${missing.length?`<div class="season-brawler-grid">${missing.slice(0,18).map(b=>`<article class="season-brawler-card">${seasonPortrait(b.name,'season-brawler-art')}<b>${esc(b.name)}</b><small>AINDA NÃO REGISTRADO</small></article>`).join('')}</div>${missing.length>18?`<p class="season-note">Mostrando 18 de ${fmt(missing.length)} Brawlers ainda não registrados.</p>`:''}`:`<div class="season-empty"><span class="season-empty-star" aria-hidden="true">★</span><div><h3>Catálogo completo na sua conta.</h3><p>Todos os Brawlers do catálogo aparecem registrados na última sincronização, ou os dados ainda não foram carregados.</p></div></div>`}
      </section>

      <section class="season-section season-next-step" aria-labelledby="season-step-title">
        <header class="season-section-head"><div><span class="season-kicker">PRÓXIMO PASSO</span><h2 id="season-step-title">Uma meta <em>possível agora.</em></h2></div><span class="season-head-seal">PRA JOGAR</span></header>
        <p class="season-big-line">${esc(nextStep)}</p>
        <h3 class="season-subtitle-strong">Brawlers com poder 10 ou superior</h3>
        ${highPower.length?`<div class="season-brawler-grid">${highPower.map(b=>`<article class="season-brawler-card is-power">${seasonPortrait(b.name,'season-brawler-art')}<b>${esc(b.name)}</b><small>PODER ${fmt(b.power)}</small></article>`).join('')}</div>`:`<div class="season-empty"><span class="season-empty-star" aria-hidden="true">★</span><div><h3>Nenhum poder 10 por aqui ainda.</h3><p>Nenhum Brawler de poder 10 ou superior foi identificado na última sincronização.</p></div></div>`}
      </section>`;
      state.member=m;
    }catch(error){host.innerHTML=`<div class="season-state season-state-error"><span class="season-state-seal">TEMPORADA DA HOUSE</span><h1>Não deu para carregar agora.</h1><p>${esc(error.message)}</p><button class="season-retry" type="button" data-sp-route="member-season">TENTAR DE NOVO</button></div>`;}
  }
  async function loadCompare(){
    const type=$('#sp7-compare-type')?.value||'players';
    fillCompareOptions(type);
    if(state.members.length||state.brawlers.length)compare();
  }
  function fillCompareOptions(type){
    const a=$('#sp7-compare-a'),b=$('#sp7-compare-b');if(!a||!b)return;
    const items=type==='players'?state.members:state.brawlers;
    const value=item=>type==='players'?item.id:(item.key||item.id);
    const name=item=>type==='players'?item.displayName:item.name;
    const options=items.map(item=>`<option value="${esc(value(item))}">${esc(name(item))}</option>`).join('');
    a.innerHTML=options;b.innerHTML=options;if(b.options.length>1)b.selectedIndex=1;const listOptions=items.map(item=>`<option value="${esc(name(item))}"></option>`).join('');const listA=$('#sp7-compare-list-a'),listB=$('#sp7-compare-list-b');if(listA)listA.innerHTML=listOptions;if(listB)listB.innerHTML=listOptions;
    const query=new URLSearchParams(location.search).get('sp-compare');
    if(query){const parts=query.split(',');if(a.querySelector('[value="'+CSS.escape(parts[0])+'"]'))a.value=parts[0];if(parts[1]&&b.querySelector('[value="'+CSS.escape(parts[1])+'"]'))b.value=parts[1];}
  }
  function duelBars(rows){
    // rows: [{label, a, b, format}] valores reais ou null; barra proporcional ao maior lado
    return `<div class="duel-bars">${rows.map(row=>{
      const a=row.a==null?null:Number(row.a),b=row.b==null?null:Number(row.b);
      const max=Math.max(1,Math.abs(a||0),Math.abs(b||0));
      const pct=v=>v==null?0:Math.max(3,Math.min(100,Math.abs(v)/max*100));
      const winA=a!=null&&b!=null&&a>b,winB=a!=null&&b!=null&&b>a;
      return `<div class="duel-bar-row"><span class="duel-bar-value is-a ${winA?'is-winner':''}">${a==null?'—':esc(row.format(a))}</span><span class="duel-bar-track is-a"><i style="width:${pct(a)}%"></i></span><span class="duel-bar-label">${esc(row.label)}</span><span class="duel-bar-track is-b"><i style="width:${pct(b)}%"></i></span><span class="duel-bar-value is-b ${winB?'is-winner':''}">${b==null?'—':esc(row.format(b))}</span></div>`;
    }).join('')}</div>`;
  }
  async function compare(){
    const typeEl=$('#sp7-compare-type'),aEl=$('#sp7-compare-a'),bEl=$('#sp7-compare-b'),host=$('#sp7-compare-result');
    if(!typeEl||!aEl||!bEl||!host)return;
    const type=typeEl.value,a=aEl.value,b=bEl.value;
    if(!a||!b||a===b){host.innerHTML='<p class="sp7-muted duel-empty">Escolha dois lados diferentes para o duelo começar.</p>';return;}
    if(type==='brawlers'){
      const items=[a,b].map(id=>state.brawlers.find(x=>String(x.key||x.id)===String(id)||String(x.id)===String(id))).filter(Boolean);
      if(items.length<2){host.innerHTML='<p class="sp7-muted duel-empty">Catálogo ainda carregando. Tente de novo em instantes.</p>';return;}
      const side=(item,cls)=>{const owner=state.members.find(m=>m.representedBrawlerName===item.name);
        const stateLabel=item.status==='RESERVED'?'RESERVADO':item.status==='UNAVAILABLE'?'REPRESENTADO':'DISPONÍVEL';
        return `<article class="duel-side ${cls}"><span class="duel-side-tag">${cls==='is-a'?'LADO AZUL':'LADO ROSA'}</span><div class="duel-art">${artImg(item,'duel-character',item.name)||`<span class="sp7-portrait-fallback">${esc(String(item.name||'?').slice(0,1))}</span>`}<span class="sp7-portrait-fallback sp7-image-fallback">${esc(String(item.name||'?').slice(0,1))}</span></div><h3>${esc(item.name)}</h3><div class="duel-chips"><span>${esc(window.starParkClassLabel?.(typeof item.class==='object'?item.class?.name:item.class)||'Classe não informada')}</span><span>${esc(window.starParkRarityLabel?.(typeof item.rarity==='object'?item.rarity?.name:item.rarity)||'Raridade não informada')}</span><span>${stateLabel}</span></div><p>${owner?'Representado por <b>'+esc(owner.displayName)+'</b>':item.status==='AVAILABLE'?'Vaga aberta na House':item.status==='RESERVED'?'Reservado para candidatura':'Representado · perfil não público'}</p>${item.status==='AVAILABLE'?`<button class="duel-apply" type="button" data-apply-brawler="${esc(item.key||item.id)}">CANDIDATAR-ME COM ${esc(item.name.toUpperCase())}</button>`:''}</article>`;};
      host.innerHTML=`<div class="duel-poster">${side(items[0],'is-a')}<div class="duel-vs" aria-hidden="true">VS</div>${side(items[1],'is-b')}</div>
        ${duelBars([{label:'ORDEM NO JOGO',a:items[0].orderNumber??null,b:items[1].orderNumber??null,format:v=>'#'+String(v).padStart(2,'0')}])}
        <p class="sp7-muted duel-note">Duelo de catálogo: classe, raridade e situação reais na House. Nenhuma estatística ausente foi estimada.</p>`;
      return;
    }
    host.innerHTML='<p class="sp7-muted duel-empty">Chamando os dois lados para a arena…</p>';
    try{
      const profiles=await Promise.all([api('/api/public/members/'+encodeURIComponent(a)),api('/api/public/members/'+encodeURIComponent(b))]);
      const data=profiles.map(entry=>{
        const m=entry.member||{},history=(m.trophyHistory||[]).filter(point=>point.trophies!=null),recent=entry.recentBattles||[];
        const gain=m.currentTrophies!=null&&m.baselineTrophies!=null?Number(m.currentTrophies)-Number(m.baselineTrophies)
          :(history.length>1?Number(history.at(-1).trophies)-Number(history[0].trophies):null);
        const recentWins=recent.filter(x=>x.result==='victory'||x.result==='win').length;
        return {m,gain,recent,recentWins,recentRate:recent.length?Math.round(recentWins/recent.length*100):null};
      });
      const side=(d,cls)=>`<article class="duel-side ${cls}"><span class="duel-side-tag">${cls==='is-a'?'LADO AZUL':'LADO ROSA'}</span><div class="duel-art">${brawlerPortraitMarkup(d.m.representedBrawlerName,'duel-portrait')}</div><h3>${esc(d.m.displayName||'Jogador')}</h3><p class="duel-rep">${esc(d.m.gameNickname||'Jogador da House')} · representa <b>${esc(d.m.representedBrawlerName||'não informado')}</b></p><strong class="duel-score">${fmt(d.m.currentTrophies)}</strong><span class="duel-score-label">TROFÉUS ATUAIS</span><button class="sp7-button sp7-ghost duel-share" data-sp-share-profile="${esc(d.m.id)}">COPIAR LINK DO PERFIL</button></article>`;
      host.innerHTML=`<div class="duel-poster">${side(data[0],'is-a')}<div class="duel-vs" aria-hidden="true">VS</div>${side(data[1],'is-b')}</div>
        ${duelBars([
          {label:'TROFÉUS',a:data[0].m.currentTrophies??null,b:data[1].m.currentTrophies??null,format:v=>fmt(v)},
          {label:'EVOLUÇÃO',a:data[0].gain,b:data[1].gain,format:v=>(v>=0?'+':'')+fmt(v)},
          {label:'FORMA RECENTE',a:data[0].recentRate,b:data[1].recentRate,format:v=>v+'%'},
          {label:'PARTIDAS OBSERVADAS',a:data[0].recent.length||null,b:data[1].recent.length||null,format:v=>fmt(v)}
        ])}
        <p class="sp7-muted duel-note">Somente dados públicos reais. Lado sem dado aparece com traço, nunca com zero inventado.</p>`;
      const url=new URL(location.href);url.searchParams.set('sp-compare',a+','+b);history.replaceState({},'',url);
    }catch(error){host.innerHTML='<div class="sp7-empty">'+esc(error.message)+'</div>';}
  }
  async function loadCaptain(){
    if(!hasRole('ADMIN'))return;
    try{
      const data=await api('/api/admin/captain');state.captain=data.items||[];
      if(Array.isArray(data.assignments)&&data.assignments.length){state.teams=data.assignments.map(g=>({...g,memberIds:[...(g.memberIds||[])]}));const assigned=new Set(state.teams.flatMap(team=>team.memberIds));const unassigned=state.captain.filter(member=>!assigned.has(member.id)).map(member=>member.id);if(unassigned.length)state.teams.push({name:'Sem equipe',memberIds:unassigned});}
      else balanceTeams();
      renderCaptain();
    }catch(error){$('#sp7-retention').innerHTML='<div class="sp7-empty">'+esc(error.message)+'</div>';}
  }
  function balanceTeams(){
    const count=Number($('#sp7-team-count')?.value||2),size=Math.max(2,Math.min(8,Number($('#sp7-team-size')?.value||3)));
    const players=state.captain.slice().sort((a,b)=>(Number(b.trophies)||0)-(Number(a.trophies)||0));
    const teams=Array.from({length:count},(_,i)=>({name:'Equipe '+(i+1),memberIds:[],total:0,classes:{},clubs:{}}));
    for(const player of players){
      const candidates=teams.filter(team=>team.memberIds.length<size).sort((a,b)=>{
        const ac=a.total+((a.classes[player.brawlerClass]||0)*650)+((a.clubs[player.club]||0)*400),bc=b.total+((b.classes[player.brawlerClass]||0)*650)+((b.clubs[player.club]||0)*400);
        return ac-bc||a.memberIds.length-b.memberIds.length;
      });
      if(!candidates.length)break;
      const target=candidates[0];target.memberIds.push(player.id);target.total+=Number(player.trophies)||0;
      if(player.brawlerClass)target.classes[player.brawlerClass]=(target.classes[player.brawlerClass]||0)+1;
      if(player.club)target.clubs[player.club]=(target.clubs[player.club]||0)+1;
    }
    const assigned=new Set(teams.flatMap(team=>team.memberIds));const leftover=players.filter(player=>!assigned.has(player.id)).map(player=>player.id);state.teams=teams.map(({name,memberIds})=>({name,memberIds}));if(leftover.length)state.teams.push({name:'Sem equipe',memberIds:leftover});renderCaptain();
  }
  function renderCaptain(){
    const host=$('#sp7-team-groups');if(!host)return;
    host.innerHTML=state.teams.map(team=>{
      const players=team.memberIds.map(id=>state.captain.find(p=>p.id===id)).filter(Boolean),total=players.reduce((sum,p)=>sum+(Number(p.trophies)||0),0);
      return `<article class="sp7-team-card"><h3>${esc(team.name)}</h3><strong>${fmt(total)} <small>troféus</small></strong><div>${players.map(p=>{const current=state.teams.findIndex(t=>t.memberIds.includes(p.id));return `<div class="sp7-team-player">${brawlerPortraitMarkup(p.brawler,'sp7-team-brawler')}<p><b>${esc(window.starParkCleanDisplayName?.(p.name)||p.name)}</b><span>${fmt(p.trophies)} troféus · ${esc(p.brawler||'Sem representante')} · ${esc(window.starParkClassLabel?.(p.brawlerClass)||'Classe não informada')} · clube ${esc(window.starParkCleanDisplayName?.(p.club)||'não informado')}</span></p><select data-sp-team-move="${esc(p.id)}" aria-label="Mover ${esc(window.starParkCleanDisplayName?.(p.name)||p.name)} para outra equipe">${state.teams.map((team,index)=>`<option value="${index}" ${index===current?'selected':''}>${esc(team.name)}</option>`).join('')}</select></div>`;}).join('')||'<p class="sp7-muted">Equipe vazia</p>'}</div></article>`;
    }).join('');
    const retention=$('#sp7-retention');if(retention)retention.innerHTML=state.captain.map(p=>{
      const label=p.signal==='RECENT_DATA'?'DADOS RECENTES':p.signal==='OLD_DATA'?'SEM SINCRONIZAÇÃO RECENTE':'SEM HISTÓRICO SUFICIENTE';
      return `<article class="sp7-retention-card"><b>${esc(window.starParkCleanDisplayName?.(p.name)||p.name)}</b><span class="${p.signal==='OLD_DATA'?'is-old':''}">${label}</span><small>Último registro: ${p.lastObservedAt?esc(date(p.lastObservedAt)):'não disponível'} · partidas observadas em 30 dias: ${fmt(p.battlesObserved30d)}</small></article>`;
    }).join('')||'<p class="sp7-muted">Não há membros ativos para analisar.</p>';
  }
  function lineupText(){
    return 'STAR PARK — ESCALAÇÃO DA ARENA\n\n'+state.teams.map(team=>{
      const players=team.memberIds.map(id=>state.captain.find(p=>p.id===id)).filter(Boolean);
      return team.name+'\n'+(players.map((p,i)=>(i+1)+'. '+p.name+' — '+fmt(p.trophies)+' troféus — '+(p.brawler||'sem representante')).join('\n')||'Sem jogadores');
    }).join('\n\n');
  }
  function globalSearch(){
    const input=$('#sp7-global-search'),panel=$('#sp7-search-results');if(!input||!panel)return;
    const q=input.value.trim().toLowerCase();
    if(!q){panel.hidden=true;panel.innerHTML='';return;}
    const results=[];
    if(!state.clubsLoaded){state.clubsLoaded=true;api('/api/public/clubs').then(data=>{state.clubs=data.items||[];if($('#sp7-global-search')?.value.trim())globalSearch();}).catch(()=>{state.clubsLoaded=false;});}
    for(const m of state.members.filter(x=>(x.displayName+' '+(x.gameNickname||'')+' '+(x.representedBrawlerName||'')).toLowerCase().includes(q)).slice(0,5))results.push({type:'JOGADOR',name:m.displayName,detail:m.representedBrawlerName||'Perfil público',action:'player',id:m.id});
    for(const b of state.brawlers.filter(x=>(x.name+' '+(typeof x.class==='object'?x.class?.name:x.class||'')).toLowerCase().includes(q)).slice(0,5))results.push({type:'BRAWLER',name:b.name,detail:window.starParkClassLabel?.(typeof b.class==='object'?b.class?.name:b.class)||'Catálogo',action:'brawler',id:b.id});
    for(const c of state.clubs.filter(x=>String(x.name||'').toLowerCase().includes(q)).slice(0,3))results.push({type:'CLUBE',name:window.starParkCleanDisplayName?.(c.name)||c.name,detail:'Rede de Clubes',action:'clubs',id:c.id});
    for(const e of state.events.filter(x=>String(x.title||'').toLowerCase().includes(q)).slice(0,3))results.push({type:'EVENTO',name:e.title,detail:date(e.date),action:'events'});
    for(const n of state.announcements.filter(x=>String(x.title||'').toLowerCase().includes(q)).slice(0,3))results.push({type:'COMUNICADO',name:n.title,detail:n.category||'Mural',action:'announcements'});
    panel.hidden=false;panel.innerHTML=results.length?results.map((r,i)=>`<button type="button" class="sp7-search-result" data-sp-search-action="${r.action}" data-sp-search-id="${esc(r.id||'')}"><small>${esc(r.type)}</small><b>${esc(r.name)}</b><span>${esc(r.detail)}</span></button>`).join(''):'<p class="sp7-search-none">Nenhum resultado encontrado.</p>';
  }
  function openPlayer(id){
    const old=$('[data-page="directory"]');if(old)old.click();
    setTimeout(()=>{
      const card=$('[data-player-profile="'+CSS.escape(id)+'"]');
      if(card)card.click();
      else notify('Este perfil não está disponível publicamente.');
    },450);
  }
  function addGlobalSearch(){
    const host=$('.topbar-right');if(!host||$('#sp7-global-search'))return;
    const wrap=document.createElement('div');wrap.className='sp7-search-wrap';wrap.innerHTML='<input id="sp7-global-search" type="search" placeholder="Buscar na Arena" autocomplete="off" aria-label="Busca global"><div id="sp7-search-results" class="sp7-search-results" hidden></div>';
    host.insertBefore(wrap,host.firstChild);
  }
  function addBrawlerManagementFilter(){
    const list=$('#adminBrawlerList');if(!list||$('#sp7-admin-brawler-filter'))return;
    list.insertAdjacentHTML('beforebegin','<label class="sp7-admin-filter">FILTRAR BRAWLERS<input id="sp7-admin-brawler-filter" type="search" placeholder="Nome, classe ou raridade"></label>');
    const input=$('#sp7-admin-brawler-filter');
    const apply=()=>{const q=input.value.toLowerCase();$$('.admin-row',list).forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(q));};
    input.addEventListener('input',apply);
    new MutationObserver(apply).observe(list,{childList:true,subtree:true});
  }
  function showCandidateCredentials(data){
    const form=$('#applicationForm');if(!form)return;
    let host=$('#sp7-new-credentials');
    if(!host){host=document.createElement('section');host.id='sp7-new-credentials';host.className='sp7-panel sp7-credentials';form.insertAdjacentElement('afterend',host);}
    host.innerHTML=`<span class="sp7-kicker">CANDIDATURA RECEBIDA</span><h2>Guarde seus dados de acompanhamento.</h2><p>O código é mostrado uma única vez. A STAR PARK guarda somente uma versão criptográfica para conferir o acesso.</p><div><small>PROTOCOLO</small><b>${esc(data.protocol)}</b><button type="button" data-sp-copy="${esc(data.protocol)}">COPIAR</button></div><div><small>CÓDIGO PRIVADO</small><b>${esc(data.accessCode)}</b><button type="button" data-sp-copy="${esc(data.accessCode)}">COPIAR</button></div>${data.whatsappCommunityUrl?`<p>Entre na comunidade pelo WhatsApp após salvar os dois dados.</p><a class="sp7-button" href="${esc(data.whatsappCommunityUrl)}" target="_blank" rel="noopener noreferrer">ABRIR COMUNIDADE NO WHATSAPP</a>`:'<p>A administração enviará as orientações da comunidade pelos canais oficiais.</p>'}`;
    host.scrollIntoView({behavior:'smooth',block:'center'});
  }
  function hookApplicationResponse(){
    if(window.__sp7FetchHook)return;window.__sp7FetchHook=true;
    const original=window.fetch.bind(window);
    window.fetch=async function(input,init){
      const response=await original(input,init);
      const url=typeof input==='string'?input:input?.url||'';
      const method=(init?.method||input?.method||'GET').toUpperCase();
      if(method==='POST'&&url.includes('/api/applications')&&response.ok){
        response.clone().json().then(data=>{if(data.protocol&&data.accessCode)showCandidateCredentials(data);}).catch(()=>{});
      }
      return response;
    };
  }
  async function trackCandidate(event){
    event.preventDefault();const form=event.currentTarget,body=Object.fromEntries(new FormData(form)),host=$('#sp7-track-result');
    host.textContent='Consultando protocolo…';
    try{
      const url='/api/application-status?protocol='+encodeURIComponent(body.protocol.trim())+'&code='+encodeURIComponent(body.code.trim());
      const data=await api(url);host.innerHTML=`<article class="sp7-status-result"><span class="sp7-kicker">STATUS DO PROTOCOLO ${esc(data.protocol)}</span><h3>${esc(statusNames[data.status]||data.status)}</h3><p>${esc(data.message)}</p><small>Última atualização: ${esc(date(data.updatedAt))}</small></article>`;
    }catch(error){host.innerHTML='<p class="sp7-feedback is-error">'+esc(error.message)+'</p>';}
  }
  async function copyProfileLink(id){
    const url=new URL(location.href);url.searchParams.set('sp-profile',id);url.searchParams.delete('sp-compare');await copyText(url.toString());
  }
  async function handleClicks(event){
    const nav=event.target.closest('[data-sp-route]');if(nav){event.preventDefault();route(nav.dataset.spRoute,nav.dataset.spRoute.startsWith('admin-')?'admin':nav.dataset.spRoute.startsWith('member-')?'member':'public');return;}
    const action=event.target.closest('[data-sp-search-action]');
    if(action){
      $('#sp7-search-results').hidden=true;$('#sp7-global-search').value='';
      const kind=action.dataset.spSearchAction,id=action.dataset.spSearchId;
      if(kind==='player')openPlayer(id);
      else if(kind==='brawler'){const nav=$('[data-page="brawlers"]');nav?.click();setTimeout(()=>{const item=state.brawlers.find(b=>String(b.id)===String(id)),input=$('#brawlerSearch');if(input){input.value=item?.name||'';input.dispatchEvent(new Event('input',{bubbles:true}));}},350);}
      else $('[data-page="'+kind+'"]')?.click();
      return;
    }
    const mapOwner=event.target.closest('[data-sp-map-owner]');
    if(mapOwner){if(mapOwner.dataset.spMapOwner)openPlayer(mapOwner.dataset.spMapOwner);return;}
    const copy=event.target.closest('[data-sp-copy]');
    if(copy){await copyText(copy.dataset.spCopy);return;}
    const share=event.target.closest('[data-sp-share-profile]');
    if(share){await copyProfileLink(share.dataset.spShareProfile);return;}
    if(event.target.closest('#sp7-compare-go')){await compare();return;}
    if(event.target.closest('#sp7-team-balance')){balanceTeams();return;}
    if(event.target.closest('#sp7-team-save')){
      try{const result=await api('/api/admin/team-assignments',{method:'POST',body:JSON.stringify({groups:state.teams})});state.teams=result.groups||state.teams;$('#sp7-team-feedback').textContent='Formações salvas no servidor.';}
      catch(error){$('#sp7-team-feedback').textContent=error.message;}return;
    }
    if(event.target.closest('#sp7-team-copy')){await copyText(lineupText());return;}
    if(event.target.closest('#sp7-mark-read')){markAnnouncementsRead();return;}
  }
  function bindEvents(){
    // arte da Temporada usa a cadeia global data-fallbacks do app.js
    document.addEventListener('click',handleClicks);
    document.addEventListener('input',event=>{
      if(event.target.id==='sp7-global-search')globalSearch();
      if(event.target.id==='sp7-compare-search-a'||event.target.id==='sp7-compare-search-b'){const select=$(event.target.id.endsWith('-a')?'#sp7-compare-a':'#sp7-compare-b');const term=event.target.value.trim().toLocaleLowerCase('pt-BR');const option=[...select.options].find(item=>item.textContent.toLocaleLowerCase('pt-BR').includes(term));if(option)select.value=option.value;}
    });
    document.addEventListener('change',event=>{
      if(event.target.id==='sp7-compare-type'){fillCompareOptions(event.target.value);compare();}
      if(event.target.id==='sp7-compare-a'||event.target.id==='sp7-compare-b')compare();
      if(event.target.hasAttribute('data-sp-team-move')){const memberId=event.target.dataset.spTeamMove,target=Number(event.target.value);state.teams.forEach(team=>team.memberIds=team.memberIds.filter(id=>id!==memberId));if(state.teams[target]&&!state.teams[target].memberIds.includes(memberId))state.teams[target].memberIds.push(memberId);renderCaptain();}
      if(event.target.id==='sp7-team-count'||event.target.id==='sp7-team-size')balanceTeams();
    });
    document.addEventListener('submit',event=>{
      if(event.target.id==='sp7-track-form')trackCandidate(event);
    });
    document.addEventListener('click',event=>{
      if(event.target.closest('#page-announcements'))markAnnouncementsRead();
      if(!event.target.closest('.sp7-search-wrap')){$('#sp7-search-results')?.setAttribute('hidden','');}
    });
  }
  async function init(){
    buildPages();insertHomeAndCandidatePanels();addGlobalSearch();addBrawlerManagementFilter();hookApplicationResponse();bindEvents();
    await loadSession();await loadPublicData();populateJournalHero();
    if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
    const directProfile=new URLSearchParams(location.search).get('sp-profile');
    const duel=new URLSearchParams(location.search).get('sp-compare');
    if(directProfile)setTimeout(()=>openPlayer(directProfile),800);
    if(duel){route('compare');setTimeout(compare,500);}
    window.addEventListener('starpark:auth-change',()=>loadSession().then(()=>{if(hasRole('ADMIN'))addBrawlerManagementFilter();}));
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
