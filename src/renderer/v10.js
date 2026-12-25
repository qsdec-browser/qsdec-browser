/* QSDEC Browser 1.0.0 — улучшения: вкладки, стартовая, сайдбар, NSV, приватность, ИИ, скрипты и др. */
'use strict';
(function () {
  const A = () => window.PA;
  const L = (ru, en) => (window.PA && window.PA.state && window.PA.state.lang === 'en' ? en : ru);
  const esc = (s) => window.PA.esc(s);
  const svg = (n, s) => window.PA.svg(n, s);
  const S = () => ((window.PA && window.PA.state && window.PA.state.settings) || {});
  const V = () => (S().v10 || {});
  const fmtDT = (ts) => { try { return window.PA.fmtDateTime(ts); } catch { return new Date(ts).toLocaleString(); } };
  const PF3 = {};
  let previewTimer = null; let previewEl = null; let previewTabId = null;
  let scriptsCache = [];
  let abLogTimer = null;
  const FEEDBACK_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSfUYruWrFle25FZTcG4fXvne8u0viiTBvB9Jbxw8jI13agxIw/viewform';

  function applyChrome() {
    const v = V(); const sb = v.sidebar || {};
    document.body.classList.toggle('v10-sb-compact', !!sb.compact);
    document.body.classList.toggle('v10-sb-animate', sb.animate !== false);
    const nsvOn = !!(S().nsv && S().nsv.enabled);
    document.documentElement.classList.toggle('v10-nsv-smooth', nsvOn && !(v.nsv && v.nsv.smooth === false));
    document.body.dataset.fpProfile = (v.privacy && v.privacy.fpProfile) || 'off';
  }
  function onSettings() { try { applyChrome(); updateAbButton(); } catch {} }

  // ---------- Превью вкладки при наведении ----------
  function ensurePreview() {
    if (!previewEl) {
      previewEl = document.getElementById('tab-preview');
      if (!previewEl) { previewEl = document.createElement('div'); previewEl.id = 'tab-preview'; previewEl.className = 'tab-preview hidden'; document.body.appendChild(previewEl); }
    }
    return previewEl;
  }
  function hideTabPreview() {
    clearTimeout(previewTimer); previewTimer = null; previewTabId = null;
    if (previewEl) previewEl.classList.add('hidden');
  }
  function scheduleTabPreview(tab, anchor) {
    const v = V();
    if (!v.tabs || v.tabs.hoverPreview === false) return;
    clearTimeout(previewTimer);
    previewTabId = tab.id;
    previewTimer = setTimeout(() => showTabPreview(tab, anchor), 420);
  }
  function showTabPreview(tab, anchor) {
    const cur = (A().state.tabs || []).find((x) => x.id === tab.id);
    if (!cur || previewTabId !== tab.id || !anchor || !anchor.isConnected) return;
    const el = ensurePreview();
    const host = A().hostOf(cur.url || '');
    const title = cur.isInternal ? A().t(A().INTERNAL_TITLE_KEYS[cur.route] || 'titleNewTab') : (cur.title || host || cur.url || '');
    const chips = [];
    if (cur.blocked) chips.push(L('Заблокировано: ', 'Blocked: ') + cur.blocked);
    if (cur.heavy) chips.push(L('Тяжёлая вкладка', 'Heavy tab'));
    if (cur.heavy && cur.metrics) chips.push('CPU ' + cur.metrics.cpu + '% · RAM ' + cur.metrics.ram + ' ' + L('МБ', 'MB'));
    if (cur.suspended) chips.push(L('Спящая (не загружена)', 'Sleeping (not loaded)'));
    if (cur.audible || cur.muted) chips.push(cur.muted ? L('Звук выключен', 'Muted') : L('Есть звук', 'Playing audio'));
    if (cur.loading) chips.push(L('Загрузка…', 'Loading…'));
    const imgHtml = (!cur.isInternal && cur.webview && cur.wcId != null) ? '<img alt="" src="">' : '';
    el.innerHTML = '<div class="tp-thumb"><div class="tp-thumb-empty">' + svg('qsdec', 30) + '</div>' + imgHtml + '</div>'
      + '<div class="tp-body"><div class="tp-title">' + esc(title) + '</div>'
      + (!cur.isInternal && cur.url ? '<div class="tp-url">' + esc(cur.url) + '</div>' : '')
      + (chips.length ? '<div class="tp-chips">' + chips.map((c) => '<span class="tp-chip">' + esc(c) + '</span>').join('') + '</div>' : '')
      + '</div>';
    el.classList.remove('hidden');
    const r = anchor.getBoundingClientRect(); const pr = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, Math.round(r.left + r.width / 2 - pr.width / 2)));
    let top = Math.round(r.bottom + 8);
    if (top + pr.height > window.innerHeight - 8) top = Math.max(8, Math.round(r.top - pr.height - 8));
    el.style.left = left + 'px'; el.style.top = top + 'px';
    if (!cur.isInternal && cur.webview && cur.wcId != null) {
      const tid = cur.id;
      A().invoke('tab:preview', { wcId: cur.wcId }).then((res) => {
        if (!res || !res.ok || !res.dataUrl || previewTabId !== tid || !previewEl || previewEl.classList.contains('hidden')) return;
        const img = previewEl.querySelector('.tp-thumb img');
        if (img) { img.onload = () => { const em = previewEl.querySelector('.tp-thumb-empty'); if (em) em.style.display = 'none'; }; img.src = res.dataUrl; }
      }).catch(() => {});
    }
  }

  // ---------- Сравнение двух вкладок ----------
  function toggleCompareSel(id) {
    const st = A().state;
    const cur = Array.isArray(st.compareSel) ? st.compareSel.slice() : [];
    const i = cur.indexOf(id);
    if (i >= 0) cur.splice(i, 1); else { cur.push(id); if (cur.length > 2) cur.shift(); }
    st.compareSel = cur;
    if (A().renderTabs) A().renderTabs();
    if (cur.length) A().toast(L('Выбрано вкладок для сравнения: ', 'Tabs selected for compare: ') + cur.length);
  }
  function openCompare(idA, idB) {
    const tabs = A().state.tabs || [];
    const a = tabs.find((x) => x.id === idA); const b = tabs.find((x) => x.id === idB);
    if (!a || !b) return;
    if (a.isInternal || b.isInternal || !/^https?:\/\//i.test(a.url || '') || !/^https?:\/\//i.test(b.url || '')) { A().toast(L('Нужны две веб-страницы', 'Two web pages are required')); return; }
    A().invoke('compare:open', { a: a.url, b: b.url }).then((r) => {
      if (!r || !r.ok) A().toast((r && r.error) || L('Не удалось открыть сравнение', 'Failed to open compare'), 'error');
      else { A().state.compareSel = []; if (A().renderTabs) A().renderTabs(); }
    }).catch(() => {});
  }

  // ---------- Блокировщик: журнал и кнопка ----------
  function updateAbButton() {
    const btn = document.getElementById('btn-adblock'); if (!btn) return;
    const v = V(); const on = !!(S().adblock && S().adblock.enabled);
    const tab = A().activeWebTab ? A().activeWebTab() : null;
    const n = tab ? (tab.blocked || 0) : 0;
    const show = on && !(v.adblock && v.adblock.counter === false);
    const badge = btn.querySelector('.ab-badge');
    if (badge) { badge.textContent = n > 99 ? '99+' : String(n); badge.classList.toggle('hidden', !show || n <= 0); }
    btn.classList.toggle('off', !on);
    btn.title = on ? (L('Блокировщик: заблокировано на странице ', 'Ad blocker: blocked on page ') + n) : L('Блокировщик выключен', 'Ad blocker is off');
  }
  function openAbMenu() {
    const PA = A();
    const tab = PA.activeWebTab ? PA.activeWebTab() : null;
    const host = tab ? PA.hostOf(tab.url) : '';
    const ex = host ? ((PA.state.settings.adblock.exceptions || []).includes(host)) : false;
    const items = [];
    if (tab && host) {
      items.push({ label: L('Заблокировано на странице: ', 'Blocked on this page: ') + (tab.blocked || 0), icon: 'shield', disabled: true });
      items.push({ label: ex ? L('Включить блокировку на этом сайте', 'Enable blocking on this site') : L('Отключить блокировку на этом сайте', 'Disable blocking on this site'), icon: 'shield', action: async () => {
        const updated = await PA.invoke('adblock:setException', { host, excluded: !ex });
        PA.applySettings(updated, { external: false });
        PA.toast(L('Применено к ', 'Applied to ') + host);
        if (tab.webview) { try { tab.webview.reload(); } catch {} }
      } });
    } else items.push({ label: L('Откройте веб-страницу', 'Open a web page'), disabled: true });
    items.push({ sep: true });
    items.push({ label: L('Журнал блокировок', 'Blocking log'), icon: 'history', action: () => openBlockLog() });
    items.push({ label: L('Настройки блокировщика', 'Ad blocker settings'), icon: 'settings', action: () => PA.openInternal('settings') });
    const btn = document.getElementById('btn-adblock');
    const r = btn ? btn.getBoundingClientRect() : { left: window.innerWidth - 200, bottom: 80 };
    PA.showCtxMenu(Math.max(8, r.left - 120), r.bottom + 4, items, btn);
  }
  function pushBlockLog(d) {
    if (!d) return;
    const st = A().state;
    if (V().adblock && V().adblock.log === false) { updateAbButton(); return; }
    let host = ''; try { host = new URL(String(d.url || '')).hostname; } catch {}
    const log = Array.isArray(st._abLog) ? st._abLog : [];
    log.push({ url: String(d.url || '').slice(0, 1200), host, type: String(d.type || ''), category: String(d.category || 'Не классифицировано').slice(0, 60), threat: String(d.threat || 'Не определён').slice(0, 60), rule: String(d.rule || '').slice(0, 500), filterId: String(d.filterId || '').slice(0, 40), ts: Date.now(), wcId: Number(d.wcId) || 0 });
    while (log.length > 150) log.shift();
    st._abLog = log;
    clearTimeout(abLogTimer);
    abLogTimer = setTimeout(() => { try { A().saveSettings({ v10: { adblock: { log: log.slice(-150) } } }).catch(() => {}); } catch {} }, 2500);
    updateAbButton();
  }
  function openBlockLog() {
    const PA = A(); const root = document.getElementById('modal-root'); if (!root) return;
    const v = V(); const saved = (v.adblock && Array.isArray(v.adblock.log)) ? v.adblock.log : [];
    const mem = Array.isArray(PA.state._abLog) ? PA.state._abLog : [];
    const norm = (x) => {
      const legacy = x && x.category && x.category !== 'Свои фильтры' && !x.rule;
      return Object.assign({}, x, {
        category: legacy ? 'Не классифицировано' : String((x && x.category) || 'Не классифицировано'),
        threat: legacy ? 'Не определён' : String((x && x.threat) || 'Не определён'),
      });
    };
    const all = (mem.length >= saved.length ? mem : saved).slice().reverse().map(norm);
    const cats = Array.from(new Set(all.map((x) => String(x.category || 'Не классифицировано'))));
    const curCat = window.__abLogCat || 'all';
    const shown = curCat === 'all' ? all : all.filter((x) => String(x.category || 'Не классифицировано') === curCat);
    const rows = shown.map((x) => '<div class="ab-log-row"><span class="ab-log-type">' + esc(x.type || '—') + '</span><div class="ab-log-main"><div class="ab-log-url">' + esc(x.host || '') + '</div><div class="ab-log-sub">' + esc(x.url || '') + '</div><div class="ab-log-sub">' + esc(L('Категория', 'Category')) + ': ' + esc(x.category || 'Не классифицировано') + ' · ' + esc(L('Угроза', 'Threat')) + ': ' + esc(x.threat || 'Не определён') + '</div>' + (x.rule ? '<div class="ab-log-sub">' + esc(L('Правило', 'Rule')) + ': ' + esc(String(x.rule).slice(0, 300)) + (x.filterId ? ' · ID ' + esc(x.filterId) : '') + '</div>' : '') + '</div><span class="ab-log-time">' + esc(fmtDT(x.ts)) + '</span></div>').join('');
    root.innerHTML = '<div class="modal-backdrop"><div class="modal-card dup-modal"><div class="pa-head"><span class="modal-title">' + esc(L('Журнал блокировок', 'Blocking log')) + '</span><button class="icon-btn small" data-abl="close">' + svg('close', 16) + '</button></div>'
      + '<div class="set-hint">' + esc(L('Последние заблокированные запросы (до 150). Категория ставится только для своих правил; для остальных показано реальное сработавшее правило, если движок его вернул.', 'Latest blocked requests (up to 150). Category is set only for custom rules; otherwise the real matched rule is shown when provided by the engine.')) + ' <select class="select" id="ab-log-cat"><option value="all">' + esc(L('Все категории', 'All categories')) + '</option>' + cats.map((c) => '<option value="' + esc(c) + '"' + (curCat === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></div>'
      + '<div class="dup-list">' + (rows || '<div class="small muted">' + esc(L('Пока пусто — журнал заполнится при просмотре сайтов.', 'Empty so far — the log fills as you browse.')) + '</div>') + '</div>'
      + '<div class="modal-actions"><button class="btn danger" data-abl="clear">' + esc(L('Очистить журнал', 'Clear log')) + '</button><button class="btn primary" data-abl="close2">' + esc(L('Закрыть', 'Close')) + '</button></div></div></div>';
    const close = () => { root.innerHTML = ''; };
    root.querySelectorAll('[data-abl="close"],[data-abl="close2"]').forEach((b) => b.addEventListener('click', close));
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    root.querySelector('[data-abl="clear"]').addEventListener('click', async () => { await PA.saveSettings({ v10: { adblock: { log: [] } } }); PA.state._abLog = []; close(); PA.toast(L('Журнал очищен', 'Log cleared')); });
    const catSel = root.querySelector('#ab-log-cat'); if (catSel) catSel.addEventListener('change', () => { window.__abLogCat = catSel.value; openBlockLog(); });
  }

  // ---------- Питание: автопрофиль ----------
  async function onPowerSource(d) {
    const PA = A(); const v = V();
    if (!v.energy || v.energy.autoPower === false) return;
    const onBat = !!(d && d.onBattery);
    const target = onBat ? 'saver' : 'balanced';
    if ((S().energy || {}).profile === target) return;
    try { await PA.saveSettings({ energy: { profile: target } }); PA.toast(onBat ? L('Питание от батареи — профиль «Экономия»', 'On battery — Saver profile') : L('Питание от сети — профиль «Сбалансировано»', 'On AC — Balanced profile')); } catch {}
  }

  // ---------- Поиск и пресеты горячих клавиш ----------
  function accelOf(e) {
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
    const mods = []; if (e.ctrlKey) mods.push('Ctrl'); if (e.altKey) mods.push('Alt'); if (e.shiftKey) mods.push('Shift'); if (e.metaKey) mods.push('Super');
    const code = e.code || ''; let key = null;
    if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
    else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) key = code;
    else if (code === 'Equal') key = '='; else if (code === 'Minus') key = '-';
    else if (code === 'Comma') key = ','; else if (code === 'Period') key = '.';
    else if (code === 'Slash') key = '/'; else if (code === 'Backslash') key = '\\';
    else if (code === 'Semicolon') key = ';'; else if (code === 'Quote') key = "'";
    else if (code === 'BracketLeft') key = '['; else if (code === 'BracketRight') key = ']';
    else if (code === 'Backquote') key = '`'; else if (code === 'Space') key = 'Space';
    else if (code === 'Tab') key = 'Tab'; else if (code === 'Enter') key = 'Enter';
    else if (code === 'Backspace') key = 'Backspace'; else if (code === 'Delete') key = 'Delete';
    else if (code === 'Insert') key = 'Insert'; else if (code === 'Home') key = 'Home';
    else if (code === 'End') key = 'End'; else if (code === 'PageUp') key = 'PageUp'; else if (code === 'PageDown') key = 'PageDown';
    else if (code === 'ArrowUp') key = 'Up'; else if (code === 'ArrowDown') key = 'Down';
    else if (code === 'ArrowLeft') key = 'Left'; else if (code === 'ArrowRight') key = 'Right';
    else if (/^Numpad[0-9]$/.test(code)) key = 'num' + code.slice(6);
    else if (/^[a-zA-Z0-9]$/.test(e.key || '')) key = e.key.toUpperCase();
    if (!key) return null;
    const standalone = /^F\d+$/.test(key) || ['Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown'].includes(key);
    if (!mods.length && !standalone) return null;
    return [...mods, key].join('+');
  }
  // ---------- Расширенные настройки (встраиваются в существующие разделы) ----------
  function setRow(label, control, hint) {
    return '<div class="set-row"><div class="set-label"><div class="t">' + esc(label) + '</div>' + (hint ? '<div class="set-hint">' + esc(hint) + '</div>' : '') + '</div><div class="set-control">' + control + '</div></div>';
  }
  function sw(key, on) { return '<label class="switch"><input type="checkbox" data-v10="' + esc(key) + '"' + (on ? ' checked' : '') + '><span class="track"></span></label>'; }
  function sel(key, cur, opts) { return '<select class="select" data-v10-sel="' + esc(key) + '">' + opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>'; }
  function card(title, inner) { return '<div class="sect v10-sect"><h2 class="sect-title" style="font-size:14px;margin-top:6px">' + esc(title) + '</h2><div class="sect-card">' + inner + '</div></div>'; }

  function enhanceSettings(content, sec, pageEl, tab) {
    if (!content || content.querySelector('.v10-enh')) return;
    const s = S(); const v = V();
    let html = '';
    if (sec === 'general') {
      html += card(L('Быстрое переключение профилей', 'Quick profile switch'), '<div id="v10-profiles-list" class="v10-profiles"><div class="small muted">…</div></div>');
      html += card(L('Резервные копии', 'Backups'), setRow(L('Автобэкапы профиля', 'Automatic profile backups'), sw('backupsAuto', !!(s.backups && s.backups.auto !== false)), L('Создаются при запуске и каждые 12 часов, хранятся последние 10.', 'Created on startup and every 12 hours, last 10 kept.')));
    } else if (sec === 'appearance') {
      html += card(L('Вкладки', 'Tabs'),
        setRow(L('Превью при наведении', 'Hover preview'), sw('tabHoverPreview', !(v.tabs && v.tabs.hoverPreview === false)), L('Показывает миниатюру и сведения о вкладке при наведении курсора.', 'Shows a thumbnail and tab details on hover.'))
        + setRow(L('Подсветка «тяжёлых» вкладок', 'Highlight heavy tabs'), sw('tabHeavy', !(v.tabs && v.tabs.highlightHeavy === false)), L('Вкладки с высокой нагрузкой CPU или памяти отмечаются жёлтым индикатором.', 'Tabs with high CPU or memory load are marked with a yellow indicator.')));
    } else if (sec === 'search') {
      html += card(L('Поиск по истории в омнибоксе', 'History search in omnibox'),
        setRow(L('Показывать историю в подсказках', 'Show history in suggestions'), sw('omniHistory', !(v.omnibox && v.omnibox.historyInSuggest === false)))
        + setRow(L('Подсвечивать совпадения', 'Highlight matches'), sw('omniHighlight', !(v.omnibox && v.omnibox.highlight === false))));
    } else if (sec === 'startpage') {
      html += card(L('Погода и плитки', 'Weather & tiles'),
        setRow(L('Дней прогноза погоды', 'Weather forecast days'), sel('weatherDays', (v.weather && v.weather.days) || 3, [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [7, '7']]), L('Сколько дней показывать в плашке погоды на стартовой.', 'How many days the start page weather pill shows.'))
        + '<div class="set-hint" style="padding:0 16px 10px">' + esc(L('Плитки быстрых ссылок можно перетаскивать мышью, чтобы менять порядок.', 'Drag quick link tiles to reorder them.')) + '</div>');
    } else if (sec === 'sidebar') {
      html += card(L('Вид и анимация панели', 'Sidebar look & animation'),
        setRow(L('Плавная анимация', 'Smooth animation'), sw('sbAnimate', !(v.sidebar && v.sidebar.animate === false)))
        + setRow(L('Поиск по разделу', 'Search within a section'), sw('sbSearch', !(v.sidebar && v.sidebar.search === false)), L('Поле фильтра вверху каждого раздела боковой панели.', 'A filter field on top of every sidebar section.'))
        + setRow(L('Компактный вид', 'Compact view'), sw('sbCompact', !!(v.sidebar && v.sidebar.compact)), L('Уменьшенные отступы и строки.', 'Tighter paddings and rows.')));
    } else if (sec === 'nsv') {
      const wp = (v.nsv && v.nsv.wallpaper) || '';
      html += card(L('Обои и переходы', 'Wallpaper & transitions'),
        setRow(L('Плавные переходы тем', 'Smooth theme transitions'), sw('nsvSmooth', !(v.nsv && v.nsv.smooth === false)))
        + setRow(L('Свои обои NSV', 'Custom NSV wallpaper'), '<div class="v10-wp"><button class="btn" data-v10-act="nsv-wp-upload">' + esc(L('Выбрать…', 'Choose…')) + '</button>' + (wp ? '<button class="btn" data-v10-act="nsv-wp-clear">' + esc(L('Убрать', 'Remove')) + '</button>' : '') + '</div>' + (wp ? '<div class="v10-wp-prev"><img src="' + esc(wp) + '" alt=""></div>' : ''), L('PNG, JPEG, WebP или GIF до 3 МБ. Показываются на стартовой в режиме NSV.', 'PNG, JPEG, WebP or GIF up to 3 MB. Shown on the start page in NSV mode.')));
    } else if (sec === 'privacy') {
      const fp = (v.privacy && v.privacy.fpProfile) || 'off';
      const perms = (v.privacy && v.privacy.permissions) || {};
      const log = (v.privacy && v.privacy.permLog) || [];
      const origins = Object.keys(perms);
      const permsHtml = origins.length ? origins.map((origin) => {
        const m = perms[origin] || {};
        const chips = Object.keys(m).map((p) => '<button class="btn tiny v10-perm' + (m[p] ? ' on' : '') + '" data-v10-perm="' + esc(origin) + '" data-perm="' + esc(p) + '">' + esc(p) + ': ' + (m[p] ? L('разрешено', 'allowed') : L('запрещено', 'denied')) + '</button>').join(' ');
        return '<div class="v10-perm-row"><div class="v10-perm-origin">' + esc(origin) + '</div><div class="v10-perm-chips">' + chips + '</div></div>';
      }).join('') : '<div class="small muted">' + esc(L('Решения ещё не принимались. Разрешения не из списка по умолчанию запрещаются (кроме безопасных: fullscreen, pointerLock).', 'No decisions yet. Permissions not listed are denied by default (except safe ones: fullscreen, pointerLock).')) + '</div>';
      const logHtml = log.slice(-12).reverse().map((x) => '<div class="v10-perm-log-row"><span>' + esc(fmtDT(x.ts)) + '</span><b>' + esc(x.origin) + '</b><span>' + esc(x.permission) + '</span><span class="' + (x.allowed ? 'ok' : 'bad') + '">' + (x.allowed ? L('разрешено', 'allowed') : L('запрещено', 'denied')) + '</span></div>').join('');
      html += card(L('Профиль фингерпринтинга', 'Fingerprint profile'),
        setRow(L('Профиль защиты отпечатка', 'Fingerprint protection profile'), sel('fpProfile', fp, [['off', L('Выключен', 'Off')], ['standard', L('Стандартный', 'Standard')], ['strict', L('Строгий', 'Strict')]]), L('Стандартный подменяет navigator, WebGL и canvas. Строгий дополнительно подменяет User-Agent, экран и vendor. Применяется к новым вкладкам.', 'Standard spoofs navigator, WebGL and canvas. Strict also spoofs User-Agent, screen and vendor. Applies to new tabs.')));
      html += card(L('Менеджер разрешений сайтов', 'Site permission manager'),
        setRow(L('Разрешения сайтов', 'Site permissions'), '<button class="btn" data-v10-act="perm-reset">' + esc(L('Сбросить все', 'Reset all')) + '</button>', L('Запросы сайтов (камера, микрофон, геолокация, уведомления и др.) записываются и управляются здесь.', 'Site requests (camera, microphone, geolocation, notifications, etc.) are logged and controlled here.'))
        + '<div class="v10-perms">' + permsHtml + '</div>'
        + (log.length ? '<div class="v10-perm-log"><div class="small" style="font-weight:600;margin-bottom:4px">' + esc(L('Последние запросы', 'Recent requests')) + '</div>' + logHtml + '</div>' : ''));
    } else if (sec === 'adblock') {
      html += card(L('Счётчик и журнал', 'Counter & log'),
        setRow(L('Счётчик на кнопке щита', 'Counter on the shield button'), sw('abCounter', !(v.adblock && v.adblock.counter === false)), L('Показывает число заблокированных элементов на текущей странице.', 'Shows the blocked count for the current page.'))
        + setRow(L('Журнал блокировок', 'Blocking log'), sw('abLog', !(v.adblock && v.adblock.log === false)) + ' <button class="btn" data-v10-act="ab-log-open">' + esc(L('Открыть журнал', 'Open log')) + '</button>', L('Хранит до 150 последних заблокированных запросов локально.', 'Keeps the last 150 blocked requests locally.')));
    } else if (sec === 'energy') {
      const en = v.energy || {};
      const allow = (en.allowlist || []).join('\n');
      const stats = en.stats || { suspended: 0, sessions: 0 };
      html += card(L('Автопрофиль, белый список и статистика', 'Auto profile, allowlist & stats'),
        setRow(L('Автопрофиль по питанию', 'Auto profile by power source'), sw('energyAutoPower', en.autoPower !== false), L('От батареи — «Экономия», от сети — «Сбалансировано».', 'On battery — Saver, on AC — Balanced.'))
        + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Белый список сайтов', 'Site allowlist')) + '</div><div class="set-hint">' + esc(L('По одному домену в строке: вкладки этих сайтов не усыпляются и не ставятся на паузу.', 'One domain per line: these tabs are never auto-suspended or paused.')) + '</div></div><div class="set-control" style="flex-direction:column;align-items:flex-end;gap:6px"><textarea class="textarea" rows="3" data-v10-in="energyAllow" style="width:220px">' + esc(allow) + '</textarea><button class="btn small-btn" data-v10-act="energy-allow-save">' + esc(L('Сохранить список', 'Save list')) + '</button></div></div>'
        + setRow(L('Статистика расхода', 'Usage stats'), '<span class="small muted">' + esc(L('Усыплено вкладок: ', 'Tabs suspended: ') + stats.suspended + ' · ' + L('сессий: ', 'sessions: ') + stats.sessions) + '</span>', L('Считается автоматически при усыплении вкладок.', 'Counted automatically when tabs are suspended.')));
      const vp = v.perf || {};
      html += card(L('Производительность', 'Performance'),
        setRow(L('Автосон вкладок, мин', 'Auto-sleep tabs, min'), '<input class="input num" type="number" min="0" max="240" data-v10-in="perfAutoSleep" value="' + Number(vp.autoSleepMin || 0) + '">', L('0 — выключено. Неактивные вкладки усыпляются без вопросов (белый список учитывается).', '0 — off. Inactive tabs are suspended without asking (allowlist respected).'))
        + setRow(L('Быстрый старт', 'Fast start'), sw('perfFastStart', vp.fastStart === true), L('При запуске загружается только активная вкладка, остальные подгружаются при выборе.', 'On startup only the active tab loads; others load when selected.')));
    } else if (sec === 'accessibility') {
      const ra = v.accessibility || {};
      html += card(L('Чтение и озвучка', 'Reading & speech'),
        setRow(L('Кегль в режиме чтения', 'Reader font size'), '<input class="input num" type="number" min="14" max="30" data-v10-in="readerFont" value="' + Number(ra.readerFont || 18) + '">')
        + setRow(L('Ширина колонки, px', 'Reader column width, px'), '<input class="input num" type="number" min="520" max="1100" data-v10-in="readerWidth" value="' + Number(ra.readerWidth || 760) + '">')
        + setRow(L('Тема чтения', 'Reader theme'), sel('readerTheme', ra.readerTheme || 'dark', [['dark', L('Тёмная', 'Dark')], ['sepia', L('Сепия', 'Sepia')], ['light', L('Светлая', 'Light')]]))
        + setRow(L('Озвучка по клику на абзац', 'Click a paragraph to read it aloud'), sw('ttsClick', ra.ttsClick !== false), L('В режиме чтения клик по абзацу запускает озвучку с этого места.', 'In reader mode clicking a paragraph starts reading from there.')));
    } else if (sec === 'hotkeys') {
      html += card(L('Поиск, конфликты, пресеты и экспорт', 'Search, conflicts, presets & export'),
        '<div class="v10-hk-tools"><input class="input" id="v10-hk-search" placeholder="' + esc(L('Поиск по действиям и клавишам…', 'Search actions and keys…')) + '"><span id="v10-hk-conflicts" class="v10-hk-conflicts"></span></div>'
        + '<div class="v10-hk-presets"><button class="btn small-btn" data-v10-act="hk-preset" data-preset="default">' + esc(L('Пресет: QSDEC', 'Preset: QSDEC')) + '</button><button class="btn small-btn" data-v10-act="hk-preset" data-preset="chrome">' + esc(L('Пресет: как в Chrome', 'Preset: Chrome-like')) + '</button><button class="btn small-btn" data-v10-act="hk-preset" data-preset="minimal">' + esc(L('Пресет: минимум', 'Preset: minimal')) + '</button></div>'
        + '<div class="v10-hk-io"><button class="btn small-btn" data-v10-act="hk-export">' + esc(L('Экспорт JSON', 'Export JSON')) + '</button><button class="btn small-btn" data-v10-act="hk-import">' + esc(L('Импорт JSON', 'Import JSON')) + '</button><input type="file" id="v10-hk-file" accept=".json,application/json" class="hidden"></div>');
    } else if (sec === 'downloads') {
      const d = v.downloads || {};
      html += card(L('Скорость и проверка файлов', 'Speed & file scanning'),
        setRow(L('Лимит скорости, КБ/с', 'Speed limit, KB/s'), '<input class="input num" type="number" min="0" max="1048576" data-v10-in="speedLimitKB" value="' + Number(d.speedLimitKB || 0) + '">', L('0 — без ограничения. Загрузка притормаживается, когда превышает лимит.', '0 — unlimited. Downloads are throttled when they exceed the limit.'))
        + setRow(L('Кнопка проверки Microsoft Defender', 'Microsoft Defender scan button'), sw('dlDefender', d.defender !== false), L('Проверяет завершённый файл через MpCmdRun.exe, если Defender установлен.', 'Scans a completed file via MpCmdRun.exe when Defender is installed.'))
        + setRow(L('Проверка файлов через VirusTotal', 'VirusTotal file scan'), sw('dlVirusTotal', d.vtEnabled === true), L('В списке загрузок появится кнопка VirusTotal: файл ищется в базе по SHA-256, а неизвестный файл отправляется на анализ. Нужен API-ключ VirusTotal.', 'Adds a VirusTotal button to completed downloads: the file is looked up by SHA-256 and unknown files are uploaded for analysis. Requires a VirusTotal API key.'))
        + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('API-ключ VirusTotal', 'VirusTotal API key')) + '</div><div class="set-hint">' + esc(L('Бесплатный ключ можно получить в личном кабинете virustotal.com. Ключ хранится локально в настройках профиля.', 'Get a free key in your virustotal.com account. The key is stored locally in profile settings.')) + '</div></div><div class="set-control"><input class="input" type="password" autocomplete="off" data-v10-in="vtApiKey" style="width:260px" value="" placeholder="' + esc(d.hasVtApiKey ? L('Ключ сохранён (введите новый для замены)', 'Key saved (enter a new one to replace)') : L('Вставьте API-ключ', 'Paste API key')) + '"></div></div>'
        + setRow(L('Лимит проверки VirusTotal', 'VirusTotal scan limit'), '<span class="small muted" style="max-width:370px;text-align:right">' + esc(L('до 32 МБ (0,032 ГБ) — обычная загрузка; до 650 МБ (0,65 ГБ) — через специальную ссылку для больших файлов (зависит от тарифа API-ключа VirusTotal). Файлы больше 650 МБ не загружаются: для них возможна только проверка по уже известному хэшу.', 'up to 32 MB (0.032 GB) — direct upload; up to 650 MB (0.65 GB) — via a special large-file upload URL (depends on VirusTotal API key plan). Files over 650 MB are not uploaded: only a known hash can be checked.')) + '</span>'));
    } else if (sec === 'tools') {
      html += card(L('ИИ-память и пароли', 'AI memory & passwords'),
        setRow(L('ИИ помнит настройки браузера', 'AI remembers browser settings'), sw('aiMemory', !(v.ai && v.ai.memory === false)), L('В запрос к локальному ИИ добавляется краткая сводка ваших настроек (язык, поисковик, тема и т. п.).', 'A short summary of your settings (language, search engine, theme, etc.) is added to local AI requests.'))
        + setRow(L('Автоблокировка хранилища паролей, мин', 'Password vault auto-lock, min'), '<input class="input num" type="number" min="0" max="120" data-v10-in="pwAutoLock" value="' + Number((v.passwords && v.passwords.autoLockMin) || 0) + '">', L('0 — не блокировать автоматически. Блокируется при бездействии на странице паролей.', '0 — never lock automatically. Locks after inactivity on the Passwords page.')));
    } else if (sec === 'data') {
      html += card(L('Синхронизация и обновления', 'Sync & updates'),
        setRow(L('Шифровать облачную синхронизацию', 'Encrypt cloud sync'), sw('syncEncrypt', !!(v.profiles && v.profiles.encryptOnSync)), L('При сохранении и загрузке из облака запрашивается пароль (AES-256-GCM).', 'Asks for a passphrase on upload/download (AES-256-GCM).'))
        + setRow(L('Бэкап профиля перед скачиванием обновления', 'Back up profile before downloading an update'), sw('updBackupBefore', !(v.updates && v.updates.backupBefore === false)))
        + setRow(L('Что нового и обратная связь', "What's new & feedback"), '<button class="btn" data-v10-act="whatsnew">' + esc(L('Что нового', "What's new")) + '</button> <button class="btn" data-v10-act="feedback">' + esc(L('Обратная связь', 'Feedback')) + '</button>'));
    } else if (sec === 'about') {
      html += card(L('Обновления и обратная связь', 'Updates & feedback'),
        setRow(L('Что нового', "What's new"), '<button class="btn" data-v10-act="whatsnew">' + esc(L('Открыть', 'Open')) + '</button>')
        + setRow(L('Обратная связь', 'Feedback'), '<button class="btn" data-v10-act="feedback">' + esc(L('Написать отзыв', 'Send feedback')) + '</button>', L('Открывает форму отзыва QSDEC Browser в новой вкладке.', 'Opens the QSDEC Browser feedback form in a new tab.')));
    }
    if (!html) return;
    const wrap = document.createElement('div'); wrap.className = 'v10-enh'; wrap.innerHTML = html;
    content.appendChild(wrap);
    bindV10Settings(wrap, content, sec, pageEl, tab);
    if (sec === 'general') fillProfiles(wrap);
    if (sec === 'hotkeys') bindHotkeyTools(wrap, content, pageEl, tab, sec);
  }
  function bindV10Settings(wrap, content, sec, pageEl, tab) {
    wrap.addEventListener('change', async (e) => {
      const PA = A();
      const cb = e.target.closest('[data-v10]');
      if (cb) {
        const k = cb.dataset.v10; const val = cb.checked; let patch = null;
        if (k === 'backupsAuto') patch = { backups: { auto: val } };
        else if (k === 'omniHistory') patch = { v10: { omnibox: { historyInSuggest: val } } };
        else if (k === 'omniHighlight') patch = { v10: { omnibox: { highlight: val } } };
        else if (k === 'tabHoverPreview') patch = { v10: { tabs: { hoverPreview: val } } };
        else if (k === 'tabHeavy') patch = { v10: { tabs: { highlightHeavy: val } } };
        else if (k === 'perfFastStart') patch = { v10: { perf: { fastStart: val } } };
        else if (k === 'sbAnimate') patch = { v10: { sidebar: { animate: val } } };
        else if (k === 'sbSearch') patch = { v10: { sidebar: { search: val } } };
        else if (k === 'sbCompact') patch = { v10: { sidebar: { compact: val } } };
        else if (k === 'nsvSmooth') patch = { v10: { nsv: { smooth: val } } };
        else if (k === 'abCounter') patch = { v10: { adblock: { counter: val } } };
        else if (k === 'abLog') patch = { v10: { adblock: { log: val } } };
        else if (k === 'energyAutoPower') patch = { v10: { energy: { autoPower: val } } };
        else if (k === 'ttsClick') patch = { v10: { accessibility: { ttsClick: val } } };
        else if (k === 'dlDefender') patch = { v10: { downloads: { defender: val } } };
        else if (k === 'dlVirusTotal') patch = { v10: { downloads: { vtEnabled: val } } };
        else if (k === 'aiMemory') patch = { v10: { ai: { memory: val } } };
        else if (k === 'syncEncrypt') patch = { v10: { profiles: { encryptOnSync: val } } };
        else if (k === 'updBackupBefore') patch = { v10: { updates: { backupBefore: val } } };
        if (patch) {
          try {
            await PA.saveSettings(patch); applyChrome(); updateAbButton();
            if (k === 'sbSearch' || k === 'sbCompact' || k === 'sbAnimate') { if (PA.refreshSidebar) PA.refreshSidebar(); }
          } catch {}
        }
        return;
      }
      const sl = e.target.closest('[data-v10-sel]');
      if (sl) {
        const k = sl.dataset.v10Sel; const val = sl.value; let patch = null;
        if (k === 'weatherDays') patch = { v10: { weather: { days: Number(val) || 3 } } };
        else if (k === 'fpProfile') patch = { v10: { privacy: { fpProfile: val } } };
        else if (k === 'readerTheme') patch = { v10: { accessibility: { readerTheme: val } } };
        if (patch) { try { await PA.saveSettings(patch); applyChrome(); } catch {} }
        return;
      }
      const inp = e.target.closest('[data-v10-in]');
      if (inp) {
        const k = inp.dataset.v10In; let patch = null;
        if (k === 'readerFont') patch = { v10: { accessibility: { readerFont: Number(inp.value) || 18 } } };
        else if (k === 'readerWidth') patch = { v10: { accessibility: { readerWidth: Number(inp.value) || 760 } } };
        else if (k === 'speedLimitKB') patch = { v10: { downloads: { speedLimitKB: Math.max(0, Number(inp.value) || 0) } } };
        else if (k === 'vtApiKey') { const vtk = String(inp.value || '').trim().slice(0, 200); if (!vtk) return; patch = { v10: { downloads: { vtApiKey: vtk } } }; }
        else if (k === 'pwAutoLock') patch = { v10: { passwords: { autoLockMin: Math.max(0, Number(inp.value) || 0) } } };
        else if (k === 'perfAutoSleep') patch = { v10: { perf: { autoSleepMin: Math.max(0, Math.min(240, Number(inp.value) || 0)) } } };
        if (patch) { try { await PA.saveSettings(patch); } catch {} }
      }
    });
    wrap.addEventListener('click', async (e) => {
      const PA = A();
      const actBtn = e.target.closest('[data-v10-act]');
      if (actBtn) {
        const act = actBtn.dataset.v10Act;
        if (act === 'nsv-wp-upload') uploadWallpaper();
        else if (act === 'nsv-wp-clear') { await PA.saveSettings({ v10: { nsv: { wallpaper: '' } } }); PA.rerenderSettings(); }
        else if (act === 'ab-log-open') openBlockLog();
        else if (act === 'energy-allow-save') {
          const ta = wrap.querySelector('[data-v10-in="energyAllow"]');
          const hosts = String(ta ? ta.value : '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '')).filter((h) => h && h.includes('.'));
          await PA.saveSettings({ v10: { energy: { allowlist: Array.from(new Set(hosts)).slice(0, 300) } } });
          PA.toast(L('Белый список сохранён', 'Allowlist saved'), 'ok');
        } else if (act === 'perm-reset') {
          const ok = await PA.confirmModal({ title: L('Сбросить все разрешения сайтов?', 'Reset all site permissions?'), okLabel: L('Сбросить', 'Reset'), danger: true });
          if (ok) { await PA.saveSettings({ v10: { privacy: { permissions: {}, permLog: [] } } }); PA.rerenderSettings(); }
        } else if (act === 'whatsnew') openWhatsNew();
        else if (act === 'feedback') openFeedback();
        else if (act === 'hk-preset') applyHotkeyPreset(actBtn.dataset.preset);
        else if (act === 'hk-export') exportHotkeys();
        else if (act === 'hk-import') { const f = wrap.querySelector('#v10-hk-file'); if (f) f.click(); }
        return;
      }
      const pb = e.target.closest('[data-v10-perm]');
      if (pb) {
        const origin = pb.dataset.v10Perm; const perm = pb.dataset.perm;
        const cur = (V().privacy && V().privacy.permissions) || {};
        const curVal = !!(cur[origin] && cur[origin][perm]);
        try {
          const updated = await PA.invoke('perm:set', { origin, permission: perm, allowed: !curVal });
          if (updated) PA.applySettings(updated, { external: false });
          PA.rerenderSettings();
        } catch {}
      }
    });
  }

  async function uploadWallpaper() {
    const PA = A();
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp'; input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const f = input.files && input.files[0]; try { input.remove(); } catch {}
      if (!f) return;
      if (!/^image\//i.test(f.type) || f.size > 3 * 1024 * 1024) { PA.toast(L('Файл слишком большой (макс. 3 МБ)', 'File is too large (max 3 MB)'), 'error'); return; }
      const reader = new FileReader();
      reader.onload = async () => {
        await PA.saveSettings({ v10: { nsv: { wallpaper: String(reader.result || '') } } });
        PA.toast(L('Обои NSV обновлены', 'NSV wallpaper updated'), 'ok');
        PA.rerenderSettings();
      };
      reader.onerror = () => PA.toast(L('Не удалось прочитать файл', 'Failed to read file'), 'error');
      reader.readAsDataURL(f);
    });
    input.click();
  }

  async function fillProfiles(wrap) {
    const PA = A(); const box = wrap.querySelector('#v10-profiles-list'); if (!box) return;
    let list = [];
    try { list = await PA.invoke('profiles:list'); } catch {}
    PA.state.profiles = Array.isArray(list) ? list : [];
    const ICONS = ['', '🦊', '🐱', '🚀', '🌙', '⭐', '🔥', '🧊', '🎯', '💼', '🎮', '📚'];
    box.innerHTML = PA.state.profiles.map((p, i) => '<div class="v10-profile-row' + (p.active ? ' active' : '') + '"><button class="v10-profile-ic" data-v10-prof-ic="' + i + '" title="' + esc(L('Сменить иконку', 'Change icon')) + '">' + esc(p.icon || '👤') + '</button><div class="v10-profile-name">' + esc(p.name) + (p.active ? ' <span class="chip">' + esc(L('активный', 'active')) + '</span>' : '') + '</div>' + (p.active ? '' : '<button class="btn small-btn" data-v10-prof-switch="' + i + '">' + esc(L('Переключить', 'Switch')) + '</button>') + '</div>').join('') || '<div class="small muted">' + esc(L('Профили не найдены', 'No profiles found')) + '</div>';
    box.querySelectorAll('[data-v10-prof-switch]').forEach((b) => b.addEventListener('click', async () => {
      const p = PA.state.profiles[Number(b.dataset.v10ProfSwitch)]; if (!p) return;
      const ok = await PA.confirmModal({ title: L('Переключиться на профиль ', 'Switch to profile ') + p.name + '?', text: L('Браузер перезапустится с выбранным профилем.', 'The browser will restart with the selected profile.'), okLabel: L('Переключить', 'Switch') });
      if (!ok) return;
      const r = await PA.invoke('profiles:relaunch', { action: 'switch', dir: p.dir });
      if (r && r.error) PA.toast(r.error, 'error');
    }));
    box.querySelectorAll('[data-v10-prof-ic]').forEach((b) => b.addEventListener('click', async () => {
      const i = Number(b.dataset.v10ProfIc); const p = PA.state.profiles[i]; if (!p) return;
      const curIdx = ICONS.indexOf(p.icon || '');
      const next = ICONS[(curIdx + 1) % ICONS.length];
      const r = await PA.invoke('profiles:icon:set', { name: p.name, icon: next });
      if (r && r.ok) { PA.state.profiles = r.list || PA.state.profiles; fillProfiles(wrap); }
    }));
  }

  function bindHotkeyTools(wrap, content, pageEl, tab, sec) {
    const PA = A();
    const search = wrap.querySelector('#v10-hk-search');
    const rows = () => Array.from(content.querySelectorAll('.hk-row'));
    const applyFilter = () => {
      const q = String((search && search.value) || '').trim().toLowerCase();
      for (const r of rows()) r.classList.toggle('hidden', !!q && !r.textContent.toLowerCase().includes(q));
    };
    if (search) search.addEventListener('input', applyFilter);
    const markConflicts = () => {
      const hk = S().hotkeys || {};
      const seen = new Map(); const dups = new Set();
      for (const k of Object.keys(hk)) {
        const h = hk[k]; if (!h || h.enabled === false || !h.accel) continue;
        const a = String(h.accel).toUpperCase();
        if (seen.has(a)) { dups.add(a); dups.add(String(hk[seen.get(a)].accel).toUpperCase()); } else seen.set(a, k);
      }
      const conflictIds = new Set();
      for (const k of Object.keys(hk)) {
        const h = hk[k];
        if (h && h.enabled !== false && h.accel && dups.has(String(h.accel).toUpperCase())) conflictIds.add(k);
      }
      for (const r of rows()) {
        const b = r.querySelector('[data-action="hotkey-record"]'); if (!b) continue;
        r.classList.toggle('hk-conflict', conflictIds.has(b.dataset.id));
      }
      const el = wrap.querySelector('#v10-hk-conflicts');
      if (el) el.textContent = dups.size ? L('Конфликты клавиш: ', 'Key conflicts: ') + Array.from(dups).join(', ') : '';
    };
    markConflicts();
    const f = wrap.querySelector('#v10-hk-file');
    if (f) f.addEventListener('change', () => {
      const file = f.files && f.files[0]; try { f.value = ''; } catch {}
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const obj = JSON.parse(String(reader.result || '{}'));
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('bad');
          const base = PA.hotkeyDefaults();
          const next = {}; let n = 0;
          for (const k of Object.keys(base)) {
            if (obj[k] && typeof obj[k] === 'object') { next[k] = { accel: typeof obj[k].accel === 'string' ? obj[k].accel.slice(0, 40) : base[k].accel, enabled: obj[k].enabled !== false }; n++; }
            else next[k] = base[k];
          }
          if (!n) throw new Error('empty');
          await PA.applyHotkeys(next);
          PA.toast(L('Горячие клавиши импортированы', 'Hotkeys imported'), 'ok');
          PA.rerenderSettings();
        } catch { PA.toast(L('Некорректный файл горячих клавиш', 'Invalid hotkeys file'), 'error'); }
      };
      reader.readAsText(file);
    });
    try {
      if (PA.state._hkObs && PA.state._hkObs.disconnect) PA.state._hkObs.disconnect();
      const obs = new MutationObserver(() => { clearTimeout(obs._t); obs._t = setTimeout(markConflicts, 120); });
      obs.observe(content, { subtree: true, childList: true, characterData: true, attributes: true });
      PA.state._hkObs = obs;
    } catch {}
  }

  async function applyHotkeyPreset(kind) {
    const PA = A();
    const base = PA.hotkeyDefaults();
    if (kind === 'chrome') {
      for (let i = 1; i <= 9; i++) { base['tab' + i].accel = 'Ctrl+' + i; base['quickLink' + i].accel = 'Alt+' + i; }
    } else if (kind === 'minimal') {
      for (const k of Object.keys(base)) base[k].enabled = false;
      for (const id of ['newTab', 'closeTab', 'reopenClosed', 'focusAddress', 'find', 'reload']) base[id].enabled = true;
    }
    await PA.applyHotkeys(base);
    PA.toast(L('Пресет применён: ', 'Preset applied: ') + (kind === 'chrome' ? 'Chrome' : kind === 'minimal' ? L('минимум', 'minimal') : 'QSDEC'), 'ok');
    PA.rerenderSettings();
  }
  async function exportHotkeys() {
    const PA = A();
    const r = await PA.invoke('app:saveTextFile', { defaultName: 'qsdec-hotkeys.json', content: JSON.stringify(S().hotkeys || {}, null, 2), filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r && r.ok) PA.toast(L('Экспортировано: ', 'Exported: ') + r.path, 'ok');
  }
  // ---------- Что нового ----------
  const CHANGELOG_100 = [
    ["Новые возможности: перевод страниц", "Добавлена кнопка перевода на панели инструментов и раздел «Продуктивность → Перевод страниц». Доступны 8 языков перевода, автоперевод для выбранного сайта, возврат оригинала повторным нажатием и кэш переводов. В приватных окнах перевод отключён, чтобы не отправлять текст страницы во внешний сервис."],
    ["Новые возможности: отложенные вкладки", "В контекстном меню вкладки появился пункт «Отложить вкладку»: на 15/30 минут, 1/3 часа или до завтра 9:00. Вкладка закрывается и не занимает память, а в назначенный срок открывается снова с уведомлением; список отложенных доступен в разделе «Продуктивность → Отложенные вкладки»."],
    ["Новые возможности: сессии и группы вкладок", "Раздел «Продуктивность → Сессии и группы»: сохранение текущих вкладок с закреплением и группами, открытие сессии одной кнопкой, удаление и список групп с количеством вкладок и переходом к группе."],
    ["Новые возможности: фокус-блокировка сайтов", "Раздел «Фокус-блокировка сайтов»: список отвлекающих доменов, таймер на 15/30/45/60/90/120 минут, блокировка доменов и поддоменов, экран блокировки вместо сайта и возможность завершить сессию досрочно."],
    ["Новые возможности: правила для сайтов", "Раздел «Правила для сайтов»: для домена задаются масштаб страницы (50–200%), тёмная или светлая тема, собственный CSS, блокировка рекламы и разрешения (камера, микрофон, уведомления, геолокация). Правила сохраняются и применяются при открытии сайта."],
    ["Новые возможности: монитор ресурсов вкладок", "Раздел «Монитор ресурсов»: память и CPU по каждой вкладке, общая память браузера, сортировка по нагрузке и кнопки «Открыть», «Усыпить», «Закрыть». Опрос выполняется только пока окно монитора открыто."],
    ["Новые возможности: пароли и автозаполнение", "Ленивая панель «Пароли и автозаполнение»: включение менеджера, создание и разблокировка локального шифрованного хранилища, добавление записей, подстановка логина и пароля в форму активной страницы, безопасное копирование с очисткой буфера через 30 секунд."],
    ["Новые возможности: скриншот с разметкой", "Редактор скриншотов: кисть, стрелка, рамка, чёрный прямоугольник, мозаика для скрытия личных данных, текст, обрезка, отмена, копирование и сохранение в PNG."],
    ["Новые возможности: синхронизация устройств", "Раздел «Синхронизация устройств»: экспорт и импорт шифрованного файла профиля (AES-256-GCM), LocalSync с Android по Wi-Fi (проверка связи, отправка и загрузка) и быстрый переход к настройкам WebDAV."],
    ["Ленивая загрузка и производительность", "Новый модуль продуктивности v17.js не загружается при старте: стили подключаются при первом открытии, фоновые таймеры и правила — только при наличии сохранённых данных, монитор опрашивает вкладки только при открытом окне. Новых IPC-каналов не добавлено. Сохранены ленивая загрузка QR-генератора, адаптивный memory saver, пауза таймеров в скрытом окне и очистка памяти."],
    ["Исправлено: меню и подменю", "Исправлены подменю в меню ⋮ («QSDEC-инструменты», «Продуктивность», «Рабочие пространства» и другие): у правого края окна они открываются слева и больше не перекрывают родительское меню; добавлена задержка наведения, корректные клики по родителю и пунктам, поддержка вложенных подменю, прокрутка длинных списков, подсветка активного пункта и очистка состояния при закрытии."],
    ["Исправлено: интерфейс, установщик и системные детали", "Исправлены имя процесса и иконка в Диспетчере задач — Qsdec Browser; калькулятор открывается поверх стартовой страницы; виджет погоды компактный, прогноз раскрывается при наведении; клик по активной кнопке раздела сворачивает боковую панель; устранены белый текст на белом фоне и ошибки выбора режима в установщике."],
    ["Сборки для macOS и Linux", "Подготовлены сборки 1.5.0: macOS ZIP с QSDEC Browser.app для x64 и arm64 (иконка 256/512/1024, POSIX-симлинки и права, исправленный ElectronAsarIntegrity), Linux .tar.gz и .deb для x64 и arm64 (права запуска, chrome-sandbox 4755, .desktop, иконка, postinst). macOS-сборки не подписаны и не нотаризованы; .dmg, AppImage и RPM не создавались. Инструкции — в README-macOS-Linux.txt."],
    ["Кроссплатформенная адаптация", "main/preload/renderer адаптированы под Windows, Linux и macOS: иконки, title bar, горячие клавиши, жизненный цикл macOS, пути импорта закладок, корректное отключение Windows-only Defender/OCR. pack.js учитывает целевую платформу; добавлены icon.icns и упаковочные скрипты для macOS и Linux."],
    ["Правовые документы и лицензирование", "Актуальные редакции EULA (8), Политики конфиденциальности (6), Лицензии (6), SOURCE-CODE-LICENSE (2) и THIRD-PARTY-NOTICES (8) от 25.12.2026, версия 2026-12-25.5; автор dmitriyrp_ru, контакт qsdec.ru@gmail.com; личное некоммерческое использование бесплатно, коммерческое — по письменному разрешению (тема «Коммерческая лицензия»); распространение без разрешения запрещено; автоматические сетевые запросы включаются только с согласия; данные пользователя хранятся на устройстве."],
    ["Оформление, раскладка и инструменты 1.5.0", "Свои цвета акцента, фона, панелей и границ; отдельные фоны основного окна и боковой панели с редактором кадрирования; плотность, шрифт, скругления, тени и анимации; раскладка стартовой страницы и панели инструментов; обновления по кнопке; компактная погода и калькулятор; VirusTotal для загрузок с лимитами; редактор боковой панели."],
    ["Безопасность, вкладки, заметки и ИИ", "Усиленное хранилище паролей (мастер-пароль, смена, сокращённое время жизни расшифрованных данных), отчёт по сайту, скриншот со скрытием ПДн, изолированные профили сайтов, тёмная тема сайтов и правила «когда → тогда»; Split View, менеджер вкладок, снимки сессий, PWA-окна; Markdown-заметки с [[ссылками]], PDF-заметки, веб-клиппер; Лаборатория страницы, сниппеты ввода, очередь загрузок, PiP; ИИ-агент по вкладкам, голосовые команды, умные подборки; заголовок Sec-GPC, диагностика и резервные копии."],
    ["Важно", "Сборки macOS не подписаны и не нотаризованы — при первом запуске может понадобиться «Открыть» через контекстное меню или команда xattr. Пакеты для macOS и Linux собраны на Windows и проверены структурно; запуск на реальных macOS/Linux не выполнялся. Предыдущие два релиза отозваны и удалены из-за критических ошибок; используйте QSDEC Browser 1.5.0."],
  ];
  function openWhatsNew() {
    const PA = A();
    const ver = (PA.state.shared && PA.state.shared.version) || '1.5.0';
    if (window.V11 && typeof V11.openWhatsNew11 === 'function') {
      V11.openWhatsNew11();
      if ((V().updates || {}).seenVersion !== ver) { PA.saveSettings({ v10: { updates: { seenVersion: ver } } }).catch(() => {}); }
      return;
    }
    if (window.QSDECLazy && typeof QSDECLazy.call === 'function' && window.V11) {
      QSDECLazy.call('v11tools', 'openWhatsNew11').then(() => {
        if ((V().updates || {}).seenVersion !== ver) { PA.saveSettings({ v10: { updates: { seenVersion: ver } } }).catch(() => {}); }
      }).catch(() => {});
      return;
    }
    const root = document.getElementById('modal-root'); if (!root) return;
    const rows = CHANGELOG_100.map(([h, t]) => '<div class="wn-row"><div class="wn-h">' + esc(h) + '</div><div class="wn-t">' + esc(t) + '</div></div>').join('');
    root.innerHTML = '<div class="modal-backdrop"><div class="modal-card wn-card"><div class="pa-head"><span class="modal-title">' + esc(L('Что нового в QSDEC Browser ', "What's new in QSDEC Browser ") + esc(ver)) + '</span><button class="icon-btn small" data-wn="close">' + svg('close', 16) + '</button></div>'
      + '<div class="wn-sub">' + esc(L('Обновление 1.5.0: 9 новых возможностей продуктивности, ленивая загрузка, исправление меню и подменю, сборки для macOS и Linux, правовые документы, безопасность, новые вкладки, заметки, ИИ-инструменты и установщик.', '1.5.0 update: 9 new productivity features, lazy loading, menu/submenu fixes, macOS and Linux builds, legal documents, security, new tabs, notes, AI tools and installer.')) + '</div><div class="dup-list wn-list">' + rows + '</div>'
      + '<div class="modal-actions"><button class="btn primary" data-wn="close2">' + esc(L('Отлично', 'Great')) + '</button></div></div></div>';
    const done = () => { root.innerHTML = ''; };
    root.querySelectorAll('[data-wn="close"],[data-wn="close2"]').forEach((b) => b.addEventListener('click', done));
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done(); });
    if ((V().updates || {}).seenVersion !== ver) { PA.saveSettings({ v10: { updates: { seenVersion: ver } } }).catch(() => {}); }
  }
  function openFeedback() {
    const PA = A();
    if (PA && typeof PA.openUrlNewTab === 'function') {
      PA.openUrlNewTab(FEEDBACK_FORM_URL, { activate: true });
      return;
    }
    if (PA && typeof PA.invoke === 'function') {
      PA.invoke('app:openExternal', FEEDBACK_FORM_URL).catch(() => {});
    }
  }

  // ---------- Пользовательские скрипты: редактор, установка по ссылке, горячие клавиши ----------
  async function syncScripts() {
    try {
      const list = await A().invoke('scripts:list');
      scriptsCache = Array.isArray(list) ? list : [];
      try { localStorage.setItem('qsdec_user_scripts', JSON.stringify(scriptsCache.map((s) => ({ name: s.name, match: s.match, pattern: s.match, code: s.code, enabled: s.enabled !== false })))); } catch {}
    } catch {}
  }
  function scriptMatches(script, url) {
    const pat = String(script.match || '').trim(); if (!pat) return false;
    try { return new RegExp(pat, 'i').test(url || ''); } catch { return String(url || '').includes(pat); }
  }
  function runScript(script) {
    const PA = A(); const tab = PA.activeWebTab ? PA.activeWebTab() : null;
    if (!tab || !tab.webview) { PA.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    if (!scriptMatches(script, tab.url)) { PA.toast(L('Скрипт не подходит для этой страницы', 'Script does not match this page'), 'error'); return; }
    try { tab.webview.executeJavaScript(String(script.code || ''), true).catch(() => {}); PA.toast(L('Скрипт выполнен: ', 'Script executed: ') + (script.name || ''), 'ok'); } catch {}
  }
  function handleScriptHotkey(e) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return false;
    const accel = accelOf(e); if (!accel) return false;
    const sc = scriptsCache.find((s) => s && s.enabled !== false && s.hotkey && String(s.hotkey).toUpperCase() === accel.toUpperCase());
    if (!sc) return false;
    runScript(sc); return true;
  }
  async function openScriptsManager() {
    const PA = A(); const root = document.getElementById('modal-root'); if (!root) return;
    await syncScripts();
    const rows = scriptsCache.map((s) => '<div class="engine-row sc-row"><div class="er-name" style="flex:1">' + esc(s.name || s.id) + '<div class="small muted">' + esc(s.match || '—') + (s.hotkey ? ' · <span class="kbd">' + esc(s.hotkey) + '</span>' : '') + '</div></div><label class="chk-inline"><input type="checkbox" data-sc-tog="' + esc(s.id) + '"' + (s.enabled !== false ? ' checked' : '') + '> ' + esc(L('вкл', 'on')) + '</label><button class="btn small-btn" data-sc-edit="' + esc(s.id) + '">' + esc(L('Редактор', 'Editor')) + '</button><button class="btn small-btn" data-sc-run="' + esc(s.id) + '">' + esc(L('Запустить', 'Run')) + '</button><button class="btn small-btn" data-sc-del="' + esc(s.id) + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('');
    root.innerHTML = '<div class="modal-backdrop"><div class="modal-card dup-modal"><div class="pa-head"><span class="modal-title">' + esc(L('Пользовательские скрипты', 'User scripts')) + '</span><button class="icon-btn small" data-scm="close">' + svg('close', 16) + '</button></div>'
      + '<div class="set-hint">' + esc(L('Скрипт выполняется на страницах, подходящих под шаблон (regex или часть URL). Установить можно по ссылке, горячая клавиша запускает скрипт на активной вкладке.', 'A script runs on pages matching the pattern (regex or URL substring). Install by URL; a hotkey runs it on the active tab.')) + '</div>'
      + '<div class="dup-list">' + (rows || '<div class="small muted">' + esc(L('Скриптов нет', 'No scripts yet')) + '</div>') + '</div>'
      + '<div class="modal-actions"><button class="btn" data-scm="install">' + esc(L('Установить по ссылке', 'Install by URL')) + '</button><button class="btn primary" data-scm="add">' + esc(L('Добавить скрипт', 'Add script')) + '</button><button class="btn" data-scm="close2">' + esc(L('Закрыть', 'Close')) + '</button></div></div></div>';
    const close = () => { root.innerHTML = ''; };
    root.querySelectorAll('[data-scm="close"],[data-scm="close2"]').forEach((b) => b.addEventListener('click', close));
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    root.querySelector('[data-scm="add"]').addEventListener('click', () => openScriptEditor(null));
    root.querySelector('[data-scm="install"]').addEventListener('click', () => openScriptEditor({ name: '', match: '', code: '', updateUrl: '', hotkey: '', _install: true }));
    root.querySelectorAll('[data-sc-tog]').forEach((cb) => cb.addEventListener('change', async () => {
      const s = scriptsCache.find((x) => x.id === cb.dataset.scTog); if (!s) return;
      await PA.invoke('scripts:save', Object.assign({}, s, { enabled: cb.checked })); await syncScripts();
    }));
    root.querySelectorAll('[data-sc-edit]').forEach((b) => b.addEventListener('click', () => { const s = scriptsCache.find((x) => x.id === b.dataset.scEdit); if (s) openScriptEditor(s); }));
    root.querySelectorAll('[data-sc-run]').forEach((b) => b.addEventListener('click', () => { const s = scriptsCache.find((x) => x.id === b.dataset.scRun); if (s) runScript(s); }));
    root.querySelectorAll('[data-sc-del]').forEach((b) => b.addEventListener('click', async () => { await PA.invoke('scripts:delete', { id: b.dataset.scDel }); await syncScripts(); openScriptsManager(); }));
  }
  function openScriptEditor(script) {
    const PA = A(); const root = document.getElementById('modal-root'); if (!root) return;
    const s = script || {};
    root.innerHTML = '<div class="modal-backdrop"><div class="modal-card sc-editor-card"><div class="pa-head"><span class="modal-title">' + esc(s.id ? L('Редактор скрипта', 'Script editor') : L('Новый скрипт', 'New script')) + '</span><button class="icon-btn small" data-sce="cancel">' + svg('close', 16) + '</button></div>'
      + (s._install ? '<div class="set-hint">' + esc(L('Вставьте ссылку на .js или .user.js — код загрузится автоматически.', 'Paste a link to a .js or .user.js file — the code will be fetched automatically.')) + '</div>' : '')
      + '<div class="sc-form"><div class="sc-row"><label>' + esc(L('Название', 'Name')) + '</label><input class="input" id="sce-name" value="' + esc(s.name || '') + '"></div>'
      + '<div class="sc-row"><label>' + esc(L('Разрешённые сайты (regex/URL)', 'Allowed sites (regex/URL)')) + '</label><input class="input" id="sce-match" value="' + esc(s.match || '') + '"></div>'
      + '<div class="sc-row"><label>' + esc(L('Ссылка для установки / обновления', 'Install / update URL')) + '</label><input class="input" id="sce-url" value="' + esc(s.updateUrl || '') + '"><button class="btn small-btn" id="sce-fetch">' + esc(L('Загрузить по ссылке', 'Fetch from URL')) + '</button></div>'
      + '<div class="sc-row"><label>' + esc(L('Горячая клавиша', 'Hotkey')) + '</label><input class="input" id="sce-hotkey" readonly value="' + esc(s.hotkey || '') + '" placeholder="' + esc(L('Нажмите сочетание…', 'Press a combo…')) + '"><button class="btn small-btn" id="sce-hotkey-clear">' + esc(L('Очистить', 'Clear')) + '</button></div>'
      + '<div class="sc-row sc-row-col"><label>' + esc(L('Код JavaScript', 'JavaScript code')) + '</label><textarea class="textarea code-editor" id="sce-code" rows="12" spellcheck="false">' + esc(s.code || '') + '</textarea></div></div>'
      + '<div class="modal-actions"><button class="btn" data-sce="cancel2">' + esc(L('Отмена', 'Cancel')) + '</button><button class="btn primary" data-sce="save">' + esc(L('Сохранить', 'Save')) + '</button></div></div></div>';
    const q = (x) => root.querySelector(x);
    const hkIn = q('#sce-hotkey'); let capturing = false;
    hkIn.addEventListener('focus', () => { capturing = true; });
    hkIn.addEventListener('blur', () => { capturing = false; });
    hkIn.addEventListener('keydown', (e) => {
      if (!capturing) return; e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { hkIn.value = ''; hkIn.blur(); return; }
      const a = accelOf(e); if (a) { hkIn.value = a; hkIn.blur(); }
    });
    q('#sce-hotkey-clear').addEventListener('click', () => { hkIn.value = ''; });
    const fetchUrl = async () => {
      const url = q('#sce-url').value.trim(); if (!url) { PA.toast(L('Укажите ссылку', 'Enter a URL'), 'error'); return; }
      q('#sce-fetch').disabled = true;
      const r = await PA.invoke('scripts:fetch', { url });
      q('#sce-fetch').disabled = false;
      if (r && r.ok) {
        q('#sce-code').value = r.code || '';
        if (!q('#sce-name').value.trim()) { try { const u = new URL(url); q('#sce-name').value = decodeURIComponent(u.pathname.split('/').pop() || u.hostname).replace(/\.user\.js$|\.js$/i, '') || u.hostname; } catch {} }
        if (!q('#sce-match').value.trim()) { const m = String(r.code || '').match(/@match\s+(\S+)/); if (m) q('#sce-match').value = m[1]; }
        PA.toast(L('Код загружен', 'Code fetched'), 'ok');
      } else PA.toast((r && r.error) || L('Не удалось загрузить', 'Fetch failed'), 'error');
    };
    q('#sce-fetch').addEventListener('click', fetchUrl);
    const cancel = () => { root.innerHTML = ''; openScriptsManager(); };
    root.querySelectorAll('[data-sce="cancel"],[data-sce="cancel2"]').forEach((b) => b.addEventListener('click', cancel));
    q('[data-sce="save"]').addEventListener('click', async () => {
      const code = q('#sce-code').value; if (!String(code).trim()) { PA.toast(L('Код не может быть пустым', 'Code cannot be empty'), 'error'); return; }
      const item = { id: s.id, name: q('#sce-name').value.trim() || 'Script', match: q('#sce-match').value.trim(), updateUrl: q('#sce-url').value.trim(), hotkey: hkIn.value.trim(), code, enabled: true };
      await PA.invoke('scripts:save', item); await syncScripts();
      openScriptsManager();
    });
    if (s._install) setTimeout(() => { try { q('#sce-url').focus(); } catch {} }, 40);
    else setTimeout(() => { try { q('#sce-code').focus(); } catch {} }, 40);
  }

  // ---------- Фильтр по разделу боковой панели ----------
  function attachSidebarFilter(body, sec) {
    const PA = A();
    const v = V();
    try { if (PA.state._sbFilterObs) { PA.state._sbFilterObs.disconnect(); PA.state._sbFilterObs = null; } } catch {}
    if (!body || (v.sidebar && v.sidebar.search === false)) return;
    if (['bookmarks', 'notes', 'tabs'].includes(sec)) return;
    const key = 'v10_' + sec;
    const getQ = () => (PA.state.sbQuery && PA.state.sbQuery[key]) || '';
    const setQ = (val) => { try { if (PA.state.sbQuery) PA.state.sbQuery[key] = val; } catch {} };
    const apply = () => {
      const input = body.querySelector('.v10-sb-filter');
      const q = input ? input.value.trim().toLowerCase() : '';
      for (const el of Array.from(body.children)) {
        if (el === input || el.classList.contains('v10-sb-filter')) continue;
        if (!q) { el.classList.remove('hidden'); continue; }
        if (el.classList.contains('sb-empty') || el.classList.contains('sb-link')) { el.classList.add('hidden'); continue; }
        el.classList.toggle('hidden', !String(el.textContent || '').toLowerCase().includes(q));
      }
    };
    const ensure = () => {
      if (!document.body.contains(body)) return null;
      let input = body.querySelector('.v10-sb-filter');
      if (!input) {
        input = document.createElement('input');
        input.className = 'input sb-search v10-sb-filter';
        input.placeholder = L('Фильтр по разделу…', 'Filter section…');
        input.value = getQ();
        input.addEventListener('input', () => { setQ(input.value); apply(); });
        body.insertBefore(input, body.firstChild);
      }
      return input;
    };
    ensure();
    apply();
    try {
      const obs = new MutationObserver(() => {
        if (!document.body.contains(body)) { try { obs.disconnect(); } catch {} return; }
        ensure(); apply();
      });
      obs.observe(body, { childList: true });
      PA.state._sbFilterObs = obs;
    } catch {}
  }

  // ---------- Инициализация ----------
  function init() {
    if (init._done) return; init._done = true;
    try {
      window.PF.openScriptsManager = openScriptsManager;
      window.PA.openBlockLog = openBlockLog;
      window.PA.openWhatsNew = openWhatsNew;
      window.PA.openFeedback = openFeedback;
      window.PA.showBlockMenu = openAbMenu;
    } catch {}
    applyChrome();
    syncScripts();
    try {
      const P = window.qsdec;
      if (P && P.on) P.on('power:source', (d) => onPowerSource(d));
    } catch {}
    try { const btn = document.getElementById('btn-adblock'); if (btn) btn.addEventListener('click', openAbMenu); } catch {}
    updateAbButton();
    try { A().invoke('power:get').then((r) => { if (r && r.onBattery) onPowerSource(r); }).catch(() => {}); } catch {}
    try { A().invoke('profiles:list').then((list) => { A().state.profiles = Array.isArray(list) ? list : []; }).catch(() => {}); } catch {}
    setTimeout(() => {
      try {
        const st = A().state; const ver = (st.shared && st.shared.version) || '1.5.0';
        const v = V();
        if (st.settings && st.settings.firstRunDone && v.updates && v.updates.seenVersion !== ver) openWhatsNew();
      } catch {}
    }, 1500);
  }

  Object.assign(PF3, {
    init, onSettings, applyChrome, enhanceSettings, scheduleTabPreview, hideTabPreview,
    toggleCompareSel, openCompare, pushBlockLog, updateAbButton, openBlockLog, onPowerSource,
    handleScriptHotkey, syncScripts, attachSidebarFilter, openScriptsManager, openScriptEditor,
    openWhatsNew, openFeedback, accelOf,
  });
  window.PF3 = PF3;
  try {
    if (window.PA) {
      window.PA.openBlockLog = openBlockLog; window.PA.openWhatsNew = openWhatsNew;
      window.PA.openFeedback = openFeedback; window.PA.showBlockMenu = openAbMenu;
    }
  } catch {}
  // Страховка от гонки загрузки скриптов: если app.js вызвал init() до появления PF3
  let autoInitTries = 0;
  const autoInitTimer = setInterval(() => {
    try {
      if (init._done) { clearInterval(autoInitTimer); return; }
      if (window.PA && window.PA.state && window.PA.state.settings && window.PA.state.settings.v10) { clearInterval(autoInitTimer); init(); }
    } catch {}
    if (++autoInitTries > 150) clearInterval(autoInitTimer);
  }, 200);
})();
