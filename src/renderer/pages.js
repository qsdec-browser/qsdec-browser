/* QSDEC Browser — внутренние страницы: стартовая, настройки, закладки, история, загрузки, заметки, мастер */
(function () {
  'use strict';
  const PA = () => window.PA;
  const PROJECT_META = window.QSDECProject || {};
  const PROJECT_URL = PROJECT_META.GITHUB_URL || 'https://github.com/qsdec-browser/qsdec-browser';
  const PROJECT_RELEASES_URL = PROJECT_META.RELEASES_URL || (PROJECT_URL + '/releases');
  const PROJECT_DISPLAY = PROJECT_URL.replace(/^https?:\/\//i, '');
  function mount(el, html) {
    el.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    const root = wrap.firstElementChild || wrap;
    el.appendChild(root);
    return root;
  }
  function debounce(fn, ms) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }
  function nested(path, val) {
    const parts = path.split('.');
    const out = {};
    let cur = out;
    for (let i = 0; i < parts.length - 1; i++) { cur[parts[i]] = {}; cur = cur[parts[i]]; }
    cur[parts[parts.length - 1]] = val;
    return out;
  }
  function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
  function Lp(ru, en) { const A = PA(); return A.state && A.state.lang === 'en' ? en : ru; }
  function hlText(text, query) {
    const A = PA();
    const s = String(text == null ? '' : text);
    const q = String(query || '').trim().toLowerCase();
    if (!q || q.length < 2) return A.esc(s);
    const low = s.toLowerCase();
    let out = ''; let i = 0;
    while (i < s.length) {
      const j = low.indexOf(q, i);
      if (j < 0) { out += A.esc(s.slice(i)); break; }
      out += A.esc(s.slice(i, j)) + '<mark class="hl">' + A.esc(s.slice(j, j + q.length)) + '</mark>';
      i = j + q.length;
    }
    return out;
  }
  function dateRangeStart(key) {
    if (key === 'today') { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
    if (key === '7') return Date.now() - 7 * 86400000;
    if (key === '30') return Date.now() - 30 * 86400000;
    return 0;
  }
  function dateFilterChips(current) {
    return `<div class="tabs-line">${[['all', Lp('За всё время', 'All time')], ['today', Lp('Сегодня', 'Today')], ['7', Lp('7 дней', '7 days')], ['30', Lp('30 дней', '30 days')]].map(([k, l]) => `<button class="tab-pill${current === k ? ' active' : ''}" data-date="${k}">${PA().esc(l)}</button>`).join('')}</div>`;
  }

  // ======================================================================
  // Стартовая страница
  // ======================================================================

  const NSV_FOCUS_TOTAL = 25 * 60;
  const nsvFocus = { running: false, remaining: NSV_FOCUS_TOTAL, endAt: 0, timer: null };
  function fmtFocus(sec) { sec = Math.max(0, Math.ceil(Number(sec) || 0)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
  function nsvFocusRemaining() { return nsvFocus.running ? Math.max(0, Math.ceil((nsvFocus.endAt - Date.now()) / 1000)) : nsvFocus.remaining; }
  function paintNsvFocus() {
    const remain = nsvFocusRemaining();
    const pct = Math.max(0, Math.min(100, (1 - remain / NSV_FOCUS_TOTAL) * 100));
    for (const panel of document.querySelectorAll('.nsv-focus')) {
      const timeEl = panel.querySelector('.nsv-focus-time'); if (timeEl) timeEl.textContent = fmtFocus(remain);
      const fill = panel.querySelector('.nsv-focus-fill'); if (fill) fill.style.width = pct.toFixed(2) + '%';
      const orb = panel.querySelector('.nsv-focus-orb'); if (orb) orb.style.setProperty('--fp', pct.toFixed(2) + '%');
      const toggle = panel.querySelector('[data-nsv-focus="toggle"]'); if (toggle) toggle.textContent = nsvFocus.running ? Lp('Пауза', 'Pause') : (remain <= 0 ? Lp('Ещё раз', 'Again') : (pct > 0 ? Lp('Продолжить', 'Resume') : Lp('Начать фокус', 'Start focus')));
      const stateEl = panel.querySelector('.nsv-focus-state'); if (stateEl) stateEl.textContent = remain <= 0 ? Lp('Сессия завершена — можно отдохнуть', 'Session complete — time to rest') : nsvFocus.running ? Lp('Фокус идёт · оставайтесь в потоке', 'Focus in progress · stay in flow') : (pct > 0 ? Lp('Сессия на паузе', 'Session paused') : Lp('25 минут глубокой работы', '25 minutes of deep work'));
      panel.classList.toggle('is-running', nsvFocus.running);
      panel.classList.toggle('is-done', remain <= 0);
    }
  }
  function ensureNsvFocusTicker() {
    if (nsvFocus.timer) return;
    nsvFocus.timer = setInterval(() => {
      if (nsvFocus.running) {
        nsvFocus.remaining = Math.max(0, Math.ceil((nsvFocus.endAt - Date.now()) / 1000));
        if (nsvFocus.remaining <= 0) {
          nsvFocus.running = false; nsvFocus.remaining = 0;
          try { const A = PA(); if (A && A.toast) A.toast(Lp('Aurora Focus: сессия завершена ✦', 'Aurora Focus: session complete ✦'), 'ok'); } catch {}
        }
      }
      paintNsvFocus();
    }, 500);
  }
  function bindNsvFocus(root) {
    const panel = root.querySelector('.nsv-focus'); if (!panel) return;
    ensureNsvFocusTicker();
    const toggle = panel.querySelector('[data-nsv-focus="toggle"]'); if (toggle) toggle.addEventListener('click', () => {
      const remain = nsvFocusRemaining();
      if (nsvFocus.running) { nsvFocus.remaining = remain; nsvFocus.running = false; }
      else { if (remain <= 0) nsvFocus.remaining = NSV_FOCUS_TOTAL; nsvFocus.endAt = Date.now() + nsvFocus.remaining * 1000; nsvFocus.running = true; }
      paintNsvFocus();
    });
    const reset = panel.querySelector('[data-nsv-focus="reset"]'); if (reset) reset.addEventListener('click', () => {
      nsvFocus.running = false; nsvFocus.remaining = NSV_FOCUS_TOTAL; nsvFocus.endAt = 0; paintNsvFocus();
    });
    paintNsvFocus();
  }

  async function renderNewTab(el, tab) {
    const A = PA(); const t = A.t;
    const seq = ++tab._seq;
    const eng = A.getEngine();
    const engineItems = (typeof A.allEngines === 'function' ? A.allEngines() : [
      ...Object.keys(A.BUILTIN_ENGINES).map((id) => ({ id, name: t(A.BUILTIN_ENGINES[id].key), key: A.BUILTIN_ENGINES[id].key })),
      ...((A.state.settings.search && A.state.settings.search.customEngines) || []).map((e) => ({ id: e.id, name: e.name, key: '' })),
    ]).map((e) => ({ id: e.id, name: e.name, key: e.key || '' }));
    const now = new Date();
    const hour = now.getHours();
    const gk = hour >= 5 && hour < 12 ? 'greetMorning' : hour >= 12 && hour < 18 ? 'greetDay' : hour >= 18 && hour < 23 ? 'greetEvening' : 'greetNight';
    const greet = t(gk); const name = (A.state.settings.userName || '').trim();
    const greeting = name ? t('greetWithName', { greet, name }) : t('greetPlain', { greet });
    const showName = A.state.settings.search.showEngineName !== false;
    const ph = showName ? t('ntPlaceholder', { engine: A.engineName(eng) }) : t('addressPlaceholder');
    const nsv = !!(A.state.settings.nsv && A.state.settings.nsv.enabled === true);
    const startPage = A.state.settings.startPage || {};
    const startBg = startPage.background || 'default';
    const gridCols = String(startPage.gridColumns || 'auto');
    const colsClass = /^[456]$/.test(gridCols) ? ' cols-' + gridCols : '';
    const nsvWidgets = nsv && !(A.state.settings.nsv && A.state.settings.nsv.widgets === false);
    const dayPct = ((hour * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400) * 100;
    const dayPhase = hour >= 5 && hour < 12 ? Lp('Утро', 'Morning') : hour >= 12 && hour < 18 ? Lp('День', 'Day') : hour >= 18 && hour < 23 ? Lp('Вечер', 'Evening') : Lp('Ночь', 'Night');
    const stars = Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--y:${(i * 61 + 7) % 100}%;--s:${(i % 3) + 1}px;--d:${(i % 7) + 3}s;--o:${(((i % 5) + 3) / 10).toFixed(1)}"></i>`).join('');
    const nsvBackdrop = nsv ? `<div class="nsv-aurora" aria-hidden="true"><span class="nsv-orb nsv-orb-1"></span><span class="nsv-orb nsv-orb-2"></span><span class="nsv-orb nsv-orb-3"></span><span class="nsv-orb nsv-orb-4"></span><div class="nsv-mesh"></div><div class="nsv-stars">${stars}</div><div class="nsv-horizon"></div></div>` : '';
    const clockHtml = nsv ? `<div class="nt-clock nsv-clock" data-nt-block="clock" style="--day-progress:${dayPct.toFixed(2)}">
        <div class="nsv-clock-aura" aria-hidden="true"></div>
        <div class="nsv-clock-digits"><span class="nt-time nsv-time">${A.fmtTime(now)}</span><span class="nsv-sec">:${pad2(now.getSeconds())}</span></div>
        <div class="nsv-clock-bottom">
          <span class="nt-date nsv-date">${A.esc(A.fmtDateFull(now))}</span>
          <span class="nsv-clock-meta"><span class="nsv-clock-phase">${A.esc(dayPhase)}</span><span class="nsv-day-progress"><span class="nsv-day-track"><span class="nsv-day-fill" style="width:${dayPct.toFixed(2)}%"></span></span><span class="nsv-day-pct">${Math.floor(dayPct)}%</span></span></span>
        </div>
      </div>` : `<div class="nt-clock" data-nt-block="clock"><div class="nt-time">${A.fmtTime(now)}</div><div class="nt-date">${A.esc(A.fmtDateFull(now))}</div></div>`;
    const weatherHtml = `<div class="nt-weather${nsv ? ' nsv-weather' : ''}" id="nt-weather" data-nt-corner="weather" data-show="${startPage.showWeather === true ? '1' : '0'}" role="status" aria-live="polite"></div>`;
    const greetingHtml = nsv ? `<div class="nt-greeting nsv-greeting" data-nt-block="greeting"><span class="nsv-greet-line"></span><span>${A.esc(greeting)}</span></div>` : `<div class="nt-greeting" data-nt-block="greeting">${A.esc(greeting)}</div>`;
    const widgetsHtml = nsvWidgets ? `<div class="nsv-widgets" data-nt-block="widgets">
      <div class="nsv-widget"><span class="nsv-widget-ic">${A.svg('tabs', 16)}</span><div><div class="nsv-widget-val">${A.state.tabs.length}</div><div class="nsv-widget-lbl">${A.esc(Lp('вкладок', 'tabs'))}</div></div></div>
      <div class="nsv-widget"><span class="nsv-widget-ic">${A.svg('bookmarks', 16)}</span><div><div class="nsv-widget-val">${(A.state.bookmarks || []).length}</div><div class="nsv-widget-lbl">${A.esc(Lp('закладок', 'bookmarks'))}</div></div></div>
      <div class="nsv-widget"><span class="nsv-widget-ic">${A.svg('bolt', 16)}</span><div><div class="nsv-widget-val">25</div><div class="nsv-widget-lbl">${A.esc(Lp('минут фокуса', 'focus minutes'))}</div></div></div>
    </div>` : '';
    const root = mount(el, `<div class="nt-page${nsv ? ' nsv-page' : ''}" data-start-bg="${A.esc(startBg)}">${nsvBackdrop}<div class="nt-inner">
      ${clockHtml}
      ${greetingHtml}
      <form class="nt-search${nsv ? ' nsv-search' : ''}" data-nt-block="search" autocomplete="off">
        <input class="nt-search-input" type="text" spellcheck="false" placeholder="${A.esc(ph)}">
        <button class="nt-search-btn" type="submit" title="${A.esc(t('ntSearchBtn'))}">${A.svg('search', 18)}</button>
      </form>
      ${widgetsHtml}
      <div class="nt-rss" id="nt-rss-widget" data-nt-block="rss"></div>
      <div class="nt-links${nsv ? ' nsv-links' : ''}${colsClass}" data-nt-block="links"></div>
    </div>${weatherHtml}${showName ? `<div class="nt-footer${nsv ? ' nsv-footer' : ''}" data-nt-corner="footer"><div class="nt-engine-picker${nsv ? ' nsv-engine-picker' : ''}"><button class="nt-engine-chip${nsv ? ' nsv-engine-chip' : ''}" id="nt-engine-chip" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="nt-engine-menu" title="${A.esc(t('setSearchEngine'))}">${A.svg('search', 12)}<span class="nt-engine-chip-name">${A.esc(A.engineName(eng))}</span>${A.svg('chevDown', 12)}</button><div class="nt-engine-menu${nsv ? ' nsv-engine-menu' : ''}" id="nt-engine-menu" role="menu" hidden></div></div></div>` : ''}</div>`);
    try { if (window.V13 && typeof window.V13.applyHomeLayout === 'function') window.V13.applyHomeLayout(root); } catch {}
    const customBg = (startBg === 'custom' && startPage.customBackground) ? startPage.customBackground : '';
    if (customBg) root.style.backgroundImage = `url("${customBg}")`;
    const nsvWp = nsv && A.state.settings.v10 && A.state.settings.v10.nsv && A.state.settings.v10.nsv.wallpaper;
    if (nsvWp) { root.classList.add('nsv-has-wallpaper'); root.style.backgroundImage = `url("${nsvWp}")`; }
    const wEl = root.querySelector('#nt-weather');
    if (wEl && wEl.dataset.show === '1') {
      const wCity = (A.state.settings.weather && A.state.settings.weather.city) || 'Москва';
      const wIcon = (codeRaw) => { const code = Number(codeRaw); return code === 0 ? '☀' : code <= 2 ? '⛅' : code === 3 ? '☁' : (code >= 45 && code <= 48) ? '🌫' : (code >= 71 && code <= 86) ? '❄' : code >= 95 ? '⛈' : '🌧'; };
      const wDesc = (codeRaw) => {
        const code = Number(codeRaw);
        if (code === 0) return Lp('Ясно', 'Clear');
        if (code === 1) return Lp('Преимущественно ясно', 'Mainly clear');
        if (code === 2) return Lp('Переменная облачность', 'Partly cloudy');
        if (code === 3) return Lp('Пасмурно', 'Overcast');
        if (code === 45 || code === 48) return Lp('Туман', 'Fog');
        if (code >= 51 && code <= 57) return Lp('Морось', 'Drizzle');
        if (code >= 61 && code <= 67) return Lp('Дождь', 'Rain');
        if (code >= 71 && code <= 77) return Lp('Снег', 'Snow');
        if (code >= 80 && code <= 82) return Lp('Ливень', 'Rain showers');
        if (code === 85 || code === 86) return Lp('Снегопад', 'Snow showers');
        if (code >= 95) return Lp('Гроза', 'Thunderstorm');
        return Lp('Облачно', 'Cloudy');
      };
      const sgn = (v) => (v > 0 ? '+' : '') + v + '°';
      A.invoke('weather:get', { city: wCity }).then((r) => {
        if (r && r.ok) {
          const c = r.current || {};
          const temp = Math.round(Number(c.temperature_2m) || 0);
          const deg = sgn(temp) + 'C';
          const hasFeels = c.apparent_temperature !== undefined && c.apparent_temperature !== null && Number.isFinite(Number(c.apparent_temperature));
          const feels = hasFeels ? Math.round(Number(c.apparent_temperature)) : null;
          const hasWind = c.wind_speed_10m !== undefined && c.wind_speed_10m !== null && Number.isFinite(Number(c.wind_speed_10m));
          const wind = hasWind ? Math.round(Number(c.wind_speed_10m)) : null;
          const d = r.daily || {};
          const days = Array.isArray(d.time) ? d.time.map((iso, i) => ({ iso, max: Math.round(Number((d.temperature_2m_max || [])[i]) || 0), min: Math.round(Number((d.temperature_2m_min || [])[i]) || 0), code: (d.weather_code || [])[i] })) : [];
          const rows = days.map((x, i) => {
            let label = '';
            try { if (i === 0) label = Lp('Сегодня', 'Today'); else if (i === 1) label = Lp('Завтра', 'Tomorrow'); else label = new Intl.DateTimeFormat(A.state.lang === 'en' ? 'en-GB' : 'ru-RU', { weekday: 'short' }).format(new Date(x.iso + 'T12:00:00')); } catch { label = x.iso.slice(5); }
            return `<span class="nt-wday"><span class="nt-wday-l">${A.esc(label)}</span><span class="nt-wday-i" aria-hidden="true">${wIcon(x.code)}</span><span class="nt-wday-d">${A.esc(wDesc(x.code))}</span><span class="nt-wday-t">${sgn(x.min)} / ${sgn(x.max)}</span></span>`;
          }).join('');
          const nowParts = [Lp('Сейчас', 'Now') + ': ' + deg];
          if (feels !== null) nowParts.push(Lp('ощущается как ', 'feels like ') + sgn(feels));
          if (wind !== null) nowParts.push(Lp('ветер ', 'wind ') + wind + ' ' + Lp('м/с', 'm/s'));
          const daysHtml = days.length ? `<div class="nt-weather-days" role="tooltip"><div class="nt-weather-pop-head"><span class="nt-weather-pop-title">${A.esc(wCity)} · ${A.esc(wDesc(c.weather_code))}</span><span class="nt-weather-pop-now">${A.esc(nowParts.join(' · '))}</span></div>${rows}</div>` : '';
          wEl.innerHTML = `<span class="nt-weather-now"><span class="nt-weather-ic" aria-hidden="true">${wIcon(c.weather_code)}</span><span class="nt-weather-val">${A.esc(deg)}</span><span class="nt-weather-city">${A.esc(wCity)}</span></span>${daysHtml}`;
          wEl.removeAttribute('title');
          try { wEl.tabIndex = days.length ? 0 : -1; } catch {}
        }
      }).catch(() => {});
    }
    const input = root.querySelector('.nt-search-input');
    const linksEl = root.querySelector('.nt-links');
    root.querySelector('.nt-search').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = input.value.trim(); if (!v) return;
      const url = A.normalizeInput(v); if (!url) return;
      if (typeof A.maybeWarnSearch === 'function') { const handled = await A.maybeWarnSearch(v, url); if (handled) return; }
      A.navigateActiveTab(url);
    });
    const picker = root.querySelector('.nt-engine-picker');
    const chip = root.querySelector('#nt-engine-chip');
    const engineMenu = root.querySelector('#nt-engine-menu');
    const closeEngineMenu = () => {
      if (!chip || !engineMenu) return;
      engineMenu.hidden = true;
      chip.setAttribute('aria-expanded', 'false');
      picker.classList.remove('is-open');
    };
    const engineMenuOpen = () => !!(engineMenu && !engineMenu.hidden);
    const setEngine = async (id) => {
      if (!id || A.state.settings.search.engine === id) { closeEngineMenu(); return; }
      await A.saveSettings({ search: { engine: id } });
      const cur = A.state.tabs.find((x) => x.id === tab.id);
      if (cur && cur.internalEl) renderNewTab(cur.internalEl, cur);
    };
    if (chip && engineMenu) {
      engineMenu.innerHTML = engineItems.map((e) => `<button class="nt-engine-option${A.state.settings.search.engine === e.id ? ' active' : ''}" type="button" role="menuitemradio" aria-checked="${A.state.settings.search.engine === e.id}" data-engine-id="${A.esc(e.id)}"><span class="nt-engine-option-name">${A.esc(e.name)}</span>${A.state.settings.search.engine === e.id ? A.svg('check', 14) : ''}</button>`).join('');
      engineMenu.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const b = ev.target.closest && ev.target.closest('[data-engine-id]');
        if (b) setEngine(b.dataset.engineId);
      });
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (engineMenuOpen()) { closeEngineMenu(); return; }
        engineMenu.hidden = false;
        chip.setAttribute('aria-expanded', 'true');
        picker.classList.add('is-open');
      });
      picker.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && engineMenuOpen()) { e.preventDefault(); closeEngineMenu(); chip.focus(); }
      });
      root.addEventListener('click', (e) => { if (engineMenuOpen() && !picker.contains(e.target)) closeEngineMenu(); });
      if (typeof AbortController !== 'undefined') {
        if (tab._engineAbort) { try { tab._engineAbort.abort(); } catch {} }
        tab._engineAbort = new AbortController();
        const onOutside = (e) => {
          if (!root.isConnected) { try { tab._engineAbort.abort(); } catch {} return; }
          if (engineMenuOpen() && !picker.contains(e.target)) closeEngineMenu();
        };
        document.addEventListener('pointerdown', onOutside, { signal: tab._engineAbort.signal });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && engineMenuOpen()) { closeEngineMenu(); chip.focus(); } }, { signal: tab._engineAbort.signal });
      }
    }
    await renderQuickLinks(linksEl, tab, seq);
    if (A.state.activeId === tab.id && tab._seq === seq) {
      setTimeout(() => { try { if (A.state.activeId === tab.id) input.focus(); } catch {} }, 40);
    }
  }

  function safeTileIcon(u) {
    return typeof u === 'string' && u.length < 300000 && /^(data:image\/(png|jpeg|webp|gif|bmp);|https?:\/\/)/i.test(u);
  }

  async function renderQuickLinks(linksEl, tab, seq) {
    const A = PA(); const t = A.t; const s = A.state.settings;
    const pinned = (s.pinnedQuickLinks || []).slice();
    const hidden = new Set(s.hiddenQuickLinks || []);
    const count = Number(s.startPage.quickLinksCount) || 12;
    let top = [];
    try { top = await A.invoke('history:top', { limit: 100 }); } catch {}
    if (seq !== tab._seq) return;
    const pinnedUrls = new Set(pinned.map((p) => p.url));
    const auto = (top || []).filter((x) => !pinnedUrls.has(x.url) && !hidden.has(x.url)).slice(0, Math.max(0, count - pinned.length));
    const tiles = [
      ...pinned.map((p) => ({ url: p.url, title: p.title || A.hostOf(p.url), pinned: true, icon: safeTileIcon(p.icon) ? p.icon : '' })),
      ...auto.map((a) => ({ url: a.url, title: a.title || A.hostOf(a.url), pinned: false, icon: '' })),
    ];
    const avatarHtml = (it) => {
      const host = A.hostOf(it.url);
      if (it.icon) return `<span class="nt-avatar nt-avatar-custom"><img src="${A.esc(it.icon)}" alt="" draggable="false"></span>`;
      return `<span class="nt-avatar" style="background:${A.colorFor(host || it.url)}">${A.esc(A.letterFor(it.title || host))}</span>`;
    };
    const html = tiles.map((it, i) => `<div class="nt-tile${it.pinned ? ' pinned' : ''}" data-i="${i}">
        <button class="nt-pin" data-pin="${i}" title="${A.esc(t(it.pinned ? 'ntUnpin' : 'ntPin'))}">${A.svg('pin', 13)}</button>
        ${avatarHtml(it)}
        <span class="nt-name">${A.esc(it.title)}</span>
      </div>`).join('') + `<div class="nt-tile add"><button class="nt-add-btn" data-add="1">${A.svg('plus', 22)}<span class="nt-name">${A.esc(t('ntAddLink'))}</span></button></div>`;
    linksEl.innerHTML = html;
    const refresh = () => { if (tab.isInternal && tab.route === 'newtab' && tab.internalEl) renderNewTab(tab.internalEl, tab); };
    const editTile = async (it) => {
      const res = await A.promptModal({ title: t('ntEditTitle'), okLabel: t('save'), fields: [
        { name: 'title', label: t('fieldName'), value: it.title || '' },
        { name: 'url', label: t('fieldUrl'), value: it.url || '' },
      ]});
      if (!res) return;
      const raw = String(res.url || '').trim(); if (!raw) return;
      const norm = A.normalizeInput(raw);
      if (!norm || norm.startsWith('qsdec://')) { A.toast(t('invalidHost'), 'error'); return; }
      const title = String(res.title || '').trim() || A.hostOf(norm) || norm;
      const list = (A.state.settings.pinnedQuickLinks || []).slice();
      const hidden = (A.state.settings.hiddenQuickLinks || []).filter((u) => u !== norm && u !== it.url);
      const idx = list.findIndex((p) => p.url === it.url);
      if (idx >= 0) {
        const cur = list[idx];
        const next = { ...cur, url: norm, title };
        if (norm !== it.url) delete next.icon;
        list[idx] = next;
        for (let k = list.length - 1; k >= 0; k--) { if (k !== idx && list[k].url === norm) list.splice(k, 1); }
      } else {
        const ex = list.findIndex((p) => p.url === norm);
        if (ex >= 0) list[ex] = { ...list[ex], title };
        else list.push({ url: norm, title });
      }
      await A.saveSettings({ pinnedQuickLinks: list, hiddenQuickLinks: hidden });
      refresh();
    };
    const deleteTile = async (it) => {
      const list = (A.state.settings.pinnedQuickLinks || []).slice();
      const hidden = (A.state.settings.hiddenQuickLinks || []).slice();
      if (it.pinned) { const k = list.findIndex((p) => p.url === it.url); if (k >= 0) list.splice(k, 1); }
      else if (!hidden.includes(it.url)) hidden.push(it.url);
      await A.saveSettings({ pinnedQuickLinks: list, hiddenQuickLinks: hidden });
      refresh();
    };
    const pickPhoto = (it) => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp'; input.style.display = 'none';
      document.body.appendChild(input);
      const cleanup = () => { try { input.remove(); } catch {} };
      input.addEventListener('change', () => {
        const f = input.files && input.files[0]; cleanup();
        if (!f) return;
        if (!/^image\//i.test(f.type) || f.size > 20 * 1024 * 1024) { A.toast(t('ntPhotoBad'), 'error'); return; }
        const reader = new FileReader();
        reader.onerror = () => A.toast(t('ntPhotoBad'), 'error');
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => A.toast(t('ntPhotoBad'), 'error');
          img.onload = async () => {
            try {
              const size = 128;
              const c = document.createElement('canvas'); c.width = size; c.height = size;
              const ctx = c.getContext('2d');
              const sw = img.naturalWidth || img.width; const sh = img.naturalHeight || img.height;
              const m = Math.min(sw, sh);
              ctx.drawImage(img, (sw - m) / 2, (sh - m) / 2, m, m, 0, 0, size, size);
              let data = c.toDataURL('image/webp', 0.86);
              if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/png');
              if (data.length > 300000) data = c.toDataURL('image/jpeg', 0.8);
              const list = (A.state.settings.pinnedQuickLinks || []).slice();
              const hidden = (A.state.settings.hiddenQuickLinks || []).filter((u) => u !== it.url);
              const idx = list.findIndex((p) => p.url === it.url);
              if (idx >= 0) list[idx] = { ...list[idx], icon: data, title: list[idx].title || it.title };
              else list.push({ url: it.url, title: it.title || A.hostOf(it.url), icon: data });
              await A.saveSettings({ pinnedQuickLinks: list, hiddenQuickLinks: hidden });
              A.toast(t('ntPhotoSaved'), 'ok');
              refresh();
            } catch { A.toast(t('ntPhotoBad'), 'error'); }
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(f);
      });
      window.addEventListener('focus', () => {
        setTimeout(() => { if (input.isConnected) { try { if (!input.files || !input.files.length) cleanup(); } catch { cleanup(); } } }, 700);
      }, { once: true });
      input.click();
    };
    const resetPhoto = async (it) => {
      const list = (A.state.settings.pinnedQuickLinks || []).slice();
      const idx = list.findIndex((p) => p.url === it.url);
      if (idx >= 0) { const next = { ...list[idx] }; delete next.icon; list[idx] = next; }
      await A.saveSettings({ pinnedQuickLinks: list });
      refresh();
    };
    linksEl.querySelectorAll('.nt-tile').forEach((tileEl) => {
      tileEl.addEventListener('contextmenu', (e) => {
        const it = tiles[Number(tileEl.dataset.i)]; if (!it) return;
        e.preventDefault(); e.stopPropagation();
        const items = [
          { label: t('edit'), icon: 'edit', action: () => editTile(it) },
          { label: t('ntSetPhoto'), icon: 'image', action: () => pickPhoto(it) },
        ];
        if (it.icon) items.push({ label: t('ntResetPhoto'), icon: 'close', action: () => resetPhoto(it) });
        items.push({ sep: true }, { label: t('delete'), icon: 'trash', danger: true, action: () => deleteTile(it) });
        if (A.showCtxMenu) A.showCtxMenu(e.clientX, e.clientY, items, tileEl);
      });
      tileEl.addEventListener('click', async (e) => {
        const pinBtn = e.target.closest('.nt-pin');
        if (pinBtn) {
          e.stopPropagation();
          const it = tiles[Number(pinBtn.dataset.pin)]; if (!it) return;
          const list = (A.state.settings.pinnedQuickLinks || []).slice();
          const hidden = (A.state.settings.hiddenQuickLinks || []).slice();
          if (it.pinned) { const k = list.findIndex((p) => p.url === it.url); if (k >= 0) list.splice(k, 1); }
          else list.push({ url: it.url, title: it.title });
          await A.saveSettings({ pinnedQuickLinks: list, hiddenQuickLinks: hidden.filter((u) => u !== it.url) });
          refresh(); return;
        }
        if (e.target.closest('.nt-add-btn')) {
          const res = await A.promptModal({ title: t('ntAddTitle'), okLabel: t('add'), fields: [
            { name: 'title', label: t('fieldName'), value: '' },
            { name: 'url', label: t('fieldUrl'), value: '' },
          ]});
          if (!res) return;
          const raw = String(res.url || '').trim(); if (!raw) return;
          const norm = A.normalizeInput(raw);
          if (!norm || norm.startsWith('qsdec://')) { A.toast(t('invalidHost'), 'error'); return; }
          const list = (A.state.settings.pinnedQuickLinks || []).slice();
          if (!list.some((p) => p.url === norm)) list.push({ url: norm, title: String(res.title || '').trim() || A.hostOf(norm) });
          const hidden = (A.state.settings.hiddenQuickLinks || []).filter((u) => u !== norm);
          await A.saveSettings({ pinnedQuickLinks: list, hiddenQuickLinks: hidden }); refresh(); return;
        }
        const it = tiles[Number(tileEl.dataset.i)]; if (it) A.navigateActiveTab(it.url);
      });
    });
    // Перетаскивание закреплённых плиток для смены порядка
    let dragQuickUrl = null;
    linksEl.querySelectorAll('.nt-tile.pinned').forEach((tileEl) => {
      tileEl.setAttribute('draggable', 'true');
      tileEl.addEventListener('dragstart', (e) => {
        const it = tiles[Number(tileEl.dataset.i)]; if (!it || !it.pinned) return;
        dragQuickUrl = it.url;
        try { e.dataTransfer.setData('text/plain', it.url); e.dataTransfer.effectAllowed = 'move'; } catch {}
        tileEl.classList.add('dragging');
      });
      tileEl.addEventListener('dragend', () => { dragQuickUrl = null; tileEl.classList.remove('dragging'); linksEl.querySelectorAll('.nt-tile.drag-over').forEach((x) => x.classList.remove('drag-over')); });
      tileEl.addEventListener('dragover', (e) => { if (!dragQuickUrl) return; e.preventDefault(); tileEl.classList.add('drag-over'); });
      tileEl.addEventListener('dragleave', () => tileEl.classList.remove('drag-over'));
      tileEl.addEventListener('drop', async (e) => {
        e.preventDefault(); tileEl.classList.remove('drag-over');
        const target = tiles[Number(tileEl.dataset.i)];
        if (!dragQuickUrl || !target || !target.pinned || target.url === dragQuickUrl) { dragQuickUrl = null; return; }
        const list = (A.state.settings.pinnedQuickLinks || []).slice();
        const from = list.findIndex((p) => p.url === dragQuickUrl); const to = list.findIndex((p) => p.url === target.url);
        if (from >= 0 && to >= 0) { const moved = list.splice(from, 1)[0]; list.splice(to, 0, moved); await A.saveSettings({ pinnedQuickLinks: list }); }
        dragQuickUrl = null; refresh();
      });
    });
  }

  // ======================================================================
  // Настройки
  // ======================================================================

  const SETTINGS_META = [
    ['general', 'settings', 'setGeneral'], ['appearance', 'palette', 'setAppearance'], ['sound', 'audio', 'setSound'],
    ['search', 'search', 'setSearch'], ['startpage', 'home', 'setStartPage'], ['sidebar', 'sidebar', 'setSidebar'], ['tabs', 'tabs', 'setTabsWindow'],
    ['downloads', 'download', 'setDownloads'], ['history', 'history', 'setHistory'], ['privacy', 'lock', 'setPrivacy'],
    ['adblock', 'shield', 'setAdblock'], ['energy', 'bolt', 'setEnergy'], ['accessibility', 'access', 'setAccessibility'],
    ['hotkeys', 'keyboard', 'setHotkeys'], ['data', 'database', 'setData'],
    ['tools', 'qsdec', 'setTools'], ['nsv', 'qsdec', 'setNsv'], ['about', 'qsdec', 'setAbout'],
  ];
  const GROUP_COLORS = ['#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#64748b'];

  function renderSettings(el, tab) {
    const A = PA(); const t = A.t;
    if (!tab.pageState.section || !SETTINGS_META.some((m) => m[0] === tab.pageState.section)) {
      tab.pageState.section = A.state.lastSettingsSection || 'general';
    }
    const sec = tab.pageState.section;
    const root = mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${A.esc(t('titleSettings'))}</h1></div>
      <div class="settings-layout"><nav class="settings-nav">
        <div class="settings-search-wrap">${A.svg('search', 15)}<input class="input settings-search" id="set-search" type="text" placeholder="${A.esc(Lp('Поиск по настройкам…', 'Search settings…'))}" autocomplete="off"></div>
        <div class="snav-list">${SETTINGS_META.map(([id, ic, key]) => `<button class="snav-item${id === sec ? ' active' : ''}" data-sec="${id}">${A.svg(ic, 16)}<span>${A.esc(t(key))}</span></button>`).join('')}</div>
        <div class="snav-empty hidden">${A.esc(Lp('Ничего не найдено', 'Nothing found'))}</div>
      </nav>
      <div class="settings-content" id="set-content"></div></div></div>`);
    const searchEl = root.querySelector('#set-search');
    if (searchEl) searchEl.addEventListener('input', () => {
      const q = searchEl.value.trim().toLowerCase();
      let shown = 0;
      for (const btn of root.querySelectorAll('.snav-item')) {
        const match = !q || btn.textContent.toLowerCase().includes(q) || btn.dataset.sec.toLowerCase().includes(q);
        btn.classList.toggle('hidden', !match);
        if (match) shown++;
      }
      const empty = root.querySelector('.snav-empty'); if (empty) empty.classList.toggle('hidden', shown > 0);
    });
    root.querySelectorAll('.snav-item').forEach((btn) => btn.addEventListener('click', () => {
      tab.pageState.section = btn.dataset.sec;
      A.state.lastSettingsSection = btn.dataset.sec;
      renderSettings(el, tab);
    }));
    paintSettings(root.querySelector('#set-content'), el, tab, sec);
  }

  function loadExtensionsList(el) { if (window.QSDECExtUi && QSDECExtUi.loadExtensionsList) return QSDECExtUi.loadExtensionsList(el); }

  function paintSettings(content, pageEl, tab, sec) {
    const fresh = document.createElement('div');
    fresh.className = 'settings-content';
    fresh.id = 'set-content';
    fresh.innerHTML = sectionHtml(sec);
    const parent = content.parentElement;
    if (parent) parent.replaceChild(fresh, content); else content.appendChild(fresh);
    bindSettings(fresh, pageEl, tab, sec);
    try { if (window.PF3 && typeof window.PF3.enhanceSettings === 'function') window.PF3.enhanceSettings(fresh, sec, pageEl, tab); } catch (e) { console.error('v10 settings enhance failed', e); }
    if (sec === 'tools') loadExtensionsList(fresh);
  }

  function sw(path, checked) {
    return `<label class="switch"><input type="checkbox" data-set="${path}" ${checked ? 'checked' : ''}><span class="track"></span></label>`;
  }
  function setRow(label, control, hint) {
    const A = PA();
    return `<div class="set-row"><div class="set-label"><div class="t">${A.esc(label)}</div>${hint ? `<div class="set-hint">${A.esc(hint)}</div>` : ''}</div><div class="set-control">${control}</div></div>`;
  }

  function sectionHtml(sec) {
    const A = PA(); const t = A.t; const s = A.state.settings; const esc = A.esc;
    if (sec === 'tabs' && window.QSDECTabsSettings) return window.QSDECTabsSettings.html(s);
    if (sec === 'general') {
      return `<div class="sect"><h2 class="sect-title">${esc(t('setGeneral'))}</h2>
        <div class="sect-card">
          ${setRow(t('setGeneralName'), `<input class="input" data-set="userName" value="${esc(s.userName || '')}">`)}
          ${setRow(t('setLanguage'), `<select class="select" data-set="language">
            <option value="system"${s.language === 'system' ? ' selected' : ''}>${esc(t('langSystem'))}</option>
            <option value="ru"${s.language === 'ru' ? ' selected' : ''}>${esc(t('langRu'))}</option>
            <option value="en"${s.language === 'en' ? ' selected' : ''}>${esc(t('langEn'))}</option></select>`)}
          ${setRow(t('setMakeDefault'), `<button class="btn" data-action="make-default">${esc(t('setMakeDefault'))}</button>`, t('makeDefaultHint'))}
        </div>
        <div class="sect-card">
          ${setRow(t('profilePath'), `<span class="small muted" style="max-width:420px;word-break:break-all;text-align:right">${esc(A.state.shared.profileDir || '')}</span>`)}
          ${setRow(Lp('Профили', 'Profiles'), `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button class="btn" data-action="profile-new">${esc(Lp('Новый профиль…', 'New profile…'))}</button><button class="btn" data-action="profile-choose">${esc(Lp('Открыть другой…', 'Open another…'))}</button></div>`, Lp('Отдельные постоянные профили: настройки, закладки, пароли и cookies хранятся раздельно. Переключение перезапускает браузер.', 'Separate persistent profiles: settings, bookmarks, passwords and cookies are stored separately. Switching restarts the browser.'))}
          ${setRow(t('version'), `<span class="small muted">QSDEC Browser ${esc(A.state.shared.version || '1.5.0')}</span>`)}
        </div></div>`;
    }
    if (sec === 'nsv') {
      const on = !!(s.nsv && s.nsv.enabled);
      return `<div class="sect nsv-sect">
        <div class="nsv-set-hero">
          <div class="nsv-set-aurora" aria-hidden="true"></div>
          <div class="nsv-set-head">
            <div class="nsv-set-mark">${A.svg('qsdec', 38)}</div>
            <div class="nsv-set-copy">
              <div class="nsv-set-kicker">${esc(Lp('Экспериментальный режим', 'Experimental mode'))}</div>
              <h2 class="nsv-set-title">QSDEC NSV</h2>
              <p class="nsv-set-desc">${esc(Lp('Новое измерение QSDEC Browser: просторная Aurora-тема, живые часы, фокус в боковой панели и собственная озвучка.', 'A new dimension of QSDEC Browser: a spacious Aurora skin, living clock, sidebar focus and its own soundscape.'))}</p>
            </div>
            <label class="nsv-master-switch" title="QSDEC NSV">
              <input type="checkbox" data-set="nsv.enabled" ${on ? 'checked' : ''}>
              <span class="nsv-switch-track"><span class="nsv-switch-thumb"></span></span>
              <span class="nsv-switch-label">${on ? 'ON' : 'OFF'}</span>
            </label>
          </div>
          <div class="nsv-set-chips">
            <span class="nsv-chip">${A.svg('qsdec', 12)} Aurora UI</span>
            <span class="nsv-chip">${A.svg('clock', 12)} Aurora Clock</span>
            <span class="nsv-chip">${A.svg('bolt', 12)} Aurora Focus · beta</span>
            <span class="nsv-chip">${A.svg('audio', 12)} Aurora Sound</span>
          </div>
        </div>
        <div class="nsv-feature-grid">
          <div class="nsv-feature"><div class="nsv-feature-ic">✦</div><div><div class="nsv-feature-title">${esc(Lp('Aurora-оформление', 'Aurora skin'))}</div><div class="nsv-feature-desc">${esc(Lp('Просторный интерфейс, стеклянные панели, глубокие градиенты и мягкое свечение во всех элементах.', 'A spacious interface with glass panels, deep gradients and soft glow everywhere.'))}</div></div></div>
          <div class="nsv-feature"><div class="nsv-feature-ic">◷</div><div><div class="nsv-feature-title">${esc(Lp('Часы Aurora Clock', 'Aurora Clock'))}</div><div class="nsv-feature-desc">${esc(Lp('Крупные градиентные часы с секундами в едином стиле, фазой дня и живым прогрессом суток.', 'Large gradient clock with matching seconds, day phase and live day progress.'))}</div></div></div>
          <div class="nsv-feature"><div class="nsv-feature-ic">◎</div><div><div class="nsv-feature-title">${esc(Lp('Aurora Focus · в сайдбаре', 'Aurora Focus · sidebar'))}</div><div class="nsv-feature-desc">${esc(Lp('Таймер глубокой работы на 25 минут переехал в боковую панель: кольцевой прогресс, пауза и сброс.', '25-minute deep-work timer now lives in the sidebar with a ring progress, pause and reset.'))}</div></div></div>
          <div class="nsv-feature"><div class="nsv-feature-ic">♪</div><div><div class="nsv-feature-title">${esc(Lp('Aurora Sound', 'Aurora Sound'))}</div><div class="nsv-feature-desc">${esc(Lp('Отдельная синтезированная озвучка QSDEC NSV: мягкие звонки вкладок, кликов и завершения фокуса.', 'A dedicated QSDEC NSV synthesized soundscape: soft chimes for tabs, clicks and focus completion.'))}</div></div></div>
        </div>
        <div class="sect-card nsv-config-card">
          ${setRow(Lp('Палитра Aurora', 'Aurora palette'), `<div class="nsv-palette-grid">${[['aurora', 'Aurora', '#8b5cf6', '#2dd4bf'], ['nebula', 'Nebula', '#c084fc', '#f472b6'], ['emerald', 'Emerald', '#34d399', '#a3e635'], ['sunset', 'Sunset', '#fb923c', '#f472b6'], ['mono', 'Mono', '#cbd5e1', '#64748b']].map(([key, label, a, b]) => `<button type="button" class="nsv-palette-btn${(s.nsv.palette || 'aurora') === key ? ' active' : ''}" data-action="nsv-palette" data-palette="${key}" style="--pa:${a};--pb:${b}"><span class="nsv-palette-dot"></span><span>${esc(label)}</span></button>`).join('')}</div>`, Lp('Цветовая атмосфера всего интерфейса NSV.', 'Color atmosphere of the whole NSV interface.'))}
          ${setRow(Lp('Эффекты и плавность', 'Effects & smoothness'), `<select class="select" data-set="nsv.effects">${[['full', Lp('Максимум эффектов', 'Full effects')], ['balanced', Lp('Сбалансированно', 'Balanced')], ['low', Lp('Минимум нагрузки', 'Low load')]].map(([k, l]) => `<option value="${k}"${(s.nsv.effects || 'full') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`, Lp('«Сбалансированно» и «Минимум нагрузки» уменьшают анимацию и размытие для скорости.', 'Balanced and Low load reduce animation and blur for speed.'))}
          ${setRow(Lp('Aurora-виджеты на стартовой', 'Aurora widgets on start page'), sw('nsv.widgets', !!(s.nsv && s.nsv.widgets !== false)), Lp('Три стеклянных виджета: вкладки, закладки и минуты фокуса.', 'Three glass widgets: tabs, bookmarks and focus minutes.'))}
        </div>
        <div class="sect-note" style="padding:0 2px 8px">${esc(Lp('Выключите переключатель — и браузер мгновенно вернётся к обычному виду. Настройка применяется сразу, без перезапуска.', 'Turn the switch off and the browser immediately returns to its normal look. The setting applies instantly, no restart needed.'))}</div>
      </div>`;
    }
    if (sec === 'appearance') {
      const presets = A.THEME_PRESETS;
      const card = (mode) => {
        const c = presets[mode];
        return `<button class="theme-card${s.theme.mode === mode ? ' active' : ''}" data-action="theme-mode" data-mode="${mode}">
          <div class="theme-prev" style="background:${c.bg}"><div class="tp-bar" style="background:${c.surface}"></div><div class="tp-body"><div class="tp-side" style="background:${c.surface}"></div><div class="tp-main" style="background:${c.bg}"><div style="width:46%;height:8px;margin:12px auto;border-radius:4px;background:${c.accent}"></div></div></div></div>
          <span class="tc-name">${esc(t('theme' + cap(mode)))}</span></button>`;
      };
      const fs0 = (window.QSDECFonts && window.QSDECFonts.state()) || { items: [], ui: '', clock: 'default' };
      const fItems = Array.isArray(fs0.items) ? fs0.items : [];
      const uiOpts = `<option value="">${esc(Lp('Стандартный шрифт', 'Default font'))}</option>` + fItems.map((f) => `<option value="${esc(f.id)}"${fs0.ui === f.id ? ' selected' : ''}>${esc(f.name)}</option>`).join('');
      const clockOpts = [['default', Lp('Стандартный', 'Default')], ['mono', 'Mono'], ['serif', 'Serif'], ['sans', 'Sans'], ['rounded', 'Rounded']].map(([v, l]) => `<option value="${v}"${fs0.clock === v ? ' selected' : ''}>${esc(l)}</option>`).join('') + fItems.map((f) => `<option value="${esc(f.id)}"${fs0.clock === f.id ? ' selected' : ''}>${esc(f.name)}</option>`).join('');
      const fontsCard = `<div class="sect-card"><div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Шрифт интерфейса', 'Interface font'))}</div><div class="set-hint">${esc(Lp('Пользовательские TTF/OTF/WOFF2 хранятся в папке профиля QSDEC и не устанавливаются в Windows.', 'Custom TTF/OTF/WOFF2 are stored in the QSDEC profile folder and not installed into Windows.'))}</div></div><div class="set-control"><select class="select" data-font-select="ui">${uiOpts}</select> <button class="btn" data-action="font-import-ui">${esc(Lp('Добавить шрифт…', 'Add font…'))}</button> <button class="btn" data-action="font-reset-ui">${esc(Lp('Сбросить', 'Reset'))}</button></div></div>
        <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Шрифт часов', 'Clock font'))}</div><div class="set-hint">${esc(Lp('Применяется только к часам на стартовой странице.', 'Applies to the start page clock only.'))}</div></div><div class="set-control"><select class="select" data-font-select="clock">${clockOpts}</select> <button class="btn" data-action="font-import-clock">${esc(Lp('Свой файл…', 'Custom file…'))}</button> <button class="btn" data-action="font-reset-clock">${esc(Lp('Сбросить', 'Reset'))}</button></div></div>
        ${setRow(Lp('Применять шрифт в читалке', 'Use font in reader'), sw('v14.fonts.applyReader', !!(s.v14 && s.v14.fonts && s.v14.fonts.applyReader)), Lp('Режим чтения использует выбранный шрифт интерфейса.', 'Reader mode uses the selected interface font.'))}
        ${setRow(Lp('Применять шрифт в EPUB', 'Use font in EPUB'), sw('v14.fonts.applyEpub', !!(s.v14 && s.v14.fonts && s.v14.fonts.applyEpub)), Lp('Книги EPUB отображаются выбранным шрифтом.', 'EPUB books use the selected font.'))}
        ${setRow(Lp('Применять шрифт в текстовом режиме', 'Use font in text-only mode'), sw('v14.fonts.applyText', !!(s.v14 && s.v14.fonts && s.v14.fonts.applyText)), Lp('Текстовый режим страниц использует выбранный шрифт.', 'Text-only page mode uses the selected font.'))}
        <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Предпросмотр', 'Preview'))}</div></div><div class="set-control"><div class="nt-time" style="font-size:30px;text-align:left">12:34:56</div><div style="font-size:14px">QSDEC Browser — ${esc(Lp('пример текста интерфейса', 'interface text sample'))}</div></div></div>
        ${fItems.length ? `<div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Установленные пользовательские шрифты', 'Installed custom fonts'))}</div></div><div class="set-control">${fItems.map((f) => `<span style="display:inline-flex;align-items:center;gap:4px;margin:2px"><span>${esc(f.name)}</span><button class="btn small-btn" data-action="font-delete" data-id="${esc(f.id)}">×</button></span>`).join('')}</div></div>` : ''}</div>`;
      return `<div class="sect"><h2 class="sect-title">${esc(t('setAppearance'))}</h2>
        <div class="sect-card"><div class="set-row"><div class="set-label"><div class="t">${esc(t('wzThemeTitle'))}</div><div class="set-hint">${esc(t('themeCustomHint'))}</div></div></div><div style="padding:12px 14px"><div class="theme-cards">${Object.keys(presets).map(card).join('')}</div></div></div>
        <div class="sect-card">${setRow(t('bookmarksBarToggle'), sw('bookmarksBar', s.bookmarksBar))}</div>${fontsCard}</div>`;
    }
    if (sec === 'sound') {
      const nsvOn = !!(s.nsv && s.nsv.enabled);
      const schemes = [['qsdec', t('sndSchemeQSDEC')], ['quiet', t('sndSchemeQuiet')], ['minimal', t('sndSchemeMinimal')], ['nsv', 'QSDEC NSV · Aurora']];
      return `<div class="sect"><h2 class="sect-title">${esc(t('setSound'))}</h2>
        <div class="sect-card nsv-sound-card${nsvOn ? '' : ' is-off'}">
          <div class="set-row">
            <div class="set-label"><div class="t nsv-sound-title">${A.svg('qsdec', 14)} ${esc(Lp('Озвучка QSDEC NSV', 'QSDEC NSV soundscape'))}<span class="nsv-sound-tag">AURORA</span></div><div class="set-hint">${esc(Lp('Отдельная синтезированная озвучка: Aurora-звонки при открытии вкладок, кликах и завершении фокус-сессии. Включается автоматически вместе с QSDEC NSV.', 'A dedicated synthesized soundscape: Aurora chimes on tab open, clicks and focus completion. Automatically enabled with QSDEC NSV.'))}</div></div>
            <div class="set-control"><label class="switch"><input type="checkbox" data-set="sound.nsv" ${s.sound.nsv ? 'checked' : ''} ${nsvOn ? '' : 'disabled'}><span class="track"></span></label></div>
          </div>
          <div class="sect-note">${esc(nsvOn ? Lp('Активно: звуки QSDEC NSV подключены.', 'Active: QSDEC NSV sounds are enabled.') : Lp('Включите QSDEC NSV — озвучка включится автоматически.', 'Enable QSDEC NSV — the soundscape turns on automatically.'))}</div>
        </div>
        <div class="sect-card">
        ${setRow(t('sndEnabled'), sw('sound.enabled', s.sound.enabled), t('sndEnabledHint'))}
        ${setRow(t('sndScheme'), `<select class="select" data-set="sound.scheme">${schemes.map(([k, l]) => `<option value="${k}"${s.sound.scheme === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`)}
        ${setRow(t('sndVolume'), `<input class="input num" type="number" min="0" max="100" step="5" data-set="sound.volume" data-type="number" value="${Number(s.sound.volume) || 0}">`)}
        ${setRow(Lp('Мини-плеер в интерфейсе', 'Mini player in UI'), sw('media.miniPlayer', !!(s.media && s.media.miniPlayer)), Lp('Показывает название трека и кнопки управления медиа.', 'Shows track info and media controls.'))}
      </div></div>`;
    }
    if (sec === 'energy') {
      const accel = (s.hotkeys.energyToggle && s.hotkeys.energyToggle.accel) || 'Ctrl+Shift+E';
      const perfHtml = (window.PF && typeof window.PF.perfSettingsInnerHtml === 'function') ? window.PF.perfSettingsInnerHtml() : '';
      return `<div class="sect"><h2 class="sect-title">${esc(t('setEnergy'))}</h2><div class="sect-card">
        ${setRow(t('enEnabled'), sw('energy.enabled', s.energy.enabled), t('enEnabledHint'))}
        ${setRow(t('enPauseBg'), sw('energy.pauseVideoInBackground', s.energy.pauseVideoInBackground))}
        ${setRow(t('enSleep'), `<select class="select" data-set="energy.sleepAfterMin" data-type="number">${[[0, 'enSleepNever'], [10, 'enSleep10'], [15, 'enSleep15'], [30, 'enSleep30'], [60, 'enSleep60']].map(([v, k]) => `<option value="${v}"${Number(s.energy.sleepAfterMin) === v ? ' selected' : ''}>${esc(t(k))}</option>`).join('')}</select>`, t('enSleepHint'))}
        ${setRow(Lp('Режим экономии памяти', 'Memory saver mode'), sw('v10.perf.lowMemory', !(s.v10 && s.v10.perf && s.v10.perf.lowMemory === false)), Lp('Отключает размытие и анимации, держит активную + 1 соседнюю вкладку и усыпляет неактивные через 5 минут.', 'Disables blur/animations, keeps active + 1 neighbor tab and suspends inactive after 5 minutes.'))}
        <div class="sect-note">${esc(t('enHotkeyHint', { accel }))}</div>
      </div>
      ${perfHtml ? `<div id="set-perf-settings">${perfHtml}</div>` : ''}
      </div>`;
    }
    if (sec === 'tools') {
      const m = s.modules || {};
      const tools = [
        ['securityAudit', 'toolSecurityAudit', 'toolSecurityAuditHint'],
        ['searchCompare', 'toolSearchCompare', 'toolSearchCompareHint'],
        ['qr', 'toolQr', 'toolQrHint'],
        ['citations', 'toolCitations', 'toolCitationsHint'],
        ['panic', 'toolPanic', 'toolPanicHint'],
      ];
      const rows = tools.map(([id, lk, hk]) => setRow(t(lk), sw('modules.' + id, !!m[id]), t(hk))).join('')
        + setRow(Lp('Рабочие пространства', 'Workspaces'), sw('workspaces.enabled', !!(s.workspaces && s.workspaces.enabled)), Lp('Сохранять и открывать наборы вкладок из меню.', 'Save and reopen tab sets from the menu.'))
        + setRow(Lp('Менеджер паролей', 'Password manager'), sw('passwords.enabled', !!(s.passwords && s.passwords.enabled)), Lp('Локальное шифрованное хранилище с мастер-паролем.', 'Local encrypted vault with a master password.'));
      const panic = m.panic ? `<div class="sect-card">
        <div class="set-row"><div class="set-label"><div class="t">${esc(t('toolPanicActions'))}</div></div></div>
        ${setRow(t('panicCloseTabs'), sw('panic.closeTabs', s.panic.closeTabs))}
        ${setRow(t('panicClearHistory'), sw('panic.clearHistory', s.panic.clearHistory))}
        ${setRow(t('panicClearCookies'), sw('panic.clearCookies', s.panic.clearCookies))}
        ${setRow(t('panicClearClipboard'), sw('panic.clearClipboard', s.panic.clearClipboard))}
        <div class="set-row"><div class="set-label"><div class="set-hint">${esc(t('panicHotkeyHint', { accel: (s.hotkeys.panic && s.hotkeys.panic.accel) || 'Ctrl+Alt+P' }))}</div></div><div class="set-control"><button class="btn danger" data-action="panic-run">${esc(t('panicRunNow'))}</button></div></div>
      </div>` : '';
      const vdir = (s.videoSave && s.videoSave.folder) || (A.state.shared && (A.state.shared.videoSaveDefault || A.state.shared.videoSaveDir)) || '';
      const videoSaveCard = `<div class="sect-card" id="video-save-folder-card">
        <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Путь сохранения видео', 'Video save path'))}</div><div class="set-hint">${esc(Lp('Сюда сохраняются записи экрана и новые видео. Обычные загрузки не изменяются.', 'Screen recordings and new videos are saved here. Regular downloads are not changed.'))}</div></div></div>
        ${setRow(Lp('Папка', 'Folder'), `<span class="small muted" id="video-save-folder-path" style="max-width:420px;word-break:break-all;text-align:right">${esc(vdir)}</span>`)}
        <div class="set-row"><div class="set-label"><div class="set-hint">${esc(Lp('Если папка удалена или недоступна, при сохранении появится предложение выбрать другую.', 'If the folder is deleted or unavailable, saving will offer to choose another one.'))}</div></div><div class="set-control" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button class="btn primary" type="button" data-action="video-choose-folder">${esc(Lp('Выбрать папку', 'Choose folder'))}</button><button class="btn" type="button" data-action="video-open-folder">${esc(Lp('Открыть папку', 'Open folder'))}</button><button class="btn" type="button" data-action="video-reset-folder">${esc(Lp('Сбросить', 'Reset'))}</button></div></div>
      </div>`;
      return `<div class="sect"><h2 class="sect-title">${esc(t('setTools'))}</h2>
        <div class="sect-note" style="padding:0 2px 8px">${esc(t('toolsIntro'))}</div>
        <div class="sect-card">${rows}</div>
        ${panic}
        ${videoSaveCard}
        <div class="sect-card">
          <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Расширения Chrome/Edge', 'Chrome/Edge extensions'))}</div><div class="set-hint">${esc(Lp('Загружайте распакованные расширения: папка с manifest.json. Совместимость зависит от API Electron.', 'Load unpacked extensions: a folder with manifest.json. Compatibility depends on Electron APIs.'))}</div></div><div class="set-control"><button class="btn" data-action="ext-add">${esc(Lp('Добавить…', 'Add…'))}</button><button class="btn" data-action="ext-refresh">${esc(Lp('Обновить', 'Refresh'))}</button></div></div>
          <div id="ext-list" class="ext-list"><div class="set-hint" style="padding:0 16px 10px">${esc(Lp('Загрузка списка…', 'Loading list…'))}</div></div>
        </div>
        <div class="sect-card">
          <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Локальный ИИ-агент · Ollama', 'Local AI agent · Ollama'))}</div><div class="set-hint">${esc(Lp('Приватный ИИ только на этом компьютере: запросы идут на локальный Ollama и не отправляются в облако.', 'Private AI on this computer only: requests go to local Ollama and never to the cloud.'))}</div></div></div>
          ${setRow(Lp('Адрес Ollama', 'Ollama endpoint'), `<input class="input" style="width:230px" data-set="localai.endpoint" value="${esc((s.localai && s.localai.endpoint) || 'http://127.0.0.1:11434')}">`)}
          ${setRow(Lp('Модель', 'Model'), `<input class="input" id="localai-model" style="width:200px" data-set="localai.model" placeholder="llama3.1" value="${esc((s.localai && s.localai.model) || '')}">`)}
          ${setRow(Lp('Хранить историю ИИ-диалогов', 'Keep AI chat history'), sw('ai.persistHistory', !!(s.ai && s.ai.persistHistory)), Lp('Выкл. — чаты живут только в текущей сессии. Вкл. — история хранится локально в профиле и шифруется ключом ОС (safeStorage).', 'Off — chats live only in this session. On — history is stored locally in the profile and encrypted with the OS key (safeStorage).'))}
          <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Безопасность подключения', 'Connection security'))}</div><div class="set-hint" id="localai-info">${esc(Lp('Нажмите «Проверить Ollama»: покажем адрес, версию и модель. Внешний IP подключается только после подтверждения.', 'Press “Check Ollama”: we show endpoint, version and model. A remote IP connects only after confirmation.'))}</div></div><div class="set-control"><button class="btn" data-action="ai-check">${esc(Lp('Проверить Ollama', 'Check Ollama'))}</button></div></div>
          ${setRow(Lp('Путь к исполняемому файлу Ollama', 'Ollama executable path'), `<input class="input" style="width:230px" data-set="localai.binaryPath" placeholder="C:\\Users\\...\\ollama.exe" value="${esc((s.localai && s.localai.binaryPath) || '')}"><button class="btn" data-action="ai-hash">${esc(Lp('Сверить хэш', 'Verify hash'))}</button>`, Lp('Показывает SHA-256 файла, чтобы сверить с официальным релизом.', 'Shows the file SHA-256 to compare with the official release.'))}
          <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Бесплатные офлайн-модели для ИИ', 'Free offline AI models'))}</div><div class="set-hint">${esc(Lp('Проверенный официальный каталог Ollama Library: открытые модели для локального запуска. Популярные варианты: qwen2.5:7b, llama3.1:8b, gemma2:9b, mistral:7b. Установите модель командой ollama pull <имя> и укажите её имя выше.', 'Verified official Ollama Library catalog: open models for local use. Popular options: qwen2.5:7b, llama3.1:8b, gemma2:9b, mistral:7b. Install with ollama pull <name> and enter its name above.'))}</div></div><div class="set-control"><button class="btn" data-action="ai-models-link">${esc(Lp('Ollama Library ↗', 'Ollama Library ↗'))}</button></div></div>
          <div class="set-row"><div class="set-label"><div class="set-hint" id="localai-status">${esc(Lp('Проверьте подключение к Ollama.', 'Check connection to Ollama.'))}</div></div><div class="set-control"><button class="btn" data-action="ai-check">${esc(Lp('Проверить Ollama', 'Check Ollama'))}</button><button class="btn primary" data-action="ai-ask">${esc(Lp('Спросить ИИ', 'Ask AI'))}</button></div></div>
        </div>
      </div>`;
    }
    if (sec === 'accessibility') {
      const a = s.accessibility;
      return `<div class="sect"><h2 class="sect-title">${esc(t('setAccessibility'))}</h2>
        <div class="sect-card">
          ${setRow(t('a11yContrast'), sw('accessibility.contrast', a.contrast), t('a11yContrastHint'))}
          ${setRow(t('a11yUiScale'), `<select class="select" data-set="accessibility.uiScale" data-type="number">${[100, 110, 125].map((v) => `<option value="${v}"${Number(a.uiScale) === v ? ' selected' : ''}>${v}%</option>`).join('')}</select>`)}
          ${setRow(t('a11yKeyboardNav'), sw('accessibility.keyboardNav', a.keyboardNav), t('a11yKeyboardNavHint'))}
        </div>
        <div class="sect-card">
          ${setRow(t('a11yDyslexia'), sw('accessibility.dyslexia', a.dyslexia), t('a11yDyslexiaHint'))}
          ${setRow(t('a11yDyslexiaWeb'), sw('accessibility.dyslexiaWeb', a.dyslexiaWeb))}
        </div>
        <div class="sect-card">
          ${setRow(t('a11yColorBlind'), `<select class="select" data-set="accessibility.colorBlind">${[['off', 'a11yColorBlindNone'], ['protanopia', 'a11yCbProtanopia'], ['deuteranopia', 'a11yCbDeuteranopia'], ['tritanopia', 'a11yCbTritanopia'], ['achromatopsia', 'a11yCbAchromatopsia']].map(([v, k]) => `<option value="${v}"${a.colorBlind === v ? ' selected' : ''}>${esc(t(k))}</option>`).join('')}</select>`)}
          ${setRow(t('a11yColorBlindWeb'), sw('accessibility.colorBlindWeb', a.colorBlindWeb))}
        </div>
        <div class="sect-card">
          ${setRow(t('a11yPanelEnabled'), sw('accessibility.panelEnabled', a.panelEnabled), t('a11yPanelEnabledHint', { accel: (s.hotkeys.a11yPanel && s.hotkeys.a11yPanel.accel) || 'Ctrl+Shift+A' }))}
          <div class="set-row"><div class="set-label"><div class="set-hint">${esc(t('a11ySpeechSoon'))}</div></div><div class="set-control"><button class="btn" data-action="open-a11y-panel">${esc(t('a11yOpenPanel'))}</button></div></div>
        </div></div>`;
    }
    if (sec === 'search') {
      const built = A.BUILTIN_ENGINES;
      const all = (typeof A.allEngines === 'function') ? A.allEngines() : [
        ...Object.keys(built).map((id) => ({ id, name: A.engineName({ id, name: t(built[id].key) }) })),
        ...(s.search.customEngines || []).map((e) => ({ id: e.id, name: e.name })),
      ];
      const opts = all.map((e) => `<option value="${esc(e.id)}"${s.search.engine === e.id ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
      const rows = (s.search.customEngines || []).map((e) => `<div class="engine-row"><div class="er-name">${esc(e.name)}</div><div class="er-tpl">${esc(e.template)}</div><button class="icon-btn small" data-action="del-engine" data-id="${esc(e.id)}" title="${esc(t('engineDelete'))}">${A.svg('trash', 15)}</button></div>`).join('');
      const engNow = A.engineName(A.getEngine());
      return `<div class="sect"><h2 class="sect-title">${esc(t('setSearch'))}</h2>
        <div class="sect-card">${setRow(t('setSearchEngine'), `<select class="select" data-set="search.engine">${opts}</select>`)}${setRow(t('searchShowName'), sw('search.showEngineName', s.search.showEngineName !== false), t('searchShowNameHint'))}</div>
        <div class="sect-card">
          <div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Честная атрибуция поисковиков', 'Search engine attribution'))}</div><div class="set-hint">${esc(Lp('Браузер не проксирует поисковые запросы. Запросы уходят напрямую в выбранный поисковик согласно его политике конфиденциальности.', 'The browser does not proxy search queries. Queries go directly to the selected search engine under its privacy policy.'))}</div></div></div>
          ${setRow(Lp('Куда уходят запросы', 'Where queries go'), `<span class="chip">${esc(Lp('Запросы уходят напрямую в ', 'Queries go directly to ') + engNow + Lp(' согласно его политике конфиденциальности', ' under its privacy policy'))}</span>`)}
          <div class="policy-links">${[['DuckDuckGo', 'https://duckduckgo.com/privacy'], ['Яндекс', 'https://yandex.ru/legal/confidential/'], ['Google', 'https://policies.google.com/privacy'], ['Bing', 'https://privacy.microsoft.com/ru-ru/privacystatement'], ['Brave Search', 'https://search.brave.com/help/privacy-policy'], ['Startpage', 'https://www.startpage.com/en/privacy-policy'], ['Mojeek', 'https://www.mojeek.com/about/privacy']].map(([n, u]) => `<button class="btn small-btn" data-action="open-policy" data-url="${esc(u)}">${esc(n)} — ${esc(Lp('политика', 'policy'))}</button>`).join('')}</div>
        </div>
        <div class="sect-card">${rows || `<div class="set-row"><div class="set-label muted">${esc(t('noCustomEngines'))}</div></div>`}
          <div class="engine-add"><input class="input" id="eng-name" placeholder="${esc(t('engineName'))}"><input class="input" id="eng-template" placeholder="${esc(t('engineTemplate'))}"><button class="btn" data-action="add-engine">${esc(t('engineAdd'))}</button></div>
          <div class="sect-note">${esc(t('engineHint'))}</div></div>
        <h2 class="sect-title" style="font-size:14px;margin-top:6px">${esc(t('customEngines'))}</h2></div>`;
    }
    if (sec === 'startpage') {
      const pins = (s.pinnedQuickLinks || []).map((p, i) => `<div class="engine-row"><div class="er-name" style="width:auto;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title || p.url)}</div><div class="er-tpl">${esc(p.url)}</div><button class="icon-btn small" data-action="unpin-url" data-idx="${i}" title="${esc(t('delete'))}">${A.svg('trash', 15)}</button></div>`).join('');
      const bg = (s.startPage && s.startPage.background) || 'default';
      const cols = String((s.startPage && s.startPage.gridColumns) || 'auto');
      const bgImg = (s.startPage && s.startPage.customBackground) || '';
      return `<div class="sect"><h2 class="sect-title">${esc(t('setStartPage'))}</h2>
        <div class="sect-card">
          ${setRow(Lp('Фон стартовой страницы', 'Start page background'), `<select class="select" data-set="startPage.background">${[['default', Lp('Обычный', 'Default')], ['aurora', 'Aurora'], ['ocean', Lp('Океан', 'Ocean')], ['emerald', Lp('Изумруд', 'Emerald')], ['sunset', Lp('Закат', 'Sunset')], ['mono', Lp('Монохром', 'Monochrome')], ['custom', Lp('Своё изображение', 'Custom image')]].map(([v, l]) => `<option value="${v}"${bg === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`)}
          ${setRow(Lp('Своё изображение фона', 'Custom background image'), `<button class="btn" data-action="start-bg-upload">${esc(Lp('Выбрать…', 'Choose…'))}</button>${bgImg ? `<button class="btn" data-action="start-bg-clear">${esc(t('delete'))}</button>` : ''}`, Lp('PNG, JPEG, WebP или GIF до 3 МБ. Хранится локально в профиле.', 'PNG, JPEG, WebP or GIF up to 3 MB. Stored locally in the profile.'))}
          ${setRow(Lp('Сетка быстрых ссылок', 'Quick links grid'), `<select class="select" data-set="startPage.gridColumns">${[['auto', Lp('Авто', 'Auto')], ['4', '4'], ['5', '5'], ['6', '6']].map(([v, l]) => `<option value="${v}"${cols === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`, Lp('Сколько плиток в ряду на стартовой странице.', 'How many tiles per row on the start page.'))}
        </div>
        <div class="sect-card">${setRow(t('quickLinksCount'), `<input class="input num" type="number" min="4" max="24" data-set="startPage.quickLinksCount" data-type="number" value="${Number(s.startPage.quickLinksCount) || 12}">`, t('quickLinksHint'))}</div>
        <div class="sect-card"><div class="set-row"><div class="set-label"><div class="t">${esc(t('pinnedLinks'))}</div></div></div>${pins || `<div class="set-row"><div class="set-label muted">${esc(t('pinnedEmpty'))}</div></div>`}</div></div>`;
    }
    if (sec === 'sidebar') {
      const pinned = Array.isArray(s.sidebar.pinned) ? s.sidebar.pinned : [];
      const hidden = Array.isArray(s.sidebar.hidden) ? s.sidebar.hidden : [];
      const SB_SECTIONS = [
        ['bookmarks', 'bookmarks', t('sb_bookmarks')], ['downloads', 'download', Lp('Загрузки', 'Downloads')],
        ['history', 'history', t('sb_history')], ['citations', 'quote', Lp('Цитаты', 'Citations')],
        ['notes', 'notes', t('sb_notes')], ['ai', 'ai', Lp('ИИ-чат', 'AI chat')],
        ['tools', 'qsdec', Lp('QSDEC-инструменты', 'QSDEC tools')], ['privacy', 'shield', Lp('Приватность', 'Privacy')], ['recent', 'clock', t('sb_recent')],
        ['tabs', 'tabs', t('sb_tabs')], ['weather', 'sun', Lp('Погода', 'Weather')], ['calendar', 'clock', Lp('Календарь', 'Calendar')],
      ];
      if (s.nsv && s.nsv.enabled) SB_SECTIONS.push(['focus', 'bolt', Lp('Фокус', 'Focus')]);
      const sbOrder = Array.isArray(s.sidebar.order) ? s.sidebar.order : [];
      const orderedSb = SB_SECTIONS.slice().sort((a, b) => { const ia = sbOrder.indexOf(a[0]), ib = sbOrder.indexOf(b[0]); const na = ia < 0 ? 1000 + SB_SECTIONS.indexOf(a) : ia; const nb = ib < 0 ? 1000 + SB_SECTIONS.indexOf(b) : ib; return na - nb; });
      const sideRows = orderedSb.map(([id, ic, label]) => { const hid = hidden.includes(id); const pin = pinned.includes(id); return `<div class="engine-row v16-side-row${hid ? ' is-hidden' : ''}" data-sb-row="${id}" draggable="true" style="opacity:${hid ? '0.55' : '1'};cursor:grab"><span title="${esc(Lp('Перетащить', 'Drag'))}" style="opacity:.6;padding:0 4px">⋮⋮</span><div class="er-name" style="width:auto;flex:1">${A.svg(ic, 15)} ${esc(label)}</div><button type="button" class="btn small-btn${pin ? ' primary' : ''}" data-action="sb-pin" data-id="${id}">${esc(pin ? Lp('Закреплён', 'Pinned') : Lp('Закрепить', 'Pin'))}</button><button type="button" class="btn small-btn${hid ? '' : ' danger'}" data-action="sb-toggle-visible" data-id="${id}">${esc(hid ? Lp('Добавить', 'Add') : Lp('Убрать', 'Remove'))}</button></div>`; }).join('');
      return `<div class="sect"><h2 class="sect-title">${esc(t('setSidebar'))}</h2><div class="sect-card">
        ${setRow(t('sidebarAlways'), sw('sidebar.alwaysVisible', s.sidebar.alwaysVisible), t('sidebarAlwaysHint'))}
        ${setRow(t('sidebarSide'), `<select class="select" data-set="sidebar.side"><option value="left"${s.sidebar.side === 'left' ? ' selected' : ''}>${esc(t('sideLeft'))}</option><option value="right"${s.sidebar.side === 'right' ? ' selected' : ''}>${esc(t('sideRight'))}</option></select>`)}
        ${setRow(t('sidebarWidth'), `<input class="input num" type="number" min="220" max="520" data-set="sidebar.width" data-type="number" value="${Number(s.sidebar.width) || 280}">`)}
      </div>
      <div class="sect-card"><div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Кнопки боковой панели', 'Sidebar buttons'))}</div><div class="set-hint">${esc(Lp('Перетаскивайте кнопки за ⋮⋮ для изменения порядка. «Убрать» скрывает кнопку из панели, «Добавить» возвращает её. Запись сохраняется в настройках боковой панели.', 'Drag buttons by ⋮⋮ to reorder. Remove hides a button from the rail, Add restores it. Changes are saved in sidebar settings.'))}</div></div></div>${sideRows}</div>
      <div class="sect-card"><div class="set-row"><div class="set-label"><div class="t">${esc(Lp('Раскладки панели', 'Sidebar layouts'))}</div><div class="set-hint">${esc(Lp('Сохраните текущую раскладку (сторона, ширина, закреплённые разделы и порядок) в один из 3 пресетов. Применение — кнопкой или Alt+Shift+1/2/3. Перетаскивайте разделы в полосе иконок для изменения порядка; перетащите раздел на противоположный край, чтобы перенести панель.', 'Save the current layout (side, width, pinned sections and order) into one of 3 presets. Apply via button or Alt+Shift+1/2/3. Drag rail sections to reorder; drop a section on the opposite edge to move the panel.'))}</div></div></div>
        ${[0, 1, 2].map((i) => `<div class="engine-row"><div class="er-name" style="flex:1">${esc(Lp('Раскладка ', 'Layout ') + (i + 1))}</div><button class="btn small-btn" data-action="sb-save-preset" data-i="${i}">${esc(Lp('Сохранить', 'Save'))}</button><button class="btn small-btn" data-action="sb-apply-preset" data-i="${i}">${esc(Lp('Применить', 'Apply'))}</button></div>`).join('')}
      </div></div>`;
    }
    if (sec === 'downloads') {
      const folderNow = s.downloads.folder || A.state.shared.systemDownloadsDir || A.state.shared.downloadsDir || '';
      return `<div class="sect"><h2 class="sect-title">${esc(t('setDownloads'))}</h2><div class="sect-card">
        ${setRow(t('dlAskWhere'), sw('downloads.askWhere', s.downloads.askWhere))}
        ${setRow(t('dlOpenAfter'), sw('downloads.openAfter', s.downloads.openAfter))}
        ${setRow(t('dlNotify'), sw('downloads.notify', s.downloads.notify))}
        ${setRow(t('dlFolder'), `<span class="small muted" style="max-width:320px;word-break:break-all;text-align:right">${esc(folderNow)}</span><button class="btn" data-action="choose-dl-folder">${esc(t('dlChooseFolder'))}</button>${s.downloads.folder ? `<button class="btn" data-action="reset-dl-folder">${esc(t('dlResetFolder'))}</button>` : ''}`, t('dlFolderNote'))}
      </div></div>`;
    }
    if (sec === 'history') {
      return `<div class="sect"><h2 class="sect-title">${esc(t('setHistory'))}</h2><div class="sect-card">
        ${setRow(t('historyRetention'), `<input class="input num" type="number" min="0" max="3650" data-set="historyRetentionDays" data-type="number" value="${Number(s.historyRetentionDays) || 0}">`, t('historyRetentionHint'))}
        ${setRow(t('clearHistory'), `<button class="btn danger" data-action="clear-history">${esc(t('clearHistory'))}</button>`)}
      </div></div>`;
    }
    if (sec === 'privacy') {
      const extraHtml = (window.PF && typeof window.PF.extraSettingsInnerHtml === 'function') ? window.PF.extraSettingsInnerHtml({ inline: true }) : '';
      return `<div class="sect"><h2 class="sect-title">${esc(t('setPrivacy'))}</h2><div class="sect-card">
        ${setRow(t('priv3p'), sw('privacy.blockThirdPartyCookies', s.privacy.blockThirdPartyCookies), t('priv3pHint'))}
        ${setRow(t('privDNT'), sw('privacy.sendDNT', s.privacy.sendDNT))}
        ${setRow(Lp('Global Privacy Control (Sec-GPC)', 'Global Privacy Control (Sec-GPC)'), sw('privacy.sendGpc', s.privacy.sendGpc !== false), Lp('Отправляет заголовок Sec-GPC: 1 сайтам как сигнал отказа от продажи данных.', 'Sends Sec-GPC: 1 to sites as an opt-out signal.'))}
        ${setRow(t('privHttp'), sw('privacy.warnHttp', s.privacy.warnHttp))}
        ${setRow(t('privClearExit'), sw('privacy.clearOnExit', s.privacy.clearOnExit), t('privClearExitHint'))}
        ${setRow(t('privAutoplay'), sw('autoplayBlock', s.autoplayBlock), t('privAutoplayHint'))}
        ${setRow(Lp('Защита от фингерпринтинга', 'Anti-fingerprinting'), sw('privacy.antiFingerprint', !!(s.privacy && s.privacy.antiFingerprint)), Lp('Подменяет часть отпечатка браузера (navigator, WebGL, canvas) для новых вкладок. Может влиять на отдельные сайты; применяется после перезагрузки вкладки.', 'Spoofs part of the browser fingerprint (navigator, WebGL, canvas) for new tabs. May affect some sites; applies after reloading a tab.'))}
        ${setRow(Lp('Предупреждение о запросах к поисковику', 'Warn before sending searches to search engines'), sw('privacy.warnSearchSend', !!(s.privacy && s.privacy.warnSearchSend)), Lp('Перед отправкой поискового запроса показывать подтверждение, что запрос уходит выбранному поисковику.', 'Show a confirmation before sending a search query to the selected search engine.'))}
        ${setRow(Lp('Очищать историю ИИ-чата при закрытии', 'Clear AI chat history on exit'), sw('privacy.clearAiOnExit', !!(s.privacy && s.privacy.clearAiOnExit)))}
        ${setRow(Lp('Блокировать сторонние трекеры', 'Block third-party trackers'), sw('privacy.blockTrackers', !!(s.privacy && s.privacy.blockTrackers)), Lp('Блокирует запросы к известным трекерам-аналитике с других сайтов. Применяется сразу.', 'Blocks requests to known tracker/analytics hosts from other sites. Applies immediately.'))}
      </div>
      ${extraHtml ? `<div id="set-extra-settings">${extraHtml}</div>` : ''}
      </div>`;
    }
    if (sec === 'adblock') {
      const st = A.state.adblockStatus || {};
      const ex = s.adblock.exceptions || [];
      const lists = (st.lists || []).map((l) => `<span class="ab-list"><span class="ab-dot${l.ok === false ? ' bad' : ''}"></span>${esc(l.title || l.key)}</span>`).join('');
      const stateText = st.updating ? t('abUpdating') : st.ready ? t('abReady') : t('abNotReady');
      const excRows = ex.map((host) => `<div class="exc-row"><div class="er-name" style="flex:1">${esc(host)}</div><button class="icon-btn small" data-action="del-exception" data-host="${esc(host)}" title="${esc(t('delete'))}">${A.svg('trash', 15)}</button></div>`).join('');
      return `<div class="sect"><h2 class="sect-title">${esc(t('setAdblock'))}</h2>
        <div class="sect-card">
          ${setRow(t('abEnabled'), sw('adblock.enabled', s.adblock.enabled))}
          ${setRow(Lp('Автообновление списков', 'Auto-update filter lists'), sw('adblock.autoUpdate', s.adblock.autoUpdate === true), Lp('Загружает обновления фильтров только после включения.', 'Downloads filter list updates only after enabled.'))}
          ${s.adblock.enabled ? '' : `<div class="sect-note">${esc(t('abDisabledNote'))}</div>`}
        </div>
        <div class="sect-card">
          <div class="ab-stats"><span>${esc(t('abStatus'))}: <b>${esc(stateText)}</b></span><span>${esc(t('abLastUpdate'))}: <b>${st.lastUpdate ? esc(A.fmtDateTime(st.lastUpdate)) : esc(t('abNever'))}</b></span><span>${esc(t('abBlockedSession', { n: st.sessionBlocked || 0 }))}</span></div>
          <div class="adblock-lists">${lists || `<span class="muted small">${esc(t('abNotReady'))}</span>`}</div>
          <div class="set-row"><div class="set-label"><div class="set-hint">${esc(t('abUpdateNote'))}</div></div><div class="set-control"><button class="btn" data-action="adblock-update"${st.updating ? ' disabled' : ''}>${esc(st.updating ? t('abUpdating') : t('abUpdateNow'))}</button></div></div>
        </div>
        <h2 class="sect-title" style="font-size:14px;margin-top:6px">${esc(t('abExceptions'))}</h2>
        <div class="sect-card">
          ${excRows || `<div class="set-row"><div class="set-label muted">${esc(t('abNoExceptions'))}</div></div>`}
          <div class="engine-add"><input class="input" id="ex-host" placeholder="${esc(t('abExceptionPlaceholder'))}"><button class="btn" data-action="add-exception">${esc(t('abExceptionAdd'))}</button></div>
          <div class="sect-note">${esc(t('abExceptionsHint'))}</div>
        </div>
        <div class="sect-card" style="padding:12px 14px; display:flex; flex-direction:column; gap:8px">
          <div class="small" style="font-weight:600">${esc(Lp('Свои фильтры (по одному правилу в строке)', 'Custom filters (one rule per line)'))}</div>
          <textarea class="textarea" id="ab-custom-filters" rows="5" placeholder="||ads.example.com^">${esc(s.adblock.customFilters || '')}</textarea>
          <div style="display:flex; gap:8px; flex-wrap:wrap"><button class="btn primary" data-action="save-custom-filters">${esc(Lp('Сохранить фильтры', 'Save filters'))}</button><button class="btn" data-action="adblock-report">${esc(Lp('Отчёт по сайтам', 'Site report'))}</button></div>
          <div class="small muted">${(A.state.adblockReport || []).length ? (A.state.adblockReport || []).slice(0, 15).map((r) => `<div class="exc-row"><div class="er-name" style="flex:1">${esc(r.host)}</div><b>${r.blocked}</b></div>`).join('') : esc(Lp('Нажмите «Отчёт по сайтам», чтобы увидеть статистику блокировок.', 'Click “Site report” to see blocking stats.'))}</div>
        </div></div>`;
    }
    if (sec === 'hotkeys') {
      const hk = s.hotkeys || {}; const capturing = A.state.capturingHotkey;
      const rows = A.HOTKEY_ACTIONS.map((a) => {
        const h = hk[a.id] || { accel: '', enabled: true };
        const isCap = capturing === a.id;
        return `<div class="hk-row"><div class="hk-name">${esc(t(a.key))}</div>
          <label class="switch"><input type="checkbox" data-hotkey-enable="${a.id}" ${h.enabled !== false ? 'checked' : ''}><span class="track"></span></label>
          <span class="hk-accel${isCap ? ' capturing' : ''}">${isCap ? esc(t('hkPress')) : `<span class="kbd">${esc(h.accel || '—')}</span>`}</span>
          <button class="btn small-btn" data-action="hotkey-record" data-id="${a.id}">${esc(t('hkChange'))}</button></div>`;
      }).join('');
      return `<div class="sect"><h2 class="sect-title">${esc(t('setHotkeys'))}</h2>
        <div class="sect-card">${rows}</div>
        <div class="sect-note" style="padding:8px 2px">${esc(t('hkHint'))} <button class="btn small-btn" data-action="hotkeys-reset">${esc(t('hkReset'))}</button></div></div>`;
    }
    if (sec === 'data') {
      const cloud = (s.cloud && s.cloud.folder) || '';
      const upd = s.updates || {};
      return `<div class="sect"><h2 class="sect-title">${esc(t('setData'))}</h2><div class="sect-card">
        ${setRow(t('importBookmarks'), `<button class="btn" data-action="import-bookmarks">${esc(t('importBookmarks'))}</button>`)}
        ${setRow(t('exportBookmarks'), `<button class="btn" data-action="export-bookmarks">${esc(t('exportBookmarks'))}</button>`)}
        ${setRow(t('exportSettings'), `<button class="btn" data-action="export-settings">${esc(t('exportSettings'))}</button>`)}
      </div>
      <div class="sect-card">
        ${setRow(Lp('Профиль целиком', 'Full profile'), `<button class="btn" data-action="export-profile">${esc(Lp('Экспорт', 'Export'))}</button><button class="btn" data-action="import-profile">${esc(Lp('Импорт', 'Import'))}</button>`)}
        ${setRow(Lp('QR-код профиля', 'Profile QR code'), `<button class="btn" data-action="profile-code-import">${esc(Lp('Импорт по коду', 'Import code'))}</button><button class="btn" data-action="profile-qr">${esc(Lp('Показать QR', 'Show QR'))}</button>`)}
        ${setRow(Lp('Облачная папка', 'Cloud folder'), `<span class="small muted" style="max-width:280px;word-break:break-all">${esc(cloud || Lp('не выбрана', 'not selected'))}</span><button class="btn" data-action="cloud-choose">${esc(Lp('Выбрать', 'Choose'))}</button>`)}
        ${setRow(Lp('Синхронизация', 'Sync'), `<button class="btn" data-action="cloud-push">${esc(Lp('Сохранить в облако', 'Upload'))}</button><button class="btn" data-action="cloud-pull">${esc(Lp('Загрузить из облака', 'Download'))}</button>`, Lp('Можно выбрать папку OneDrive, Яндекс.Диска или другого облачного диска.', 'Choose a OneDrive, Yandex.Disk or other synced folder.'))}
      </div>
      <div class="sect-card" style="padding:12px 14px; display:flex; flex-direction:column; gap:8px">
        <div class="small" style="font-weight:600">${esc(Lp('Синхронизация с Android по Wi‑Fi', 'Wi‑Fi sync with Android'))}</div>
        <div class="small muted">${esc(Lp('Запустите синхронизацию в настройках телефона и введите адрес и код с экрана. Устройства должны быть в одной сети Wi‑Fi.', 'Start sync in the phone settings and enter the address and code shown there. Both devices must be on the same Wi‑Fi.'))}</div>
        <div class="engine-add" style="margin:0"><input class="input" id="wifi-sync-address" placeholder="192.168.1.5:8765"><input class="input" id="wifi-sync-code" placeholder="${esc(Lp('Код', 'Code'))}"><input class="input" id="wifi-sync-pass" type="password" placeholder="${esc(Lp('Пароль E2E (необяз.)', 'E2E passphrase (optional)'))}"></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap">
          <button class="btn primary" data-action="wifi-sync-pull">${esc(Lp('Скачать с телефона', 'Pull from phone'))}</button>
          <button class="btn" data-action="wifi-sync-push">${esc(Lp('Отправить на телефон', 'Push to phone'))}</button>
          <button class="btn" data-action="wifi-sync-test">${esc(Lp('Проверить связь', 'Test connection'))}</button>
        </div>
      </div>
      <div class="sect-card">
        ${setRow(Lp('Резервные копии', 'Backups'), `<button class="btn" data-action="backup-create">${esc(Lp('Создать копию', 'Create backup'))}</button><button class="btn" data-action="backup-restore">${esc(Lp('Восстановить последнюю', 'Restore latest'))}</button>`, Lp('Создаются при запуске и каждые 12 часов, хранятся последние 10.', 'Created on startup and every 12 hours, last 10 kept.'))}
      </div>
      <div class="sect-card">
        ${setRow(Lp('Автообновление', 'Auto-update'), sw('updates.auto', upd.auto === true), Lp('Автоматическая проверка обновлений на GitHub — только после включения.', 'Automatic GitHub update checks only after enabled.'))}
        ${setRow(Lp('Источник обновлений', 'Update source'), `<span class="small muted">${esc(PROJECT_DISPLAY)}/releases (HTTPS)</span>`, Lp('Источник зафиксирован и не может быть изменён из настроек. Поддерживаются Windows x64, Linux x64/arm64 и macOS x64/arm64.', 'The source is fixed and cannot be changed in settings. Supported: Windows x64, Linux x64/arm64 and macOS x64/arm64.'))}
        ${setRow(Lp('Страница проекта и обновлений', 'Project & releases page'), `<button class="btn" data-action="updates-open-project">${esc(Lp('Открыть GitHub', 'Open GitHub'))}</button>`, `${esc(PROJECT_DISPLAY)}/releases`)}
        ${setRow(Lp('Проверка обновлений', 'Check for updates'), `<button class="btn" data-action="updates-check">${esc(Lp('Проверить', 'Check'))}</button>`, Lp('Проверяет последний релиз на GitHub: версия, описание и файл для Windows.', 'Checks the latest GitHub release: version, notes and the Windows file.'))}
      </div></div>`;
    }
    // about
    return `<div class="sect"><h2 class="sect-title">${esc(t('setAbout'))}</h2>
      <div class="sect-card" style="padding:20px 22px; display:flex; gap:16px; align-items:flex-start">
        <div style="width:52px;height:52px;border-radius:14px;background:var(--surface-2);display:flex;align-items:center;justify-content:center;flex:none">${A.svg('qsdec', 34)}</div>
        <div><div style="font-size:17px;font-weight:700;margin-bottom:4px">QSDEC Browser ${esc(A.state.shared.version || '1.5.0')}</div>
          <div class="small" style="color:var(--text-dim);margin-bottom:4px">${esc(t('aboutText'))}</div>
          <div class="small muted" style="margin-bottom:4px">${esc(t('aboutTech'))}</div>
          <div class="small muted">${esc(t('aboutDeferred'))}</div>
          <div class="small muted" style="margin-top:8px">&copy; 2026 QSDEC Browser. Все права защищены. / All rights reserved.</div>
          <div style="margin-top:10px"><button class="btn small-btn" data-action="diag-export">${esc(Lp('Экспорт диагностики', 'Export diagnostics'))}</button> <button class="btn small-btn" data-action="legal-open">${esc(Lp('Правовая информация и лицензия', 'Legal information & license'))}</button></div></div>
      </div></div>`;
  }

  function bindSettings(content, pageEl, tab, sec) {
    const A = PA(); const t = A.t;
    let sbDragId = null;
    content.addEventListener('dragstart', (e) => { const row = e.target.closest ? e.target.closest('[data-sb-row]') : null; if (!row) return; sbDragId = row.dataset.sbRow; try { e.dataTransfer.setData('text/plain', sbDragId); e.dataTransfer.effectAllowed = 'move'; } catch {} row.style.opacity = '0.4'; });
    content.addEventListener('dragover', (e) => { const row = e.target.closest ? e.target.closest('[data-sb-row]') : null; if (!sbDragId || !row) return; e.preventDefault(); });
    content.addEventListener('drop', async (e) => {
      const row = e.target.closest ? e.target.closest('[data-sb-row]') : null; if (!sbDragId || !row) return; e.preventDefault();
      const ids = Array.from(content.querySelectorAll('[data-sb-row]')).map((x) => x.dataset.sbRow);
      const from = ids.indexOf(sbDragId), to = ids.indexOf(row.dataset.sbRow);
      if (from >= 0 && to >= 0 && from !== to) { ids.splice(to, 0, ids.splice(from, 1)[0]); await A.saveSettings({ sidebar: { order: ids } }); paintSettings(content, pageEl, tab, sec); }
      sbDragId = null;
    });
    content.addEventListener('dragend', () => { sbDragId = null; try { content.querySelectorAll('[data-sb-row]').forEach((x) => { x.style.opacity = ''; }); } catch {} });
    content.addEventListener('change', async (e) => {
      const hk = e.target.closest('[data-hotkey-enable]');
      if (hk) {
        const id = hk.dataset.hotkeyEnable;
        const hkgs = JSON.parse(JSON.stringify(A.state.settings.hotkeys || {}));
        if (!hkgs[id]) return;
        hkgs[id].enabled = hk.checked;
        await A.applyHotkeys(hkgs);
        A.state.capturingHotkey = null;
        paintSettings(content, pageEl, tab, sec); return;
      }
      const col = e.target.closest('[data-live-color]');
      if (col) {
        await A.saveSettings({ theme: { custom: { [col.dataset.liveColor]: col.value } } });
        paintSettings(content, pageEl, tab, sec); return;
      }
      const elx = e.target.closest('[data-set]'); if (!elx) return;
      const path = elx.dataset.set; let val;
      if (elx.type === 'checkbox') val = elx.checked;
      else if (elx.type === 'number' || elx.dataset.type === 'number') val = Number(elx.value);
      else val = elx.value;
      if (path === 'startPage.quickLinksCount') val = Math.max(4, Math.min(24, Math.round(val) || 12));
      else if (path === 'sidebar.width') val = Math.max(220, Math.min(520, Math.round(val) || 280));
      else if (path === 'historyRetentionDays') val = Math.max(0, Math.min(3650, Math.round(val) || 0));
      else if (path === 'sound.volume') val = Math.max(0, Math.min(100, Math.round(val) || 0));
      let patch = nested(path, val);
      if (path === 'nsv.enabled') {
        if (val) patch = { nsv: { enabled: true }, sound: { nsv: true } };
        else patch = { nsv: { enabled: false }, sound: { nsv: false, ...(A.state.settings.sound.scheme === 'nsv' ? { scheme: 'qsdec' } : {}) } };
      }
      try { await A.saveSettings(patch); } catch (err) { A.toast(t('errorGeneric', { msg: String(err && err.message || err) }), 'error'); }
      paintSettings(content, pageEl, tab, sec);
    });
    content.addEventListener('input', (e) => {
      const col = e.target.closest('[data-live-color]'); if (!col) return;
      A.previewThemeColor(col.dataset.liveColor, col.value);
      const hex = col.parentElement && col.parentElement.querySelector('.color-hex');
      if (hex) hex.textContent = col.value.toUpperCase();
    });
    content.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]'); if (!btn) return;
      const act = btn.dataset.action; const S = A.state.settings;
      if (act === 'make-default') {
        const r = await A.invoke('app:makeDefault');
        A.toast(r && r.ok ? t('makeDefaultDone') : t('makeDefaultDev'));
      } else if (act === 'diag-export') {
        const r = await A.invoke('diagnostics:export');
        if (r && r.ok) A.toast(Lp('Диагностика сохранена: ', 'Diagnostics saved: ') + r.path, 'ok', 7000);
        else if (r && !r.canceled) A.toast((r && r.error) || Lp('Не удалось экспортировать диагностику', 'Failed to export diagnostics'), 'error');
      } else if (act === 'profile-new') {
        const res = await A.promptModal({
          title: Lp('Новый профиль', 'New profile'),
          okLabel: Lp('Создать', 'Create'),
          fields: [{ name: 'name', label: Lp('Название профиля', 'Profile name'), value: '' }],
        });
        if (!res) return;
        const name = String(res.name || '').trim();
        if (!name) return;
        const r = await A.invoke('profiles:relaunch', { action: 'create', name });
        if (r && r.canceled) return;
        if (r && r.error) A.toast(r.error, 'error');
        else A.toast(Lp('Перезапуск с новым профилем…', 'Restarting with a new profile…'));
      } else if (act === 'profile-choose') {
        const r = await A.invoke('profiles:relaunch', { action: 'choose' });
        if (r && r.canceled) return;
        if (r && r.error) A.toast(r.error, 'error');
        else if (r && r.ok) A.toast(Lp('Перезапуск с выбранным профилем…', 'Restarting with the selected profile…'));
      } else if (act === 'profile-switch') {
        const r = await A.invoke('profiles:relaunch', { action: 'switch', dir: btn.dataset.dir || '' });
        if (r && r.error) A.toast(r.error, 'error');
      } else if (act === 'font-import-ui' || act === 'font-import-clock') {
        const r = await A.invoke('fonts:import', { target: act === 'font-import-clock' ? 'clock' : 'ui' });
        if (r && r.canceled) return;
        if (r && r.ok) { if (window.QSDECFonts) await window.QSDECFonts.update(r); A.toast(Lp('Шрифт добавлен', 'Font added'), 'ok'); }
        else A.toast((r && r.error) || Lp('Не удалось добавить шрифт', 'Failed to add font'), 'error');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'font-reset-ui' || act === 'font-reset-clock') {
        const r = await A.invoke('fonts:reset', { target: act === 'font-reset-clock' ? 'clock' : 'ui' });
        if (window.QSDECFonts) await window.QSDECFonts.update(r);
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'font-delete') {
        const r = await A.invoke('fonts:delete', { id: btn.dataset.id || '' });
        if (r && r.ok) { if (window.QSDECFonts) await window.QSDECFonts.update(r); A.toast(Lp('Шрифт удалён', 'Font removed'), 'ok'); }
        else A.toast((r && r.error) || Lp('Ошибка', 'Error'), 'error');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'theme-mode') {
        if (S.theme.mode === btn.dataset.mode) return;
        await A.saveSettings({ theme: { mode: btn.dataset.mode } });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'ext-add') {
        const r = await A.invoke('extensions:add');
        if (r && r.canceled) return;
        if (r && r.ok) A.toast(Lp('Расширение загружено', 'Extension loaded'), 'ok');
        else A.toast((r && r.error) || Lp('Не удалось загрузить расширение', 'Failed to load extension'), 'error');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'ext-refresh') {
        await A.invoke('extensions:reload');
        A.toast(Lp('Список расширений обновлён', 'Extensions refreshed'), 'ok');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'ext-remove') {
        const r = await A.invoke('extensions:remove', { id: btn.dataset.id });
        if (r && r.ok) A.toast(Lp('Расширение удалено', 'Extension removed'), 'ok');
        else A.toast((r && r.error) || Lp('Не удалось удалить расширение', 'Failed to remove extension'), 'error');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'ai-check') {
        const st = content.querySelector('#localai-status');
        const infoEl = content.querySelector('#localai-info');
        const run = async () => {
          if (st) st.textContent = Lp('Проверка подключения…', 'Checking connection…');
          const r = await A.invoke('localai:status');
          if (r && r.ok) {
            const names = (r.models || []).map((m) => m.name);
            if (st) st.textContent = names.length ? Lp('Ollama доступна. Модели: ', 'Ollama is available. Models: ') + names.join(', ') : Lp('Ollama доступна, но модели не установлены.', 'Ollama is available, but no models are installed.');
            const inf = await A.invoke('localai:info');
            if (infoEl && inf && inf.ok) {
              const d = inf.details || {};
              const parts = [Lp('Адрес: ', 'Endpoint: ') + inf.endpoint, Lp('Версия: ', 'Version: ') + (inf.version || '—'), Lp('Модель: ', 'Model: ') + (inf.model || '—') + (d.parameter_size ? ' (' + d.parameter_size + (d.quantization ? ', ' + d.quantization : '') + ')' : ''), inf.remote ? Lp('Удалённый сервер (подтверждено)', 'Remote server (confirmed)') : Lp('Локальный адрес', 'Localhost')];
              infoEl.textContent = parts.join(' · ');
            }
          } else if (r && (r.error === 'REMOTE_CONFIRM' || (r.remote && /REMOTE_CONFIRM/i.test(String(r.error || ''))))) {
            const ok = await A.confirmModal({ title: Lp('Подключиться к удалённому серверу ИИ?', 'Connect to a remote AI server?'), text: Lp('Адрес не является локальным: ', 'The endpoint is not localhost: ') + (r.endpoint || '') + Lp('. Запросы будут уходить на этот сервер. Продолжить?', '. Requests will be sent to this server. Continue?'), okLabel: Lp('Подключиться', 'Connect'), danger: true });
            if (ok) { await A.saveSettings({ localai: { allowRemote: true } }); await run(); }
            else if (st) st.textContent = Lp('Удалённый сервер отклонён. Используется только localhost.', 'Remote server declined. Localhost only.');
          } else if (st) st.textContent = Lp('Ollama недоступна: ', 'Ollama is unavailable: ') + ((r && r.error) || '');
        };
        await run();
      } else if (act === 'ai-hash') {
        const p = (S.localai && S.localai.binaryPath) || '';
        if (!p) { A.toast(Lp('Укажите путь к файлу Ollama', 'Enter the Ollama executable path'), 'error'); return; }
        const r = await A.invoke('localai:hashFile', { filePath: p });
        if (r && r.ok) { A.toast('SHA-256: ' + r.sha256, 'info', 8000); const infoEl = content.querySelector('#localai-info'); if (infoEl) infoEl.textContent = 'SHA-256: ' + r.sha256 + ' · ' + A.fmtBytes(r.size); }
        else A.toast((r && r.error) || '—', 'error');
      } else if (act === 'open-policy') {
        if (btn.dataset.url) A.openUrlNewTab(btn.dataset.url);
      } else if (act === 'ai-ask') {
        if (window.PF && window.PF.askLocalAI) window.PF.askLocalAI();
      } else if (act === 'ai-models-link') {
        A.openUrlNewTab('https://ollama.com/library');
      } else if (act === 'nsv-palette') {
        const palette = btn.dataset.palette;
        if (!palette || (S.nsv && S.nsv.palette === palette)) return;
        await A.saveSettings({ nsv: { palette } });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'sb-pin') {
        const id = btn.dataset.id;
        const cur = Array.isArray(S.sidebar.pinned) ? S.sidebar.pinned.slice() : [];
        const i = cur.indexOf(id);
        if (i >= 0) cur.splice(i, 1); else cur.push(id);
        await A.saveSettings({ sidebar: { pinned: cur } });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'sb-toggle-visible') {
        const id = btn.dataset.id;
        const cur = Array.isArray(S.sidebar.hidden) ? S.sidebar.hidden.slice() : [];
        const i = cur.indexOf(id);
        if (i >= 0) cur.splice(i, 1); else cur.push(id);
        await A.saveSettings({ sidebar: { hidden: cur } });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'sb-save-preset') {
        const i = Number(btn.dataset.i) || 0;
        const presets = Array.isArray(S.sidebar.presets) ? S.sidebar.presets.slice() : [];
        while (presets.length < 3) presets.push({ side: 'left', width: 280, pinned: [], order: [], name: 'Раскладка ' + (presets.length + 1) });
        presets[i] = { side: S.sidebar.side, width: S.sidebar.width, pinned: (S.sidebar.pinned || []).slice(), order: (S.sidebar.order || []).slice(), name: Lp('Раскладка ', 'Layout ') + (i + 1) };
        await A.saveSettings({ sidebar: { presets: presets.slice(0, 3) } });
        A.toast(Lp('Раскладка сохранена', 'Layout saved'), 'ok');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'sb-apply-preset') {
        const i = Number(btn.dataset.i) || 0;
        if (A.applySidebarPreset) await A.applySidebarPreset(i);
        else {
          const p = (Array.isArray(S.sidebar.presets) ? S.sidebar.presets : [])[i];
          if (p) await A.saveSettings({ sidebar: { side: p.side, width: p.width, pinned: p.pinned || [], order: p.order || [] } });
        }
        A.toast(Lp('Раскладка применена', 'Layout applied'), 'ok');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'start-bg-upload') {
        const input = document.createElement('input');
        input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp'; input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', () => {
          const f = input.files && input.files[0]; try { input.remove(); } catch {}
          if (!f) return;
          if (!/^image\//i.test(f.type) || f.size > 3 * 1024 * 1024) { A.toast(Lp('Файл слишком большой (макс. 3 МБ)', 'File is too large (max 3 MB)'), 'error'); return; }
          const reader = new FileReader();
          reader.onload = async () => {
            const data = String(reader.result || '');
            await A.saveSettings({ startPage: { background: 'custom', customBackground: data } });
            A.toast(Lp('Фон стартовой обновлён', 'Start page background updated'), 'ok');
            paintSettings(content, pageEl, tab, sec);
          };
          reader.onerror = () => A.toast(Lp('Не удалось прочитать файл', 'Failed to read file'), 'error');
          reader.readAsDataURL(f);
        });
        input.click();
      } else if (act === 'start-bg-clear') {
        await A.saveSettings({ startPage: { background: 'default', customBackground: '' } });
        A.toast(Lp('Свой фон удалён', 'Custom background removed'), 'ok');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'del-engine') {
        const id = btn.dataset.id; const list = (S.search.customEngines || []).filter((x) => x.id !== id);
        const patch = { search: { customEngines: list } };
        if (S.search.engine === id) patch.search.engine = 'duckduckgo';
        await A.saveSettings(patch); A.toast(t('engineDeleted'));
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'add-engine') {
        const name = ((content.querySelector('#eng-name') || {}).value || '').trim();
        const tpl = ((content.querySelector('#eng-template') || {}).value || '').trim();
        if (!name || !/^https?:\/\//i.test(tpl) || !tpl.includes('%s')) { A.toast(t('engineInvalid'), 'error'); return; }
        const item = { id: 'c_' + A.uid().slice(0, 8), name, template: tpl };
        await A.saveSettings({ search: { customEngines: [...(S.search.customEngines || []), item] } });
        A.toast(t('engineAdded')); paintSettings(content, pageEl, tab, sec);
      } else if (act === 'unpin-url') {
        const list = (S.pinnedQuickLinks || []).slice(); list.splice(Number(btn.dataset.idx), 1);
        await A.saveSettings({ pinnedQuickLinks: list }); paintSettings(content, pageEl, tab, sec);
      } else if (act === 'clear-history') {
        const ok = await A.confirmModal({ title: t('confirmClearHistory'), text: t('confirmClearHistoryHint'), okLabel: t('clearHistory'), danger: true });
        if (!ok) return;
        await A.invoke('history:clear'); A.toast(t('historyCleared')); A.refreshInternalRoute('history');
      } else if (act === 'adblock-update') {
        btn.disabled = true; btn.textContent = t('abUpdating');
        const r = await A.invoke('adblock:update');
        if (r && r.ok) {
          if (r.partial && r.partial.length) A.toast(t('abUpdatePartial', { list: r.partial.join(', ') }));
          else A.toast(t('abUpdated'), 'ok');
        } else A.toast(t('abUpdateFailed', { error: (r && r.error) || '' }), 'error');
        A.state.adblockStatus = await A.invoke('adblock:status');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'add-exception') {
        const raw = (((content.querySelector('#ex-host') || {}).value) || '').trim().toLowerCase();
        let host = '';
        try { host = new URL(/^https?:\/\//.test(raw) ? raw : 'http://' + raw).hostname; } catch {}
        if (!host || !/^[a-z0-9.-]+$/.test(host) || !host.includes('.')) { A.toast(t('invalidHost'), 'error'); return; }
        const ex = Array.from(new Set([...(S.adblock.exceptions || []), host]));
        await A.saveSettings({ adblock: { exceptions: ex } });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'del-exception') {
        const ex = (S.adblock.exceptions || []).filter((x) => x !== btn.dataset.host);
        await A.saveSettings({ adblock: { exceptions: ex } });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'choose-dl-folder') {
        const r = await A.invoke('downloads:chooseFolder');
        if (r && !r.canceled && r.settings) A.applySettings(r.settings, { external: false });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'reset-dl-folder') {
        const r = await A.invoke('downloads:resetFolder');
        if (r && r.settings) A.applySettings(r.settings, { external: false });
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'video-choose-folder') {
        const r = await A.invoke('video:chooseSaveFolder');
        if (r && r.canceled) return;
        if (r && r.ok) {
          if (r.settings) A.applySettings(r.settings, { external: false });
          if (A.state.settings) A.state.settings.videoSave = { folder: r.folder || '' };
          A.toast(r.message || Lp('Папка сохранения видео изменена', 'Video save folder changed'), 'ok');
          paintSettings(content, pageEl, tab, sec);
        } else A.toast((r && r.error) || Lp('Не удалось изменить папку', 'Failed to change folder'), 'error');
      } else if (act === 'video-open-folder') {
        const r = await A.invoke('video:openSaveFolder');
        if (r && r.ok) A.toast(Lp('Папка открыта', 'Folder opened'), 'ok');
        else A.toast((r && r.error) || Lp('Не удалось открыть папку', 'Failed to open folder'), 'error');
      } else if (act === 'video-reset-folder') {
        const r = await A.invoke('video:resetSaveFolder');
        if (r && r.ok) {
          if (r.settings) A.applySettings(r.settings, { external: false });
          if (A.state.settings) A.state.settings.videoSave = { folder: '' };
          A.toast(r.message || Lp('Путь сохранения видео сброшен', 'Video save path reset'), 'ok');
          paintSettings(content, pageEl, tab, sec);
        } else A.toast((r && r.error) || Lp('Не удалось сбросить путь', 'Failed to reset path'), 'error');
      } else if (act === 'open-a11y-panel') {
        A.openAccessibilityPanel();
      } else if (act === 'panic-run') {
        A.runPanic();
      } else if (act === 'hotkey-record') {
        A.state.capturingHotkey = btn.dataset.id;
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'hotkeys-reset') {
        await A.applyHotkeys(A.hotkeyDefaults());
        A.toast(t('hkResetDone')); paintSettings(content, pageEl, tab, sec);
      } else if (act === 'import-bookmarks') {
        const r = await A.invoke('bookmarks:import');
        if (r && !r.canceled) {
          if (r.error) A.toast(t('errorGeneric', { msg: r.error }), 'error');
          else if (r.added) { A.state.bookmarks = r.list; A.afterBookmarksChanged(); A.toast(t('importDone', { n: r.added }), 'ok'); }
          else A.toast(t('importEmpty'));
        }
      } else if (act === 'export-bookmarks' || act === 'export-settings') {
        const r = await A.invoke(act === 'export-bookmarks' ? 'bookmarks:export' : 'settings:export');
        if (r && !r.canceled) A.toast(r.error ? t('errorGeneric', { msg: r.error }) : t('exportDone', { path: r.path }), r.error ? 'error' : 'ok');
        else A.toast(t('dialogCanceled'));
      } else if (act === 'save-custom-filters') {
        const ta = content.querySelector('#ab-custom-filters');
        await A.saveSettings({ adblock: { customFilters: ta ? ta.value : '' } });
        A.toast(Lp('Фильтры сохранены', 'Filters saved'), 'ok');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'adblock-report') {
        A.state.adblockReport = await A.invoke('adblock:report');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'export-profile' || act === 'import-profile') {
        const r = await A.invoke(act === 'export-profile' ? 'profile:export' : 'profile:import');
        if (r && r.ok) {
          if (act === 'import-profile') {
            const b = await A.invoke('app:bootstrap');
            A.state.settings = b.settings; A.state.bookmarks = b.bookmarks || []; A.state.notes = b.notes || []; A.state.citations = b.citations || []; A.state.downloads = b.downloads || [];
            try { A.state.workspaces = await A.invoke('workspaces:list'); } catch {}
            A.applySettings(b.settings, { external: true }); A.afterBookmarksChanged(); A.refreshAllInternalPages();
          }
          A.toast(Lp('Готово', 'Done'), 'ok');
        } else if (r && !r.canceled) A.toast((r && r.error) || Lp('Ошибка', 'Error'), 'error');
      } else if (act === 'profile-qr') {
        if (window.PF) window.PF.showProfileQr();
      } else if (act === 'profile-code-import') {
        if (window.PF) window.PF.importProfileCode();
      } else if (act === 'cloud-choose' || act === 'cloud-push' || act === 'cloud-pull') {
        const ch = act === 'cloud-choose' ? 'cloud:chooseFolder' : act === 'cloud-push' ? 'cloud:push' : 'cloud:pull';
        let cloudPayload = {};
        const encOn = !!(S.v10 && S.v10.profiles && S.v10.profiles.encryptOnSync);
        if (encOn && (act === 'cloud-push' || act === 'cloud-pull')) {
          const pres = await A.promptModal({ title: Lp('Пароль шифрования синхронизации', 'Sync encryption passphrase'), okLabel: Lp('Продолжить', 'Continue'), fields: [{ name: 'pass', label: Lp('Пароль', 'Passphrase'), value: '' }] });
          if (!pres) return;
          cloudPayload = { passphrase: String(pres.pass || '') };
        }
        const r = await A.invoke(ch, cloudPayload);
        if (r && r.ok) A.toast(Lp('Готово', 'Done'), 'ok');
        else if (r && !r.canceled) A.toast((r && r.error) || Lp('Ошибка', 'Error'), 'error');
        if (act === 'cloud-choose') { if (r && r.settings) A.applySettings(r.settings, { external: false }); }
        else { const b = await A.invoke('app:bootstrap'); A.state.settings = b.settings; A.state.bookmarks = b.bookmarks || []; A.state.notes = b.notes || []; A.state.citations = b.citations || []; A.applySettings(b.settings, { external: true }); A.refreshAllInternalPages(); }
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'wifi-sync-test' || act === 'wifi-sync-pull' || act === 'wifi-sync-push') {
        const addrEl = content.querySelector('#wifi-sync-address');
        const codeEl = content.querySelector('#wifi-sync-code');
        const passEl = content.querySelector('#wifi-sync-pass');
        const address = addrEl ? addrEl.value.trim() : '';
        const code = codeEl ? codeEl.value.trim() : '';
        const passphrase = passEl ? passEl.value : '';
        if (!address) { A.toast(Lp('Укажите адрес телефона', 'Enter phone address'), 'error'); return; }
        if (!code) { A.toast(Lp('Укажите код сопряжения с экрана телефона', 'Enter the pairing code shown on the phone'), 'error'); return; }
        btn.disabled = true;
        if (act === 'wifi-sync-test') {
          const r = await A.invoke('localsync:ping', { address, code });
          if (r && r.ok) A.toast(Lp('Связь есть: ', 'Connected: ') + ((r.info && r.info.app) || 'OK'), 'ok');
          else A.toast((r && r.error) || Lp('Нет связи', 'No connection'), 'error');
          btn.disabled = false;
        } else {
          const r = await A.invoke(act === 'wifi-sync-pull' ? 'localsync:pull' : 'localsync:push', { address, code, passphrase });
          if (r && r.ok) {
            A.toast(act === 'wifi-sync-pull' ? Lp('Данные с телефона загружены', 'Pulled from phone') : Lp('Данные отправлены на телефон', 'Sent to phone'), 'ok');
            if (act === 'wifi-sync-pull') {
              const b = await A.invoke('app:bootstrap');
              A.state.settings = b.settings; A.state.bookmarks = b.bookmarks || []; A.state.notes = b.notes || []; A.state.citations = b.citations || []; A.state.downloads = b.downloads || [];
              try { A.state.workspaces = await A.invoke('workspaces:list'); } catch {}
              A.applySettings(b.settings, { external: true }); A.afterBookmarksChanged(); A.refreshAllInternalPages(); paintSettings(content, pageEl, tab, sec);
            } else btn.disabled = false;
          } else { A.toast((r && r.error) || Lp('Ошибка синхронизации', 'Sync failed'), 'error'); btn.disabled = false; }
        }
      } else if (act === 'backup-create' || act === 'backup-restore') {
        const r = await A.invoke(act === 'backup-create' ? 'backup:create' : 'backup:restore', {});
        if (r && r.ok) {
          if (act === 'backup-restore') { const b = await A.invoke('app:bootstrap'); A.state.settings = b.settings; A.state.bookmarks = b.bookmarks || []; A.state.notes = b.notes || []; A.state.citations = b.citations || []; A.applySettings(b.settings, { external: true }); A.refreshAllInternalPages(); }
          A.toast(Lp('Готово', 'Done'), 'ok');
        } else A.toast((r && r.error) || Lp('Ошибка', 'Error'), 'error');
        paintSettings(content, pageEl, tab, sec);
      } else if (act === 'updates-open-project') {
        A.invoke('app:openExternal', PROJECT_RELEASES_URL).catch(() => {});
      } else if (act === 'updates-check') {
        if (window.V13 && typeof V13.runUpdateNow === 'function') { await V13.runUpdateNow(); return; }
        const r = await A.invoke('updates:check');
        if (r && r.ok) {
          if (r.available) { A.toast(Lp('Доступно обновление ', 'Update available: ') + r.latest, 'ok'); const open = r.pageUrl || r.url; if (open) A.invoke('app:openExternal', open); }
          else A.toast(Lp('Установлена последняя версия', 'You have the latest version'), 'ok');
        } else A.toast((r && r.error) || Lp('Ошибка проверки', 'Update check failed'), 'error');
      }
    });
    if ((sec === 'privacy' || sec === 'energy') && window.PF && typeof window.PF.bindExtraSettings === 'function') {
      window.PF.bindExtraSettings(content, { onChange: () => paintSettings(content, pageEl, tab, sec) });
    }
  }

  // ======================================================================
  // Закладки
  // ======================================================================

  function renderBookmarks(el, tab) {
    const A = PA(); const t = A.t; const ps = tab.pageState;
    if (!ps.filter) ps.filter = 'all';
    if (!ps.dateFilter) ps.dateFilter = 'all';
    if (ps.query === undefined) ps.query = '';
    if (ps.folder === undefined) ps.folder = '';
    const all = A.state.bookmarks || [];
    const q = ps.query.trim().toLowerCase();
    const startTs = dateRangeStart(ps.dateFilter);
    const folderLabel = (f) => f === 'bar' ? t('bmBar') : (String(f).startsWith('other/') ? t('bmOther') + ' / ' + String(f).slice(6) : t('bmOther'));
    const rootMatch = (b) => ps.filter === 'all' || (ps.filter === 'bar' ? b.folder === 'bar' : b.folder !== 'bar');
    const folderMatch = (b) => {
      if (!ps.folder) return true;
      const f = b.folder || 'other';
      if (f === ps.folder) return true;
      if (ps.folder === 'other') return f !== 'bar';
      return ps.folder !== 'bar' && f.startsWith(ps.folder + '/');
    };
    let list = all.filter((b) => rootMatch(b) && folderMatch(b) && (!startTs || (b.createdAt || 0) >= startTs) && (!q || (b.title || '').toLowerCase().includes(q) || b.url.toLowerCase().includes(q) || (b.tags || []).join(' ').toLowerCase().includes(q)));
    list = list.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const counts = { all: all.length, bar: all.filter((b) => b.folder === 'bar').length, other: all.filter((b) => b.folder !== 'bar').length };
    const folders = Array.from(new Set(all.map((b) => b.folder || 'other'))).sort();
    const tNodes = new Map(); tNodes.set('', { label: folderLabel('other'), children: new Set(), count: 0 }); tNodes.set('bar', { label: folderLabel('bar'), children: new Set(), count: 0 });
    for (const b of all) {
      const raw = b.folder || 'other';
      if (raw === 'bar') { tNodes.get('bar').count++; continue; }
      const rel = String(raw).replace(/^other\/?/, ''); const parts = rel ? rel.split('/') : [];
      let parent = ''; tNodes.get('').count++;
      for (const part of parts) {
        const key = parent ? parent + '/' + part : part;
        if (!tNodes.has(key)) tNodes.set(key, { label: part, children: new Set(), count: 0 });
        tNodes.get(parent).children.add(key); tNodes.get(key).count++; parent = key;
      }
    }
    const treeHtml = (() => {
      if (!ps.tree) return '';
      const nodeHtml = (key, depth) => {
        const n = tNodes.get(key); if (!n) return '';
        const full = key === 'bar' ? 'bar' : (key ? 'other/' + key : 'other');
        const act = ps.folder === full || (!ps.folder && key === '');
        let h = `<div class="bm-tree-node${act ? ' active' : ''}" data-tree-folder="${A.esc(full)}" style="padding-left:${10 + depth * 14}px"><span class="bm-tree-name">${A.esc(n.label)}</span><span class="bm-tree-count">${n.count}</span></div>`;
        for (const ck of Array.from(n.children).sort()) h += nodeHtml(ck, depth + 1);
        return h;
      };
      return `<div class="bm-tree">${nodeHtml('bar', 0)}${nodeHtml('', 0)}</div>`;
    })();
    const rowHtml = (b) => {
      const host = A.hostOf(b.url);
      const tags = Array.isArray(b.tags) ? b.tags : [];
      const tagsHtml = tags.map((tg) => `<span class="chip tag-chip">${A.esc(tg)}</span>`).join('');
      return `<div class="row" data-id="${A.esc(b.id)}" data-url="${A.esc(b.url)}">
        <span class="row-icon">${A.faviconHtml(b.favicon, b.title, host)}</span>
        <div class="row-main"><div class="row-title">${hlText(b.title || b.url, ps.query)}</div><div class="row-sub">${hlText(b.url, ps.query)}</div></div>
        <span class="chip">${A.esc(folderLabel(b.folder || 'other'))}</span>${tagsHtml}
        <div class="row-actions"><button class="icon-btn small" data-act="aitags" title="${A.esc(Lp('ИИ-теги', 'AI tags'))}">${A.svg('tag', 15)}</button><button class="icon-btn small" data-act="edit" title="${A.esc(t('edit'))}">${A.svg('edit', 15)}</button><button class="icon-btn small" data-act="del" title="${A.esc(t('bmDelete'))}">${A.svg('trash', 15)}</button></div>
      </div>`;
    };
    const root = mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${A.esc(t('titleBookmarks'))}</h1>
      <div class="page-actions"><select class="select" id="bm-folder" style="width:170px" title="${A.esc(Lp('Папка', 'Folder'))}"><option value="">${A.esc(Lp('Все папки', 'All folders'))}</option>${folders.map((f) => `<option value="${A.esc(f)}"${ps.folder === f ? ' selected' : ''}>${A.esc(folderLabel(f))}</option>`).join('')}</select><input class="input" id="bm-q" style="width:190px" placeholder="${A.esc(t('bmSearch'))}" value="${A.esc(ps.query)}"><button class="btn" id="bm-dedupe" title="${A.esc(Lp('Найти дубли и объединить', 'Find and merge duplicates'))}">${A.esc(Lp('Дубликаты', 'Duplicates'))}</button><button class="btn" id="bm-tree" title="${A.esc(Lp('Дерево папок', 'Folder tree'))}">${A.esc(Lp('Дерево', 'Tree'))}</button><button class="btn" id="bm-snapshots" title="${A.esc(Lp('История версий закладок', 'Bookmark version history'))}">${A.esc(Lp('Версии', 'Versions'))}</button><button class="btn primary" id="bm-add">${A.svg('plus', 15)} ${A.esc(t('bmAdd'))}</button></div></div>
      <div class="tabs-line">${[['all', 'bmAll'], ['bar', 'bmBar'], ['other', 'bmOther']].map(([k, l]) => `<button class="tab-pill${ps.filter === k ? ' active' : ''}" data-filter="${k}">${A.esc(t(l))} · ${counts[k]}</button>`).join('')}</div>
      ${dateFilterChips(ps.dateFilter)}
      ${treeHtml}
      ${list.length ? `<div class="list">${list.map(rowHtml).join('')}</div>` : `<div class="empty">${A.esc(t('bmEmpty'))}</div>`}</div>`);
    const paint = () => renderBookmarks(el, tab);
    const qEl = root.querySelector('#bm-q');
    qEl.addEventListener('input', debounce(() => { ps.query = qEl.value; const pos = qEl.selectionStart; paint(); const n = document.querySelector('#bm-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } }, 220));
    root.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { ps.filter = b.dataset.filter; paint(); }));
    root.querySelector('#bm-folder').addEventListener('change', (e) => { ps.folder = e.target.value; paint(); });
    const bmTreeBtn = root.querySelector('#bm-tree');
    if (bmTreeBtn) bmTreeBtn.addEventListener('click', () => { ps.tree = !ps.tree; paint(); });
    root.querySelectorAll('[data-tree-folder]').forEach((el) => el.addEventListener('click', () => { ps.folder = el.dataset.treeFolder === 'other' ? '' : el.dataset.treeFolder; paint(); }));
    root.querySelector('#bm-dedupe').addEventListener('click', async () => {
      const d = await A.invoke('bookmarks:duplicates');
      const exact = (d && d.exact) || [];
      const similar = (d && d.similar) || [];
      const rootEl = document.getElementById('modal-root');
      const grp = (g, kind) => `<div class="dup-group"><div class="dup-title">${A.esc(g.items[0].title || g.items[0].url)}</div>${g.items.map((it) => `<div class="dup-item"><span class="dup-url">${A.esc(it.url)}</span><span class="chip">${A.esc(folderLabel(it.folder || 'other'))}</span></div>`).join('')}<button class="btn small-btn primary" data-merge="${A.esc(kind)}" data-ids="${A.esc(g.items.map((x) => x.id).join(','))}">${A.esc(Lp('Объединить', 'Merge'))}</button></div>`;
      const body = `${exact.length ? `<div class="dup-sect">${A.esc(Lp('Точные дубли', 'Exact duplicates'))} (${exact.length})</div>${exact.map((g) => grp(g, 'exact')).join('')}` : ''}${similar.length ? `<div class="dup-sect">${A.esc(Lp('Похожие (домен + заголовок)', 'Similar (domain + title)'))} (${similar.length})</div>${similar.map((g) => grp(g, 'similar')).join('')}` : ''}${!exact.length && !similar.length ? `<div class="empty">${A.esc(Lp('Дублей не найдено', 'No duplicates found'))}</div>` : ''}`;
      rootEl.innerHTML = `<div class="modal-backdrop"><div class="modal-card dup-modal"><h3 class="modal-title">${A.esc(Lp('Дубликаты закладок', 'Bookmark duplicates'))}</h3><div class="dup-list">${body}</div><div class="modal-actions">${exact.length ? `<button class="btn danger" data-dup-all>${A.esc(Lp('Удалить все точные дубли', 'Remove all exact duplicates'))}</button>` : ''}<button class="btn" data-m="cancel">${A.esc(Lp('Закрыть', 'Close'))}</button></div></div></div>`;
      const close = () => { rootEl.innerHTML = ''; paint(); };
      rootEl.querySelector('[data-m="cancel"]').addEventListener('click', close);
      rootEl.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
      const allBtn = rootEl.querySelector('[data-dup-all]');
      if (allBtn) allBtn.addEventListener('click', async () => {
        const r = await A.invoke('bookmarks:dedupe');
        if (r && r.list) A.state.bookmarks = r.list;
        A.afterBookmarksChanged();
        A.toast(Lp('Удалено дубликатов: ', 'Duplicates removed: ') + ((r && r.removed) || 0), 'ok');
        close();
      });
      rootEl.querySelectorAll('[data-merge]').forEach((btn) => btn.addEventListener('click', async () => {
        const r = await A.invoke('bookmarks:mergeDuplicates', { ids: btn.dataset.ids.split(',') });
        if (r && r.list) A.state.bookmarks = r.list;
        A.afterBookmarksChanged();
        A.toast(Lp('Объединено, удалено лишних: ', 'Merged, removed extra: ') + ((r && r.removed) || 0), 'ok');
        close();
      }));
    });
    root.querySelector('#bm-snapshots').addEventListener('click', async () => {
      const snaps = await A.invoke('bookmarks:snapshots');
      const rootEl = document.getElementById('modal-root');
      const rows = (snaps || []).map((s) => `<div class="engine-row"><div class="er-name" style="flex:1">${A.esc(A.fmtDateTime(s.ts))} · ${A.esc(s.reason)}</div><span class="chip">${s.count}</span><button class="btn small-btn" data-snap="${A.esc(s.id)}">${A.esc(Lp('Откатить', 'Restore'))}</button></div>`).join('');
      rootEl.innerHTML = `<div class="modal-backdrop"><div class="modal-card dup-modal"><h3 class="modal-title">${A.esc(Lp('Версии закладок', 'Bookmark versions'))}</h3><div class="dup-list">${rows || `<div class="empty">${A.esc(Lp('Снимков пока нет. Они создаются при импорте, очистке дублей и восстановлении.', 'No snapshots yet. They are created on import, dedupe and restore.'))}</div>`}</div><div class="modal-actions"><button class="btn" data-m="cancel">${A.esc(Lp('Закрыть', 'Close'))}</button></div></div></div>`;
      const close = () => { rootEl.innerHTML = ''; paint(); };
      rootEl.querySelector('[data-m="cancel"]').addEventListener('click', close);
      rootEl.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
      rootEl.querySelectorAll('[data-snap]').forEach((b) => b.addEventListener('click', async () => {
        const r = await A.invoke('bookmarks:restoreSnapshot', { id: b.dataset.snap });
        if (r && r.ok) { A.state.bookmarks = r.list; A.afterBookmarksChanged(); A.toast(Lp('Закладки восстановлены', 'Bookmarks restored'), 'ok'); close(); }
        else A.toast((r && r.error) || Lp('Не удалось восстановить', 'Restore failed'), 'error');
      }));
    });
    root.querySelectorAll('[data-date]').forEach((b) => b.addEventListener('click', () => { ps.dateFilter = b.dataset.date; paint(); }));
    root.querySelector('#bm-add').addEventListener('click', async () => {
      const res = await A.promptModal({ title: t('bmAddTitle'), okLabel: t('save'), fields: [
        { name: 'title', label: t('fieldName'), value: '' }, { name: 'url', label: t('fieldUrl'), value: '' },
        { name: 'folder', label: t('bmFolder') + ' (' + Lp('bar / other / other/папка', 'bar / other / other/folder') + ')', value: 'bar' },
        { name: 'tags', label: Lp('Теги (через запятую)', 'Tags (comma separated)'), value: '' },
      ]});
      if (!res) return;
      let url = String(res.url || '').trim(); if (!url) return;
      if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
      const r = await A.invoke('bookmarks:add', { url, title: String(res.title || '').trim() || url, folder: String(res.folder || 'bar').trim() || 'bar', tags: res.tags || '' });
      if (r) { A.state.bookmarks = r.list; A.afterBookmarksChanged(); A.toast(t('bmAdded'), 'ok'); }
      paint();
    });
    root.querySelectorAll('.row').forEach((rowEl) => {
      const id = rowEl.dataset.id; const url = rowEl.dataset.url;
      rowEl.addEventListener('click', (e) => { if (e.target.closest('[data-act]')) return; A.openUrlNewTab(url); });
      rowEl.querySelector('[data-act="del"]').addEventListener('click', async () => {
        A.state.bookmarks = await A.invoke('bookmarks:delete', { id }); A.afterBookmarksChanged(); A.toast(t('bmDeleted')); paint();
      });
      rowEl.querySelector('[data-act="edit"]').addEventListener('click', async () => {
        const b = (A.state.bookmarks || []).find((x) => x.id === id); if (!b) return;
        const res = await A.promptModal({ title: t('bmEditTitle'), okLabel: t('save'), fields: [
          { name: 'title', label: t('fieldName'), value: b.title || '' }, { name: 'url', label: t('fieldUrl'), value: b.url },
          { name: 'folder', label: t('bmFolder') + ' (' + Lp('bar / other / other/папка', 'bar / other / other/folder') + ')', value: b.folder || 'other' },
          { name: 'tags', label: Lp('Теги (через запятую)', 'Tags (comma separated)'), value: (b.tags || []).join(', ') },
        ]});
        if (!res) return;
        let url2 = String(res.url || '').trim(); if (!url2) return;
        if (!/^[a-z][a-z0-9+.-]*:/i.test(url2)) url2 = 'https://' + url2;
        A.state.bookmarks = await A.invoke('bookmarks:update', { id, patch: { title: String(res.title || '').trim() || url2, url: url2, folder: String(res.folder || b.folder || 'other').trim() || 'other', tags: res.tags || '' } });
        A.afterBookmarksChanged(); A.toast(t('bmUpdated')); paint();
      });
      const aiBtn = rowEl.querySelector('[data-act="aitags"]');
      if (aiBtn) aiBtn.addEventListener('click', async () => {
        const b = (A.state.bookmarks || []).find((x) => x.id === id); if (!b) return;
        if (!window.PF || !window.PF.suggestTags) return;
        A.toast(Lp('ИИ подбирает теги…', 'AI is suggesting tags…'));
        const tags = await window.PF.suggestTags(b);
        if (!tags || !tags.length) { A.toast(Lp('ИИ не предложил теги', 'AI returned no tags')); return; }
        const cur = new Set(Array.isArray(b.tags) ? b.tags : []);
        for (const tg of tags) cur.add(tg);
        A.state.bookmarks = await A.invoke('bookmarks:update', { id, patch: { tags: Array.from(cur) } });
        A.afterBookmarksChanged(); A.toast(Lp('Теги добавлены: ', 'Tags added: ') + tags.join(', '), 'ok'); paint();
      });
    });
  }

  // ======================================================================
  // История
  // ======================================================================

  function dayKey(ts) { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

  function ensureHistTip() {
    let tip = document.getElementById('hist-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'hist-tip'; tip.className = 'hist-tip hidden'; tip.setAttribute('role', 'tooltip');
      document.body.appendChild(tip);
    }
    return tip;
  }

  function renderHistory(el, tab) {
    const A = PA(); const t = A.t; const ps = tab.pageState;
    if (ps.query === undefined) ps.query = '';
    if (!ps.dateFilter) ps.dateFilter = 'all';
    if (ps.host === undefined) ps.host = '';
    const root = mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${A.esc(t('titleHistory'))}</h1>
      <div class="page-actions"><select class="select" id="hist-host" style="width:170px" title="${A.esc(Lp('Фильтр по сайту', 'Filter by site'))}"><option value="">${A.esc(Lp('Все сайты', 'All sites'))}</option></select><select class="select" id="hist-older" style="width:110px" title="${A.esc(Lp('Старше скольких дней удалить', 'Delete entries older than'))}">${[30, 90, 180, 365].map((d) => `<option value="${d}">${d} ${A.esc(Lp('дн.', 'd.'))}</option>`).join('')}</select><button class="btn" id="hist-clear-older">${A.svg('trash', 14)} ${A.esc(Lp('Старше', 'Older'))}</button><button class="btn danger" id="hist-clear">${A.svg('trash', 14)} ${A.esc(t('clearHistory'))}</button><input class="input" id="hist-q" style="width:200px" placeholder="${A.esc(t('histSearch'))}" value="${A.esc(ps.query)}"></div></div>
      ${dateFilterChips(ps.dateFilter)}
      <div id="hist-chart" class="hist-chart"></div>
      <div class="hist-actions"><button class="btn small-btn" id="hist-keep7" title="${A.esc(Lp('Оставить только за последние 7 дней и топ-20 сайтов', 'Keep only last 7 days and top-20 sites'))}">${A.esc(Lp('7 дней + топ-20', '7 days + top-20'))}</button><button class="btn small-btn" id="hist-older30">${A.esc(Lp('Удалить старше 30 дней', 'Delete older than 30 days'))}</button><span style="flex:1"></span><button class="btn small-btn" id="hist-export-json">${A.esc(Lp('Экспорт JSON', 'Export JSON'))}</button><button class="btn small-btn" id="hist-export-html">${A.esc(Lp('Экспорт HTML', 'Export HTML'))}</button></div>
      <div id="hist-list"><div class="empty">…</div></div></div>`);
    const listEl = root.querySelector('#hist-list');
    const clearBtn = root.querySelector('#hist-clear');
    const hostSel = root.querySelector('#hist-host');
    A.invoke('history:hosts').then((hosts) => {
      if (!Array.isArray(hosts)) return;
      hostSel.innerHTML = `<option value="">${A.esc(Lp('Все сайты', 'All sites'))}</option>` + hosts.map((h) => `<option value="${A.esc(h.host)}"${ps.host === h.host ? ' selected' : ''}>${A.esc(h.host)} (${h.count})</option>`).join('');
    }).catch(() => {});
    hostSel.addEventListener('change', () => { ps.host = hostSel.value; paint(); });
    root.querySelector('#hist-keep7').addEventListener('click', async () => {
      const ok = await A.confirmModal({ title: Lp('Оставить только за последние 7 дней и топ-20 сайтов?', 'Keep only the last 7 days and top-20 sites?'), text: t('confirmClearHistoryHint'), okLabel: Lp('Применить', 'Apply'), danger: true });
      if (!ok) return;
      const r = await A.invoke('history:cleanupPreset', { kind: 'keep7top20' });
      A.toast(Lp('Удалено записей: ', 'Entries removed: ') + ((r && r.removed) || 0), 'ok');
      A.refreshInternalRoute('history');
      if (A.refreshSidebar) A.refreshSidebar();
    });
    root.querySelector('#hist-older30').addEventListener('click', async () => {
      const ok = await A.confirmModal({ title: Lp('Удалить всё старше 30 дней?', 'Delete everything older than 30 days?'), text: t('confirmClearHistoryHint'), okLabel: Lp('Удалить', 'Delete'), danger: true });
      if (!ok) return;
      const r = await A.invoke('history:cleanupPreset', { kind: 'older30' });
      A.toast(Lp('Удалено записей: ', 'Entries removed: ') + ((r && r.removed) || 0), 'ok');
      A.refreshInternalRoute('history');
      if (A.refreshSidebar) A.refreshSidebar();
    });
    const exportHist = async (kind) => {
      const startTs0 = dateRangeStart(ps.dateFilter);
      let list = [];
      try { list = await A.invoke('history:list', { query: ps.query, host: ps.host || '', limit: 5000 }); } catch {}
      list = (list || []).filter((h) => !startTs0 || (h.visitedAt || 0) >= startTs0);
      if (!list.length) { A.toast(Lp('Нет записей для экспорта', 'Nothing to export')); return; }
      let r;
      if (kind === 'json') {
        r = await A.invoke('app:saveTextFile', { defaultName: 'qsdec-history.json', content: JSON.stringify(list, null, 2), filters: [{ name: 'JSON', extensions: ['json'] }] });
      } else {
        const rows = list.map((h) => `<li><a href="${A.esc(h.url)}">${A.esc(h.title || h.url)}</a><br><small>${A.esc(h.url)} · ${A.esc(A.fmtDateTime(h.visitedAt))}</small></li>`).join('\n');
        const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>QSDEC Browser — ${A.esc(Lp('История', 'History'))}</title><style>body{font-family:system-ui,sans-serif;max-width:900px;margin:30px auto;padding:0 16px}li{margin:8px 0}small{color:#777}</style></head><body><h1>QSDEC Browser — ${A.esc(Lp('История', 'History'))}</h1><p>${new Date().toISOString()}</p><ol>${rows}</ol></body></html>`;
        r = await A.invoke('app:saveTextFile', { defaultName: 'qsdec-history.html', content: html, filters: [{ name: 'HTML', extensions: ['html'] }] });
      }
      if (r && r.ok) A.toast(Lp('История экспортирована', 'History exported'), 'ok');
    };
    root.querySelector('#hist-export-json').addEventListener('click', () => exportHist('json'));
    root.querySelector('#hist-export-html').addEventListener('click', () => exportHist('html'));
    async function paintChart() {
      const box = root.querySelector('#hist-chart'); if (!box) return;
      try {
        const oldTip = document.getElementById('hist-tip'); if (oldTip) oldTip.classList.add('hidden');
        const all = await A.invoke('history:list', { query: '', host: ps.host || '', limit: 3000 });
        const today0 = dayKey(Date.now());
        const days = Array.from({ length: 30 }, (_, i) => today0 - (29 - i) * 86400000);
        const stats = new Map(days.map((d) => [d, { count: 0, hosts: new Map(), urls: new Set() }]));
        for (const h of (all || [])) {
          const k = dayKey(h.visitedAt); const st = stats.get(k); if (!st) continue;
          st.count++;
          const host = String(h.host || A.hostOf(h.url) || '').toLowerCase().replace(/^www\./, '') || '—';
          st.hosts.set(host, (st.hosts.get(host) || 0) + 1);
          if (h.url) st.urls.add(String(h.url));
        }
        const vals = days.map((d) => stats.get(d).count);
        const max = Math.max(1, ...vals);
        const total = vals.reduce((a, b) => a + b, 0);
        const lang = A.state.lang === 'en' ? 'en-GB' : 'ru-RU';
        box.innerHTML = `<div class="hist-chart-title">${A.esc(Lp('Посещаемость за 30 дней', 'Visits over 30 days'))}${ps.host ? ' · ' + A.esc(ps.host) : ''} · ${total}</div><div class="hist-chart-bars">${days.map((d, i) => {
          const v = vals[i];
          const short = new Date(d).toLocaleDateString(lang, { day: 'numeric', month: 'short' });
          return `<span class="hist-bar" tabindex="0" role="img" data-day="${d}" aria-label="${A.esc(short + ': ' + v + ' ' + Lp('посещений', 'visits'))}" style="height:${Math.max(2, Math.round((v / max) * 34))}px"></span>`;
        }).join('')}</div>`;
        const tip = ensureHistTip();
        const showTip = (barEl, clientX, clientY) => {
          const d = Number(barEl.dataset.day); const st = stats.get(d); if (!st || !tip) return;
          const dateStr = new Date(d).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
          const hostList = Array.from(st.hosts.entries()).sort((a, b) => b[1] - a[1]);
          const top = hostList.slice(0, 5);
          const word = A.state.lang === 'en' ? (st.count === 1 ? 'visit' : 'visits') : (st.count % 10 === 1 && st.count % 100 !== 11 ? 'посещение' : ([2, 3, 4].includes(st.count % 10) && ![12, 13, 14].includes(st.count % 100) ? 'посещения' : 'посещений'));
          const share = total ? Math.round((st.count / total) * 100) : 0;
          const rows = top.map(([h, c]) => `<div class="hist-tip-row"><span class="hist-tip-host">${A.esc(h)}</span><span class="hist-tip-count">${c}</span><span class="hist-tip-line"><i style="width:${Math.max(6, Math.round((c / Math.max(1, top[0][1])) * 100))}%"></i></span></div>`).join('');
          tip.innerHTML = `<div class="hist-tip-head">${A.esc(dateStr)}</div>
            <div class="hist-tip-total"><b>${st.count}</b> ${A.esc(word)} · ${A.esc(Lp('сайтов: ', 'sites: '))}${st.hosts.size} · ${A.esc(Lp('страниц: ', 'pages: '))}${st.urls.size}${total ? ' · ' + share + '% ' + A.esc(Lp('от 30 дней', 'of 30 days')) : ''}</div>
            ${top.length ? `<div class="hist-tip-sub">${A.esc(Lp('Из чего состоит столбец', 'What this bar is built from'))}</div>${rows}${hostList.length > 5 ? `<div class="hist-tip-more">${A.esc(Lp('и ещё сайтов: ', 'more sites: '))}${hostList.length - 5}</div>` : ''}` : `<div class="hist-tip-empty">${A.esc(Lp('В этот день посещений нет', 'No visits on this day'))}</div>`}`;
          tip.classList.remove('hidden');
          const r = barEl.getBoundingClientRect(); const tw = tip.offsetWidth; const th = tip.offsetHeight;
          let posLeft = clientX != null ? clientX + 14 : r.left + r.width / 2 - tw / 2;
          let posTop = clientY != null ? clientY - th - 12 : r.top - th - 8;
          if (clientX != null && posLeft + tw > window.innerWidth - 8) posLeft = Math.max(8, clientX - tw - 14);
          if (posLeft + tw > window.innerWidth - 8) posLeft = Math.max(8, window.innerWidth - tw - 8);
          if (posLeft < 8) posLeft = 8;
          if (posTop < 8) posTop = Math.min(window.innerHeight - th - 8, r.bottom + 10);
          if (posTop < 8) posTop = 8;
          tip.style.left = Math.round(posLeft) + 'px'; tip.style.top = Math.round(posTop) + 'px';
        };
        const hideTip = () => { tip.classList.add('hidden'); };
        box.querySelectorAll('.hist-bar').forEach((b) => {
          b.addEventListener('mouseenter', (e) => showTip(b, e.clientX, e.clientY));
          b.addEventListener('mousemove', (e) => showTip(b, e.clientX, e.clientY));
          b.addEventListener('mouseleave', hideTip);
          b.addEventListener('focus', () => showTip(b, null, null));
          b.addEventListener('blur', hideTip);
          b.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
        });
      } catch { box.innerHTML = ''; }
    }
    root.querySelector('#hist-clear-older').addEventListener('click', async () => {
      const days = Number(root.querySelector('#hist-older').value) || 90;
      const ok = await A.confirmModal({ title: Lp(`Очистить историю старше ${days} дней?`, `Clear history older than ${days} days?`), text: t('confirmClearHistoryHint'), okLabel: Lp('Очистить', 'Clear'), danger: true });
      if (!ok) return;
      const r = await A.invoke('history:clearOlder', { days });
      A.toast(Lp('Удалено записей: ', 'Entries removed: ') + ((r && r.removed) || 0), 'ok');
      A.refreshInternalRoute('history');
      if (A.refreshSidebar) A.refreshSidebar();
    });
    clearBtn.addEventListener('click', async () => {
      const ok = await A.confirmModal({ title: t('confirmClearHistory'), text: t('confirmClearHistoryHint'), okLabel: t('clearHistory'), danger: true });
      if (!ok) return;
      await A.invoke('history:clear');
      A.toast(t('historyCleared'));
      A.refreshInternalRoute('history');
      if (A.refreshSidebar) A.refreshSidebar();
    });
    async function paint() {
      const startTs = dateRangeStart(ps.dateFilter);
      paintChart();
      try { const any = await A.invoke('history:list', { query: '', limit: 1 }); clearBtn.disabled = !Array.isArray(any) || !any.length; } catch {}
      const list = (await A.invoke('history:list', { query: ps.query, host: ps.host || '', limit: 500 })).filter((h) => !startTs || (h.visitedAt || 0) >= startTs);
      if (!Array.isArray(list) || !list.length) { listEl.innerHTML = `<div class="empty">${A.esc(t('histEmpty'))}</div>`; return; }
      const today = dayKey(Date.now()); const yest = today - 86400000;
      const groups = new Map();
      for (const h of list) { const k = dayKey(h.visitedAt); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(h); }
      const keys = Array.from(groups.keys()).sort((a, b) => b - a);
      let html = '';
      for (const k of keys) {
        const label = k === today ? t('histToday') : k === yest ? t('histYesterday') : A.fmtDateLong(k);
        html += `<div class="hist-date">${A.esc(label)}</div><div class="list">`;
        for (const h of groups.get(k)) {
          html += `<div class="row" data-id="${A.esc(h.id)}" data-url="${A.esc(h.url)}"><span class="hist-time">${A.fmtTime(new Date(h.visitedAt))}</span>
            <span class="row-icon">${A.faviconHtml(h.favicon, h.title, h.host)}</span>
            <div class="row-main"><div class="row-title">${hlText(h.title || h.url, ps.query)}</div><div class="row-sub">${hlText(h.url, ps.query)}</div></div>
            <div class="row-actions"><button class="icon-btn small" data-act="del" title="${A.esc(t('histDelete'))}">${A.svg('trash', 15)}</button></div></div>`;
        }
        html += `</div>`;
      }
      listEl.innerHTML = html;
      listEl.querySelectorAll('.row').forEach((rowEl) => {
        rowEl.addEventListener('click', (e) => { if (e.target.closest('[data-act]')) return; A.openUrlNewTab(rowEl.dataset.url); });
        rowEl.querySelector('[data-act="del"]').addEventListener('click', async (e) => { e.stopPropagation(); await A.invoke('history:delete', { id: rowEl.dataset.id }); paint(); });
      });
    }
    paint();
    const qEl = root.querySelector('#hist-q');
    qEl.addEventListener('input', debounce(() => { ps.query = qEl.value; const pos = qEl.selectionStart; paint().then(() => { const n = document.querySelector('#hist-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } }); }, 220));
    root.querySelectorAll('[data-date]').forEach((b) => b.addEventListener('click', () => {
      ps.dateFilter = b.dataset.date;
      root.querySelectorAll('[data-date]').forEach((x) => x.classList.toggle('active', x === b));
      paint();
    }));
  }

  // ======================================================================
  // Загрузки
  // ======================================================================

  function renderDownloads(el, tab) {
    const A = PA(); const t = A.t; const ps = tab.pageState || {};
    if (ps.q === undefined) ps.q = '';
    if (!ps.sort) ps.sort = 'new';
    if (!ps.stateFilter) ps.stateFilter = (A.state.settings.v10 && A.state.settings.v10.downloads && A.state.settings.v10.downloads.filter) || 'all';
    const defenderOn = !(A.state.settings.v10 && A.state.settings.v10.downloads && A.state.settings.v10.downloads.defender === false);
    const vtd = (A.state.settings.v10 && A.state.settings.v10.downloads) || {};
    const vtOn = !!(vtd.vtEnabled === true && (vtd.hasVtApiKey || vtd.vtApiKey));
    const stateLabel = (st) => st === 'completed' ? t('dlStateCompleted') : st === 'cancelled' ? t('dlStateCancelled') : st === 'interrupted' ? t('dlStateInterrupted') : st === 'paused' ? t('dlStatePaused') : t('dlStateProgress');
    const root = mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${A.esc(t('titleDownloads'))}</h1>
      <div class="page-actions"><input class="input" id="dl-q" style="width:180px" placeholder="${A.esc(Lp('Поиск по загрузкам', 'Search downloads'))}" value="${A.esc(ps.q || '')}"><select class="select" id="dl-sort" style="width:170px"><option value="new"${ps.sort === 'new' ? ' selected' : ''}>${A.esc(Lp('Сначала новые', 'Newest first'))}</option><option value="old"${ps.sort === 'old' ? ' selected' : ''}>${A.esc(Lp('Сначала старые', 'Oldest first'))}</option><option value="name"${ps.sort === 'name' ? ' selected' : ''}>${A.esc(Lp('По имени', 'By name'))}</option><option value="size"${ps.sort === 'size' ? ' selected' : ''}>${A.esc(Lp('По размеру', 'By size'))}</option></select><button class="btn" id="dl-clear">${A.esc(t('dlClear'))}</button></div></div>
      <div class="tabs-line">${[['all', Lp('Все', 'All')], ['active', Lp('Активные', 'Active')], ['done', Lp('Завершённые', 'Completed')]].map(([k, l]) => `<button class="tab-pill${ps.stateFilter === k ? ' active' : ''}" data-dl-filter="${k}">${A.esc(l)}</button>`).join('')}</div>
      <div id="dl-list"></div></div>`);
    const listEl = root.querySelector('#dl-list');
    const qEl = root.querySelector('#dl-q');
    const sortEl = root.querySelector('#dl-sort');
    const clearBtn = root.querySelector('#dl-clear');
    const rowHtml = (d) => {
      const active = d.state === 'progressing' || d.state === 'paused';
      const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100)) : 0;
      const size = d.totalBytes > 0 ? `${A.fmtBytes(d.receivedBytes)} / ${A.fmtBytes(d.totalBytes)}` : A.fmtBytes(d.receivedBytes || 0);
      const speed = active && d.state === 'progressing' && d.speed > 0 ? ` · ${A.fmtBytes(d.speed)}/${A.esc(Lp('с', 's'))}` : '';
      const btns = [];
      if (d.state === 'progressing') btns.push(['pause', t('dlPause'), 'pause'], ['cancel', t('dlCancel'), 'close']);
      else if (d.state === 'paused') btns.push(['resume', t('dlResume'), 'play'], ['cancel', t('dlCancel'), 'close']);
      else if (d.state === 'completed') { btns.push(['open', t('dlOpen'), 'external'], ['folder', t('dlFolder'), 'folder']); if (defenderOn) btns.push(['defender', 'Defender', 'shield']); if (vtOn) btns.push(['virustotal', 'VirusTotal', 'shield']); btns.push(['remove', t('dlRemove'), 'trash']); }
      else { btns.push(['retry', t('dlRetry'), 'retry'], ['remove', t('dlRemove'), 'trash']); }
      return `<div class="dl-row" data-id="${A.esc(d.id)}"><span class="dl-icon">${A.svg(d.state === 'completed' ? 'check' : d.state === 'progressing' || d.state === 'paused' ? 'download' : 'warn', 18)}</span>
        <div class="dl-main"><div class="dl-name">${A.esc(d.filename || d.url)}</div><div class="dl-meta">${A.esc(A.hostOf(d.url))} · <span class="dl-state ${A.esc(d.state)}">${A.esc(stateLabel(d.state))}</span> · ${A.esc(size)}${speed}</div>
        ${active ? `<div class="dl-progress"><div class="dl-bar" style="width:${pct}%"></div></div>` : ''}</div>
        <div class="dl-actions">${btns.map(([act, label, ic]) => `<button class="btn small-btn" data-dl="${act}" title="${A.esc(label)}">${A.svg(ic, 14)}<span>${A.esc(label)}</span></button>`).join('')}</div></div>`;
    };
    const paint = () => {
      const all = (A.state.downloads || []).slice();
      const q = String(ps.q || '').trim().toLowerCase();
      const sf = ps.stateFilter || 'all';
      const stOk = (d) => sf === 'all' || (sf === 'active' ? (d.state === 'progressing' || d.state === 'paused') : d.state === 'completed');
      let list = all.filter((d) => stOk(d) && (!q || (d.filename || '').toLowerCase().includes(q) || (d.url || '').toLowerCase().includes(q) || A.hostOf(d.url).includes(q)));
      const sizeOf = (d) => d.totalBytes || d.receivedBytes || 0;
      const cmps = {
        new: (a, b) => (b.startedAt || 0) - (a.startedAt || 0),
        old: (a, b) => (a.startedAt || 0) - (b.startedAt || 0),
        name: (a, b) => String(a.filename || '').localeCompare(String(b.filename || ''), 'ru'),
        size: (a, b) => sizeOf(b) - sizeOf(a),
      };
      list.sort(cmps[ps.sort] || cmps.new);
      clearBtn.disabled = !all.some((d) => d.state !== 'progressing' && d.state !== 'paused');
      if (!list.length) { listEl.innerHTML = `<div class="empty">${A.esc(t('dlEmpty'))}</div>`; return; }
      listEl.innerHTML = `<div class="list">${list.map(rowHtml).join('')}</div>`;
      listEl.querySelectorAll('[data-dl]').forEach((btn) => btn.addEventListener('click', async () => {
        const rowEl = btn.closest('.dl-row'); if (!rowEl) return;
        const id = rowEl.dataset.id;
        if (btn.dataset.dl === 'defender') {
          const d0 = (A.state.downloads || []).find((x) => x.id === id);
          if (!d0 || !d0.path) { A.toast(Lp('Файл не найден на диске', 'File not found on disk'), 'error'); return; }
          const prev = btn.innerHTML; btn.disabled = true; btn.textContent = '…';
          const r = await A.invoke('downloads:defender', { path: d0.path });
          btn.disabled = false; btn.innerHTML = prev;
          if (r && r.ok) { if (r.clean) A.toast(Lp('Microsoft Defender: угроз не найдено', 'Microsoft Defender: no threats found'), 'ok'); else A.toast(Lp('Microsoft Defender: обнаружена угроза!', 'Microsoft Defender: threat detected!'), 'error', 7000); }
          else A.toast((r && r.error) || Lp('Проверка недоступна', 'Scan unavailable'), 'error');
          return;
        }
        if (btn.dataset.dl === 'virustotal') {
          const d0 = (A.state.downloads || []).find((x) => x.id === id);
          if (!d0 || !d0.path) { A.toast(Lp('Файл не найден на диске', 'File not found on disk'), 'error'); return; }
          const okSend = await A.confirmModal({ title: 'VirusTotal', text: Lp('Файл может быть отправлен стороннему сервису virustotal.com для проверки. Продолжить?', 'The file may be uploaded to the third-party service virustotal.com for scanning. Continue?'), okLabel: Lp('Продолжить', 'Continue'), danger: true });
          if (!okSend) return;
          const prev = btn.innerHTML; btn.disabled = true; btn.textContent = '…';
          const r = await A.invoke('downloads:virusTotal', { path: d0.path, uploadConsent: true });
          btn.disabled = false; btn.innerHTML = prev;
          if (!r || !r.ok) { A.toast((r && r.error) || Lp('Проверка VirusTotal недоступна', 'VirusTotal scan unavailable'), 'error', 8000); return; }
          const mr = document.getElementById('modal-root'); if (!mr) return;
          const st = r.stats || {};
          const mal = Number(st.malicious || 0), sus = Number(st.suspicious || 0), und = Number(st.undetected || 0), harm = Number(st.harmless || 0);
          const bad = mal + sus > 0; const pending = !!r.pending;
          const row = (k, v) => `<div class="set-row"><div class="set-label"><div class="t">${A.esc(k)}</div></div><div class="set-control"><b>${A.esc(String(v))}</b></div></div>`;
          const html = pending
            ? `<div class="modal-text">${A.esc(Lp('Файл отправлен в VirusTotal. Отчёт ещё готовится — нажмите кнопку «VirusTotal» у файла через минуту.', 'File uploaded to VirusTotal. The report is still being prepared — press the VirusTotal button again in a minute.'))}</div>`
            : `<div class="modal-text" style="color:${bad ? '#fca5a5' : '#86efac'};font-weight:600">${A.esc(bad ? Lp('VirusTotal: обнаружены угрозы или подозрительные срабатывания', 'VirusTotal: threats or suspicious detections found') : Lp('VirusTotal: угроз не обнаружено', 'VirusTotal: no threats found'))}</div>`
              + row(Lp('Вредоносных', 'Malicious'), mal) + row(Lp('Подозрительных', 'Suspicious'), sus) + row(Lp('Без обнаружений', 'Undetected'), und) + row(Lp('Безопасных', 'Harmless'), harm)
              + (r.sha256 ? `<div class="small muted" style="word-break:break-all;margin-top:4px">SHA-256: ${A.esc(r.sha256)}</div>` : '')
              + (r.uploaded ? `<div class="small muted" style="margin-top:4px">${A.esc(Lp('Файл отправлен на проверку VirusTotal.', 'File uploaded to VirusTotal.'))}</div>` : '');
          mr.innerHTML = `<div class="modal-backdrop"><div class="modal-card" style="max-width:520px"><div class="pa-head"><span class="modal-title">VirusTotal</span><button class="icon-btn small" data-vt="close">${A.svg('close', 16)}</button></div>${html}<div class="modal-actions">${r.permalink ? `<button class="btn" data-vt="open">${A.esc(Lp('Открыть отчёт на VirusTotal', 'Open VirusTotal report'))}</button>` : ''}<button class="btn primary" data-vt="close2">${A.esc(Lp('Закрыть', 'Close'))}</button></div></div></div>`;
          const done = () => { mr.innerHTML = ''; };
          mr.querySelectorAll('[data-vt="close"],[data-vt="close2"]').forEach((b) => b.addEventListener('click', done));
          const op = mr.querySelector('[data-vt="open"]'); if (op) op.addEventListener('click', () => { if (r.permalink) A.openUrlNewTab(r.permalink, { activate: true }); done(); });
          mr.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done(); });
          return;
        }
        A.state.downloads = await A.invoke('downloads:action', { id, action: btn.dataset.dl });
        paint();
      }));
    };
    qEl.addEventListener('input', debounce(() => { ps.q = qEl.value; paint(); }, 160));
    sortEl.addEventListener('change', () => { ps.sort = sortEl.value; paint(); });
    root.querySelectorAll('[data-dl-filter]').forEach((b) => b.addEventListener('click', () => {
      ps.stateFilter = b.dataset.dlFilter;
      root.querySelectorAll('[data-dl-filter]').forEach((x) => x.classList.toggle('active', x === b));
      paint();
    }));
    clearBtn.addEventListener('click', async () => {
      A.state.downloads = await A.invoke('downloads:clear');
      paint();
    });
    paint();
  }

  // ======================================================================
  // Заметки
  // ======================================================================

  function noteDisplayTitle(n) {
    const A = PA(); const title = String(n.title || '').trim();
    if (title) return title;
    const first = String(n.body || '').trim().split('\n')[0].trim().slice(0, 60);
    return first || A.t('notesUntitled');
  }

  function noteHtmlDoc(n) {
    const A = PA(); const esc = A.esc;
    const title = noteDisplayTitle(n);
    const body = A.mdToHtml(String(n.body || ''));
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Georgia,"Times New Roman",serif;line-height:1.6;max-width:820px;margin:24px auto;padding:0 18px;color:#222}h1{font-size:22px}pre{white-space:pre-wrap;background:#f4f4f4;padding:8px}blockquote{border-left:3px solid #8b5cf6;margin:10px 0;padding:6px 12px;background:#f7f5ff}</style></head><body><h1>${esc(title)}</h1>${n.host ? `<p style="color:#777;font-size:12px">${esc(n.host)}${n.url ? ' · ' + esc(n.url) : ''}</p>` : ''}${body}</body></html>`;
  }
  async function exportNote(n, kind) {
    const A = PA(); const title = noteDisplayTitle(n);
    const html = noteHtmlDoc(n);
    if (kind === 'pdf') {
      const r = await A.invoke('notes:exportPdf', { title: String(title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'note', html });
      if (r && r.ok) A.toast(Lp('PDF сохранён: ', 'PDF saved: ') + r.path, 'ok');
      else if (!r || !r.canceled) A.toast(Lp('Не удалось сохранить PDF', 'PDF export failed'), 'error');
      return;
    }
    const r = await A.invoke('app:saveTextFile', { defaultName: (String(title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'note') + '.doc', content: html, filters: [{ name: 'Word', extensions: ['doc'] }] });
    if (r && r.ok) A.toast(Lp('Документ Word сохранён: ', 'Word document saved: ') + r.path, 'ok');
    else if (!r || !r.canceled) A.toast(Lp('Не удалось сохранить документ', 'Export failed'), 'error');
  }

  function mountNoteEditor(container, note, opts = {}) {
    const A = PA(); const t = A.t; const esc = A.esc;
    const compact = !!opts.compact;
    const wrap = document.createElement('div');
    wrap.className = compact ? 'sb-note-editor' : 'note-editor-card';
    wrap.innerHTML = `<div class="note-top">
        ${compact ? `<button class="icon-btn small" data-nt="back" title="${esc(t('notesBack'))}">${A.svg('back', 15)}</button>` : ''}
        <input class="note-title-input" data-nt="title" placeholder="${esc(t('notesTitlePh'))}" value="${esc(note.title || '')}">
        <div class="note-tools"><button class="btn small-btn" data-nt="continue" title="${esc(Lp('ИИ продолжит абзац в вашем стиле', 'AI continues the paragraph in your style'))}">${A.svg('ai', 14)} ${esc(Lp('Допиши мысль', 'Continue'))}</button><button class="btn small-btn" data-nt="preview">${A.svg('eye', 14)} ${esc(t('notesPreview'))}</button><button class="btn small-btn" data-nt="word" title="${esc(Lp('Экспорт в Word', 'Export to Word'))}">Word</button><button class="btn small-btn" data-nt="pdf" title="${esc(Lp('Экспорт в PDF', 'Export to PDF'))}">PDF</button><button class="btn small-btn danger" data-nt="delete" title="${esc(t('notesDelete'))}">${A.svg('trash', 14)}</button></div>
      </div>
      <div class="note-meta-bar"><span data-nt="site"></span><button class="btn tiny" data-nt="attach"></button><span style="flex:1"></span><span data-nt="saved" class="small"></span></div>
      <textarea class="note-body" data-nt="body" placeholder="${esc(t('notesBodyPh'))}"></textarea>
      <div class="note-preview hidden" data-nt="previewbox"></div>`;
    container.appendChild(wrap);
    const q = (s) => wrap.querySelector(s);
    const titleI = q('[data-nt="title"]'); const bodyI = q('[data-nt="body"]'); const prevBox = q('[data-nt="previewbox"]');
    const savedEl = q('[data-nt="saved"]'); const siteEl = q('[data-nt="site"]'); const attachBtn = q('[data-nt="attach"]');
    bodyI.value = note.body || '';
    let preview = false;
    function paintMeta() {
      siteEl.textContent = note.host ? t('notesSite', { host: note.host }) : t('notesNoSite');
      attachBtn.textContent = note.host ? t('notesDetachSite') : t('notesAttachSite');
    }
    paintMeta();
    function save(now) {
      try { if (window.V11 && V11.trackNoteVersion) V11.trackNoteVersion(note); } catch {}
      savedEl.textContent = '…';
      const p = now ? A.noteSaveNow(note) : A.noteScheduleSave(note);
      Promise.resolve(p).then(() => { savedEl.textContent = t('notesSaved'); });
    }
    titleI.addEventListener('input', () => { note.title = titleI.value; note.updatedAt = Date.now(); save(false); if (opts.onEdited) opts.onEdited(note); });
    bodyI.addEventListener('input', () => { note.body = bodyI.value; note.updatedAt = Date.now(); save(false); if (preview) prevBox.innerHTML = A.mdToHtml(note.body || ''); if (opts.onEdited) opts.onEdited(note); });
    titleI.addEventListener('blur', () => A.noteSaveNow(note));
    bodyI.addEventListener('blur', () => A.noteSaveNow(note));
    q('[data-nt="preview"]').addEventListener('click', () => {
      preview = !preview; bodyI.classList.toggle('hidden', preview); prevBox.classList.toggle('hidden', !preview);
      if (preview) prevBox.innerHTML = A.mdToHtml(note.body || '');
    });
    const wordBtn = q('[data-nt="word"]'); if (wordBtn) wordBtn.addEventListener('click', () => exportNote(note, 'word'));
    const pdfBtn = q('[data-nt="pdf"]'); if (pdfBtn) pdfBtn.addEventListener('click', () => exportNote(note, 'pdf'));
    const contBtn = q('[data-nt="continue"]');
    if (contBtn) contBtn.addEventListener('click', async () => {
      if (!window.PF || !window.PF.continueNote) return;
      const prev = contBtn.innerHTML;
      contBtn.disabled = true; contBtn.textContent = Lp('Думаю…', 'Thinking…');
      try {
        const cont = await window.PF.continueNote(note);
        if (cont) {
          note.body = (note.body || '').replace(/\s+$/, '') + ((note.body || '').trim() ? '\n\n' : '') + cont;
          bodyI.value = note.body;
          note.updatedAt = Date.now();
          save(true);
          if (preview) prevBox.innerHTML = A.mdToHtml(note.body || '');
          if (opts.onEdited) opts.onEdited(note);
          A.toast(Lp('Абзац дописан', 'Paragraph continued'), 'ok');
        }
      } finally { contBtn.disabled = false; contBtn.innerHTML = prev; }
    });
    attachBtn.addEventListener('click', async () => {
      if (note.host) { note.host = null; note.url = null; }
      else {
        const tab = A.activeWebTab(); const host = tab ? A.hostOf(tab.url) : '';
        if (!host) { A.toast(t('notesNoSiteToAttach'), 'info'); return; }
        note.host = host; note.url = tab.url;
      }
      await A.noteSaveNow(note); paintMeta(); if (opts.onRequestRerender) opts.onRequestRerender();
    });
    q('[data-nt="delete"]').addEventListener('click', async () => {
      const ok = await A.confirmModal({ title: t('notesDeleteConfirm'), okLabel: t('delete'), danger: true });
      if (!ok) return;
      A.state.notes = await A.invoke('notes:delete', { id: note.id });
      if (opts.onDeleted) opts.onDeleted();
    });
    const backBtn = q('[data-nt="back"]');
    if (backBtn) backBtn.addEventListener('click', () => { if (opts.onBack) opts.onBack(); });
    return wrap;
  }

  function renderNotes(el, tab) {
    const A = PA(); const t = A.t; const ps = tab.pageState;
    if (ps.query === undefined) ps.query = '';
    if (ps.noteId && !A.state.notes.some((n) => n.id === ps.noteId)) ps.noteId = null;
    const root = mount(el, `<div class="page"><div class="page-head"><h1 class="page-title">${A.esc(t('titleNotes'))}</h1></div>
      <div class="notes-layout"><div class="notes-list-wrap">
        <div style="display:flex; gap:6px"><input class="input" id="notes-q" style="flex:1" placeholder="${A.esc(t('notesSearch'))}" value="${A.esc(ps.query)}"><button class="btn primary" id="notes-new" title="${A.esc(t('notesNew'))}">${A.svg('plus', 15)}</button></div>
        <div class="notes-list" id="notes-list"></div></div>
        <div id="notes-editor-host" style="flex:1; min-width:0; display:flex"></div></div></div>`);
    const listEl = root.querySelector('#notes-list'); const host = root.querySelector('#notes-editor-host'); const qEl = root.querySelector('#notes-q');
    function paintList() {
      const q = (ps.query || '').trim().toLowerCase();
      const list = (A.state.notes || []).filter((n) => !q || noteDisplayTitle(n).toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q) || (n.host || '').toLowerCase().includes(q)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      if (!list.length) { listEl.innerHTML = `<div class="sb-empty">${A.esc(t('notesEmpty'))}</div>`; return; }
      listEl.innerHTML = list.map((n) => `<div class="note-item${n.id === ps.noteId ? ' active' : ''}" data-id="${A.esc(n.id)}"><div class="note-item-title">${A.esc(noteDisplayTitle(n))}</div><div class="note-item-sub">${A.esc(n.host || t('notesNoSite'))}</div></div>`).join('');
      listEl.querySelectorAll('.note-item').forEach((itemEl) => itemEl.addEventListener('click', () => { ps.noteId = itemEl.dataset.id; renderNotes(el, tab); }));
    }
    function paintEditor() {
      host.innerHTML = '';
      const note = (A.state.notes || []).find((n) => n.id === ps.noteId);
      if (!note) { host.innerHTML = `<div class="note-editor-card" style="flex:1"><div class="note-empty">${A.esc(t('notesPick'))}</div></div>`; return; }
      mountNoteEditor(host, note, { compact: false, onEdited: () => paintList(), onRequestRerender: () => renderNotes(el, tab), onDeleted: () => { ps.noteId = null; renderNotes(el, tab); } });
    }
    paintList(); paintEditor();
    qEl.addEventListener('input', debounce(() => { ps.query = qEl.value; paintList(); }, 180));
    root.querySelector('#notes-new').addEventListener('click', async () => {
      const now = Date.now();
      const saved = await A.noteSaveNow({ id: A.uid(), title: '', body: '', host: null, url: null, createdAt: now, updatedAt: now });
      if (saved) ps.noteId = saved.id;
      renderNotes(el, tab);
      setTimeout(() => { const inp = host.querySelector('.note-title-input'); if (inp) inp.focus(); }, 30);
    });
  }

  // ======================================================================
  // Мастер первого запуска
  // ======================================================================

  let wizard = null;
  const WZ_STEPS = ['lang', 'name', 'theme', 'search', 'import', 'done'];

  function openWizard() {
    const A = PA(); const s = A.state.settings;
    wizard = { step: 0, data: {
      language: A.effectiveLang(), userName: s.userName || '', themeMode: s.theme.mode,
      engine: s.search.engine || 'duckduckgo', imported: null,
    }};
    const root = document.getElementById('wizard');
    root.classList.remove('hidden');
    renderWizard();
  }
  function closeWizard() {
    wizard = null;
    const root = document.getElementById('wizard');
    root.classList.add('hidden'); root.innerHTML = '';
  }
  function rerenderWizardIfOpen() { if (wizard) renderWizard(); }

  function wizardBody() {
    const A = PA(); const t = A.t; const d = wizard.data; const esc = A.esc; const step = WZ_STEPS[wizard.step];
    if (step === 'lang') {
      const opt = (code, label) => `<button class="wizard-option${d.language === code ? ' active' : ''}" data-wz-lang="${code}"><span class="wizard-radio"></span><span>${esc(label)}</span></button>`;
      return `<div class="wizard-step-title">${esc(t('wzLangTitle'))}</div><div class="wizard-step-hint">${esc(t('wzLangHint'))}</div><div class="wizard-options">${opt('ru', 'Русский')}${opt('en', 'English')}</div>`;
    }
    if (step === 'name') {
      return `<div class="wizard-step-title">${esc(t('wzNameTitle'))}</div><div class="wizard-step-hint">${esc(t('wzNameHint'))}</div><input class="input" id="wz-name" type="text" placeholder="${esc(t('wzNamePh'))}" value="${esc(d.userName)}">`;
    }
    if (step === 'theme') {
      const presets = A.THEME_PRESETS;
      const card = (mode) => {
        const c = presets[mode];
        return `<button class="theme-card${d.themeMode === mode ? ' active' : ''}" data-wz-theme="${mode}"><div class="theme-prev" style="background:${c.bg}"><div class="tp-bar" style="background:${c.surface}"></div><div class="tp-body"><div class="tp-side" style="background:${c.surface}"></div><div class="tp-main" style="background:${c.bg}"><div style="width:46%;height:8px;margin:12px auto;border-radius:4px;background:${c.accent}"></div></div></div></div><span class="tc-name">${esc(t('theme' + cap(mode)))}</span></button>`;
      };
      return `<div class="wizard-step-title">${esc(t('wzThemeTitle'))}</div><div class="wizard-step-hint">${esc(t('wzThemeHint'))}</div><div class="theme-cards">${card('light')}${card('dark')}${card('custom')}</div><div class="wizard-step-hint">${esc(t('themeCustomHint'))}</div>`;
    }
    if (step === 'search') {
      const built = A.BUILTIN_ENGINES;
      const opt = (id, label) => `<button class="wizard-option${d.engine === id ? ' active' : ''}" data-wz-engine="${id}"><span class="wizard-radio"></span><span>${esc(label)}</span></button>`;
      return `<div class="wizard-step-title">${esc(t('wzSearchTitle'))}</div><div class="wizard-step-hint">${esc(t('wzSearchHint'))}</div><div class="wizard-options">${Object.keys(built).map((id) => opt(id, t(built[id].key))).join('')}${(A.state.settings.search.customEngines || []).map((e) => opt(e.id, e.name)).join('')}</div>`;
    }
    if (step === 'import') {
      const res = d.imported === null ? '' : `<div class="wizard-step-hint" style="color:var(--ok)">${esc(d.imported > 0 ? t('wzImportDone', { n: d.imported }) : t('importEmpty'))}</div>`;
      return `<div class="wizard-step-title">${esc(t('wzImportTitle'))}</div><div class="wizard-step-hint">${esc(t('wzImportHint'))}</div><div><button class="btn primary" data-wz-import="1">${esc(t('wzImportBtn'))}</button></div>${res}<div class="wizard-step-hint">${esc(t('wzImportSkip'))}</div>`;
    }
    const name = d.userName.trim();
    return `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:12px;flex:1"><div style="width:64px;height:64px;border-radius:18px;background:var(--surface-2);display:flex;align-items:center;justify-content:center">${A.svg('qsdec', 42)}</div><div class="wizard-step-title" style="font-size:20px">${esc(t('wzDoneTitle'))}${name ? ', ' + esc(name) : ''}</div><div class="wizard-step-hint">${esc(t('wzDoneHint'))}</div></div>`;
  }

  function renderWizard() {
    if (!wizard) return;
    const A = PA(); const t = A.t; const esc = A.esc; const step = wizard.step;
    const root = document.getElementById('wizard');
    const last = step === WZ_STEPS.length - 1;
    root.innerHTML = `<div class="wizard-card">
      <div class="wizard-head"><div class="wizard-logo">${A.svg('qsdec', 24)}</div><div class="wizard-head-text"><div class="wizard-title">${esc(t('wzWelcome'))}</div><div class="wizard-sub">${esc(t('wzSubtitle'))}</div></div><span class="chip">${esc(t('wzStep', { i: step + 1, n: WZ_STEPS.length }))}</span></div>
      <div class="wizard-dots">${WZ_STEPS.map((_, i) => `<div class="wdot${i === step ? ' active' : i < step ? ' done' : ''}"></div>`).join('')}</div>
      <div class="wizard-body">${wizardBody()}</div>
      <div class="wizard-foot"><button class="btn${step === 0 ? ' hidden' : ''}" data-wz="back">${esc(t('wzBack'))}</button><div class="wf-right">${last ? `<button class="btn primary" data-wz="finish">${esc(t('wzFinish'))}</button>` : `<button class="btn primary" data-wz="next">${esc(t('wzNext'))}</button>`}</div></div>
    </div>`;
    root.querySelectorAll('[data-wz-lang]').forEach((b) => b.addEventListener('click', () => {
      wizard.data.language = b.dataset.wzLang; A.state.settings.language = b.dataset.wzLang; A.applyLanguage(); renderWizard();
    }));
    const nameI = root.querySelector('#wz-name');
    if (nameI) { nameI.addEventListener('input', () => { wizard.data.userName = nameI.value; }); nameI.focus(); }
    root.querySelectorAll('[data-wz-theme]').forEach((b) => b.addEventListener('click', () => {
      wizard.data.themeMode = b.dataset.wzTheme; A.state.settings.theme.mode = b.dataset.wzTheme; A.applyTheme(); renderWizard();
    }));
    root.querySelectorAll('[data-wz-engine]').forEach((b) => b.addEventListener('click', () => {
      wizard.data.engine = b.dataset.wzEngine; renderWizard();
    }));
    const impBtn = root.querySelector('[data-wz-import]');
    if (impBtn) impBtn.addEventListener('click', async () => {
      const r = await A.invoke('bookmarks:import');
      if (!r || r.canceled) return;
      if (r.error) { A.toast(t('errorGeneric', { msg: r.error }), 'error'); return; }
      if (Array.isArray(r.list)) { A.state.bookmarks = r.list; A.afterBookmarksChanged(); }
      wizard.data.imported = r.added || 0; renderWizard();
    });
    root.querySelectorAll('[data-wz]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.wz === 'back') { wizard.step = Math.max(0, wizard.step - 1); renderWizard(); }
      else if (b.dataset.wz === 'next') { wizard.step = Math.min(WZ_STEPS.length - 1, wizard.step + 1); renderWizard(); }
      else if (b.dataset.wz === 'finish') {
        const d = { ...wizard.data };
        closeWizard();
        await A.saveSettings({ firstRunDone: true, language: d.language, userName: d.userName.trim(), theme: { mode: d.themeMode }, search: { engine: d.engine } });
        A.afterWizardFinished();
      }
    }));
  }

  // ======================================================================
  // Безопасность страницы
  // ======================================================================
  function renderSecurity(el, tab) {
    const A = PA(); const t = A.t; const esc = A.esc; const s = A.state.settings;
    const target = A.state.securityTarget;
    if (!target) {
      mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${esc(t('titleSecurity'))}</h1></div><div class="empty">${esc(t('secNoTarget'))}</div></div>`);
      return;
    }
    const root = mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${esc(t('titleSecurity'))}</h1><div class="page-actions"><button class="btn" id="sec-refresh">${A.svg('retry', 14)} ${esc(t('secRefresh'))}</button></div></div>
      <div class="sect-card" id="sec-main"><div class="set-row"><div class="set-label muted">…</div></div></div>
      <div class="sect-note" style="padding:8px 2px">${esc(t('secAuditNote'))}</div></div>`);
    const paint = async () => {
      let thirdParty = [];
      try { const r = await A.invoke('security:audit', { wcId: target.wcId }); thirdParty = (r && r.thirdParty) || []; } catch {}
      const https = /^https:\/\//i.test(target.url);
      const host = A.hostOf(target.url);
      const exception = (s.adblock.exceptions || []).includes(host);
      const blocked = target.blocked != null ? target.blocked : 0;
      const yn = (v) => esc(v ? t('secOn') : t('secOff'));
      const tp = thirdParty.length
        ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;justify-content:flex-end">${thirdParty.slice(0, 24).map((h) => `<span class="chip">${esc(h)}</span>`).join('')}${thirdParty.length > 24 ? `<span class="chip">+${thirdParty.length - 24}</span>` : ''}</div>`
        : `<span class="muted">${esc(t('secThirdPartyNone'))}</span>`;
      const row = (l, v, hint) => `<div class="set-row"><div class="set-label"><div class="t">${esc(l)}</div>${hint || ''}</div><div class="set-control" style="text-align:right;flex-wrap:wrap;justify-content:flex-end">${v}</div></div>`;
      root.querySelector('#sec-main').innerHTML = [
        row(t('secUrl'), `<span class="small" style="word-break:break-all;max-width:420px">${esc(target.url)}</span>`),
        row(t('secProtocol'), https ? `<span class="chip" style="color:var(--ok)">${A.svg('lock', 12)} ${esc(t('secHttpsOk'))}</span>` : `<span class="chip" style="color:var(--warning)">${A.svg('warn', 12)} ${esc(t('secHttpBad'))}</span>`),
        row(t('secBlocked'), `<b>${blocked}</b>`),
        row(t('secAdblock'), esc(exception ? t('secSiteException') : (s.adblock.enabled ? t('secOn') : t('secOff')))),
        row(t('secPrivacy'), `${esc(t('priv3p'))}: ${yn(s.privacy.blockThirdPartyCookies)}<br>${esc(t('privDNT'))}: ${yn(s.privacy.sendDNT)}`),
        row(t('secThirdParty'), `<b>${thirdParty.length}</b>`, tp),
        row(t('secPermissions'), `<span class="muted">${esc(t('secPermissionsNone'))}</span>`),
      ].join('');
    };
    paint();
    root.querySelector('#sec-refresh').addEventListener('click', paint);
  }

  // ======================================================================
  // Сравнение поисковиков
  // ======================================================================
  // Страницы «Сравнение поисковиков» и «Цитаты» вынесены в модуль pages-citations-compare.js.
  function renderSearchCompare(el, tab) { if (window.QSDECPagesCitationsCompare) return window.QSDECPagesCitationsCompare.renderSearchCompare(el, tab); }
  function renderCitations(el, tab) { if (window.QSDECPagesCitationsCompare) return window.QSDECPagesCitationsCompare.renderCitations(el, tab); }
  function citationFormats(c, t) { return window.QSDECPagesCitationsCompare ? window.QSDECPagesCitationsCompare.citationFormats(c, t) : {}; }

  window.Pages = {
    renderNewTab, renderSettings, renderBookmarks, renderHistory, renderDownloads, renderNotes,
    renderSecurity, renderSearchCompare, renderCitations,
    mountNoteEditor, noteDisplayTitle, openWizard, closeWizard, rerenderWizardIfOpen,
    GROUP_COLORS, SETTINGS_META,
  };
})();
