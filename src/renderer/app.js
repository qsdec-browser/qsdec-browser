/* QSDEC Browser — основной интерфейс: вкладки, панель, адресная строка, сайдбар */
'use strict';
(function () {
  const tabsEl = () => $('#tabs');
  const webviewsEl = () => $('#webviews');
  const internalPagesEl = () => $('#internal-pages');
  const Lm = (ru, en) => (state.lang === 'en' ? en : ru);
  function runV17(fn, ...args) { try { if (window.QSDECLazy) QSDECLazy.run('v17', fn, ...args); } catch {} }
  function v17NeedsBoot() {
    try {
      const raw = localStorage.getItem('qsdec.v17.state'); if (!raw) return false;
      const s = JSON.parse(raw); if (!s || typeof s !== 'object') return false;
      return !!((Array.isArray(s.snoozed) && s.snoozed.length) || (s.focus && Number(s.focus.activeUntil) > Date.now()) || (s.siteRules && typeof s.siteRules === 'object' && Object.keys(s.siteRules).length) || (s.translate && Array.isArray(s.translate.autoSites) && s.translate.autoSites.length));
    } catch { return false; }
  }

  // -----------------------------------------------------------------------
  // Язык / раскладка / настройки
  // -----------------------------------------------------------------------
  function applyLanguage() {
    state.lang = effectiveLang();
    document.documentElement.lang = state.lang;
    for (const el of $$('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of $$('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
    for (const el of $$('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
    if (state.settings) {
      renderTabs(); renderToolbar(); renderSidebar(); renderBookmarksBar();
      refreshAllInternalPages();
      updateHttpWarning(); updateErrorOverlay(); updateDocumentTitle(); updateDownloadsBadge();
      const fi = $('#find-input'); if (fi) fi.placeholder = t('findPlaceholder');
      const ok = $('#http-warning-ok'); if (ok) ok.textContent = t('httpOk');
      if (window.Pages) window.Pages.rerenderWizardIfOpen();
    }
  }
  function applyLayout() {
    if (!state.settings) return;
    const sb = state.settings.sidebar;
    document.body.dataset.sidebarSide = sb.side;
    document.documentElement.style.setProperty('--sidebar-width', (Number(sb.width) || 280) + 'px');
    try { if (window.V13 && typeof V13.applyLayout === 'function') V13.applyLayout(); } catch {}
  }
  function updatePhotoSearchButton() {
    const btn = $('#btn-photo-search');
    if (!btn) return;
    const eng = String((state.settings && state.settings.search && state.settings.search.engine) || 'duckduckgo').toLowerCase();
    btn.classList.toggle('hidden', !(eng === 'yandex' || eng === 'google'));
  }

  function applySettings(updated, { external = false } = {}) {
    const prev = state.settings || { sidebar: {}, theme: {}, language: 'system', accessibility: {} };
    const prevLang = state.lang;
    const prevA11y = JSON.stringify((prev && prev.accessibility) || {});
    const prevEnergy = !!(prev && prev.energy && prev.energy.enabled);
    state.settings = updated;
    applyMemoryMode();
    updatePhotoSearchButton();
    applyTheme();
    const newLang = effectiveLang();
    if (newLang !== prevLang) {
      applyLanguage();
    } else {
      const ps = prev.sidebar || {}; const ns = updated.sidebar || {};
      const sideChanged = ps.alwaysVisible !== ns.alwaysVisible || ps.side !== ns.side || ps.width !== ns.width || ps.section !== ns.section;
      applyLayout();
      if (sideChanged) renderSidebar();
      renderBookmarksBar();
      renderToolbar();
      updateDocumentTitle();
      updateDownloadsBadge();
      if (external) refreshAllInternalPages();
      const at = activeTab();
      if (at && at.isInternal && at.route === 'newtab') {
        const homeChanged = ['nsv', 'search', 'userName', 'startPage', 'pinnedQuickLinks', 'v10'].some((k) => JSON.stringify(prev[k] === undefined ? null : prev[k]) !== JSON.stringify(updated[k] === undefined ? null : updated[k]));
        if (homeChanged) renderInternalPage(at);
      }
      renderSidebar();
    }
    if (JSON.stringify(updated.accessibility || {}) !== prevA11y) applyAccessibilityToAllTabs();
    if (prevEnergy && !(updated.energy && updated.energy.enabled)) wakeSuspendedTabs();
    try { if (window.PF2 && window.PF2.onSettings) window.PF2.onSettings(); } catch {}
    try { if (window.PF3 && window.PF3.onSettings) window.PF3.onSettings(); } catch {}
  }
  async function saveSettings(patch) {
    const updated = await invoke('settings:set', patch);
    applySettings(updated, { external: false });
    return updated;
  }
  async function applyHotkeys(hotkeys) {
    const updated = await invoke('hotkeys:set', { hotkeys });
    applySettings(updated, { external: false });
    return updated;
  }

  // -----------------------------------------------------------------------
  // Вкладки: модель и жизненный цикл
  // -----------------------------------------------------------------------
  function activeTab() { return state.tabs.find((x) => x.id === state.activeId) || null; }
  function activeWebTab() { const tab = activeTab(); return tab && tab.webview ? tab : null; }
  function isActive(tab) { return !!tab && tab.id === state.activeId; }
  function internalTitle(route) { return t(INTERNAL_TITLE_KEYS[route] || 'titleNewTab'); }
  function pageTitleOf(tab) {
    if (!tab) return '';
    if (tab.isInternal) return internalTitle(tab.route);
    return tab.title || hostOf(tab.url) || tab.url || '';
  }
  function tabIconHtml(tab, size) {
    if (tab.isInternal) return svg(routeIcon(tab.route), size);
    if (!tab.favicon && tab.loading) return '<span class="tab-spinner"></span>';
    return faviconHtml(tab.favicon, tab.title, hostOf(tab.url));
  }

  function createTab(opts = {}) {
    const tab = {
      id: uid(), url: '', title: '', favicon: null, loading: false, blocked: 0, pinned: !!opts.pinned,
      groupId: opts.groupId || null, muted: false, audible: false, canGoBack: false, canGoForward: false,
      isInternal: false, route: null, webview: null, internalEl: null, wcId: null, zoom: 1, error: null,
      httpDismissed: false, pageState: {}, _seq: 0, el: null, _histTimer: null, historyEntryId: null, _histUrl: null,
      sbMode: null, lastActiveAt: Date.now(), suspended: false, _a11yCssKey: null, partition: opts.partition || '',
    };
    const pinnedCount = state.tabs.filter((x) => x.pinned).length;
    let index;
    if (opts.append) index = state.tabs.length;
    else if (opts.index !== undefined) index = opts.index;
    else if (opts.activate === false || state.activeId === null) index = state.tabs.length;
    else { const ai = state.tabs.findIndex((x) => x.id === state.activeId); index = ai >= 0 ? ai + 1 : state.tabs.length; }
    index = Math.max(0, Math.min(state.tabs.length, index));
    if (tab.pinned) index = Math.min(index, pinnedCount);
    else index = Math.max(index, pinnedCount);
    state.tabs.splice(index, 0, tab);

    if (opts.internal) setupInternalTab(tab, opts.internal);
    else if (opts.url) {
      if (opts.lazy) {
        tab.isInternal = false; tab.route = null; tab.url = opts.url; tab.title = hostOf(opts.url) || opts.url;
        tab.favicon = null; tab.error = null; tab.lazy = true; tab.suspended = true; tab.loading = false;
      } else setupWebTab(tab, opts.url);
    } else setupInternalTab(tab, 'newtab');

    renderTabs();
    if (opts.activate !== false) { selectTab(tab.id, { silent: true }); if (!state.restoring) playSound('open'); }
    else { refreshSidebarTabs(); scheduleSaveSession(); }
    return tab;
  }

  function setupInternalTab(tab, route) {
    tab.isInternal = true; tab.route = route; tab.url = 'qsdec://' + route;
    tab.title = internalTitle(route); tab.favicon = null; tab.error = null; tab.loading = false; tab.zoom = 1;
    const el = document.createElement('section');
    el.className = 'internal-page' + (isActive(tab) ? ' active' : '');
    el.dataset.route = route;
    internalPagesEl().appendChild(el);
    tab.internalEl = el;
    renderInternalPage(tab);
  }
  // SEC-10: единый allowlist URL для вкладок — модуль tab-url-guard.js.
  const TAB_ROUTES = (window.QSDECTabGuard && window.QSDECTabGuard.TAB_ROUTES) || new Set(['newtab', 'settings', 'history', 'bookmarks', 'downloads', 'notes', 'security', 'citations', 'search-compare', 'passwords']);
  function safeTabVerdict(raw) { return window.QSDECTabGuard ? window.QSDECTabGuard.safeTabVerdict(raw) : null; }

  function setupWebTab(tab, url) {
    const v = safeTabVerdict(url);
    if (!v || v.kind !== 'web') { setupInternalTab(tab, 'newtab'); return; }
    tab.isInternal = false; tab.route = null; tab.url = v.url; tab.title = hostOf(v.url) || v.url;
    tab.favicon = null; tab.error = null;
    createWebview(tab, v.url);
  }
  function createWebview(tab, url) {
    const verdict = safeTabVerdict(url);
    if (!verdict || verdict.kind !== 'web') return null;
    const wv = document.createElement('webview');
    wv.addEventListener('focus', () => { collapseSidebarPanel(); });
    const part = (state.isPrivate && state.partition) ? state.partition : (tab.partition || '');
    if (part) wv.setAttribute('partition', part);
    wv.setAttribute('preload', P.env.webviewPreloadUrl);
    wv.setAttribute('webpreferences', 'backgroundThrottling=yes,spellcheck=no');
    const v17BlockedStart = !!(window.V17 && V17.shouldBlockUrl && V17.shouldBlockUrl(verdict.url));
    if (v17BlockedStart) tab._v17BlockedUrl = verdict.url;
    wv.setAttribute('src', v17BlockedStart ? 'about:blank' : verdict.url);
    wv.className = 'webview' + (isActive(tab) ? ' active' : '');
    wv.addEventListener('dom-ready', () => {
      try { tab.wcId = wv.getWebContentsId(); } catch {}
      const z = (state.settings.zoomPerSite || {})[hostOf(tab.url)] || 1;
      try { wv.setZoomFactor(z); } catch {}
      tab.zoom = z;
      if (isActive(tab)) renderToolbar();
      applyA11yToTab(tab);
      try { if (window.V17 && V17.applySiteRule) V17.applySiteRule(tab, tab.url); } catch {}
      try {
        const h0 = hostOf(tab.url).replace(/^www\./, '');
        if ((state.settings.textOnlySites || []).includes(h0) && window.PA && window.PA._textOnlyCss) {
          wv.insertCSS(window.PA._textOnlyCss(state.settings.textOnlyFont || 'serif', Number(state.settings.textOnlyLineHeight) || 1.7)).catch(() => {});
        }
        if (state.settings.energy && (state.settings.energy.enabled || state.settings.energy.profile === 'saver')) {
          wv.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}').catch(() => {});
        }
      } catch {}
      try {
        const host0 = hostOf(tab.url);
        const cf = (state.settings.adblock && state.settings.adblock.customFilters) || '';
        const sel = [];
        for (const raw of cf.split(/\r?\n/)) {
          const line = raw.trim();
          const ii = line.indexOf('##');
          if (ii <= 0) continue;
          const h = line.slice(0, ii).trim().toLowerCase();
          if (h === host0 || h === '*') sel.push(line.slice(ii + 2));
        }
        if (sel.length) wv.executeJavaScript(`(() => { try { const st = document.getElementById('qsdec-element-block') || document.createElement('style'); st.id = 'qsdec-element-block'; st.textContent = ${JSON.stringify(sel.join(',') + '{display:none !important}')}; (document.head || document.documentElement).appendChild(st); } catch(e){} })()`, true).catch(() => {});
      } catch {}
      try {
        const scripts = JSON.parse(localStorage.getItem('qsdec_user_scripts') || '[]');
        if (Array.isArray(scripts)) {
          for (const s of scripts) {
            if (!s || s.enabled === false || !String(s.code || '').trim()) continue;
            const pat = String(s.match || s.pattern || '').trim();
            if (!pat) continue;
            let ok = false;
            try { ok = new RegExp(pat, 'i').test(tab.url); } catch { ok = String(tab.url).includes(pat); }
            if (ok) wv.executeJavaScript(s.code, true).catch(() => {});
          }
        }
      } catch {}
    });
    wv.addEventListener('did-finish-load', () => {
      applyA11yToTab(tab);
      try { if (window.V17 && V17.applySiteRule) V17.applySiteRule(tab, tab.url); } catch {}
    });
    wv.addEventListener('did-start-loading', () => { tab.loading = true; tab.error = null; updateTabElement(tab); });
    wv.addEventListener('did-stop-loading', () => {
      tab.loading = false; syncNavState(tab); updateTabElement(tab); scheduleSaveSession();
    });
    wv.addEventListener('did-navigate', (e) => {
      if (tab._v17BlockedUrl && (!e.url || e.url === 'about:blank')) return;
      tab.url = e.url || tab.url; onNavigated(tab, tab.url, false);
    });
    wv.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) { tab.url = e.url || tab.url; onNavigated(tab, e.url, true); } });
    wv.addEventListener('page-title-updated', (e) => {
      tab.title = e.title || hostOf(tab.url) || tab.url;
      if (tab.historyEntryId && tab._histUrl === tab.url) send('history:setTitle', { id: tab.historyEntryId, title: tab.title });
      updateTabElement(tab); refreshSidebarTabs(); scheduleSaveSession();
    });
    wv.addEventListener('page-favicon-updated', (e) => {
      const list = (e.favicons || []).filter(isSafeFavicon);
      if (list.length) { tab.favicon = list[0]; updateTabElement(tab); scheduleSaveSession(); }
    });
    wv.addEventListener('did-fail-load', (e) => {
      if (!e.isMainFrame || e.errorCode === -3 || e.errorCode === -20) return;
      tab.error = { code: e.errorCode, desc: e.errorDescription || '', url: e.validatedURL || tab.url };
      tab.loading = false;
      updateTabElement(tab);
      if (isActive(tab)) updateErrorOverlay();
    });
    wv.addEventListener('will-navigate', (e) => {
      try {
        const u = e.url || '';
        if (window.V17 && V17.shouldBlockUrl && V17.shouldBlockUrl(u)) {
          try { e.preventDefault(); } catch {}
          tab._v17BlockedUrl = u;
          if (isActive(tab)) V17.showFocusBlocked(tab, u);
        }
      } catch {}
    });
    wv.addEventListener('did-start-navigation', (e) => {
      try {
        if (!e.isMainFrame) return;
        const u = e.url || '';
        if (!u || u === 'about:blank' || /^qsdec:/i.test(u)) return;
        if (window.V17 && V17.shouldBlockUrl && V17.shouldBlockUrl(u)) {
          if (tab._v17BlockedUrl !== u) { tab._v17BlockedUrl = u; try { wv.stop(); } catch {} if (isActive(tab)) V17.showFocusBlocked(tab, u); }
          else { try { wv.stop(); } catch {} }
        }
      } catch {}
    });
    wv.addEventListener('found-in-page', (e) => {
      if (state.find.tabId !== tab.id) return;
      const r = e.result || {};
      state.find.matches = r.matches || 0; state.find.index = r.activeMatchOrdinal || 0;
      renderFindCount();
    });
    wv.addEventListener('ipc-message', (e) => {
      if (e.channel === 'qsdec-open-url') {
        const arg = e.args && e.args[0];
        if (arg && arg.url) openUrlNewTab(arg.url, { activate: !arg.background });
      } else if (e.channel === 'qsdec-ctrl-wheel') {
        if (isActive(tab)) { const dy = Number(e.args && e.args[0]) || 0; zoomActiveBy(dy > 0 ? -0.1 : 0.1); }
      } else if (e.channel === 'qsdec-block-element') {
        const arg = e.args && e.args[0];
        if (arg && arg.selector) blockElementOnSite(tab, arg.selector, arg.host);
      } else if (e.channel === 'qsdec-v11-sel' || e.channel === 'qsdec-v11-macro') {
        if (window.V11) { try { V11.onWebviewMessage(tab, e.channel, e.args && e.args[0]); } catch {} }
      }
    });
    webviewsEl().appendChild(wv);
    tab.webview = wv;
    if (v17BlockedStart && isActive(tab) && window.V17 && V17.showFocusBlocked) {
      try { V17.showFocusBlocked(tab, verdict.url); } catch {}
    }
    return wv;
  }

  function syncNavState(tab) {
    if (!tab || !tab.webview) return;
    try { tab.canGoBack = !!tab.webview.canGoBack(); tab.canGoForward = !!tab.webview.canGoForward(); } catch {}
  }
  function onNavigated(tab, url, inPage) {
    try { if (window.V12 && V12.onNavigated) V12.onNavigated(tab, url); } catch {}
    try { if (window.V17 && V17.onNavigated) V17.onNavigated(tab, url, inPage); } catch {}
    tab.error = null; tab.httpDismissed = false;
    if (!inPage) { tab.sbMode = null; tab.suspended = false; }
    const host = hostOf(url);
    const z = (state.settings.zoomPerSite || {})[host] || 1;
    tab.zoom = z;
    if (tab.webview) { try { tab.webview.setZoomFactor(z); } catch {} }
    syncNavState(tab);
    if (!inPage) scheduleHistoryAdd(tab, url);
    if (isActive(tab)) { renderToolbar(); updateHttpWarning(); updateErrorOverlay(); if (!inPage) renderSidebar(); }
    updateTabElement(tab);
    refreshSidebarTabs();
    scheduleSaveSession();
  }
  function scheduleHistoryAdd(tab, url) {
    clearTimeout(tab._histTimer);
    tab.historyEntryId = null; tab._histUrl = null;
    if (state.isPrivate || !/^https?:\/\//i.test(url)) return;
    const targetUrl = url;
    tab._histTimer = setTimeout(async () => {
      if (!tab.webview || tab.url !== targetUrl) return;
      try {
        const id = await invoke('history:add', { url: targetUrl, title: tab.title || hostOf(targetUrl), favicon: tab.favicon });
        if (id && tab.url === targetUrl) { tab.historyEntryId = id; tab._histUrl = targetUrl; }
      } catch {}
    }, 700);
  }

  function renderInternalPage(tab) {
    if (!tab || !tab.internalEl) return;
    const fnName = { newtab: 'renderNewTab', settings: 'renderSettings', history: 'renderHistory', bookmarks: 'renderBookmarks', downloads: 'renderDownloads', notes: 'renderNotes', security: 'renderSecurity', citations: 'renderCitations', 'search-compare': 'renderSearchCompare', passwords: 'renderPasswords' }[tab.route];
    const fn = window.Pages && fnName ? window.Pages[fnName] : null;
    if (!fn) return;
    tab.title = internalTitle(tab.route);
    try {
      const r = fn(tab.internalEl, tab);
      if (r && typeof r.catch === 'function') r.catch((e) => console.error('page render failed', tab.route, e));
    } catch (e) { console.error('page render failed', tab.route, e); }
    updateDocumentTitle();
    renderTabs();
  }
  function refreshInternalRoute(route) {
    for (const tab of state.tabs) {
      if (tab.isInternal && tab.route === route && tab.internalEl) renderInternalPage(tab);
    }
  }
  function refreshAllInternalPages() {
    for (const tab of state.tabs) {
      if (tab.isInternal && tab.internalEl) renderInternalPage(tab);
    }
  }
  function onInternalTabShown(tab) {
    if (!tab || !tab.internalEl) return;
    renderInternalPage(tab);
  }

  function destroyTab(tab) {
    clearTimeout(tab._histTimer);
    try { if (tab.webview) tab.webview.remove(); } catch {}
    try { if (tab.internalEl) tab.internalEl.remove(); } catch {}
    tab.webview = null; tab.internalEl = null; tab.el = null;
  }

  function selectTab(id, opts = {}) {
    const tab = state.tabs.find((x) => x.id === id);
    if (!tab) return;
    const prevTab = activeTab();
    if (state.find.open) closeFindBar(true);
    cancelHotkeyCapture();
    if (prevTab && prevTab.id !== id && state.settings && state.settings.privacy && state.settings.privacy.clipboardClearOnTab) {
      try { invoke('clipboard:clear').then((r) => { if (r && r.ok) toast(Lm2('Буфер очищен', 'Clipboard cleared')); }).catch(() => {}); } catch {}
    }
    state.activeId = id;
    if (prevTab && prevTab.id !== id) {
      prevTab.lastActiveAt = Date.now();
      maybePauseBackgroundMedia(prevTab);
      if (!opts.silent) playSound('click');
    }
    tab.lastActiveAt = Date.now();
    if (tab.suspended && !tab.webview && !tab.isInternal) resumeSuspendedTab(tab);
    for (const x of state.tabs) {
      const on = x.id === id;
      if (x.webview) x.webview.classList.toggle('active', on);
      if (x.internalEl) x.internalEl.classList.toggle('active', on);
    }
    renderTabs();
    renderToolbar(); updateHttpWarning(); updateErrorOverlay(); updateDocumentTitle();
    if (tab.isInternal) onInternalTabShown(tab);
    renderSidebar();
    try { if (window.V17 && V17.onTabSelected) V17.onTabSelected(tab); } catch {}
    scheduleSaveSession();
    const tEl = tab.el;
    if (tEl) { try { tEl.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {} }
  }

  function closeTab(id) {
    const idx = state.tabs.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const tab = state.tabs[idx];
    try { if (window.PF3 && PF3.hideTabPreview) PF3.hideTabPreview(); } catch {}
    try { if (window.V11 && V11.onTabClosed) V11.onTabClosed(tab.id); } catch {}
    clearTimeout(tab._histTimer);
    if (!state.isPrivate) {
      state.recentlyClosed.unshift({
        url: tab.url, title: pageTitleOf(tab), internal: !!tab.isInternal, route: tab.route || null,
        favicon: tab.favicon || null, pinned: !!tab.pinned, groupId: tab.groupId || null, closedAt: Date.now(),
      });
      if (state.recentlyClosed.length > 25) state.recentlyClosed.length = 25;
    }
    if (state.find.tabId === id) closeFindBar(false);
    destroyTab(tab);
    if (!state.restoring) playSound('close');
    state.tabs.splice(idx, 1);
    if (state.activeId === id) {
      state.activeId = null;
      const next = state.tabs[idx] || state.tabs[idx - 1];
      if (next) selectTab(next.id);
      else { renderTabs(); createTab({ internal: 'newtab', activate: true }); refreshSidebar(); return; }
    }
    renderTabs();
    refreshSidebar();
    scheduleSaveSession();
  }

  function reopenClosed(entry) {
    let item = entry || state.recentlyClosed[0];
    if (!item) return;
    const i = state.recentlyClosed.indexOf(item);
    if (i >= 0) state.recentlyClosed.splice(i, 1);
    let groupId = null;
    if (item.groupId && (state.groups || []).some((g) => g.id === item.groupId)) groupId = item.groupId;
    if (item.internal && item.route) {
      const existing = item.route !== 'newtab' ? state.tabs.find((x) => x.isInternal && x.route === item.route) : null;
      if (existing) { selectTab(existing.id); refreshSidebar(); return; }
      createTab({ internal: item.route, activate: true, groupId });
    } else if (item.url) {
      createTab({ url: item.url, activate: true, groupId });
    }
    refreshSidebar();
  }

  function openInternal(route) {
    if (route !== 'newtab') {
      const ex = state.tabs.find((x) => x.isInternal && x.route === route);
      if (ex) { selectTab(ex.id); return ex; }
    }
    return createTab({ internal: route, activate: true });
  }

  function convertToInternal(tab, route) {
    clearTimeout(tab._histTimer); tab.historyEntryId = null;
    destroyTab(tab);
    tab.sbMode = null; tab.suspended = false;
    setupInternalTab(tab, route);
    renderTabs();
    if (isActive(tab)) { onInternalTabShown(tab); renderToolbar(); updateHttpWarning(); updateErrorOverlay(); updateDocumentTitle(); renderSidebar(); }
    scheduleSaveSession();
  }
  function convertToWeb(tab, url) {
    clearTimeout(tab._histTimer);
    destroyTab(tab);
    tab.sbMode = null; tab.suspended = false;
    setupWebTab(tab, url);
    renderTabs();
    if (isActive(tab)) { renderToolbar(); updateHttpWarning(); updateErrorOverlay(); updateDocumentTitle(); renderSidebar(); }
    scheduleSaveSession();
  }
  function navigateTab(tab, url) {
    if (!url) return;
    if (window.V17 && V17.shouldBlockUrl && V17.shouldBlockUrl(url)) {
      tab._v17BlockedUrl = url;
      if (isActive(tab)) V17.showFocusBlocked(tab, url);
      return;
    }
    if (/^qsdec:\/\//i.test(url)) {
      const r = parseInternalRoute(url);
      if (r) { if (tab.isInternal && tab.route === r) { renderInternalPage(tab); return; } convertToInternal(tab, r); }
      return;
    }
    if (/^(mailto|tel|magnet):/i.test(url)) { invoke('app:openExternal', url); return; }
    if (tab.isInternal) { convertToWeb(tab, url); return; }
    if (tab.webview) { tab.error = null; updateErrorOverlay(); try { tab.webview.loadURL(url); } catch {} }
  }
  function navigateActiveTab(url) {
    if (!url) return;
    if (/^(mailto|tel|magnet):/i.test(url)) { invoke('app:openExternal', url); return; }
    const tab = activeTab();
    if (!tab) {
      const r = parseInternalRoute(url);
      if (r) createTab({ internal: r }); else createTab({ url });
      return;
    }
    navigateTab(tab, url);
  }
  function openUrlNewTab(rawUrl, { activate = true } = {}) {
    if (!rawUrl) return;
    let s = String(rawUrl).trim();
    if (!s) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && !s.startsWith('//')) s = normalizeInput(s) || '';
    if (!s) return;
    const v = safeTabVerdict(s);
    if (!v) return;
    if (v.kind === 'internal') {
      if (v.route === 'newtab') createTab({ internal: 'newtab', activate });
      else if (activate) openInternal(v.route); else createTab({ internal: v.route, activate: false });
      return;
    }
    if (v.kind === 'external') { invoke('app:openExternal', v.url); return; }
    createTab({ url: v.url, activate });
  }

  function updateTabElement(tab) {
    renderTabs();
    if (isActive(tab)) { renderToolbar(); updateDocumentTitle(); updateHttpWarning(); }
  }

  // -----------------------------------------------------------------------
  // Отрисовка полосы вкладок
  // -----------------------------------------------------------------------
  let dragTabId = null;
  function renderTabs() {
    const host = tabsEl();
    if (!host) return;
    const frag = document.createDocumentFragment();
    let prevGroup = null;
    for (const tab of state.tabs) {
      const el = document.createElement('div');
      const group = tab.groupId ? (state.groups || []).find((g) => g.id === tab.groupId) : null;
      const cmpSel = Array.isArray(state.compareSel) && state.compareSel.includes(tab.id);
      el.className = 'tab' + (tab.id === state.activeId ? ' active' : '') + (tab.pinned ? ' pinned' : '') + (tab.loading ? ' loading' : '') + (tab.groupId ? ' has-group' : '') + (tab.heavy ? ' heavy' : '') + (cmpSel ? ' compare-sel' : '');
      el.dataset.id = tab.id; el.draggable = true; el.setAttribute('role', 'tab');
      if (group) el.style.setProperty('--group-color', group.color);
      const chip = group && prevGroup !== tab.groupId && !tab.pinned;
      prevGroup = tab.groupId || null;
      el.title = pageTitleOf(tab) + (tab.blocked ? ' — ' + t('menuBlockedOnPage', { n: tab.blocked }) : '') + (tab.heavy ? ' — ' + Lm('тяжёлая вкладка', 'heavy tab') : '');
      let html = '';
      if (chip) html += `<span class="group-chip">${esc(group.name || t('groupDefaultName'))}</span>`;
      html += `<span class="tab-favicon">${tabIconHtml(tab, 16)}</span><span class="tab-title">${esc(pageTitleOf(tab))}</span>`;
      if (tab.audible || tab.muted) html += `<span class="tab-audio${tab.muted ? ' muted' : ''}" title="${esc(t(tab.muted ? 'ctxUnmuteTab' : 'ctxMuteTab'))}">${svg(tab.muted ? 'audioMute' : 'audio', 14)}</span>`;
      if (!tab.pinned) html += `<button class="tab-close" title="${esc(t('close'))}">${svg('close', 12)}</button>`;
      el.innerHTML = html;
      el.addEventListener('click', (e) => {
        if (e.target.closest('.tab-close')) { closeTab(tab.id); return; }
        if (e.target.closest('.tab-audio')) { e.stopPropagation(); toggleMuteTab(tab); return; }
        if (e.shiftKey) { e.preventDefault(); if (window.PF3 && PF3.toggleCompareSel) PF3.toggleCompareSel(tab.id); return; }
        selectTab(tab.id);
      });
      el.addEventListener('mouseenter', () => { try { if (window.PF3 && PF3.scheduleTabPreview) PF3.scheduleTabPreview(tab, el); } catch {} });
      el.addEventListener('mouseleave', () => { try { if (window.PF3 && PF3.hideTabPreview) PF3.hideTabPreview(); } catch {} });
      el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); closeTab(tab.id); } });
      el.addEventListener('contextmenu', (e) => showTabMenu(e, tab));
      el.addEventListener('dragstart', (e) => { dragTabId = tab.id; try { e.dataTransfer.setData('text/plain', tab.id); e.dataTransfer.effectAllowed = 'move'; } catch {} });
      el.addEventListener('dragend', () => { dragTabId = null; renderTabs(); });
      el.addEventListener('dragover', (e) => {
        if (!dragTabId || dragTabId === tab.id) return;
        e.preventDefault();
        const r = el.getBoundingClientRect(); const before = e.clientX < r.left + r.width / 2;
        el.classList.toggle('drag-over-left', before); el.classList.toggle('drag-over-right', !before);
      });
      el.addEventListener('dragleave', () => { el.classList.remove('drag-over-left', 'drag-over-right'); });
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!dragTabId || dragTabId === tab.id) return;
        const r = el.getBoundingClientRect(); const before = e.clientX < r.left + r.width / 2;
        moveTab(dragTabId, tab.id, before); dragTabId = null;
      });
      tab.el = el;
      frag.appendChild(el);
    }
    host.innerHTML = '';
    host.appendChild(frag);
    const a = host.querySelector('.tab.active');
    if (a) { try { a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {} }
  }

  function moveTab(dragId, targetId, before) {
    const drag = state.tabs.find((x) => x.id === dragId);
    const target = state.tabs.find((x) => x.id === targetId);
    if (!drag || !target || drag === target) return;
    state.tabs.splice(state.tabs.indexOf(drag), 1);
    let ti = state.tabs.indexOf(target);
    if (!before) ti += 1;
    const pinnedCount = state.tabs.filter((x) => x.pinned).length;
    if (drag.pinned) ti = Math.min(ti, pinnedCount); else ti = Math.max(ti, pinnedCount);
    ti = Math.max(0, Math.min(state.tabs.length, ti));
    state.tabs.splice(ti, 0, drag);
    renderTabs(); scheduleSaveSession(); refreshSidebarTabs();
  }

  function togglePinTab(tab) {
    tab.pinned = !tab.pinned;
    const arr = state.tabs; const i = arr.indexOf(tab); if (i < 0) return;
    arr.splice(i, 1);
    const pc = arr.filter((x) => x.pinned).length;
    arr.splice(pc, 0, tab);
    renderTabs(); refreshSidebarTabs(); scheduleSaveSession();
  }
  function duplicateTab(tab) {
    let newTab;
    if (tab.isInternal) newTab = createTab({ internal: tab.route, activate: true, groupId: tab.groupId });
    else newTab = createTab({ url: tab.url, activate: true, groupId: tab.groupId });
    return newTab;
  }
  function assignGroup(tab, groupId) {
    tab.groupId = groupId || null;
    renderTabs(); refreshSidebarTabs(); scheduleSaveSession();
  }
  async function createGroupForTab(tab) {
    const colors = (window.Pages && window.Pages.GROUP_COLORS) || ['#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#64748b'];
    const res = await promptModal({ title: t('newGroupTitle'), okLabel: t('ok'), colors, fields: [{ name: 'name', label: t('groupName'), value: '' }] });
    if (!res) return;
    const g = { id: 'g_' + uid().slice(0, 8), name: (res.name || '').trim() || t('groupDefaultName'), color: res.color || colors[0] };
    state.groups.push(g); tab.groupId = g.id;
    renderTabs(); refreshSidebarTabs(); scheduleSaveSession();
  }
  async function renameGroup(groupId) {
    const g = (state.groups || []).find((x) => x.id === groupId); if (!g) return;
    const res = await promptModal({ title: Lm2('Переименовать группу', 'Rename group'), okLabel: t('ok'), colors: (window.Pages && window.Pages.GROUP_COLORS) || [], fields: [{ name: 'name', label: t('groupName'), value: g.name || '' }] });
    if (!res) return;
    g.name = (res.name || '').trim() || g.name;
    if (res.color) g.color = res.color;
    renderTabs(); refreshSidebarTabs(); scheduleSaveSession();
  }
  function hibernateInactiveTabs() {
    let count = 0;
    for (const tb of state.tabs) {
      if (!tb || tb.id === state.activeId || tb.isInternal || !tb.webview || tb.suspended || tb.pinned || tb.audible) continue;
      suspendTab(tb); count++;
    }
    if (count) toast(Lm2('Выгружено вкладок: ' + count, 'Unloaded tabs: ' + count), 'ok');
    else toast(Lm2('Неактивных вкладок для выгрузки нет', 'No inactive tabs to unload'));
  }
  function closeOtherTabs(tab) {
    const others = state.tabs.filter((x) => x.id !== tab.id);
    for (const x of others) closeTab(x.id);
    if (state.tabs.some((x) => x.id === tab.id)) selectTab(tab.id);
  }
  function closeTabsToRight(tab) {
    const idx = state.tabs.findIndex((x) => x.id === tab.id);
    if (idx < 0) return;
    const right = state.tabs.slice(idx + 1);
    for (const x of right) closeTab(x.id);
    if (state.tabs.some((x) => x.id === tab.id)) selectTab(tab.id);
  }
  function toggleMuteTab(tab) {
    if (!tab || !tab.webview) return;
    tab.muted = !tab.muted;
    try { tab.webview.setAudioMuted(tab.muted); } catch {}
    renderTabs();
  }
  function showTabMenu(e, tab) {
    e.preventDefault();
    const groups = state.groups || [];
    const groupItems = groups.map((g) => ({ label: g.name || t('groupDefaultName'), color: g.color, checked: tab.groupId === g.id, action: () => assignGroup(tab, g.id) }));
    if (groupItems.length) groupItems.push({ sep: true });
    groupItems.push({ label: t('ctxNewGroup'), action: () => createGroupForTab(tab) });
    if (tab.groupId) { groupItems.push({ label: Lm2('Переименовать группу…', 'Rename group…'), action: () => renameGroup(tab.groupId) }); groupItems.push({ label: t('ctxRemoveGroup'), action: () => assignGroup(tab, null) }); }
    const idx = state.tabs.findIndex((x) => x.id === tab.id);
    const items = [];
    const selIds = Array.isArray(state.compareSel) ? state.compareSel.slice() : [];
    let cmpOtherId = null;
    if (selIds.length === 2 && selIds.includes(tab.id)) cmpOtherId = selIds.find((x) => x !== tab.id);
    else if (selIds.length === 1 && selIds[0] !== tab.id) cmpOtherId = selIds[0];
    if (cmpOtherId) {
      const other = state.tabs.find((x) => x.id === cmpOtherId);
      if (other && !other.isInternal && !tab.isInternal && other.url && tab.url && state.settings.v14 && state.settings.v14.tabs && state.settings.v14.tabs.compareAdvanced === true) {
        items.push({ label: Lm2('Открыть 2 страницы рядом', 'Open 2 pages side by side'), icon: 'columns', action: () => { if (window.PF3 && PF3.openCompare) PF3.openCompare(tab.id, other.id); } });
        items.push({ sep: true });
      }
    }
    items.push(
      { label: tab.pinned ? t('ctxUnpinTab') : t('ctxPinTab'), icon: 'pin', action: () => togglePinTab(tab) },
      { label: t('ctxDuplicateTab'), icon: 'tabs', action: () => duplicateTab(tab) },
      { label: t('ctxGroup'), icon: 'folder', submenu: groupItems }
    );
    if (window.V14 && typeof V14.addReadLater === 'function' && !tab.isInternal && tab.url) items.push({ label: Lm2('Прочитать позже', 'Read later'), icon: 'clock', action: () => window.V14.addReadLater(tab) });
    if (!tab.isInternal && /^https?:/i.test(tab.url || '')) {
      const tomorrow9 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime(); };
      items.push({ label: Lm2('Отложить вкладку', 'Snooze tab'), icon: 'clock', submenu: [
        { label: Lm2('На 15 минут', 'In 15 minutes'), icon: 'clock', action: () => runV17('snoozeTab', tab, Date.now() + 15 * 60000) },
        { label: Lm2('На 30 минут', 'In 30 minutes'), icon: 'clock', action: () => runV17('snoozeTab', tab, Date.now() + 30 * 60000) },
        { label: Lm2('На 1 час', 'In 1 hour'), icon: 'clock', action: () => runV17('snoozeTab', tab, Date.now() + 60 * 60000) },
        { label: Lm2('На 3 часа', 'In 3 hours'), icon: 'clock', action: () => runV17('snoozeTab', tab, Date.now() + 180 * 60000) },
        { label: Lm2('Завтра в 9:00', 'Tomorrow at 9:00'), icon: 'clock', action: () => runV17('snoozeTab', tab, tomorrow9()) },
        { sep: true },
        { label: Lm2('Все отложенные вкладки…', 'All snoozed tabs…'), icon: 'clock', action: () => runV17('openSnoozedPanel') },
      ] });
    }
    if (state.settings.v14 && state.settings.v14.tabs && state.settings.v14.tabs.manualHibernate === true) items.push({ label: Lm2('Выгрузить неактивные вкладки', 'Unload inactive tabs'), icon: 'bolt', action: () => hibernateInactiveTabs() });
    items.push({ sep: true });
    if (tab.audible || tab.muted) items.push({ label: tab.muted ? t('ctxUnmuteTab') : t('ctxMuteTab'), icon: tab.muted ? 'audio' : 'audioMute', action: () => toggleMuteTab(tab) });
    items.push(
      { label: t('ctxCloseTab'), icon: 'close', action: () => closeTab(tab.id) },
      { label: t('ctxCloseOthers'), action: () => closeOtherTabs(tab) }
    );
    if (state.tabs.slice(idx + 1).length) items.push({ label: t('ctxCloseRight'), action: () => closeTabsToRight(tab) });
    if (window.V11 && V11.extendTabMenu) { try { const ex = V11.extendTabMenu(tab); if (Array.isArray(ex) && ex.length) items.push(...ex); } catch {} }
    showCtxMenu(e.clientX, e.clientY, items.filter(Boolean));
  }

  // -----------------------------------------------------------------------
  // Сессия
  // -----------------------------------------------------------------------
  let sessionTimer = null;
  function buildSessionState() {
    return {
      tabs: state.tabs.map((tb) => ({ url: tb.url, title: pageTitleOf(tb), favicon: tb.favicon || null, pinned: !!tb.pinned, groupId: tb.groupId || null, internal: !!tb.isInternal, route: tb.route || null })),
      activeIndex: Math.max(0, state.tabs.findIndex((tb) => tb.id === state.activeId)),
      closed: state.recentlyClosed.slice(0, 25).map((c) => ({ url: c.url, title: c.title, internal: !!c.internal, route: c.route || null, favicon: c.favicon || null, pinned: !!c.pinned, groupId: c.groupId || null, closedAt: c.closedAt })),
      groups: state.groups || [],
    };
  }
  function scheduleSaveSession() {
    if (state.isPrivate || state.restoring) return;
    clearTimeout(sessionTimer);
    sessionTimer = setTimeout(() => { sessionTimer = null; try { send('session:save', buildSessionState()); } catch {} }, 350);
  }
  function restoreSession(session) {
    state.restoring = true;
    try {
      const entries = session && Array.isArray(session.tabs) ? session.tabs : [];
      const fastStart = !!(state.settings && state.settings.v10 && state.settings.v10.perf && state.settings.v10.perf.fastStart);
      const aiTarget = session && Number.isInteger(session.activeIndex) ? session.activeIndex : 0;
      entries.forEach((e, idx) => {
        if (!e) return;
        if (e.internal && e.route) createTab({ internal: e.route, pinned: !!e.pinned, groupId: e.groupId || null, activate: false, append: true });
        else if (e.url) {
          const lazy = fastStart && entries.length > 1 && idx !== Math.min(Math.max(0, aiTarget), entries.length - 1);
          const nt = createTab({ url: e.url, pinned: !!e.pinned, groupId: e.groupId || null, activate: false, append: true, lazy });
          if (lazy) { if (e.title) nt.title = e.title; if (e.favicon) nt.favicon = e.favicon; }
        }
      });
    } finally { state.restoring = false; }
    if (!state.tabs.length) {
      createTab({ internal: 'newtab', activate: true });
    } else {
      const ai = session && Number.isInteger(session.activeIndex) ? session.activeIndex : 0;
      const target = state.tabs[Math.min(Math.max(0, ai), state.tabs.length - 1)];
      selectTab(target.id);
    }
    scheduleSaveSession();
  }

  // -----------------------------------------------------------------------
  // Панель инструментов
  // -----------------------------------------------------------------------
  function renderToolbar() {
    const tab = activeTab();
    const wv = tab && tab.webview;
    const back = $('#btn-back'); const fwd = $('#btn-forward'); const rb = $('#btn-reload');
    if (back) back.disabled = !(wv && tab.canGoBack);
    if (fwd) fwd.disabled = !(wv && tab.canGoForward);
    if (rb) { rb.innerHTML = svg(tab && tab.loading ? 'stop' : 'reload', 18); rb.title = t(tab && tab.loading ? 'stop' : 'reload'); }
    const inp = $('#address-input');
    if (inp) {
      if (document.activeElement !== inp) inp.value = tab ? (tab.isInternal ? (tab.route === 'newtab' ? '' : 'qsdec://' + tab.route) : tab.url) : '';
      inp.placeholder = t('addressPlaceholder');
    }
    updateSecurityIcon(tab);
    const bm = $('#btn-bookmark');
    if (bm) {
      const can = !!(tab && !tab.isInternal && /^https?:/i.test(tab.url));
      const starred = can && bookmarked(tab.url);
      bm.disabled = !can;
      bm.innerHTML = svg(starred ? 'starFill' : 'star', 17);
      bm.classList.toggle('starred', starred);
      bm.title = t(starred ? 'removeFromBookmarks' : 'bookmarkThis');
    }
    const zi = $('#zoom-indicator');
    if (zi) {
      if (wv && tab.zoom && Math.abs(tab.zoom - 1) > 0.001) {
        zi.textContent = Math.round(tab.zoom * 100) + '%';
        zi.title = t('zoomReset');
        zi.classList.remove('hidden');
      } else zi.classList.add('hidden');
    }
    const sbBtn = $('#btn-sidebar');
    if (sbBtn) { sbBtn.classList.toggle('active', isSidebarVisible()); sbBtn.title = t('toggleSidebar'); }
    const trBtn = $('#btn-translate');
    if (trBtn) {
      const canTr = !!(tab && tab.webview);
      trBtn.disabled = !canTr;
      if (!trBtn.classList.contains('active')) trBtn.title = Lm('Перевести страницу', 'Translate page');
    }
    try { if (window.PF3 && window.PF3.updateAbButton) window.PF3.updateAbButton(); } catch {}
  }
  function updateSecurityIcon(tab) {
    const sec = $('#sec-icon'); if (!sec) return;
    if (!tab) { sec.className = 'qsdec'; sec.innerHTML = svg('qsdec', 16); sec.title = ''; return; }
    if (tab.isInternal) { sec.className = 'qsdec'; sec.innerHTML = svg('qsdec', 16); sec.title = 'qsdec://' + tab.route; return; }
    if (/^https:\/\//i.test(tab.url)) { sec.className = 'https'; sec.innerHTML = svg('lock', 15); sec.title = 'HTTPS'; }
    else if (/^http:\/\//i.test(tab.url)) { sec.className = 'http'; sec.innerHTML = svg('warn', 16); sec.title = 'HTTP'; }
    else { sec.className = ''; sec.innerHTML = svg('info', 15); sec.title = ''; }
  }
  function updateDocumentTitle() {
    const tab = activeTab();
    document.title = tab ? `${pageTitleOf(tab)} — QSDEC Browser` : 'QSDEC Browser';
  }

  function applyZoomToTab(tab, factor, persist) {
    factor = Math.max(0.25, Math.min(5, Math.round(Number(factor) * 100) / 100 || 1));
    tab.zoom = factor;
    if (tab.webview) { try { tab.webview.setZoomFactor(factor); } catch {} }
    if (isActive(tab)) renderToolbar();
    if (persist && tab.webview) {
      const host = hostOf(tab.url); if (!host) return;
      const zp = { ...(state.settings.zoomPerSite || {}) };
      if (Math.abs(factor - 1) < 0.001) delete zp[host]; else zp[host] = factor;
      saveSettings({ zoomPerSite: zp }).catch(() => {});
    }
  }
  function zoomActiveBy(delta) {
    const tab = activeWebTab(); if (!tab) return;
    applyZoomToTab(tab, (Number(tab.zoom) || 1) + delta, true);
  }

  function goHome() {
    const tab = activeTab();
    if (!tab) { createTab({ internal: 'newtab' }); return; }
    if (tab.isInternal && tab.route === 'newtab') { renderInternalPage(tab); return; }
    convertToInternal(tab, 'newtab');
  }
  function reloadActive() {
    const tab = activeTab(); if (!tab) return;
    if (tab.webview) {
      if (tab.loading) { try { tab.webview.stop(); } catch {} }
      else { tab.error = null; updateErrorOverlay(); try { tab.webview.reload(); } catch {} }
    } else if (tab.isInternal) renderInternalPage(tab);
  }
  function goBack() { const tab = activeWebTab(); if (tab) { try { if (tab.webview.canGoBack()) tab.webview.goBack(); } catch {} } }
  function goForward() { const tab = activeWebTab(); if (tab) { try { if (tab.webview.canGoForward()) tab.webview.goForward(); } catch {} } }

  // -----------------------------------------------------------------------
  // Загрузки — бейдж
  // -----------------------------------------------------------------------
  function updateDownloadsBadge() {
    const badge = $('#dl-badge'); if (!badge) return;
    if (state.isPrivate) { badge.classList.add('hidden'); return; }
    const active = (state.downloads || []).filter((d) => d.state === 'progressing' || d.state === 'paused').length;
    if (active > 0) { badge.textContent = String(active); badge.classList.remove('hidden'); }
    else badge.classList.add('hidden');
  }

  // -----------------------------------------------------------------------
  // Адресная строка и подсказки
  // -----------------------------------------------------------------------
  let suggSeq = 0;
  function hideSuggestions() {
    state.suggItems = []; state.suggIndex = -1;
    const box = $('#suggestions');
    if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
  }
  async function updateSuggestions(raw) {
    const query = String(raw || '').trim();
    if (!query) { hideSuggestions(); return; }
    const seq = ++suggSeq;
    let res = { history: [], bookmarks: [] };
    const omniCfg = (state.settings.v10 && state.settings.v10.omnibox) || {};
    if (omniCfg.historyInSuggest !== false) { try { res = await invoke('history:suggest', { query }); } catch {} }
    if (seq !== suggSeq) return;
    const items = [];
    items.push({ type: 'search', q: query, label: t('searchFor', { q: query }), sub: engineName(getEngine()) });
    const seen = new Set();
    const ql = query.toLowerCase();
    let bc = 0;
    for (const b of state.bookmarks || []) {
      if (bc >= 4) break;
      if ((b.title || '').toLowerCase().includes(ql) || b.url.toLowerCase().includes(ql)) {
        if (seen.has(b.url)) continue;
        seen.add(b.url); bc++;
        items.push({ type: 'bookmark', url: b.url, title: b.title, host: hostOf(b.url) });
      }
    }
    let hc = 0;
    for (const h of res.history || []) {
      if (hc >= 7) break;
      if (seen.has(h.url)) continue;
      seen.add(h.url); hc++;
      items.push({ type: 'history', url: h.url, title: h.title, host: h.host || hostOf(h.url) });
    }
    if (window.V11 && V11.onSuggest) { try { await V11.onSuggest({ query, items, seen }); } catch {} }
    if (seq !== suggSeq) return;
    state.suggItems = items.slice(0, 16);
    state.suggIndex = -1;
    renderSuggestions();
  }
  function renderSuggestions() {
    const box = $('#suggestions'); if (!box) return;
    if (!state.suggItems.length) { hideSuggestions(); return; }
    const omniCfg = (state.settings.v10 && state.settings.v10.omnibox) || {};
    const qRaw = String((($('#address-input') || {}).value) || '').trim();
    const hl = (text) => {
      const s = String(text == null ? '' : text);
      if (omniCfg.highlight === false || !qRaw) return esc(s);
      const low = s.toLowerCase(); const ql = qRaw.toLowerCase(); let out = ''; let i = 0;
      while (i < s.length) {
        const j = low.indexOf(ql, i);
        if (j < 0) { out += esc(s.slice(i)); break; }
        out += esc(s.slice(i, j)) + '<mark class="sugg-hl">' + esc(s.slice(j, j + ql.length)) + '</mark>';
        i = j + ql.length;
      }
      return out;
    };
    box.innerHTML = state.suggItems.map((it, i) => {
      const sel = i === state.suggIndex ? ' sel' : '';
      if (it.type === 'search') {
        return `<div class="sugg search${sel}" data-i="${i}"><span class="sugg-icon">${svg('search', 15)}</span><div class="sugg-text"><div class="sugg-title">${esc(it.label)}</div></div><span class="sugg-tag">${esc(it.sub)}</span></div>`;
      }
      if (it.v11) {
        return `<div class="sugg v11-sugg${sel}" data-i="${i}"><span class="sugg-icon">${svg(it.icon || 'bolt', 15)}</span><div class="sugg-text"><div class="sugg-title">${esc(it.title || '')}</div>${it.sub ? `<div class="sugg-url">${esc(it.sub)}</div>` : ''}</div><span class="sugg-tag">${esc(it.tag || 'QSDEC')}</span></div>`;
      }
      const host = it.host || hostOf(it.url);
      return `<div class="sugg${sel}" data-i="${i}"><span class="sugg-icon">${faviconHtml(null, it.title || host, host)}</span><div class="sugg-text"><div class="sugg-title">${hl(it.title || it.url)}</div><div class="sugg-url">${hl(it.url)}</div></div><span class="sugg-tag">${esc(it.type === 'bookmark' ? '★' : it.type === 'history' ? '↺ ' + host : host)}</span></div>`;
    }).join('');
    box.classList.remove('hidden');
    box.querySelectorAll('.sugg').forEach((el) => {
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const it = state.suggItems[Number(el.dataset.i)];
        if (it) executeSuggestion(it);
      });
    });
    const s = box.querySelector('.sugg.sel'); if (s) { try { s.scrollIntoView({ block: 'nearest' }); } catch {} }
  }
  function executeSuggestion(it) {
    if (!it) return;
    hideSuggestions();
    if (it.v11 && window.V11 && V11.executeItem(it)) { const inp0 = $('#address-input'); if (inp0) inp0.blur(); return; }
    if (it.type === 'search') navigateActiveTab(searchUrlFor(it.q));
    else navigateActiveTab(normalizeInput(it.url) || it.url);
    const inp = $('#address-input'); if (inp) inp.blur();
  }
  async function submitAddress(raw) {
    const v = String(raw || '').trim();
    if (!v) return;
    let tv = v; let handled = false;
    if (window.V11 && V11.transformQuery) { try { const r = await V11.transformQuery(v); if (r === '__handled__') handled = true; else if (typeof r === 'string' && r) tv = r; } catch {} }
    if (handled) { hideSuggestions(); const inp0 = $('#address-input'); if (inp0) inp0.blur(); return; }
    const url = normalizeInput(tv);
    hideSuggestions();
    if (url && window.PA && typeof window.PA.maybeWarnSearch === 'function') {
      const handled = await window.PA.maybeWarnSearch(v, url);
      if (handled) { const inp0 = $('#address-input'); if (inp0) inp0.blur(); return; }
    }
    if (url) navigateActiveTab(url);
    const inp = $('#address-input'); if (inp) inp.blur();
  }
  function currentUrlValue() {
    const tab = activeTab();
    if (!tab) return '';
    return tab.isInternal ? (tab.route === 'newtab' ? '' : 'qsdec://' + tab.route) : tab.url;
  }

  // -----------------------------------------------------------------------
  // Поиск на странице
  // -----------------------------------------------------------------------
  function openFindBar() {
    const tab = activeWebTab();
    if (!tab) { toast(t('findPlaceholder')); return; }
    state.find.open = true; state.find.tabId = tab.id; state.find.matches = 0; state.find.index = 0;
    const bar = $('#find-bar'); bar.classList.remove('hidden');
    const inp = $('#find-input');
    inp.value = state.find.query || '';
    renderFindCount();
    inp.focus(); inp.select();
  }
  function closeFindBar(clearSelection = true) {
    if (!state.find.open) return;
    const tab = state.tabs.find((x) => x.id === state.find.tabId);
    if (tab && tab.webview) { try { tab.webview.stopFindInPage(clearSelection ? 'clearSelection' : 'keepSelection'); } catch {} }
    state.find.open = false; state.find.tabId = null; state.find.matches = 0; state.find.index = 0; state.find.query = '';
    const bar = $('#find-bar'); if (bar) bar.classList.add('hidden');
    const inp = $('#find-input'); if (inp) inp.value = '';
  }
  function renderFindCount() {
    const el = $('#find-count'); if (!el) return;
    const f = state.find;
    el.textContent = f.query ? (f.matches > 0 ? `${f.index}/${f.matches}` : '0') : '';
  }
  function doFind(forward, findNext) {
    const tab = state.tabs.find((x) => x.id === state.find.tabId);
    if (!tab || !tab.webview) return;
    const q = state.find.query;
    if (!q) { renderFindCount(); return; }
    try { tab.webview.findInPage(q, { forward: forward !== false, findNext: !!findNext }); } catch {}
  }

  // -----------------------------------------------------------------------
  // HTTP-предупреждение и ошибка загрузки
  // -----------------------------------------------------------------------
  function updateHttpWarning() {
    const el = $('#http-warning'); if (!el) return;
    const tab = activeTab();
    const show = !!(tab && !tab.isInternal && /^http:\/\//i.test(tab.url) && state.settings.privacy.warnHttp && !tab.httpDismissed);
    if (!show) { el.classList.add('hidden'); return; }
    let host = hostOf(tab.url);
    try { host = new URL(tab.url).host; } catch {}
    const txt = $('#http-warning-text'); if (txt) txt.textContent = t('httpWarning', { host });
    const ok = $('#http-warning-ok'); if (ok) ok.textContent = t('httpOk');
    el.classList.remove('hidden');
  }
  function updateErrorOverlay() {
    const ov = $('#error-overlay'); if (!ov) return;
    const tab = activeTab();
    if (!tab || !tab.error) { ov.classList.add('hidden'); ov.innerHTML = ''; return; }
    const err = tab.error;
    ov.classList.remove('hidden');
    ov.innerHTML = `<div class="err-card"><div class="err-icon">${svg('warn', 26)}</div><h2>${esc(t('errTitle'))}</h2>
      <div class="err-url">${esc(err.url || tab.url)}</div>
      <div class="err-code">${esc(t('errCode', { code: err.code }))}${err.desc ? ' · ' + esc(t('errDesc', { desc: err.desc })) : ''}</div>
      <div class="err-actions"><button class="btn primary" data-err="retry">${esc(t('errRetry'))}</button><button class="btn" data-err="home">${esc(t('errHome'))}</button></div></div>`;
    ov.querySelector('[data-err="retry"]').addEventListener('click', () => {
      tab.error = null; updateErrorOverlay();
      try { if (tab.webview) tab.webview.reload(); } catch {}
    });
    ov.querySelector('[data-err="home"]').addEventListener('click', () => { tab.error = null; convertToInternal(tab, 'newtab'); });
  }

  // -----------------------------------------------------------------------
  // Закладки
  // -----------------------------------------------------------------------
  function bookmarked(url) { return (state.bookmarks || []).some((b) => b.url === url); }
  async function toggleBookmarkActive() {
    const tab = activeWebTab();
    if (!tab || !/^https?:/i.test(tab.url)) return;
    const url = tab.url;
    if (bookmarked(url)) {
      state.bookmarks = await invoke('bookmarks:deleteByUrl', { url });
      afterBookmarksChanged(); toast(t('bookmarkRemoved'));
    } else {
      const r = await invoke('bookmarks:add', { url, title: tab.title || hostOf(url), folder: 'bar', favicon: tab.favicon || null });
      if (r) { state.bookmarks = r.list; afterBookmarksChanged(); toast(t('bookmarkAdded'), 'ok'); }
    }
  }
  function afterBookmarksChanged() {
    renderBookmarksBar(); renderToolbar(); refreshSidebarSection('bookmarks'); refreshInternalRoute('bookmarks');
  }
  function refreshSidebarSection(section) {
    if (state.settings && isSidebarVisible() && sidebarStateFor(activeTab()).mode === 'open' && state.settings.sidebar.section === section) renderSidebar();
  }
  async function editBookmarkFromBar(b) {
    const res = await promptModal({ title: t('bmEditTitle'), okLabel: t('save'), fields: [
      { name: 'title', label: t('fieldName'), value: b.title || '' },
      { name: 'url', label: t('fieldUrl'), value: b.url },
      { name: 'folder', label: t('bmFolder'), value: b.folder || 'other', placeholder: 'bar / other / other/folder' },
    ]});
    if (!res) return;
    let u = String(res.url || '').trim(); if (!u) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    state.bookmarks = await invoke('bookmarks:update', { id: b.id, patch: { title: String(res.title || '').trim() || u, url: u, folder: String(res.folder || b.folder || 'other').trim() || 'other' } });
    afterBookmarksChanged(); toast(t('bmUpdated'));
  }
  function renderBookmarksBar() {
    const bar = $('#bookmarks-bar'); if (!bar) return;
    if (!state.settings || !state.settings.bookmarksBar) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
    bar.classList.remove('hidden');
    const items = (state.bookmarks || []).filter((b) => b.folder === 'bar');
    if (!items.length) { bar.innerHTML = `<div class="bm-empty">${esc(t('sbNoBookmarks'))}</div>`; return; }
    bar.innerHTML = items.map((b) => `<div class="bm-item" data-id="${esc(b.id)}" data-url="${esc(b.url)}" title="${esc((b.title || b.url) + '\n' + b.url)}">${faviconHtml(b.favicon, b.title, hostOf(b.url))}<span class="bm-item-title">${esc(b.title || hostOf(b.url) || b.url)}</span></div>`).join('');
    bar.querySelectorAll('.bm-item').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey) { openUrlNewTab(el.dataset.url); return; }
        navigateActiveTab(el.dataset.url);
      });
      el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); openUrlNewTab(el.dataset.url); } });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const b = (state.bookmarks || []).find((x) => x.id === el.dataset.id); if (!b) return;
        showCtxMenu(e.clientX, e.clientY, [
          { label: t('openNewTab'), icon: 'plus', action: () => openUrlNewTab(b.url) },
          { label: t('edit'), icon: 'edit', action: () => editBookmarkFromBar(b) },
          { sep: true },
          { label: t('bmDelete'), icon: 'trash', danger: true, action: async () => { state.bookmarks = await invoke('bookmarks:delete', { id: b.id }); afterBookmarksChanged(); toast(t('bmDeleted')); } },
        ]);
      });
    });
  }

  // -----------------------------------------------------------------------
  // Боковая панель
  // -----------------------------------------------------------------------
  let sbSeq = 0;
  const SIDEBAR_SECTIONS = [
    { id: 'bookmarks', icon: 'bookmarks', key: 'sb_bookmarks' },
    { id: 'downloads', icon: 'download', ru: 'Загрузки', en: 'Downloads' },
    { id: 'history', icon: 'history', key: 'sb_history' },
    { id: 'citations', icon: 'quote', ru: 'Цитаты', en: 'Citations' },
    { id: 'notes', icon: 'notes', key: 'sb_notes' },
    { id: 'ai', icon: 'ai', ru: 'ИИ-чат', en: 'AI chat' },
    { id: 'tools', icon: 'qsdec', ru: 'QSDEC-инструменты', en: 'QSDEC tools' },
    { id: 'privacy', icon: 'shield', ru: 'Приватность', en: 'Privacy' },
    { id: 'recent', icon: 'clock', key: 'sb_recent' },
    { id: 'tabs', icon: 'tabs', key: 'sb_tabs' },
    { id: 'weather', icon: 'sun', ru: 'Погода', en: 'Weather' },
    { id: 'calendar', icon: 'clock', ru: 'Календарь', en: 'Calendar' },
  ];
  const FOCUS_SECTION = { id: 'focus', icon: 'bolt', ru: 'Фокус', en: 'Focus' };
  function sidebarSections() {
    const nsvOn = !!(state.settings && state.settings.nsv && state.settings.nsv.enabled);
    let list = SIDEBAR_SECTIONS.slice();
    if (nsvOn) {
      const i = list.findIndex((s) => s.id === 'tools');
      list.splice(i >= 0 ? i + 1 : list.length, 0, FOCUS_SECTION);
    }
    const order = Array.isArray(state.settings && state.settings.sidebar && state.settings.sidebar.order) ? state.settings.sidebar.order : [];
    if (order.length) {
      const pos = new Map(order.map((id, idx) => [id, idx]));
      list = list.map((s, i) => ({ s, i })).sort((a, b) => {
        const pa = pos.has(a.s.id) ? pos.get(a.s.id) : 1000 + a.i;
        const pb = pos.has(b.s.id) ? pos.get(b.s.id) : 1000 + b.i;
        return pa - pb;
      }).map((x) => x.s);
    }
    const pinned = Array.isArray(state.settings && state.settings.sidebar && state.settings.sidebar.pinned) ? state.settings.sidebar.pinned : [];
    if (pinned.length) {
      const pinSet = new Set(pinned);
      const first = pinned.map((id) => list.find((s) => s.id === id)).filter(Boolean);
      const rest = list.filter((s) => !pinSet.has(s.id));
      list = first.concat(rest);
    }
    const hidden = Array.isArray(state.settings && state.settings.sidebar && state.settings.sidebar.hidden) ? state.settings.sidebar.hidden : [];
    if (hidden.length) { const hideSet = new Set(hidden); list = list.filter((s) => !hideSet.has(s.id)); }
    try { if (window.V12 && V12.filterSidebar) list = V12.filterSidebar(list); } catch {}
    if (!list.length) list = SIDEBAR_SECTIONS.slice();
    return list;
  }
  function sbWsKey() { return state.wsId || 'default'; }
  function sbSectionState(sectionId) {
    const sb = state.settings && state.settings.sidebar;
    const map = (sb && sb.sectionState) || {};
    return map[sbWsKey() + ':' + sectionId] || {};
  }
  async function saveSbSectionState(sectionId, patch) {
    const sb = state.settings && state.settings.sidebar;
    const map = Object.assign({}, (sb && sb.sectionState) || {});
    const key = sbWsKey() + ':' + sectionId;
    map[key] = Object.assign({}, map[key] || {}, patch);
    try { await saveSettings({ sidebar: { sectionState: map } }); } catch {}
  }
  async function applySidebarPreset(i) {
    const p = (((state.settings && state.settings.sidebar && state.settings.sidebar.presets) || [])[Number(i) || 0]);
    if (!p) { toast(Lm2('Раскладка не сохранена', 'Layout is not saved')); return false; }
    await saveSettings({ sidebar: { side: p.side, width: p.width, pinned: (p.pinned || []).slice(), order: (p.order || []).slice() } });
    renderSidebar();
    return true;
  }
  function Lm2(ru, en) { return state.lang === 'en' ? en : ru; }
  function wsPartitionFor(ws) {
    const p = (ws && ws.netProfile) || 'shared';
    if (p === 'isolated') return 'persist:ws-' + ws.id;
    if (p === 'clean') return 'ws-clean-' + ws.id;
    return '';
  }
  let railDragSec = null; let railDropEl = null;
  function cleanupRailDnD() {
    if (railDropEl) { try { railDropEl.remove(); } catch {} railDropEl = null; }
    document.body.classList.remove('sb-dragging');
    railDragSec = null;
  }
  function bindRailDnD(rail) {
    rail.querySelectorAll('.rail-btn').forEach((btn) => {
      btn.addEventListener('dragstart', (e) => {
        railDragSec = btn.dataset.sec;
        try { e.dataTransfer.setData('text/plain', railDragSec); e.dataTransfer.effectAllowed = 'move'; } catch {}
        document.body.classList.add('sb-dragging');
        if (!railDropEl) {
          railDropEl = document.createElement('div');
          railDropEl.className = 'sb-drop-side';
          const side = (state.settings && state.settings.sidebar && state.settings.sidebar.side) || 'left';
          railDropEl.dataset.want = side === 'left' ? 'right' : 'left';
          railDropEl.textContent = side === 'left' ? 'Перенести панель вправо' : 'Перенести панель влево';
          document.body.appendChild(railDropEl);
          railDropEl.addEventListener('dragover', (e) => { e.preventDefault(); railDropEl.classList.add('over'); });
          railDropEl.addEventListener('dragleave', () => railDropEl.classList.remove('over'));
          railDropEl.addEventListener('drop', async (e) => {
            e.preventDefault();
            const want = railDropEl.dataset.want;
            cleanupRailDnD();
            await saveSettings({ sidebar: { side: want } });
          });
        }
      });
      btn.addEventListener('dragover', (e) => { if (railDragSec) e.preventDefault(); });
      btn.addEventListener('drop', async (e) => {
        e.preventDefault(); e.stopPropagation();
        const target = btn.dataset.sec;
        const dragged = railDragSec;
        if (!dragged || !target || dragged === target) { cleanupRailDnD(); return; }
        const order = sidebarSections().map((s) => s.id).filter((id) => id !== dragged);
        const idx = order.indexOf(target);
        order.splice(idx < 0 ? order.length : idx, 0, dragged);
        cleanupRailDnD();
        await saveSettings({ sidebar: { order } });
      });
      btn.addEventListener('dragend', () => cleanupRailDnD());
    });
  }
  function isHomeTab(tab) { return !!(tab && tab.isInternal && tab.route === 'newtab'); }
  function sidebarStateFor(tab) {
    if (!state.settings || !tab) return { visible: false, mode: 'closed' };
    const sb = state.settings.sidebar || {};
    if (tab.sbMode === 'closed') return { visible: false, mode: 'closed' };
    if (tab.sbMode === 'rail') return { visible: true, mode: 'rail' };
    if (tab.sbMode === 'open') return { visible: true, mode: 'open' };
    if (isHomeTab(tab)) return { visible: true, mode: 'rail' };
    if (sb.alwaysVisible) return { visible: true, mode: 'open' };
    return { visible: false, mode: 'closed' };
  }
  function isSidebarVisible() { return sidebarStateFor(activeTab()).visible; }
  function renderSidebar() {
    if (!state.settings) return;
    const sb = state.settings.sidebar;
    const st = sidebarStateFor(activeTab());
    const sections0 = sidebarSections();
    const activeId0 = sections0.some((s) => s.id === sb.section) ? sb.section : sections0[0].id;
    const sst0 = sbSectionState(activeId0);
    const effMode = (st.mode === 'open' && sst0.collapsed === true) ? 'rail' : st.mode;
    document.body.dataset.sidebar = effMode;
    document.body.dataset.sidebarSide = sb.side;
    const effW = Number(sst0.width) > 0 ? Number(sst0.width) : (Number(sb.width) || 280);
    document.documentElement.style.setProperty('--sidebar-width', effW + 'px');
    const bs = $('#btn-sidebar'); if (bs) bs.classList.toggle('active', st.visible);
    const sc = $('#sidebar-close');
    if (sc) {
      sc.innerHTML = svg(sb.side === 'right' ? 'forward' : 'back', 15);
      sc.title = state.lang === 'en' ? 'Collapse panel' : 'Свернуть панель';
    }
    if (!st.visible) return;
    sbSeq++;
    const sections = sidebarSections();
    const activeId = sections.some((s) => s.id === sb.section) ? sb.section : sections[0].id;
    const rail = $('#sidebar-rail');
    if (rail) {
      rail.innerHTML = sections.map((s) => `<button class="rail-btn${s.id === activeId ? ' active' : ''}" draggable="true" data-sec="${s.id}" title="${esc(s.ru ? (state.lang === 'en' ? s.en : s.ru) : t(s.key))}">${svg(s.icon, 18)}</button>`).join('');
      bindRailDnD(rail);
    }
    if (effMode !== 'open') return;
    if (activeId === 'bookmarks') state.sbQuery.bookmarks = sst0.query || '';
    if (activeId === 'tabs') state.sbQuery.tabs = sst0.query || '';
    const sec = sections.find((s) => s.id === activeId) || sections[0];
    const title = $('#sidebar-title'); if (title) title.textContent = sec.ru ? (state.lang === 'en' ? sec.en : sec.ru) : t(sec.key);
    const body = $('#sidebar-body'); if (!body) return;
    body.innerHTML = '';
    if (sec.id === 'bookmarks') renderSidebarBookmarks(body);
    else if (sec.id === 'history') renderSidebarHistory(body);
    else if (sec.id === 'notes') renderSidebarNotes(body);
    else if (sec.id === 'recent') renderSidebarRecent(body);
    else if (sec.id === 'tabs') renderSidebarTabs(body);
    else if (sec.id === 'calendar') { if (window.V12 && V12.renderSidebarCalendar) window.V12.renderSidebarCalendar(body); else body.innerHTML = ''; }
    else if (window.PF && window.PF.sidebar && window.PF.sidebar[sec.id]) window.PF.sidebar[sec.id](body);
    try { if (window.PF3 && PF3.attachSidebarFilter) PF3.attachSidebarFilter(body, sec.id); } catch {}
  }
  function refreshSidebarTabs() {
    if (!state.settings || !isSidebarVisible()) return;
    const tab = activeTab();
    if (sidebarStateFor(tab).mode !== 'open' || state.settings.sidebar.section !== 'tabs') return;
    const body = $('#sidebar-body'); if (!body) return;
    sbSeq++;
    body.innerHTML = '';
    renderSidebarTabs(body);
  }
  function refreshSidebar() { renderSidebar(); }
  function collapseSidebarPanel() {
    const tab = activeTab();
    if (!tab || sidebarStateFor(tab).mode !== 'open') return false;
    tab.sbMode = 'rail';
    renderSidebar(); renderToolbar();
    return true;
  }

  function renderSidebarBookmarks(body) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-height:0';
    wrap.innerHTML = `<input class="input sb-search" id="sb-bm-q" placeholder="${esc(t('bmSearch'))}" value="${esc(state.sbQuery.bookmarks || '')}"><div id="sb-bm-list"></div>`;
    body.appendChild(wrap);
    const qEl = wrap.querySelector('#sb-bm-q'); const listEl = wrap.querySelector('#sb-bm-list');
    const paint = () => {
      const q = (state.sbQuery.bookmarks || '').trim().toLowerCase();
      const all = (state.bookmarks || []).filter((b) => !q || (b.title || '').toLowerCase().includes(q) || b.url.toLowerCase().includes(q));
      if (!all.length) { listEl.innerHTML = `<div class="sb-empty">${esc(t('sbNoBookmarks'))}</div>`; return; }
      const groups = new Map();
      for (const b of all) { const f = b.folder || 'other'; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(b); }
      const keys = Array.from(groups.keys()).sort((a, b) => (a === 'bar' ? -1 : b === 'bar' ? 1 : a.localeCompare(b)));
      const row = (b) => `<div class="sb-item" data-url="${esc(b.url)}" title="${esc((b.title || b.url) + '\n' + b.url)}"><span class="sb-item-icon">${faviconHtml(b.favicon, b.title, hostOf(b.url))}</span><div class="sb-item-text"><div class="sb-item-title">${esc(b.title || b.url)}</div><div class="sb-item-sub">${esc(hostOf(b.url))}</div></div></div>`;
      let html = '';
      for (const f of keys) {
        const label = f === 'bar' ? t('bmBar') : t('bmOther') + (String(f).startsWith('other/') ? ' / ' + String(f).slice(6) : '');
        html += `<div class="sb-heading">${esc(label)}</div>` + groups.get(f).map(row).join('');
      }
      listEl.innerHTML = html;
      listEl.querySelectorAll('.sb-item').forEach((el) => el.addEventListener('click', () => openUrlNewTab(el.dataset.url)));
    };
    let sbqTimer = null;
    qEl.addEventListener('input', () => { state.sbQuery.bookmarks = qEl.value; paint(); clearTimeout(sbqTimer); sbqTimer = setTimeout(() => { saveSbSectionState('bookmarks', { query: qEl.value }).catch(() => {}); }, 400); });
    paint();
  }

  function renderSidebarHistory(body) {
    const token = ++sbSeq;
    body.innerHTML = `<div class="sb-empty">…</div>`;
    invoke('history:list', { query: '', limit: 60 }).then((list) => {
      if (token !== sbSeq) return;
      const sb = state.settings.sidebar;
      if (!isSidebarVisible() || sidebarStateFor(activeTab()).mode !== 'open' || sb.section !== 'history') return;
      const bindAll = () => {
        body.querySelectorAll('.sb-item').forEach((el) => el.addEventListener('click', () => openUrlNewTab(el.dataset.url)));
        const b = body.querySelector('[data-sb="all-history"]');
        if (b) b.addEventListener('click', () => openInternal('history'));
      };
      if (!Array.isArray(list) || !list.length) {
        body.innerHTML = `<div class="sb-empty">${esc(t('sbNoHistory'))}</div><button class="sb-link" data-sb="all-history">${esc(t('sbAllHistory'))}</button>`;
        bindAll(); return;
      }
      body.innerHTML = list.map((h) => `<div class="sb-item" data-url="${esc(h.url)}" title="${esc(h.url)}"><span class="sb-item-icon">${faviconHtml(h.favicon, h.title, h.host)}</span><div class="sb-item-text"><div class="sb-item-title">${esc(h.title || h.url)}</div><div class="sb-item-sub">${esc(h.host || hostOf(h.url))} · ${esc(fmtTime(new Date(h.visitedAt)))}</div></div></div>`).join('') + `<button class="sb-link" data-sb="all-history">${esc(t('sbAllHistory'))}</button>`;
      bindAll();
    }).catch(() => {});
  }

  function renderSidebarNotes(body) {
    const editing = state.noteEditId ? (state.notes || []).find((n) => n.id === state.noteEditId) : null;
    if (editing) {
      if (!window.Pages || !window.Pages.mountNoteEditor) return;
      const wrap = document.createElement('div');
      wrap.className = 'sb-note-editor';
      body.appendChild(wrap);
      window.Pages.mountNoteEditor(wrap, editing, {
        compact: true,
        onBack: () => { state.noteEditId = null; renderSidebar(); },
        onDeleted: () => { state.noteEditId = null; renderSidebar(); },
        onRequestRerender: () => renderSidebar(),
      });
      return;
    }
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-height:0';
    wrap.innerHTML = `<input class="input sb-search" id="sb-notes-q" placeholder="${esc(t('sbSearchNotes'))}" value="${esc(state.sbQuery.notes || '')}"><div id="sb-notes-list"></div><button class="sb-btn" id="sb-notes-new">${svg('plus', 14)} ${esc(t('sbNewNote'))}</button>`;
    body.appendChild(wrap);
    const qEl = wrap.querySelector('#sb-notes-q'); const listEl = wrap.querySelector('#sb-notes-list');
    const paint = () => {
      const q = (state.sbQuery.notes || '').trim().toLowerCase();
      const list = (state.notes || []).filter((n) => !q || window.Pages.noteDisplayTitle(n).toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      if (!list.length) { listEl.innerHTML = `<div class="sb-empty">${esc(t('sbNoNotes'))}</div>`; return; }
      listEl.innerHTML = list.map((n) => `<div class="sb-item" data-id="${esc(n.id)}"><span class="sb-item-icon">${n.host ? svg('globe', 15) : svg('notes', 15)}</span><div class="sb-item-text"><div class="sb-item-title">${esc(window.Pages.noteDisplayTitle(n))}</div><div class="sb-item-sub">${esc(n.host || t('notesNoSite'))}</div></div></div>`).join('');
      listEl.querySelectorAll('.sb-item').forEach((el) => el.addEventListener('click', () => { state.noteEditId = el.dataset.id; renderSidebar(); }));
    };
    qEl.addEventListener('input', () => { state.sbQuery.notes = qEl.value; paint(); });
    paint();
    wrap.querySelector('#sb-notes-new').addEventListener('click', async () => {
      const now = Date.now();
      const saved = await noteSaveNow({ id: uid(), title: '', body: '', host: null, url: null, createdAt: now, updatedAt: now });
      if (saved) {
        state.noteEditId = saved.id; renderSidebar();
        setTimeout(() => { const inp = document.querySelector('.sb-note-editor .note-title-input'); if (inp) inp.focus(); }, 40);
      }
    });
  }

  function renderSidebarRecent(body) {
    if (!state.recentlyClosed.length) { body.innerHTML = `<div class="sb-empty">${esc(t('sbNoRecent'))}</div>`; return; }
    body.innerHTML = state.recentlyClosed.map((it, i) => `<div class="sb-item" data-i="${i}" title="${esc(it.url || '')}"><span class="sb-item-icon">${it.internal ? svg(routeIcon(it.route), 16) : faviconHtml(it.favicon, it.title, hostOf(it.url))}</span><div class="sb-item-text"><div class="sb-item-title">${esc(it.title || it.url)}</div><div class="sb-item-sub">${esc(it.internal ? 'qsdec://' + it.route : hostOf(it.url))}</div></div></div>`).join('') + `<button class="sb-link" id="sb-recent-clear">${esc(t('sbClear'))}</button>`;
    body.querySelectorAll('.sb-item').forEach((el) => el.addEventListener('click', () => reopenClosed(state.recentlyClosed[Number(el.dataset.i)])));
    const c = body.querySelector('#sb-recent-clear');
    if (c) c.addEventListener('click', () => { state.recentlyClosed = []; scheduleSaveSession(); renderSidebar(); });
  }

  function renderSidebarTabs(body) {
    if (!state.tabs.length) { body.innerHTML = `<div class="sb-empty">${esc(t('sbNoTabs'))}</div>`; return; }
    const q0 = state.sbQuery.tabs || '';
    body.innerHTML = `<input class="input sb-search" id="sb-tabs-q" value="${esc(q0)}" placeholder="${esc(Lm('Поиск по вкладкам…', 'Search tabs…'))}"><div id="sb-tabs-list"></div>`;
    const qEl = body.querySelector('#sb-tabs-q'); const listEl = body.querySelector('#sb-tabs-list');
    const paint = () => {
      const q = (state.sbQuery.tabs || '').trim().toLowerCase();
      const list = state.tabs.filter((tb) => !q || pageTitleOf(tb).toLowerCase().includes(q) || String(tb.url || '').toLowerCase().includes(q));
      if (!list.length) { listEl.innerHTML = `<div class="sb-empty">${esc(Lm('Вкладки не найдены', 'No tabs found'))}</div>`; return; }
      listEl.innerHTML = list.map((tb) => `<div class="sb-item${tb.id === state.activeId ? ' active' : ''}" data-id="${tb.id}"><span class="sb-item-icon">${tabIconHtml(tb, 16)}</span><div class="sb-item-text"><div class="sb-item-title">${esc(pageTitleOf(tb))}</div>${tb.isInternal ? '' : `<div class="sb-item-sub">${esc(hostOf(tb.url))}</div>`}</div><button class="sb-item-pin${tb.pinned ? ' active' : ''}" data-pin="${tb.id}" title="${esc(Lm(tb.pinned ? 'Открепить' : 'Закрепить', tb.pinned ? 'Unpin' : 'Pin'))}">${svg('pin', 12)}</button><button class="sb-item-close" data-close="${tb.id}" title="${esc(t('close'))}">${svg('close', 12)}</button></div>`).join('');
      listEl.querySelectorAll('.sb-item').forEach((el) => {
        el.addEventListener('click', (e) => {
          const closeId = e.target.closest('[data-close]');
          if (closeId) { e.stopPropagation(); closeTab(closeId.dataset.close); return; }
          const pinId = e.target.closest('[data-pin]');
          if (pinId) { e.stopPropagation(); const tb = state.tabs.find((x) => x.id === pinId.dataset.pin); if (tb) togglePinTab(tb); return; }
          selectTab(el.dataset.id);
        });
      });
    };
    let sbqTimerT = null;
    qEl.addEventListener('input', () => { state.sbQuery.tabs = qEl.value; paint(); clearTimeout(sbqTimerT); sbqTimerT = setTimeout(() => { saveSbSectionState('tabs', { query: qEl.value }).catch(() => {}); }, 400); });
    paint();
  }

  function initSidebarResize() {
    const rz = $('#sidebar-resizer');
    if (rz) {
      let startX = 0, startW = 0, dragging = false, side = 'left';
      rz.addEventListener('pointerdown', (e) => {
        dragging = true; startX = e.clientX; startW = Number(state.settings.sidebar.width) || 280; side = state.settings.sidebar.side;
        try { rz.setPointerCapture(e.pointerId); } catch {}
        e.preventDefault();
      });
      rz.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        let w = side === 'left' ? startW + dx : startW - dx;
        w = Math.max(220, Math.min(520, Math.round(w)));
        document.documentElement.style.setProperty('--sidebar-width', w + 'px');
        state._sbLiveWidth = w;
      });
      const end = async () => {
        if (!dragging) return;
        dragging = false;
        const w = state._sbLiveWidth; state._sbLiveWidth = null;
        if (w) {
          if (w !== state.settings.sidebar.width) await saveSettings({ sidebar: { width: w } });
          const secId = state.settings.sidebar.section;
          saveSbSectionState(secId, { width: w }).catch(() => {});
        }
      };
      rz.addEventListener('pointerup', end);
      rz.addEventListener('pointercancel', end);
    }
    const hdr = $('#sidebar-drag');
    if (hdr) {
      let drag = null;
      hdr.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.clientX, moved: false }; });
      window.addEventListener('pointermove', (e) => { if (drag && Math.abs(e.clientX - drag.x) > 8) drag.moved = true; });
      window.addEventListener('pointerup', async (e) => {
        if (!drag) return;
        const moved = drag.moved; drag = null;
        if (!moved) return;
        const want = e.clientX < window.innerWidth / 2 ? 'left' : 'right';
        if (want !== state.settings.sidebar.side) await saveSettings({ sidebar: { side: want } });
      });
    }
  }
  function toggleSidebarSide() { saveSettings({ sidebar: { side: state.settings.sidebar.side === 'left' ? 'right' : 'left' } }); }

  // -----------------------------------------------------------------------
  // Контекстное меню (рендерер)
  // -----------------------------------------------------------------------
  let ctxSubStack = [];
  let ctxHoverTimer = null;
  const CTX_SUB_DELAY = 140;
  function clearCtxHover() { if (ctxHoverTimer) { clearTimeout(ctxHoverTimer); ctxHoverTimer = null; } }
  function closeSubFrom(idx) {
    if (!Array.isArray(ctxSubStack) || ctxSubStack.length <= idx) return;
    const removed = ctxSubStack.splice(Math.max(0, idx));
    for (const entry of removed) {
      try { if (entry.ownerRow) entry.ownerRow.classList.remove('open'); } catch {}
      try { if (entry.el) entry.el.remove(); } catch {}
    }
    const gone = new Set(removed.map((x) => x.el));
    state.ctxEls = (state.ctxEls || []).filter((el) => !gone.has(el));
  }
  function closeSub() { clearCtxHover(); closeSubFrom(0); }
  function closeSubForMenu(menu) {
    for (let i = 0; i < ctxSubStack.length; i++) {
      if (ctxSubStack[i].parentMenu === menu) { closeSubFrom(i); return; }
    }
  }
  function closeCtx() {
    clearCtxHover();
    for (const el of state.ctxEls) { try { el.remove(); } catch {} }
    state.ctxEls = []; ctxSubStack = []; state.ctxOwnerEl = null;
  }
  function positionMenu(el, x, y) {
    el.style.left = '0px'; el.style.top = '0px'; el.style.visibility = 'hidden';
    const r = el.getBoundingClientRect();
    let nx = x, ny = y;
    if (nx + r.width > window.innerWidth - 8) nx = Math.max(8, window.innerWidth - r.width - 8);
    if (ny + r.height > window.innerHeight - 8) ny = Math.max(8, window.innerHeight - r.height - 8);
    if (nx < 8) nx = 8;
    if (ny < 8) ny = 8;
    el.style.left = Math.round(nx) + 'px'; el.style.top = Math.round(ny) + 'px'; el.style.visibility = 'visible';
  }
  function rectsOverlap(a, b) {
    return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  }
  function positionSubmenu(sub, row, parentMenu) {
    const rr = row.getBoundingClientRect();
    const pr = (parentMenu && parentMenu.getBoundingClientRect) ? parentMenu.getBoundingClientRect() : rr;
    const sr = sub.getBoundingClientRect();
    const sw = Math.ceil(sr.width || 220), sh = Math.ceil(sr.height || 0);
    const gap = 2, pad = 8;
    let y = rr.top - 4;
    const maxY = Math.max(pad, window.innerHeight - sh - pad);
    if (y > maxY) y = maxY;
    if (y < pad) y = pad;
    const others = Array.from(document.querySelectorAll('.ctx-menu')).filter((el) => el !== sub).map((el) => el.getBoundingClientRect());
    const collides = (x) => { const box = { left: x, right: x + sw, top: y, bottom: y + sh }; return others.some((r) => rectsOverlap(box, r)); };
    const rightX = rr.right + gap;
    const leftX = pr.left - gap - sw;
    const fitRight = rightX + sw <= window.innerWidth - pad && !collides(rightX);
    const fitLeft = leftX >= pad && !collides(leftX);
    const preferLeft = !!(parentMenu && parentMenu.dataset && parentMenu.dataset.side === 'left');
    let x, side;
    if (preferLeft) {
      if (fitLeft) { side = 'left'; x = leftX; }
      else if (fitRight) { side = 'right'; x = rightX; }
    } else {
      if (fitRight) { side = 'right'; x = rightX; }
      else if (fitLeft) { side = 'left'; x = leftX; }
    }
    if (x === undefined) {
      const spaceRight = window.innerWidth - pad - rr.right - gap;
      const spaceLeft = pr.left - gap - pad;
      if (spaceRight >= spaceLeft) { side = 'right'; x = Math.min(rightX, Math.max(pad, window.innerWidth - sw - pad)); }
      else { side = 'left'; x = Math.max(pad, Math.min(leftX, window.innerWidth - sw - pad)); }
    }
    sub.dataset.side = side;
    sub.style.left = Math.round(x) + 'px';
    sub.style.top = Math.round(y) + 'px';
    sub.style.visibility = 'visible';
  }
  function buildCtx(items, parentMenu) {
    const menu = document.createElement('div');
    menu.className = 'ctx-menu';
    menu.addEventListener('scroll', () => closeSubForMenu(menu), { passive: true });
    for (const it of items) {
      if (!it) continue;
      if (it.sep) { const s = document.createElement('div'); s.className = 'ctx-sep'; menu.appendChild(s); continue; }
      const row = document.createElement('div');
      row.className = 'ctx-item' + (it.disabled ? ' disabled' : '') + (it.danger ? ' danger' : '');
      if (it.color) { const d = document.createElement('span'); d.className = 'ctx-dot'; d.style.background = it.color; row.appendChild(d); }
      else if (it.checked !== undefined) { const ic = document.createElement('span'); ic.className = 'ctx-ic'; ic.innerHTML = it.checked ? svg('check', 14) : ''; row.appendChild(ic); }
      else if (it.icon) { const ic = document.createElement('span'); ic.className = 'ctx-ic'; ic.innerHTML = svg(it.icon, 15); row.appendChild(ic); }
      const lab = document.createElement('span'); lab.className = 'ctx-label'; lab.textContent = it.label; row.appendChild(lab);
      if (it.hint) { const h = document.createElement('span'); h.className = 'ctx-hint'; h.textContent = it.hint; row.appendChild(h); }
      if (it.submenu) { const ar = document.createElement('span'); ar.className = 'ctx-arrow'; ar.innerHTML = svg('chevronRight', 13); row.appendChild(ar); }
      if (!it.disabled) {
        row.addEventListener('mouseenter', () => {
          clearCtxHover();
          ctxHoverTimer = setTimeout(() => {
            ctxHoverTimer = null;
            if (!row.isConnected) return;
            if (it.submenu) openSub(it, row, menu);
            else closeSubForMenu(menu);
          }, it.submenu ? CTX_SUB_DELAY : 80);
        });
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          clearCtxHover();
          if (it.submenu) { openSub(it, row, menu); return; }
          closeCtx();
          if (it.action) {
            try { const r = it.action(); if (r && typeof r.catch === 'function') r.catch((err) => console.error(err)); }
            catch (err) { console.error(err); }
          }
        });
      }
      menu.appendChild(row);
    }
    return menu;
  }
  function openSub(item, row, ownerMenu) {
    clearCtxHover();
    if (!item || !Array.isArray(item.submenu)) return;
    const menu = ownerMenu || (row && row.closest ? row.closest('.ctx-menu') : null);
    const existing = ctxSubStack.findIndex((e) => e.ownerRow === row && e.el && e.el.isConnected);
    if (existing >= 0) { closeSubFrom(existing + 1); return; }
    let closeIdx = ctxSubStack.length;
    for (let i = 0; i < ctxSubStack.length; i++) {
      if (ctxSubStack[i].parentMenu === menu) { closeIdx = i; break; }
    }
    closeSubFrom(closeIdx);
    const sub = buildCtx(item.submenu, menu);
    sub.style.left = '0px'; sub.style.top = '0px'; sub.style.visibility = 'hidden';
    document.body.appendChild(sub);
    positionSubmenu(sub, row, menu);
    row.classList.add('open');
    ctxSubStack.push({ el: sub, ownerRow: row, parentMenu: menu });
    state.ctxEls.push(sub);
    sub.addEventListener('mouseenter', () => clearCtxHover());
  }
  function showCtxMenu(x, y, items, ownerEl) {
    closeCtx();
    const menu = buildCtx(items);
    document.body.appendChild(menu);
    positionMenu(menu, x, y);
    state.ctxEls.push(menu);
    state.ctxOwnerEl = ownerEl || null;
  }

  // -----------------------------------------------------------------------
  // Главное меню браузера
  // -----------------------------------------------------------------------
  function hotkeyHint(id) {
    const h = state.settings.hotkeys && state.settings.hotkeys[id];
    return h && h.enabled !== false && h.accel ? h.accel : '';
  }
  async function toggleSiteException(host, excluded) {
    const updated = await invoke('adblock:setException', { host, excluded });
    applySettings(updated, { external: false });
    toast(t(excluded ? 'siteBlockOff' : 'siteBlockOn', { host }) + ' ' + t('reloadToApply'));
    const tab = activeWebTab();
    if (tab && tab.webview) { try { tab.webview.reload(); } catch {} }
  }
  async function blockElementOnSite(tab, selector, hostArg) {
    const host = String(hostArg || (tab && tab.url ? hostOf(tab.url) : '') || '').toLowerCase().replace(/^www\./, '');
    const sel = String(selector || '').trim();
    if (!host || !sel) return;
    const rule = host + '##' + sel;
    const cur = (state.settings.adblock && state.settings.adblock.customFilters) || '';
    const lines = cur.split(/\r?\n/).map((x) => x.trim());
    if (lines.includes(rule)) { toast(Lm2('Элемент уже заблокирован', 'Element already blocked')); return; }
    const next = (cur ? cur.replace(/\s+$/, '') + '\n' : '') + rule;
    try { await saveSettings({ adblock: { customFilters: next } }); } catch {}
    try {
      if (tab && tab.webview) await tab.webview.executeJavaScript(`(() => { try { const st = document.getElementById('qsdec-element-block') || document.createElement('style'); st.id = 'qsdec-element-block'; st.textContent = ${JSON.stringify(sel + '{display:none !important}')}; (document.head || document.documentElement).appendChild(st); } catch(e){} })()`, true);
    } catch {}
    toast(Lm2('Элемент заблокирован навсегда: ', 'Element blocked forever: ') + rule, 'ok');
  }
  async function saveWorkspaceDialog() {
    const res = await promptModal({ title: t('newGroupTitle'), okLabel: t('save'), fields: [
      { name: 'name', label: t('groupName'), value: '' },
      { name: 'netProfile', label: 'Профиль сети (shared / isolated / clean)', type: 'select', value: 'shared', options: [
        { value: 'shared', label: 'Общий (как обычно)' },
        { value: 'isolated', label: 'Изолированный (свои cookies/localStorage)' },
        { value: 'clean', label: 'Чистый (только на сессию)' },
      ] },
    ] });
    if (!res) return;
    const name = String(res.name || '').trim() || ('Пространство ' + new Date().toLocaleDateString());
    const tabs = state.tabs.map((tb) => ({ internal: !!tb.isInternal, route: tb.route || null, url: tb.url || '', title: pageTitleOf(tb) }));
    const netProfile = ['shared', 'isolated', 'clean'].includes(res.netProfile) ? res.netProfile : 'shared';
    await invoke('workspaces:save', { name, tabs, netProfile, groups: (state.groups || []).slice() });
    try { state.workspaces = await invoke('workspaces:list'); } catch {}
    toast('Пространство сохранено', 'ok');
  }
  async function deleteWorkspace(id) {
    try { state.workspaces = await invoke('workspaces:delete', { id }); toast('Пространство удалено'); } catch {}
  }
  function openWorkspace(id) {
    const ws = (state.workspaces || []).find((w) => w.id === id); if (!ws) return;
    const list = ws.tabs || []; if (!list.length) return;
    state.wsId = ws.id;
    if (Array.isArray(ws.groups)) state.groups = ws.groups.slice();
    const part = wsPartitionFor(ws);
    const active = activeTab();
    for (const tb of [...state.tabs]) { if (active && tb.id === active.id) continue; closeTab(tb.id); }
    const first = list[0];
    if (active) {
      active.partition = part;
      if (first.internal && first.route) convertToInternal(active, first.route);
      else if (first.url) convertToWeb(active, first.url);
    } else if (first.internal && first.route) createTab({ internal: first.route });
    else if (first.url) createTab({ url: first.url, partition: part });
    for (const e of list.slice(1)) {
      if (e.internal && e.route) createTab({ internal: e.route, activate: false, append: true });
      else if (e.url) createTab({ url: e.url, activate: false, append: true, partition: part });
    }
    const profileLabel = (ws.netProfile === 'isolated') ? ' · изолированный профиль сети' : ws.netProfile === 'clean' ? ' · чистый профиль сети' : '';
    toast('Пространство: ' + (ws.name || '') + profileLabel);
    scheduleSaveSession();
  }
  async function switchEngine() {
    const built = Object.keys(BUILTIN_ENGINES);
    const custom = ((state.settings.search && state.settings.search.customEngines) || []).map((e) => e.id);
    const ids = [...built, ...custom]; if (!ids.length) return;
    const cur = state.settings.search.engine;
    const next = ids[(ids.indexOf(cur) + 1) % ids.length];
    await saveSettings({ search: { engine: next } });
    toast(engineName(getEngine()));
  }
  function openQuickLink(index) {
    const item = (state.settings.pinnedQuickLinks || [])[Number(index)];
    if (!item) { toast(state.lang === 'en' ? 'Quick link is not pinned' : 'Быстрая ссылка не закреплена'); return; }
    openUrlNewTab(item.url, { activate: true });
  }
  function showMainMenu() {
    const tab = activeWebTab();
    const host = tab ? hostOf(tab.url) : null;
    const excluded = host ? (state.settings.adblock.exceptions || []).includes(host) : false;
    const items = [
      { label: t('menuNewTab'), icon: 'plus', hint: hotkeyHint('newTab'), action: () => createTab({ internal: 'newtab' }) },
      { label: t('menuNewPrivate'), icon: 'private', hint: hotkeyHint('newPrivate'), action: () => invoke('app:newPrivate') },
      { sep: true },
    ];
    const profs = Array.isArray(state.profiles) ? state.profiles : [];
    if (profs.length > 1) {
      const pItems = profs.map((p) => ({ label: (p.icon ? p.icon + ' ' : '') + p.name + (p.active ? ' ✓' : ''), checked: !!p.active, disabled: !!p.active, action: () => invoke('profiles:relaunch', { action: 'switch', dir: p.dir }) }));
      items.push({ label: Lm2('Профили', 'Profiles'), icon: 'private', submenu: pItems });
      items.push({ sep: true });
    }
    if (tab && host) {
      items.push({ label: t('menuBlockedOnPage', { n: tab.blocked || 0 }), icon: 'shield', disabled: true });
      items.push({ label: excluded ? t('menuEnableOnSite') : t('menuDisableOnSite'), icon: 'shield', action: () => toggleSiteException(host, !excluded), disabled: !state.settings.adblock.enabled });
      items.push({ sep: true });
    }
    const mods = state.settings.modules || {};
    const a11y = state.settings.accessibility || {};
    const toolItems = [];
    if (mods.securityAudit) toolItems.push({ label: t('menuSecurityAudit'), icon: 'shield', action: () => openSecurityAudit(), disabled: !tab });
    if (mods.searchCompare) toolItems.push({ label: t('menuSearchCompare'), icon: 'columns', action: () => openInternal('search-compare') });
    if (mods.qr) toolItems.push({ label: t('menuQr'), icon: 'qr', action: () => showQrModal(), disabled: !tab });
    if (mods.citations) toolItems.push({ label: t('menuCitations'), icon: 'quote', action: () => openInternal('citations') });
    if (a11y.panelEnabled) toolItems.push({ label: t('menuA11yPanel'), icon: 'access', action: () => openAccessibilityPanel() });
    toolItems.push({ label: t('enEnabled'), icon: 'bolt', checked: !!(state.settings.energy && state.settings.energy.enabled), action: () => toggleEnergy() });
    if (mods.panic) {
      toolItems.push({ sep: true });
      toolItems.push({ label: t('menuPanic'), icon: 'warn', danger: true, hint: hotkeyHint('panic'), action: () => runPanic() });
    }
    const Lm = (ru, en) => (state.lang === 'en' ? en : ru);
    toolItems.push({ label: Lm('Калькулятор', 'Calculator'), icon: 'calc', action: () => window.PF && window.PF.openCalculator() });
    toolItems.push({ label: Lm('Действия над страницей', 'Page actions'), icon: 'sliders', action: () => window.PF && window.PF.openPageActions(), disabled: !tab });
    toolItems.push({ label: Lm('Инспектор элемента', 'Element inspector'), icon: 'crosshair', action: () => window.PF && window.PF.openElementInspector(), disabled: !tab });
    toolItems.push({ label: Lm('Инструменты разработчика', 'Simple devtools'), icon: 'sliders', action: () => window.PF && window.PF.openSimpleDevtools(), disabled: !tab });
    toolItems.push({ label: Lm('Офлайн-пакеты', 'Offline packs'), icon: 'package', action: () => window.PF && window.PF.openOfflinePacks() });
    if (tab) {
      toolItems.push({ sep: true });
      toolItems.push({ label: Lm('Режим чтения', 'Reader mode'), icon: 'notes', action: () => window.PF && window.PF.openReaderMode() });
      toolItems.push({ label: Lm('Перевести страницу', 'Translate page'), icon: 'translate', action: () => runV17('toggleTranslateActive') });
      toolItems.push({ label: Lm('Перевести выделенный текст', 'Translate selection'), icon: 'translate', action: () => window.PF && window.PF.translateSelection() });
      toolItems.push({ label: Lm('Словарь', 'Dictionary'), icon: 'translate', action: () => window.PF && window.PF.dictionaryLookup() });
      toolItems.push({ label: Lm('Сохранить страницу офлайн', 'Save page offline'), icon: 'download', action: () => window.PF && window.PF.saveCurrentOffline() });
      toolItems.push({ label: Lm('Офлайн-страницы', 'Offline pages'), icon: 'history', action: () => window.PF && window.PF.openOfflinePages() });
      toolItems.push({ label: Lm('Озвучить страницу', 'Read page aloud'), icon: 'play', action: () => window.PF && window.PF.speakPage() });
      toolItems.push({ label: Lm('Голосовой поиск', 'Voice search'), icon: 'search', action: () => window.PF && window.PF.startVoiceSearch() });
      toolItems.push({ label: Lm('Пользовательские скрипты', 'User scripts'), icon: 'bolt', action: () => window.PF && window.PF.openScriptsManager() });
      toolItems.push({ label: Lm('Скриншот страницы', 'Page screenshot'), icon: 'camera', hint: hotkeyHint('screenshot'), action: () => runV17('openScreenshotEditor') });
    }
    if (state.settings.passwords && state.settings.passwords.enabled) {
      toolItems.push({ label: Lm('Пароли', 'Passwords'), icon: 'key', action: () => openInternal('passwords') });
    }
    if (window.V11 && V11.extendMenu) { try { V11.extendMenu(toolItems); } catch {} }
    if (state.settings.workspaces && state.settings.workspaces.enabled) {
      const wsItems = (state.workspaces || []).map((w) => ({ label: w.name, icon: 'tabs', submenu: [
        { label: Lm('Открыть', 'Open'), icon: 'external', action: () => openWorkspace(w.id) },
        { label: t('delete'), icon: 'trash', danger: true, action: () => deleteWorkspace(w.id) },
      ] }));
      if (wsItems.length) wsItems.push({ sep: true });
      wsItems.push({ label: Lm('Сохранить текущие вкладки…', 'Save current tabs…'), icon: 'plus', action: saveWorkspaceDialog });
      items.push({ label: Lm('Рабочие пространства', 'Workspaces'), icon: 'folder', submenu: wsItems });
    }
    items.push(
      { label: t('menuBookmarks'), icon: 'bookmarks', action: () => openInternal('bookmarks') },
      { label: t('menuHistory'), icon: 'history', hint: hotkeyHint('history'), action: () => openInternal('history') },
      { label: t('menuDownloads'), icon: 'download', hint: hotkeyHint('downloads'), action: () => openInternal('downloads') },
      { label: t('menuNotes'), icon: 'notes', action: () => openInternal('notes') },
      { label: Lm('Продуктивность', 'Productivity'), icon: 'bolt', submenu: [
        { label: Lm('Перевод страниц', 'Page translation'), icon: 'translate', action: () => runV17('openTranslatePanel') },
        { label: Lm('Отложенные вкладки', 'Snoozed tabs'), icon: 'clock', action: () => runV17('openSnoozedPanel') },
        { label: Lm('Сессии и группы', 'Sessions & groups'), icon: 'tabs', action: () => runV17('openSessionsPanel') },
        { label: Lm('Фокус-блокировка сайтов', 'Focus site blocker'), icon: 'shield', action: () => runV17('openFocusPanel') },
        { label: Lm('Правила для сайтов', 'Site rules'), icon: 'sliders', action: () => runV17('openSiteRulesPanel'), disabled: !tab },
        { label: Lm('Монитор ресурсов', 'Resource monitor'), icon: 'bolt', action: () => runV17('openResourceMonitor') },
        { label: Lm('Пароли и автозаполнение', 'Passwords & autofill'), icon: 'key', action: () => runV17('openPasswordsPanel') },
        { label: Lm('Скриншот с разметкой', 'Annotated screenshot'), icon: 'camera', action: () => runV17('openScreenshotEditor'), disabled: !tab },
        { label: Lm('Синхронизация устройств', 'Device sync'), icon: 'retry', action: () => runV17('openSyncPanel') },
      ] },
      { label: t('menuTools'), icon: 'bolt', submenu: toolItems },
      { label: Lm('Что нового', "What's new"), icon: 'qsdec', action: () => window.PF3 && PF3.openWhatsNew && PF3.openWhatsNew() },
      { label: t('menuSettings'), icon: 'settings', action: () => openInternal('settings') },
      { sep: true },
      { label: t('menuFind'), icon: 'search', hint: hotkeyHint('find'), action: () => openFindBar(), disabled: !tab }
    );
    if (tab) {
      items.push(
        { label: t('menuZoomIn'), hint: hotkeyHint('zoomIn'), action: () => zoomActiveBy(0.1) },
        { label: t('menuZoomOut'), hint: hotkeyHint('zoomOut'), action: () => zoomActiveBy(-0.1) },
        { label: t('menuZoomReset'), hint: hotkeyHint('zoomReset'), action: () => applyZoomToTab(tab, 1, true) }
      );
    }
    const btn = $('#btn-menu');
    const r = btn ? btn.getBoundingClientRect() : { right: window.innerWidth - 8, bottom: 80 };
    showCtxMenu(Math.max(8, r.right - 250), r.bottom + 4, items);
  }

  // -----------------------------------------------------------------------
  // Горячие клавиши: перехват и команды
  // -----------------------------------------------------------------------
  function rerenderActiveSettings() {
    const tab = activeTab();
    if (tab && tab.isInternal && tab.route === 'settings') renderInternalPage(tab);
  }
  function cancelHotkeyCapture() {
    if (state.capturingHotkey) { state.capturingHotkey = null; rerenderActiveSettings(); }
  }
  function accelFromEvent(e) {
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Super');
    const code = e.code || ''; let key = null;
    if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
    else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) key = code;
    else if (code === 'Equal') key = '=';
    else if (code === 'Minus') key = '-';
    else if (code === 'Comma') key = ',';
    else if (code === 'Period') key = '.';
    else if (code === 'Slash') key = '/';
    else if (code === 'Backslash') key = '\\';
    else if (code === 'Semicolon') key = ';';
    else if (code === 'Quote') key = "'";
    else if (code === 'BracketLeft') key = '[';
    else if (code === 'BracketRight') key = ']';
    else if (code === 'Backquote') key = '`';
    else if (code === 'Space') key = 'Space';
    else if (code === 'Tab') key = 'Tab';
    else if (code === 'Enter') key = 'Enter';
    else if (code === 'Backspace') key = 'Backspace';
    else if (code === 'Delete') key = 'Delete';
    else if (code === 'Insert') key = 'Insert';
    else if (code === 'Home') key = 'Home';
    else if (code === 'End') key = 'End';
    else if (code === 'PageUp') key = 'PageUp';
    else if (code === 'PageDown') key = 'PageDown';
    else if (code === 'ArrowUp') key = 'Up';
    else if (code === 'ArrowDown') key = 'Down';
    else if (code === 'ArrowLeft') key = 'Left';
    else if (code === 'ArrowRight') key = 'Right';
    else if (/^Numpad[0-9]$/.test(code)) key = 'num' + code.slice(6);
    else if (/^[a-zA-Z0-9]$/.test(e.key || '')) key = e.key.toUpperCase();
    if (!key) return null;
    const standalone = /^F\d+$/.test(key) || ['Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown'].includes(key);
    if (!mods.length && !standalone) return null;
    return [...mods, key].join('+');
  }
  // -----------------------------------------------------------------------
  // Командная палитра (Ctrl+K)
  // -----------------------------------------------------------------------
  let cmdPaletteEl = null;
  function closeCommandPalette() {
    if (!cmdPaletteEl) return;
    try { cmdPaletteEl.remove(); } catch {}
    cmdPaletteEl = null;
  }
  function openSettingsSection(secId) {
    state.lastSettingsSection = secId;
    const ex = state.tabs.find((x) => x.isInternal && x.route === 'settings');
    if (ex) {
      ex.pageState.section = secId;
      selectTab(ex.id);
      refreshInternalRoute('settings');
    } else {
      openInternal('settings');
    }
  }
  function openCommandPalette() {
    if (cmdPaletteEl) { closeCommandPalette(); return; }
    const cmdItems = [];
    const add = (label, hint, icon, run, extra) => cmdItems.push({ label, hint: hint || '', icon: icon || 'bolt', run, key: ((extra || '') + ' ' + label + ' ' + (hint || '')).toLowerCase() });
    const toggleNsv = async () => {
      const on = !(state.settings.nsv && state.settings.nsv.enabled);
      await saveSettings(on
        ? { nsv: { enabled: true }, sound: { nsv: true } }
        : { nsv: { enabled: false }, sound: { nsv: false, ...(state.settings.sound.scheme === 'nsv' ? { scheme: 'qsdec' } : {}) } });
      toast(on ? Lm('QSDEC NSV включён', 'QSDEC NSV enabled') : Lm('QSDEC NSV выключен', 'QSDEC NSV disabled'), 'ok');
    };
    add(Lm('Новая вкладка', 'New tab'), 'Ctrl+T', 'plus', () => createTab({ internal: 'newtab', activate: true }), 'new tab');
    add(Lm('Новое приватное окно', 'New private window'), '', 'private', () => invoke('app:newPrivate'));
    add(Lm('Настройки', 'Settings'), 'qsdec://settings', 'settings', () => openInternal('settings'));
    add(Lm('Закладки', 'Bookmarks'), 'qsdec://bookmarks', 'bookmarks', () => openInternal('bookmarks'));
    add(Lm('История', 'History'), 'qsdec://history', 'history', () => openInternal('history'));
    add(Lm('Загрузки', 'Downloads'), 'qsdec://downloads', 'download', () => openInternal('downloads'));
    add(Lm('Заметки', 'Notes'), 'qsdec://notes', 'notes', () => openInternal('notes'));
    add(Lm('Цитаты', 'Citations'), 'qsdec://citations', 'quote', () => openInternal('citations'));
    add(Lm('Калькулятор', 'Calculator'), '', 'calc', () => window.PF && window.PF.openCalculator());
    add(Lm('Действия над страницей', 'Page actions'), '', 'sliders', () => window.PF && window.PF.openPageActions());
    add(Lm('Инспектор элемента', 'Element inspector'), '', 'crosshair', () => window.PF && window.PF.openElementInspector());
    add(Lm('Инструменты разработчика', 'Simple devtools'), '', 'sliders', () => window.PF && window.PF.openSimpleDevtools());
    add(Lm('Офлайн-пакеты', 'Offline packs'), '', 'package', () => window.PF && window.PF.openOfflinePacks());
    add(Lm('Кратко о странице (ИИ)', 'Page summary (AI)'), '', 'qsdec', () => window.PF && window.PF.openPageSummary());
    add(Lm('Перевести выделенное (локально)', 'Translate selection (local)'), '', 'translate', () => window.PF && window.PF.localTranslateSelection());
    add(Lm('Экспорт знаний', 'Knowledge export'), '', 'database', () => window.PF && window.PF.openKnowledgeExport());
    add(Lm('Карта вкладок', 'Tab map'), '', 'tabs', () => window.PF && window.PF.openTabMap());
    add(Lm('Нижняя ИИ-панель', 'AI bottom sheet'), '', 'ai', () => window.PF && window.PF.openAiSheet());
    add(Lm('Что знает обо мне этот сайт', 'What this site knows'), '', 'shield', () => window.PF && window.PF.openSiteInfo());
    add(Lm('Режим «Только текст»', 'Text-only mode'), '', 'notes', () => window.PA.toggleTextOnly && window.PA.toggleTextOnly());
    add(Lm('Озвучить статью', 'Read article aloud'), '', 'audio', () => window.PF && window.PF.speakArticle());
    add(Lm('Дополнительные настройки', 'Extra settings'), '', 'settings', () => window.PF && window.PF.openExtraSettings());
    if (state.settings.passwords && state.settings.passwords.enabled) add(Lm('Пароли', 'Passwords'), 'qsdec://passwords', 'key', () => openInternal('passwords'));
    add(Lm('Найти на странице', 'Find in page'), 'Ctrl+F', 'search', () => openFindBar());
    add(Lm('Перезагрузить страницу', 'Reload page'), 'Ctrl+R', 'reload', () => reloadActive());
    add(Lm('Назад', 'Back'), '', 'back', () => goBack());
    add(Lm('Вперёд', 'Forward'), '', 'forward', () => goForward());
    add(Lm('Закрыть вкладку', 'Close tab'), 'Ctrl+W', 'close', () => { if (state.activeId) closeTab(state.activeId); });
    const webTab = activeWebTab();
    if (webTab) {
      add(Lm('Режим чтения', 'Reader mode'), '', 'notes', () => window.PF && window.PF.openReaderMode());
      add(Lm('Перевести страницу', 'Translate page'), '', 'translate', () => runV17('toggleTranslateActive'));
      add(Lm('Скриншот страницы', 'Screenshot'), '', 'camera', () => runV17('openScreenshotEditor'));
      add(Lm('Сохранить страницу офлайн', 'Save page offline'), '', 'download', () => window.PF && window.PF.saveCurrentOffline());
    }
    if (window.PF) {
      add(Lm('Офлайн-страницы', 'Offline pages'), '', 'database', () => window.PF.openOfflinePages());
      add(Lm('Пользовательские скрипты', 'User scripts'), '', 'keyboard', () => window.PF.openScriptsManager());
    }
    add(Lm('Продуктивность: перевод страниц', 'Productivity: page translation'), '', 'translate', () => runV17('openTranslatePanel'));
    add(Lm('Отложенные вкладки', 'Snoozed tabs'), '', 'clock', () => runV17('openSnoozedPanel'));
    add(Lm('Сессии и группы', 'Sessions & groups'), '', 'tabs', () => runV17('openSessionsPanel'));
    add(Lm('Фокус-блокировка сайтов', 'Focus site blocker'), '', 'shield', () => runV17('openFocusPanel'));
    add(Lm('Правила для сайтов', 'Site rules'), '', 'sliders', () => runV17('openSiteRulesPanel'));
    add(Lm('Монитор ресурсов вкладок', 'Tab resource monitor'), '', 'bolt', () => runV17('openResourceMonitor'));
    add(Lm('Пароли и автозаполнение', 'Passwords & autofill'), '', 'key', () => runV17('openPasswordsPanel'));
    add(Lm('Скриншот с разметкой', 'Annotated screenshot'), '', 'camera', () => runV17('openScreenshotEditor'));
    add(Lm('Синхронизация устройств', 'Device sync'), '', 'retry', () => runV17('openSyncPanel'));
    add((state.settings.nsv && state.settings.nsv.enabled) ? Lm('Выключить QSDEC NSV', 'Disable QSDEC NSV') : Lm('Включить QSDEC NSV', 'Enable QSDEC NSV'), 'NSV', 'qsdec', toggleNsv, 'nsv');
    add(Lm('Настройки QSDEC NSV', 'QSDEC NSV settings'), '', 'qsdec', () => openSettingsSection('nsv'));
    if (state.settings.nsv && state.settings.nsv.enabled) add(Lm('Aurora Focus', 'Aurora Focus'), Lm('таймер в сайдбаре', 'sidebar timer'), 'bolt', () => {
      const tab = activeTab();
      if (tab) { tab.sbMode = 'open'; renderSidebar(); }
      saveSettings({ sidebar: { section: 'focus' } }).catch(() => {});
    }, 'focus');
    const sm = (window.Pages && window.Pages.SETTINGS_META) || [];
    for (const [secId, ic, key] of sm) {
      if (secId === 'nsv') continue;
      add(t(key), 'qsdec://settings/' + secId, ic || 'settings', () => openSettingsSection(secId), 'settings ' + secId);
    }
    add(Lm('Энергосбережение', 'Energy saver'), (state.settings.energy && state.settings.energy.enabled) ? Lm('включено — выключить', 'on — turn off') : Lm('выключено — включить', 'off — turn on'), 'bolt', async () => {
      const on = !(state.settings.energy && state.settings.energy.enabled);
      await saveSettings({ energy: { enabled: on } });
      toast(on ? Lm('Энергосбережение включено', 'Energy saver on') : Lm('Энергосбережение выключено', 'Energy saver off'));
    });
    add(Lm('Специальные возможности', 'Accessibility'), '', 'access', () => openAccessibilityPanel());

    const el = document.createElement('div');
    el.className = 'cmd-overlay';
    el.innerHTML = `<div class="cmd-card" role="dialog" aria-label="Command palette">
      <div class="cmd-head">${svg('search', 18)}<input class="cmd-input" type="text" placeholder="${esc(Lm('Введите команду или раздел…', 'Type a command or section…'))}" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>
      <div class="cmd-list"></div>
      <div class="cmd-foot"><span>↑ ↓ — ${esc(Lm('выбор', 'select'))}</span><span>Enter — ${esc(Lm('выполнить', 'run'))}</span><span>Ctrl+K — ${esc(Lm('открыть/закрыть', 'toggle'))}</span></div>
    </div>`;
    document.body.appendChild(el);
    cmdPaletteEl = el;
    const input = el.querySelector('.cmd-input');
    const listEl = el.querySelector('.cmd-list');
    let filtered = [];
    let index = 0;
    const paint = () => {
      const q = input.value.trim().toLowerCase();
      filtered = cmdItems.filter((it) => !q || it.key.includes(q) || it.label.toLowerCase().includes(q)).slice(0, 40);
      if (index >= filtered.length) index = 0;
      if (!filtered.length) {
        listEl.innerHTML = `<div class="cmd-empty">${esc(Lm('Ничего не найдено', 'No commands found'))}</div>`;
        return;
      }
      listEl.innerHTML = filtered.map((it, i) => `<button type="button" class="cmd-item${i === index ? ' sel' : ''}" data-i="${i}">${svg(it.icon, 16)}<span class="cmd-label">${esc(it.label)}</span><span class="cmd-hint">${esc(it.hint)}</span></button>`).join('');
      listEl.querySelectorAll('.cmd-item').forEach((b) => b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const it = filtered[Number(b.dataset.i)];
        if (it) { closeCommandPalette(); try { it.run(); } catch (err) { console.error(err); } }
      }));
    };
    input.addEventListener('input', () => { index = 0; paint(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (filtered.length) { index = (index + 1) % filtered.length; paint(); const s = listEl.querySelector('.cmd-item.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); } }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (filtered.length) { index = (index - 1 + filtered.length) % filtered.length; paint(); const s = listEl.querySelector('.cmd-item.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); } }
      else if (e.key === 'Enter') { e.preventDefault(); const it = filtered[index]; if (it) { closeCommandPalette(); try { it.run(); } catch (err) { console.error(err); } } }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCommandPalette(); }
    });
    el.addEventListener('mousedown', (e) => { if (e.target === el) closeCommandPalette(); });
    paint();
    setTimeout(() => { try { input.focus(); } catch {} }, 20);
  }

  function onGlobalKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
      e.preventDefault(); e.stopPropagation();
      openCommandPalette();
      return;
    }
    if (cmdPaletteEl && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCommandPalette(); return; }
    if (state.capturingHotkey) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { state.capturingHotkey = null; rerenderActiveSettings(); return; }
      const accel = accelFromEvent(e);
      if (!accel) return;
      const id = state.capturingHotkey;
      state.capturingHotkey = null;
      const hk = JSON.parse(JSON.stringify(state.settings.hotkeys || {}));
      if (!hk[id]) hk[id] = { enabled: true };
      hk[id].accel = accel; hk[id].enabled = true;
      applyHotkeys(hk).then(() => rerenderActiveSettings()).catch(() => {});
      return;
    }
    if (window.PF3 && window.PF3.handleScriptHotkey) { try { if (PF3.handleScriptHotkey(e)) { e.preventDefault(); e.stopPropagation(); return; } } catch {} }
    if (e.key === 'Escape') {
      if (state.ctxEls.length) { closeCtx(); return; }
      const box = $('#suggestions');
      if (box && !box.classList.contains('hidden')) { hideSuggestions(); return; }
      if (state.find.open) { closeFindBar(true); return; }
    }
  }

  function cycleTab(dir) {
    if (!state.tabs.length) return;
    const i = state.tabs.findIndex((x) => x.id === state.activeId);
    const n = (i + dir + state.tabs.length) % state.tabs.length;
    selectTab(state.tabs[n].id);
  }
  function handleCommand(cmd) {
    if (!cmd || !cmd.name) return;
    switch (cmd.name) {
      case 'new-tab': createTab({ internal: 'newtab', activate: true }); break;
      case 'close-tab': if (state.activeId) closeTab(state.activeId); break;
      case 'reopen-closed': reopenClosed(); break;
      case 'focus-address': { const inp = $('#address-input'); if (inp) { inp.focus(); inp.select(); } break; }
      case 'reload': reloadActive(); break;
      case 'find': openFindBar(); break;
      case 'bookmark': toggleBookmarkActive(); break;
      case 'open-internal': openInternal(cmd.route); break;
      case 'next-tab': cycleTab(1); break;
      case 'prev-tab': cycleTab(-1); break;
      case 'goto-tab': { const tab = state.tabs[cmd.index]; if (tab) selectTab(tab.id); break; }
      case 'zoom-in': zoomActiveBy(0.1); break;
      case 'zoom-out': zoomActiveBy(-0.1); break;
      case 'zoom-reset': { const tab = activeWebTab(); if (tab) applyZoomToTab(tab, 1, true); break; }
      case 'back': goBack(); break;
      case 'forward': goForward(); break;
      case 'a11y-panel': openAccessibilityPanel(); break;
      case 'energy-toggle': openMemoryOverlay(); break;
      case 'panic': runPanic(); break;
      case 'panic-cleanup': panicCleanup(); break;
      case 'switch-engine': switchEngine(); break;
      case 'open-quick-link': openQuickLink(cmd.index); break;
      case 'apply-layout': applySidebarPreset(cmd.index); break;
      case 'screenshot': if (window.QSDECLazy) QSDECLazy.run('v17', 'openScreenshotEditor'); else if (window.PF) window.PF.openScreenshotEditor(); break;
      case 'media-play': if (window.PF) window.PF.mediaControl('toggle'); break;
      case 'media-next': if (window.PF) window.PF.mediaControl('next'); break;
      case 'media-prev': if (window.PF) window.PF.mediaControl('prev'); break;
      default: break;
    }
  }

  function previewThemeColor() {}

  // -----------------------------------------------------------------------
  // QSDEC 0.1.1: звук интерфейса
  // -----------------------------------------------------------------------
  let soundCtx = null;
  function getSoundCtx() {
    if (soundCtx) return soundCtx;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { soundCtx = new C(); } catch { soundCtx = null; }
    return soundCtx;
  }
  function playTone(ctx, freq, start, dur, type, gain) {
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(start); osc.stop(start + dur + 0.03);
    } catch {}
  }
  function playSound(kind) {
    const snd = state.settings && state.settings.sound;
    if (!snd) return;
    const nsvOn = !!(state.settings.nsv && state.settings.nsv.enabled === true);
    const nsvSound = nsvOn && snd.nsv === true;
    if (snd.enabled !== true && !nsvSound) return;
    const vol = Math.max(0, Math.min(100, Number(snd.volume) || 0)) / 100;
    if (vol <= 0) return;
    const ctx = getSoundCtx(); if (!ctx) return;
    try { const p = ctx.resume(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch {}
    const scheme = nsvSound ? 'nsv' : (snd.scheme || 'qsdec');
    const levels = { qsdec: 1, quiet: 0.55, minimal: 0.4, nsv: 1.15 };
    const base = vol * (levels[scheme] || 1) * 0.18;
    const now = ctx.currentTime + 0.01;
    if (scheme === 'nsv') {
      const tone = (freq, offset, dur, type, level) => playTone(ctx, freq, now + offset, dur, type, base * level);
      if (kind === 'open') {
        tone(523.25, 0, 0.16, 'sine', 0.95);
        tone(659.25, 0.055, 0.2, 'sine', 0.8);
        tone(783.99, 0.11, 0.25, 'triangle', 0.65);
        tone(1174.66, 0.17, 0.34, 'sine', 0.42);
      } else if (kind === 'close') {
        tone(783.99, 0, 0.14, 'sine', 0.8);
        tone(587.33, 0.055, 0.19, 'sine', 0.7);
        tone(392, 0.11, 0.27, 'triangle', 0.5);
      } else if (kind === 'focus-start') {
        tone(440, 0, 0.2, 'triangle', 0.75);
        tone(659.25, 0.085, 0.25, 'sine', 0.65);
        tone(880, 0.17, 0.4, 'sine', 0.5);
      } else if (kind === 'focus-done') {
        tone(523.25, 0, 0.22, 'sine', 0.85);
        tone(659.25, 0.13, 0.26, 'sine', 0.8);
        tone(783.99, 0.26, 0.32, 'sine', 0.75);
        tone(1046.5, 0.39, 0.55, 'triangle', 0.62);
      } else {
        tone(987.77, 0, 0.055, 'sine', 0.55);
        tone(1318.51, 0.025, 0.08, 'sine', 0.3);
      }
      return;
    }
    if (scheme === 'minimal') {
      if (kind === 'open') playTone(ctx, 660, now, 0.06, 'sine', base);
      else if (kind === 'close') playTone(ctx, 440, now, 0.06, 'sine', base);
      else playTone(ctx, 820, now, 0.025, 'sine', base * 0.7);
      return;
    }
    const type = scheme === 'quiet' ? 'sine' : 'triangle';
    if (kind === 'open') {
      playTone(ctx, scheme === 'quiet' ? 587 : 660, now, 0.09, type, base);
      playTone(ctx, scheme === 'quiet' ? 740 : 880, now + 0.055, 0.13, type, base * 0.9);
    } else if (kind === 'close') {
      playTone(ctx, scheme === 'quiet' ? 587 : 660, now, 0.08, type, base * 0.85);
      playTone(ctx, scheme === 'quiet' ? 440 : 494, now + 0.05, 0.12, type, base * 0.8);
    } else {
      playTone(ctx, 920, now, 0.035, type, base * 0.6);
    }
  }

  // -----------------------------------------------------------------------
  // QSDEC 0.1.1: QR-код вкладки
  // -----------------------------------------------------------------------
  async function copyText(text) {
    try { return !!(await invoke('app:copyText', String(text === null || text === undefined ? '' : text))); }
    catch { return false; }
  }
  async function showQrModal() {
    const tab = activeWebTab();
    if (!tab || !/^https?:\/\//i.test(tab.url || '')) { toast(t('qrUnavailable')); return; }
    const url = tab.url;
    if (typeof window.qrcode !== 'function' && window.QSDECLazy) {
      try { await QSDECLazy.load('qrcode'); } catch {}
    }
    let svgMarkup = '';
    try {
      if (typeof window.qrcode === 'function') {
        const qr = window.qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        svgMarkup = qr.createSvgTag({ cellSize: 6, margin: 2 });
      }
    } catch (e) { console.error('qr failed', e); }
    if (!svgMarkup) { toast(t('qrUnavailable'), 'error'); return; }
    const root = $('#modal-root'); if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card qr-card"><h3 class="modal-title">${esc(t('qrTitle'))}</h3>
      <div class="qr-wrap"><div class="qr-box">${svgMarkup}</div><div class="qr-url">${esc(url)}</div>
      <div class="small muted" style="text-align:center">${esc(t('qrHint'))}</div></div>
      <div class="modal-actions"><button class="btn" data-qr="copy">${esc(t('qrCopy'))}</button><button class="btn primary" data-qr="close">${esc(t('close'))}</button></div></div></div>`;
    const done = () => { document.removeEventListener('keydown', onKey, true); closeModal(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('[data-qr="close"]').addEventListener('click', done);
    root.querySelector('[data-qr="copy"]').addEventListener('click', async () => { await copyText(url); toast(t('qrCopied'), 'ok'); });
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done(); });
  }

  // -----------------------------------------------------------------------
  // QSDEC 0.1.1: цитаты
  // -----------------------------------------------------------------------
  async function addCitation(data) {
    try {
      const r = await invoke('citations:add', data || {});
      if (r && Array.isArray(r.list)) state.citations = r.list;
      else state.citations = await invoke('citations:list');
      toast(t('citAdded'), 'ok');
      refreshInternalRoute('citations');
    } catch (e) {
      toast(t('errorGeneric', { msg: String((e && e.message) || e) }), 'error');
    }
  }

  // -----------------------------------------------------------------------
  // QSDEC 0.1.1: доступность
  // -----------------------------------------------------------------------
  const DYSLEXIA_PAGE_CSS = 'html, body, p, li, td, th, span, div, a, article, section { font-family: Verdana, "Comic Sans MS", "Segoe UI", sans-serif !important; letter-spacing: .035em !important; line-height: 1.7 !important; word-spacing: .1em !important; }';
  const CB_PAGE_CSS = {
    protanopia: 'html { filter: sepia(.35) saturate(1.5) hue-rotate(-28deg) !important; }',
    deuteranopia: 'html { filter: sepia(.3) saturate(1.5) hue-rotate(18deg) !important; }',
    tritanopia: 'html { filter: sepia(.3) saturate(1.35) hue-rotate(165deg) !important; }',
    achromatopsia: 'html { filter: grayscale(1) !important; }',
  };
  async function applyA11yToTab(tab) {
    if (!tab || !tab.webview) return;
    const a = (state.settings && state.settings.accessibility) || {};
    const cb = a.colorBlindWeb && CB_PAGE_CSS[a.colorBlind] ? a.colorBlind : '';
    const dys = !!(a.dyslexiaWeb && a.dyslexia);
    const key = cb + '|' + (dys ? 1 : 0);
    if (tab._a11yCssKey === key) return;
    tab._a11yCssKey = key;
    const wv = tab.webview;
    const prev = Array.isArray(tab._a11yCssIds) ? tab._a11yCssIds : [];
    for (const id of prev) { try { wv.removeInsertedCSS(id); } catch {} }
    tab._a11yCssIds = [];
    if (!cb && !dys) return;
    try {
      const ids = [];
      if (cb) ids.push(await wv.insertCSS(CB_PAGE_CSS[cb]));
      if (dys) ids.push(await wv.insertCSS(DYSLEXIA_PAGE_CSS));
      if (tab.webview !== wv) return;
      tab._a11yCssIds = ids;
    } catch { if (tab.webview === wv) tab._a11yCssKey = null; }
  }
  function applyAccessibilityToAllTabs() {
    for (const tab of state.tabs) { if (tab && tab.webview) applyA11yToTab(tab); }
  }
  function openAccessibilityPanel() {
    const root = $('#modal-root'); if (!root || !state.settings) return;
    const a = state.settings.accessibility || {};
    const cbOpts = [['off', 'a11yColorBlindNone'], ['protanopia', 'a11yCbProtanopia'], ['deuteranopia', 'a11yCbDeuteranopia'], ['tritanopia', 'a11yCbTritanopia'], ['achromatopsia', 'a11yCbAchromatopsia']];
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card ap-card"><h3 class="modal-title">${esc(t('apTitle'))}</h3>
      <div class="small muted" style="margin-bottom:10px">${esc(t('apHint'))}</div>
      <div class="ap-row"><span>${esc(t('apContrast'))}</span><input type="checkbox" data-ap="contrast"${a.contrast ? ' checked' : ''}></div>
      <div class="ap-row"><span>${esc(t('apScale'))}</span><select class="select" data-ap="uiScale">${[100, 110, 125].map((v) => `<option value="${v}"${Number(a.uiScale) === v ? ' selected' : ''}>${v}%</option>`).join('')}</select></div>
      <div class="ap-row"><span>${esc(t('apKeyboard'))}</span><input type="checkbox" data-ap="keyboardNav"${a.keyboardNav ? ' checked' : ''}></div>
      <div class="ap-row"><span>${esc(t('apDyslexia'))}</span><input type="checkbox" data-ap="dyslexia"${a.dyslexia ? ' checked' : ''}></div>
      <div class="ap-row"><span>${esc(t('apCb'))}</span><select class="select" data-ap="colorBlind">${cbOpts.map(([v, k]) => `<option value="${v}"${a.colorBlind === v ? ' selected' : ''}>${esc(t(k))}</option>`).join('')}</select></div>
      <div class="ap-presets">${[['reading', Lm2('Чтение', 'Reading')], ['colorblind', Lm2('Цветослепота', 'Color blindness')], ['largeui', Lm2('Крупный UI', 'Large UI')]].map(([k, l]) => `<button class="btn small-btn" data-ap-preset="${k}">${esc(l)}</button>`).join('')}</div>
      <div class="modal-actions"><button class="btn primary" data-ap-close="1">${esc(t('apClose'))}</button></div></div></div>`;
    const done = () => { document.removeEventListener('keydown', onKey, true); closeModal(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('[data-ap-close]').addEventListener('click', done);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done(); });
    root.querySelectorAll('[data-ap-preset]').forEach((b) => b.addEventListener('click', async () => {
      try { if (window.PA.applyA11yPreset) { await window.PA.applyA11yPreset(b.dataset.apPreset); done(); } } catch {}
    }));
    root.querySelectorAll('[data-ap]').forEach((el) => {
      el.addEventListener('change', async () => {
        const key = el.dataset.ap;
        let val;
        if (el.type === 'checkbox') val = el.checked;
        else if (key === 'uiScale') val = Number(el.value) || 100;
        else val = el.value;
        try { await saveSettings({ accessibility: { [key]: val } }); }
        catch (err) { toast(t('errorGeneric', { msg: String((err && err.message) || err) }), 'error'); }
      });
    });
  }

  // -----------------------------------------------------------------------
  // QSDEC 0.1.1: энергосбережение
  // -----------------------------------------------------------------------
  function maybePauseBackgroundMedia(tab) {
    const e = state.settings && state.settings.energy;
    if (!e || !e.enabled || !e.pauseVideoInBackground || !tab || !tab.webview) return;
    const v = state.settings.v10 || {};
    const allow = (v.energy && v.energy.allowlist) || [];
    const h = hostOf(tab.url || '');
    if (h && (allow.includes(h) || allow.includes(h.replace(/^www\./, '')))) return;
    try {
      const p = tab.webview.executeJavaScript("(() => { try { document.querySelectorAll('video,audio').forEach((m) => { try { if (!m.paused) m.pause(); } catch (err) {} }); } catch (err) {} })()", true);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }
  function resumeSuspendedTab(tab) {
    if (!tab) return;
    tab.suspended = false;
    if (tab.isInternal || tab.webview || !tab.url) return;
    createWebview(tab, tab.url);
    updateTabElement(tab);
  }
  function wakeSuspendedTabs() {
    for (const tab of state.tabs) {
      if (tab.suspended && !tab.webview && !tab.isInternal && tab.url) resumeSuspendedTab(tab);
    }
  }
  function suspendTab(tab) {
    if (!tab || tab.isInternal || !tab.webview) return;
    tab.suspended = true; tab.loading = false; tab._a11yCssKey = null; tab._a11yCssIds = [];
    const wv = tab.webview; tab.webview = null;
    try { wv.remove(); } catch {}
    renderTabs(); refreshSidebarTabs();
  }
  function suspendTabForEnergy(tab) {
    if (!tab || tab.isInternal || !tab.webview) return false;
    try { maybePauseBackgroundMedia(tab); } catch {}
    tab.suspended = true; tab.loading = false; tab.heavy = false;
    tab._a11yCssKey = null; tab._a11yCssIds = [];
    const wv = tab.webview; tab.webview = null;
    try { wv.remove(); } catch {}
    return true;
  }
  function enforceWebviewLimit() {
    try {
      const tabs = state.tabs || []; if (tabs.length <= 1) return;
      const ai = tabs.findIndex((t) => t && t.id === state.activeId); if (ai < 0) return;
      const low = isLowMemoryMode();
      const allow = new Set((((state.settings.v10 || {}).energy || {}).allowlist || []).map((x) => String(x).toLowerCase()));
      const keep = new Set([ai]);
      const order = [];
      for (let d = 1; d < tabs.length; d++) { if (ai - d >= 0) order.push(ai - d); if (ai + d < tabs.length) order.push(ai + d); }
      const extra = low ? 0 : 2;
      for (let k = 0; k < extra && k < order.length; k++) keep.add(order[k]);
      let changed = false;
      for (let i = 0; i < tabs.length; i++) {
        const tab = tabs[i]; if (!tab || tab.isInternal || !tab.webview || tab.suspended) continue;
        if (keep.has(i) || tab.pinned || tab.audible || tab.loading) continue;
        const host = hostOf(tab.url || ''); if (host && (allow.has(host) || allow.has(host.replace(/^www\./, '')))) continue;
        if (suspendTabForEnergy(tab)) changed = true;
      }
      if (changed) { renderTabs(); refreshSidebarTabs(); }
    } catch {}
  }
  let memOverlay = null, memTimer = null;
  function memEsc(x) { return String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function closeMemoryOverlay() {
    if (memTimer) { clearInterval(memTimer); memTimer = null; }
    try { if (memOverlay) memOverlay.remove(); } catch {}
    memOverlay = null;
  }
  async function openMemoryOverlay() {
    if (memOverlay) { closeMemoryOverlay(); return; }
    const box = document.createElement('div'); box.id = 'memory-overlay';
    box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;width:360px;max-height:65vh;overflow:auto;background:#0f1226f2;color:#e8f6ff;border:1px solid #22d3ee88;border-radius:12px;padding:12px;font:12px Segoe UI,Arial,sans-serif;box-shadow:0 12px 34px rgba(0,0,0,.45);';
    box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>Память и энергосбережение</b><button data-close style="background:#ffffff1a;border:1px solid #ffffff33;color:#e8f6ff;border-radius:7px;padding:3px 8px;cursor:pointer">×</button></div><div id="mem-total" style="margin-bottom:6px;color:#9fb3d1">Загрузка…</div><div id="mem-list"></div><div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button id="mem-energy" style="background:#22d3ee;border:0;color:#06121a;border-radius:7px;padding:6px 10px;cursor:pointer;font-weight:600"></button><button id="mem-clean" style="background:#ffffff1a;border:1px solid #ffffff33;color:#e8f6ff;border-radius:7px;padding:6px 10px;cursor:pointer">Освободить память</button></div>';
    document.body.appendChild(box); memOverlay = box;
    box.querySelector('[data-close]').addEventListener('click', closeMemoryOverlay);
    const energyBtn = box.querySelector('#mem-energy');
    const syncBtn = () => { const on = !!(state.settings && state.settings.energy && state.settings.energy.enabled); energyBtn.textContent = on ? 'Энергосбережение: вкл' : 'Энергосбережение: выкл'; };
    syncBtn();
    async function refreshMem() {
      try {
        const r = (window.qsdec && typeof window.qsdec.invoke === 'function') ? await window.qsdec.invoke('app:memoryStats') : null;
        if (!memOverlay || !r || !r.ok) return;
        const list = Array.isArray(r.metrics) ? r.metrics.slice().sort((a, b) => (b.memoryMb || 0) - (a.memoryMb || 0)) : [];
        const total = memOverlay.querySelector('#mem-total'); const listEl = memOverlay.querySelector('#mem-list');
        if (total) total.textContent = 'Всего RSS: ' + Number(r.totalMb || 0).toFixed(1) + ' МБ · процессов: ' + list.length;
        if (listEl) listEl.innerHTML = list.map((x) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px solid #ffffff12"><span>' + memEsc((x.type || 'Процесс') + ' · PID ' + x.pid) + '</span><b>' + Number(x.memoryMb || 0).toFixed(1) + ' МБ</b></div>').join('');
      } catch {}
    }
    energyBtn.addEventListener('click', async () => { try { await toggleEnergy(); } catch {} syncBtn(); });
    const cleanBtn = box.querySelector('#mem-clean');
    if (cleanBtn) cleanBtn.addEventListener('click', () => { const n = trimMemoryNow(); cleanBtn.textContent = n ? ('Освобождено вкладок: ' + n) : 'Нечего освобождать'; setTimeout(() => { cleanBtn.textContent = 'Освободить память'; }, 1800); });
    refreshMem(); memTimer = setInterval(refreshMem, 1000);
  }
  function isLowMemoryMode() {
    try { const p = state.settings && state.settings.v10 && state.settings.v10.perf; return !p || p.lowMemory !== false; } catch { return true; }
  }
  function applyMemoryMode() {
    try {
      const low = isLowMemoryMode();
      document.documentElement.classList.toggle('low-memory', low);
      let st = document.getElementById('qsdec-low-memory-style');
      if (low) {
        if (!st) {
          st = document.createElement('style'); st.id = 'qsdec-low-memory-style';
          st.textContent = 'html.low-memory *,html.low-memory *::before,html.low-memory *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;text-shadow:none!important}html.low-memory *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}html.low-memory .modal-card,html.low-memory .sect-card,html.low-memory .card,html.low-memory .modal-backdrop,html.low-memory .ctx-menu,html.low-memory .sidebar,html.low-memory #tabstrip,html.low-memory .toolbar{box-shadow:none!important}html.low-memory .list .row,html.low-memory .dl-row,html.low-memory .hist-row{content-visibility:auto;contain-intrinsic-size:auto 44px}';
          document.head.appendChild(st);
        }
      } else if (st) { st.remove(); }
    } catch {}
  }
  let lastAutoClean = 0;
  let memPressureBusy = false;
  function trimMemoryNow() {
    try {
      const active = state.activeId;
      const allow = new Set((((state.settings.v10 || {}).energy || {}).allowlist || []).map((x) => String(x).toLowerCase()));
      let n = 0;
      for (const tab of state.tabs || []) {
        if (!tab || tab.id === active || tab.isInternal || !tab.webview || tab.suspended || tab.pinned || tab.audible || tab.loading) continue;
        const host = hostOf(tab.url || ''); if (host && (allow.has(host) || allow.has(host.replace(/^www\./, '')))) continue;
        if (suspendTabForEnergy(tab)) n++;
      }
      if (n) { renderTabs(); refreshSidebarTabs(); }
      return n;
    } catch { return 0; }
  }
  async function memoryPressureTick() {
    if (!isLowMemoryMode() || memPressureBusy) return;
    memPressureBusy = true;
    try {
      const r = await invoke('app:memoryStats');
      if (!r || !r.ok) return;
      const perf = (state.settings && state.settings.v10 && state.settings.v10.perf) || {};
      const totalGb = Number(navigator.deviceMemory) || 8;
      const adaptive = perf.adaptiveMemory !== false;
      const scale = adaptive ? (totalGb <= 4 ? 0.65 : totalGb <= 8 ? 0.8 : 1) : 1;
      const limitMb = Math.max(250, Math.round((Number(perf.memoryPressureMb) || 420) * scale));
      const privateLimitMb = Math.max(180, Math.round(280 * scale));
      const over = Number(r.totalMb) >= limitMb || Number(r.totalPrivateMb) >= privateLimitMb;
      if (over && Date.now() - lastAutoClean > 45000) {
        const n = trimMemoryNow();
        if (n) lastAutoClean = Date.now();
      }
    } catch {} finally { memPressureBusy = false; }
  }
  async function toggleEnergy() {
    const cur = !!(state.settings && state.settings.energy && state.settings.energy.enabled);
    try {
      await saveSettings({ energy: { enabled: !cur } });
      toast(t(!cur ? 'enOn' : 'enOff'));
    } catch {}
  }
  function energyTick() {
    enforceWebviewLimit();
    const e = state.settings && state.settings.energy;
    const v = state.settings.v10 || {};
    const perfMin = (v.perf && Number(v.perf.autoSleepMin)) || 0;
    const energyOn = !!(e && e.enabled);
    const lowMem = isLowMemoryMode();
    const baseMin = energyOn ? (Number(e.sleepAfterMin) || 0) : perfMin;
    const min = lowMem ? 3 : baseMin;
    if (!lowMem && ((!energyOn && perfMin <= 0) || min <= 0)) return;
    const allow = new Set(((v.energy && v.energy.allowlist) || []).map((x) => String(x).toLowerCase()));
    const now = Date.now();
    let changed = false; let count = 0;
    for (const tab of state.tabs) {
      if (!tab || tab.id === state.activeId || tab.isInternal || !tab.webview || tab.suspended || tab.audible || tab.pinned) continue;
      const host = hostOf(tab.url || '');
      if (host && (allow.has(host) || allow.has(host.replace(/^www\./, '')))) continue;
      if (now - (tab.lastActiveAt || 0) < min * 60000) continue;
      maybePauseBackgroundMedia(tab);
      tab.suspended = true;
      tab.loading = false;
      tab.heavy = false;
      tab._a11yCssKey = null; tab._a11yCssIds = [];
      const wv = tab.webview; tab.webview = null;
      try { wv.remove(); } catch {}
      changed = true; count++;
    }
    if (changed) {
      renderTabs(); refreshSidebarTabs();
      try {
        const st0 = (v.energy && v.energy.stats) || { suspended: 0, sessions: 0 };
        saveSettings({ v10: { energy: { stats: { suspended: (st0.suspended || 0) + count, sessions: (st0.sessions || 0) + 1 } } } }).catch(() => {});
      } catch {}
    }
  }

  // -----------------------------------------------------------------------
  // QSDEC 0.1.1: QSDEC Panic
  // -----------------------------------------------------------------------
  function panicCleanup() {
    const keep = activeTab();
    for (const tb of [...state.tabs]) {
      if (keep && tb.id === keep.id) continue;
      if (state.find.tabId === tb.id) closeFindBar(false);
      destroyTab(tb);
      const i = state.tabs.indexOf(tb);
      if (i >= 0) state.tabs.splice(i, 1);
    }
    state.recentlyClosed = [];
    state.groups = [];
    if (keep) { keep.groupId = null; state.activeId = keep.id; }
    if (!state.tabs.length) { createTab({ internal: 'newtab', activate: true }); return; }
    renderTabs();
    if (keep) {
      renderToolbar(); updateHttpWarning(); updateErrorOverlay(); updateDocumentTitle();
      if (keep.isInternal) onInternalTabShown(keep);
    }
    renderSidebar();
    scheduleSaveSession();
  }
  async function runPanic() {
    try {
      await invoke('app:panic');
      state.recentlyClosed = [];
      refreshInternalRoute('history');
      renderSidebar();
      toast(t('panicDone'), 'ok');
    } catch (e) {
      toast(t('errorGeneric', { msg: String((e && e.message) || e) }), 'error');
    }
  }
  function openSecurityAudit() {
    const tab = activeWebTab();
    if (!tab) { toast(t('secNoTarget')); return; }
    let wcId = tab.wcId;
    if (!wcId && tab.webview) { try { wcId = tab.webview.getWebContentsId(); tab.wcId = wcId; } catch {} }
    state.securityTarget = { wcId, url: tab.url, blocked: tab.blocked || 0 };
    openInternal('security');
  }

  // -----------------------------------------------------------------------
  // Заметки: сохранение
  // -----------------------------------------------------------------------
  const noteSaveTimers = new Map();
  function noteSaveNow(note) {
    return invoke('notes:save', { ...note }).then((saved) => {
      if (saved) {
        const list = state.notes || (state.notes = []);
        const i = list.findIndex((n) => n.id === saved.id);
        if (i >= 0) Object.assign(list[i], saved); else list.push(saved);
      }
      return saved;
    }).catch((e) => { console.error('note save failed', e); return null; });
  }
  function noteScheduleSave(note) {
    return new Promise((resolve) => {
      const prev = noteSaveTimers.get(note.id);
      if (prev) clearTimeout(prev.timer);
      const timer = setTimeout(async () => {
        noteSaveTimers.delete(note.id);
        resolve(await noteSaveNow(note));
      }, 350);
      noteSaveTimers.set(note.id, { timer });
    });
  }
  function refreshNotesViews() {
    const ae = document.activeElement;
    if (ae && ae.closest && ae.closest('.note-body, .note-title-input, .sb-note-editor')) return;
    refreshInternalRoute('notes');
    refreshSidebarSection('notes');
  }
  function afterWizardFinished() {
    const tab = activeTab();
    if (tab && tab.isInternal && tab.route === 'newtab') renderInternalPage(tab);
  }

  // -----------------------------------------------------------------------
  // Статические иконки и обработчики
  // -----------------------------------------------------------------------
  function bindIcons() {
    const set = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };
    set('#newtab-btn', svg('plus', 18));
    set('#btn-back', svg('back', 19));
    set('#btn-forward', svg('forward', 19));
    set('#btn-reload', svg('reload', 18));
    set('#btn-home', svg('home', 18));
    set('#btn-bookmark', svg('star', 17));
    set('#btn-translate', svg('translate', 17));
    const abBtn = $('#btn-adblock'); if (abBtn && !abBtn.querySelector('svg')) abBtn.insertAdjacentHTML('afterbegin', svg('shield', 18));
    set('#btn-photo-search', svg('camera', 19));
    set('#btn-private', svg('private', 19));
    set('#btn-sidebar', svg('sidebar', 18));
    set('#btn-menu', svg('menu', 18));
    const dl = $('#btn-downloads');
    if (dl && !dl.querySelector('svg')) dl.insertAdjacentHTML('afterbegin', svg('download', 18));
    set('#sidebar-move', svg('move', 15));
    set('#sidebar-close', svg('close', 15));
    set('#find-prev', svg('chevUp', 15));
    set('#find-next', svg('chevDown', 15));
    set('#find-close', svg('close', 14));
  }

  function bindStatic() {
    bindIcons();
    const click = (sel, fn) => { const el = $(sel); if (el) el.addEventListener('click', fn); };
    click('#newtab-btn', () => createTab({ internal: 'newtab', activate: true }));
    click('#btn-back', goBack);
    click('#btn-forward', goForward);
    click('#btn-reload', reloadActive);
    click('#btn-home', goHome);
    click('#btn-bookmark', () => { toggleBookmarkActive(); });
    click('#btn-translate', () => { if (window.QSDECLazy) QSDECLazy.run('v17', 'toggleTranslateActive'); });
    click('#btn-photo-search', async () => {
      const eng = String((state.settings && state.settings.search && state.settings.search.engine) || 'duckduckgo').toLowerCase();
      if (eng !== 'yandex' && eng !== 'google') {
        toast(state.lang === 'en' ? 'Photo search is available for Yandex and Google in settings.' : 'Поиск по фото доступен для Яндекса и Google. Выберите поисковик в настройках.', 'error');
        return;
      }
      const ask = window.PA && typeof window.PA.confirmModal === 'function'
        ? await window.PA.confirmModal({ title: state.lang === 'en' ? 'Photo search' : 'Поиск по фото', text: state.lang === 'en' ? 'The selected image will be uploaded to the third-party search service for image search. Continue?' : 'Выбранное изображение будет отправлено стороннему поисковому сервису для поиска по картинке. Продолжить?', okLabel: state.lang === 'en' ? 'Continue' : 'Продолжить', danger: true })
        : true;
      if (!ask) return;
      const r = await invoke('photo:search');
      if (r && r.canceled) return;
      if (r && r.ok && r.url) {
        openUrlNewTab(r.url);
        if (r.fallback) toast(state.lang === 'en' ? 'Could not upload photo — opened image search' : 'Не удалось отправить фото — открыт поиск по картинке', 'error');
      } else {
        toast((r && r.error) || (state.lang === 'en' ? 'Photo search failed' : 'Ошибка поиска по фото'), 'error');
      }
    });
    click('#btn-downloads', () => openInternal('downloads'));
    click('#btn-private', () => invoke('app:newPrivate'));
    click('#btn-sidebar', () => {
      const tab = activeTab(); if (!tab) return;
      const st = sidebarStateFor(tab);
      tab.sbMode = st.mode === 'rail' ? 'open' : (st.visible ? 'closed' : 'open');
      renderSidebar(); renderToolbar();
    });
    click('#btn-menu', showMainMenu);
    click('#sidebar-close', () => { collapseSidebarPanel(); });
    click('#sidebar-move', toggleSidebarSide);
    const onOutsidePointer = (e) => {
      const t = e.target;
      const el = t && t.nodeType === 1 ? t : null;
      if (el && (el.closest('#sidebar') || el.closest('#btn-sidebar'))) return;
      collapseSidebarPanel();
    };
    document.addEventListener('pointerdown', onOutsidePointer, true);
    document.addEventListener('focusin', (e) => {
      const t = e.target;
      if (t && t.tagName === 'WEBVIEW') collapseSidebarPanel();
    }, true);
    click('#http-warning-ok', () => { const tab = activeTab(); if (tab) { tab.httpDismissed = true; updateHttpWarning(); } });
    click('#zoom-indicator', () => { const tab = activeWebTab(); if (tab) applyZoomToTab(tab, 1, true); });
    click('#find-close', () => closeFindBar(true));
    click('#find-prev', () => doFind(false, true));
    click('#find-next', () => doFind(true, true));

    const rail = $('#sidebar-rail');
    if (rail) rail.addEventListener('click', async (e) => {
      const b = e.target.closest('.rail-btn'); if (!b) return;
      const tab = activeTab(); if (!tab) return;
      const sec = b.dataset.sec;
      const sections = sidebarSections();
      const activeSec = sections.some((s) => s.id === state.settings.sidebar.section) ? state.settings.sidebar.section : sections[0].id;
      const stNow = sidebarStateFor(tab);
      const curCollapsed = sbSectionState(activeSec).collapsed === true;
      const modeNow = (stNow.mode === 'open' && !curCollapsed) ? 'open' : 'rail';
      if (sec === activeSec) {
        tab.sbMode = modeNow === 'open' ? 'rail' : 'open';
        await saveSbSectionState(sec, { collapsed: tab.sbMode === 'rail' }).catch(() => {});
        renderSidebar();
        return;
      }
      tab.sbMode = 'open';
      await saveSbSectionState(sec, { collapsed: false }).catch(() => {});
      saveSettings({ sidebar: { section: sec } }).catch(() => {});
    });

    const addr = $('#address-input');
    if (addr) {
      addr.addEventListener('focus', () => { addr.select(); if (addr.value.trim()) updateSuggestions(addr.value); });
      addr.addEventListener('input', () => updateSuggestions(addr.value));
      addr.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); if (state.suggItems.length) { state.suggIndex = (state.suggIndex + 1) % state.suggItems.length; renderSuggestions(); } }
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (state.suggItems.length) { state.suggIndex = state.suggIndex <= 0 ? state.suggItems.length - 1 : state.suggIndex - 1; renderSuggestions(); } }
        else if (e.key === 'Enter') { e.preventDefault(); if (state.suggIndex >= 0 && state.suggItems[state.suggIndex]) executeSuggestion(state.suggItems[state.suggIndex]); else submitAddress(addr.value); }
        else if (e.key === 'Escape') { hideSuggestions(); addr.value = currentUrlValue(); addr.blur(); }
        else if (e.key === 'Tab' && state.suggItems.length) { e.preventDefault(); const it = state.suggItems[Math.max(0, state.suggIndex)]; if (it) { if (it.type === 'search') addr.value = it.q; else if (it.url) addr.value = it.url; } }
      });
      addr.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== addr) hideSuggestions(); }, 120); });
    }

    const fi = $('#find-input');
    if (fi) {
      fi.addEventListener('input', () => { state.find.query = fi.value; doFind(true, false); });
      fi.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); doFind(!e.shiftKey, true); }
        else if (e.key === 'Escape') { e.preventDefault(); closeFindBar(true); }
      });
    }

    const ts = $('#tabstrip');
    if (ts) {
      ts.addEventListener('dblclick', (e) => { if (e.target === ts || e.target.id === 'tabs') createTab({ internal: 'newtab', activate: true }); });
      ts.addEventListener('wheel', (e) => { const host = $('#tabs'); if (host) host.scrollLeft += e.deltaY; }, { passive: true });
    }
    const bar = $('#bookmarks-bar');
    if (bar) bar.addEventListener('wheel', (e) => { bar.scrollLeft += e.deltaY; }, { passive: true });

    document.addEventListener('mousedown', (e) => {
      const insideMenu = e.target.closest && e.target.closest('.ctx-menu');
      const insideOwner = state.ctxOwnerEl && state.ctxOwnerEl.contains && state.ctxOwnerEl.contains(e.target);
      if (state.ctxEls.length && !insideMenu && !insideOwner) closeCtx();
    }, true);
    window.addEventListener('blur', () => closeCtx());
    document.addEventListener('keydown', onGlobalKeydown, true);
    document.addEventListener('error', (e) => {
      const img = e.target;
      if (img && img.tagName === 'IMG' && img.classList && img.classList.contains('favicon-img')) {
        const sp = document.createElement('span');
        sp.className = 'favicon-letter';
        sp.style.background = img.dataset.fbc || '#666';
        sp.textContent = img.dataset.fb || '•';
        if (img.parentElement) img.replaceWith(sp);
      }
    }, true);
  }

  function bindIpc() {
    P.on('command', (cmd) => handleCommand(cmd));
    P.on('open-new-tab', (d) => { if (d && d.url) openUrlNewTab(d.url, { activate: !d.background }); });
    P.on('downloads:open-epub', (d) => {
      try { if (d && d.path) { if (window.QSDECLazy && typeof QSDECLazy.run === 'function') QSDECLazy.run('v12media', 'openEpubFile', String(d.path)); else if (window.V12 && typeof window.V12.openEpubFile === 'function') window.V12.openEpubFile(String(d.path)); } } catch {}
    });
    P.on('settings:changed', (s) => applySettings(s, { external: true }));
    P.on('bookmarks:changed', (list) => { state.bookmarks = Array.isArray(list) ? list : []; afterBookmarksChanged(); });
    P.on('notes:changed', (notes) => { state.notes = Array.isArray(notes) ? notes : []; refreshNotesViews(); });
    P.on('downloads:update', (list) => {
      state.downloads = Array.isArray(list) ? list : [];
      updateDownloadsBadge();
      const ae = document.activeElement;
      if (ae && ae.id === 'dl-q') return;
      refreshInternalRoute('downloads');
    });
    P.on('adblock:blocked', (d) => {
      if (!d) return;
      const tab = state.tabs.find((x) => x.wcId === d.wcId);
      if (tab) tab.blocked = (tab.blocked || 0) + 1;
      try { if (window.PF3 && PF3.pushBlockLog) PF3.pushBlockLog(d); } catch {}
      if (tab && isActive(tab)) renderToolbar();
    });
    P.on('adblock:status', (st) => {
      state.adblockStatus = st || {};
      const tab = activeTab();
      if (tab && tab.isInternal && tab.route === 'settings' && tab.pageState.section === 'adblock') renderInternalPage(tab);
    });
    P.on('wc-audio', (d) => {
      if (!d) return;
      const tab = state.tabs.find((x) => x.wcId === d.wcId);
      if (tab) { tab.audible = !!d.audible; renderTabs(); }
    });
    P.on('citations:changed', (list) => {
      state.citations = Array.isArray(list) ? list : [];
      refreshInternalRoute('citations');
    });
    P.on('qsdec:add-citation', (d) => { if (d) addCitation(d); });
    P.on('toast', (m) => { if (m) toast(String(m)); });
    P.on('clipboard:cleared', () => { toast(Lm2('Буфер очищен', 'Clipboard cleared')); });
  }

  function clockTick() {
    const now = new Date();
    for (const el of $$('.nt-time')) el.textContent = fmtTime(now);
    const sec = pad2(now.getSeconds());
    for (const el of $$('.nsv-sec')) el.textContent = ':' + sec;
    const dayPct = ((now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400) * 100;
    for (const el of $$('.nsv-day-fill')) el.style.width = dayPct.toFixed(2) + '%';
    for (const el of $$('.nsv-day-pct')) el.textContent = Math.floor(dayPct) + '%';
    for (const el of $$('.nsv-clock')) el.style.setProperty('--day-progress', dayPct.toFixed(2));
  }

  let uiSchedulerStarted = false;
  let lastClockRun = 0, lastMediaRun = 0, lastMemRun = 0, lastMetricsRun = 0, lastEnergyRun = 0;
  async function collectTabMetrics() {
    const v10s = state.settings.v10 || {};
    const hlOn = !(v10s.tabs && v10s.tabs.highlightHeavy === false);
    const lim = state.settings && state.settings.tabLimits;
    const limOn = !!(lim && lim.enabled);
    if (!hlOn && !limOn) return;
    let changed = false;
    for (const tab of state.tabs) {
      if (!tab || tab.isInternal || !tab.webview || tab.wcId == null) continue;
      try {
        const m = await invoke('tab:metrics', { wcId: tab.wcId });
        if (!m || !m.ok) continue;
        tab.metrics = { cpu: Number(m.cpu) || 0, ram: Number(m.memoryMB) || 0 };
        const heavyNow = limOn
          ? ((tab.metrics.cpu > (lim.cpuPct || 70)) || (tab.metrics.ram > (lim.ramMb || 700)))
          : (tab.metrics.cpu > 60 || tab.metrics.ram > 500);
        const was = !!tab.heavy;
        tab.heavy = hlOn ? heavyNow : false;
        if (was !== tab.heavy) changed = true;
        if (limOn && heavyNow && (!tab._limitWarnAt || Date.now() - tab._limitWarnAt >= 60000)) {
          tab._limitWarnAt = Date.now();
          const ok = await confirmModal({ title: Lm2('Вкладка использует много ресурсов', 'Tab uses a lot of resources'), text: (pageTitleOf(tab) || tab.url) + ' — CPU ' + m.cpu + '%, RAM ' + m.memoryMB + ' МБ. ' + Lm2('Приостановить вкладку?', 'Suspend this tab?'), okLabel: Lm2('Приостановить', 'Suspend') });
          if (ok) suspendTab(tab);
        }
      } catch {}
    }
    if (changed) renderTabs();
  }
  function startUiScheduler() {
    if (uiSchedulerStarted) return;
    uiSchedulerStarted = true;
    setInterval(() => {
      const now = Date.now();
      const hidden = document.hidden || document.visibilityState === 'hidden';
      if (!hidden) {
        if (now - lastClockRun >= 1000) { lastClockRun = now; try { clockTick(); } catch {} }
        if (now - lastMediaRun >= 1500) { lastMediaRun = now; try { if (window.PF && window.PF.tickMedia) window.PF.tickMedia(); } catch {} }
        if (now - lastMemRun >= 30000) { lastMemRun = now; try { memoryPressureTick(); } catch {} }
        if (now - lastMetricsRun >= 30000) { lastMetricsRun = now; try { collectTabMetrics(); } catch {} }
      }
      if (now - lastEnergyRun >= 60000) { lastEnergyRun = now; try { energyTick(); } catch {} }
    }, 1000);
  }

  async function init() {
    bindStatic();
    bindIpc();
    initSidebarResize();
    const boot = await invoke('app:bootstrap');
    state.settings = boot.settings;
    updatePhotoSearchButton();
    state.bookmarks = boot.bookmarks || [];
    state.notes = boot.notes || [];
    state.downloads = boot.downloads || [];
    state.groups = boot.groups || [];
    state.recentlyClosed = boot.closed || [];
    state.locale = boot.locale || 'ru';
    state.adblockStatus = boot.adblock || {};
    state.citations = Array.isArray(boot.citations) ? boot.citations : [];
    if (!Array.isArray(state.compareSel)) state.compareSel = [];
    try { state.workspaces = await invoke('workspaces:list'); } catch { state.workspaces = []; }
    state.downloadsDir = boot.downloadsDir || '';
    state.shared = {
      profileDir: boot.profileDir, version: boot.appVersion, downloadsDir: boot.downloadsDir,
      systemDownloadsDir: boot.systemDownloadsDir || boot.downloadsDir || '', locale: boot.locale,
      videoSaveDir: boot.videoSaveDir || '', videoSaveDefault: boot.videoSaveDefault || boot.videoSaveDir || '',
    };
    if (state.isPrivate) {
      document.body.classList.add('private');
      const pb = $('#private-badge'); if (pb) pb.classList.remove('hidden');
    }
    state.lang = effectiveLang();
    applyTheme();
    applyLanguage();
    applyLayout();
    try { if (window.QSDECFonts) await window.QSDECFonts.load(); } catch {}
    restoreSession(boot.session);
    if (boot.startUrl && /^https?:\/\//i.test(boot.startUrl)) createTab({ url: boot.startUrl, activate: true });
    try { if (v17NeedsBoot()) QSDECLazy.run('v17', 'boot'); } catch {}
    if (!state.isPrivate && state.settings.firstRunDone === false && window.Pages && window.Pages.openWizard) window.Pages.openWizard();
    updateDownloadsBadge();
    const mpT = $('#mp-toggle'); if (mpT) mpT.addEventListener('click', () => window.PF && window.PF.mediaControl('toggle'));
    const mpP = $('#mp-prev'); if (mpP) mpP.addEventListener('click', () => window.PF && window.PF.mediaControl('prev'));
    const mpN = $('#mp-next'); if (mpN) mpN.addEventListener('click', () => window.PF && window.PF.mediaControl('next'));
    const syncVisibility = (hiddenNow) => {
      const hidden = hiddenNow === undefined ? document.hidden : hiddenNow;
      if (document.body) document.body.classList.toggle('app-hidden', hidden);
    };
    document.addEventListener('visibilitychange', () => {
      const hidden = document.hidden;
      syncVisibility(hidden);
      if (hidden) {
        try { trimMemoryNow(); } catch {}
        try { enforceWebviewLimit(); } catch {}
      } else {
        try { clockTick(); } catch {}
        lastClockRun = 0; lastMediaRun = 0;
      }
    });
    syncVisibility(false);
    window.addEventListener('blur', () => {
      setTimeout(() => { if (!document.hasFocus() && !document.hidden) { try { trimMemoryNow(); } catch {} } }, 1200);
    });
    try { if (window.PF && window.PF.loadAiHistory) window.PF.loadAiHistory(); } catch {}
    try { if (window.PF2 && window.PF2.init) window.PF2.init(); } catch {}
    try { if (window.PF3 && window.PF3.init) window.PF3.init(); } catch {}
    startUiScheduler();
  }

  Object.assign(window.PA, {
    applyLanguage, applyLayout, applySettings, saveSettings, applyHotkeys,
    openInternal, openUrlNewTab, navigateActiveTab, refreshSidebar, refreshInternalRoute, refreshAllInternalPages,
    afterBookmarksChanged, noteSaveNow, noteScheduleSave, activeWebTab,
    rerenderSettings: rerenderActiveSettings, afterWizardFinished,
    showCtxMenu, closeCtxMenu: closeCtx, previewThemeColor, copyText, openAccessibilityPanel, runPanic, playSound,
    openSecurityAudit, showQrModal, switchEngine, openQuickLink, openWorkspace, applySidebarPreset,
    selectTab, suspendTab, wakeSuspendedTabs, renderTabs, renderSidebar, renderToolbar, sidebarSections,
    closeTab, createTab, activeTab, renderInternalPage,
  });

  init().catch((e) => console.error('QSDEC init failed', e));
})();
