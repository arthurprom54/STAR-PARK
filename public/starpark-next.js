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
      const protocol = String(result.applicationId || '').slice(0, 8).toUpperCase() || 'REGISTRADO';
      box.innerHTML = `<div class="sp-confirm-icon" aria-hidden="true">✓</div><span class="kicker">CANDIDATURA RECEBIDA</span><h2>Seu pedido chegou à Star Park!</h2><p class="sp-confirm-protocol">Protocolo <strong>${esc(protocol)}</strong></p><p>A equipe ainda fará a análise da sua candidatura. Entrar no WhatsApp não significa que a candidatura foi aprovada.</p><p>${safeUrl?'Entre na comunidade pelo botão abaixo enquanto aguarda a análise.':'A administração enviará as orientações da comunidade pelos canais oficiais.'} Depois da aprovação, a equipe confirmará sua entrada e você poderá solicitar sua conta de membro pelo fluxo separado.</p>`;
      const link = document.createElement('a');
      link.className = 'sp-whatsapp-cta'; link.href = safeUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.textContent = 'ENTRAR NA COMUNIDADE DO WHATSAPP';
      const foot = document.createElement('small'); foot.textContent = 'Guarde seu protocolo para consultar a candidatura com a administração.';
      if(safeUrl)box.append(link); box.append(foot);
      layout.replaceChildren(box);
    });
  }

  function setupMemberQueue() {
    const host = $('#spAwaitingList');
    if (!host) return;
    const render = async () => {
      if (!auth?.user || !window.starParkHasRole?.('ADMIN') || adminQueueBusy) return;
      adminQueueBusy = true;
      try {
        const result = await safeApi('/api/admin/applications');
        const items = (result.items || []).filter(item => item.status === 'AWAITING_WHATSAPP');
        $('#spAwaitingCount').textContent = String(items.length);
        host.innerHTML = items.length ? items.map(item => `<article class="admin-row sp-awaiting-row" data-sp-application="${esc(item.id)}"><div class="admin-row-main"><b>${esc(item.displayName)} · ${esc(item.gameNickname)}</b><small>${esc(window.starParkTagLabel?.(item.playerTag)||'Tag não informada')} · ${esc(item.desiredBrawlerName || 'Brawler não informado')} · Enviada: ${esc(date(item.submittedAt))}</small><span class="status-tag warn">AGUARDANDO WHATSAPP</span></div><div class="admin-row-actions"><button class="mini-action primary" type="button" data-sp-confirm>CONFIRMAR ENTRADA</button><button class="mini-action danger" type="button" data-sp-reject>REJEITAR</button></div></article>`).join('') : '<div class="empty-box"><b>Nenhuma pessoa aguardando confirmação.</b><p>Novas candidaturas aparecerão aqui depois do envio.</p></div>';
      } catch (error) {
        host.textContent = error.message || 'Não foi possível carregar a fila.';
      } finally { adminQueueBusy = false; }
    };
    host.addEventListener('click', async event => {
      const button = event.target.closest('button');
      const row = event.target.closest('[data-sp-application]');
      if (!button || !row) return;
      button.disabled = true;
      try {
        if (button.hasAttribute('data-sp-confirm')) {
if (!confirm('Você verificou que a pessoa entrou na comunidade WhatsApp? A confirmação criara o perfil de membro, sem criar uma conta de login.')) return;
await safeApi(`/api/admin/applications/${row.dataset.spApplication}/confirm-whatsapp`, {method:'POST', body:'{}'});
        } else if (button.hasAttribute('data-sp-reject')) {
const reason = prompt('Motivo interno da rejeição (opcional):') || 'Decisão administrativa';
await safeApi(`/api/admin/applications/${row.dataset.spApplication}/transition`, {method:'POST', body:JSON.stringify({status:'REJECTED', reason})});
        }
        if (typeof loadAdminData === 'function') await loadAdminData();
        if (typeof loadPublic === 'function') await loadPublic();
        await render();
      } catch (error) { alert(error.message || 'Não foi possível concluir a acao.'); }
      finally { button.disabled = false; }
    });
    render();
    setTimeout(render, 2500);
    setInterval(() => { if (document.visibilityState === 'visible') render(); }, 60000);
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
    setInterval(() => { if (document.visibilityState === 'visible' && document.querySelector('#page-member-home:not([hidden])')) refresh(); }, 60000);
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

  function setupMonitor() {
    const status = $('#spSystemHealth');
    const host = $('#spMonitorDetails');
    if (!status || !host) return;
    const refresh = async () => {
      try {
        const h = await safeApi('/api/admin/gateway');
        const p = h.playerSync || {};
        status.textContent = h.ok ? 'SERVIDOR ONLINE' : 'ATENÇÃO';
        status.className = `status-tag ${h.ok ? 'good' : 'warn'}`;
        const rows = [['Versão', h.appVersion],['Armazenamento',h.storage?.driver ?? '—'],['Gateway',h.protectionLevel ?? '—'],['Revisão Firestore',h.storage?.revision ?? 'N/A'],['API Brawl Stars',h.apiConfigured?'Configurada':'Não configurada'],['Membros ativos',p.activeMembers ?? 0],['Perfis com sincronização parcial',p.partialMembers ?? 0],['Sobrevivência',h.survival?.active ? `Ativa · carga ${h.survival.chargePercent}%` : 'Desligada'],['Último ciclo',date(p.lastSyncAt)],['Último erro',p.lastError || 'Nenhum erro informado']];
        host.innerHTML = rows.map(([label,value]) => `<div class="sp-monitor-stat"><small>${esc(label)}</small><b>${esc(value)}</b></div>`).join('');
      } catch (error) { status.textContent='FALHA DE CONSULTA'; status.className='status-tag warn'; host.textContent=error.message || 'Monitoramento indisponível.'; }
    };
    refresh(); setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 30000);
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
      const hasAdmin = Boolean(window.starParkHasRole?.('ADMIN'));
      const area = window.starParkCurrentArea?.() || 'public';
      const buttons = [{id:'public',label:'PÚBLICO',aria:'Área pública'}];
      if (hasMember) buttons.push({id:'member',label:'MEMBRO',aria:'Área dos membros'});
      if (hasAdmin) buttons.push({id:'admin',label:'ADMIN',aria:'Área administrativa'});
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
      const trophyGroups = [
        {label:'0–4.999',min:0,max:4999,value:0},{label:'5.000–9.999',min:5000,max:9999,value:0},
        {label:'10.000–19.999',min:10000,max:19999,value:0},{label:'20.000–29.999',min:20000,max:29999,value:0},
        {label:'30.000+',min:30000,max:Infinity,value:0}
      ];
      let knownTrophies=0;for(const member of members){const value=Number(member.currentTrophies);if(member.currentTrophies==null||!Number.isFinite(value))continue;knownTrophies++;const group=trophyGroups.find(item=>value>=item.min&&value<=item.max);if(group)group.value++;}
      const syncRows = ['OK','PARTIAL','STALE','RATE_LIMITED','PENDING'].map(status=>({label:status==='OK'?'Atualizados':status==='PARTIAL'?'Parciais':status==='STALE'?'Desatualizados':status==='RATE_LIMITED'?'Limite da API':'Pendentes',value:members.filter(m=>(m.apiSyncStatus||'PENDING')===status).length})).filter(row=>row.value>0);
      const brawlerCounts = new Map();for(const member of members){const name=member.representedBrawlerName||'Não informado';brawlerCounts.set(name,(brawlerCounts.get(name)||0)+1);}
      const brawlerRows=[...brawlerCounts].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value).slice(0,7);
      panel.innerHTML = `<div class="sp-analytics-heading"><div><span class="kicker">DADOS DA OPERAÇÃO</span><h2>Indicadores da Star Park</h2></div><small>Calculados com os registros disponíveis agora; sem histórico ou números inventados.</small></div><div class="sp-analytics-grid">${chart('Fluxo de candidaturas','Distribuição por status atual.',applicationRows)}${chart('Faixas de troféus','Membros ativos com troféus conhecidos: '+knownTrophies+'.',trophyGroups.filter(row=>row.value>0))}${chart('Saúde da sincronização','Estado da última consulta oficial por membro ativo.',syncRows)}${chart('Brawlers representantes','Distribuição dos Brawlers escolhidos pelos membros ativos. A barra usa o total de membros ativos como escala.',brawlerRows,members.length)}</div>`;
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
      panel.innerHTML = `<div class="panel-head"><div><span class="kicker">IDENTIDADE ÚNICA</span><h3>Vincular administrador ao perfil de membro</h3></div></div><p>Consolida os dois espaços em um login. A conta administrativa escolhida mantém suas credenciais; a antiga conta MEMBER, quando selecionada, é desativada e preservada no histórico.</p><form id="spIdentityLinkForm" class="sp-identity-link-form"><label>Conta administrativa<select name="userId" required><option value="">Selecione</option>${userOptions}</select></label><label>Membro aprovado<select name="memberId" required><option value="">Selecione</option>${memberOptions}</select></label><label>Conta MEMBER antiga (opcional)<select name="mergeFromUserId"><option value="">Não consolidar outra conta</option></select></label><button type="submit" class="btn btn-yellow">VINCULAR IDENTIDADE</button><div id="spIdentityLinkFeedback" class="form-feedback" role="status"></div></form>${users.length&&members.length?'':'<div class="empty-box">Para vincular, é necessário haver uma conta administrativa sem perfil de membro e um membro ativo com candidatura aprovada.</div>'}`;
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
  function spMemberCard(member, periodDays) {
    const history=(member.trophyHistory||[]).filter(item=>item.trophies!==null&&item.trophies!==undefined&&Number.isFinite(Number(item.trophies))&&item.capturedAt&&(!periodDays||Date.parse(item.capturedAt)>=Date.now()-periodDays*86400000));
    const trophies=history.filter(item=>Number.isFinite(Number(item.trophies)));
    const deltas=trophies.slice(1).map((item,index)=>Number(item.trophies)-Number(trophies[index].trophies));const gained=deltas.filter(value=>value>0).reduce((sum,value)=>sum+value,0),lost=deltas.filter(value=>value<0).reduce((sum,value)=>sum+Math.abs(value),0);const delta=trophies.length>=2?Number(trophies.at(-1).trophies)-Number(trophies[0].trophies):null;const comparison=[7,30,90].map(days=>{const points=(member.trophyHistory||[]).filter(item=>item.trophies!==null&&item.trophies!==undefined&&item.capturedAt&&Number.isFinite(Number(item.trophies))&&Date.parse(item.capturedAt)>=Date.now()-days*86400000);return {days,value:points.length>=2?Number(points.at(-1).trophies)-Number(points[0].trophies):null};});
    const lastSync=member.currentTrophiesCapturedAt||member.lastSyncAttemptAt||null;
    const stale=!lastSync||Date.now()-Date.parse(lastSync)>10*60*1000||(member.apiSyncStatus&&member.apiSyncStatus!=='OK');
    const battles=(member.battleHistory||[]).filter(item=>!periodDays||Date.parse(item.battleTime||item.observedAt||0)>=Date.now()-periodDays*86400000);
    const wins=battles.filter(item=>String(item.result||'').toLowerCase()==='victory').length;
    const losses=battles.filter(item=>String(item.result||'').toLowerCase()==='defeat').length;
    const owned=Array.isArray(member.brawlers)?member.brawlers:[];
    const representativeOptions=(typeof roster!=='undefined'?roster:[]).map(item=>`<option value="${esc(item.id)}" ${String(item.id)===String(member.representedBrawlerId)?'selected':''}>${esc(item.name)}</option>`).join('');
    const status=member.status==='ACTIVE'?'Ativo':member.status==='SUSPENDED'?'Suspenso':member.status==='LEFT'?'Saiu':member.status||'Indisponível';
    const lastPair=(member.trophyHistory||[]).filter(item=>Number.isFinite(Number(item.trophies))).slice(-2),suddenDrop=lastPair.length===2?Number(lastPair[1].trophies)-Number(lastPair[0].trophies)<-500:false;const alertText=[stale?`Sincronização desatualizada ou indisponível · ${esc(window.starParkStatusLabel?.(member.apiSyncStatus)||member.apiSyncStatus||'Sem registro')}`:'',suddenDrop?'Queda superior a 500 troféus entre os dois últimos snapshots.':''].filter(Boolean).map(message=>`<span class="sp-monitor-alert">${message}</span>`).join('');
    const contact=member.contactPhone||'Não informado';
    const age=member.ageRange||'Não informado';
    const card=`# ︴📋୧˙∘˚. 𖥔 𝓕ɪᴄʜᴀ ᴅᴇ Iɴsᴄʀɪçãᴏ — Sᴛᴀʀ Pᴀʀᴋ!\n✦﹒Nome:\n↳ *${member.displayName||''}*\n\n✦﹒Nick no Brawl Stars:\n↳ *${member.gameNickname||'Não disponível na API'}*\n\n✦﹒Brawler Representante:\n↳ *${member.representedBrawlerName||'Não informado'}*\n\n✦﹒Troféus:\n↳ *${member.currentTrophies==null?'Não disponível':fmt(member.currentTrophies)}*\n\n✦﹒Cargo:\n↳ * *\n\n⭐ **Bem-vindo ao Star Park! Sua jornada começa aqui.**`;
    const exit=`╭────── ⋆⋅☆⋅⋆ ──────╮\n👻 STAR PARK — 𝓡ᴇɢɪsᴛʀᴏ ᴅᴇ Sᴀɪ́ᴅᴀ\n╰────── ⋆⋅☆⋅⋆ ──────╯\n\n📢  *COMUNICADO DE SAÍDA*\n\n✦ . Brawler:  *${member.representedBrawlerName||'Não informado'}*\n\n✦ . Agradecemos pela participação e pelo tempo dedicado ao Star Park. Desejamos boa sorte em seus próximos caminhos! ⭐\n\n— **Fundação Starr Park**`;
    return `<article class="sp-monitor-member" data-member-id="${esc(member.id)}"><div class="sp-monitor-member-head">${window.starParkBrawlerPortraitMarkup?.(member.representedBrawlerName,'sp-monitor-brawler')||''}<div><b>${esc(member.displayName)}</b><small>${esc(member.gameNickname||'Nickname não disponível na API')} · ${esc(window.starParkTagLabel?.(member.playerTag)||'Tag não informada')} · ${esc(status)}</small></div><span class="status-tag ${stale?'warn':'good'}">${stale?'ATENÇÃO À SINCRONIZAÇÃO':'SINCRONIZADO'}</span></div><div class="sp-monitor-facts"><span><small>CONTATO PRIVADO</small><b>${esc(contact)}</b></span><span><small>FAIXA ETÁRIA</small><b>${esc(age)}</b></span><span><small>ENTRADA</small><b>${esc(date(member.joinedAt))}</b></span><span><small>TROFÉUS ATUAIS</small><b>${member.currentTrophies==null?'Sem dado':fmt(member.currentTrophies)}</b></span><span><small>SALDO DE TROFÉUS</small><b>${delta===null?'Histórico insuficiente':`${delta>0?'+':''}${fmt(delta)}`}</b></span><span><small>TROFÉUS GANHOS / PERDIDOS</small><b>${trophies.length<2?'Sem histórico':`+${fmt(gained)} / -${fmt(lost)}`}</b></span><span><small>PARTIDAS OBSERVADAS</small><b>${battles.length||'Sem registros'}</b></span><span><small>VITÓRIAS / DERROTAS</small><b>${battles.length?`${wins} / ${losses}`:'Sem registros'}</b></span><span><small>BRAWLERS NA COLEÇÃO</small><b>${member.playerStats?.brawlerCount==null?'Sem dado':fmt(member.playerStats.brawlerCount)}</b></span></div>${alertText}<div class="sp-monitor-chart"><div><b>Evolução de troféus</b><small>Registros armazenados; não é histórico vitalício.</small></div>${spTrophyLine(history)}</div><details class="sp-monitor-details"><summary>Ver atividade, coleção e estatísticas</summary><p><b>Clube:</b> ${esc(window.starParkCleanDisplayName?.(member.playerStats?.club?.name)||'Não informado')} · <b>Nível:</b> ${fmt(member.playerStats?.experienceLevel)} · <b>Vitórias 3x3:</b> ${fmt(member.playerStats?.victories3v3)}</p><p><b>Modos observados:</b> ${Object.entries(member.battleUsage?.modes||{}).map(([name,count])=>`${esc(window.starParkModeLabel?.(name)||name)} (${fmt(count)})`).join(' · ')||'Sem dados observados'}</p><p><b>Brawlers usados no período coletado:</b> ${Object.entries(member.battleUsage?.brawlers||{}).map(([name,count])=>`${esc(name)} (${fmt(count)})`).join(' · ')||'Sem dados observados'}</p><div class="sp-monitor-owned">${owned.map(b=>`<span><b>${esc(b.name)}</b> · ${b.trophies==null?'—':fmt(b.trophies)} troféus · Poder ${b.power==null?'—':esc(b.power)}<small>${[...(b.gadgets||[]).map(x=>'Acessório: '+(x.name||'disponível')),...(b.starPowers||[]).map(x=>'Poder de estrela: '+(x.name||'disponível')),...(b.gears||[]).map(x=>'Equipamento: '+(x.name||'disponível'))].map(esc).join(' · ')}</small></span>`).join('')||'<small>O perfil não forneceu coleção detalhada nesta consulta.</small>'}</div><p><b>Comparação de troféus:</b> ${comparison.map(x=>`${x.days} dias: ${x.value===null?'histórico insuficiente':`${x.value>0?'+':''}${fmt(x.value)}`}`).join(' · ')}</p><p><b>Comparação com a média dos membros ativos:</b> ${member.currentTrophies==null||summary.averageTrophies==null?'Sem dados suficientes':`${Number(member.currentTrophies)-Number(summary.averageTrophies)>0?'+':''}${fmt(Number(member.currentTrophies)-Number(summary.averageTrophies))} troféus em relação à média de ${fmt(summary.averageTrophies)}`}</p><p><b>Últimas ações administrativas relacionadas:</b> ${(member.adminHistory||[]).length?(member.adminHistory||[]).map(entry=>`${esc(entry.action)} · ${esc(entry.detail||'')} · ${esc(entry.actorName||'Sistema')} · ${esc(date(entry.at))}`).join(' | '):'Nenhuma ação vinculada encontrada no registro recente de auditoria.'}</p><p><b>Cosméticos, pins, sprays e ícones:</b> ${Array.isArray(member.cosmetics)&&member.cosmetics.length?member.cosmetics.map(x=>esc(x.name||x)).join(' · '):'Inventário completo não disponibilizado pela API nesta consulta; nenhum item é presumido.'}</p><p><b>Última sincronização:</b> ${esc(lastSync?date(lastSync):'Nunca sincronizado')} · <b>Estado:</b> ${esc(window.starParkStatusLabel?.(member.apiSyncStatus||'PENDING'))} · ${esc(member.apiSyncError||'Sem erro informado')}</p><p><b>Batalhas:</b> são somente registros recentes observados pelo Star Park; o Battle Log oficial pode atrasar e não representa o histórico completo da conta.</p></details><div class="sp-monitor-actions"><label>Alterar Brawler representante<select data-representative-select>${representativeOptions}</select></label><button type="button" class="mini-action primary" data-set-representative>ATUALIZAR BRAWLER</button><button type="button" class="mini-action" data-member-sync>ATUALIZAR API</button><button type="button" class="mini-action" data-copy-registration>COPIAR FICHA</button><button type="button" class="mini-action" data-copy-exit>COPIAR AVISO DE SAÍDA</button><button type="button" class="mini-action danger" data-register-exit>REGISTRAR SAÍDA</button><button type="button" class="mini-action" data-hide-member>OCULTAR</button></div></article>`;
    return {html:card,registration:card,cardText:card,copyText:card,exitText:exit};
  }
  function setupAdminMemberMonitoring() {
    const host=$('#spAdminMemberMonitoring');if(!host||host.dataset.ready==='1')return;host.dataset.ready='1';
    let members=[],summary={},period=30,monitorPage=0;const monitorPageSize=12;
    const load=async()=>{if(!window.starParkHasRole?.('ADMIN')){host.innerHTML='<div class="empty-box">Acesso restrito à administração.</div>';return;}try{const result=await safeApi('/api/admin/monitoring');members=result.items||[];summary=result.summary||{};render();}catch(error){host.innerHTML=`<div class="empty-box">${esc(error.message||'Não foi possível carregar o monitoramento.')}</div>`;}};
    const render=()=>{
      const term=($('#spMonitorSearch',host)?.value||'').toLowerCase(),ageFilter=$('#spMonitorAge',host)?.value||'all',statusFilter=$('#spMonitorStatus',host)?.value||'all',brawlerFilter=$('#spMonitorBrawler',host)?.value||'all';
      const active=members.filter(m=>m.status==='ACTIVE'),ageValues=['12-14','15-17','18-24','25+'].map(age=>({age,count:members.filter(m=>m.ageRange===age).length}));
      const knownAges=ageValues.reduce((sum,x)=>sum+x.count,0),stale=members.filter(m=>!m.currentTrophiesCapturedAt||Date.now()-Date.parse(m.currentTrophiesCapturedAt)>600000||(m.apiSyncStatus&&m.apiSyncStatus!=='OK')).length;
      const ageChart=ageValues.map(x=>`<div class="sp-monitor-age-row"><span>${x.age}</span><div><i style="width:${knownAges?x.count/knownAges*100:0}%"></i></div><b>${x.count}</b></div>`).join('');
      const trophyBands=[{label:'0–4.999',min:0,max:4999,count:0},{label:'5.000–9.999',min:5000,max:9999,count:0},{label:'10.000–19.999',min:10000,max:19999,count:0},{label:'20.000–29.999',min:20000,max:29999,count:0},{label:'30.000+',min:30000,max:Infinity,count:0}];
      for(const member of active){if(member.currentTrophies===null||member.currentTrophies===undefined||!Number.isFinite(Number(member.currentTrophies)))continue;const band=trophyBands.find(item=>Number(member.currentTrophies)>=item.min&&Number(member.currentTrophies)<=item.max);if(band)band.count++;}
      const knownTrophyMembers=trophyBands.reduce((sum,item)=>sum+item.count,0),trophyChart=trophyBands.map(item=>`<div class="sp-monitor-age-row"><span>${item.label}</span><div><i style="width:${knownTrophyMembers?item.count/knownTrophyMembers*100:0}%"></i></div><b>${item.count}</b></div>`).join('');
      const brawlers=[...new Set(members.map(m=>m.representedBrawlerName).filter(Boolean))].sort();
      const repCounts=new Map();for(const member of active){const name=member.representedBrawlerName||'Não informado';repCounts.set(name,(repCounts.get(name)||0)+1);}
      const repRows=[...repCounts].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count).slice(0,6),repMax=Math.max(1,...repRows.map(item=>item.count));
      const repChart=repRows.map(item=>`<div class="sp-monitor-age-row"><span>${esc(item.name)}</span><div><i style="width:${item.count/repMax*100}%"></i></div><b>${item.count}</b></div>`).join('')||'<small>Sem Brawlers representantes cadastrados.</small>';
      const filteredMembers=members.filter(m=>(statusFilter==='all'||m.status===statusFilter)&&(ageFilter==='all'||m.ageRange===ageFilter)&&(brawlerFilter==='all'||m.representedBrawlerName===brawlerFilter)&&`${m.displayName||''} ${m.gameNickname||''} ${m.playerTag||''}`.toLowerCase().includes(term));
      const monitorPages=Math.max(1,Math.ceil(filteredMembers.length/monitorPageSize));monitorPage=Math.max(0,Math.min(monitorPage,monitorPages-1));const list=filteredMembers.slice(monitorPage*monitorPageSize,(monitorPage+1)*monitorPageSize);host.innerHTML=`<div class="sp-monitor-overview"><article><small>MEMBROS ATIVOS</small><b>${summary.active??active.length}</b></article><article><small>NOVOS (30 DIAS)</small><b>${summary.newLast30Days??'—'}</b></article><article><small>SUSPENSOS</small><b>${summary.suspended??'—'}</b></article><article><small>SAÍDAS REGISTRADAS</small><b>${summary.exitRecords??'—'}</b></article><article><small>TROFÉUS DOS ATIVOS</small><b>${summary.totalTrophies==null?'Sem dado':fmt(summary.totalTrophies)}</b></article><article><small>MÉDIA POR MEMBRO</small><b>${summary.averageTrophies==null?'Sem dado':fmt(summary.averageTrophies)}</b></article></div><div class="sp-monitor-analytics"><section><h3>Distribuição por faixa etária</h3><p>Somente candidaturas com faixa preenchida (${knownAges} registro(s)).</p>${ageChart||'<small>Sem dados de faixa etária.</small>'}</section><section><h3>Distribuição de troféus</h3><p>${knownTrophyMembers} membro(s) ativo(s) com troféus conhecidos; dados ausentes ficam fora do cálculo.</p>${trophyChart}</section><section><h3>Brawlers representantes</h3><p>Representação atual entre membros ativos.</p>${repChart}</section><section><h3>Saúde da coleta</h3><p>O gráfico usa o último estado conhecido da API.</p><div class="sp-monitor-age-row"><span>Atualizados</span><div><i style="width:${members.length?(members.length-stale)/members.length*100:0}%"></i></div><b>${members.length-stale}</b></div><div class="sp-monitor-age-row"><span>Desatualizados</span><div><i style="width:${members.length?stale/members.length*100:0}%"></i></div><b>${stale}</b></div></section></div><div class="toolbar sp-monitor-filters"><label class="search-control"><span>⌕</span><input id="spMonitorSearch" type="search" placeholder="Buscar membro, nickname ou tag..." value="${esc(term)}"></label><select id="spMonitorAge"><option value="all">Todas as faixas</option>${ageValues.map(x=>`<option value="${x.age}" ${ageFilter===x.age?'selected':''}>${x.age}</option>`).join('')}</select><select id="spMonitorStatus"><option value="all">Todos os status</option><option value="ACTIVE" ${statusFilter==='ACTIVE'?'selected':''}>Ativos</option><option value="SUSPENDED" ${statusFilter==='SUSPENDED'?'selected':''}>Suspensos</option><option value="LEFT" ${statusFilter==='LEFT'?'selected':''}>Saídas</option></select><select id="spMonitorBrawler"><option value="all">Todos os representantes</option>${brawlers.map(x=>`<option ${brawlerFilter===x?'selected':''}>${esc(x)}</option>`).join('')}</select><select id="spMonitorPeriod"><option value="7" ${period===7?'selected':''}>7 dias</option><option value="30" ${period===30?'selected':''}>30 dias</option><option value="90" ${period===90?'selected':''}>90 dias</option><option value="0" ${period===0?'selected':''}>Todo o período coletado</option></select></div><p class="sp-monitor-note">Variação = primeiro e último snapshot disponível no período escolhido. “Sem histórico” não significa zero. Batalhas, modos e Brawlers usados são apenas os registros observados pelo Star Park, não estatísticas vitalícias.</p><div class="sp-monitor-results"><b>${filteredMembers.length} membro(s) encontrado(s) · página ${monitorPage+1} de ${monitorPages}</b>${list.length?list.map(member=>spMemberCard(member,period||null)).join(''):'<div class="empty-box">Nenhum membro corresponde aos filtros.</div>'}${filteredMembers.length>monitorPageSize?`<nav class="sp-monitor-pagination" aria-label="Paginação do monitoramento"><button type="button" data-monitor-page="${Math.max(0,monitorPage-1)}" ${monitorPage===0?'disabled':''}>ANTERIOR</button><span>Página ${monitorPage+1} de ${monitorPages}</span><button type="button" data-monitor-page="${Math.min(monitorPages-1,monitorPage+1)}" ${monitorPage>=monitorPages-1?'disabled':''}>PRÓXIMA</button></nav>`:''}</div>`;
      $('#spMonitorSearch',host)?.addEventListener('input',e=>{const value=e.target.value,position=value.length;render();const field=$('#spMonitorSearch',host);if(field){field.focus();field.setSelectionRange(position,position);}});['spMonitorAge','spMonitorStatus','spMonitorBrawler'].forEach(id=>$('#'+id,host)?.addEventListener('change',render));$('#spMonitorPeriod',host)?.addEventListener('change',e=>{period=Number(e.target.value);render();});
    };
    host.addEventListener('click',async event=>{const pageButton=event.target.closest('[data-monitor-page]');if(pageButton&&!pageButton.disabled){monitorPage=Number(pageButton.dataset.monitorPage)||0;render();host.scrollIntoView({behavior:'smooth',block:'start'});return;}const card=event.target.closest('[data-member-id]');if(!card)return;const member=members.find(item=>item.id===card.dataset.memberId);if(!member)return;const button=event.target.closest('button');if(!button)return;button.disabled=true;try{
        if(button.hasAttribute('data-copy-registration')){const text=`# ︴📋୧˙∘˚. 𖥔 𝓕ɪᴄʜᴀ ᴅᴇ Iɴsᴄʀɪçãᴏ — Sᴛᴀʀ Pᴀʀᴋ!\n✦﹒Nome:\n↳ *${member.displayName||''}*\n\n✦﹒Nick no Brawl Stars:\n↳ *${member.gameNickname||'Não disponível na API'}*\n\n✦﹒Brawler Representante:\n↳ *${member.representedBrawlerName||'Não informado'}*\n\n✦﹒Troféus:\n↳ *${member.currentTrophies==null?'Não disponível':fmt(member.currentTrophies)}*\n\n✦﹒Cargo:\n↳ * *\n\n⭐ **Bem-vindo ao Star Park! Sua jornada começa aqui.**`;await spCopy(text);}
        else if(button.hasAttribute('data-copy-exit')){const text=`╭────── ⋆⋅☆⋅⋆ ──────╮\n👻 STAR PARK — 𝓡ᴇɢɪsᴛʀᴏ ᴅᴇ Sᴀɪ́ᴅᴀ\n╰────── ⋆⋅☆⋅⋆ ──────╯\n\n📢  *COMUNICADO DE SAÍDA*\n\n✦ . Brawler:  *${member.representedBrawlerName||'Não informado'}*\n\n✦ . Agradecemos pela participação e pelo tempo dedicado ao Star Park. Desejamos boa sorte em seus próximos caminhos! ⭐\n\n— **Fundação Starr Park**`;await spCopy(text);}
        else if(button.hasAttribute('data-set-representative')){const select=card.querySelector('[data-representative-select]');await safeApi(`/api/admin/members/${encodeURIComponent(member.id)}/representative-brawler`,{method:'POST',body:JSON.stringify({brawlerId:select.value})});await load();}
        else if(button.hasAttribute('data-member-sync')){await safeApi(`/api/admin/members/${encodeURIComponent(member.id)}/sync`,{method:'POST',body:'{}'});await load();}
        else if(button.hasAttribute('data-register-exit')){const reason=prompt('Justificativa interna para registrar a saída:')||'';if(reason.trim().length<5)throw new Error('Informe uma justificativa com pelo menos 5 caracteres.');if(!confirm('Registrar a saída? O membro será ocultado das listas normais e o aviso ficará no arquivo.'))return;await safeApi(`/api/admin/members/${encodeURIComponent(member.id)}/status`,{method:'POST',body:JSON.stringify({status:'LEFT',reason})});await load();await setupHiddenArchiveRefresh();}
        else if(button.hasAttribute('data-hide-member')){if(!confirm('Ocultar este membro das listas normais? O registro e o histórico serão preservados.'))return;await safeApi(`/api/admin/members/${encodeURIComponent(member.id)}/hide`,{method:'POST',body:'{}'});await load();await setupHiddenArchiveRefresh();}
      }catch(error){alert(error.message||'Não foi possível concluir a ação.');}finally{button.disabled=false;}
    });
    $('#spMonitorRefresh')?.addEventListener('click',load);window.addEventListener('starpark:auth-change',load);load();
  }
  async function setupHiddenArchiveRefresh(){
    const host=$('#spHiddenArchiveContent');if(!host)return;
    try{const data=await safeApi('/api/admin/hidden');const rows=[];
      for(const item of data.members||[])rows.push(`<article class="admin-row"><div class="admin-row-main"><b>${esc(item.displayName)} · ${esc(item.representedBrawlerName||'Brawler não informado')}</b><small>${esc(window.starParkStatusLabel?.(item.status)||item.status)} · oculto em ${esc(date(item.hiddenAt||item.statusUpdatedAt||item.joinedAt))} · ${esc(window.starParkTagLabel?.(item.playerTag)||'Tag não informada')}</small></div><div class="admin-row-actions"><button type="button" class="mini-action primary" data-restore-member="${esc(item.id)}">RESTAURAR</button><button type="button" class="mini-action danger" data-delete-member="${esc(item.id)}">EXCLUIR PERMANENTEMENTE</button></div></article>`);
      for(const item of data.applications||[])rows.push(`<article class="admin-row"><div class="admin-row-main"><b>Candidatura · ${esc(item.displayName)}</b><small>${esc(window.starParkStatusLabel?.(item.status)||item.status)} · arquivada em ${esc(date(item.archivedAt))} · ${esc(window.starParkTagLabel?.(item.playerTag)||'Tag não informada')}</small></div><div class="admin-row-actions"><button type="button" class="mini-action primary" data-restore-application="${esc(item.id)}">RESTAURAR</button><button type="button" class="mini-action danger" data-delete-application="${esc(item.id)}">EXCLUIR PERMANENTEMENTE</button></div></article>`);
      for(const item of data.exits||[])rows.push(`<article class="admin-row"><div class="admin-row-main"><b>Saída · ${esc(item.displayName||'Membro')}</b><small>${esc(item.representativeBrawlerName||'Brawler não informado')} · ${esc(date(item.at))}</small></div><div class="admin-row-actions"><button type="button" class="mini-action" data-copy-exit-archive="${esc(item.id)}">COPIAR AVISO</button><button type="button" class="mini-action danger" data-delete-exit="${esc(item.id)}">REMOVER REGISTRO</button></div></article>`);
      host.innerHTML=rows.join('')||'<div class="empty-box">A área de ocultos está vazia.</div>';
    }catch(error){host.textContent=error.message||'Não foi possível carregar os registros ocultos.';}
  }
  function setupHiddenArchive(){const host=$('#spHiddenArchiveContent');if(!host||host.dataset.ready==='1')return;host.dataset.ready='1';window.addEventListener('starpark:auth-change',setupHiddenArchiveRefresh);host.addEventListener('click',async event=>{const b=event.target.closest('button');if(!b)return;try{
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
    setupAdminMemberMonitoring();
    setupHiddenArchive();
    setupMemberTrophyChart();
    setupWorkspaceSwitch();
    setupAdminAnalytics();
    setupIdentityConsolidation();
    setupTagPreview();
    setupWhatsAppSuccess();
    setupMemberQueue();
    setupMemberExtras();
    setupGoals();
    setupMonitor();
    setupOnboarding();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
