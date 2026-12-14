
(() => {
  'use strict';
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const fmt = value => value == null ? '—' : new Intl.NumberFormat('pt-BR').format(Number(value));
  const date = value => value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value))?String(value)+'T12:00:00':value).toLocaleDateString('pt-BR') : '—';
  const statusNames = {PENDING:'Aguardando análise',IN_REVIEW:'Em análise',NEEDS_INFORMATION:'Precisa de informações',APPROVED:'Aprovada',AWAITING_WHATSAPP:'Aguardando WhatsApp',REJECTED:'Encerrada'};
  const state = {csrf:null,session:null,members:[],brawlers:[],events:[],announcements:[],clubs:[],clubsLoaded:false,journal:null,journalDraftSuggestion:null,journalSlides:[],journalIndex:0,member:null,captain:[],teams:[],queryTimer:null};
            function brawlerPortraitMarkup(name,extraClass=''){const b=state.brawlers.find(item=>String(item.name||'').toLocaleLowerCase('pt-BR')===String(name||'').toLocaleLowerCase('pt-BR'));if(!name)return '<span class="sp7-portrait-fallback">Sem representante</span>';const src=b&&(b.modelImageUrl||b.imageUrl2||b.imageUrl||b.imageUrl3);return src?`<img class="sp7-portrait ${extraClass}" src="${esc(src)}" alt="${esc(name)}" loading="lazy" decoding="async"><span class="sp7-portrait-fallback sp7-image-fallback" role="img" aria-label="Retrato de ${esc(name)} indisponível">Imagem indisponível</span>`:'<span class="sp7-portrait-fallback">Imagem indisponível</span>'; }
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
  const ROUTE_LABELS={journal:'JORNAL DA ARENA',compare:'DUELO DE PERFIS','member-journal':'MEU REPLAY','member-season':'TEMPORADA DA HOUSE','member-representative':'MEU REPRESENTANTE','admin-journal':'JORNAL DA ARENA','admin-captain':'PAINEL DO CAPITÃO',brawlers:'BRAWLERS'};
  function route(name, area='public'){
    if(['arena-map','mapa-vivo','mapa-vivo-da-arena','mapa'].includes(name)){const nav=$('[data-page="brawlers"]');if(nav)nav.click();return;}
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
    if(name==='member-representative')loadRepresentative();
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
    addNav('memberNav','Meu representante','member-representative','member','✦');
    addNav('memberNav','Meu Replay','member-journal','member','◉');
    addNav('adminNav','Jornal da Arena','admin-journal','admin','◉');
    addNav('adminNav','Painel do Capitão','admin-captain','admin','♜');
    addPage('journal',`<div id="sp7-journal-public" class="sp7-journal-host" aria-live="polite"><div class="sp7-journal-loading">Preparando a retrospectiva da semana…</div></div>`);
    addPage('compare',`<header class="sp7-page-head duel-head"><div><span class="sp7-kicker">ARENA REPLAY · FRENTE A FRENTE</span><h1>Duelo de <em>perfis.</em></h1><p>Dois lados, um cartaz. Compare jogadores e Brawlers somente com informações do catálogo e dos perfis públicos.</p></div><span class="duel-head-vs" aria-hidden="true">VS</span></header><section class="sp7-panel duel-panel"><div class="sp7-compare-controls"><label class="duel-field duel-field-type"><span class="duel-field-label">Tipo de duelo</span><select id="sp7-compare-type"><option value="players">Jogadores</option><option value="brawlers">Brawlers</option></select></label><label class="duel-field duel-field-a"><span class="duel-field-label">Lado azul · buscar</span><input id="sp7-compare-search-a" type="search" placeholder="Digite para filtrar" list="sp7-compare-list-a"><datalist id="sp7-compare-list-a"></datalist><select id="sp7-compare-a" aria-label="Primeiro lado do duelo"></select></label><label class="duel-field duel-field-b"><span class="duel-field-label">Lado rosa · buscar</span><input id="sp7-compare-search-b" type="search" placeholder="Digite para filtrar" list="sp7-compare-list-b"><datalist id="sp7-compare-list-b"></datalist><select id="sp7-compare-b" aria-label="Segundo lado do duelo"></select></label><button class="sp7-button duel-go" id="sp7-compare-go">LUTAR</button></div><div id="sp7-compare-result" aria-live="polite"></div></section>`);
    addPage('member-season',`<header class="sp7-page-head"><div><span class="sp7-kicker">OBJETIVOS E PROGRESSO</span><h1>Temporada da <em>House.</em></h1><p>Metas coletivas, conquistas e próximos marcos baseados nos seus dados sincronizados.</p></div></header><div id="sp7-season-content" class="sp7-loading">Carregando seus dados…</div>`);
    addPage('member-journal',`<div id="sp7-member-journal" class="sp7-journal-host" aria-live="polite"><div class="sp7-journal-loading">Preparando seu Replay da Arena…</div></div>`);
    addPage('member-representative',`<header class="sp7-page-head"><div><span class="sp7-kicker">IDENTIDADE DE JOGO</span><h1>Escolha seu <em>representante.</em></h1><p>O catálogo identifica seus Brawlers pela coleção sincronizada. Somente Brawlers que você possui e que estão livres podem ser escolhidos.</p></div></header><section class="sp7-panel"><div class="sp7-filter-grid"><label>Buscar Brawler<input id="sp7-brawler-search" type="search" placeholder="Nome do Brawler"></label><label>Classe<select id="sp7-brawler-class"><option value="">Todas as classes</option></select></label><label>Raridade<select id="sp7-brawler-rarity"><option value="">Todas as raridades</option></select></label><label>Coleção<select id="sp7-brawler-owned"><option value="owned">Meus Brawlers</option><option value="all">Catálogo completo</option><option value="available">Disponíveis</option></select></label></div><div class="sp7-collection-caption" id="sp7-collection-caption"></div><div class="sp7-brawler-grid" id="sp7-brawler-grid"></div></section>`);
    addPage('admin-journal',`<header class="sp7-page-head"><div><span class="sp7-kicker">REDAÇÃO DA HOUSE</span><h1>Jornal da <em>Arena.</em></h1><p>Monte a retrospectiva por capítulos, veja a prévia exata e publique manualmente. Os valores vêm dos registros reais e ficam congelados na publicação.</p></div></header><div id="sp7-journal-editor" class="sp7-journal-editor-host"><div class="sp7-journal-loading">Carregando a redação…</div></div><p id="sp7-j-feedback" class="sp7-feedback" aria-live="polite"></p>`);
    addPage('admin-captain',`<header class="sp7-page-head"><div><span class="sp7-kicker">ORGANIZAÇÃO E RETENÇÃO</span><h1>Painel do <em>Capitão.</em></h1><p>Monte equipes equilibradas e acompanhe a atualização dos dados. Ausência de sincronização não significa abandono.</p></div></header><section class="sp7-panel"><div class="sp7-team-controls"><label>Quantidade de equipes<select id="sp7-team-count"><option>2</option><option>3</option><option>4</option><option>5</option></select></label><label>Máximo de jogadores por equipe<input id="sp7-team-size" type="number" min="2" max="8" value="3"></label><button class="sp7-button" id="sp7-team-balance">EQUILIBRAR EQUIPES</button><button class="sp7-button sp7-secondary" id="sp7-team-save">SALVAR FORMAÇÕES</button><button class="sp7-button sp7-ghost" id="sp7-team-copy">COPIAR ESCALAÇÃO</button></div><div id="sp7-team-groups" class="sp7-team-grid"></div><p id="sp7-team-feedback" class="sp7-feedback"></p></section><section class="sp7-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">SINAIS OBSERVÁVEIS</span><h2>Radar de retenção</h2></div><span class="sp7-muted">Somente registros de sincronização e partidas</span></div><div id="sp7-retention" class="sp7-retention-grid"></div></section>`);
  }
  function insertHomeAndCandidatePanels(){
    const home=$('#page-home .hero-panel');
    if(home&&!$('#sp7-home-journal'))home.insertAdjacentHTML('afterend',`<section id="sp7-home-journal" class="sp7-replay-entry" aria-labelledby="sp7-entry-title"><div class="sp7-entry-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="sp7-entry-star" aria-hidden="true">★</div><div class="sp7-entry-copy"><div class="sp7-entry-topline"><span class="sp7-entry-seal">ARENA REPLAY</span><span class="sp7-entry-period" id="sp7-entry-period">EDIÇÃO DA SEMANA</span></div><p class="sp7-entry-presenter">STAR PARK APRESENTA</p><h2 id="sp7-entry-title">JORNAL<br><span>STAR PARK</span></h2><p class="sp7-entry-subtitle" id="sp7-entry-subtitle">A semana da House em números reais.</p><div class="sp7-entry-stat" id="sp7-entry-stat" hidden><strong id="sp7-entry-stat-value"></strong><span id="sp7-entry-stat-label"></span></div><div class="sp7-entry-chips" id="sp7-entry-chips" aria-label="Destaques da edição"></div><button class="sp7-entry-button" type="button" data-sp-route="journal"><span>ABRIR A RETROSPECTIVA</span><b aria-hidden="true">▶</b></button></div><div class="sp7-entry-art"><span class="sp7-entry-stamp" id="sp7-entry-stamp">EDIÇÃO<br>SEMANAL</span><img id="sp7-home-brawler" alt="" loading="lazy" decoding="async"><span class="sp7-entry-art-name" id="sp7-entry-art-name"></span></div></section>`);
    const form=$('#applicationForm');
    if(form&&!$('#sp7-track-wrap'))form.insertAdjacentHTML('afterend',`<section id="sp7-track-wrap" class="sp7-panel sp7-track-wrap"><span class="sp7-kicker">JÁ ENVIOU SUA CANDIDATURA?</span><h2>Acompanhe seu protocolo.</h2><p>Use o protocolo e o código privado recebidos ao concluir a inscrição. A consulta não revela seus dados pessoais.</p><form id="sp7-track-form" class="sp7-track-form"><label>Protocolo<input name="protocol" placeholder="SP-2026-XXXXXXXX" required maxlength="32" autocomplete="off"></label><label>Código de acesso<input name="code" placeholder="32 caracteres" required maxlength="32" autocomplete="off"></label><button class="sp7-button" type="submit">CONSULTAR</button></form><div id="sp7-track-result" aria-live="polite"></div></section>`);
    const memberHome=$('#page-member-home');
    if(memberHome&&!$('#sp7-member-replay-entry'))memberHome.insertAdjacentHTML('beforeend',`<section id="sp7-member-replay-entry" class="sp7-replay-entry sp7-replay-entry-personal" aria-labelledby="sp7-member-entry-title"><div class="sp7-entry-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="sp7-entry-star" aria-hidden="true">★</div><div class="sp7-entry-copy"><div class="sp7-entry-topline"><span class="sp7-entry-seal">MEU REPLAY</span><span class="sp7-entry-period">SÓ SEUS REGISTROS</span></div><p class="sp7-entry-presenter">SUA SEMANA NA ARENA</p><h2 id="sp7-member-entry-title">SEU<br><span>REPLAY</span></h2><p class="sp7-entry-subtitle">Seu representante, sua subida, sua coleção e o próximo marco.</p><div class="sp7-entry-chips"><span>REPRESENTANTE</span><span>EVOLUÇÃO</span><span>COLEÇÃO</span></div><button class="sp7-entry-button" type="button" data-sp-route="member-journal"><span>REVER MINHA SEMANA</span><b aria-hidden="true">▶</b></button></div><div class="sp7-entry-art"><span class="sp7-entry-stamp">EDIÇÃO<br>PESSOAL</span><img id="sp7-member-entry-brawler" alt="" loading="lazy" decoding="async"><span class="sp7-entry-art-name" id="sp7-member-entry-art-name"></span></div></section>`);
    if(memberHome&&!$('#sp7-member-season-teaser'))memberHome.insertAdjacentHTML('beforeend',`<section id="sp7-member-season-teaser" class="sp7-home-journal"><div class="sp7-home-copy"><span class="sp7-kicker">SEU PRÓXIMO MARCO</span><h2>Temporada da <em>House.</em></h2><p>Acompanhe sua evolução, metas coletivas e Brawlers ainda não registrados na sua coleção.</p><button class="sp7-button" data-sp-route="member-season">ABRIR MINHA TEMPORADA</button></div></section>`);
  }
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
    const hero=issue?.heroBrawler||cover?.brawler||numbers?.brawler||null;
    const img=$('#sp7-home-brawler'),artName=$('#sp7-entry-art-name');
    if(img&&hero&&(hero.modelImageUrl||hero.imageUrl)){img.src=hero.modelImageUrl||hero.imageUrl;img.alt=hero.name||'Brawler de capa do Jornal';}
    if(artName)artName.textContent=hero?.name?String(hero.name).toUpperCase():'';
    const memberImg=$('#sp7-member-entry-brawler'),memberName=$('#sp7-member-entry-art-name');
    const repName=state.member?.representedBrawlerName||state.session?.user?.representedBrawlerName||null;
    const rep=state.brawlers.find(item=>String(item.name||'').toLocaleLowerCase('pt-BR')===String(repName||'').toLocaleLowerCase('pt-BR'))||hero;
    if(memberImg&&rep&&(rep.modelImageUrl||rep.imageUrl)){memberImg.src=rep.modelImageUrl||rep.imageUrl;memberImg.alt=rep.name||'Seu representante';}
    if(memberName)memberName.textContent=rep?.name?String(rep.name).toUpperCase():'';
  }
  function populateJournalHero(){
    const select=$('#sp7-j-hero');if(!select)return;
    select.innerHTML='<option value="">Sem Brawler de capa</option>'+state.brawlers.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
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
  async function loadJournal(){
    const host=$('#sp7-journal-public');if(!host)return;
    host.innerHTML='<div class="sp7-journal-loading">Preparando a retrospectiva da semana…</div>';
    try{
      const data=await api('/api/public/journal');state.journal=data.issue||null;state.journalArchive=data.archive||[];state.journalSeason=data.season||null;
      if(!state.journal||!window.StarParkJournalReplay){host.innerHTML='<div class="sp7-empty"><h2>A retrospectiva está sendo preparada.</h2><p>Assim que houver registros suficientes, a edição aparece aqui.</p></div>';return;}
      window.StarParkJournalReplay.mount(host,{issue:state.journal,mode:'weekly'});
    }catch(error){host.innerHTML='<div class="sp7-empty">'+esc(error.message)+'</div>';}
  }
  async function loadMemberJournal(){
    const host=$('#sp7-member-journal');if(!host||!hasRole('MEMBER'))return;
    host.innerHTML='<div class="sp7-journal-loading">Preparando seu Replay da Arena…</div>';
    try{
      const data=await api('/api/member/journal');const issue=data.issue||data.personal||null;
      if(!issue||!window.StarParkJournalReplay){host.innerHTML='<div class="sp7-empty"><h2>Seu Replay ainda está ganhando forma.</h2><p>Ele aparece quando houver registros suficientes do seu perfil.</p></div>';return;}
      window.StarParkJournalReplay.mount(host,{issue,mode:'personal'});
    }catch(error){host.innerHTML='<div class="sp7-empty">'+esc(error.message)+'</div>';}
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
      const data=await api('/api/admin/journal');
      state.journalDraftSuggestion=data.suggested||null;state.journalArchive=data.archive||data.items||[];state.journalSeason=data.season||null;
      const draft=(data.items||[]).find(item=>item.status==='DRAFT')||null;
      state.editingJournalId=draft?.id||null;
      if(!window.StarParkJournalReplay?.mountEditor)throw new Error('Editor do Jornal indisponível nesta versão.');
      window.StarParkJournalReplay.mountEditor(host,{
        issue:draft||data.suggested,
        suggested:data.suggested,
        archive:data.archive||data.items||[],
        season:data.season||null,
        brawlers:state.brawlers,
        onSave:async(editorial,status)=>{
          const payload={...editorial,id:state.editingJournalId||undefined,status:status==='published'?'PUBLISHED':'DRAFT'};
          const result=await api('/api/admin/journal',{method:'POST',body:JSON.stringify(payload)});
          state.editingJournalId=result.issue?.id||state.editingJournalId;
          if(feedback)feedback.textContent=status==='published'?'Edição publicada e congelada na área pública.':'Rascunho salvo. A edição ainda não está pública.';
          if(status==='published'){state.journal=result.issue;await loadPublicData();}
          return result;
        }
      });
      if(feedback)feedback.textContent='Dados reais carregados. Revise os capítulos e a prévia antes de publicar.';
    }catch(error){host.innerHTML='<div class="sp7-empty">'+esc(error.message)+'</div>';if(feedback)feedback.textContent=error.message;}
  }
  async function loadMemberSeason(){
    const host=$('#sp7-season-content');if(!host||!hasRole('MEMBER'))return;
    host.textContent='Carregando…';
    try{
      const [profile,goals]=await Promise.all([api('/api/member/me'),api('/api/public/goals')]);
      const m=profile.member||{},owned=Array.isArray(m.brawlers)?m.brawlers:[],stats=m.playerStats||{},battle=m.battleStats||{};
      const milestones=[1000,5000,10000,15000,20000,25000,30000,40000,50000],trophies=Number(m.currentTrophies)||0,nearest=milestones.find(mark=>mark>trophies),winRate=Number(battle.totalObserved||0)>0?Math.round(Number(battle.wins||0)/Number(battle.totalObserved)*100):null;
      const medals=[{name:'Primeiros passos',description:'Perfil sincronizado pela API',earned:Boolean(m.lastSyncedAt)},{name:'Coleção em movimento',description:'Pelo menos 20 Brawlers registrados',earned:owned.length>=20},{name:'Dez partidas observadas',description:'O Star Park registrou dez partidas',earned:Number(battle.totalObserved||0)>=10},{name:'Marco dos 25 mil',description:'Alcançar 25.000 troféus',earned:trophies>=25000}];
      const missing=state.brawlers.filter(b=>!owned.some(x=>String(x.id)===String(b.id)||String(x.name||'').toLowerCase()===String(b.name).toLowerCase()));
      const highPower=owned.filter(b=>Number(b.power)>=10).sort((a,b)=>Number(b.power)-Number(a.power)).slice(0,8);
      const nextStep=nearest?'Faltam '+fmt(nearest-trophies)+' troféus para seu próximo marco.':missing.length?'Confira os Brawlers ainda não registrados na sua coleção.':'Continue acompanhando seus registros de evolução e partidas.';
      const goalsHtml=(goals.items||[]).filter(g=>g.status==='ACTIVE').map(g=>`<article class="sp7-goal"><span>OBJETIVO COLETIVO</span><b>${esc(g.title)}</b><p>${esc(g.description||'')}</p><strong>${g.current==null?'Dados insuficientes':fmt(g.current)+' / '+fmt(g.target)}</strong><div class="sp7-progress"><i style="width:${Math.max(0,Math.min(100,Number(g.progress)||0))}%"></i></div></article>`).join('');
      host.innerHTML=`<section class="sp7-panel sp7-form-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">RADAR DE FORMA</span><h2>Partidas observadas</h2></div><span class="sp7-muted">${fmt(battle.totalObserved||0)} registros no histórico disponível</span></div><div class="sp7-form-grid"><article><b>${winRate===null?'—':winRate+'%'}</b><span>TAXA DE VITÓRIA</span><i><em style="width:${winRate===null?0:winRate}%"></em></i></article><article><b>${fmt(battle.wins||0)}</b><span>VITÓRIAS OBSERVADAS</span></article><article><b>${fmt(battle.losses||0)}</b><span>DERROTAS OBSERVADAS</span></article><article><b>${fmt(battle.draws||0)}</b><span>EMPATES OBSERVADOS</span></article></div><p class="sp7-muted">Indicadores calculados apenas sobre partidas que a API registrou; não representam partidas não observadas.</p></section><div class="sp7-stat-grid"><article><small>TROFÉUS ATUAIS</small><strong>${fmt(m.currentTrophies)}</strong></article><article><small>EVOLUÇÃO DESDE A ENTRADA</small><strong>${m.baselineTrophies==null?'—':((trophies-Number(m.baselineTrophies)>=0?'+':'')+fmt(trophies-Number(m.baselineTrophies)))}</strong></article><article><small>BRAWLERS NA COLEÇÃO</small><strong>${fmt(owned.length)}</strong></article><article><small>PARTIDAS OBSERVADAS</small><strong>${fmt(battle.totalObserved||0)}</strong></article></div><div class="sp7-season-grid"><section class="sp7-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">SEUS PRÓXIMOS MARCOS</span><h2>Progresso individual</h2></div></div><p>${nearest?'Faltam '+fmt(nearest-trophies)+' troféus para o marco de '+fmt(nearest)+'.':'Você alcançou todos os marcos exibidos.'}</p><div class="sp7-progress"><i style="width:${nearest?Math.min(100,trophies/nearest*100):100}%"></i></div><p class="sp7-muted">Maior Brawler por troféus: ${esc(stats.maxBrawlerName||'Não informado pela API')} · ${fmt(stats.maxBrawlerTrophies)}</p><p class="sp7-muted">Nível de experiência: ${fmt(stats.experienceLevel)} · vitórias 3x3: ${fmt(stats.victories3v3)}</p></section><section class="sp7-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">MEDALHAS DA HOUSE</span><h2>Conquistas</h2></div></div><div class="sp7-medals">${medals.map(item=>`<article class="${item.earned?'is-earned':''}"><b>${esc(item.name)}</b><small>${esc(item.description)}</small><span>${item.earned?'CONQUISTADA':'AINDA NÃO CONQUISTADA'}</span></article>`).join('')}</div></section></div><section class="sp7-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">METAS DA COMUNIDADE</span><h2>Temporada coletiva</h2></div></div><div class="sp7-goal-grid">${goalsHtml||'<p class="sp7-muted">Nenhuma meta coletiva ativa neste momento.</p>'}</div></section><section class="sp7-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">ENCICLOPÉDIA DA SUA CONTA</span><h2>Brawlers ainda não registrados</h2></div><span>${fmt(missing.length)} disponíveis</span></div><div class="sp7-missing-grid">${missing.slice(0,18).map(b=>`<span class="sp7-missing-brawler">${brawlerPortraitMarkup(b.name,'sp7-missing-portrait')}${esc(b.name)}</span>`).join('')||'<p>Seu catálogo está completo ou os dados ainda não foram carregados.</p>'}</div></section><section class="sp7-panel"><div class="sp7-panel-title"><div><span class="sp7-kicker">PRÓXIMO PASSO</span><h2>Uma meta possível agora</h2></div></div><p>${esc(nextStep)}</p><h3>Brawlers com poder 10 ou superior</h3><div class="sp7-missing-grid">${highPower.map(b=>`<span class="sp7-missing-brawler">${brawlerPortraitMarkup(b.name,'sp7-missing-portrait')}${esc(b.name)} · poder ${fmt(b.power)}</span>`).join('')||'<p class="sp7-muted">Nenhum Brawler de poder 10 ou superior foi identificado na última sincronização.</p>'}</div></section>`;
      state.member=m;
    }catch(error){host.innerHTML='<div class="sp7-empty">'+esc(error.message)+'</div>';}
  }
  async function loadRepresentative(){
    if(!hasRole('MEMBER'))return;
    try{
      const profile=await api('/api/member/me');state.member=profile.member||{};
      const owned=Array.isArray(state.member.brawlers)?state.member.brawlers:[];
      const classSelect=$('#sp7-brawler-class'),raritySelect=$('#sp7-brawler-rarity');
      if(classSelect&&classSelect.options.length===1){[...new Set(state.brawlers.map(b=>typeof b.class==='object'?b.class?.name:b.class).filter(Boolean))].sort().forEach(value=>classSelect.add(new Option(value,value)));}
      if(raritySelect&&raritySelect.options.length===1){[...new Set(state.brawlers.map(b=>typeof b.rarity==='object'?b.rarity?.name:b.rarity).filter(Boolean))].sort().forEach(value=>raritySelect.add(new Option(value,value)));}
      $('#sp7-collection-caption').textContent=owned.length+' Brawlers detectados na última sincronização do seu perfil. A seleção é limitada à coleção e às regras de exclusividade.';
      renderRepresentative();
    }catch(error){$('#sp7-brawler-grid').innerHTML='<div class="sp7-empty">'+esc(error.message)+'</div>';}
  }
  function renderRepresentative(){
    const host=$('#sp7-brawler-grid');if(!host)return;
    const owned=Array.isArray(state.member?.brawlers)?state.member.brawlers:[];
    const term=($('#sp7-brawler-search')?.value||'').toLowerCase(),cls=$('#sp7-brawler-class')?.value||'',rarity=$('#sp7-brawler-rarity')?.value||'',mode=$('#sp7-brawler-owned')?.value||'owned';
    const list=state.brawlers.filter(b=>{
      const own=owned.some(x=>String(x.id)===String(b.id)||String(x.name||'').toLowerCase()===String(b.name).toLowerCase());
      const bClass=typeof b.class==='object'?b.class?.name:b.class,bRarity=typeof b.rarity==='object'?b.rarity?.name:b.rarity;
      return b.name.toLowerCase().includes(term)&&(!cls||bClass===cls)&&(!rarity||bRarity===rarity)&&(mode==='all'||(mode==='owned'?own:own&&b.status==='AVAILABLE'));
    }).slice(0,120);
    host.innerHTML=list.map(b=>{
      const own=owned.some(x=>String(x.id)===String(b.id)||String(x.name||'').toLowerCase()===String(b.name).toLowerCase()),current=state.member?.representedBrawlerName===b.name;
      const available=b.status==='AVAILABLE'||current;
      const src=b.modelImageUrl||b.imageUrl||'';
      return `<article class="sp7-brawler-card ${own?'is-owned':'not-owned'}"><div class="sp7-brawler-art">${src?`<img src="${esc(src)}" alt="${esc(b.name)}" loading="lazy"><span class="sp7-portrait-fallback sp7-image-fallback">Imagem indisponível</span>`:`<span class="sp7-portrait-fallback">Imagem indisponível</span>`}</div><div class="sp7-brawler-info"><b>${esc(b.name)}</b><small>${esc(window.starParkClassLabel?.(typeof b.class==='object'?b.class?.name:b.class)||'Classe não informada')} · ${esc(window.starParkRarityLabel?.(typeof b.rarity==='object'?b.rarity?.name:b.rarity)||'Raridade não informada')}</small><span>${own?'NA SUA COLEÇÃO':'NÃO SINCRONIZADO'} · ${current?'SEU ATUAL':available?'DISPONÍVEL':b.status==='RESERVED'?'RESERVADO':'REPRESENTADO'}</span><button type="button" data-sp-pick-brawler="${esc(b.id)}" ${!own||!available||current?'disabled':''}>${current?'REPRESENTANTE ATUAL':own&&available?'ESCOLHER COMO REPRESENTANTE':'INDISPONÍVEL'}</button></div></article>`;
    }).join('')||'<div class="sp7-empty">Nenhum Brawler corresponde aos filtros.</div>';
  }
  async function loadCompare(){
    const type=$('#sp7-compare-type')?.value||'players';
    fillCompareOptions(type);
    if(state.members.length||state.brawlers.length)compare();
  }
  function fillCompareOptions(type){
    const a=$('#sp7-compare-a'),b=$('#sp7-compare-b');if(!a||!b)return;
    const items=type==='players'?state.members:state.brawlers;
    const value=item=>type==='players'?item.id:item.id;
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
      const items=[a,b].map(id=>state.brawlers.find(x=>String(x.id)===String(id))).filter(Boolean);
      if(items.length<2){host.innerHTML='<p class="sp7-muted duel-empty">Catálogo ainda carregando. Tente de novo em instantes.</p>';return;}
      const side=(item,cls)=>{const owner=state.members.find(m=>m.representedBrawlerName===item.name);
        const stateLabel=item.status==='RESERVED'?'RESERVADO':item.status==='UNAVAILABLE'?'REPRESENTADO':'DISPONÍVEL';
        return `<article class="duel-side ${cls}"><span class="duel-side-tag">${cls==='is-a'?'LADO AZUL':'LADO ROSA'}</span><div class="duel-art">${(item.modelImageUrl||item.imageUrl2||item.imageUrl)?`<img src="${esc(item.modelImageUrl||item.imageUrl2||item.imageUrl)}" alt="${esc(item.name)}" loading="lazy" decoding="async"><span class="sp7-portrait-fallback sp7-image-fallback">Imagem indisponível</span>`:`<span class="sp7-portrait-fallback">Imagem indisponível</span>`}</div><h3>${esc(item.name)}</h3><div class="duel-chips"><span>${esc(window.starParkClassLabel?.(typeof item.class==='object'?item.class?.name:item.class)||'Classe não informada')}</span><span>${esc(window.starParkRarityLabel?.(typeof item.rarity==='object'?item.rarity?.name:item.rarity)||'Raridade não informada')}</span><span>${stateLabel}</span></div><p>${owner?'Representado por <b>'+esc(owner.displayName)+'</b>':item.status==='AVAILABLE'?'Vaga aberta na House':item.status==='RESERVED'?'Reservado para candidatura':'Representado · perfil não público'}</p>${item.status==='AVAILABLE'?`<button class="duel-apply" type="button" data-apply-brawler="${esc(item.key||item.id)}">CANDIDATAR-ME COM ${esc(item.name.toUpperCase())}</button>`:''}</article>`;};
      host.innerHTML=`<div class="duel-poster">${side(items[0],'is-a')}<div class="duel-vs" aria-hidden="true">VS</div>${side(items[1],'is-b')}</div>
        ${duelBars([{label:'ORDEM NO JOGO',a:items[0].releaseNumber??null,b:items[1].releaseNumber??null,format:v=>'#'+String(v).padStart(2,'0')}])}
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
    const pick=event.target.closest('[data-sp-pick-brawler]');
    if(pick){
      pick.disabled=true;
      try{await api('/api/member/representative',{method:'POST',body:JSON.stringify({brawlerId:pick.dataset.spPickBrawler})});notify('Brawler representante atualizado.');await loadPublicData(true);await loadMemberSeason();await loadRepresentative();}
      catch(error){notify(error.message);pick.disabled=false;}
      return;
    }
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
    document.addEventListener('click',handleClicks);
    document.addEventListener('input',event=>{
      if(event.target.id==='sp7-global-search')globalSearch();
      if(event.target.id==='sp7-brawler-search')renderRepresentative();
      if(event.target.id==='sp7-compare-search-a'||event.target.id==='sp7-compare-search-b'){const select=$(event.target.id.endsWith('-a')?'#sp7-compare-a':'#sp7-compare-b');const term=event.target.value.trim().toLocaleLowerCase('pt-BR');const option=[...select.options].find(item=>item.textContent.toLocaleLowerCase('pt-BR').includes(term));if(option)select.value=option.value;}
    });
    document.addEventListener('change',event=>{
      if(['sp7-brawler-class','sp7-brawler-rarity','sp7-brawler-owned'].includes(event.target.id))renderRepresentative();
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
