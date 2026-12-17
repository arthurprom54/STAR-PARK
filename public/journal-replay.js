/* STAR PARK — ARENA REPLAY (7.1.0, frente B)
   Retrospectiva semanal/pessoal em cenas 9:16. Sem bibliotecas externas.
   API: window.StarParkJournalReplay = { mount, mountEditor, destroy }
   Todo dado vindo da issue é escapado antes de entrar no DOM. */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ utils */
  var ACCENTS = {
    yellow: '#ffc91f', amarelo: '#ffc91f', gold: '#ffc91f', dourado: '#ffc91f',
    orange: '#ff7a1a', laranja: '#ff7a1a',
    purple: '#7c3aed', roxo: '#7c3aed', violet: '#7c3aed', violeta: '#7c3aed',
    green: '#12b76a', verde: '#12b76a',
    blue: '#19a7e0', azul: '#19a7e0', ice: '#7fd8f7', gelo: '#7fd8f7',
    pink: '#ff4d8d', rosa: '#ff4d8d',
    red: '#f04438', vermelho: '#f04438'
  };
  var ACCENT_CYCLE = ['#ffc91f', '#19a7e0', '#ff7a1a', '#7c3aed', '#12b76a', '#ff4d8d'];
  var NAVY = '#0a1f3d';

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function str(v, fallback) {
    var s = v == null ? '' : String(v).trim();
    return s || (fallback || '');
  }
  function coverageText(value) { if (!value) return ''; if (typeof value === 'string') return value; return value.label || ((value.numerator != null && value.denominator != null) ? (value.numerator + ' de ' + value.denominator + (value.percent != null ? ' (' + value.percent + '%)' : '')) : ''); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clone(v) {
    try { return structuredClone(v); } catch (e) { /* fallthrough */ }
    try { return JSON.parse(JSON.stringify(v == null ? null : v)); } catch (e) { return null; }
  }
  /* Só http(s), caminho relativo do próprio site ou data:image. O resto some. */
  function safeUrl(v) {
    var s = str(v);
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);/i.test(s)) return s;
    if (/^(\/|\.\/|\.\.\/)[^\s"'<>]*$/.test(s) && !/^\/\//.test(s)) return s;
    if (/^[\w][\w\-./]*\.(png|jpe?g|webp|gif|svg)$/i.test(s)) return s;
    return '';
  }
  function accentOf(ch, i) {
    var a = str(ch && ch.accent).toLowerCase();
    if (ACCENTS[a]) return ACCENTS[a];
    if (/^#[0-9a-f]{6}$/i.test(a)) return a;
    if (/^#[0-9a-f]{3}$/i.test(a)) return '#' + a[1] + a[1] + a[2] + a[2] + a[3] + a[3];
    return ACCENT_CYCLE[i % ACCENT_CYCLE.length];
  }
  /* Texto legível sobre a cor de destaque (AA para texto grande/negrito). */
  function inkOn(hex) {
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    var lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum > 0.52 ? NAVY : '#ffffff';
  }
  function fmtNum(n, decimals) {
    try {
      return Number(n).toLocaleString('pt-BR', {
        minimumFractionDigits: decimals || 0, maximumFractionDigits: decimals || 0
      });
    } catch (e) { return String(n); }
  }
  /* Extrai número de valores como 1240, "+1.240", "12,5 mil", "98%". */
  function parseValue(v) {
    if (typeof v === 'number' && isFinite(v)) return { num: v, prefix: '', suffix: '', decimals: 0, raw: fmtNum(v) };
    var s = str(v);
    var m = s.match(/^([^\d\-+]*)([+-]?[\d.,]+)(.*)$/);
    if (!m) return { num: null, prefix: '', suffix: '', decimals: 0, raw: s };
    var body = m[2], decimals = 0, num;
    if (/,\d{1,2}$/.test(body)) { decimals = body.split(',')[1].length; num = parseFloat(body.replace(/\./g, '').replace(',', '.')); }
    else num = parseFloat(body.replace(/\./g, ''));
    if (!isFinite(num)) return { num: null, prefix: '', suffix: '', decimals: 0, raw: s };
    return { num: num, prefix: m[1], suffix: m[3], decimals: decimals, raw: s };
  }
  function fmtDate(v) {
    var s = str(v);
    if (!s) return '';
    var d = new Date(s.length <= 10 ? s + 'T12:00:00' : s);
    if (isNaN(d.getTime())) return s;
    try { return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', ''); }
    catch (e) { return s; }
  }
  function periodLabel(issue) {
    var a = fmtDate(issue.periodStart), b = fmtDate(issue.periodEnd);
    if (a && b) return a + ' a ' + b;
    return a || b || str(issue.periodLabel || issue.period);
  }
  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function noDash(s) {
    return String(s == null ? '' : s).replace(/\s*[—–]\s*/g, ', ').replace(/,\s*,/g, ',');
  }

  /* ------------------------------------------------- música da edição (YouTube)
     Tocador oficial incorporado (youtube-nocookie), visível, mínimo 200x200.
     Nada é baixado ou extraído; sem player invisível e sem autoplay escondido:
     a música só começa depois do gesto de abrir a retrospectiva (ou do botão
     de testar, no editor). Controles próprios falam com o player oficial por
     postMessage (IFrame API), sem script externo. */
  var YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  var YT_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
    'youtube-nocookie.com', 'www.youtube-nocookie.com'];
  var YT_SHORT_HOSTS = ['youtu.be', 'www.youtu.be'];
  var SOUNDTRACK_ERROR = 'Link do YouTube inválido. Cole um link de youtube.com, youtu.be, music.youtube.com, Shorts, live ou embed, com um vídeo válido.';

  function ytStartParam(v) {
    var raw = str(v).toLowerCase();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) return Number(raw);
    var m = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (!m || (!m[1] && !m[2] && !m[3])) return null;
    return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  }
  /* Aceita watch, youtu.be, music, shorts, embed e live. Outro domínio, não. */
  function parseYouTubeLink(value) {
    var raw = str(value);
    if (!raw || raw.length > 500 || /\s/.test(raw)) return null;
    if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(raw)) raw = 'https://' + raw;
    var url;
    try { url = new URL(raw); } catch (e) { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    if (url.port && url.port !== '80' && url.port !== '443') return null;
    var host = url.hostname.toLowerCase();
    var parts = url.pathname.split('/').filter(Boolean);
    var id = null;
    if (YT_SHORT_HOSTS.indexOf(host) >= 0) {
      if (parts.length !== 1) return null;
      id = parts[0];
    } else if (YT_HOSTS.indexOf(host) >= 0) {
      if (parts.length === 1 && parts[0] === 'watch') id = url.searchParams.get('v');
      else if (parts.length === 2 && ['shorts', 'embed', 'live', 'v'].indexOf(parts[0]) >= 0) id = parts[1];
      else return null;
    } else return null;
    try { id = decodeURIComponent(String(id || '')); } catch (e) { return null; }
    if (!YT_ID_RE.test(id)) return null;
    return {
      videoId: id,
      startSeconds: ytStartParam(url.searchParams.get('t') || url.searchParams.get('start'))
    };
  }
  function soundtrackNum(v) {
    if (v == null || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : NaN;
  }
  /* Mesma validação do servidor (que revalida tudo ao salvar). */
  function parseSoundtrackInput(input) {
    if (input == null || input === '') return { soundtrack: null, error: '' };
    var source = typeof input === 'string' ? { url: input } : input;
    if (!isObj(source)) return { soundtrack: null, error: SOUNDTRACK_ERROR };
    var rawUrl = str(source.url || source.link);
    var rawId = str(source.videoId);
    if (!rawUrl && !rawId) return { soundtrack: null, error: '' };
    var parsed = rawUrl ? parseYouTubeLink(rawUrl) : null;
    var videoId = parsed ? parsed.videoId : (YT_ID_RE.test(rawId) ? rawId : null);
    if (!videoId || (rawId && rawId !== videoId)) return { soundtrack: null, error: SOUNDTRACK_ERROR };
    var startRaw = soundtrackNum(source.startSeconds != null ? source.startSeconds : source.start);
    var startSeconds = startRaw == null ? ((parsed && parsed.startSeconds) || 0) : startRaw;
    if (!Number.isInteger(startSeconds) || startSeconds < 0 || startSeconds > 86400) {
      return { soundtrack: null, error: 'O início da música precisa ser um número de segundos entre 0 e 86400.' };
    }
    var endRaw = soundtrackNum(source.endSeconds != null ? source.endSeconds : source.end);
    var endSeconds = (endRaw == null || endRaw === 0) ? null : endRaw;
    if (endSeconds != null && (!Number.isInteger(endSeconds) || endSeconds <= startSeconds || endSeconds > 86400)) {
      return { soundtrack: null, error: 'O fim da música precisa ser maior que o início, em segundos, ou ficar vazio.' };
    }
    var volumeRaw = soundtrackNum(source.volume);
    var volume = volumeRaw == null ? 70 : volumeRaw;
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
      return { soundtrack: null, error: 'O volume da música precisa ficar entre 0 e 100.' };
    }
    return {
      soundtrack: {
        videoId: videoId,
        url: 'https://www.youtube.com/watch?v=' + videoId,
        title: str(source.title).slice(0, 120) || 'Música da edição',
        startSeconds: startSeconds,
        endSeconds: endSeconds,
        volume: volume,
        loop: source.loop === true || source.loop === 'true' || source.loop === 1 || source.loop === '1'
      },
      error: ''
    };
  }
  function normSoundtrack(value) { return parseSoundtrackInput(value).soundtrack; }
  function soundtrackOf(issue) {
    if (!isObj(issue)) return null;
    return normSoundtrack(issue.soundtrack) ||
      normSoundtrack(isObj(issue.editorial) ? issue.editorial.soundtrack : null);
  }
  function youtubeEmbedUrl(st, autoplay) {
    var params = [
      'enablejsapi=1', 'rel=0', 'playsinline=1', 'controls=1', 'iv_load_policy=3',
      'autoplay=' + (autoplay ? '1' : '0')
    ];
    if (st.startSeconds > 0) params.push('start=' + st.startSeconds);
    if (st.endSeconds != null) params.push('end=' + st.endSeconds);
    if (st.loop && st.endSeconds == null) params.push('loop=1', 'playlist=' + st.videoId);
    try {
      if (/^https?:$/.test(window.location.protocol)) {
        params.push('origin=' + encodeURIComponent(window.location.origin));
      }
    } catch (e) { /* sem origin, o player oficial continua funcionando */ }
    return 'https://www.youtube-nocookie.com/embed/' + st.videoId + '?' + params.join('&');
  }

  var soundtrackSeq = 0;
  /* Monta o cantinho da trilha dentro de hostEl. opts: { autoplay, note }.
     Se o YouTube falhar ou bloquear, mostra aviso bonito e quem chamou segue. */
  function mountSoundtrackPlayer(hostEl, soundtrack, opts) {
    opts = isObj(opts) ? opts : {};
    var st = normSoundtrack(soundtrack);
    if (!hostEl || !st) return null;
    var uid = 'sp-yt-' + (++soundtrackSeq);
    hostEl.innerHTML =
      '<div class="ar-soundtrack" data-ar-soundtrack>' +
      '<p class="ar-soundtrack-head"><span class="ar-soundtrack-note" aria-hidden="true">♪</span>' +
      '<span class="ar-soundtrack-titles"><b>Trilha da arena</b>' +
      '<small>' + esc(st.title) + '</small>' +
      (opts.note ? '<small class="ar-soundtrack-from">' + esc(opts.note) + '</small>' : '') +
      '</span></p>' +
      '<div class="ar-soundtrack-frame">' +
      '<iframe id="' + uid + '" title="Tocador do YouTube: ' + esc(st.title) + '"' +
      ' src="' + esc(youtubeEmbedUrl(st, !!opts.autoplay)) + '"' +
      ' width="200" height="200" loading="eager" fetchpriority="high" referrerpolicy="strict-origin-when-cross-origin"' +
      ' allow="autoplay; encrypted-media" allowfullscreen></iframe></div>' +
      '<div class="ar-soundtrack-controls">' +
       '<button type="button" class="ar-soundtrack-btn" data-st-toggle aria-pressed="false">' + (opts.autoplay ? 'Carregando…' : 'Tocar') + '</button>' +
      '<button type="button" class="ar-soundtrack-btn" data-st-mute aria-pressed="false">Silenciar</button>' +
      '<label class="ar-soundtrack-volume"><span>Volume</span>' +
      '<input type="range" min="0" max="100" step="1" value="' + st.volume + '" data-st-volume' +
      ' aria-label="Volume da música"></label></div>' +
      '<p class="ar-soundtrack-status" role="status" aria-live="polite" data-st-status>' +
      (opts.autoplay ? 'Abrindo o tocador oficial do YouTube. Se o som não começar, toque em Tocar.' : 'Toque em Tocar para ouvir o teste.') + '</p>' +
      '<p class="ar-soundtrack-fallback" data-st-fallback hidden>' +
      'A música ainda não começou. Toque em Tocar no tocador acima; se continuar sem som, o YouTube pode ter bloqueado esta incorporação. ' +
      'O Jornal continua normal, sem travar. ' +
      '<a href="' + esc(st.url) + '" target="_blank" rel="noopener noreferrer">Abrir no YouTube</a></p>' +
      '</div>';
    var frame = hostEl.querySelector('iframe');
    var toggleBtn = hostEl.querySelector('[data-st-toggle]');
    var muteBtn = hostEl.querySelector('[data-st-mute]');
    var volumeInput = hostEl.querySelector('[data-st-volume]');
    var statusEl = hostEl.querySelector('[data-st-status]');
    var fallbackEl = hostEl.querySelector('[data-st-fallback]');
    var destroyed = false, ready = false, playing = false, ended = false, muted = false;
    var heardFromPlayer = false;
    var pendingPlay = !!opts.autoplay;
    function command(func, args) {
      if (destroyed || !frame.contentWindow) return;
      try {
        frame.contentWindow.postMessage(JSON.stringify({
          event: 'command', func: func, args: args || [], id: uid
        }), 'https://www.youtube-nocookie.com');
      } catch (e) { /* player bloqueado: o aviso cuida disso */ }
    }
    function setStatus(msg) { if (statusEl) statusEl.textContent = msg; }
    function paintToggle() {
      toggleBtn.textContent = ended ? 'Tocar de novo' : (playing ? 'Pausar' : 'Tocar');
      toggleBtn.setAttribute('aria-pressed', String(!playing && !ended));
    }
    function showFallback() {
      if (destroyed) return;
      fallbackEl.hidden = false;
      setStatus('A retrospectiva continua. Toque em Tocar para tentar a música de novo.');
    }
    function onMessage(ev) {
      if (destroyed) return;
      if (ev.origin !== 'https://www.youtube-nocookie.com' && ev.origin !== 'https://www.youtube.com') return;
      if (ev.source !== frame.contentWindow) return;
      var data = ev.data;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return; } }
      if (!isObj(data)) return;
      heardFromPlayer = true;
      if (data.event === 'onReady' || data.event === 'initialDelivery') {
        if (!ready) {
          ready = true;
          command('setVolume', [st.volume]);
          if (pendingPlay) command('playVideo');
        }
      } else if (data.event === 'onStateChange') {
        var stateCode = Number(data.info);
        if (stateCode === 1) { playing = true; ended = false; fallbackEl.hidden = true; setStatus('Tocando: ' + st.title); }
        else if (stateCode === 2) { playing = false; pendingPlay = false; setStatus('Música pausada. Toque em Tocar para continuar.'); }
        else if (stateCode === 3) { setStatus('Carregando a música…'); }
        else if (stateCode === -1 && pendingPlay) { setStatus('Tocador pronto. Se o som não começar, toque em Tocar.'); }
        else if (stateCode === 0) {
          playing = false;
          if (st.loop) { command('seekTo', [st.startSeconds, true]); command('playVideo'); }
          else { ended = true; setStatus('A música terminou.'); }
        }
        paintToggle();
      } else if (data.event === 'onError') {
        playing = false; paintToggle(); showFallback();
      }
    }
    window.addEventListener('message', onMessage);
    frame.addEventListener('load', function () {
      try {
        frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: uid }),
          'https://www.youtube-nocookie.com');
      } catch (e) { /* idem */ }
    });
    frame.addEventListener('error', showFallback);
    /* Sem resposta do player em 9s, avisa sem esconder o tocador oficial. */
    var watchdog = setTimeout(function () { if (!playing) { pendingPlay = false; paintToggle(); showFallback(); } }, 6000);
    toggleBtn.addEventListener('click', function () {
      if (ended) { ended = false; pendingPlay = true; command('seekTo', [st.startSeconds, true]); command('playVideo'); }
      else if (playing) { pendingPlay = false; command('pauseVideo'); playing = false; setStatus('Música pausada. Toque em Tocar para continuar.'); }
      else { pendingPlay = true; command('playVideo'); setStatus(ready ? 'Começando a música…' : 'Carregando o tocador. A música começa assim que ele responder.'); }
      paintToggle();
    });
    muteBtn.addEventListener('click', function () {
      muted = !muted;
      command(muted ? 'mute' : 'unMute');
      muteBtn.textContent = muted ? 'Ativar som' : 'Silenciar';
      muteBtn.setAttribute('aria-pressed', String(muted));
    });
    volumeInput.addEventListener('input', function () {
      var v = Math.max(0, Math.min(100, Number(volumeInput.value) || 0));
      command('setVolume', [v]);
      if (v > 0 && muted) { muted = false; command('unMute'); muteBtn.textContent = 'Silenciar'; muteBtn.setAttribute('aria-pressed', 'false'); }
    });
    paintToggle();
    if (!opts.autoplay) { playing = false; paintToggle(); }
    return {
      soundtrack: st,
      pause: function () { command('pauseVideo'); playing = false; paintToggle(); },
      destroy: function () {
        destroyed = true;
        clearTimeout(watchdog);
        window.removeEventListener('message', onMessage);
        command('pauseVideo');
        hostEl.innerHTML = '';
      }
    };
  }

  /* ------------------------------------------------- origem para o botão sair
     Guarda de onde a pessoa abriu o Jornal (tela ativa ao tocar em Abrir),
     para sair voltar para lá, e não sempre para o início. */
  var JOURNAL_ORIGIN_KEY = 'sp7-journal-origin';
  function journalOriginStore() {
    try { return window.sessionStorage; } catch (e) { return null; }
  }
  function rememberJournalOrigin(page) {
    var name = str(page).replace(/^page-/, '');
    if (!name || name === 'journal' || name === 'member-journal') return;
    var store = journalOriginStore();
    if (store) { try { store.setItem(JOURNAL_ORIGIN_KEY, name); } catch (e) { /* sem storage, usa o padrão */ } }
  }
  function readJournalOrigin() {
    var store = journalOriginStore();
    var name = '';
    if (store) { try { name = str(store.getItem(JOURNAL_ORIGIN_KEY)); } catch (e) { name = ''; } }
    return /^[a-z0-9-]+$/.test(name) && name !== 'journal' && name !== 'member-journal' ? name : '';
  }
  var originWatcherInstalled = false;
  function installJournalOriginWatcher() {
    if (originWatcherInstalled || typeof document === 'undefined') return;
    originWatcherInstalled = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-sp-route],[data-page]') : null;
      if (!t) return;
      var target = t.getAttribute('data-sp-route') || t.getAttribute('data-page') || '';
      if (target === 'journal' || target === 'member-journal') {
        var active = document.querySelector('.page.active');
        if (active && active.id) rememberJournalOrigin(active.id);
      } else if (target) {
        rememberJournalOrigin(target);
      }
    }, true);
  }
  installJournalOriginWatcher();

  /* ------------------------------------------------------------- normalizar */
  function slugOf(value) {
    return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  /* Cadeia de arte única: corpo inteiro, retrato sem borda, retrato com
     borda, retrato real do catálogo pelo nome e emoji por último. Snapshot
     congelado com corpo inteiro quebrado cai para o retrato, nunca vazio. */
  var ART_POSE_ORDER = {
    model: ['modelImageUrl'], // full-body comprovado
    portrait: ['imageUrl2', 'hub', 'imageUrl', 'modelImageUrl', 'imageUrl3'],
    bordered: ['imageUrl', 'imageUrl3', 'imageUrl2', 'hub', 'modelImageUrl'],
    icon: ['imageUrl3', 'imageUrl', 'imageUrl2', 'hub', 'modelImageUrl']
  };
  function artCandidates(b, pose) {
    if (!b) return [];
    /* Só monta retrato pelo catálogo quando há chave explícita de Brawler.
       Nome de membro (ex.: Isa) não é chave: tentar isa.webp apagava o
       representante correto e deixava o spotlight vazio. A pose muda a
       ordem das fontes reais; fallback continua existindo se uma falhar. */
    var key = slugOf(b.key || '');
    var hub = key ? 'https://cdn.brawlhub.gg/assets/brawler-portraits/' + key + '.webp' : '';
    var sources = {
      modelImageUrl: b.modelImageUrl, imageUrl2: b.imageUrl2,
      imageUrl: b.imageUrl, hub: hub, imageUrl3: b.imageUrl3
    };
    var order = ART_POSE_ORDER[pose] || ART_POSE_ORDER.model;
    var list = order.map(function (field) { return sources[field]; })
      .map(safeUrl).filter(Boolean);
    return list.filter(function (url, i) { return list.indexOf(url) === i; });
  }
  var FULL_BODY_RE = /^https:\/\/cdn\.brawlify\.com\/brawlers\/model\/\d+\.png$/i;
  function hasValidatedFullBody(b) { return !!(b && FULL_BODY_RE.test(str(b.modelImageUrl))); }
  function artDecision(b) {
    if (!b || !b.name) return { kind: 'none', brawler: null, label: 'Sem arte de cena' };
    if (hasValidatedFullBody(b)) return { kind: 'full-body', brawler: b, label: b.name + ': corpo inteiro validado' };
    return { kind: 'medallion', brawler: b, label: b.name + ': medalhão (sem corpo inteiro validado)' };
  }
  function medallionHtml(b, cls) {
    if (!b) return '';
    var img = imgHtml(artCandidates(b, 'portrait'), b.name ? 'Retrato de ' + b.name : 'Brawler', 'ar-medallion-img');
    return '<figure class="ar-medallion ' + esc(cls || '') + '" data-art-kind="medallion" data-art-brawler="' + esc(b.name || '') + '" aria-label="' + esc(b.name || 'Brawler') + ', medalhão">' +
      '<span class="ar-medallion-ring">' + (img || '<span class="ar-medallion-star" aria-hidden="true">★</span>') + '</span>' +
      '<figcaption>' + esc(b.name || '') + '<small>medalhão</small></figcaption></figure>';
  }
  function defaultArt(ch, i) {
    return {
      pose: 'model', // 7.5.5: cena grande nunca usa ícone/retrato/borda
      placement: /cover|spotlight|final/.test(ch.type) ? 'center' : (i % 2 ? 'left' : 'right'),
      reason: ''
    };
  }
  function normBrawler(b) {
    if (!b) return null;
    if (typeof b === 'string') return { name: b, key: slugOf(b), imageUrl: '', imageUrl2: '', imageUrl3: '', modelImageUrl: '' };
    if (!isObj(b)) return null;
    return {
      name: str(b.name || b.title),
      key: slugOf(b.key || b.name || b.title),
      imageUrl: safeUrl(b.imageUrl || b.iconUrl || b.avatarUrl),
      imageUrl2: safeUrl(b.imageUrl2),
      imageUrl3: safeUrl(b.imageUrl3),
      modelImageUrl: safeUrl(b.modelImageUrl || b.modelUrl || b.fullImageUrl)
    };
  }
  function normItem(it) {
    if (it == null) return null;
    if (typeof it !== 'object') return { name: String(it), value: '', detail: '', imageUrl: '', modelImageUrl: '', rank: '' };
    return {
      name: str(it.name || it.title || it.label),
      label: str(it.label),
      value: it.value == null ? '' : it.value,
      detail: str(it.detail || it.description || it.subtitle),
      key: slugOf(it.key || (it.brawler && it.brawler.key) || ''),
      imageUrl: safeUrl(it.imageUrl || it.iconUrl || it.avatarUrl || (it.brawler && (it.brawler.imageUrl || it.brawler.iconUrl))),
      imageUrl2: safeUrl(it.imageUrl2 || (it.brawler && it.brawler.imageUrl2)),
      imageUrl3: safeUrl(it.imageUrl3 || (it.brawler && it.brawler.imageUrl3)),
      modelImageUrl: safeUrl(it.modelImageUrl || it.modelUrl || it.fullImageUrl || (it.brawler && (it.brawler.modelImageUrl || it.brawler.modelUrl || it.brawler.fullImageUrl))),
      rank: it.rank == null ? '' : it.rank
    };
  }
  function normSeries(s) {
    return arr(s).map(function (p, i) {
      if (typeof p === 'number') return { label: String(i + 1), value: p };
      if (isObj(p)) {
        var v = typeof p.value === 'number' ? p.value : parseValue(p.value).num;
        return { label: str(p.label || p.date || p.day, String(i + 1)), value: v == null ? 0 : v };
      }
      return null;
    }).filter(Boolean);
  }
  function baseType(type, mode) {
    var t = str(type, 'generic').toLowerCase();
    if (t.indexOf('personal-') === 0) {
      var suffix = t.slice(9);
      var map = {
        cover: 'personal-cover', numbers: 'personal-number', 'house-numbers': 'house-numbers',
        growth: 'house-growth', spotlight: 'member-spotlight',
        'member-spotlight': 'member-spotlight', 'top-growth': 'top-growth',
        brawler: 'brawler-spotlight', 'brawler-spotlight': 'brawler-spotlight',
        brawlers: 'top-brawlers', 'top-brawlers': 'top-brawlers',
        mode: 'mode', battles: 'battles', movement: 'club-movement',
        'club-movement': 'club-movement', goal: 'goal', event: 'next-event',
        'next-event': 'next-event', final: 'final-card', 'final-card': 'final-card',
        'new-members': 'new-members'
      };
      return map[suffix] || 'generic';
    }
    var personalMap = { cover:'personal-cover', representative:'personal-representative', number:'personal-number', baseline:'personal-growth', 'best-climb':'personal-growth', 'brawler-number-one':'brawler-spotlight', mode:'mode', map:'personal-rhythm', rhythm:'personal-rhythm', collection:'personal-collection', arsenal:'personal-arsenal', position:'personal-position', personality:'personal-personality', 'next-milestone':'goal', 'final-card':'final-card' };
    if (mode === 'personal' && personalMap[t]) return personalMap[t];
    if (mode === 'personal' && t === 'cover') return 'personal-cover';
    return t;
  }
  function normChapter(ch, i, mode) {
    ch = isObj(ch) ? ch : {};
    var type = str(ch.type, 'generic').toLowerCase();
    return {
      id: str(ch.id, 'cap-' + (i + 1)),
      type: type,
      base: baseType(type, mode),
      personal: mode === 'personal' || type.indexOf('personal-') === 0,
      kicker: str(ch.kicker),
      title: str(ch.title, 'Capítulo ' + (i + 1)),
      value: ch.value == null ? '' : ch.value,
      unit: str(ch.unit),
      description: str(ch.description),
      accent: accentOf(ch, i),
      coverage: coverageText(ch.coverage),
      source: str(ch.source),
      items: arr(ch.items).map(normItem).filter(Boolean),
      brawler: normBrawler(ch.brawler),
      art: (function () {
        var fallback = defaultArt(ch, i);
        var art = isObj(ch.art) ? ch.art : {};
        return {
          pose: 'model',
          placement: /^(left|center|right)$/.test(art.placement || '') ? art.placement : fallback.placement,
          reason: str(art.reason)
        };
      })(),
      series: normSeries(ch.series),
      raw: ch
    };
  }
  function normIssue(issue, mode) {
    issue = isObj(issue) ? issue : {};
    var chapters = arr(issue.chapters)
      .filter(function (c) { return isObj(c) && c.enabled !== false && c.hidden !== true; })
      .map(function (c, i) { return normChapter(c, i, mode); });
    var title = str(issue.title, mode === 'personal' ? 'Seu Replay da Arena' : 'Arena Replay da Semana');
    if (!chapters.length) {
      chapters = [normChapter({
        id: 'capa', type: mode === 'personal' ? 'personal-cover' : 'cover',
        kicker: 'STAR PARK', title: title, description: str(issue.subtitle)
      }, 0, mode)];
    }
    var memberItem = chapters.length ? chapters[0].items.find(function (it) {
      return it.rawLabel === 'Membro' || it.label === 'Membro';
    }) : null;
    return {
      schemaVersion: issue.schemaVersion || 2,
      title: title,
      subtitle: str(issue.subtitle),
      periodStart: issue.periodStart, periodEnd: issue.periodEnd,
      period: periodLabel(issue),
      heroBrawler: normBrawler(issue.heroBrawler),
      memberName: str(issue.memberName || (issue.member && (issue.member.name || issue.member.displayName)) || (memberItem && memberItem.name)),
      chapters: chapters,
      soundtrack: soundtrackOf(issue),
      soundtrackNote: str(issue.soundtrackNote),
      receipt: issue.receipt,
      raw: issue
    };
  }
  function receiptLines(issue) {
    var lines = [];
    var r = issue.receipt;
    if (Array.isArray(r)) {
      r.forEach(function (l) {
        if (isObj(l)) lines.push({ label: str(l.label || l.name), value: str(l.value == null ? l.detail : l.value) });
        else if (l != null) lines.push({ label: '', value: String(l) });
      });
    } else if (isObj(r)) {
      arr(r.lines || r.items).forEach(function (l) {
        if (isObj(l)) lines.push({ label: str(l.label || l.name), value: str(l.value == null ? l.detail : l.value) });
        else if (l != null) lines.push({ label: '', value: String(l) });
      });
      if (r.coverage) lines.push({ label: 'Cobertura', value: coverageText(r.coverage) });
      if (r.source) lines.push({ label: 'Fonte', value: str(r.source) });
      if (r.generatedAt) lines.push({ label: 'Gerado em', value: fmtDate(r.generatedAt) });
      if (r.note || r.notes) lines.push({ label: 'Nota', value: str(r.note || r.notes) });
    } else if (typeof r === 'string' && r.trim()) {
      lines.push({ label: '', value: r.trim() });
    }
    issue.chapters.forEach(function (ch) {
      if (ch.source || ch.coverage) {
        lines.push({
          label: ch.title,
          value: [coverageText(ch.coverage), ch.source].filter(Boolean).join(' · ')
        });
      }
    });
    if (!lines.length) lines.push({ label: 'Período', value: issue.period || 'Sem período informado' });
    return lines;
  }

  /* ------------------------------------------------------- peças das cenas */
  function decor(seed) {
    var shapes = '';
    var kinds = ['ar-confetti--rect', 'ar-confetti--dot', 'ar-confetti--tri', 'ar-confetti--bar'];
    for (var i = 0; i < 14; i++) {
      var x = (seed * 37 + i * 61) % 96, y = (seed * 53 + i * 29) % 92;
      var rot = (seed * 17 + i * 43) % 160 - 80;
      shapes += '<i class="ar-confetti ' + kinds[i % 4] + '" style="left:' + x + '%;top:' + y +
        '%;--rot:' + rot + 'deg;--d:' + (i % 5) + '"></i>';
    }
    return '<div class="ar-decor" aria-hidden="true">' + shapes +
      '<i class="ar-speed"></i><i class="ar-halftone"></i>' +
      '<svg class="ar-star-decor" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 2 40 23 62 24 45 38 51 60 32 47 13 60 19 38 2 24 24 23Z"/></svg></div>';
  }
  function kickerHtml(ch, fallback) {
    var k = ch.kicker || fallback || '';
    return k ? '<p class="ar-kicker"><span>' + esc(k) + '</span></p>' : '';
  }
  function stampHtml(ch) {
    var bits = [coverageText(ch.coverage), ch.source].filter(Boolean);
    if (!bits.length) return '';
    return '<p class="ar-stamp">' + esc(bits.join(' · ')) + '</p>';
  }
  function valueHtml(ch, cls) {
    if (ch.value === '' || ch.value == null) return '';
    var p = parseValue(ch.value);
    var unit = ch.unit ? '<small class="ar-unit">' + esc(ch.unit) + '</small>' : '';
    if (p.num == null) return '<p class="ar-value ' + (cls || '') + '" data-ar-essential="value">' + esc(p.raw) + unit + '</p>';
    return '<p class="ar-value ' + (cls || '') + '" data-ar-essential="value"><span data-count="' + p.num +
      '" data-prefix="' + esc(p.prefix) + '" data-suffix="' + esc(p.suffix) +
      '" data-decimals="' + p.decimals + '">' + esc(p.raw) + '</span>' + unit + '</p>';
  }
  function imgHtml(url, alt, cls) {
    var list = Array.isArray(url) ? url.filter(Boolean) : (url ? [url] : []);
    if (!list.length) return '';
    var eager = false; var mainArt = /ar-hero-img|ar-card-img|ar-portrait-img|ar-rep-img/.test(cls);
    return '<img class="' + cls + '" ' + (mainArt ? 'data-src="' + esc(list[0]) + '" width="900" height="1100"' : 'src="' + esc(list[0]) + '" width="160" height="160"') +
      (list.length > 1 ? ' data-fallbacks="' + esc(JSON.stringify(list.slice(1))) + '"' : '') +
      ' alt="' + esc(alt) +
      '" loading="lazy" decoding="async" data-ar-img>';
  }
  function sceneBrawler(issue, ch) {
    var signature = /^(cover|personal-cover|representative|final-card)$/.test(ch.type || '');
    return ch.brawler || (signature ? issue.heroBrawler : null);
  }
  function heroImg(issue, ch, cls) {
    /* 7.5.6: nunca troca o Brawler da cena em silêncio. Corpo inteiro só
       com URL de modelo validada; sem isso, medalhão assumido do mesmo
       Brawler, sem retrato ampliado fingindo corpo inteiro. */
    var b = sceneBrawler(issue, ch);
    if (!b) return '';
    var decision = artDecision(b);
    if (decision.kind === 'medallion') return medallionHtml(b, 'ar-medallion--scene');
    var art = ch.art || defaultArt(ch, 0);
    var img = imgHtml([b.modelImageUrl], b.name ? 'Brawler ' + b.name : 'Brawler em destaque', cls || 'ar-hero-img');
    if (!img || cls === 'ar-rep-img') return img;
    var modifier = String(cls || 'ar-hero-img').split(/\s+/).filter(function (name) {
      return name.indexOf('ar-hero-img--') === 0;
    })[0] || '';
    return '<figure class="ar-art-box' + (modifier ? ' ar-art-box--' + modifier.slice(13) : '') +
      ' ar-art-box--pose-model ar-art-box--backdrop' + ' ar-art-box--' + art.placement +
      '" data-art-kind="full-body" data-art-brawler="' + esc(b.name || '') + '" data-art-pose="model"' +
      ' aria-hidden="true">' + img + '</figure>';
  }
  function itemValue(it) {
    if (it.value === '' || it.value == null) return '';
    var p = parseValue(it.value);
    return p.num == null ? esc(p.raw) : esc(p.prefix + fmtNum(p.num, p.decimals) + p.suffix);
  }
  function descHtml(ch, cls) {
    return ch.description ? '<p class="ar-desc ' + (cls || '') + '" data-ar-essential="description">' + esc(ch.description) + '</p>' : '';
  }
  function moreNote(ch, shown) {
    var extra = Math.max(0, (ch.items || []).length - shown);
    return extra ? '<p class="ar-more-note">+' + extra + ' no modo Texto</p>' : '';
  }
  function personalTag(ch) {
    return ch.personal ? '<span class="ar-personal-tag">Seu replay</span>' : '';
  }

  /* ------------------------------------------- composição própria por tipo */
  var SCENES = {
    'cover': function (issue, ch) {
      return '<div class="ar-cover-poster">' +
        '<p class="ar-cover-brand">STAR PARK <span>apresenta</span></p>' +
        kickerHtml(ch, issue.period ? 'Semana de ' + issue.period : 'Retrospectiva') +
        '<h2 class="ar-title ar-title--poster">' + esc(ch.title || issue.title) + '</h2>' +
        (issue.subtitle && ch.title !== issue.subtitle ? '<p class="ar-cover-sub">' + esc(issue.subtitle) + '</p>' : '') +
        (ch.description && ch.description !== issue.subtitle ? descHtml(ch) : '') +
        '<ul class="ar-cover-stats">' + ch.items.slice(1, 4).map(function (it) {
          return '<li><b>' + itemValue(it) + '</b><span>' + esc(it.label || it.name) + '</span></li>';
        }).join('') + '</ul>' +
        '<p class="ar-cover-cta"><span>Toque para entrar na arena</span></p>' +
        '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--cover') + personalTag(ch);
    },
    'house-numbers': function (issue, ch) {
      var tiles = ch.items.slice(0, 4).map(function (it, i) {
        return '<li class="ar-num-tile" style="--tilt:' + (i % 2 ? 1.6 : -1.6) + 'deg">' +
          '<b>' + itemValue(it) + '</b><span>' + esc(it.name) + '</span>' +
          (it.detail ? '<small>' + esc(it.detail) + '</small>' : '') + '</li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--numbers">' + kickerHtml(ch, 'A house em números') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--giant') +
        descHtml(ch) + (tiles ? '<ul class="ar-num-tiles">' + tiles + '</ul>' : '') + moreNote(ch,4) +
        stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--numbers') + personalTag(ch);
    },
    'house-growth': function (issue, ch) {
      var s = ch.series;
      var chart = '';
      if (s.length > 1) {
        var max = Math.max.apply(null, s.map(function (p) { return p.value; }).concat([1]));
        var min = Math.min.apply(null, s.map(function (p) { return p.value; }).concat([0]));
        var pts = s.map(function (p, i) {
          var x = 4 + (92 * i) / (s.length - 1);
          var y = 88 - (76 * (p.value - min)) / Math.max(1, max - min);
          return x.toFixed(1) + ',' + y.toFixed(1);
        }).join(' ');
        var last = s[s.length - 1];
        chart = '<div class="ar-track" data-ar-track>' +
          '<svg class="ar-track-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
          '<polyline class="ar-track-line" points="' + pts + '"/></svg>' +
          '<span class="ar-track-dot" data-ar-dot></span>' +
           '<p class="ar-track-readout" data-ar-readout><b>' + esc(last.label) + '</b><span>fim do período</span></p>' +
          '<label class="ar-scrub-label">Arraste para percorrer a semana' +
          '<input class="ar-scrub" type="range" min="0" max="' + (s.length - 1) + '" step="1" value="' + (s.length - 1) +
          '" data-ar-scrub aria-label="Percorrer a série de ' + esc(ch.title) + '"></label></div>';
      }
      return '<div class="ar-scene-body ar-body--growth">' + kickerHtml(ch, 'A pista da semana') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch) + chart +
        descHtml(ch) + stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--growth') + personalTag(ch);
    },
    'member-spotlight': function (issue, ch) {
      var it = ch.items[0] || {};
      var name = it.name || str(ch.raw && ch.raw.memberName);
      var rep = ch.brawler || issue.heroBrawler;
      var decision = artDecision(rep);
      var img = decision.kind === 'full-body'
        ? imgHtml([rep.modelImageUrl], rep.name ? 'Brawler ' + rep.name : 'Membro em destaque', 'ar-portrait-img')
        : medallionHtml(rep, 'ar-medallion--spotlight');
      return '<div class="ar-scene-body ar-body--spotlight">' + kickerHtml(ch, 'Holofote da arena') +
        '<div class="ar-portrait">' + img + '<span class="ar-portrait-fallback" aria-hidden="true">★</span>' +
        '<span class="ar-portrait-ring" aria-hidden="true"></span></div>' +
        '<div class="ar-reveal-zone">' +
        '<h2 class="ar-title ar-secret" data-ar-secret>' + esc(ch.title) + '</h2>' +
        (name ? '<p class="ar-spot-name ar-secret" data-ar-secret>' + esc(name) + '</p>' : '') +
        '<div class="ar-secret" data-ar-secret>' + valueHtml(ch) + descHtml(ch) + '</div>' +
        '<button type="button" class="ar-reveal-btn" data-ar-reveal>Toque para revelar</button>' +
        '</div>' + stampHtml(ch) + '</div>' + personalTag(ch);
    },
    'top-growth': function (issue, ch) {
      var items = ch.items.slice(0, 4);
      var max = Math.max.apply(null, items.map(function (it) {
        var n = parseValue(it.value).num; return n == null ? 0 : Math.abs(n);
      }).concat([1]));
      var lanes = items.map(function (it, i) {
        var n = parseValue(it.value).num;
        var w = n == null ? 30 : Math.max(12, Math.round((Math.abs(n) / max) * 100));
        return '<li class="ar-lane ar-lane--' + (i + 1) + '">' +
          '<span class="ar-lane-rank">' + esc(it.rank === '' ? i + 1 : it.rank) + '</span>' +
          imgHtml(artCandidates(it, 'portrait'), '', 'ar-lane-img') +
          '<span class="ar-lane-main"><span class="ar-lane-name">' + esc(it.name) + '</span>' +
          '<span class="ar-lane-bar"><i style="--w:' + w + '%"></i></span>' +
          (it.detail ? '<small>' + esc(it.detail) + '</small>' : '') + '</span>' +
          '<b class="ar-lane-value">' + itemValue(it) + '</b></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--race">' + kickerHtml(ch, 'Corrida da semana') +
         '<h2 class="ar-title">' + esc(ch.title) + '</h2>' +
        (lanes ? '<ol class="ar-lanes">' + lanes + '</ol>' : '') +
        descHtml(ch) + moreNote(ch,4) + stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--race') + personalTag(ch);
    },
    'brawler-spotlight': function (issue, ch) {
      var b = ch.brawler || normBrawler(ch.items[0] && { name: ch.items[0].name, key: ch.items[0].key, imageUrl: ch.items[0].imageUrl, imageUrl2: ch.items[0].imageUrl2, imageUrl3: ch.items[0].imageUrl3, modelImageUrl: ch.items[0].modelImageUrl }) || issue.heroBrawler;
      var img = !b ? '' : (artDecision(b).kind === 'full-body'
        ? imgHtml([b.modelImageUrl], b.name ? 'Brawler ' + b.name : 'Brawler em destaque', 'ar-card-img')
        : medallionHtml(b, 'ar-medallion--card'));
      return '<div class="ar-scene-body ar-body--brawler">' + kickerHtml(ch, 'Carta da semana') +
        '<div class="ar-collect-card">' +
        '<span class="ar-card-shine" aria-hidden="true"></span>' +
        img + '<span class="ar-portrait-fallback" aria-hidden="true">★</span>' +
        '<div class="ar-card-plate ar-secret" data-ar-secret>' +
        '<h2 class="ar-title ar-title--card">' + esc((b && b.name) || ch.title) + '</h2>' +
        valueHtml(ch, 'ar-value--card') + '</div></div>' +
        '<div class="ar-secret" data-ar-secret>' + descHtml(ch) + '</div>' +
        '<button type="button" class="ar-reveal-btn" data-ar-reveal>Virar a carta e revelar</button>' +
        stampHtml(ch) + '</div>' + personalTag(ch);
    },
    'top-brawlers': function (issue, ch) {
      var cards = ch.items.slice(0, 4).map(function (it, i) {
        var img = hasValidatedFullBody(it) ? imgHtml([it.modelImageUrl], it.name ? 'Brawler ' + it.name : 'Brawler', 'ar-flip-img') : medallionHtml(it, 'ar-medallion--flip');
        return '<li><button type="button" class="ar-flip" data-ar-flip aria-pressed="false" ' +
          'aria-label="Carta de ' + esc(it.name) + ': toque para virar">' +
          '<span class="ar-flip-inner">' +
          '<span class="ar-flip-face ar-flip-front">' +
          '<span class="ar-flip-rank">' + esc(it.rank === '' ? i + 1 : it.rank) + '</span>' +
          (img || '<span class="ar-flip-blank" aria-hidden="true">?</span>') +
          '<b class="ar-flip-name">' + esc(it.name) + '</b>' +
          (itemValue(it) ? '<span class="ar-flip-front-value">' + itemValue(it) + '</span>' : '') +
          '<span class="ar-flip-hint">toque para virar</span></span>' +
          '<span class="ar-flip-face ar-flip-back">' +
          '<span class="ar-flip-rank ar-flip-rank--back">' + esc(it.rank === '' ? i + 1 : it.rank) + '</span>' +
          (img ? imgHtml(artCandidates(it, 'portrait'), '', 'ar-flip-back-img') : '<span class="ar-flip-star" aria-hidden="true">★</span>') +
          '<b>' + esc(it.name) + '</b>' +
          (itemValue(it) ? '<span class="ar-flip-value">' + itemValue(it) + '</span>' : '') +
          '<small>' + esc(it.detail || (ch.personal ? 'Troféus na sua coleção' : 'Registros observados na semana')) + '</small>' +
          '</span></span></button></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--flips">' + kickerHtml(ch, 'Baralho da arena') +
         '<h2 class="ar-title">' + esc(ch.title) + '</h2>' +
        '<p class="ar-flips-intro">Quatro cartas em destaque. Toque em uma para abrir os detalhes.</p>' +
        (cards ? '<ul class="ar-flips">' + cards + '</ul>' : '') +
        descHtml(ch) + stampHtml(ch) + moreNote(ch,4) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--side') + personalTag(ch);
    },
    'mode': function (issue, ch) {
      var chips = ch.items.slice(1, 5).map(function (it) {
        return '<li class="ar-mode-chip">' + imgHtml(it.imageUrl, '', 'ar-mode-icon') +
          '<span>' + esc(it.name) + '</span>' +
          (itemValue(it) ? '<b>' + itemValue(it) + '</b>' : '') + '</li>';
      }).join('');
      return '<div class="ar-arena-floor" aria-hidden="true"><i></i><i></i><i></i></div>' +
        '<div class="ar-scene-body ar-body--mode">' + kickerHtml(ch, 'Modo em chamas') +
        '<h2 class="ar-title ar-title--arena">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--arena') +
        (chips ? '<ul class="ar-mode-chips">' + chips + '</ul>' : '') +
        descHtml(ch) + moreNote(ch,5) + stampHtml(ch) + '</div>' +
        heroImg(issue, ch, 'ar-hero-img ar-hero-img--side') + personalTag(ch);
    },
    'battles': function (issue, ch) {
      var rows = ch.items.slice(1, 5).map(function (it) {
        return '<li class="ar-score-row"><span>' + esc(it.name) + '</span>' +
          '<b>' + itemValue(it) + '</b>' +
          (it.detail ? '<small>' + esc(it.detail) + '</small>' : '') + '</li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--battles">' + kickerHtml(ch, 'Placar do estádio') +
        '<div class="ar-scoreboard"><span class="ar-score-lights" aria-hidden="true"></span>' +
        '<h2 class="ar-title ar-title--score">' + esc(ch.title) + '</h2>' +
        valueHtml(ch, 'ar-value--score') +
        (rows ? '<ul class="ar-score-rows">' + rows + '</ul>' : '') + '</div>' +
        descHtml(ch) + moreNote(ch,5) + stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--battles') + personalTag(ch);
    },
    'club-movement': function (issue, ch) {
      var rows = ch.items.slice(1, 5).map(function (it) {
        var p = parseValue(it.value);
        var up = p.num == null ? null : p.num >= 0;
        return '<li class="ar-club-row"><span class="ar-club-arrow' + (up === false ? ' is-down' : '') +
          '" aria-hidden="true">' + (up === false ? '▼' : '▲') + '</span>' +
          '<span class="ar-club-name">' + esc(it.name) +
          (it.detail ? '<small>' + esc(it.detail) + '</small>' : '') + '</span>' +
          '<b>' + itemValue(it) + '</b></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--club">' + kickerHtml(ch, 'Movimento dos clubes') +
        '<svg class="ar-crest" viewBox="0 0 100 112" aria-hidden="true">' +
        '<path d="M50 4 92 16v38c0 28-18 44-42 54C26 98 8 82 8 54V16Z"/>' +
        '<path class="ar-crest-star" d="M50 26l7 17 18 1-14 12 4 18-15-10-15 10 4-18-14-12 18-1Z"/></svg>' +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch) +
        (rows ? '<ul class="ar-club-rows">' + rows + '</ul>' : '') +
        descHtml(ch) + moreNote(ch,5) + stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--club') + personalTag(ch);
    },
    'new-members': function (issue, ch) {
      var stickers = ch.items.slice(0, 6).map(function (it, i) {
        var initial = esc((it.name || '?').trim().charAt(0).toUpperCase() || '?');
        return '<li class="ar-sticker" style="--tilt:' + ((i % 4) - 1.5) * 2.4 + 'deg;--c:' + ACCENT_CYCLE[i % 6] + '">' +
          (artCandidates(it, 'portrait').length ? imgHtml(artCandidates(it, 'portrait'), '', 'ar-sticker-img')
            : '<span class="ar-sticker-initial" aria-hidden="true">' + initial + '</span>') +
          '<b>' + esc(it.name) + '</b>' +
          (it.detail ? '<small>' + esc(it.detail) + '</small>' : '') + '</li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--wall">' + kickerHtml(ch, 'Chegaram para a arena') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch) +
        (stickers ? '<ul class="ar-stickers">' + stickers + '</ul>' : '') +
        descHtml(ch) + moreNote(ch,6) + stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--wall') + personalTag(ch);
    },
    'goal': function (issue, ch) {
      var p = parseValue(ch.value);
      var pct = null;
      var rawPct = ch.raw && (ch.raw.percent != null ? ch.raw.percent : ch.raw.progress);
      if (typeof rawPct === 'number') pct = rawPct <= 1 ? rawPct * 100 : rawPct;
      else if (p.num != null && /%/.test(p.suffix)) pct = p.num;
      pct = pct == null ? null : Math.max(0, Math.min(100, pct));
      var thermo = pct == null ? '' :
        '<div class="ar-thermo" role="img" aria-label="Progresso da meta: ' + Math.round(pct) + ' por cento">' +
        '<span class="ar-thermo-tube"><i style="--fill:' + pct + '%"></i></span>' +
        '<span class="ar-thermo-bulb"><b>' + Math.round(pct) + '%</b></span></div>';
      var rows = ch.items.slice(0, 3).map(function (it) {
        return '<li><span>' + esc(it.name) + '</span><b>' + itemValue(it) + '</b></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--goal">' + kickerHtml(ch, 'Meta da house') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' +
        '<div class="ar-goal-flex">' + thermo + '<div>' + valueHtml(ch) + descHtml(ch) +
        (rows ? '<ul class="ar-goal-rows">' + rows + '</ul>' : '') + '</div></div>' +
        stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--goal') + personalTag(ch);
    },
    'next-event': function (issue, ch) {
      var rows = ch.items.slice(0, 4).map(function (it) {
        return '<li><span>' + esc(it.name) + '</span><b>' + esc(it.detail || itemValue(it)) + '</b></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--ticket">' + kickerHtml(ch, 'Guarde o ingresso') +
        '<div class="ar-ticket"><span class="ar-ticket-notch ar-ticket-notch--l" aria-hidden="true"></span>' +
        '<span class="ar-ticket-notch ar-ticket-notch--r" aria-hidden="true"></span>' +
        '<p class="ar-ticket-brand">STAR PARK · ARENA</p>' +
        '<h2 class="ar-title ar-title--ticket">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--ticket') +
        descHtml(ch) + (rows ? '<ul class="ar-ticket-rows">' + rows + '</ul>' : '') +
        '<p class="ar-ticket-barcode" aria-hidden="true"></p></div>' +
        stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--event') + personalTag(ch);
    },
    'final-card': function (issue, ch) {
      var rows = ch.items.slice(0, 4).map(function (it, i) {
        return '<li style="--c:' + ACCENT_CYCLE[i % 6] + '"><span>' + esc(it.name) + '</span>' +
          '<b>' + itemValue(it) + '</b></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--final">' + kickerHtml(ch, 'Resumo para compartilhar') +
        '<h2 class="ar-title ar-title--final">' + esc(ch.title) + '</h2>' + valueHtml(ch) +
        (rows ? '<ul class="ar-final-rows">' + rows + '</ul>' : '') +
        descHtml(ch) +
        '<p class="ar-final-actions">' +
        '<button type="button" class="ar-btn ar-btn--share" data-ar-share>Compartilhar resumo</button>' +
        '<button type="button" class="ar-btn ar-btn--ghost" data-ar-copy> Copiar para WhatsApp</button></p>' +
        '<p class="ar-final-sign">STAR PARK · A arena é nossa' +
        (issue.period ? ' · ' + esc(issue.period) : '') + '</p>' +
        stampHtml(ch) + '</div>' +
        heroImg(issue, ch, 'ar-hero-img ar-hero-img--final') + personalTag(ch);
    },

    'personal-cover': function (issue, ch) {
      var name = issue.memberName || (ch.items[0] && ch.items[0].name) || 'Você';
      var rep = ch.brawler || issue.heroBrawler;
      return '<div class="ar-personal-poster">' +
        '<p class="ar-personal-eyebrow">MEU REPLAY · SÓ SEUS REGISTROS</p>' +
        '<p class="ar-personal-sua">SUA ARENA,</p>' +
        '<h2 class="ar-personal-name">' + esc(name) + '</h2>' +
        (rep && rep.name ? '<p class="ar-personal-rep">com <b>' + esc(rep.name) + '</b> levando seu nome</p>' : '') +
        valueHtml(ch, 'ar-personal-value') +
        '<ul class="ar-personal-chips">' + ch.items.filter(function (it) { return !/^(Membro|Representante)$/.test(it.label || ''); }).slice(0, 3).map(function (it) {
          return '<li><b>' + esc(it.value === '' || it.value == null ? it.name : String(it.value)) + '</b><span>' + esc(it.label || 'Registro') + '</span></li>';
        }).join('') + '</ul>' +
        '<p class="ar-cover-cta"><span>Toque para rever sua semana</span></p>' +
        '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--personal-cover');
    },
    'personal-representative': function (issue, ch) {
      var rep = ch.brawler || issue.heroBrawler;
      return '<div class="ar-scene-body ar-body--personal-rep">' + kickerHtml(ch, 'Seu representante') +
        '<h2 class="ar-title">Ele leva o seu nome</h2>' +
        '<div class="ar-rep-stage"><span class="ar-rep-sun" aria-hidden="true"></span>' +
        heroImg(issue, ch, 'ar-rep-img') + '<span class="ar-rep-fallback" aria-hidden="true">★</span>' +
        (rep && rep.name ? '<span class="ar-rep-nameplate">' + esc(rep.name) + '</span>' : '') + '</div>' +
        descHtml(ch) + stampHtml(ch) + '</div>';
    },
    'personal-number': function (issue, ch) {
      return '<div class="ar-scene-body ar-body--personal-number">' + kickerHtml(ch, 'Seu número') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--giant') +
        '<ul class="ar-num-tiles">' + ch.items.slice(0, 4).map(function (it, i) {
          return '<li class="ar-num-tile" style="--tilt:' + (i % 2 ? 1.6 : -1.6) + 'deg"><b>' + itemValue(it) + '</b><span>' + esc(it.label || it.name) + '</span></li>';
        }).join('') + '</ul>' + descHtml(ch) + stampHtml(ch) + '</div>' +
        heroImg(issue, ch, 'ar-hero-img ar-hero-img--personal-number');
    },
    'personal-growth': function (issue, ch) {
      return SCENES['house-growth'](issue, ch).replace('ar-body--growth', 'ar-body--growth ar-body--personal-growth');
    },
    'personal-rhythm': function (issue, ch) {
      var rows = ch.items.slice(0, 4).map(function (it) {
        return '<li><span>' + esc((it.label ? it.label + ' · ' : '') + it.name) + '</span><b>' + itemValue(it) + '</b></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--personal-rhythm">' + kickerHtml(ch, 'Seu ritmo') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--giant') +
        (rows ? '<ul class="ar-generic-rows">' + rows + '</ul>' : '') +
        descHtml(ch) + stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--rhythm');
    },
    'personal-collection': function (issue, ch) {
      var pctItem = ch.items.find(function (it) { return /percentual/i.test(it.label || ''); });
      var pct = pctItem ? parseValue(pctItem.value).num : null;
      return '<div class="ar-scene-body ar-body--personal-collection">' + kickerHtml(ch, 'Sua coleção') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--giant') +
        (pct != null ? '<div class="ar-collection-meter" role="img" aria-label="' + Math.round(pct) + ' por cento do catálogo"><i style="--fill:' + Math.max(0, Math.min(100, pct)) + '%"></i><b>' + Math.round(pct) + '% do catálogo</b></div>' : '') +
        '<ul class="ar-generic-rows">' + ch.items.filter(function (it) { return !it.hideInRows && !/percentual/i.test(it.label || ''); }).slice(0, 4).map(function (it) {
          return '<li><span>' + esc(it.label || it.name) + '</span><b>' + itemValue(it) + '</b></li>';
        }).join('') + '</ul>' + descHtml(ch) + stampHtml(ch) + '</div>' +
        heroImg(issue, ch, 'ar-hero-img ar-hero-img--collection');
    },
    'personal-arsenal': function (issue, ch) {
      return '<div class="ar-scene-body ar-body--personal-arsenal">' + kickerHtml(ch, 'Seu arsenal') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--giant') +
        '<ul class="ar-num-tiles">' + ch.items.slice(0, 4).map(function (it, i) {
          return '<li class="ar-num-tile" style="--tilt:' + (i % 2 ? 1.6 : -1.6) + 'deg"><b>' + itemValue(it) + '</b><span>' + esc(it.label || it.name) + '</span></li>';
        }).join('') + '</ul>' + descHtml(ch) + stampHtml(ch) + '</div>' +
        heroImg(issue, ch, 'ar-hero-img ar-hero-img--arsenal');
    },
    'personal-position': function (issue, ch) {
      return '<div class="ar-scene-body ar-body--personal-position">' + kickerHtml(ch, 'Sua posição') +
        '<p class="ar-position-rank">' + esc(String(ch.value)) + '<small>º</small></p>' +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' +
        '<ul class="ar-generic-rows">' + ch.items.slice(0, 4).map(function (it) {
          return '<li><span>' + esc(it.label || it.name) + '</span><b>' + itemValue(it) + '</b></li>';
        }).join('') + '</ul>' + descHtml(ch) + stampHtml(ch) + '</div>' +
        heroImg(issue, ch, 'ar-hero-img ar-hero-img--position');
    },
    'personal-personality': function (issue, ch) {
      return '<div class="ar-scene-body ar-body--personal-personality">' + kickerHtml(ch, 'Seu estilo') +
        '<p class="ar-personality-stamp">PERFIL DA ARENA</p>' +
        '<h2 class="ar-title ar-title--personality">' + esc(ch.title) + '</h2>' +
        descHtml(ch) +
        '<ul class="ar-num-tiles">' + ch.items.slice(0, 4).map(function (it, i) {
          return '<li class="ar-num-tile" style="--tilt:' + (i % 2 ? 1.6 : -1.6) + 'deg"><b>' + itemValue(it) + '</b><span>' + esc(it.label || it.name) + '</span></li>';
        }).join('') + '</ul>' + stampHtml(ch) + '</div>' +
        heroImg(issue, ch, 'ar-hero-img ar-hero-img--personality');
    },
    'generic': function (issue, ch) {
      var rows = ch.items.slice(0, 4).map(function (it) {
        return '<li><span>' + esc(it.name) + (it.detail ? '<small>' + esc(it.detail) + '</small>' : '') +
          '</span><b>' + itemValue(it) + '</b></li>';
      }).join('');
      return '<div class="ar-scene-body ar-body--generic">' + kickerHtml(ch, 'Arena Replay') +
        '<h2 class="ar-title">' + esc(ch.title) + '</h2>' + valueHtml(ch, 'ar-value--giant') +
        descHtml(ch) + (rows ? '<ul class="ar-generic-rows">' + rows + '</ul>' : '') +
        stampHtml(ch) + '</div>' + heroImg(issue, ch, 'ar-hero-img ar-hero-img--side') + personalTag(ch);
    }
  };
  function sceneHtml(issue, ch, i, total) {
    var render = SCENES[ch.base] || SCENES.generic;
    var spotlight = ch.base === 'member-spotlight' || ch.base === 'brawler-spotlight';
    return '<article class="ar-scene" data-ar-scene="' + i + '" data-type="' + esc(ch.type) +
      '" data-base="' + esc(ch.base) + '" data-personal="' + (ch.personal ? '1' : '0') + '"' + (spotlight ? ' data-spotlight="1"' : '') +
      ' style="--acc:' + ch.accent + ';--acc-ink:' + inkOn(ch.accent) + '"' +
      ' role="group" aria-roledescription="capítulo" aria-label="Capítulo ' + (i + 1) + ' de ' + total +
      ': ' + esc(spotlight ? (ch.kicker || 'Destaque surpresa') : ch.title) + '" hidden>' +
      decor(i + 1) + render(issue, ch) + '</article>';
  }

  /* ------------------------------------------------- texto e imagem social */
  function chapterText(issue, ch) {
    var lines = ['*STAR PARK · ARENA REPLAY*'];
    if (issue.period) lines.push('Semana de ' + issue.period);
    lines.push('');
    if (ch.kicker) lines.push(ch.kicker.toUpperCase());
    lines.push('*' + ch.title + '*');
    if (ch.value !== '' && ch.value != null) {
      var p = parseValue(ch.value);
      lines.push((p.num == null ? p.raw : p.prefix + fmtNum(p.num, p.decimals) + p.suffix) +
        (ch.unit ? ' ' + ch.unit : ''));
    }
    if (ch.description) lines.push(ch.description);
    ch.items.slice(0, 5).forEach(function (it) {
      var v = it.value === '' || it.value == null ? '' : String(it.value);
      lines.push('- ' + it.name + (v ? ': ' + v : '') + (it.detail ? ' (' + it.detail + ')' : ''));
    });
    lines.push('', 'A arena é nossa.');
    return noDash(lines.join('\n'));
  }
  function issueText(issue) {
    var lines = ['*STAR PARK · ARENA REPLAY*', '*' + issue.title + '*'];
    if (issue.period) lines.push('Semana de ' + issue.period);
    if (issue.subtitle) lines.push(issue.subtitle);
    lines.push('');
    issue.chapters.forEach(function (ch) {
      if (ch.base === 'cover') return;
      var v = ch.value === '' || ch.value == null ? '' : ': ' + String(ch.value) + (ch.unit ? ' ' + ch.unit : '');
      lines.push('- *' + ch.title + '*' + v);
    });
    lines.push('', 'A arena é nossa.');
    return noDash(lines.join('\n'));
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) resolve(); else reject(new Error('copy-failed'));
    });
  }
  function loadImage(url) {
    return new Promise(function (resolve) {
      if (!url) return resolve(null);
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () {
        /* Segunda tentativa sem CORS só serve para exibir; se contaminar o
           canvas, o download cai para o desenho sem imagem. */
        var img2 = new Image();
        img2.onload = function () { resolve(img2); };
        img2.onerror = function () { resolve(null); };
        img2.src = url;
      };
      img.src = url;
    });
  }
  function wrapText(ctx, text, maxWidth) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [], line = '';
    words.forEach(function (w) {
      var test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
      else line = test;
    });
    if (line) lines.push(line);
    return lines;
  }
  function drawStar(ctx, cx, cy, r, fill) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 ? r * 0.45 : r;
      var a = -Math.PI / 2 + (i * Math.PI) / 5;
      var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = NAVY; ctx.stroke();
  }
  /* Cartaz PNG 1080x1920 (9:16) ou 1080x1350 (4:5), desenhado do zero. */
  function drawCard(issue, ch, w, h) {
    var b = ch.brawler || issue.heroBrawler;
    var imgUrls = hasValidatedFullBody(b) ? [b.modelImageUrl] : []; // cartaz não amplia retrato como corpo inteiro
    var fonts = (document.fonts && document.fonts.load)
      ? Promise.all([
          document.fonts.load('120px "Lilita One"').catch(function () {}),
          document.fonts.load('700 44px "Space Grotesk"').catch(function () {}),
          document.fonts.load('600 40px "DM Sans"').catch(function () {})
        ])
      : Promise.resolve();
    var loadChain = imgUrls.reduce(function (chain, url) {
      return chain.then(function (img) { return img || loadImage(url); });
    }, Promise.resolve(null));
    return Promise.all([fonts, loadChain]).then(function (res) {
      var img = res[1];
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext('2d');
      var acc = ch.accent, ink = inkOn(acc);
      ctx.fillStyle = NAVY; ctx.fillRect(0, 0, w, h);
      /* pontos de gelo */
      ctx.fillStyle = 'rgba(127,216,247,.28)';
      for (var y = 36; y < h; y += 56) for (var x = 36; x < w; x += 56) {
        ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
      }
      /* faixa diagonal de velocidade */
      ctx.save();
      ctx.translate(w * 0.72, -80); ctx.rotate(0.5);
      ctx.fillStyle = acc; ctx.fillRect(0, 0, 190, h * 1.3);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(215, 0, 42, h * 1.3);
      ctx.restore();
      /* confete geométrico determinístico */
      var cols = ['#ffc91f', '#ff7a1a', '#7c3aed', '#12b76a', '#ff4d8d', '#7fd8f7'];
      for (var i = 0; i < 46; i++) {
        ctx.save();
        ctx.translate((i * 173) % w, (i * 311) % h);
        ctx.rotate((i * 47) % 180 * Math.PI / 180);
        ctx.fillStyle = cols[i % 6];
        if (i % 3 === 0) { ctx.beginPath(); ctx.arc(0, 0, 11, 0, 7); ctx.fill(); }
        else ctx.fillRect(-16, -7, 32, 14);
        ctx.restore();
      }
      drawStar(ctx, w - 150, 150, 74, '#ffc91f');
      var pad = 84, cy = 120;
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#7fd8f7';
      ctx.font = '700 40px "Space Grotesk", sans-serif';
      ctx.fillText('STAR PARK · ARENA REPLAY', pad, cy); cy += 66;
      if (issue.period) {
        ctx.fillStyle = '#d7eaf5'; ctx.font = '600 38px "DM Sans", sans-serif';
        ctx.fillText('Semana de ' + issue.period, pad, cy); cy += 84;
      } else cy += 30;
      if (ch.kicker) {
        ctx.font = '700 40px "Space Grotesk", sans-serif';
        var kw = Math.min(w - pad * 2, ctx.measureText(ch.kicker.toUpperCase()).width + 56);
        ctx.fillStyle = acc;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(pad, cy, kw, 74, 37); else ctx.rect(pad, cy, kw, 74);
        ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = NAVY; ctx.stroke();
        ctx.fillStyle = ink;
        ctx.fillText(ch.kicker.toUpperCase(), pad + 28, cy + 16);
        cy += 118;
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = '118px "Lilita One", "Fredoka", sans-serif';
      wrapText(ctx, ch.title.toUpperCase(), w - pad * 2 - 90).slice(0, 4).forEach(function (line) {
        ctx.lineWidth = 14; ctx.strokeStyle = NAVY;
        ctx.strokeText(line, pad, cy); ctx.fillText(line, pad, cy);
        cy += 122;
      });
      cy += 18;
      if (ch.value !== '' && ch.value != null) {
        var p = parseValue(ch.value);
        var val = (p.num == null ? p.raw : p.prefix + fmtNum(p.num, p.decimals) + p.suffix) +
          (ch.unit ? ' ' + ch.unit : '');
        ctx.font = '190px "Lilita One", "Fredoka", sans-serif';
        while (ctx.measureText(val).width > w - pad * 2 && parseInt(ctx.font, 10) > 60) {
          ctx.font = (parseInt(ctx.font, 10) - 14) + 'px "Lilita One", "Fredoka", sans-serif';
        }
        ctx.fillStyle = acc;
        ctx.lineWidth = 18; ctx.strokeStyle = NAVY;
        ctx.strokeText(val, pad, cy); ctx.fillText(val, pad, cy);
        cy += parseInt(ctx.font, 10) + 44;
      }
      if (ch.description) {
        ctx.fillStyle = '#e8f4fb'; ctx.font = '600 44px "DM Sans", sans-serif';
        wrapText(ctx, ch.description, w - pad * 2).slice(0, 3).forEach(function (line) {
          ctx.fillText(line, pad, cy); cy += 58;
        });
        cy += 26;
      }
      ctx.font = '700 42px "Space Grotesk", sans-serif';
      ch.items.slice(0, 4).forEach(function (it) {
        if (cy > h - 300) return;
        ctx.fillStyle = '#ffffff';
        var name = it.name.length > 26 ? it.name.slice(0, 25) + '…' : it.name;
        ctx.fillText(name, pad, cy);
        if (it.value !== '' && it.value != null) {
          ctx.fillStyle = acc;
          var vs = String(it.value);
          ctx.fillText(vs, w - pad - ctx.measureText(vs).width, cy);
        }
        cy += 64;
      });
      if (img) {
        var ih = Math.min(h * 0.42, 760);
        var iw = ih * (img.naturalWidth / Math.max(1, img.naturalHeight));
        if (iw > w * 0.72) { iw = w * 0.72; ih = iw * (img.naturalHeight / Math.max(1, img.naturalWidth)); }
        ctx.drawImage(img, w - iw - 30, h - ih - 130, iw, ih);
      }
      ctx.fillStyle = '#ffc91f';
      ctx.font = '64px "Lilita One", "Fredoka", sans-serif';
      ctx.lineWidth = 10; ctx.strokeStyle = NAVY;
      ctx.strokeText('A ARENA É NOSSA', pad, h - 150);
      ctx.fillText('A ARENA É NOSSA', pad, h - 150);
      return new Promise(function (resolve, reject) {
        try {
          canvas.toBlob(function (blob) {
            if (blob) resolve(blob); else reject(new Error('canvas-vazio'));
          }, 'image/png');
        } catch (e) { reject(e); }
      }).catch(function () {
        /* Canvas contaminado por imagem sem CORS: redesenha sem a imagem. */
        if (!img) throw new Error('canvas-indisponivel');
        var bare = normChapter(clone(ch.raw) || {}, 0);
        bare.brawler = null;
        var issueBare = Object.assign({}, issue, { heroBrawler: null });
        return drawCard(issueBare, bare, w, h);
      });
    });
  }
  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function shareChapter(issue, ch, format) {
    var dims = format === '4x5' ? [1080, 1350] : [1080, 1920];
    var name = 'star-park-arena-replay-' + ch.id.replace(/[^\w-]+/g, '-') + '-' + format + '.png';
    return drawCard(issue, ch, dims[0], dims[1]).then(function (blob) {
      var file = null;
      try { file = new File([blob], name, { type: 'image/png' }); } catch (e) { file = null; }
      var text = chapterText(issue, ch);
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        return navigator.share({ files: [file], title: 'STAR PARK · Arena Replay', text: text })
          .then(function () { return 'shared'; });
      }
      downloadBlob(blob, name);
      return 'downloaded';
    });
  }

  /* ------------------------------------------------------------------ mount */
  var mounts = new WeakMap();
  var editors = new WeakMap();
  var SCENE_MS = 7000;

  function fitEssentialText(root) {
    if (!root || !root.querySelectorAll) return [];
    var report = [];
    root.querySelectorAll('.ar-scene:not([hidden]) .ar-title, .ar-scene:not([hidden]) .ar-spot-name, .ar-scene:not([hidden]) .ar-value, .ar-scene:not([hidden]) .ar-desc, .ar-scene:not([hidden]) .ar-cover-sub').forEach(function (el) {
      el.style.removeProperty('font-size');
      el.removeAttribute('data-ar-fit');
      var floor = el.classList.contains('ar-desc') || el.classList.contains('ar-cover-sub') ? 14 : 24;
      var size = parseFloat(window.getComputedStyle ? window.getComputedStyle(el).fontSize : 16) || 16;
      var guard = 0;
      while (guard++ < 24 && size > floor && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        size = Math.max(floor, size - 1);
        el.style.fontSize = size + 'px';
      }
      var overflow = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      el.setAttribute('data-ar-fit', overflow ? 'overflow' : 'ok');
      report.push({ text: el.textContent.trim().slice(0, 80), fontSize: size, overflow: overflow });
    });
    return report;
  }
  function rectOf(el) {
    if (!el || !el.getBoundingClientRect) return null;
    var r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }
  function rectOverlap(a, b) {
    if (!a || !b) return 0;
    var w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    var h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return Math.round(w * h);
  }
  function measureStageDom(root) {
    if (!root || !root.querySelector) return { ok: false, reason: 'sem DOM' };
    var stage = root.querySelector('[data-ar-stage]');
    var scene = root.querySelector('.ar-scene:not([hidden])');
    if (!stage || !scene) return { ok: false, reason: 'palco ou cena ausente' };
    var stageRect = rectOf(stage);
    var essential = Array.prototype.slice.call(scene.querySelectorAll('.ar-title,.ar-spot-name,.ar-value,.ar-desc,.ar-cover-sub')).map(function (el) {
      var r = rectOf(el);
      return { text: el.textContent.trim().slice(0, 80), rect: r,
        overflowX: el.scrollWidth > el.clientWidth + 1,
        overflowY: el.scrollHeight > el.clientHeight + 1,
        outsideStage: !!(r && stageRect && (r.left < stageRect.left - 1 || r.right > stageRect.right + 1 || r.top < stageRect.top - 1 || r.bottom > stageRect.bottom + 1)) };
    });
    var art = scene.querySelector('[data-art-kind]');
    var artRect = rectOf(art);
    var overlaps = essential.map(function (item) { return { text: item.text, artOverlapPx2: rectOverlap(item.rect, artRect) }; });
    return { ok: essential.every(function (i) { return !i.overflowX && !i.overflowY && !i.outsideStage; }),
      surface: stage.getAttribute('data-stage-surface'), logical: stage.getAttribute('data-stage-logical'),
      stage: stageRect, essential: essential, artKind: art ? art.getAttribute('data-art-kind') : 'none',
      artBrawler: art ? art.getAttribute('data-art-brawler') : '', overlaps: overlaps };
  }
  function auditStage(issueInput, mode) {
    var issue = normIssue(issueInput, mode === 'personal' ? 'personal' : 'weekly');
    return { logicalStage: '390x693', chapters: issue.chapters.map(function (ch, i) {
      var b = ch.base === 'member-spotlight' || ch.base === 'brawler-spotlight'
        ? (ch.brawler || issue.heroBrawler) : sceneBrawler(issue, ch);
      var decision = artDecision(b);
      var html = sceneHtml(issue, ch, i, issue.chapters.length);
      return { index: i, id: ch.id, type: ch.type, base: ch.base, title: ch.title,
        value: ch.value == null ? '' : String(ch.value), description: ch.description,
        artKind: decision.kind, artBrawler: b ? b.name : '', artLabel: decision.label,
        htmlHasMedallion: html.indexOf('data-art-kind="medallion"') >= 0,
        htmlHasFullBody: html.indexOf('data-art-kind="full-body"') >= 0 || html.indexOf('ar-portrait-img') >= 0 || html.indexOf('ar-card-img') >= 0 };
    }) };
  }

  function mount(host, options) {
    if (!host || !host.appendChild) return null;
    destroy(host);
    options = isObj(options) ? options : {};
    var mode = options.mode === 'personal' ? 'personal' : 'weekly';
    var issue = normIssue(options.issue, mode);
    var total = issue.chapters.length;
    var ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var sig = ac ? { signal: ac.signal } : undefined;

    var indexItems = issue.chapters.map(function (ch, i) {
      var spot = ch.base === 'member-spotlight' || ch.base === 'brawler-spotlight';
      return '<li><button type="button" class="ar-index-btn" data-ar-goto="' + i + '"' +
        ' style="--acc:' + ch.accent + '">' +
        '<span class="ar-index-num">' + (i + 1) + '</span>' +
        '<span class="ar-index-text"><small>' + esc(ch.kicker || (ch.personal ? 'Seu replay' : 'Capítulo')) + '</small>' +
        '<b>' + esc(spot ? 'Destaque surpresa' : ch.title) + '</b></span></button></li>';
    }).join('');
    var segments = issue.chapters.map(function (ch, i) {
      return '<button type="button" class="ar-segment" data-ar-goto="' + i + '"' +
        ' aria-label="Ir para o capítulo ' + (i + 1) + ' de ' + total + '">' +
        '<span class="ar-segment-fill"></span></button>';
    }).join('');
    var receiptAll = receiptLines(issue);
    var receipt = receiptAll.slice(0, 8).map(function (l) {
      return '<li>' + (l.label ? '<span>' + esc(l.label) + '</span>' : '') +
        '<b>' + esc(l.value) + '</b></li>';
    }).join('');
    var listAlt = issue.chapters.map(function (ch, i) {
      var spot = ch.base === 'member-spotlight' || ch.base === 'brawler-spotlight';
      var items = ch.items.map(function (it) {
        return '<li>' + esc(it.name) +
          (it.value !== '' && it.value != null ? ': <b>' + esc(String(it.value)) + '</b>' : '') +
          (it.detail ? ' (' + esc(it.detail) + ')' : '') + '</li>';
      }).join('');
      return '<li class="ar-list-item"><h3>' + (i + 1) + '. ' + esc(spot ? (ch.kicker || 'Destaque') + ' (surpresa no palco)' : ch.title) + '</h3>' +
        (ch.value !== '' && ch.value != null && !spot
          ? '<p><b>' + esc(String(ch.value)) + (ch.unit ? ' ' + esc(ch.unit) : '') + '</b></p>' : '') +
        (ch.description && !spot ? '<p>' + esc(ch.description) + '</p>' : '') +
        (items && !spot ? '<ul>' + items + '</ul>' : '') +
        ((ch.coverage || ch.source) ? '<p class="ar-list-src">' + esc([coverageText(ch.coverage), ch.source].filter(Boolean).join(' · ')) + '</p>' : '') +
        '</li>';
    }).join('');

    var soundtrack = issue.soundtrack;
    var soundtrackNote = issue.soundtrackNote ||
      (mode === 'personal' && soundtrack ? 'Música da edição publicada mais recente.' : '');
    var gateOpen = !soundtrack || !!options.embedded;
    host.innerHTML =
      '<section class="arena-replay' + (options.embedded ? ' arena-replay--embedded' : '') +
      (soundtrack ? ' has-soundtrack' : '') +
      '" data-mode="' + mode + '" aria-label="' + esc(issue.title) + '">' +
      '<div class="ar-shell">' +
      '<aside class="ar-index" data-ar-index aria-label="Índice de capítulos" aria-hidden="true" inert>' +
      '<p class="ar-index-brand">STAR PARK<span>ARENA REPLAY</span></p>' +
      '<button type="button" class="ar-index-close" data-ar-index-toggle aria-label="Fechar capítulos">× Fechar</button>' +
      '<p class="ar-index-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h3v3H4zM4 11h3v3H4zM4 17h3v3H4zM10 6h10v2H10zM10 12h10v2H10zM10 18h10v2H10z"/></svg>Capítulos</p>' +
      (issue.period ? '<p class="ar-index-period">Semana de ' + esc(issue.period) + '</p>' : '') +
      '<ol class="ar-index-list">' + indexItems + '</ol>' +
      '<button type="button" class="ar-index-receipt-btn" data-ar-receipt aria-expanded="false">Recibo da Arena</button>' +
      '</aside>' +
      '<div class="ar-stage-wrap">' +
      '<div class="ar-stage ar-stage--logical" data-ar-stage data-stage-logical="390x693" data-stage-surface="' + (options.embedded ? 'preview' : 'public') + '" tabindex="0" role="region" aria-roledescription="retrospectiva" ' +
      'aria-label="' + esc(issue.title) + '. Use as setas do teclado ou toque para avançar.">' +
      '<div class="ar-progress" role="group" aria-label="Progresso dos capítulos">' + segments + '</div>' +
      '<div class="ar-topbar">' +
      '<span class="ar-topbar-brand">ARENA <b>REPLAY</b></span>' +
      '<span class="ar-topbar-actions">' +
      '<button type="button" class="ar-icon-btn ar-chapters-btn ar-only-compact" data-ar-index-toggle aria-label="Abrir capítulos da retrospectiva" aria-expanded="false">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h3v3H4zM4 11h3v3H4zM4 17h3v3H4zM10 6h10v2H10zM10 12h10v2H10zM10 18h10v2H10z"/></svg><span>Capítulos</span></button>' +
      '<button type="button" class="ar-icon-btn" data-ar-receipt aria-label="Abrir Recibo da Arena" aria-expanded="false">▤<span>Recibo</span></button>' +
      '<button type="button" class="ar-icon-btn" data-ar-list aria-label="Ver alternativa em lista de texto" aria-expanded="false">☷<span>Texto</span></button>' +
      '<button type="button" class="ar-icon-btn" data-ar-share-open aria-label="Compartilhar este capítulo">↗<span>Enviar</span></button>' +
      (options.embedded ? '' : '<button type="button" class="ar-icon-btn ar-exit-btn" data-ar-exit aria-label="Sair da retrospectiva">×<span>Sair</span></button>') +
      '</span></div>' +
      '<div class="ar-scenes">' + issue.chapters.map(function (ch, i) {
        return sceneHtml(issue, ch, i, total);
      }).join('') + '</div>' +
      '<span class="ar-edge ar-edge--prev" aria-hidden="true">‹</span>' +
      '<span class="ar-edge ar-edge--next" aria-hidden="true">›</span>' +
      '<div class="ar-controls">' +
      '<button type="button" class="ar-nav-btn" data-ar-prev aria-label="Capítulo anterior">‹</button>' +
      '<span class="ar-counter" data-ar-counter aria-hidden="true">1 / ' + total + '</span>' +
      '<p class="ar-paused-badge" data-ar-paused hidden>Pausado</p>' +
      '<button type="button" class="ar-nav-btn ar-nav-btn--pause" data-ar-pause aria-label="Pausar avanço automático" aria-pressed="false">❚❚</button>' +
      '<button type="button" class="ar-nav-btn" data-ar-next aria-label="Próximo capítulo">›</button>' +
      '</div>' +
      (soundtrack && !options.embedded
        ? '<div class="ar-open-gate" data-ar-open-gate role="dialog" aria-label="Abrir a retrospectiva">' +
          '<p class="ar-open-gate-brand">STAR PARK<span>ARENA REPLAY</span></p>' +
          '<p class="ar-open-gate-title">' + esc(issue.title) + '</p>' +
          '<p class="ar-open-gate-music">♪ ' + esc(soundtrack.title) +
          (soundtrackNote ? '<small>' + esc(soundtrackNote) + '</small>' : '') + '</p>' +
           '<button type="button" class="ar-btn ar-open-gate-btn" data-ar-open>▶ Abrir com música</button>' +
          '<button type="button" class="ar-btn ar-btn--ghost ar-open-gate-btn" data-ar-open-quiet>Abrir sem música</button>' +
           '<p class="ar-open-gate-hint">Este toque abre a retrospectiva e pede o som ao YouTube. Se o navegador segurar o som, aparece um botão Tocar sem travar a leitura.</p>' +
          '<button type="button" class="ar-open-gate-back" data-ar-exit>Voltar</button></div>'
        : '') +
      '<p class="ar-sr-only" role="status" aria-live="polite" data-ar-live></p>' +
      '<div class="ar-sheet ar-receipt" data-ar-receipt-panel hidden role="dialog" aria-modal="true" aria-label="Recibo da Arena">' +
      '<div class="ar-receipt-paper"><p class="ar-receipt-head">STAR PARK<span>RECIBO DA ARENA</span></p>' +
      (issue.period ? '<p class="ar-receipt-period">' + esc(issue.period) + '</p>' : '') +
      '<ul class="ar-receipt-lines">' + receipt + (receiptAll.length > 8 ? '<li><span>Detalhes completos</span><b>+' + (receiptAll.length - 8) + ' no modo Texto</b></li>' : '') + '</ul>' +
      '<p class="ar-receipt-foot">A arena é nossa</p></div>' +
      '<button type="button" class="ar-btn ar-btn--ghost" data-ar-close-sheet>Fechar recibo</button></div>' +
      '<div class="ar-sheet ar-share-sheet" data-ar-share-panel hidden role="dialog" aria-modal="true" aria-label="Compartilhar capítulo">' +
      '<h3>Levar este capítulo</h3>' +
      '<p class="ar-share-hint">Imagem de cartaz pronta para Stories ou feed.</p>' +
      '<div class="ar-share-formats" role="group" aria-label="Formato da imagem">' +
      '<button type="button" class="ar-format is-active" data-ar-format="9x16" aria-pressed="true">9:16<small>1080 × 1920</small></button>' +
      '<button type="button" class="ar-format" data-ar-format="4x5" aria-pressed="false">4:5<small>1080 × 1350</small></button></div>' +
      '<button type="button" class="ar-btn ar-btn--share" data-ar-share-now>Compartilhar imagem</button>' +
      '<button type="button" class="ar-btn" data-ar-download>Baixar PNG</button>' +
      '<button type="button" class="ar-btn ar-btn--ghost" data-ar-copy> Copiar texto para WhatsApp</button>' +
      '<button type="button" class="ar-btn ar-btn--ghost" data-ar-close-sheet>Voltar</button>' +
      '<p class="ar-share-status" role="status" aria-live="polite" data-ar-share-status></p></div>' +
      '</div>' +
      '<div class="ar-list-alt" data-ar-list-panel hidden>' +
      '<h2>' + esc(issue.title) + ' em texto</h2>' +
      (issue.subtitle ? '<p>' + esc(issue.subtitle) + '</p>' : '') +
      '<ol class="ar-list-items">' + listAlt + '</ol>' +
      '<button type="button" class="ar-btn" data-ar-copy-all>Copiar resumo para WhatsApp</button>' +
      '<button type="button" class="ar-btn ar-btn--ghost" data-ar-list-close>Voltar ao palco</button>' +
      '</div>' +
      (soundtrack ? '<div class="ar-soundtrack-dock" data-ar-soundtrack-dock></div>' : '') +
      '</div></div></section>';

    var root = host.querySelector('.arena-replay');
    var stage = host.querySelector('[data-ar-stage]');
    var scenes = Array.prototype.slice.call(host.querySelectorAll('[data-ar-scene]'));
    var segFills = Array.prototype.slice.call(host.querySelectorAll('.ar-segment-fill'));
    var indexBtns = Array.prototype.slice.call(host.querySelectorAll('.ar-index-btn'));
    var live = host.querySelector('[data-ar-live]');
    var counter = host.querySelector('[data-ar-counter]');
    var pausedBadge = host.querySelector('[data-ar-paused]');
    var pauseBtn = host.querySelector('[data-ar-pause]');
    var receiptPanel = host.querySelector('[data-ar-receipt-panel]');
    var sharePanel = host.querySelector('[data-ar-share-panel]');
    var shareStatus = host.querySelector('[data-ar-share-status]');
    var listPanel = host.querySelector('[data-ar-list-panel]');
    var indexAside = host.querySelector('[data-ar-index]');

    /* spotlight: nada do segredo vaza para leitor de tela antes de revelar */
    scenes.forEach(function (scene) {
      if (!scene.hasAttribute('data-spotlight')) return;
      scene.querySelectorAll('[data-ar-secret]').forEach(function (el) {
        el.setAttribute('aria-hidden', 'true');
      });
      scene.querySelectorAll('img').forEach(function (img) {
        img.setAttribute('data-ar-alt', img.getAttribute('alt') || '');
        img.setAttribute('alt', '');
      });
    });
    /* corpo inteiro quebrado cai para o retrato real; só some sem arte */
    host.querySelectorAll('[data-ar-img]').forEach(function (img) {
      var advance = function () {
        var list = [];
        try { list = JSON.parse(img.getAttribute('data-fallbacks') || '[]'); } catch (e) { list = []; }
        if (list.length) {
          img.setAttribute('data-fallbacks', JSON.stringify(list.slice(1)));
          img.src = list[0];
        } else img.remove();
      };
      img.addEventListener('error', advance, sig);
      if (img.complete && img.naturalWidth === 0 && img.src) advance();
    });

    var state = {
      index: 0, revealed: {}, paused: reducedMotion() || !gateOpen || !!options.embedded, holdPaused: false,
      elapsed: 0, timer: null, format: '9x16', destroyed: false,
      onNavigateChapter: typeof options.onNavigateChapter === 'function' ? options.onNavigateChapter : null
    };
    var soundtrackDock = host.querySelector('[data-ar-soundtrack-dock]');
    var soundtrackPlayer = null;
    function startSoundtrack(autoplay) {
      if (!soundtrack || !soundtrackDock || soundtrackPlayer) return;
      if (options.embedded) {
        soundtrackDock.innerHTML = '<p class="ar-soundtrack-preview-note">♪ ' +
          esc(soundtrack.title) + '<small>Na edição publicada, a música toca no tocador oficial do YouTube após abrir a retrospectiva. Teste no editor, antes de publicar.</small></p>';
        return;
      }
      soundtrackPlayer = mountSoundtrackPlayer(soundtrackDock, soundtrack, {
        autoplay: !!autoplay, note: soundtrackNote
      });
    }
    if (options.embedded) startSoundtrack(false);
    function openGate(withMusic) {
      if (gateOpen) return;
      gateOpen = true;
      var gate = host.querySelector('[data-ar-open-gate]');
      if (gate) gate.remove();
      if (withMusic) startSoundtrack(true);
      else if (soundtrackDock) {
        soundtrackDock.innerHTML = '<button type="button" class="ar-soundtrack-wake" data-ar-soundtrack-wake>' +
          '♪ Tocar a música da edição: ' + esc(soundtrack.title) + '</button>';
      }
      if (!reducedMotion()) setPaused(false, false);
      stage.focus({ preventScroll: true });
    }
    function exitReplay() {
      if (soundtrackPlayer) { soundtrackPlayer.destroy(); soundtrackPlayer = null; }
      var origin = str(options.origin || options.returnTo || options.fromPage).replace(/^page-/, '');
      if (!/^[a-z0-9-]+$/.test(origin) || origin === 'journal' || origin === 'member-journal') {
        origin = readJournalOrigin();
      }
      if (!origin) origin = mode === 'personal' ? 'member-home' : 'home';
      try {
        document.dispatchEvent(new CustomEvent('starpark:journal-exit', {
          detail: { origin: origin, mode: mode }
        }));
      } catch (e) { /* evento é cortesia para o coordenador */ }
      if (typeof options.onExit === 'function') {
        try { options.onExit(origin); return; } catch (e) { /* cai para a navegação padrão */ }
      }
      document.body.classList.remove('sp7-replay-active');
      var target = document.querySelector('.nav-item[data-page="' + origin + '"]') ||
        document.querySelector('[data-sp-route="' + origin + '"]') ||
        document.querySelector('.nav-item[data-page="home"]');
      if (target) target.click();
    }
    function sheetOpen() {
      return !receiptPanel.hidden || !sharePanel.hidden || !listPanel.hidden ||
        root.classList.contains('is-index-open');
    }
    function isSpotlight(i) { return scenes[i] && scenes[i].hasAttribute('data-spotlight'); }
    function awaitingReveal() { return isSpotlight(state.index) && !state.revealed[state.index]; }
    function autoplayBlocked() {
      return !gateOpen || state.paused || state.holdPaused || sheetOpen() || awaitingReveal() ||
        document.hidden || state.index >= total - 1;
    }
    function paintProgress() {
      segFills.forEach(function (fill, i) {
        fill.style.width = i < state.index ? '100%'
          : i > state.index ? '0%'
          : Math.min(100, (state.elapsed / SCENE_MS) * 100) + '%';
      });
    }
    function countUp(scene) {
      scene.querySelectorAll('[data-count]').forEach(function (el) {
        var target = parseFloat(el.getAttribute('data-count'));
        var prefix = el.getAttribute('data-prefix') || '';
        var suffix = el.getAttribute('data-suffix') || '';
        var dec = parseInt(el.getAttribute('data-decimals') || '0', 10);
        if (!isFinite(target)) return;
        var run = (el._arCountRun || 0) + 1;
        el._arCountRun = run;
        if (reducedMotion()) { el.textContent = prefix + fmtNum(target, dec) + suffix; return; }
        var start = null;
        function frame(ts) {
          if (state.destroyed || el._arCountRun !== run) return;
          if (start == null) start = ts;
          var t = Math.min(1, (ts - start) / 650);
          var eased = 1 - Math.pow(1 - t, 3);
          el.textContent = prefix + fmtNum(t >= 1 ? target : target * eased, dec) + suffix;
          if (t < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
    }
    function goTo(i, opts) {
      opts = opts || {};
      var next = Math.max(0, Math.min(total - 1, i));
      state.index = next;
      state.elapsed = 0;
      scenes.forEach(function (scene, j) {
        var active = j === next;
        scene.hidden = !active;
        scene.classList.toggle('is-active', active);
        if (active && !reducedMotion()) {
          scene.classList.remove('is-entering');
          void scene.offsetWidth;
          scene.classList.add('is-entering');
        }
      });
      indexBtns.forEach(function (btn, j) {
        btn.classList.toggle('is-active', j === next);
        if (j === next) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute('aria-current');
      });
      counter.textContent = (next + 1) + ' / ' + total;
      var ch = issue.chapters[next];
      live.textContent = 'Capítulo ' + (next + 1) + ' de ' + total + ': ' +
        (awaitingReveal() ? 'destaque surpresa, toque para revelar' : ch.title);
      [next, next + 1].forEach(function (j) {
        if (!scenes[j]) return;
        scenes[j].querySelectorAll('img[data-src]').forEach(function (img) {
          img.src = img.getAttribute('data-src'); img.removeAttribute('data-src');
          if (j === next) img.setAttribute('fetchpriority', 'high');
        });
      });
      paintProgress();
      fitEssentialText(root);
      countUp(scenes[next]);
      if (!opts.silent && state.onNavigateChapter) {
        try { state.onNavigateChapter(clone(ch.raw), next); } catch (e) { /* callback do coordenador */ }
      }
    }
    function reveal() {
      if (!awaitingReveal()) return false;
      state.revealed[state.index] = true;
      var scene = scenes[state.index];
      scene.classList.add('is-revealed');
      scene.querySelectorAll('[data-ar-secret]').forEach(function (el) {
        el.classList.remove('ar-secret');
        el.removeAttribute('aria-hidden');
      });
      scene.querySelectorAll('img[data-ar-alt]').forEach(function (img) {
        img.setAttribute('alt', img.getAttribute('data-ar-alt'));
      });
      var btn = scene.querySelector('[data-ar-reveal]');
      if (btn) btn.remove();
      var ch = issue.chapters[state.index];
      live.textContent = 'Revelado: ' + ch.title + (ch.value !== '' && ch.value != null ? ', ' + ch.value + (ch.unit ? ' ' + ch.unit : '') : '') + (ch.description ? '. ' + ch.description : '');
      fitEssentialText(root);
      countUp(scene);
      state.elapsed = 0;
      return true;
    }
    function next() { if (reveal()) return; goTo(state.index + 1); }
    function prev() { goTo(state.index - 1); }
    function setPaused(p, announce) {
      state.paused = p;
      pauseBtn.setAttribute('aria-pressed', String(p));
      pauseBtn.setAttribute('aria-label', p ? 'Retomar avanço automático' : 'Pausar avanço automático');
      pauseBtn.textContent = p ? '▶' : '❚❚';
      pausedBadge.hidden = !(p || state.holdPaused);
      if (announce) live.textContent = p ? 'Avanço automático pausado' : 'Avanço automático retomado';
    }
    state.timer = setInterval(function () {
      if (state.destroyed || autoplayBlocked()) { paintProgress(); return; }
      state.elapsed += 100;
      if (state.elapsed >= SCENE_MS) next();
      else paintProgress();
    }, 100);

    function openSheet(panel, open) {
      [receiptPanel, sharePanel].forEach(function (p) { if (p !== panel) p.hidden = true; });
      panel.hidden = !open;
      host.querySelectorAll('[data-ar-receipt]').forEach(function (b) {
        b.setAttribute('aria-expanded', String(open && panel === receiptPanel));
      });
      if (open) {
        var focusable = panel.querySelector('button');
        if (focusable) focusable.focus();
      }
    }
    function status(msg) { if (shareStatus) shareStatus.textContent = msg; }
    function doShare(downloadOnly) {
      var ch = issue.chapters[state.index];
      status('Montando o cartaz…');
      var work = downloadOnly
        ? drawCard(issue, ch, state.format === '4x5' ? 1080 : 1080, state.format === '4x5' ? 1350 : 1920)
            .then(function (blob) {
              downloadBlob(blob, 'star-park-arena-replay-' + ch.id.replace(/[^\w-]+/g, '-') + '-' + state.format + '.png');
              return 'downloaded';
            })
        : shareChapter(issue, ch, state.format);
      work.then(function (how) {
        status(how === 'shared' ? 'Compartilhado.' : 'PNG baixado. É só enviar onde quiser.');
        live.textContent = statusText(how);
      }).catch(function (err) {
        if (err && err.name === 'AbortError') { status('Compartilhamento cancelado.'); return; }
        status('Não deu para montar a imagem agora. Copie o texto para WhatsApp.');
      });
      function statusText(how) {
        return how === 'shared' ? 'Capítulo compartilhado' : 'Imagem do capítulo baixada';
      }
    }
    function doCopy(all) {
      var text = all ? issueText(issue) : chapterText(issue, issue.chapters[state.index]);
      copyText(text).then(function () {
        status('Texto copiado, pronto para colar no WhatsApp.');
        live.textContent = 'Texto copiado para o WhatsApp';
      }).catch(function () {
        status('Não deu para copiar automaticamente neste aparelho.');
      });
    }

    /* scrub da série */
    host.querySelectorAll('[data-ar-scrub]').forEach(function (input) {
      var scene = input.closest('[data-ar-scene]');
      var idx = Number(scene.getAttribute('data-ar-scene'));
      var series = issue.chapters[idx].series;
      var dot = scene.querySelector('[data-ar-dot]');
      var readout = scene.querySelector('[data-ar-readout]');
      function paint() {
        var i = Number(input.value);
        var p = series[i];
        if (!p) return;
        var max = Math.max.apply(null, series.map(function (q) { return q.value; }).concat([1]));
        var min = Math.min.apply(null, series.map(function (q) { return q.value; }).concat([0]));
        var x = 4 + (92 * i) / Math.max(1, series.length - 1);
        var y = 88 - (76 * (p.value - min)) / Math.max(1, max - min);
        if (dot) { dot.style.left = x + '%'; dot.style.top = y + '%'; }
        if (readout) readout.innerHTML = '<b>' + esc(p.label) + '</b><span>' + (i === 0 ? 'início do período' : i === series.length - 1 ? 'fim do período' : 'durante o período') + '</span>';
        input.setAttribute('aria-valuetext', p.label + ': ' + fmtNum(p.value));
      }
      input.addEventListener('input', paint, sig);
      paint();
    });

    /* cliques */
    root.addEventListener('click', function (ev) {
      var t = ev.target;
      var gotoBtn = t.closest('[data-ar-goto]');
      if (gotoBtn) {
        root.classList.remove('is-index-open'); indexAside.setAttribute('aria-hidden','true'); indexAside.setAttribute('inert','');
        goTo(Number(gotoBtn.getAttribute('data-ar-goto')));
        stage.focus({ preventScroll: true });
        return;
      }
      if (t.closest('[data-ar-open]')) { openGate(true); return; }
      if (t.closest('[data-ar-open-quiet]')) { openGate(false); return; }
      if (t.closest('[data-ar-soundtrack-wake]')) { startSoundtrack(true); return; }
      if (t.closest('[data-ar-exit]')) { exitReplay(); return; }
      if (t.closest('[data-ar-reveal]')) { reveal(); return; }
      var flip = t.closest('[data-ar-flip]');
      if (flip) {
        var flipped = flip.classList.toggle('is-flipped');
        flip.setAttribute('aria-pressed', String(flipped));
        return;
      }
      if (t.closest('[data-ar-prev]')) { prev(); return; }
      if (t.closest('[data-ar-next]')) { next(); return; }
      if (t.closest('[data-ar-pause]')) { setPaused(!state.paused, true); return; }
      if (t.closest('[data-ar-index-toggle]')) {
        var open = root.classList.toggle('is-index-open'); indexAside.setAttribute('aria-hidden', String(!open)); if (open) indexAside.removeAttribute('inert'); else indexAside.setAttribute('inert','');
        t.closest('[data-ar-index-toggle]').setAttribute('aria-expanded', String(open));
        return;
      }
      if (t.closest('[data-ar-receipt]')) { openSheet(receiptPanel, receiptPanel.hidden); return; }
      if (t.closest('[data-ar-share-open]') || t.closest('[data-ar-share]')) {
        openSheet(sharePanel, true); return;
      }
      if (t.closest('[data-ar-close-sheet]')) { openSheet(receiptPanel, false); openSheet(sharePanel, false); stage.focus({ preventScroll: true }); return; }
      var fmt = t.closest('[data-ar-format]');
      if (fmt) {
        state.format = fmt.getAttribute('data-ar-format');
        host.querySelectorAll('[data-ar-format]').forEach(function (b) {
          var on = b === fmt;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', String(on));
        });
        return;
      }
      if (t.closest('[data-ar-share-now]')) { doShare(false); return; }
      if (t.closest('[data-ar-download]')) { doShare(true); return; }
      if (t.closest('[data-ar-copy]')) { doCopy(false); return; }
      if (t.closest('[data-ar-copy-all]')) { doCopy(true); return; }
      if (t.closest('[data-ar-list]')) {
        listPanel.hidden = false;
        t.closest('[data-ar-list]').setAttribute('aria-expanded', 'true');
        listPanel.querySelector('h2').setAttribute('tabindex', '-1');
        listPanel.querySelector('h2').focus({ preventScroll: true });
        return;
      }
      if (t.closest('[data-ar-list-close]')) {
        listPanel.hidden = true;
        stage.focus({ preventScroll: true });
        return;
      }
      /* toque no palco: esquerda volta, resto avança; interativos não avançam */
      if (t.closest('button, a, input, select, textarea, [data-ar-track], .ar-sheet, .ar-soundtrack-dock')) return;
      if (!gateOpen) return;
      if (!stage.contains(t) || sheetOpen()) return;
      if (suppressClick) return;
      var rect = stage.getBoundingClientRect();
      var x = (ev.clientX - rect.left) / Math.max(1, rect.width);
      if (awaitingReveal()) { reveal(); return; }
      if (x < 0.28) prev(); else if (x > 0.72) next(); else setPaused(!state.paused, true);
    }, sig);

    /* swipe + segurar para pausar */
    var pointer = null, suppressClick = false, holdTimer = null;
    stage.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('button, input, .ar-sheet')) return;
      pointer = { x: ev.clientX, y: ev.clientY, t: Date.now() };
      suppressClick = false;
      holdTimer = setTimeout(function () {
        if (!pointer) return;
        state.holdPaused = true;
        pausedBadge.hidden = false;
        pausedBadge.textContent = 'Segurando: pausado';
      }, 380);
    }, sig);
    stage.addEventListener('pointerup', function (ev) {
      clearTimeout(holdTimer);
      var wasHold = state.holdPaused;
      state.holdPaused = false;
      pausedBadge.hidden = !state.paused;
      pausedBadge.textContent = 'Pausado';
      if (!pointer) return;
      var dx = ev.clientX - pointer.x, dy = ev.clientY - pointer.y;
      pointer = null;
      if (wasHold) { suppressClick = true; return; }
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        suppressClick = true;
        if (awaitingReveal()) reveal();
        else if (dx < 0) next(); else prev();
      }
    }, sig);
    stage.addEventListener('pointercancel', function () {
      clearTimeout(holdTimer);
      pointer = null;
      state.holdPaused = false;
      pausedBadge.hidden = !state.paused;
    }, sig);

    stage.addEventListener('keydown', function (ev) {
      var t = ev.target;
      var interactive = t.closest && t.closest('input, select, textarea');
      if (interactive) return;
      var onButton = t.closest && t.closest('button');
      switch (ev.key) {
        case 'ArrowRight': case 'PageDown':
          ev.preventDefault(); next(); break;
        case 'ArrowLeft': case 'PageUp':
          ev.preventDefault(); prev(); break;
        case 'Home': ev.preventDefault(); goTo(0); break;
        case 'End': ev.preventDefault(); goTo(total - 1); break;
        case ' ':
          if (onButton) return;
          ev.preventDefault(); next(); break;
        case 'Escape':
          openSheet(receiptPanel, false); openSheet(sharePanel, false);
          root.classList.remove('is-index-open'); indexAside.setAttribute('aria-hidden','true'); indexAside.setAttribute('inert','');
          listPanel.hidden = true;
          break;
      }
    }, sig);

    if (window.addEventListener) window.addEventListener('resize', function () { fitEssentialText(root); }, sig);
    setPaused(state.paused, false);
    goTo(0, { silent: true });

    var api = {
      goTo: function (i) { goTo(i); },
      next: next, prev: prev,
      getIndex: function () { return state.index; },
      open: function (withMusic) { openGate(withMusic !== false); },
      exit: exitReplay,
      measure: function () { fitEssentialText(root); return measureStageDom(root); },
      destroy: function () { destroy(host); }
    };
    mounts.set(host, {
      ac: ac, state: state, api: api,
      cleanup: function () {
        if (soundtrackPlayer) { soundtrackPlayer.destroy(); soundtrackPlayer = null; }
      }
    });
    return api;
  }

  /* ----------------------------------------------------------------- editor */
  function mountEditor(host, options) {
    if (!host || !host.appendChild) return null;
    destroy(host);
    options = isObj(options) ? options : {};
    var ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var sig = ac ? { signal: ac.signal } : undefined;
    var brawlers = arr(options.brawlers).map(function (b) {
      if (typeof b === 'string') return { name: b, imageUrl: '', modelImageUrl: '' };
      b = isObj(b) ? b : {};
      return {
        id: b.id == null ? null : b.id,
        key: slugOf(b.key || b.name || b.title),
        name: str(b.name || b.title),
        imageUrl: safeUrl(b.imageUrl || b.iconUrl),
        imageUrl2: safeUrl(b.imageUrl2),
        imageUrl3: safeUrl(b.imageUrl3),
        modelImageUrl: safeUrl(b.modelImageUrl || b.modelUrl)
      };
    }).filter(function (b) { return b.name; });
    var archive = arr(options.archive).filter(isObj);
    var season = options.season;
    var seasonLabel = isObj(season)
      ? str(season.name || season.title || season.label)
      : str(season);

    /* estado editorial: cópia profunda; valores dos capítulos nunca são tocados */
    var draft = clone(isObj(options.issue) ? options.issue : {}) || {};
    if (!Array.isArray(draft.chapters)) draft.chapters = [];
    draft.chapters = draft.chapters.map(function (ch, i) {
      ch = isObj(ch) ? ch : {};
      if (!ch.id) ch.id = 'cap-' + (i + 1);
      if (ch.enabled == null) ch.enabled = ch.hidden !== true;
      return ch;
    });

    function heroName() {
      var h = draft.heroBrawler;
      return isObj(h) ? str(h.name) : str(h);
    }
    function coverOptions() {
      var current = heroName();
      var names = brawlers.filter(hasValidatedFullBody).map(function (b) { return b.name; });
      return '<option value="">Sem capa (só o cartaz)</option>' + names.map(function (n) {
        return '<option value="' + esc(n) + '"' + (n === current ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('');
    }
    function chapterCard(ch, i, total) {
      var norm = normChapter(ch, i);
      var valueText = ch.value === '' || ch.value == null ? ''
        : String(ch.value) + (ch.unit ? ' ' + ch.unit : '');
      return '<li class="ae-chapter' + (ch.enabled === false ? ' is-off' : '') +
        '" data-ae-chapter="' + i + '" style="--acc:' + norm.accent + ';--acc-ink:' + inkOn(norm.accent) + '">' +
        '<div class="ae-chapter-top">' +
        '<label class="ae-check"><input type="checkbox" data-ae-enabled' +
        (ch.enabled === false ? '' : ' checked') +
        ' aria-label="Mostrar capítulo ' + esc(norm.title) + ' na edição">' +
        '<span class="ae-check-box" aria-hidden="true"></span><span>Na edição</span></label>' +
         '<span class="ae-type">' + esc({cover:'Capa','house-numbers':'Números da House','house-growth':'Evolução da House','member-spotlight':'Destaque surpresa','brawler-spotlight':'Brawler em destaque','collection':'Coleção','battles':'Batalhas','club':'Clube','final':'Fechamento'}[ch.type] || 'Capítulo da edição') + '</span>' +
        '<span class="ae-move">' +
        '<button type="button" data-ae-up aria-label="Subir capítulo ' + esc(norm.title) + '"' +
        (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button type="button" data-ae-down aria-label="Descer capítulo ' + esc(norm.title) + '"' +
        (i === total - 1 ? ' disabled' : '') + '>↓</button></span></div>' +
        (valueText ? '<p class="ae-value" title="Valor calculado, não editável">' + esc(valueText) +
          '<small>valor da arena, travado</small></p>' : '') +
        '<label class="ae-field"><span>Título curto</span>' +
        '<input type="text" data-ae-title maxlength="60" value="' + esc(ch.title || '') +
        '" placeholder="Título do capítulo"></label>' +
        '<label class="ae-field"><span>Descrição curta</span>' +
        '<textarea data-ae-desc maxlength="160" rows="2" placeholder="Uma frase que explica o capítulo">' +
        esc(ch.description || '') + '</textarea></label>' +
        ((norm.brawler && norm.brawler.name)
          ? '<p class="ae-src">Arte desta cena: <b>' + esc(norm.brawler.name) + '</b>' +
            (norm.art && norm.art.reason ? ' · ' + esc(norm.art.reason) : '') + '</p>' : '') +
        ((ch.coverage || ch.source)
          ? '<p class="ae-src">' + esc([coverageText(ch.coverage), ch.source].filter(Boolean).join(' · ')) + '</p>' : '') +
        '</li>';
    }
    function archiveOptions() {
      if (!archive.length) return '';
      return '<label class="ae-field"><span>Edições anteriores (modelo)</span>' +
        '<select data-ae-archive><option value="">Escolher uma edição…</option>' +
        archive.map(function (a, i) {
          var label = str(a.title, 'Edição ' + (i + 1)) +
            (periodLabel(a) ? ' · ' + periodLabel(a) : '') +
            (a.status === 'PUBLISHED' ? ' · publicada' : a.status === 'DRAFT' ? ' · rascunho' : '');
          return '<option value="' + i + '">' + esc(label) + '</option>';
        }).join('') + '</select></label>' +
        '<button type="button" class="ae-btn ae-btn--ghost" data-ae-load-archive>Usar como modelo</button>' +
        '<button type="button" class="ae-btn ae-btn--danger" data-ae-delete-archive>Apagar edição escolhida</button>';
    }

    host.innerHTML =
      '<section class="arena-editor" aria-label="Editor da Arena Replay">' +
      '<header class="ae-head">' +
      '<p class="ae-brand">STAR PARK<span>ARENA REPLAY · EDITOR</span></p>' +
      (seasonLabel ? '<p class="ae-season">Temporada: <b>' + esc(seasonLabel) + '</b></p>' : '') +
       '<p class="ae-hint">A edição já vem pronta. Siga os quatro passos: conferir, música, prévia no celular e publicar.</p>' +
      '</header>' +
      '<div class="ae-grid">' +
       '<div class="ae-form">' +
      '<section class="ae-step" aria-labelledby="ae-step-1"><p class="ae-step-kicker">PASSO 1 DE 4</p><h3 id="ae-step-1">Confira a edição pronta</h3><p class="ae-step-help">Os números vêm dos registros reais e não precisam ser mexidos. Se estiver tudo certo, vá direto para a música.</p><div class="ae-ready-summary" data-ae-ready-summary role="status"></div><details class="ae-advanced"><summary>Quero trocar título, período ou capa</summary><div class="ae-advanced-body">' +
      '<label class="ae-field ae-field--big"><span>Título da edição</span>' +
      '<input type="text" data-ae-issue-title maxlength="80" value="' + esc(draft.title || '') +
      '" placeholder="Arena Replay da Semana"></label>' +
      '<label class="ae-field"><span>Subtítulo</span>' +
      '<input type="text" data-ae-issue-subtitle maxlength="120" value="' + esc(draft.subtitle || '') +
      '" placeholder="A semana em que a arena pegou fogo"></label>' +
      '<div class="ae-period">' +
      '<label class="ae-field"><span>Período, início</span>' +
      '<input type="date" data-ae-start value="' + esc(str(draft.periodStart).slice(0, 10)) + '"></label>' +
      '<label class="ae-field"><span>Período, fim</span>' +
      '<input type="date" data-ae-end value="' + esc(str(draft.periodEnd).slice(0, 10)) + '"></label></div>' +
       '<label class="ae-field"><span>Brawler da capa</span>' +
      '<select data-ae-cover>' + coverOptions() + '</select><small>Só entram Brawlers com corpo inteiro validado. Nas outras cenas, o Brawler dos dados não é trocado em silêncio: sem corpo inteiro validado, ele aparece como medalhão assumido.</small></label></div></details></section>' +
       '<section class="ae-step" aria-labelledby="ae-step-2"><p class="ae-step-kicker">PASSO 2 DE 4</p><h3 id="ae-step-2">Coloque ou troque a música</h3>' +
      '<fieldset class="ae-soundtrack" data-ae-soundtrack>' +
      '<legend>♪ Música da edição</legend>' +
      '<p class="ae-soundtrack-hint">Cole o link do YouTube e toque em Testar música. Quem abrir a retrospectiva tocará em “Abrir com música”; esse toque é o que permite o som começar. Deixe vazio para publicar sem música.</p>' +
      '<label class="ae-field"><span>Link do YouTube</span>' +
      '<input type="url" data-ae-st-url maxlength="500" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Cole o link do YouTube"></label>' +
      '<label class="ae-field"><span>Título da música (como aparece no Jornal)</span>' +
      '<input type="text" data-ae-st-title maxlength="120" placeholder="Música da edição"></label>' +
       '<details class="ae-advanced"><summary>Ajustes finos da música (opcional)</summary><div class="ae-soundtrack-grid ae-advanced-body">' +
      '<label class="ae-field"><span>Início (segundos)</span>' +
      '<input type="number" data-ae-st-start min="0" max="86400" step="1" inputmode="numeric" placeholder="0"></label>' +
      '<label class="ae-field"><span>Fim (segundos, opcional)</span>' +
      '<input type="number" data-ae-st-end min="0" max="86400" step="1" inputmode="numeric" placeholder="até o fim"></label>' +
      '<label class="ae-field"><span>Volume inicial (0 a 100)</span>' +
      '<span class="ae-soundtrack-volume"><input type="range" data-ae-st-volume min="0" max="100" step="1" value="70" aria-label="Volume inicial da música">' +
      '<output data-ae-st-volume-out>70</output></span></label>' +
      '<label class="ae-check ae-soundtrack-loop"><input type="checkbox" data-ae-st-loop>' +
       '<span class="ae-check-box" aria-hidden="true"></span><span>Repetir a música</span></label>' +
      '</div></details>' +
      '<p class="ae-soundtrack-error" role="alert" data-ae-st-error hidden></p>' +
      '<div class="ae-soundtrack-actions">' +
      '<button type="button" class="ae-btn" data-ae-st-test>▶ Testar música</button>' +
      '<button type="button" class="ae-btn ae-btn--ghost" data-ae-st-remove>Remover música</button>' +
      '</div>' +
      '<div class="ae-soundtrack-test" data-ae-st-test-host></div>' +
       '</fieldset></section>' +
      '<section class="ae-step ae-step--advanced" aria-labelledby="ae-advanced-title"><details class="ae-advanced"><summary id="ae-advanced-title">Opções avançadas: capítulos e edições anteriores</summary><div class="ae-advanced-body">' +
      (isObj(options.suggested)
        ? '<button type="button" class="ae-btn ae-btn--ghost" data-ae-suggested>Usar a sugestão da arena</button>' : '') +
      archiveOptions() +
      '<h3 class="ae-chapters-title">Capítulos <small>ligue, desligue e ordene</small></h3>' +
      '<ol class="ae-chapters" data-ae-chapters></ol>' +
       '<p class="ae-empty" data-ae-empty hidden>Nenhum capítulo nesta edição ainda. Use a sugestão da arena ou escolha uma edição anterior como modelo.</p></div></details></section></div>' +
       '<div class="ae-preview-col"><section class="ae-step" aria-labelledby="ae-step-3"><p class="ae-step-kicker">PASSO 3 DE 4</p><h3 id="ae-step-3">Veja como fica no celular</h3><div class="ae-device-toggle" role="group" aria-label="Prévia no mesmo palco público"><button type="button" class="is-active" data-ae-device="phone" aria-pressed="true">Mesmo palco 9:16</button><button type="button" data-ae-fullscreen>Ver em tela inteira</button></div>' +
      '<div class="ae-preview-frame is-phone"><div class="ae-preview-host" data-ae-preview></div></div>' +
      '<p class="ae-preview-note">Mesmo palco lógico 390×693 do público, só escalado. Confira capa e capítulo 4; aceite visual final pede screenshot do celular real.</p></section>' +
       '<section class="ae-step ae-step--publish" aria-labelledby="ae-step-4"><p class="ae-step-kicker">PASSO 4 DE 4</p><h3 id="ae-step-4">Publique quando estiver certo</h3><ul class="ae-checklist" data-ae-checklist></ul><div class="ae-actions">' +
      '<button type="button" class="ae-btn ae-btn--publish" data-ae-save="published">Publicar para todo mundo</button>' +
      '<button type="button" class="ae-btn ae-btn--draft" data-ae-save="draft">Salvar rascunho e terminar depois</button>' +
      '<button type="button" class="ae-btn" data-ae-preview-btn>Atualizar prévia</button>' +
      '<button type="button" class="ae-btn ae-btn--ghost" data-ae-copy>Copiar texto para WhatsApp</button>' +
      '</div></section>' +
      '<p class="ae-status" role="status" aria-live="polite" data-ae-status></p>' +
      '</div></div></section>';

    var root = host.querySelector('.arena-editor');
    var chaptersEl = host.querySelector('[data-ae-chapters]');
    var emptyEl = host.querySelector('[data-ae-empty]');
    var previewHost = host.querySelector('[data-ae-preview]');
    var statusEl = host.querySelector('[data-ae-status]');
    var previewApi = null;
    var previewTimer = null;
    var destroyed = false;
    var soundtrackTestPlayer = null;
    var stUrl = host.querySelector('[data-ae-st-url]');
    var stTitle = host.querySelector('[data-ae-st-title]');
    var stStart = host.querySelector('[data-ae-st-start]');
    var stEnd = host.querySelector('[data-ae-st-end]');
    var stVolume = host.querySelector('[data-ae-st-volume]');
    var stVolumeOut = host.querySelector('[data-ae-st-volume-out]');
    var stLoop = host.querySelector('[data-ae-st-loop]');
    var stError = host.querySelector('[data-ae-st-error]');
    var stTestHost = host.querySelector('[data-ae-st-test-host]');
    function fillSoundtrackFields(st) {
      st = normSoundtrack(st);
      stUrl.value = st ? st.url : '';
      stTitle.value = st ? st.title : '';
      stStart.value = st && st.startSeconds ? String(st.startSeconds) : '';
      stEnd.value = st && st.endSeconds != null ? String(st.endSeconds) : '';
      stVolume.value = String(st ? st.volume : 70);
      stVolumeOut.textContent = stVolume.value;
      stLoop.checked = !!(st && st.loop);
      stError.hidden = true;
      stError.textContent = '';
    }
    function readSoundtrack() {
      return parseSoundtrackInput({
        url: stUrl.value,
        title: stTitle.value,
        startSeconds: stStart.value === '' ? null : Number(stStart.value),
        endSeconds: stEnd.value === '' ? null : Number(stEnd.value),
        volume: Number(stVolume.value),
        loop: stLoop.checked
      });
    }
    function showSoundtrackError(msg) {
      stError.textContent = msg || '';
      stError.hidden = !msg;
      if (msg) status(msg);
    }
    function stopSoundtrackTest() {
      if (soundtrackTestPlayer) { soundtrackTestPlayer.destroy(); soundtrackTestPlayer = null; }
      if (stTestHost) stTestHost.innerHTML = '';
    }
    fillSoundtrackFields(soundtrackOf(draft));

    function status(msg) { statusEl.textContent = msg || ''; }
    function paintGuidance() {
      var issue = editorialIssue();
      var enabled = issue.chapters.filter(function (c) { return c.enabled !== false; }).length;
      var summary = host.querySelector('[data-ae-ready-summary]');
      if (summary) summary.innerHTML = '<b>' + esc(issue.title || 'Edição sem título') + '</b><span>' + enabled + ' capítulo(s) ligado(s)' + (issue.periodStart || issue.periodEnd ? ' · ' + esc(periodLabel(issue)) : '') + '</span>';
      var list = host.querySelector('[data-ae-checklist]');
      if (list) {
        var audit = auditStage(issue, 'weekly');
        var coverArt = audit.chapters.find(function (c) { return c.base === 'cover'; }) || audit.chapters[0];
        var spotlightArt = audit.chapters.find(function (c) { return c.base === 'member-spotlight'; });
        var medallions = audit.chapters.filter(function (c) { return c.artKind === 'medallion'; });
        var partials = arr(options.partialMembers);
        var current = isObj(options.currentPublished) ? options.currentPublished : null;
        var items = [
          [!!issue.title, issue.title ? 'Título pronto' : 'Falta dar um título'],
          [enabled > 0, enabled > 0 ? enabled + ' capítulo(s) na edição' : 'Ligue pelo menos um capítulo'],
          [!issue.soundtrackError, issue.soundtrackError ? 'Confira o link da música' : (issue.soundtrack ? 'Música: ' + issue.soundtrack.title : 'Música: sem música (publicar assim é uma escolha)')],
          [true, 'Arte da capa: ' + (coverArt ? coverArt.artLabel : 'sem arte')],
          [true, 'Arte do destaque: ' + (spotlightArt ? spotlightArt.artLabel : 'sem capítulo de destaque')],
          [true, medallions.length ? 'Medalhões assumidos: ' + medallions.map(function (c) { return c.artBrawler; }).join(', ') : 'Arte: nenhum medalhão nesta edição'],
          [partials.length === 0, partials.length ? 'Parcial nomeado: ' + partials.map(function (m) { return str(m.displayName || m.name) + (m.reason ? ' (' + m.reason + ')' : ''); }).join('; ') : 'Dados: nenhum perfil parcial informado'],
          [true, current ? 'No ar agora: ' + str(current.title, 'edição publicada') + (current.publishedAt ? ' · ' + fmtDate(current.publishedAt) : '') : 'No ar agora: nenhuma edição publicada'],
          [true, 'Rascunho nunca despublica a edição que está no ar'],
          [true, 'Prévia: mesmo palco 390×693; screenshot do celular real fecha o aceite visual']
        ];
        list.innerHTML = items.map(function (item) { return '<li class="' + (item[0] ? 'is-ok' : 'is-missing') + '">' + (item[0] ? '✓ ' : '! ') + esc(item[1]) + '</li>'; }).join('');
      }
    }
    function editorialIssue() {
      var out = clone(draft) || {};
      out.schemaVersion = 2;
      out.title = str(host.querySelector('[data-ae-issue-title]').value);
      out.subtitle = str(host.querySelector('[data-ae-issue-subtitle]').value);
      out.periodStart = host.querySelector('[data-ae-start]').value || draft.periodStart || null;
      out.periodEnd = host.querySelector('[data-ae-end]').value || draft.periodEnd || null;
      var cover = host.querySelector('[data-ae-cover]').value;
      if (cover) {
        var found = null;
        brawlers.forEach(function (b) { if (b.name === cover) found = b; });
        out.heroBrawler = found
          ? { id: found.id, key: found.key, name: found.name, imageUrl: found.imageUrl,
              imageUrl2: found.imageUrl2, imageUrl3: found.imageUrl3, modelImageUrl: found.modelImageUrl }
          : (isObj(draft.heroBrawler) && heroName() === cover ? clone(draft.heroBrawler) : { name: cover });
      } else out.heroBrawler = null;
      out.chapters = draft.chapters.map(function (ch) {
        var copy = clone(ch);
        if (copy.type === 'cover' || copy.type === 'final-card') copy.brawler = clone(out.heroBrawler);
        return copy;
      });
      var parsedSt = readSoundtrack();
      out.soundtrack = parsedSt.error ? null : parsedSt.soundtrack;
      out.soundtrackError = parsedSt.error || '';
      return out;
    }
    function renderChapters() {
      chaptersEl.innerHTML = draft.chapters.map(function (ch, i) {
        return chapterCard(ch, i, draft.chapters.length);
      }).join('');
      emptyEl.hidden = draft.chapters.length > 0;
    }
    function refreshPreview(announce) {
      if (destroyed) return;
      var keepIndex = previewApi ? previewApi.getIndex() : 0;
      var issue = editorialIssue();
      previewApi = mount(previewHost, { issue: issue, mode: 'weekly', embedded: true });
      if (previewApi && keepIndex) previewApi.goTo(Math.min(keepIndex, Math.max(0, issue.chapters.length - 1)));
      if (typeof options.onPreview === 'function') {
        try { options.onPreview(clone(issue)); } catch (e) { /* callback do coordenador */ }
      }
      paintGuidance();
      if (announce) status('Prévia atualizada. Nada foi publicado ainda.');
    }
    function schedulePreview() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(function () { refreshPreview(false); }, 450);
    }
    function validate(issue) {
      if (issue.soundtrackError) return issue.soundtrackError;
      if (!issue.title) return 'Dê um título para a edição antes de salvar.';
      var enabled = issue.chapters.filter(function (c) { return c.enabled !== false; });
      if (!enabled.length) return 'Ligue pelo menos um capítulo para a edição existir.';
      if (issue.periodStart && issue.periodEnd && issue.periodStart > issue.periodEnd) {
        return 'O período está invertido: o início vem depois do fim.';
      }
      return '';
    }
    function save(statusName) {
      var issue = editorialIssue();
      var problem = validate(issue);
      if (problem) {
        status(problem);
        showSoundtrackError(issue.soundtrackError || '');
        if (issue.soundtrackError) stUrl.focus();
        else if (!issue.title) host.querySelector('[data-ae-issue-title]').focus();
        return;
      }
      delete issue.soundtrackError;
      var coverName = issue.heroBrawler && issue.heroBrawler.name;
      var coverEntry = null;
      brawlers.forEach(function (b) { if (b.name === coverName) coverEntry = b; });
      /* Só o editorial viaja: título, período, capa, ordem, textos e música.
         Capítulos inteiros com valores estouravam o limite do servidor e o
         salvar falhava sempre. O servidor reconstrói os números reais. */
      var editorial = {
        title: issue.title,
        subtitle: issue.subtitle || '',
        periodStart: issue.periodStart || null,
        periodEnd: issue.periodEnd || null,
        heroBrawlerId: coverEntry ? (coverEntry.id != null ? coverEntry.id : coverEntry.key) : (coverName || null),
        soundtrack: issue.soundtrack || null,
        chapters: issue.chapters.map(function (ch) {
          return { id: ch.id, enabled: ch.enabled !== false, title: ch.title || '', description: ch.description || '' };
        }),
        editorial: {
          status: statusName,
          season: seasonLabel || null,
          updatedAt: new Date().toISOString(),
          soundtrack: issue.soundtrack || null
        }
      };
      if (typeof options.onSave === 'function') {
        var result;
        try { result = options.onSave(editorial, statusName); }
        catch (e) { status('Não foi possível salvar: ' + (e && e.message ? e.message : 'erro inesperado no editor.')); return; }
        if (result && typeof result.then === 'function') {
          var saveButtons = host.querySelectorAll('[data-ae-save]');
          saveButtons.forEach(function (b) { b.disabled = true; });
          status(statusName === 'published' ? 'Publicando…' : 'Salvando rascunho…');
          result.then(function () {
            status(statusName === 'published' ? 'Edição publicada para todo mundo.' : 'Rascunho salvo. A edição ainda não está pública.');
          }).catch(function (e) { status('Não foi possível ' + (statusName === 'published' ? 'publicar' : 'salvar o rascunho') + ': ' + (e && e.message ? e.message : 'o servidor não respondeu. Confira a conexão e tente de novo.')); }).finally(function () {
            saveButtons.forEach(function (b) { b.disabled = false; });
          });
          return;
        }
      }
      status(statusName === 'published' ? 'Edição pronta para publicar.' : 'Rascunho pronto.');
    }
    function loadIssue(source, label) {
      var incoming = clone(source) || {};
      /* modelo traz palavras e ordem; valores atuais são preservados por id */
      var currentById = {};
      draft.chapters.forEach(function (ch) { currentById[ch.id] = ch; });
      draft.title = incoming.title || draft.title;
      draft.subtitle = incoming.subtitle || draft.subtitle;
      draft.soundtrack = soundtrackOf(incoming);
      stopSoundtrackTest();
      fillSoundtrackFields(draft.soundtrack);
      if (incoming.heroBrawler) draft.heroBrawler = incoming.heroBrawler;
      if (Array.isArray(incoming.chapters) && incoming.chapters.length) {
        draft.chapters = incoming.chapters.map(function (ch, i) {
          ch = isObj(ch) ? ch : {};
          if (!ch.id) ch.id = 'cap-' + (i + 1);
          var current = currentById[ch.id];
          if (current) {
            ['value', 'unit', 'items', 'series', 'coverage', 'source', 'brawler'].forEach(function (k) {
              if (current[k] != null) ch[k] = clone(current[k]);
            });
          }
          if (ch.enabled == null) ch.enabled = ch.hidden !== true;
          return ch;
        });
      }
      host.querySelector('[data-ae-issue-title]').value = draft.title || '';
      host.querySelector('[data-ae-issue-subtitle]').value = draft.subtitle || '';
      host.querySelector('[data-ae-cover]').innerHTML = coverOptions();
      renderChapters();
      refreshPreview(false);
      status(label);
    }

    root.addEventListener('input', function (ev) {
      var t = ev.target;
      var card = t.closest('[data-ae-chapter]');
      if (card) {
        var ch = draft.chapters[Number(card.getAttribute('data-ae-chapter'))];
        if (!ch) return;
        if (t.hasAttribute('data-ae-title')) ch.title = t.value;
        if (t.hasAttribute('data-ae-desc')) ch.description = t.value;
        schedulePreview();
        return;
      }
      if (t.closest('[data-ae-issue-title],[data-ae-issue-subtitle],[data-ae-start],[data-ae-end]')) {
        schedulePreview();
      }
      if (t.closest('[data-ae-soundtrack]')) {
        if (t === stVolume) stVolumeOut.textContent = stVolume.value;
        showSoundtrackError('');
        schedulePreview();
      }
    }, sig);
    root.addEventListener('change', function (ev) {
      var t = ev.target;
      var card = t.closest('[data-ae-chapter]');
      if (card && t.hasAttribute('data-ae-enabled')) {
        var ch = draft.chapters[Number(card.getAttribute('data-ae-chapter'))];
        if (ch) {
          ch.enabled = t.checked;
          card.classList.toggle('is-off', !t.checked);
          schedulePreview();
        }
        return;
      }
      if (t.hasAttribute('data-ae-cover')) schedulePreview();
    }, sig);
    root.addEventListener('click', function (ev) {
      var t = ev.target;
      var card = t.closest('[data-ae-chapter]');
      if (card && (t.closest('[data-ae-up]') || t.closest('[data-ae-down]'))) {
        var i = Number(card.getAttribute('data-ae-chapter'));
        var j = t.closest('[data-ae-up]') ? i - 1 : i + 1;
        if (j < 0 || j >= draft.chapters.length) return;
        var tmp = draft.chapters[i];
        draft.chapters[i] = draft.chapters[j];
        draft.chapters[j] = tmp;
        renderChapters();
        refreshPreview(false);
        var moved = chaptersEl.querySelector('[data-ae-chapter="' + j + '"] ' +
          (t.closest('[data-ae-up]') ? '[data-ae-up]' : '[data-ae-down]'));
        if (moved && !moved.disabled) moved.focus();
        status('Capítulo movido para a posição ' + (j + 1) + '.');
        return;
      }
      if (t.closest('[data-ae-st-test]')) {
        var parsedTest = readSoundtrack();
        if (parsedTest.error) { showSoundtrackError(parsedTest.error); stUrl.focus(); return; }
        if (!parsedTest.soundtrack) {
          showSoundtrackError('Cole um link do YouTube para testar a música, ou deixe vazio para a edição ficar sem música.');
          stUrl.focus();
          return;
        }
        showSoundtrackError('');
        stopSoundtrackTest();
        soundtrackTestPlayer = mountSoundtrackPlayer(stTestHost, parsedTest.soundtrack, { autoplay: true });
        status('Testando no tocador oficial do YouTube. Confira início, fim e volume antes de publicar.');
        return;
      }
      if (t.closest('[data-ae-st-remove]')) {
        stopSoundtrackTest();
        fillSoundtrackFields(null);
        schedulePreview();
        status('Música removida desta edição.');
        return;
      }
      if (t.closest('[data-ae-preview-btn]')) { refreshPreview(true); return; }
      if (t.closest('[data-ae-suggested]') && isObj(options.suggested)) {
        loadIssue(options.suggested, 'Sugestão aplicada. Confira a prévia antes de publicar.');
        return;
      }
      if (t.closest('[data-ae-load-archive]')) {
        var sel = host.querySelector('[data-ae-archive]');
        var picked = sel && sel.value !== '' ? archive[Number(sel.value)] : null;
        if (!picked) { status('Escolha uma edição anterior para usar como modelo.'); return; }
        loadIssue(picked, 'Modelo aplicado, com os números atuais da arena.');
        return;
      }
      if (t.closest('[data-ae-copy]')) {
        var issue = editorialIssue();
        copyText(issueText(normIssue(issue, 'weekly'))).then(function () {
          status('Texto copiado, pronto para colar no WhatsApp.');
        }).catch(function () { status('Não deu para copiar automaticamente neste aparelho.'); });
        return;
      }
      if (t.closest('[data-ae-fullscreen]')) {
        var frameEl = host.querySelector('.ae-preview-frame');
        if (frameEl && frameEl.requestFullscreen) frameEl.requestFullscreen().catch(function () { status('Tela inteira não abriu neste navegador; a prévia continua no mesmo palco 390×693.'); });
        else status('Tela inteira indisponível aqui; a prévia continua no mesmo palco 390×693.');
        return;
      }
      var deviceBtn = t.closest('[data-ae-device]');
      if (deviceBtn) {
        var device = deviceBtn.getAttribute('data-ae-device');
        host.querySelectorAll('[data-ae-device]').forEach(function (b) {
          var on = b === deviceBtn; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on));
        });
        var frame = host.querySelector('.ae-preview-frame');
        if (frame) { frame.classList.toggle('is-phone', device === 'phone'); frame.classList.toggle('is-desktop', device === 'desktop'); }
        status('Prévia no mesmo palco lógico 390×693 do público.');
        return;
      }
      var saveBtn = t.closest('[data-ae-save]');
      if (saveBtn) save(saveBtn.getAttribute('data-ae-save'));
      if (t.closest('[data-ae-delete-archive]')) {
        var delSel = host.querySelector('[data-ae-archive]');
        var pickedDel = delSel && delSel.value !== '' ? archive[Number(delSel.value)] : null;
        if (!pickedDel || !pickedDel.id) { status('Escolha uma edição na lista para apagar.'); return; }
        var isPublished = pickedDel.status === 'PUBLISHED';
        var labelDel = str(pickedDel.title, 'esta edição');
        var sure = window.confirm(isPublished
          ? 'Apagar a edição publicada "' + labelDel + '"? Ela some da home e da página do Jornal para todo mundo. Os dados dos membros não são apagados. Você pode criar e publicar uma nova edição depois.'
          : 'Apagar o rascunho "' + labelDel + '"? Ele some da administração. Os dados dos membros não são apagados.');
        if (!sure) { status('Apagar cancelado. A edição continua como está.'); return; }
        if (typeof options.onDelete !== 'function') { status('Apagar edição não está disponível nesta tela.'); return; }
        status('Apagando edição…');
        Promise.resolve(options.onDelete(pickedDel)).then(function () {
          status(isPublished ? 'Edição publicada apagada. O Jornal saiu do site público.' : 'Rascunho apagado.');
        }).catch(function (e) {
          status('Não foi possível apagar: ' + (e && e.message ? e.message : 'o servidor não respondeu. Confira a conexão e tente de novo.'));
        });
      }
    }, sig);

    renderChapters();
    refreshPreview(false);
    var api = {
      getIssue: function () { return editorialIssue(); },
      refreshPreview: function () { refreshPreview(true); },
      destroy: function () { destroy(host); }
    };
    editors.set(host, {
      ac: ac,
      cleanup: function () {
        destroyed = true;
        clearTimeout(previewTimer);
        stopSoundtrackTest();
        destroy(previewHost);
      },
      api: api
    });
    return api;
  }

  function destroy(host) {
    if (!host) return;
    var m = mounts.get(host);
    if (m) {
      m.state.destroyed = true;
      clearInterval(m.state.timer);
      if (m.cleanup) m.cleanup();
      if (m.ac) m.ac.abort();
      mounts.delete(host);
    }
    var e = editors.get(host);
    if (e) {
      e.cleanup();
      if (e.ac) e.ac.abort();
      editors.delete(host);
    }
    host.innerHTML = '';
  }

  window.StarParkJournalReplay = {
    mount: mount,
    mountEditor: mountEditor,
    destroy: destroy,
    auditStage: auditStage,
    measureStageDom: measureStageDom,
    parseYouTubeLink: parseYouTubeLink,
    parseSoundtrackInput: parseSoundtrackInput,
    rememberJournalOrigin: rememberJournalOrigin
  };
})();
