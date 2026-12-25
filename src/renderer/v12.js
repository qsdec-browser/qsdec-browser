/* QSDEC Browser 1.2.0 — ядро: конструктор стартовой, поиск по вкладкам, автогруппировка, приватность, календарь, канбан */
'use strict';
(function () {
  const A = () => window.PA;
  const L = (ru, en) => ((window.PA && PA.state && PA.state.lang === 'en') ? en : ru);
  const esc = (s) => PA.esc(s == null ? '' : s);
  const svg = (n, s) => PA.svg(n, s || 16);
  const S = () => ((window.PA && PA.state && PA.state.settings) || {});
  const V12S = () => (S().v12 || {});
  const inv = (c, ...a) => PA.invoke(c, ...a);
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const V11 = window.V11 || {};
  const V12 = window.V12 || (window.V12 = {});
  const modal = (h, o) => V11.modal(h, o);
  const head = (t) => V11.head(t);
  const toast = (m, k, t) => { try { PA.toast(m, k || 'info', t || 4000); } catch {} };
  const save = (patch) => PA.saveSettings({ v12: patch }).then((st) => {
    try { const at = PA.activeTab ? PA.activeTab() : null; if (at && at.isInternal && at.route === 'newtab') PA.refreshInternalRoute('newtab'); } catch {}
    return st;
  });
  function nest(path, val) { const ks = String(path).split('.'); const root = {}; let cur = root; for (let i = 0; i < ks.length - 1; i++) { cur[ks[i]] = {}; cur = cur[ks[i]]; } cur[ks[ks.length - 1]] = val; return root; }
  function uid() { return 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // ================= Конструктор стартовой =================
  const WIDGETS = [['clock', 'Часы', 'Clock'], ['greeting', 'Приветствие', 'Greeting'], ['search', 'Поисковая строка', 'Search bar'], ['widgets', 'Виджеты NSV', 'NSV widgets'], ['links', 'Быстрые ссылки', 'Quick links'], ['weather', 'Погода', 'Weather'], ['footer', 'Чип поисковика', 'Search engine chip']];
  const defaultWidgets = () => WIDGETS.map(([id]) => ({ id, visible: true }));
  let arranging = false;
  function arrangeStart(el) {
    try {
      const root = el && el.querySelector ? el.querySelector('.nt-page') : null; if (!root) return;
      if (S().v13 && S().v13.homeLayout) {
        if (window.V13 && typeof window.V13.applyHomeLayout === 'function') window.V13.applyHomeLayout(root);
        return;
      }
      const inner = root.querySelector('.nt-inner'); if (!inner) return;
      const cfg = ((V12S().start || {}).widgets) || defaultWidgets();
      const map = { clock: '.nt-clock', greeting: '.nt-greeting', search: '.nt-search', widgets: '.nsv-widgets', links: '.nt-links' };
      arranging = true;
      for (const w of cfg) {
        if (!w || !w.id) continue;
        if (map[w.id]) { const node = inner.querySelector(map[w.id]); if (!node) continue; node.style.display = w.visible === false ? 'none' : ''; inner.appendChild(node); }
        else if (w.id === 'weather') { const node = root.querySelector('#nt-weather'); if (node) node.style.display = w.visible === false ? 'none' : ''; }
        else if (w.id === 'footer') { const node = root.querySelector('.nt-footer'); if (node) node.style.display = w.visible === false ? 'none' : ''; }
      }
    } catch (e) { console.error('v12 arrangeStart', e); } finally { arranging = false; }
  }
  V12.arrangeStart = arrangeStart;
  try {
    if (window.Pages && Pages.renderNewTab) {
      const rnt = Pages.renderNewTab;
      Pages.renderNewTab = async function (el, tab) { const r = await rnt.call(Pages, el, tab); try { arrangeStart(el); } catch {} return r; };
    }
  } catch (e) { console.error('v12 wrap newtab', e); }
  V12.filterSidebar = function (list) {
    try { const cal = (V12S().work || {}).calendar || {}; if (cal.enabled === false) return list.filter((s) => s.id !== 'calendar'); } catch {}
    return list;
  };

  // ================= Поиск по тексту вкладок =================
  function hostOf(u) { try { return PA.hostOf(u); } catch { return ''; } }
  async function getTabText(tab) {
    if (!V12._ttCache) V12._ttCache = new Map();
    const cur = V12._ttCache.get(tab.id);
    if (cur && cur.url === tab.url && Date.now() - cur.ts < 15000) return cur.text;
    let text = ''; try { text = String(await tab.webview.executeJavaScript('(document.body && document.body.innerText || "").slice(0,120000)', true) || ''); } catch {}
    V12._ttCache.set(tab.id, { url: tab.url, ts: Date.now(), text }); return text;
  }
  async function searchTabsText(query) {
    const qv = String(query || '').trim().toLowerCase(); if (qv.length < 2) return [];
    const tabs = (PA.state.tabs || []).filter((t) => t && !t.isInternal && t.webview && /^https?:/i.test(t.url || '')).slice(0, 16);
    const out = [];
    for (const tab of tabs) {
      const text = await getTabText(tab); const low = text.toLowerCase(); const ix = low.indexOf(qv); if (ix < 0) continue;
      const sn = text.slice(Math.max(0, ix - 70), ix + qv.length + 90).replace(/\s+/g, ' ').trim();
      out.push({ tabId: tab.id, title: tab.title || hostOf(tab.url), url: tab.url, snippet: (ix > 70 ? '… ' : '') + sn + (ix + qv.length + 90 < text.length ? ' …' : '') });
      if (out.length >= 8) break;
    }
    return out;
  }
  V12.openTabTextSearch = function (initial) {
    if ((V12S().tabs || {}).textSearch === false) { toast(L('Поиск по тексту вкладок выключен в настройках (Поиск)', 'Tab text search is disabled in Settings (Search)')); return; }
    const m = modal(head(L('Поиск по тексту открытых вкладок', 'Search text inside open tabs')) + '<div class="v11-form"><div style="display:flex;gap:8px"><input class="input" id="v12-tt-q" placeholder="' + esc(L('Слова для поиска…', 'Words to search…')) + '" value="' + esc(initial || '') + '" style="flex:1"><button class="btn primary" id="v12-tt-go">' + esc(L('Найти', 'Search')) + '</button></div><div class="set-hint">' + esc(L('Ищет по видимому тексту всех открытых веб-вкладок. Можно также набирать в адресной строке: in:tabs слово', 'Searches visible text of all open web tabs. Also works in the address bar: in:tabs word')) + '</div><div class="v11-list" id="v12-tt-res"></div></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const inp = q('#v12-tt-q', m.card); const box = q('#v12-tt-res', m.card);
    const run = async () => {
      const val = inp.value.trim(); if (val.length < 2) { box.innerHTML = '<div class="small muted">' + esc(L('Введите минимум 2 символа', 'Enter at least 2 characters')) + '</div>'; return; }
      box.innerHTML = '<div class="small muted">' + esc(L('Ищу по открытым вкладкам…', 'Searching open tabs…')) + '</div>';
      const res = await searchTabsText(val);
      box.innerHTML = res.length ? res.map((r) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(r.title) + '</div><div class="v11-row-sub">' + esc(r.url) + '</div><div class="v11-row-text" style="margin-top:4px">' + esc(r.snippet) + '</div></div><button class="btn small-btn" data-v12tt="' + esc(r.tabId) + '">' + esc(L('Перейти', 'Go')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('В открытых вкладках ничего не найдено', 'Nothing found in open tabs')) + '</div>';
      qa('[data-v12tt]', box).forEach((b) => b.addEventListener('click', () => { const qq = inp.value.trim(); m.close(); try { if (PA.v13JumpToWord) PA.v13JumpToWord(b.dataset.v12tt, qq); else PA.selectTab(b.dataset.v12tt); } catch {} }));
    };
    q('#v12-tt-go', m.card).addEventListener('click', run);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    if (initial && String(initial).trim().length >= 2) setTimeout(run, 80); else setTimeout(() => { try { inp.focus(); } catch {} }, 60);
  };
  try {
    if (V11 && typeof V11.onSuggest === 'function') {
      const so = V11.onSuggest;
      V11.onSuggest = async function (ctx) {
        try { await so(ctx); } catch {}
        try {
          if ((V12S().tabs || {}).textSearch === false) return;
          const raw = String((ctx && ctx.query) || '').trim(); const mm = raw.match(/^in:tabs\s+(.+)$/i); if (!mm) return;
          const res = await searchTabsText(mm[1]); const items = ctx.items || [];
          for (const r of res) { if (items.length >= 15) break; items.push({ v11: true, icon: 'search', title: r.title, sub: r.snippet, tag: L('вкладка', 'tab'), action: () => { try { if (PA.v13JumpToWord) PA.v13JumpToWord(r.tabId, mm[1].trim()); else PA.selectTab(r.tabId); } catch {} } }); }
        } catch {}
      };
    }
    if (V11 && typeof V11.transformQuery === 'function') {
      const tq = V11.transformQuery;
      V11.transformQuery = async function (raw) {
        try {
          const s = String(raw || '').trim(); const mm = s.match(/^in:tabs\s+(.+)$/i);
          if (mm && (V12S().tabs || {}).textSearch !== false) { V12.openTabTextSearch(mm[1].trim()); return '__handled__'; }
        } catch {}
        return tq ? await tq(raw) : raw;
      };
    }
  } catch (e) { console.error('v12 wrap omni', e); }

  // ================= Автогруппировка вкладок =================
  const GROUP_COLORS = ['#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#64748b'];
  function groupHostOf(url) { try { const h = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); const p = h.split('.'); return p.length > 2 ? p.slice(-2).join('.') : h; } catch { return ''; } }
  let grouping = false;
  function autoGroupRun(force) {
    try {
      const st = PA.state; if (!st || !st.settings) return null;
      if (!force && !((V12S().tabs || {}).autoGroup)) return null;
      if (grouping) return null; grouping = true;
      st.groups = Array.isArray(st.groups) ? st.groups : [];
      const tabs = (st.tabs || []).filter((t) => t && !t.isInternal && /^https?:/i.test(t.url || ''));
      const byHost = new Map();
      for (const t of tabs) { const h = groupHostOf(t.url); if (!h || h.indexOf('.') < 0) continue; if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push(t); }
      let changed = false, created = 0, grouped = 0;
      for (const [h, arr] of byHost) {
        if (arr.length < 2) continue;
        let g = st.groups.find((x) => x && x._auto && x.name === h);
        if (!g) {
          const manual = st.groups.find((x) => x && !x._auto && x.name === h);
          g = manual || { id: 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: h, color: GROUP_COLORS[Math.abs(Number(PA.hashStr ? PA.hashStr(h) : h.length) || 0) % GROUP_COLORS.length], _auto: true };
          if (!manual) { st.groups.push(g); created++; changed = true; }
        }
        for (const t of arr) {
          if (t.groupId && t.groupId !== g.id) { const og = st.groups.find((x) => x.id === t.groupId); if (!(og && og._auto)) continue; }
          if (t.groupId !== g.id) { t.groupId = g.id; grouped++; changed = true; }
        }
      }
      st.groups = st.groups.filter((g) => { if (!g || !g._auto) return true; const used = (st.tabs || []).some((t) => t.groupId === g.id); if (!used) { changed = true; return false; } return true; });
      if (changed) { try { PA.renderTabs(); } catch {} }
      return { created, grouped };
    } catch (e) { console.error('v12 autogroup', e); return null; } finally { grouping = false; }
  }
  V12.autoGroupRun = autoGroupRun;

  // ================= Антифишинг и PIN-блокировка сайтов =================
  function isScheduleActive(from, to) { if (!from || !to) return true; const n = new Date(); const hm = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); return from <= to ? (hm >= from && hm <= to) : (hm >= from || hm <= to); }
  function hideSiteBlock() { const el = document.getElementById('v12-siteblock'); if (el) el.remove(); }
  function hidePhish() { const el = document.getElementById('v12-phish-bar'); if (el) el.remove(); }
  function showSiteBlock(host) {
    const cur = document.getElementById('v12-siteblock'); if (cur && cur.dataset.host === host) return;
    hideSiteBlock(); const vp = document.getElementById('viewport'); if (!vp) return;
    try { if (getComputedStyle(vp).position === 'static') vp.style.position = 'relative'; } catch {}
    const d = document.createElement('div'); d.id = 'v12-siteblock'; d.dataset.host = host; d.className = 'v12-siteblock';
    d.innerHTML = '<div class="v12-block-card">' + svg('lock', 30) + '<div class="v12-block-title">' + esc(L('Сайт заблокирован', 'Site blocked')) + '</div><div class="small muted">' + esc(host) + '</div><div class="set-hint">' + esc(L('Введите PIN, чтобы открыть этот сайт', 'Enter PIN to open this site')) + '</div><input class="input" type="password" inputmode="numeric" id="v12-block-pin" placeholder="PIN" autocomplete="off"><div class="v12-err small"></div><button class="btn primary" id="v12-block-go">' + esc(L('Открыть', 'Unlock')) + '</button><button class="btn" id="v12-block-home">' + esc(L('На стартовую', 'Go to start page')) + '</button></div>';
    vp.appendChild(d);
    const inp = q('#v12-block-pin', d); const err = q('.v12-err', d);
    const go = async () => {
      const sb = ((V12S().privacy || {}).siteBlock) || {}; const h = await inv('v12:hashPin', { pin: inp.value });
      if (h && sb.pinHash && h === sb.pinHash) { if (!V12.unlockedSites) V12.unlockedSites = new Map(); V12.unlockedSites.set(host, Date.now() + 30 * 60000); d.remove(); toast(L('Доступ разрешён на 30 минут', 'Access granted for 30 minutes'), 'ok'); }
      else { err.textContent = L('Неверный PIN', 'Wrong PIN'); inp.value = ''; try { inp.focus(); } catch {} }
    };
    q('#v12-block-go', d).addEventListener('click', go);
    q('#v12-block-home', d).addEventListener('click', () => { d.remove(); try { PA.openInternal('newtab'); } catch {} });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    setTimeout(() => { try { inp.focus(); } catch {} }, 80);
  }
  function showPhish(res, key) {
    let el = document.getElementById('v12-phish-bar'); if (el && el.dataset.key === key) return;
    hidePhish(); const vp = document.getElementById('viewport'); if (!vp) return;
    try { if (getComputedStyle(vp).position === 'static') vp.style.position = 'relative'; } catch {}
    el = document.createElement('div'); el.id = 'v12-phish-bar'; el.dataset.key = key; el.className = 'v12-phish-bar';
    el.innerHTML = '<span class="v12-phish-ic">⚠</span><div class="v12-phish-text"><b>' + esc(L('Возможный фишинг', 'Possible phishing')) + '.</b> ' + esc(res.message || L('Подозрительный домен', 'Suspicious domain')) + '</div><button class="btn small-btn" id="v12-phish-back">' + esc(L('Назад', 'Back')) + '</button><button class="btn small-btn" id="v12-phish-ok">' + esc(L('Понятно', 'Dismiss')) + '</button>';
    vp.appendChild(el);
    q('#v12-phish-back', el).addEventListener('click', () => { const tab = PA.activeWebTab ? PA.activeWebTab() : null; try { if (tab && tab.webview && tab.webview.canGoBack && tab.webview.canGoBack()) tab.webview.goBack(); else PA.openInternal('newtab'); } catch {} el.remove(); });
    q('#v12-phish-ok', el).addEventListener('click', () => { if (!V12.phishDismissed) V12.phishDismissed = new Set(); V12.phishDismissed.add(key); el.remove(); });
  }
  let reconcileSeq = 0;
  async function reconcileActive() {
    const seq = ++reconcileSeq;
    try {
      const at = PA.activeTab ? PA.activeTab() : null;
      const tab = (at && !at.isInternal && at.webview && /^https?:/i.test(at.url || '')) ? at : null;
      if (!tab) { hideSiteBlock(); hidePhish(); return; }
      const host = hostOf(tab.url).toLowerCase().replace(/^www\./, '');
      const cfg = (V12S().privacy || {}); const sb = cfg.siteBlock || {};
      let blocked = false;
      if (sb.enabled && sb.pinHash && Array.isArray(sb.sites) && sb.sites.length && host && isScheduleActive(sb.from, sb.to)) {
        const hit = sb.sites.some((s) => host === s || host.endsWith('.' + s)); const unl = V12.unlockedSites && (V12.unlockedSites.get(host) || 0) > Date.now(); if (hit && !unl) blocked = true;
      }
      if (blocked) { hidePhish(); showSiteBlock(host); return; }
      hideSiteBlock();
      if (cfg.phishing === false || !host) { hidePhish(); return; }
      if (!V12.phishCache) V12.phishCache = new Map();
      let c = V12.phishCache.get(host);
      if (!c || Date.now() - c.ts > 3600000) { const res = await inv('v12:phishingCheck', { host }); c = { ts: Date.now(), res }; V12.phishCache.set(host, c); if (seq !== reconcileSeq) return; }
      const key = host + '|' + tab.url;
      if (c.res && c.res.ok && c.res.risk && !(V12.phishDismissed && V12.phishDismissed.has(key))) showPhish(c.res, key); else hidePhish();
    } catch (e) {}
  }
  V12.onNavigated = function (tab) { try { if (tab && PA.activeTab && PA.activeTab().id === tab.id) setTimeout(reconcileActive, 80); } catch {} };

  // ================= Календарь =================
  function todayStr(d) { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function calBase() { const c = ((V12S().work || {}).calendar || {}); return { enabled: c.enabled !== false, events: Array.isArray(c.events) ? c.events : [], ics: Array.isArray(c.ics) ? c.ics : [] }; }
  function allCalEvents() {
    const c = calBase(); const out = c.events.map((e) => Object.assign({ own: true }, e));
    for (const sub of c.ics) { const ce = V12.icsCache && V12.icsCache[sub.id]; if (ce && Array.isArray(ce.events)) for (const ev of ce.events) out.push(Object.assign({}, ev, { own: false, sub: sub.name })); }
    return out;
  }
  function ensureIcsFetch() {
    const c = calBase(); if (!V12.icsCache) V12.icsCache = {};
    for (const sub of c.ics) {
      const cur = V12.icsCache[sub.id]; if (cur && (cur.loading || (cur.ts && Date.now() - cur.ts < 1800000))) continue;
      V12.icsCache[sub.id] = { ts: Date.now(), events: (cur && cur.events) || [], loading: true };
      inv('v12:fetchIcs', { url: sub.url }).then((r) => {
        V12.icsCache[sub.id] = { ts: Date.now(), events: (r && r.events) || [], loading: false, error: r && !r.ok ? r.error : '' };
        try { if (S().sidebar && S().sidebar.section === 'calendar') PA.refreshSidebar(); } catch {}
      }).catch(() => { V12.icsCache[sub.id] = { ts: Date.now(), events: [], loading: false }; });
    }
  }
  V12.renderSidebarCalendar = function (body) {
    try {
      const c = calBase(); if (!c.enabled) { body.innerHTML = '<div class="sb-empty">' + esc(L('Календарь выключен в настройках: Инструменты → Календарь и встречи', 'Calendar is disabled in Settings: Tools → Calendar')) + '</div>'; return; }
      ensureIcsFetch();
      const evs = allCalEvents(); const byDay = new Map();
      for (const e of evs) { if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push(e); }
      for (const arr of byDay.values()) arr.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
      if (!V12.calMonth) { const n = new Date(); V12.calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
      const month = V12.calMonth; const y = month.getFullYear(), mo = month.getMonth(); const sel = V12.calSel || todayStr();
      const first = new Date(y, mo, 1); const startDow = (first.getDay() + 6) % 7; const days = new Date(y, mo + 1, 0).getDate();
      const monthTitle = first.toLocaleDateString(PA.state.lang === 'en' ? 'en-GB' : 'ru-RU', { month: 'long', year: 'numeric' });
      let cells = ''; for (let i = 0; i < startDow; i++) cells += '<div class="v12-cal-c empty"></div>';
      for (let d = 1; d <= days; d++) { const key = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'); const n = (byDay.get(key) || []).length; cells += '<button class="v12-cal-c' + (key === todayStr() ? ' today' : '') + (key === sel ? ' sel' : '') + (n ? ' has' : '') + '" data-v12calday="' + key + '">' + d + (n ? '<i></i>' : '') + '</button>'; }
      const loading = c.ics.some((s) => V12.icsCache[s.id] && V12.icsCache[s.id].loading);
      const dayEvs = byDay.get(sel) || [];
      const list = dayEvs.length ? dayEvs.map((e) => '<div class="v12-cal-ev"><div class="v12-cal-ev-t">' + (e.time ? esc(e.time) + ' · ' : '') + esc(e.title) + '</div>' + (e.note ? '<div class="v12-cal-ev-n">' + esc(e.note) + '</div>' : '') + (e.sub ? '<div class="v12-cal-ev-s">' + esc(e.sub) + '</div>' : '') + (e.own ? '<button class="v12-x" data-v12caldel="' + esc(e.id) + '" title="' + esc(L('Удалить', 'Delete')) + '">×</button>' : '') + '</div>').join('') : '<div class="sb-empty">' + esc(L('На этот день событий нет', 'No events on this day')) + '</div>';
      body.innerHTML = '<div class="v12-cal"><div class="v12-cal-head"><button class="icon-btn small" data-v12calprev>‹</button><b>' + esc(monthTitle) + '</b><button class="icon-btn small" data-v12calnext>›</button></div><div class="v12-cal-grid">' + cells + '</div><div class="v12-cal-sel">' + esc(sel) + (loading ? ' · ' + esc(L('загрузка ICS…', 'loading ICS…')) : '') + '</div><div class="v12-cal-list">' + list + '</div><div class="v12-cal-actions"><button class="btn small-btn" data-v12caladd>＋ ' + esc(L('Событие', 'Event')) + '</button><button class="btn small-btn" data-v12calics>ICS</button></div></div>';
      const prev = q('[data-v12calprev]', body); if (prev) prev.addEventListener('click', () => { V12.calMonth = new Date(y, mo - 1, 1); try { PA.refreshSidebar(); } catch {} });
      const next = q('[data-v12calnext]', body); if (next) next.addEventListener('click', () => { V12.calMonth = new Date(y, mo + 1, 1); try { PA.refreshSidebar(); } catch {} });
      qa('[data-v12calday]', body).forEach((b) => b.addEventListener('click', () => { V12.calSel = b.dataset.v12calday; try { PA.refreshSidebar(); } catch {} }));
      const add = q('[data-v12caladd]', body); if (add) add.addEventListener('click', () => addCalendarEvent(sel));
      const icsB = q('[data-v12calics]', body); if (icsB) icsB.addEventListener('click', () => openIcsManager());
      qa('[data-v12caldel]', body).forEach((b) => b.addEventListener('click', async () => {
        const c2 = calBase(); const events = c2.events.filter((e) => e.id !== b.dataset.v12caldel);
        await save({ work: { calendar: { events } } }); try { PA.refreshSidebar(); } catch {} toast(L('Событие удалено', 'Event removed'));
      }));
    } catch (e) { console.error('v12 calendar', e); body.innerHTML = '<div class="sb-empty">' + esc(L('Не удалось отрисовать календарь', 'Failed to render calendar')) + '</div>'; }
  };
  async function addCalendarEvent(dateDefault) {
    const r = await PA.promptModal({ title: L('Новое событие', 'New event'), okLabel: L('Сохранить', 'Save'), fields: [
      { name: 'title', label: L('Название', 'Title'), value: '' },
      { name: 'date', label: L('Дата (ГГГГ-ММ-ДД)', 'Date (YYYY-MM-DD)'), value: dateDefault || todayStr() },
      { name: 'time', label: L('Время (ЧЧ:ММ, необязательно)', 'Time (HH:MM, optional)'), value: '' },
      { name: 'note', label: L('Заметка', 'Note'), value: '' },
    ] });
    if (!r || !String(r.title || '').trim()) return;
    const date = String(r.date || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast(L('Неверный формат даты (ГГГГ-ММ-ДД)', 'Invalid date format (YYYY-MM-DD)'), 'error'); return; }
    const time = /^\d{2}:\d{2}$/.test(String(r.time || '').trim()) ? String(r.time).trim() : '';
    const c = calBase(); const events = c.events.slice(); events.push({ id: uid(), title: String(r.title).trim().slice(0, 180), date, time, note: String(r.note || '').trim().slice(0, 600) });
    await save({ work: { calendar: { events } } }); V12.calSel = date; try { PA.refreshSidebar(); } catch {} toast(L('Событие добавлено', 'Event added'), 'ok');
  }
  function openIcsManager() {
    const m = modal(head(L('ICS-подписки календаря', 'Calendar ICS subscriptions')) + '<div class="set-hint">' + esc(L('Укажите ссылку на календарь в формате ICS (например, из Яндекс Календаря или Google Календаря). События подгружаются в календарь.', 'Enter an ICS calendar URL (e.g. from Yandex or Google Calendar). Events are shown in the calendar.')) + '</div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v12-ics-name" placeholder="' + esc(L('Название', 'Name')) + '" style="width:160px"><input class="input" id="v12-ics-url" placeholder="https://…/calendar.ics" style="flex:1;min-width:200px"><button class="btn primary" id="v12-ics-add">' + esc(L('Добавить', 'Add')) + '</button></div><div class="v11-list" id="v12-ics-list"></div></div><div class="modal-actions"><button class="btn" data-v12-ics-refresh>' + esc(L('Обновить подписки', 'Refresh feeds')) + '</button><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const paint = () => {
      const list = calBase().ics;
      q('#v12-ics-list', m.card).innerHTML = list.length ? list.map((s) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(s.name) + '</div><div class="v11-row-sub">' + esc(s.url) + '</div></div><button class="btn small-btn danger" data-v12-ics-del="' + esc(s.id) + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Подписок пока нет', 'No subscriptions yet')) + '</div>';
      qa('[data-v12-ics-del]', m.card).forEach((b) => b.addEventListener('click', async () => {
        const list2 = calBase().ics.filter((s) => s.id !== b.dataset.v12IcsDel); if (V12.icsCache) delete V12.icsCache[b.dataset.v12IcsDel];
        await save({ work: { calendar: { ics: list2 } } }); paint(); try { PA.refreshSidebar(); } catch {}
      }));
    };
    paint();
    q('#v12-ics-add', m.card).addEventListener('click', async () => {
      const name = q('#v12-ics-name', m.card).value.trim(); const url = q('#v12-ics-url', m.card).value.trim();
      if (!/^https?:\/\//i.test(url)) { toast(L('Укажите http(s)-ссылку на ICS', 'Enter an http(s) ICS URL'), 'error'); return; }
      const list = calBase().ics.slice(); list.push({ id: uid(), name: (name || url).slice(0, 80), url: url.slice(0, 1000) });
      await save({ work: { calendar: { ics: list } } }); q('#v12-ics-name', m.card).value = ''; q('#v12-ics-url', m.card).value = ''; paint(); toast(L('Подписка добавлена', 'Subscription added'), 'ok');
    });
    q('[data-v12-ics-refresh]', m.card).addEventListener('click', () => { V12.icsCache = {}; ensureIcsFetch(); try { PA.refreshSidebar(); } catch {} toast(L('Подписки обновляются…', 'Refreshing feeds…')); });
  }
  async function openCalendarSidebar() {
    await PA.saveSettings({ sidebar: { section: 'calendar' } });
    const at = PA.activeTab ? PA.activeTab() : null; if (at) at.sbMode = 'open';
    V12.calMonth = new Date(); V12.calMonth.setDate(1); try { PA.refreshSidebar(); } catch {} toast(L('Календарь открыт в боковой панели', 'Calendar opened in sidebar'), 'ok');
  }
  function calReminderTick() {
    try {
      const evs = calBase().events; if (!evs.length) return; const now = new Date(); const today = todayStr(now);
      let map = {}; try { map = JSON.parse(localStorage.getItem('v12_cal_notified') || '{}') || {}; } catch {}
      for (const e of evs) {
        if (!e || e.date !== today || !e.time) continue;
        const hm = String(e.time).split(':'); const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(hm[0]) || 0, Number(hm[1]) || 0, 0, 0).getTime();
        const diff = (target - Date.now()) / 60000; if (diff < -1 || diff > 10) continue;
        const key = e.id + '|' + e.date + '|' + e.time; if (map[key]) continue; map[key] = 1;
        try { localStorage.setItem('v12_cal_notified', JSON.stringify(map)); } catch {}
        toast(L('Напоминание: ', 'Reminder: ') + e.title + ' — ' + e.time, 'info', 9000);
      }
    } catch {}
  }

  // ================= Канбан-доска =================
  function kbCols() { const k = ((V12S().work || {}).kanban || {}); return Array.isArray(k.columns) && k.columns.length ? JSON.parse(JSON.stringify(k.columns)) : [{ id: 'todo', title: 'Надо', cards: [] }, { id: 'doing', title: 'В работе', cards: [] }, { id: 'done', title: 'Готово', cards: [] }]; }
  V12.openKanban = function () {
    if (((V12S().work || {}).kanban || {}).enabled === false) { toast(L('Канбан-доска выключена в настройках (Инструменты)', 'Kanban board is disabled in Settings (Tools)')); return; }
    const m = modal(head(L('Канбан-доска', 'Kanban board')) + '<div class="set-hint">' + esc(L('Задачи по колонкам. Кнопки ← → перемещают карточку между колонками. Можно импортировать задачи из заметок с чекбоксами.', 'Tasks by columns. ← → buttons move cards between columns. You can import checkbox tasks from notes.')) + '</div><div id="v12-kb"></div><div class="modal-actions"><button class="btn" id="v12-kb-import">' + esc(L('Импортировать задачи из заметок', 'Import tasks from notes')) + '</button><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const paint = () => {
      const cols = kbCols();
      q('#v12-kb', m.card).innerHTML = '<div class="v12-kanban">' + cols.map((col, ci) => '<div class="v12-kb-col"><div class="v12-kb-title">' + esc(col.title || col.id) + ' <span class="small muted">' + (col.cards || []).length + '</span></div><div class="v12-kb-cards">' + (col.cards || []).map((card, ki) => '<div class="v12-kb-card"><div class="v12-kb-text">' + esc(card.text) + '</div><div class="v12-kb-acts">' + (ci > 0 ? '<button class="btn tiny" data-v12kb="mv" data-c="' + ci + '" data-k="' + ki + '" data-d="-1">←</button>' : '') + (ci < cols.length - 1 ? '<button class="btn tiny" data-v12kb="mv" data-c="' + ci + '" data-k="' + ki + '" data-d="1">→</button>' : '') + '<button class="btn tiny danger" data-v12kb="del" data-c="' + ci + '" data-k="' + ki + '">×</button></div></div>').join('') + '</div><div class="v12-kb-add"><input class="input" data-v12kb-in="' + ci + '" placeholder="' + esc(L('Новая задача…', 'New task…')) + '"><button class="btn small-btn" data-v12kb="add" data-c="' + ci + '">＋</button></div></div>').join('') + '</div>';
      qa('[data-v12kb]', m.card).forEach((b) => b.addEventListener('click', async () => {
        const cols2 = kbCols(); const ci = Number(b.dataset.c), ki = Number(b.dataset.k), act = b.dataset.v12kb;
        if (act === 'del') { cols2[ci].cards.splice(ki, 1); }
        else if (act === 'mv') { const dir = Number(b.dataset.d); const ni = ci + dir; if (ni < 0 || ni >= cols2.length) return; const card = cols2[ci].cards.splice(ki, 1)[0]; if (card) cols2[ni].cards.push(card); }
        else if (act === 'add') { const inp = q('[data-v12kb-in="' + ci + '"]', m.card); const text = inp ? inp.value.trim() : ''; if (!text) return; cols2[ci].cards.push({ id: uid(), text: text.slice(0, 500) }); }
        await save({ work: { kanban: { columns: cols2 } } }); paint();
      }));
      qa('[data-v12kb-in]', m.card).forEach((inp) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = q('[data-v12kb="add"][data-c="' + inp.dataset.v12kbIn + '"]', m.card); if (b) b.click(); } }));
    };
    paint();
    q('#v12-kb-import', m.card).addEventListener('click', async () => {
      const cols = kbCols(); const seen = new Set(); for (const c of cols) for (const card of (c.cards || [])) seen.add(String(card.text || '').trim().toLowerCase());
      let added = 0;
      for (const n of (PA.state.notes || [])) {
        const lines = String(n.body || '').split('\n'); let re;
        for (const line of lines) {
          const m2 = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/); if (!m2) continue;
          const text = String(m2[2]).trim(); if (!text) continue; const key = text.toLowerCase(); if (seen.has(key)) continue; seen.add(key);
          const done = m2[1].trim().length > 0; const col = cols[cols.length - 1]; (col.cards = col.cards || []).push({ id: uid(), text: text.slice(0, 500) }); added++;
        }
      }
      if (!added) { toast(L('Новых задач в заметках не найдено', 'No new tasks found in notes')); return; }
      await save({ work: { kanban: { columns: cols } } }); paint(); toast(L('Добавлено задач: ', 'Tasks added: ') + added, 'ok');
    });
  };

  // ================= 2FA (TOTP) и приватность =================
  V12.openTotp = function () {
    if (((V12S().privacy || {}).totp || {}).enabled !== true) { toast(L('Включите «2FA-коды (TOTP)» в настройках Приватность', 'Enable “2FA codes (TOTP)” in Privacy settings')); return; }
    const m = modal(head(L('2FA-коды (TOTP)', '2FA codes (TOTP)')) + '<div class="set-hint">' + esc(L('Секреты хранятся локально в зашифрованном виде (DPAPI). Коды обновляются каждые 30 секунд.', 'Secrets are stored locally encrypted (DPAPI). Codes refresh every 30 seconds.')) + '</div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v12-totp-name" placeholder="' + esc(L('Название (например, Госуслуги)', 'Name (e.g. GitHub)')) + '" style="flex:1;min-width:140px"><input class="input" id="v12-totp-secret" placeholder="' + esc(L('Секрет Base32', 'Base32 secret')) + '" style="flex:1;min-width:180px"><button class="btn primary" id="v12-totp-add">' + esc(L('Добавить', 'Add')) + '</button></div><div class="v11-list" id="v12-totp-list"></div></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const draw = async () => {
      const list = await inv('v12:totpList'); const box = q('#v12-totp-list', m.card); if (!box) return;
      if (!Array.isArray(list) || !list.length) { box.innerHTML = '<div class="small muted">' + esc(L('Записей пока нет. Добавьте секрет из настроек двухфакторной защиты сервиса.', 'No entries yet. Add a secret from the service 2FA settings.')) + '</div>'; return; }
      box.innerHTML = list.map((x) => '<div class="v11-row" data-totp-id="' + esc(x.id) + '"><div class="v11-row-main"><div class="v11-row-title">' + esc(x.name) + '</div><div class="v11-row-sub">' + esc(L('обновится через ', 'refreshes in ')) + '<span data-totp-rem="' + esc(x.id) + '">' + x.remaining + '</span>' + esc(L(' с', ' s')) + '</div></div><b class="v12-totp-code" data-totp-code="' + esc(x.id) + '">' + esc(String(x.code || '').replace(/^(\d{3})(\d{3})$/, '$1 $2')) + '</b><button class="btn small-btn" data-v12totp-copy="' + esc(x.id) + '">' + esc(L('Копировать', 'Copy')) + '</button><button class="btn small-btn danger" data-v12totp-del="' + esc(x.id) + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('');
      qa('[data-v12totp-copy]', box).forEach((b) => b.addEventListener('click', () => { const c = q('[data-totp-code="' + b.dataset.v12totpCopy + '"]', box); if (c) { PA.copyText(String(c.textContent).replace(/\s+/g, '')); toast(L('Код скопирован', 'Code copied'), 'ok'); } }));
      qa('[data-v12totp-del]', box).forEach((b) => b.addEventListener('click', async () => { await inv('v12:totpDelete', { id: b.dataset.v12totpDel }); draw(); }));
    };
    draw();
    q('#v12-totp-add', m.card).addEventListener('click', async () => {
      const name = q('#v12-totp-name', m.card).value.trim(); const secret = q('#v12-totp-secret', m.card).value.trim();
      const r = await inv('v12:totpAdd', { name, secret });
      if (r && r.ok) { q('#v12-totp-name', m.card).value = ''; q('#v12-totp-secret', m.card).value = ''; toast(L('Запись добавлена', 'Entry added'), 'ok'); draw(); } else toast((r && r.error) || L('Ошибка добавления', 'Failed to add'), 'error', 5000);
    });
    const timer = setInterval(async () => {
      if (!m.card.isConnected) { clearInterval(timer); return; }
      if (document.hidden) return;
      try {
        const list = await inv('v12:totpList');
        for (const x of list) { const codeEl = q('[data-totp-code="' + x.id + '"]', m.card); if (codeEl) codeEl.textContent = String(x.code || '').replace(/^(\d{3})(\d{3})$/, '$1 $2'); const remEl = q('[data-totp-rem="' + x.id + '"]', m.card); if (remEl) remEl.textContent = String(x.remaining); }
      } catch {}
    }, 1000);
  };
  async function setBlockPin() {
    const r = await PA.promptModal({ title: L('PIN для блокировки сайтов', 'PIN for site blocking'), okLabel: L('Сохранить', 'Save'), fields: [{ name: 'pin', label: L('PIN (минимум 4 символа)', 'PIN (min 4 chars)'), value: '' }, { name: 'pin2', label: L('Повторите PIN', 'Repeat PIN'), value: '' }] });
    if (!r || !r.pin) return; if (String(r.pin).length < 4) { toast(L('PIN должен быть не короче 4 символов', 'PIN must be at least 4 characters'), 'error'); return; }
    if (r.pin !== r.pin2) { toast(L('PIN не совпадает', 'PIN mismatch'), 'error'); return; }
    const hash = await inv('v12:hashPin', { pin: String(r.pin) }); if (!hash) { toast(L('Не удалось сохранить PIN', 'Failed to save PIN'), 'error'); return; }
    await save({ privacy: { siteBlock: { pinHash: hash, enabled: true } } }); V12.unlockedSites = new Map(); toast(L('PIN установлен', 'PIN set'), 'ok'); try { PA.rerenderSettings(); } catch {}
  }
  V12.openSiteBlockSites = function () {
    const m = modal(head(L('Сайты под PIN-блокировкой', 'Sites under PIN lock')) + '<div class="set-hint">' + esc(L('Домен блокирует себя и поддомены. Пример: vk.com. По расписанию из настроек Приватность (пусто — всегда).', 'A domain blocks itself and subdomains. Example: vk.com. Schedule is set in Privacy settings (empty — always).')) + '</div><div class="v11-form"><div style="display:flex;gap:8px"><input class="input" id="v12-sb-site" placeholder="example.com" style="flex:1"><button class="btn primary" id="v12-sb-add">' + esc(L('Добавить', 'Add')) + '</button></div><div class="v11-list" id="v12-sb-list"></div></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const getSites = () => (((V12S().privacy || {}).siteBlock || {}).sites || []).slice();
    const paint = () => {
      const sites = getSites();
      q('#v12-sb-list', m.card).innerHTML = sites.length ? sites.map((s, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(s) + '</div></div><button class="btn small-btn danger" data-v12sb-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Список пуст', 'List is empty')) + '</div>';
      qa('[data-v12sb-del]', m.card).forEach((b) => b.addEventListener('click', async () => { const list = getSites(); list.splice(Number(b.dataset.v12sbDel), 1); await save({ privacy: { siteBlock: { sites: list } } }); paint(); }));
    };
    paint();
    q('#v12-sb-add', m.card).addEventListener('click', async () => {
      const raw = q('#v12-sb-site', m.card).value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, ''); if (!raw || raw.indexOf('.') < 0) { toast(L('Укажите домен, например vk.com', 'Enter a domain, e.g. vk.com'), 'error'); return; }
      const list = getSites(); if (list.includes(raw)) { toast(L('Уже в списке', 'Already in list')); return; }
      list.push(raw); await save({ privacy: { siteBlock: { sites: list } } }); q('#v12-sb-site', m.card).value = ''; paint(); toast(L('Сайт добавлен', 'Site added'), 'ok');
    });
  };
  V12.openForgetSite = function () {
    const tab = (PA.activeWebTab ? PA.activeWebTab() : null); const curHost = tab ? hostOf(tab.url).replace(/^www\./, '') : '';
    const m = modal(head(L('Забыть сайт', 'Forget site')) + '<div class="set-hint">' + esc(L('Удаляет историю, cookies и хранилище, разрешения, масштаб, правила и выделения для выбранного сайта.', 'Removes history, cookies and storage, permissions, zoom, rules and highlights for the selected site.')) + '</div><div class="v11-form"><div style="display:flex;gap:8px"><input class="input" id="v12-forget-host" placeholder="example.com" value="' + esc(curHost) + '" style="flex:1"><button class="btn danger" id="v12-forget-go">' + esc(L('Забыть сайт', 'Forget site')) + '</button></div><div class="small muted" id="v12-forget-res"></div></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    q('#v12-forget-go', m.card).addEventListener('click', async () => {
      const host = q('#v12-forget-host', m.card).value.trim(); const resEl = q('#v12-forget-res', m.card);
      if (!host || host.indexOf('.') < 0) { toast(L('Укажите домен', 'Enter a domain'), 'error'); return; }
      resEl.textContent = L('Удаляю данные…', 'Removing data…');
      const r = await inv('v12:forgetSite', { host });
      if (r && r.ok) { resEl.textContent = L('Готово: удалено записей истории — ', 'Done: history entries removed — ') + (r.removedHistory || 0) + L(', cookies — ', ', cookies — ') + (r.removedCookies || 0) + '. ' + L('Обновите вкладки сайта.', 'Reload site tabs.'); toast(L('Сайт забыт: ', 'Site forgotten: ') + r.host, 'ok', 5000); try { PA.refreshAllInternalPages(); } catch {} }
      else { resEl.textContent = ''; toast((r && r.error) || L('Не удалось выполнить', 'Failed'), 'error'); }
    });
  };

  // ================= Настройки 1.2 =================
  function row(label, control, hint) { return '<div class="set-row"><div class="set-label"><div class="t">' + esc(label) + '</div>' + (hint ? '<div class="set-hint">' + esc(hint) + '</div>' : '') + '</div><div class="set-control">' + control + '</div></div>'; }
  function sw(path, on) { return '<label class="switch"><input type="checkbox" data-v12="' + esc(path) + '"' + (on ? ' checked' : '') + '><span class="track"></span></label>'; }
  function inp(path, val, ph, type) { return '<input class="input" type="' + (type || 'text') + '" data-v12-in="' + esc(path) + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '">'; }
  function btn(act, label, cls) { return '<button class="btn ' + (cls || '') + '" data-v12-act="' + esc(act) + '">' + esc(label) + '</button>'; }
  function card(title, inner) { return '<div class="sect v12-sect"><h2 class="sect-title" style="font-size:14px;margin-top:6px">' + esc(title) + '</h2><div class="sect-card">' + inner + '</div></div>'; }
  function widgetsHtml() {
    const wl = ((V12S().start || {}).widgets) || defaultWidgets();
    const nameOf = (id) => { const w = WIDGETS.find((x) => x[0] === id); return w ? L(w[1], w[2]) : id; };
    const rows = wl.map((w, i) => '<div class="v12-w-row" draggable="true" data-id="' + esc(w.id) + '"><span class="v12-drag" title="' + esc(L('Перетащите', 'Drag')) + '">⋮⋮</span><label class="chk-inline"><input type="checkbox" data-v12-wvis="' + esc(w.id) + '"' + (w.visible !== false ? ' checked' : '') + '> ' + esc(nameOf(w.id)) + '</label><span class="v12-w-move"><button class="btn tiny" data-v12-act="start-up" data-id="' + esc(w.id) + '"' + (i === 0 ? ' disabled' : '') + '>↑</button><button class="btn tiny" data-v12-act="start-down" data-id="' + esc(w.id) + '"' + (i === wl.length - 1 ? ' disabled' : '') + '>↓</button></span></div>').join('');
    const sp = S().startPage || {};
    return '<div class="v12-w-list">' + rows + '</div>'
      + row(L('Сетка быстрых ссылок', 'Quick links grid'), '<select class="select" data-v12-sp="gridColumns" style="width:auto"><option value="auto"' + (String(sp.gridColumns || 'auto') === 'auto' ? ' selected' : '') + '>' + esc(L('Авто', 'Auto')) + '</option><option value="4"' + (String(sp.gridColumns) === '4' ? ' selected' : '') + '>4</option><option value="5"' + (String(sp.gridColumns) === '5' ? ' selected' : '') + '>5</option><option value="6"' + (String(sp.gridColumns) === '6' ? ' selected' : '') + '>6</option></select>')
      + row(L('Сколько быстрых ссылок показывать', 'Quick links count'), '<input class="input num" type="number" min="4" max="24" data-v12-sp="quickLinksCount" value="' + Number(sp.quickLinksCount || 12) + '">')
      + '<div class="set-hint" style="padding:6px 2px">' + esc(L('Перетаскивайте строки или используйте ↑ ↓. Изменения сразу применяются к стартовой странице.', 'Drag rows or use ↑ ↓. Changes apply to the start page immediately.')) + ' ' + btn('start-reset', L('Сбросить', 'Reset')) + '</div>';
  }
  function enhanceSettings(content, sec, pageEl, tab) {
    if (!content || content.querySelector('.v12-enh') || !S().v12) return;
    const v = V12S(); const pr = v.privacy || {}; const ad = pr.autofillData || {}; const sb = pr.siteBlock || {};
    let html = '';
    if (sec === 'appearance') {
      html += card(L('Конструктор стартовой страницы', 'Start page builder'), widgetsHtml());
      html += card(L('Автогруппировка вкладок', 'Tab auto-grouping'),
        row(L('Автогруппировка вкладок', 'Auto-group tabs'), sw('tabs.autoGroup', !!(v.tabs || {}).autoGroup), L('Вкладки одного сайта автоматически собираются в цветные группы. Кнопка «Сгруппировать сейчас» делает это сразу.', 'Tabs of the same site are automatically grouped. The “Group now” button does it immediately.'))
        + row(L('Сгруппировать сейчас', 'Group now'), btn('autogroup-now', L('Сгруппировать вкладки', 'Group tabs')), L('Создаст группы для сайтов с двумя и более открытыми вкладками.', 'Creates groups for sites with two or more open tabs.')));
    } else if (sec === 'search') {
      html += card(L('Поиск по тексту вкладок', 'Search inside tabs'),
        row(L('Поиск по тексту открытых вкладок', 'Search text of open tabs'), sw('tabs.textSearch', (v.tabs || {}).textSearch !== false), L('Ищет слова по содержимому всех открытых веб-вкладок. В омнибоксе: in:tabs слово.', 'Searches words in content of all open web tabs. In omnibox: in:tabs word.'))
        + row(L('Открыть поиск', 'Open search'), btn('tabtext-open', L('Поиск по вкладкам…', 'Search tabs…'))));
    } else if (sec === 'privacy') {
      const autofillFields = [['name', L('ФИО', 'Full name'), 'Иван Иванов'], ['phone', L('Телефон', 'Phone'), '+7 900 000-00-00'], ['email', 'E-mail', 'mail@example.com'], ['address', L('Адрес', 'Address'), L('ул. Примерная, 1', '1 Example St')], ['city', L('Город', 'City'), L('Москва', 'Moscow')], ['zip', L('Индекс', 'Postal code'), '123456']]
        .map(([k, label, ph]) => '<label class="v12-af-field"><span>' + esc(label) + '</span>' + inp('privacy.autofillData.' + k, ad[k], ph) + '</label>').join('');
      html += card(L('Защита и автозаполнение', 'Protection & autofill'),
        row(L('Автозаполнение форм', 'Form autofill'), sw('privacy.autofill', pr.autofill === true), L('По умолчанию выключено. На страницах с формами появится кнопка «Заполнить форму»; данные хранятся только на этом компьютере.', 'Off by default. A “Fill form” button appears on pages with forms; data stays on this computer.'))
        + '<div class="v12-af-grid">' + autofillFields + '</div>'
        + row(L('2FA-коды (TOTP)', '2FA codes (TOTP)'), sw('privacy.totp.enabled', (pr.totp || {}).enabled === true) + ' ' + btn('totp-open', L('Управление кодами…', 'Manage codes…')), L('Хранение и генерация одноразовых кодов двухфакторной защиты; секреты шифруются средствами ОС.', 'Stores and generates TOTP codes; secrets are encrypted by the OS.'))
        + row(L('Антифишинг доменов', 'Domain anti-phishing'), sw('privacy.phishing', pr.phishing !== false), L('Предупреждает о похожих доменах, опечатках в адресах известных сайтов и Punycode.', 'Warns about lookalike domains, typos in known sites and Punycode.'))
        + row(L('PIN-блокировка сайтов', 'PIN site blocking'), sw('privacy.siteBlock.enabled', sb.enabled === true) + ' ' + btn('siteblock-pin', sb.pinHash ? L('Изменить PIN', 'Change PIN') : L('Задать PIN…', 'Set PIN…')) + ' ' + btn('siteblock-sites', L('Список сайтов…', 'Sites list…')), L('Выбранные сайты закрываются экраном PIN. Расписание ниже: пусто — блокировка всегда.', 'Selected sites are covered by a PIN screen. Schedule below: empty — always blocked.'))
        + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Расписание блокировки', 'Blocking schedule')) + '</div><div class="set-hint">' + esc(L('Например, с 09:00 по 18:00. Если оба поля пустые — блокировка круглосуточно.', 'E.g. 09:00 to 18:00. If both are empty — block all day.')) + '</div></div><div class="set-control" style="gap:6px">' + inp('privacy.siteBlock.from', sb.from, '', 'time') + '<span>—</span>' + inp('privacy.siteBlock.to', sb.to, '', 'time') + '</div></div>'
        + row(L('Забыть сайт', 'Forget site'), btn('forget-site', L('Забыть сайт…', 'Forget site…'), 'danger'), L('Удаляет историю, cookies, хранилище, разрешения, масштаб, правила и выделения одного сайта.', 'Removes history, cookies, storage, permissions, zoom, rules and highlights of one site.')));
    } else if (sec === 'tools') {
      const wk = v.work || {}; const md = v.media || {};
      html += card(L('Рабочие инструменты', 'Work tools'),
        row(L('Календарь и встречи', 'Calendar & events'), sw('work.calendar.enabled', (wk.calendar || {}).enabled !== false), L('Мини-календарь в боковой панели, события, ICS-подписки и напоминания.', 'Sidebar mini-calendar, events, ICS subscriptions and reminders.'))
        + '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;padding:6px 16px 10px"><button class="btn small-btn" data-v12-act="calendar-open">' + esc(L('Открыть в боковой панели', 'Open in sidebar')) + '</button><button class="btn small-btn" data-v12-act="calendar-add">' + esc(L('Добавить событие…', 'Add event…')) + '</button><button class="btn small-btn" data-v12-act="calendar-ics">' + esc(L('ICS-подписки…', 'ICS subscriptions…')) + '</button></div>'
        + row(L('Канбан-доска', 'Kanban board'), sw('work.kanban.enabled', (wk.kanban || {}).enabled !== false) + ' ' + btn('kanban-open', L('Открыть доску…', 'Open board…')), L('Колонки задач с перемещением карточек и импортом задач из заметок.', 'Task columns with card moves and import from notes.')));
      html += card(L('Медиа и развлечения', 'Media & leisure'),
        row(L('Подкасты и радио', 'Podcasts & radio'), sw('media.podcasts.enabled', (md.podcasts || {}).enabled !== false) + ' ' + btn('podcasts-open', L('Открыть…', 'Open…')), L('Ленты подкастов (RSS) и онлайн-радиостанции со встроенным плеером. Общий переключатель для подкастов и радио.', 'Podcast RSS feeds and online radio with built-in player.'))
        + row(L('Медиатека', 'Media library'), sw('media.library.enabled', (md.library || {}).enabled !== false) + ' ' + btn('library-open', L('Открыть…', 'Open…')), L('Сохранённые аудио/видео ссылки и очередь воспроизведения.', 'Saved audio/video links and playback queue.'))
        + row(L('История цен и список желаний', 'Price history & wishlist'), sw('media.wishlist.enabled', (md.wishlist || {}).enabled !== false) + ' ' + btn('wishlist-open', L('Открыть…', 'Open…')), L('Сохранённые товары, ручная цена и попытка автоматической проверки цены на странице.', 'Saved products, manual price and automatic price check attempt.'))
        + row(L('EPUB-читалка', 'EPUB reader'), sw('media.books.enabled', (md.books || {}).enabled !== false) + ' ' + btn('epub-open', L('Библиотека книг…', 'Book library…')), L('Библиотека EPUB: оглавление, размер шрифта, темы чтения и озвучка.', 'EPUB library: chapters, font size, reading themes and read-aloud.')));
    }
    if (!html) return;
    const wrap = document.createElement('div'); wrap.className = 'v10-enh v12-enh'; wrap.innerHTML = html; content.appendChild(wrap);
    const afterSave = () => { try { PA.refreshSidebar(); } catch {} };
    wrap.addEventListener('change', async (e) => {
      try {
        const wv = e.target.closest('[data-v12-wvis]');
        if (wv) { const wl = (((V12S().start || {}).widgets) || defaultWidgets()).map((w) => w.id === wv.dataset.v12Wvis ? Object.assign({}, w, { visible: wv.checked }) : w); await save({ start: { widgets: wl } }); return; }
        const sp = e.target.closest('[data-v12-sp]');
        if (sp) { const key = sp.dataset.v12Sp; const patch = {}; patch[key] = key === 'quickLinksCount' ? Math.max(4, Math.min(24, Number(sp.value) || 12)) : sp.value; await PA.saveSettings({ startPage: patch }); return; }
        const cb = e.target.closest('[data-v12]');
        if (cb) { const path = cb.dataset.v12; await save(nest(path, cb.checked)); if (path === 'media.podcasts.enabled') await save({ media: { radio: { enabled: cb.checked }, podcasts: { enabled: cb.checked } } }); if (path === 'tabs.autoGroup' && cb.checked) autoGroupRun(true); afterSave(); return; }
        const inpEl = e.target.closest('[data-v12-in]');
        if (inpEl) { let val = inpEl.value; if (inpEl.type === 'number') val = Number(val) || 0; await save(nest(inpEl.dataset.v12In, val)); afterSave(); return; }
      } catch (err) { console.error('v12 setting', err); }
    });
    wrap.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-v12-act]'); if (!b) return;
      const act = b.dataset.v12Act; const id = b.dataset.id;
      try {
        const curW = () => (((V12S().start || {}).widgets) || defaultWidgets()).slice();
        if (act === 'start-up' || act === 'start-down') {
          const wl = curW(); const i = wl.findIndex((w) => w.id === id); const ni = i + (act === 'start-up' ? -1 : 1); if (i < 0 || ni < 0 || ni >= wl.length) return;
          const tmp = wl[i]; wl[i] = wl[ni]; wl[ni] = tmp; await save({ start: { widgets: wl } }); try { PA.rerenderSettings(); } catch {} return;
        }
        if (act === 'start-reset') { await save({ start: { widgets: defaultWidgets() } }); try { PA.rerenderSettings(); } catch {} toast(L('Стартовая страница сброшена', 'Start page reset'), 'ok'); return; }
        if (act === 'autogroup-now') { const r = autoGroupRun(true); if (r && (r.created || r.grouped)) { toast(L('Вкладки сгруппированы', 'Tabs grouped'), 'ok'); afterSave(); } else toast(L('Нет сайтов с двумя и более вкладками', 'No sites with 2+ tabs')); return; }
        if (act === 'tabtext-open') { V12.openTabTextSearch(''); return; }
        if (act === 'totp-open') { V12.openTotp(); return; }
        if (act === 'siteblock-pin') { await setBlockPin(); return; }
        if (act === 'siteblock-sites') { V12.openSiteBlockSites(); return; }
        if (act === 'forget-site') { V12.openForgetSite(); return; }
        if (act === 'calendar-open') { await openCalendarSidebar(); return; }
        if (act === 'calendar-add') { await addCalendarEvent(todayStr()); return; }
        if (act === 'calendar-ics') { openIcsManager(); return; }
        if (act === 'kanban-open') { V12.openKanban(); return; }
        if (act === 'podcasts-open') { QSDECLazy.run('v12media', 'openPodcastsRadio'); return; }
        if (act === 'library-open') { QSDECLazy.run('v12media', 'openLibrary'); return; }
        if (act === 'wishlist-open') { QSDECLazy.run('v12media', 'openWishlist'); return; }
        if (act === 'epub-open') { QSDECLazy.run('v12media', 'openEpubLibrary'); return; }
      } catch (err) { console.error('v12 action', act, err); toast(String((err && err.message) || err), 'error'); }
    });
    // Drag & drop конструктора стартовой
    let dragId = null;
    qa('.v12-w-row', wrap).forEach((r) => {
      r.addEventListener('dragstart', (e) => { dragId = r.dataset.id; try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch {} });
      r.addEventListener('dragover', (e) => { if (dragId) { e.preventDefault(); r.classList.add('drag-over'); } });
      r.addEventListener('dragleave', () => r.classList.remove('drag-over'));
      r.addEventListener('drop', async (e) => {
        e.preventDefault(); r.classList.remove('drag-over'); const target = r.dataset.id; if (!dragId || !target || dragId === target) { dragId = null; return; }
        const wl = (((V12S().start || {}).widgets) || defaultWidgets()).slice(); const from = wl.findIndex((w) => w.id === dragId); const to = wl.findIndex((w) => w.id === target); if (from < 0 || to < 0) { dragId = null; return; }
        const moved = wl.splice(from, 1)[0]; wl.splice(to, 0, moved); dragId = null; await save({ start: { widgets: wl } }); try { PA.rerenderSettings(); } catch {}
      });
      r.addEventListener('dragend', () => { dragId = null; });
    });
  }
  try {
    if (window.PF3) {
      const oe = PF3.enhanceSettings;
      const w = function (content, sec, pageEl, tab) { if (oe) { try { oe.call(PF3, content, sec, pageEl, tab); } catch {} } try { enhanceSettings(content, sec, pageEl, tab); } catch (e) { console.error('v12 enhance', e); } };
      w._v12wrapped = true; PF3.enhanceSettings = w;
    }
  } catch (e) { console.error('v12 wrap PF3', e); }

  // ================= Запуск =================
  let booted = false;
  function boot() {
    if (booted) return; booted = true;
    setInterval(() => { if (!document.hidden) { try { autoGroupRun(false); } catch {} } }, 12000);
    setInterval(() => { if (!document.hidden) { try { reconcileActive(); } catch {} } }, 4000);
    setInterval(() => { if (!document.hidden) { try { calReminderTick(); } catch {} } }, 60000);
    setTimeout(() => { if (!document.hidden) reconcileActive(); }, 700);
  }
  V12.boot = boot;
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    try { if (window.PA && PA.state && PA.state.settings && PA.state.shared && window.V11) { clearInterval(timer); setTimeout(boot, 450); return; } } catch {}
    if (tries > 400) clearInterval(timer);
  }, 50);
})();
