/* STAR PARK NEXT - melhorias incrementais, sem chat interno */
(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const fmt = value => value == null ? '—' : new Intl.NumberFormat('pt-BR').format(value);
  const date = value => { const parsed=window.starParkParseDate?.(value)||(value?new Date(value):null); return parsed&&!Number.isNaN(parsed.getTime())?parsed.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'Data não informada'; };
  let previewTimer = null;
  let previewController = null;
  let adminQueueBusy = false;

  function safeApi(path, options) {
    if (typeof api === 'function') return api(path, options || {});
    return fetch(path, {credentials:'same-origin', cache:'no-store', ...(options || {})}).then(async response => {
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Erro HTTP ${response.status}`);
      return payload;
    });
  }

  function setupTagPreview() {
    const form = $('#applicationForm');
    const field = form?.elements?.playerTag;
    if (!form || !field || $('#spTagPreview')) return;
    const panel = document.createElement('section');
    panel.id = 'spTagPreview';
    panel.className = 'sp-tag-preview';
    panel.setAttribute('aria-live', 'polite');
    panel.innerHTML = '<b>Prévia do perfil Brawl Stars</b><p>Digite sua tag para conferir a conta encontrada.</p>';
    field.closest('label')?.insertAdjacentElement('afterend', panel);
    const show = (title, message, kind = '') => {
      panel.className = `sp-tag-preview ${kind}`;
      panel.replaceChildren();
      const heading = document.createElement('b'); heading.textContent = title;
      const body = document.createElement('p'); body.textContent = message;
      panel.append(heading, body);
    };
    field.addEventListener('input', () => {
      clearTimeout(previewTimer);
      if (previewController) previewController.abort();
      const tag = String(field.value || '').replace(/^#/, '').replace(/\s+/g, '').toUpperCase();
      if (!tag) { show('Prévia do perfil Brawl Stars', 'Digite sua tag para conferir a conta encontrada.'); return; }
      if (!/^[0289PYLQGRJCUV]{3,15}$/.test(tag)) { show('Tag incompleta ou inválida', 'Confira os caracteres da tag antes de continuar.', 'error'); return; }
      show('Consultando a API oficial...', 'Buscando nome, tag, troféus e clube.');
      previewTimer = setTimeout(async () => {
        previewController = new AbortController();
        try {
const result = await safeApi(`/api/player/${encodeURIComponent(tag)}`, {signal: previewController.signal});
const player = result.player || {};
if (!player.name) { show('Perfil não encontrado', 'Confira a tag e tente novamente.', 'error'); return; }
panel.className = 'sp-tag-preview success';
panel.replaceChildren();
const title = document.createElement('b'); title.textContent = 'Confira se este é seu perfil';
const name = document.createElement('strong'); name.textContent = player.name;
const detail = document.createElement('p'); detail.textContent = `#${tag} · ${fmt(player.trophies)} troféus · Clube: ${window.starParkCleanDisplayName?.(player.club?.name) || player.club?.name || 'Não informado'}`;
const note = document.createElement('small'); note.textContent = 'Dados retornados pela API. Se não corresponderem a sua conta, corrija a tag antes de enviar.';
panel.append(title, name, detail, note);
        } catch (error) {
if (error.name === 'AbortError') return;
if (/nao encontrado|não encontrado|HTTP 404/i.test(error.message || '')) { show('Perfil não encontrado', 'Confira a tag e tente novamente.', 'error'); return; }
show('Não foi possível consultar agora', `${error.message || 'A API está temporariamente indisponível.'} Você pode conferir a tag novamente antes do envio.`, 'error');
        }
      }, 650);
    });
  }

  function setupWhatsAppSuccess() {
    const form = $('#applicationForm');
    if (!form || form.dataset.spSuccessHandler) return;
    form.dataset.spSuccessHandler = '1';
    document.addEventListener('starpark:application-submitted', async event => {
      const result = event.detail || {};
      const layout = $('.recruit-layout');
      if (!layout || $('#spApplicationConfirmation')) return;
      const rawUrl = result.whatsappCommunityUrl || '';
      let safeUrl = '';
      try { const parsed = new URL(rawUrl); if (parsed.protocol === 'https:' && parsed.hostname === 'chat.whatsapp.com') safeUrl = parsed.href; } catch {}
      const box = document.createElement('section');
      box.id = 'spApplicationConfirmation';
      box.className = 'sp-application-confirmation';
      const protocol = String(result.protocol || 'REGISTRADO');
      box.innerHTML = `<div class="sp-confirm-icon" aria-hidden="true">✓</div><span class="kicker">CANDIDATURA RECEBIDA</span><h2>Seu pedido chegou à Star Park!</h2><p class="sp-confirm-protocol">Protocolo <strong>${esc(protocol)}</strong></p><p>A equipe ainda fará a análise da sua candidatura. Entrar no WhatsApp não significa que a candidatura foi aprovada.</p><p>${safeUrl?'Entre na comunidade pelo botão abaixo enquanto aguarda a análise.':'A administração enviará as orientações da comunidade pelos canais oficiais.'} Depois da aprovação, a equipe confirmará sua entrada e você poderá solicitar sua conta de membro pelo fluxo separado.</p>`;
      const link = document.createElement('a');
      link.className = 'sp-whatsapp-cta'; link.href = safeUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.textContent = 'ENTRAR NA COMUNIDADE DO WHATSAPP';
      const foot = document.createElement('small'); foot.textContent = 'Guarde seu protocolo para consultar a candidatura com a administração.';
      if(safeUrl)box.append(link); box.append(foot);
      layout.prepend(box); if(form)form.hidden=true;
    });
  }

  function setupMemberExtras() {
    const page = $('#page-member-home');
    const dashboard = $('#memberDashboard');
    if (!page || !dashboard || $('#spMemberExtras')) return;
    const section = document.createElement('section');
    section.id = 'spMemberExtras';
    section.className = 'sp-member-extras';
    section.innerHTML = '<div class="sp-extra-grid"><article class="game-panel"><div class="panel-head"><div><span class="kicker">CENTRAL DE AVISOS</span><h3>Notificações</h3></div></div><div id="spMemberNotifications" class="admin-list compact-list">Carregando...</div></article><article class="game-panel"><div class="panel-head"><div><span class="kicker">PROGRESSO</span><h3>Conquistas e medalhas</h3></div></div><div id="spMemberAchievements" class="sp-achievement-list">Carregando...</div></article></div><article class="game-panel"><div class="panel-head"><div><span class="kicker">HISTÓRICO PESSOAL</span><h3>Linha do tempo</h3></div></div><div id="spMemberTimeline" class="sp-timeline">Carregando...</div></article>';
    dashboard.insertAdjacentElement('afterend', section);
    const refresh = async () => {
      if (!auth?.user || !window.starParkHasRole?.('MEMBER')) return;
      try {
        const result = await safeApi('/api/member/me');
        const notifications = result.notifications || [];
        $('#spMemberNotifications').innerHTML = notifications.length ? notifications.map(item => `<article class="admin-row"><div class="admin-row-main"><b>${esc(item.title)}</b><small>${esc(date(item.at))}</small></div><span class="status-tag">${esc(window.starParkStatusLabel?.(item.type)||item.type)}</span></article>`).join('') : '<div class="empty-box">Nenhum aviso novo.</div>';
        const achievements = result.achievements || [];
        $('#spMemberAchievements').innerHTML = achievements.map(item => `<div class="sp-achievement ${item.earned ? 'earned' : ''}"><span>${item.earned ? '★' : '☆'}</span><div><b>${esc(item.title)}</b><small>${esc(item.description)}</small></div><strong>${item.earned ? 'CONQUISTADA' : 'EM PROGRESSO'}</strong></div>`).join('') || '<div class="empty-box">Suas conquistas aparecerão aqui.</div>';
        const timeline = result.timeline || [];
        $('#spMemberTimeline').innerHTML = timeline.length ? timeline.map(item => `<div class="sp-timeline-item"><i></i><div><b>${esc(item.title)}</b><small>${esc(date(item.at))}</small></div></div>`).join('') : '<div class="empty-box">Ainda não há atividades suficientes para montar a linha do tempo.</div>';
      } catch (error) {
        $('#spMemberNotifications').textContent = error.message || 'Falha ao carregar notificações.';
      }
    };
    refresh();
    setTimeout(refresh, 2500);
    setInterval(() => { if (document.visibilityState === 'visible' && document.querySelector('#page-member-home.active')) refresh(); }, 60000);
  }

  function setupGoals() {
    const publicHost = $('#spPublicGoalsList');
    const adminHost = $('#spAdminGoalsList');
    const form = $('#spGoalForm');
    const render = async () => {
      const result = await safeApi('/api/public/goals');
      const items = result.items || [];
      if (publicHost) publicHost.innerHTML = items.length ? items.filter(g => g.status === 'ACTIVE').map(g => `<article class="sp-goal-card"><div><b>${esc(g.title)}</b><p>${esc(g.description || '')}</p></div><strong>${g.current == null ? 'Dados incompletos' : `${fmt(g.current)} / ${fmt(g.target)}`}</strong><div class="sp-progress"><span style="width:${g.progress == null ? 0 : g.progress}%"></span></div><small>${g.progress == null ? 'Aguardando dados reais completos' : `${g.progress}% concluído`}</small></article>`).join('') : '<div class="empty-box">A administração ainda não criou metas coletivas.</div>';
      if (adminHost) adminHost.innerHTML = items.map(g => `<article class="admin-row"><div class="admin-row-main"><b>${esc(g.title)}</b><small>${esc(g.metric==='members'?'Membros ativos':'Troféus da House')} · ${fmt(g.current)} / ${fmt(g.target)} · ${esc(window.starParkStatusLabel?.(g.status)||g.status)}</small></div>${g.status === 'ACTIVE' ? `<button type="button" class="mini-action danger" data-sp-close-goal="${esc(g.id)}">ENCERRAR</button>` : ''}</article>`).join('');
    };
    if (form) form.addEventListener('submit', async event => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      body.action = 'create'; body.target = Number(body.target);
      const button = form.querySelector('button[type="submit"]'); button.disabled = true;
      try { await safeApi('/api/admin/goals', {method:'POST', body:JSON.stringify(body)}); form.reset(); $('#spGoalFeedback').textContent='Meta coletiva criada.'; await render(); }
      catch (error) { $('#spGoalFeedback').textContent=error.message || 'Não foi possível criar a meta.'; }
      finally { button.disabled=false; }
    });
    if (adminHost) adminHost.addEventListener('click', async event => {
      const button = event.target.closest('[data-sp-close-goal]'); if (!button) return;
      try { await safeApi('/api/admin/goals', {method:'POST', body:JSON.stringify({action:'close', id:button.dataset.spCloseGoal})}); await render(); }
      catch (error) { alert(error.message || 'Não foi possível encerrar a meta.'); }
    });
    render().catch(error => { if (publicHost) publicHost.textContent=error.message; });
  }

  function setupOnboarding() {
    let seen = false;
    try { seen = localStorage.getItem('starpark-onboarding-v1') === '1'; } catch {}
    if (seen) return;
    const overlay = document.createElement('div');
    overlay.className = 'sp-onboarding-backdrop';
    overlay.innerHTML = '<section class="sp-onboarding" role="dialog" aria-modal="true" aria-labelledby="spOnboardingTitle"><span class="kicker">BEM-VINDO À STAR PARK</span><h2 id="spOnboardingTitle">Sua jornada começa aqui!</h2><p>Explore a comunidade, confira os rankings, acompanhe eventos e, depois de se tornar membro, use a Central do Jogador para acompanhar sua evolução.</p><ul><li>Recrutamento e confirmação pelo WhatsApp.</li><li>Dados de jogo consultados pela API, sem inventar estatísticas.</li><li>Comunicados oficiais dentro da plataforma; conversas continuam no WhatsApp.</li></ul><button type="button" class="btn btn-yellow" id="spOnboardingClose">ENTENDI</button></section>';
    document.body.append(overlay);
    $('#spOnboardingClose', overlay).addEventListener('click', () => { try { localStorage.setItem('starpark-onboarding-v1','1'); } catch {} overlay.remove(); });
  }

  function setupWorkspaceSwitch() {
    const chip = $('.house-chip');
    if (!chip) return;
    let host = $('#spWorkspaceSwitch');
    if (!host) { host = document.createElement('div'); host.id = 'spWorkspaceSwitch'; host.className = 'sp-workspace-switch'; chip.insertAdjacentElement('afterend', host); }
    const render = () => {
      const hasMember = Boolean(window.starParkHasRole?.('MEMBER'));
      const hasAdmin = Boolean(window.starParkHasRole?.('ADMIN')) || Boolean(window.starParkIsRecruiterOnly?.());
      const area = window.starParkCurrentArea?.() || 'public';
      const buttons = [{id:'public',label:'PÚBLICO',aria:'Área pública'}];
      if (hasMember) buttons.push({id:'member',label:'MEMBRO',aria:'Área dos membros'});
      if (hasAdmin) buttons.push({id:'admin',label:window.starParkIsRecruiterOnly?.()?'CANDIDATURAS':'ADMIN',aria:'Área administrativa'});
      host.dataset.count = String(buttons.length);
      host.setAttribute('role','group'); host.setAttribute('aria-label','Escolher área');
      host.innerHTML = buttons.map(item => `<button type="button" class="sp-workspace-button ${area===item.id?'active':''}" data-sp-workspace="${item.id}" aria-pressed="${area===item.id}" aria-label="${item.aria}"${area===item.id?' aria-current="true"':''}><span class="nav-icon" data-workspace-icon="${item.id}" aria-hidden="true"></span>${item.label}</button>`).join('');
      window.dispatchEvent(new Event('starpark:nav-icons'));
    };
    host.addEventListener('click', event => { const button = event.target.closest('[data-sp-workspace]'); if (!button) return; event.stopPropagation(); window.starParkSelectWorkspace?.(button.dataset.spWorkspace); render(); });
    window.addEventListener('starpark:auth-change', render);
    render();
  }

  function setupAdminAnalytics() {
    const anchor = $('#adminOverview');
    if (!anchor || anchor.dataset.spAnalytics === '1') return;
    anchor.dataset.spAnalytics = '1';
    const panel = document.createElement('section'); panel.id = 'spAdminAnalytics'; panel.className = 'sp-analytics-panel';
    anchor.insertAdjacentElement('afterend', panel);
    const chart = (title, note, rows, scaleMax) => {
      const max = Math.max(1, scaleMax||0, ...rows.map(row => row.value));
      const content = rows.length ? rows.map(row => `<div class="sp-chart-row"><span>${esc(row.label)}</span><div class="sp-chart-track"><i style="width:${Math.max(0,Math.min(100,row.value/max*100))}%"></i></div><b>${fmt(row.value)}</b></div>`).join('') : '<div class="sp-chart-empty">Ainda não há dados suficientes para este gráfico.</div>';
      return `<article class="sp-chart-card"><h3>${esc(title)}</h3><p>${esc(note)}</p>${content}</article>`;
    };
    const render = () => {
      if (!window.starParkHasRole?.('ADMIN')) { panel.hidden = true; return; }
      panel.hidden = false;
      const data = typeof admin === 'object' && admin ? admin : {};
      const apps = Array.isArray(data.applications) ? data.applications : [];
      const members = (Array.isArray(data.members) ? data.members : []).filter(member => member.status === 'ACTIVE');
      const statuses = ['PENDING','IN_REVIEW','NEEDS_INFORMATION','APPROVED','AWAITING_WHATSAPP','ACTIVE','REJECTED','CANCELLED'];
      const statusLabels = {PENDING:'Novas',IN_REVIEW:'Em análise',NEEDS_INFORMATION:'Com pendência',APPROVED:'Aprovadas',AWAITING_WHATSAPP:'WhatsApp',ACTIVE:'Ativadas',REJECTED:'Rejeitadas',CANCELLED:'Canceladas'};
      const applicationRows = statuses.map(status => ({label:statusLabels[status],value:apps.filter(item=>item.status===status).length})).filter(row=>row.value>0);
      // Mesmas faixas da página fundida: TODAS permanentes, sempre
      // visíveis mesmo vazias — 0–15k até 90–100k e uma última faixa
      // única 100k+ com todo mundo acima de cem mil.
      const trophyGroups=[[0,15000],[15000,30000],[30000,45000],[45000,60000],[60000,75000],[75000,90000],[90000,100000],[100000,Infinity]].map(([min,next])=>({label:next===Infinity?'100k+':`${min/1000}–${next/1000}k`,min,max:next===Infinity?Infinity:next-1,value:0}));
      let knownTrophies=0;for(const member of members){const value=Number(member.currentTrophies);if(member.currentTrophies==null||!Number.isFinite(value))continue;knownTrophies++;const group=trophyGroups.find(item=>value>=item.min&&value<=item.max);if(group)group.value++;}
      const syncRows = ['OK','PARTIAL','STALE','RATE_LIMITED','PENDING'].map(status=>({label:status==='OK'?'Atualizados':status==='PARTIAL'?'Parciais':status==='STALE'?'Desatualizados':status==='RATE_LIMITED'?'Limite da API':'Pendentes',value:members.filter(m=>(m.apiSyncStatus||'PENDING')===status).length})).filter(row=>row.value>0);
      panel.innerHTML = `<div class="sp-analytics-heading"><div><span class="kicker">DADOS DA OPERAÇÃO</span><h2>Indicadores da Star Park</h2></div><small>Calculados com os registros disponíveis agora; sem histórico ou números inventados.</small></div><div class="sp-analytics-grid">${chart('Fluxo de candidaturas','Distribuição por status atual.',applicationRows)}${chart('Faixas de troféus','Membros ativos com troféus conhecidos: '+knownTrophies+'.',trophyGroups)}${chart('Saúde da sincronização','Estado da última consulta oficial por membro ativo.',syncRows)}</div>`;
    };
    const observer = new MutationObserver(render); observer.observe(anchor,{childList:true,subtree:true,characterData:true});
    window.addEventListener('starpark:auth-change',render); render();
  }

  function setupIdentityConsolidation() {
    const staffList = $('#staffList'); if (!staffList || staffList.dataset.spIdentityLink === '1') return;
    staffList.dataset.spIdentityLink = '1';
    let panel = $('#spIdentityLinkPanel');
    if (!panel) { panel=document.createElement('section');panel.id='spIdentityLinkPanel';panel.className='game-panel sp-identity-link-panel';staffList.insertAdjacentElement('afterend',panel); }
    const render = () => {
      if (!window.starParkHasRole?.('OWNER')) { panel.hidden=true; return; }
      panel.hidden=false;
      const data = typeof admin === 'object' && admin ? admin : {};
      const users = (data.users||[]).filter(item=>['ADMIN','OWNER'].includes(item.role)&&!item.disabled&&!item.memberId);
      const approvedIds = new Set((data.applications||[]).filter(item=>Array.isArray(item.history)&&item.history.some(entry=>entry.status==='APPROVED')).map(item=>item.id));
      const members = (data.members||[]).filter(item=>item.status==='ACTIVE'&&approvedIds.has(item.applicationId));
      const memberOptions = members.map(item=>`<option value="${esc(item.id)}">${esc(item.displayName)} · ${esc(window.starParkTagLabel?.(item.playerTag)||item.playerTag)}</option>`).join('');
      const userOptions = users.map(item=>`<option value="${esc(item.id)}">${esc(item.name)} · ${esc(window.starParkStatusLabel?.(item.role)||item.role)} · ${esc(item.username?'@'+item.username:'usuário pendente')}</option>`).join('');
      panel.innerHTML = `<div class="panel-head"><div><span class="kicker">IDENTIDADE ÚNICA</span><h3>Vincular conta da administração ao perfil de membro</h3></div></div><p>Consolida os dois espaços em um login. A conta administrativa escolhida mantém suas credenciais; a antiga conta de membro, quando selecionada, é desativada e preservada no histórico.</p><form id="spIdentityLinkForm" class="sp-identity-link-form"><label>Conta administrativa<select name="userId" required><option value="">Selecione</option>${userOptions}</select></label><label>Membro aprovado<select name="memberId" required><option value="">Selecione</option>${memberOptions}</select></label><label>Conta de membro antiga (opcional)<select name="mergeFromUserId"><option value="">Não consolidar outra conta</option></select></label><button type="submit" class="btn btn-yellow">VINCULAR IDENTIDADE</button><div id="spIdentityLinkFeedback" class="form-feedback" role="status"></div></form>${users.length&&members.length?'':'<div class="empty-box">Para vincular, é necessário haver uma conta administrativa sem perfil de membro e um membro ativo com candidatura aprovada.</div>'}`;
      const form = $('#spIdentityLinkForm',panel); if(!form)return;
      form.elements.memberId.addEventListener('change',()=>{
        const selected = form.elements.memberId.value;
        const linked = (data.users||[]).filter(item=>item.memberId===selected&&item.role==='MEMBER'&&!item.disabled);
        form.elements.mergeFromUserId.innerHTML = '<option value="">Não consolidar outra conta</option>'+linked.map(item=>`<option value="${esc(item.id)}">${esc(item.name)} · ${esc(item.username?'@'+item.username:'usuário pendente')}</option>`).join('');
      });
      form.addEventListener('submit',async event=>{
        event.preventDefault();const button=form.querySelector('button[type="submit"]');button.disabled=true;
        try{const body=Object.fromEntries(new FormData(form));await safeApi(`/api/admin/users/${encodeURIComponent(body.userId)}/link-member`,{method:'POST',body:JSON.stringify(body)});$('#spIdentityLinkFeedback').textContent='Identidade consolidada. O login administrativo agora também abre a área de membro.';if(typeof loadAdminData==='function')await loadAdminData();}
        catch(error){$('#spIdentityLinkFeedback').textContent=error.message||'Não foi possível vincular as identidades.';}
        finally{button.disabled=false;}
      });
    };
    const observer = new MutationObserver(render); observer.observe(staffList,{childList:true,subtree:true});
    window.addEventListener('starpark:auth-change',render); render();
  }

  // STAR_PARK_6_0_0_COMPLETION_V2
  function spCopy(text) {
    const value=String(text||'');
    if(navigator.clipboard?.writeText)return navigator.clipboard.writeText(value);
    const area=document.createElement('textarea');area.value=value;area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();try{document.execCommand('copy');}finally{area.remove();}return Promise.resolve();
  }
  function spTrophyLine(history) {
    const data=(Array.isArray(history)?history:[]).filter(item=>item.trophies!==null&&item.trophies!==undefined&&Number.isFinite(Number(item.trophies))&&item.capturedAt).slice(-180);
    if(data.length<2)return '<div class="sp-monitor-empty">Ainda não há dois registros de troféus para desenhar uma linha de evolução.</div>';
    const values=data.map(item=>Number(item.trophies)),min=Math.min(...values),max=Math.max(...values),span=Math.max(1,max-min);
    const coords=values.map((v,i)=>`${(i/(values.length-1)*100).toFixed(2)},${(44-(v-min)/span*36).toFixed(2)}`).join(' ');
    const first=values[0],last=values.at(-1),delta=last-first;
    return `<div class="sp-monitor-line-wrap"><svg viewBox="0 0 100 50" role="img" aria-label="Evolução de troféus registrada"><polyline points="${coords}" fill="none" stroke="currentColor" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><line x1="0" y1="45" x2="100" y2="45" stroke="currentColor" opacity=".18" vector-effect="non-scaling-stroke"/></svg><div><small>${fmt(first)} → ${fmt(last)} troféus</small><strong>${delta>0?'+':''}${fmt(delta)}</strong></div><small>${date(data[0].capturedAt)} — ${date(data.at(-1).capturedAt)} · ${data.length} observações</small></div>`;
  }
  async function setupHiddenArchiveRefresh(){
    const host=$('#spHiddenArchiveContent');if(!host||!window.starParkHasRole?.('ADMIN'))return;
    try{const data=await safeApi('/api/admin/hidden');const rows=[];
      for(const item of data.members||[])rows.push(`<article class="admin-row"><div class="admin-row-main"><b>${esc(item.displayName)} · ${esc(item.representedBrawlerName||'Brawler não informado')}</b><small>${esc(window.starParkStatusLabel?.(item.status)||item.status)} · oculto em ${esc(date(item.hiddenAt||item.statusUpdatedAt||item.joinedAt))} · ${esc(window.starParkTagLabel?.(item.playerTag)||'Tag não informada')}</small></div><div class="admin-row-actions"><button type="button" class="mini-action primary" data-restore-member="${esc(item.id)}">RESTAURAR</button><button type="button" class="mini-action danger" data-delete-member="${esc(item.id)}">EXCLUIR PERMANENTEMENTE</button></div></article>`);
      for(const item of data.applications||[])rows.push(`<article class="admin-row"><div class="admin-row-main"><b>Candidatura · ${esc(item.displayName)}</b><small>${esc(window.starParkStatusLabel?.(item.status)||item.status)} · arquivada em ${esc(date(item.archivedAt))} · ${esc(window.starParkTagLabel?.(item.playerTag)||'Tag não informada')}</small></div><div class="admin-row-actions"><button type="button" class="mini-action primary" data-restore-application="${esc(item.id)}">RESTAURAR</button><button type="button" class="mini-action danger" data-delete-application="${esc(item.id)}">EXCLUIR PERMANENTEMENTE</button></div></article>`);
      for(const item of data.exits||[])rows.push(`<article class="admin-row"><div class="admin-row-main"><b>Saída · ${esc(item.displayName||'Membro')}</b><small>${esc(item.representativeBrawlerName||'Brawler não informado')} · ${esc(date(item.at))}</small></div><div class="admin-row-actions"><button type="button" class="mini-action" data-copy-exit-archive="${esc(item.id)}">COPIAR AVISO</button><button type="button" class="mini-action danger" data-delete-exit="${esc(item.id)}">REMOVER REGISTRO</button></div></article>`);
      host.innerHTML=rows.join('')||'<div class="empty-box">A área de ocultos está vazia.</div>';
    }catch(error){host.textContent=error.message||'Não foi possível carregar os registros ocultos.';}
  }
  function setupHiddenArchive(){const host=$('#spHiddenArchiveContent');if(!host||host.dataset.ready==='1')return;host.dataset.ready='1';window.addEventListener('starpark:auth-change',setupHiddenArchiveRefresh);window.addEventListener('starpark:people-changed',setupHiddenArchiveRefresh);host.addEventListener('click',async event=>{const b=event.target.closest('button');if(!b)return;try{
      if(b.hasAttribute('data-restore-member')){await safeApi(`/api/admin/members/${b.dataset.restoreMember}/restore`,{method:'POST',body:'{}'});}
      else if(b.hasAttribute('data-delete-member')){if(!confirm('Excluir permanentemente este registro e os snapshots associados? Esta ação não pode ser desfeita.'))return;await safeApi(`/api/admin/hidden/members/${b.dataset.deleteMember}`,{method:'DELETE'});}
      else if(b.hasAttribute('data-restore-application')){await safeApi(`/api/admin/applications/${b.dataset.restoreApplication}/restore`,{method:'POST',body:'{}'});}
      else if(b.hasAttribute('data-delete-application')){if(!confirm('Excluir permanentemente esta candidatura arquivada? A ação não pode ser desfeita.'))return;await safeApi(`/api/admin/hidden/applications/${b.dataset.deleteApplication}`,{method:'DELETE'});}
      else if(b.hasAttribute('data-delete-exit')){if(!confirm('Remover somente este aviso do arquivo? O registro de auditoria será mantido.'))return;await safeApi(`/api/admin/hidden/exit/${b.dataset.deleteExit}`,{method:'DELETE'});}
      else if(b.hasAttribute('data-copy-exit-archive')){const data=await safeApi('/api/admin/hidden');const item=(data.exits||[]).find(x=>x.id===b.dataset.copyExitArchive);if(item)await spCopy(item.notice||'Aviso de saída não disponível.');}
      await setupHiddenArchiveRefresh();if(typeof loadAdminData==='function')await loadAdminData();
    }catch(error){alert(error.message||'Não foi possível concluir a ação.');}});setupHiddenArchiveRefresh();}
  function setupMemberTrophyChart(){
    const host=$('#page-member-trophies #memberTrophyContent');if(!host||host.dataset.spLineReady==='1')return;host.dataset.spLineReady='1';
    const render=async()=>{if(!window.starParkHasRole?.('MEMBER'))return;try{const data=await safeApi('/api/member/me'),history=data.member?.trophyHistory||[];let panel=$('#spMemberTrophyHistory');if(!panel){panel=document.createElement('section');panel.id='spMemberTrophyHistory';panel.className='game-panel sp-member-trophy-history';host.append(panel);}panel.innerHTML=`<div class="panel-head"><div><span class="kicker">HISTÓRICO COLETADO</span><h3>Evolução dos troféus</h3></div></div>${spTrophyLine(history)}<p class="sp-monitor-note">A linha mostra apenas snapshots registrados pelo Star Park desde o início da coleta. Não é histórico vitalício; ausência de pontos não significa zero de troféus.</p>`;}catch(error){let panel=$('#spMemberTrophyHistory');if(!panel){panel=document.createElement('section');panel.id='spMemberTrophyHistory';host.append(panel);}panel.textContent=error.message||'Histórico indisponível.';}};
    window.addEventListener('starpark:auth-change',render);render();setTimeout(render,3000);setInterval(()=>{if(document.visibilityState==='visible')render();},60000);
  }

  function init() {
    setupHiddenArchive();
    setupMemberTrophyChart();
    setupWorkspaceSwitch();
    setupAdminAnalytics();
    setupIdentityConsolidation();
    setupTagPreview();
    setupWhatsAppSuccess();
    setupMemberExtras();
    setupGoals();
    setupOnboarding();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
