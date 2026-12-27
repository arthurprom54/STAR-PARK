/* STAR PARK 7.2.0 ARENA REPLAY: menu, topo e ícones (sem tocar dados/serviços) */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* Ícones SVG próprios, um traço só, legíveis em 20px. Nada de glifo de fonte. */
  const P = {
    home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 5.4a3.2 3.2 0 0 1 0 5.9M17.8 15.4c1.6.7 2.5 2.2 2.8 4.6"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z"/>',
    trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5H4a3 3 0 0 0 3.2 4M17 5h3a3 3 0 0 1-3.2 4M12 14v3M8.5 20h7M10 17h4l.6 3H9.4z"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7.5 9h6M7.5 13h6"/>',
    join: '<circle cx="10" cy="8" r="3.4"/><path d="M4 20c.7-3.4 3-5.2 6-5.2 1.5 0 2.9.5 4 1.4M18.5 14v6M15.5 17h6"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    bolt: '<path d="M13 2.5L4.5 13.5H11L9.8 21.5 18.5 10H12z"/>',
    shield: '<path d="M12 3l7 2.5V11c0 4.8-3 8.2-7 10-4-1.8-7-5.2-7-10V5.5z"/><path d="M9 11.5l2.2 2.2L15.5 9.5"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    journal: '<path d="M5 4h13a1 1 0 0 1 1 1v15H6a1 1 0 0 1-1-1zM5 18a1 1 0 0 1 1-1h13M9 8h6M9 11.5h4"/>',
    swords: '<path d="M5 4l11 11M19 4L8 15M5 4H3.5M5 4v1.5M19 4h1.5M19 4v1.5M14.5 15.5L19 20M9.5 15.5L5 20M13 20h6M5 20h6"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
    flag: '<path d="M5 21V4M5 4.5c4-2.2 7 2 12 0v8c-5 2-8-2.2-12 0"/>',
    inbox: '<path d="M4 5h16v11h-5l-1.6 2.4a2 2 0 0 1-2.8 0L9 16H4zM4 16l2.5-6h11L20 16"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
    activity: '<path d="M3 12h4l2.5-6 4 11 2.5-5H21"/>',
    clubs: '<circle cx="7" cy="9" r="3"/><circle cx="17" cy="9" r="3"/><path d="M2.5 20c.5-3 2.3-4.6 4.5-4.6s4 1.6 4.5 4.6M12.5 20c.5-3 2.3-4.6 4.5-4.6s4 1.6 4.5 4.6"/>',
    key: '<circle cx="8" cy="14" r="4.5"/><path d="M11.2 10.8L20 2M16.5 5.5l3 3M13.8 8.2l2.4 2.4"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    plug: '<path d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0zM12 16.5V21"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'
  };
  const ICON_BY_PAGE = {
    home: 'home', directory: 'users', brawlers: 'star', rankings: 'trophy',
    statistics: 'chart', events: 'calendar', announcements: 'news', recruit: 'join',
    journal: 'journal', compare: 'swords',
    'member-home': 'grid', 'member-profile': 'user', 'member-trophies': 'bolt',
    'member-events': 'calendar', 'member-news': 'news', 'member-privacy': 'shield',
    'member-season': 'target', 'member-representative': 'star', 'member-journal': 'journal',
    'admin-home': 'grid', 'admin-people': 'users', 'admin-applications': 'inbox', 'admin-members': 'users',
    'admin-monitor': 'activity', 'admin-clubs': 'clubs', 'admin-member-accounts': 'key',
    'admin-brawlers': 'star', 'admin-events': 'calendar', 'admin-announcements': 'news',
    'admin-messages': 'mail', 'admin-team': 'flag', 'admin-audit': 'list',
    'admin-privacy': 'shield', 'admin-api': 'plug', 'admin-settings': 'gear',
    'admin-journal': 'journal', 'admin-captain': 'flag'
  };
  const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name] || P.star}</svg>`;

  function paintIcons() {
    $$('.nav-item').forEach(item => {
      const page = item.dataset.page || item.dataset.spRoute;
      let slot = item.querySelector(':scope > .nav-icon');
      if (!slot) {
        slot = item.querySelector(':scope > span');
        if (!slot) { slot = document.createElement('span'); item.prepend(slot); }
        slot.className = 'nav-icon';
      }
      const wanted = svg(ICON_BY_PAGE[page] || 'star');
      if (slot.dataset.icon !== page) { slot.innerHTML = wanted; slot.dataset.icon = page; }
      slot.setAttribute('aria-hidden', 'true');
    });
    $$('[data-workspace-icon]').forEach(slot => {
      const id = slot.dataset.workspaceIcon;
      const name = id === 'public' ? 'eye' : id === 'member' ? 'user' : 'gear';
      if (slot.dataset.icon !== name) { slot.innerHTML = svg(name); slot.dataset.icon = name; }
    });
  }

  /* ---------- Menu: uma rolagem só, abre no topo, fecha de todo jeito ---------- */
  const sidebar = $('#sidebar'), scrim = $('#mobileScrim'), toggle = $('#menuToggle'),
    closeBtn = $('#sidebarClose'), scroller = $('#sidebarScroll'), more = $('#sidebarMore');
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;
  let lastFocus = null;

  function updateMore() {
    if (!scroller || !more) return;
    const hasMore = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 24;
    more.classList.toggle('is-visible', hasMore);
    scroller.classList.toggle('has-more', hasMore);
  }
  function syncMenuState() {
    if (!sidebar || !toggle) return;
    const open = sidebar.classList.contains('open');
    const visible = isMobile() ? open : !document.body.classList.contains('sidebar-collapsed');
    toggle.setAttribute('aria-expanded', String(visible));
    toggle.setAttribute('aria-label', visible ? 'Fechar menu' : 'Abrir menu');
    /* fechado não recebe foco: inert tira itens da tabulação e da leitura */
    if ('inert' in sidebar) sidebar.inert = !visible;
    sidebar.setAttribute('aria-hidden', String(!visible));
    document.body.classList.toggle('menu-open', isMobile() && open);
    updateMore();
  }
  function openMenu(options = {}) {
    if (!sidebar) return;
    lastFocus = document.activeElement;
    if (isMobile()) { sidebar.classList.add('open'); scrim?.classList.add('show'); }
    else document.body.classList.remove('sidebar-collapsed');
    if (!options.keepScroll && scroller) scroller.scrollTop = 0; /* abre sempre no topo */
    syncMenuState();
    if (isMobile() && !options.keepScroll) closeBtn?.focus({ preventScroll: true });
  }
  function closeMenu(options = {}) {
    if (!sidebar) return;
    if (isMobile()) { sidebar.classList.remove('open'); scrim?.classList.remove('show'); }
    else if (options.collapseDesktop) document.body.classList.add('sidebar-collapsed');
    syncMenuState();
    if (options.restoreFocus && lastFocus?.focus) lastFocus.focus({ preventScroll: true });
  }
  function toggleMenu() {
    const visible = isMobile() ? sidebar?.classList.contains('open')
      : !document.body.classList.contains('sidebar-collapsed');
    if (visible) closeMenu({ collapseDesktop: true, restoreFocus: true });
    else openMenu();
  }
  window.starParkOpenMenu = openMenu;
  window.starParkCloseMenu = () => closeMenu();
  window.starParkToggleMenu = toggleMenu;

  closeBtn?.addEventListener('click', () => closeMenu({ collapseDesktop: true, restoreFocus: true }));
  scrim?.addEventListener('click', () => closeMenu({ restoreFocus: true }));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (isMobile() && sidebar?.classList.contains('open')) closeMenu({ restoreFocus: true });
  });
  /* tocar fora fecha (celular); tocar dentro, inclusive aba PÚBLICO, não fecha */
  document.addEventListener('pointerdown', event => {
    if (!isMobile() || !sidebar?.classList.contains('open')) return;
    if (sidebar.contains(event.target) || toggle?.contains(event.target)) return;
    closeMenu();
  }, true);
  /* item do menu fecha; aba de área (PÚBLICO/MEMBRO/ADMIN) não fecha */
  sidebar?.addEventListener('click', event => {
    if (event.target.closest('[data-sp-workspace]')) return;
    if (event.target.closest('.nav-item') && isMobile()) closeMenu();
  });
  scroller?.addEventListener('scroll', updateMore, { passive: true });
  window.addEventListener('resize', syncMenuState);
  window.addEventListener('starpark:auth-change', () => { paintIcons(); updateMore(); });
  window.addEventListener('starpark:nav-icons', paintIcons);

  /* ---------- Hash antigo do Mapa vivo cai em Brawlers ---------- */
  function redirectOldHash() {
    if (['#arena-map', '#mapa-vivo', '#mapa-vivo-da-arena', '#mapa'].includes(location.hash)) {
      history.replaceState({}, '', location.pathname + location.search + '#brawlers');
      $('[data-page="brawlers"]')?.click();
    }
  }
  window.addEventListener('hashchange', redirectOldHash);

  /* itens criados depois (Jornal, Duelo, áreas) ganham ícone e estado certos */
  const observer = new MutationObserver(() => { paintIcons(); updateMore(); });
  if (sidebar) observer.observe(sidebar, { childList: true, subtree: true });

  /* busca global vira filha direta do topo: desktop na mesma linha,
     celular em linha propria alinhada, sem desalinhar menu/caminho/API/ENTRAR */
  function placeSearch() {
    const wrap = $('.sp7-search-wrap'), bar = $('.topbar'), right = $('.topbar-right');
    if (wrap && bar && right && wrap.parentElement !== bar) bar.insertBefore(wrap, right);
  }
  placeSearch();
  if (!$('.topbar > .sp7-search-wrap')) {
    const searchObserver = new MutationObserver(() => {
      placeSearch();
      if ($('.topbar > .sp7-search-wrap')) searchObserver.disconnect();
    });
    searchObserver.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => searchObserver.disconnect(), 8000);
  }

  /* busca dos seletores do Duelo compara com respiro, sem rajada de consultas */
  let duelTimer = null;
  document.addEventListener('input', event => {
    if (!['sp7-compare-search-a', 'sp7-compare-search-b'].includes(event.target.id)) return;
    clearTimeout(duelTimer);
    duelTimer = setTimeout(() => $('#sp7-compare-go')?.click(), 650);
  });

  paintIcons();
  syncMenuState();
  redirectOldHash();
  requestAnimationFrame(updateMore);
})();
