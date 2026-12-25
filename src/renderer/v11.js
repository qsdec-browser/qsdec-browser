/* QSDEC Browser 1.1.0 — ядро новых возможностей: настройки, омнибокс, вкладки, заметки, темы, блокировка */
'use strict';
(function () {
  const A = () => window.PA;
  const L = (ru, en) => ((window.PA && PA.state && PA.state.lang === 'en') ? en : ru);
  const esc = (s) => PA.esc(s == null ? '' : s);
  const svg = (n, s) => PA.svg(n, s || 16);
  const S = () => ((window.PA && PA.state && PA.state.settings) || {});
  const V = () => (S().v11 || {});
  const inv = (c, ...a) => PA.invoke(c, ...a);
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const modalRoot = () => document.getElementById('modal-root');
  const V11 = {};
  window.V11 = V11;

  V11.modal = function (html, opts) {
    const root = modalRoot(); if (!root) return null;
    root.innerHTML = '<div class="modal-backdrop"><div class="modal-card v11-modal ' + ((opts && opts.cls) || '') + '">' + html + '</div></div>';
    const card = root.querySelector('.modal-card');
    const close = () => { root.innerHTML = ''; };
    const bd = root.querySelector('.modal-backdrop');
    if (bd) bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    qa('[data-close]', card).forEach((b) => b.addEventListener('click', close));
    return { root, card, close };
  };
  V11.head = function (title) { return '<div class="pa-head"><span class="modal-title">' + esc(title) + '</span><button class="icon-btn small" data-close>' + svg('close', 16) + '</button></div>'; };
  V11.toast = (m, k) => { try { PA.toast(m, k || 'info'); } catch {} };
  V11.save = function (patch) { return PA.saveSettings({ v11: patch }).then((st) => { applyUi(); return st; }); };
  function nest(path, val) {
    const ks = String(path).split('.'); const root = {}; let cur = root;
    for (let i = 0; i < ks.length - 1; i++) { cur[ks[i]] = {}; cur = cur[ks[i]]; }
    cur[ks[ks.length - 1]] = val; return root;
  }
  function getPath(path) { let cur = S().v11 || {}; for (const k of String(path).split('.')) { if (cur == null) return undefined; cur = cur[k]; } return cur; }

  // ---------------- UI / оформление ----------------
  function lum(hex) { try { const n = parseInt(hex.slice(1), 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; } catch { return 0; } }
  function applyUi() {
    try {
      if (!S().v11) return;
      const ui = V().ui || {};
      document.body.classList.toggle('v11-compact-bar', ui.panelMode === 'compact');
      document.body.classList.toggle('v11-no-anim', ui.animations === false);
      document.body.classList.toggle('v11-zen', ui.zen === true);
      const tb = ui.toolbar || {};
      const map = { adblock: '#btn-adblock', downloads: '#btn-downloads', private: '#btn-private', photo: '#btn-photo-search', sidebar: '#btn-sidebar' };
      for (const k of Object.keys(map)) { const el = q(map[k]); if (el) el.style.display = tb[k] === false ? 'none' : ''; }
      const rs = document.documentElement.style; const th = ui.theme || {};
      if (th.accent && /^#[0-9a-fA-F]{6}$/.test(th.accent)) { rs.setProperty('--accent', th.accent); rs.setProperty('--accent-soft', th.accent + '33'); rs.setProperty('--on-accent', lum(th.accent) > 0.55 ? '#111111' : '#ffffff'); }
      if (th.accent2 && /^#[0-9a-fA-F]{6}$/.test(th.accent2)) rs.setProperty('--accent-2', th.accent2);
      const sbp = q('#sidebar-panel');
      if (sbp) {
        if (ui.sidebarBg) { sbp.style.backgroundImage = 'linear-gradient(rgba(10,10,22,.74),rgba(10,10,22,.84)), url(' + JSON.stringify(ui.sidebarBg) + ')'; sbp.style.backgroundSize = 'cover'; sbp.style.backgroundPosition = 'center'; }
        else { sbp.style.backgroundImage = ''; sbp.style.backgroundSize = ''; sbp.style.backgroundPosition = ''; }
      }
    } catch (e) { console.error('v11 applyUi', e); }
  }
  V11.applyUi = applyUi;

  // ---------------- Превью вкладок: скрытие, если курсор не над вкладкой ----------------
  function fixPreview() {
    const hide = () => { try { if (window.PF3 && PF3.hideTabPreview) PF3.hideTabPreview(); } catch {} };
    document.addEventListener('mousemove', (e) => {
      const p = document.getElementById('tab-preview'); if (!p || p.classList.contains('hidden')) return;
      const t = e.target && e.target.closest ? e.target.closest('.tab') : null;
      if (!t || !t.isConnected) hide();
    }, true);
    document.addEventListener('mouseleave', hide);
    window.addEventListener('blur', hide);
    try {
      if (window.PF3 && !PF3._v11Prev) {
        PF3._v11Prev = true;
        const oldHide = PF3.hideTabPreview;
        PF3.hideTabPreview = function () { try { if (oldHide) oldHide(); } catch {} const p = document.getElementById('tab-preview'); if (p) p.classList.add('hidden'); };
        const oldShow = PF3.scheduleTabPreview;
        PF3.scheduleTabPreview = function (tab, anchor) { if (!tab || !anchor || !anchor.isConnected) return; try { if (oldShow) oldShow(tab, anchor); } catch {} };
      }
    } catch {}
  }
  V11.onTabClosed = function () { try { if (window.PF3 && PF3.hideTabPreview) PF3.hideTabPreview(); } catch {} };

  // ---------------- Вкладки: история «Назад», перенос в окно, дубли ----------------
  async function openTabHistory(tab) {
    if (!tab || !tab.webview || tab.wcId == null) { V11.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    const r = await inv('tab:history', { wcId: tab.wcId });
    const ent = (r && Array.isArray(r.entries) ? r.entries : []).slice().reverse();
    const active = r ? r.activeIndex : -1;
    const rows = ent.map((e) => '<div class="v11-row' + (e.index === active ? ' active' : '') + '"><div class="v11-row-main"><div class="v11-row-title">' + esc(e.title || e.url || '—') + '</div><div class="v11-row-sub">' + esc(e.url || '') + '</div></div>' + (e.index === active ? '<span class="chip">' + esc(L('текущая', 'current')) + '</span>' : '<button class="btn small-btn" data-v11-hist="' + e.index + '">' + esc(L('Перейти', 'Go')) + '</button>') + '</div>').join('');
    const m = V11.modal(V11.head(L('История кнопки «Назад»', 'Back button history')) + '<div class="v11-list">' + (rows || '<div class="small muted">' + esc(L('История пуста', 'No history')) + '</div>') + '</div>', { cls: 'v11-wide' });
    if (!m) return;
    qa('[data-v11-hist]', m.card).forEach((b) => b.addEventListener('click', async () => { await inv('tab:goHistory', { wcId: tab.wcId, index: Number(b.dataset.v11Hist) }); m.close(); }));
  }
  function closeDuplicates() {
    const tabs = (A().state.tabs || []).filter((x) => !x.isInternal && x.url);
    const map = new Map();
    const norm = (u) => String(u || '').replace(/#.*$/, '').replace(/\/+$/, '');
    for (const t of tabs) { const k = norm(t.url); if (!map.has(k)) map.set(k, []); map.get(k).push(t); }
    const groups = Array.from(map.entries()).filter((x) => x[1].length > 1);
    const body = groups.length ? groups.map(([k, arr]) => '<div class="v11-dup-group"><div class="v11-row-title">' + esc(arr[0].title || k) + '</div><div class="v11-row-sub">' + esc(k) + '</div><div class="small muted" style="margin-top:4px">' + esc(L('Вкладок: ', 'Tabs: ') + arr.length) + '</div><div style="display:flex;gap:6px;margin-top:6px"><button class="btn small-btn" data-v11-dupsel="' + esc(k) + '">' + esc(L('Выбрать эту группу', 'Select this group')) + '</button></div></div>').join('') : '<div class="small muted">' + esc(L('Дублей вкладок нет', 'No duplicate tabs')) + '</div>';
    const m = V11.modal(V11.head(L('Поиск дублей вкладок', 'Find duplicate tabs')) + '<div class="v11-list">' + body + '</div><div class="modal-actions"><button class="btn danger" data-v11-dupclose ' + (groups.length ? '' : 'disabled') + '>' + esc(L('Закрыть дубли во всех группах', 'Close duplicates in all groups')) + '</button><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const closeOne = (k) => { const arr = map.get(k) || []; arr.slice(1).forEach((t) => { try { PA.closeTab(t.id); } catch {} }); map.delete(k); };
    qa('[data-v11-dupsel]', m.card).forEach((b) => b.addEventListener('click', () => { closeOne(b.dataset.v11dupsel); b.disabled = true; V11.toast(L('Дубли закрыты', 'Duplicates closed'), 'ok'); }));
    const all = q('[data-v11-dupclose]', m.card);
    if (all) all.addEventListener('click', () => { for (const k of Array.from(map.keys())) closeOne(k); m.close(); V11.toast(L('Дубли вкладок закрыты', 'Duplicate tabs closed'), 'ok'); });
  }
  V11.extendTabMenu = function (tab) {
    const items = [{ sep: true }];
    items.push({ label: L('История кнопки «Назад»', 'Back button history'), icon: 'history', disabled: tab.isInternal || !tab.webview, action: () => openTabHistory(tab) });
    items.push({ label: L('Перенести вкладку в новое окно', 'Move tab to new window'), icon: 'external', disabled: tab.isInternal || !/^https?:/i.test(tab.url || ''), action: async () => { try { await inv('v11:newWindow', { url: tab.url }); PA.closeTab(tab.id); } catch {} } });
    items.push({ label: L('Найти дубли вкладок', 'Find duplicate tabs'), icon: 'tabs', action: () => closeDuplicates() });
    const cs = V().containers || [];
    if (!tab.isInternal && tab.url && cs.length) {
      items.push({ label: L('Открыть в контейнере', 'Open in container'), icon: 'shield', submenu: cs.map((c) => ({ label: c.name, action: () => { try { PA.createTab({ url: tab.url, partition: 'persist:qsdec-c-' + c.id, activate: true }); } catch {} } })) });
    }
    return items;
  };

  // ---------------- Омнибокс: единый поиск, операторы, конвертер, команды, офлайн-архив ----------------
  const CUR = [['usd', ['usd', 'доллар', 'долларов', 'доллара', '$']], ['eur', ['eur', 'евро', '€']], ['cny', ['cny', 'юань', 'юаней', '¥']], ['gbp', ['gbp', 'фунт', 'фунтов', '£']], ['rub', ['rub', 'руб', 'рублей', 'рубля', '₽']]];
  function curCode(w) { const s = String(w || '').toLowerCase().replace(/[.]/g, ''); for (const [code, al] of CUR) if (al.includes(s)) return code; return ''; }
  function unitConv(qs) {
    const m = qs.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*([a-zа-яё]+)\s*(?:в|to|->|=>)\s*([a-zа-яё]+)\s*$/i);
    if (!m) return null;
    const n = parseFloat(m[1].replace(',', '.')); const f = m[2].toLowerCase(); const t = m[3].toLowerCase(); if (!Number.isFinite(n)) return null;
    const K = { 'км': ['km', 1000], 'km': ['km', 1000], 'м': ['m', 1], 'm': ['m', 1], 'миль': ['mi', 1609.344], 'миля': ['mi', 1609.344], 'мили': ['mi', 1609.344], 'mi': ['mi', 1609.344], 'кг': ['kg', 1], 'kg': ['kg', 1], 'фунт': ['lb', 0.45359237], 'фунтов': ['lb', 0.45359237], 'lb': ['lb', 0.45359237], 'см': ['cm', 1], 'cm': ['cm', 1], 'дюйм': ['in', 2.54], 'дюймов': ['in', 2.54], 'in': ['in', 2.54], 'м': ['m', 1] };
    if (f === 'c' || f === 'ц' || f === '°c' || f === 'цельсия') { if (t === 'f' || t === 'ф' || t === '°f' || t === 'фаренгейт' || t === 'фаренгейта') return n + ' °C = ' + (n * 9 / 5 + 32).toFixed(1).replace(/\.0$/, '') + ' °F'; }
    if (f === 'f' || f === 'ф' || f === '°f' || f === 'фаренгейт' || f === 'фаренгейта') { if (t === 'c' || t === 'ц' || t === '°c' || t === 'цельсия') return n + ' °F = ' + ((n - 32) * 5 / 9).toFixed(1).replace(/\.0$/, '') + ' °C'; }
    const a = K[f]; const b = K[t]; if (!a || !b || a[0] === b[0]) return null;
    if (!['km', 'm', 'mi'].includes(a[0]) || !['km', 'm', 'mi'].includes(b[0])) { if (!(['kg', 'lb'].includes(a[0]) && ['kg', 'lb'].includes(b[0])) && !(['cm', 'in'].includes(a[0]) && ['cm', 'in'].includes(b[0]))) return null; }
    const val = n * a[1] / b[1]; return n + ' ' + f + ' = ' + (Math.round(val * 10000) / 10000) + ' ' + t;
  }
  async function convertQuery(qs) {
    if (!V().search || V().search.converter === false) return null;
    const uc = unitConv(qs); if (uc) return uc;
    const m = String(qs).match(/^\s*(-?\d+(?:[.,]\d+)?)\s*([a-zа-яё$€£¥]+)\s*(?:в|to|->|=>)\s*([a-zа-яё$€£¥]+)\s*$/i);
    if (!m) return null;
    const f = curCode(m[2]); const t = curCode(m[3]); if (!f || !t || f === t) return null;
    try { const r = await inv('v11:convert', { amount: parseFloat(m[1].replace(',', '.')), from: f, to: t }); if (r && r.ok) return m[1] + ' ' + f.toUpperCase() + ' = ' + r.result + ' ' + t.toUpperCase() + ' (' + L('курс ЦБ РФ', 'CBR rate') + ')'; } catch {}
    return null;
  }
  function offlinePages() { try { const a = JSON.parse(localStorage.getItem('qsdec_offline_pages') || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
  V11.showOfflinePage = function (id) {
    const p = offlinePages().find((x) => x && x.id === id); if (!p) return;
    const ov = document.createElement('div'); ov.className = 'v11-reader-overlay';
    ov.innerHTML = '<div class="v11-reader-card"><div class="v11-reader-head"><div><div class="v11-reader-title">' + esc(p.title || 'Статья') + '</div><div class="small muted">' + esc(p.url || '') + '</div></div><button class="btn" data-v11-offclose>' + esc(L('Закрыть', 'Close')) + '</button></div><div class="v11-reader-body">' + String(p.text || '').split(/\n{2,}/).map((x) => '<p>' + esc(x) + '</p>').join('') + '</div></div>';
    document.body.appendChild(ov);
    const close = () => ov.remove();
    const b = ov.querySelector('[data-v11-offclose]'); if (b) b.addEventListener('click', close);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  };
  V11.onSuggest = async function ({ query, items, seen }) {
    try {
      const v = V(); const cfg = v.search || {};
      const raw = String(query || '').trim(); if (!raw) return;
      let qs = raw; let mode = '';
      let m = raw.match(/^in:(notes|history|offline|citations)\s+(.+)$/i);
      if (m && cfg.operators !== false) { mode = m[1].toLowerCase(); qs = m[2].trim(); }
      let minT = 0; let maxT = 0;
      if (cfg.operators !== false) {
        const b = qs.match(/\bbefore:(\d{4}-\d{2}-\d{2})\b/i); const a = qs.match(/\bafter:(\d{4}-\d{2}-\d{2})\b/i);
        if (b) { const t = new Date(b[1] + 'T23:59:59').getTime(); if (Number.isFinite(t)) { maxT = t; qs = qs.replace(b[0], '').trim(); } }
        if (a) { const t = new Date(a[1] + 'T00:00:00').getTime(); if (Number.isFinite(t)) { minT = t; qs = qs.replace(a[0], '').trim(); } }
      }
      const site = cfg.operators !== false ? (qs.match(/\bsite:([^\s]+)/i) || null) : null;
      const like = qs.toLowerCase();
      const add = (it) => { if (it && it.title && items.length < 15) items.push(Object.assign({ v11: true }, it)); };
      const conv = await convertQuery(raw);
      if (conv) add({ icon: 'calc', title: conv, sub: L('Нажмите, чтобы скопировать результат', 'Click to copy the result'), tag: L('конвертер', 'converter'), action: () => { PA.copyText(conv); V11.toast(L('Результат скопирован', 'Result copied'), 'ok'); } });
      const qcs = (v.automation && v.automation.quickCommands) || [];
      const mm = raw.match(/^(\S+)\s+(.+)$/);
      if (mm) { const cmd = qcs.find((c) => c.trigger === mm[1].toLowerCase()); if (cmd) { const url = cmd.template.split('%s').join(encodeURIComponent(mm[2].trim())); add({ icon: 'bolt', title: cmd.trigger + ' → ' + url, sub: L('Быстрая команда: открыть', 'Quick command: open'), tag: L('команда', 'command'), action: () => { if (/^https?:\/\//i.test(url)) PA.navigateActiveTab(url); else PA.copyText(url); } }); } }
      if (site) { const dom = site[1].toLowerCase(); const web = (A().state.tabs || []).find((t) => t.id === PA.state.activeId && t.webview); add({ icon: 'search', title: L('Искать «', 'Search “') + qs.replace(site[0], '').trim() + '» на ' + dom, sub: L('Оператор site:', 'Operator site:'), tag: L('оператор', 'operator'), action: () => { const eng = PA.getEngine().template; const q2 = qs.replace(site[0], '').trim() + ' site:' + dom; PA.navigateActiveTab(eng.split('%s').join(encodeURIComponent(q2))); } }); }
      const canUni = cfg.unified !== false;
      if ((mode === 'notes' || (canUni && !mode)) && like) {
        const ns = (PA.state.notes || []).filter((n) => ((n.title || '') + '\n' + (n.body || '')).toLowerCase().includes(like)).slice(0, 3);
        for (const n of ns) add({ icon: 'notes', title: n.title || (n.body || '').trim().split('\n')[0].slice(0, 60) || L('Заметка', 'Note'), sub: (n.body || '').replace(/\s+/g, ' ').slice(0, 110), tag: L('заметка', 'note'), action: () => V11.openNote(n.id) });
      }
      if ((mode === 'citations' || (canUni && !mode)) && like) {
        const cs = (PA.state.citations || []).filter((c) => ((c.quote || '') + ' ' + (c.title || '')).toLowerCase().includes(like)).slice(0, 2);
        for (const c of cs) add({ icon: 'quote', title: (c.quote || '').slice(0, 90), sub: c.title || c.url || '', tag: L('цитата', 'citation'), action: () => { PA.copyText(c.quote || ''); V11.toast(L('Цитата скопирована', 'Citation copied'), 'ok'); } });
      }
      if ((mode === 'offline' || (canUni && cfg.offline !== false && !mode)) && like) {
        const ps = offlinePages().filter((p) => ((p.title || '') + '\n' + (p.text || '')).toLowerCase().includes(like)).slice(0, 3);
        for (const p of ps) add({ icon: 'package', title: p.title || 'Статья', sub: p.url || '', tag: L('офлайн', 'offline'), action: () => V11.showOfflinePage(p.id) });
      }
      if (mode === 'history' || (cfg.operators !== false && (minT || maxT))) {
        let list = [];
        try { list = await inv('history:list', { query: qs, limit: 1000 }); } catch {}
        if (Array.isArray(list)) { const filt = list.filter((h) => (!minT || h.visitedAt >= minT) && (!maxT || h.visitedAt <= maxT) && (!site || String(h.host || '').toLowerCase().includes(site[1].toLowerCase()))).slice(0, 5); for (const h of filt) add({ icon: 'history', title: h.title || h.url, sub: h.url, tag: L('история', 'history'), action: () => PA.navigateActiveTab(h.url) }); }
      }
    } catch (e) { console.error('v11 onSuggest', e); }
  };
  V11.executeItem = function (it) { if (it && typeof it.action === 'function') { try { it.action(); } catch (e) { console.error(e); } return true; } return false; };
  V11.transformQuery = async function (raw) {
    let qs = String(raw || '').trim(); if (!qs) return qs;
    const v = V(); const cfg = v.search || {};
    const qcs = (v.automation && v.automation.quickCommands) || [];
    const mm = qs.match(/^(\S+)\s+(.+)$/);
    if (mm) { const cmd = qcs.find((c) => c.trigger === mm[1].toLowerCase()); if (cmd) { const url = cmd.template.split('%s').join(encodeURIComponent(mm[2].trim())); if (/^https?:\/\//i.test(url)) return url; } }
    const conv = await convertQuery(qs); if (conv) { PA.copyText(conv); V11.toast(conv + ' — ' + L('скопировано', 'copied'), 'ok', 5000); return '__handled__'; }
    if (cfg.operators !== false) {
      if (/^in:(notes|history|offline|citations)\s+/i.test(qs)) {
        const m = qs.match(/^in:(notes|history|offline|citations)\s+(.+)$/i);
        if (m) {
          const kind = m[1].toLowerCase(); const term = m[2].trim();
          if (kind === 'notes' || kind === 'history') { V11.openSearchInternal(kind, term); return '__handled__'; }
          if (kind === 'offline') { try { if (window.PF && PF.openOfflinePages) PF.openOfflinePages(); } catch {} return '__handled__'; }
          try { PA.openInternal('citations'); } catch {} return '__handled__';
        }
      }
      if (/\b(?:before|after):\d{4}-\d{2}-\d{2}\b/i.test(qs)) qs = qs.replace(/\b(?:before|after):\d{4}-\d{2}-\d{2}\b/gi, '').trim();
    }
    return qs;
  };
  V11.openNote = function (id) {
    try { PA.openInternal('notes'); setTimeout(() => { const tab = (PA.state.tabs || []).find((x) => x.isInternal && x.route === 'notes'); if (tab) { tab.pageState.noteId = id; PA.refreshInternalRoute('notes'); } }, 120); } catch (e) { console.error(e); }
  };
  V11.openSearchInternal = function (route, query) {
    try { PA.openInternal(route); setTimeout(() => { const tab = (PA.state.tabs || []).find((x) => x.isInternal && x.route === route); if (tab) { tab.pageState.query = query || ''; PA.refreshInternalRoute(route); } }, 120); } catch {}
  };

  // ---------------- Заметки: версии, задачи, подборки ----------------
  const NVER = 'qsdec_note_versions';
  const verState = {};
  V11.recordNoteVersion = function (note) { /* совместимость */ };
  V11.trackNoteVersion = function (note) {
    try {
      if (!note || !note.id) return;
      const last = verState[note.id]; const now = Date.now(); const body = String(note.body || '');
      if (last && now - last.ts < 90000 && Math.abs(body.length - last.len) < 220) return;
      if (last && last.body === body && last.title === (note.title || '')) return;
      verState[note.id] = { ts: now, body, len: body.length, title: note.title || '' };
      let map = {}; try { map = JSON.parse(localStorage.getItem(NVER) || '{}') || {}; } catch {}
      const arr = Array.isArray(map[note.id]) ? map[note.id] : [];
      arr.unshift({ ts: now, title: note.title || '', body });
      map[note.id] = arr.slice(0, 8);
      try { localStorage.setItem(NVER, JSON.stringify(map)); } catch {}
    } catch {}
  };
  V11.getNoteVersions = function (id) { try { const map = JSON.parse(localStorage.getItem(NVER) || '{}') || {}; return Array.isArray(map[id]) ? map[id] : []; } catch { return []; } };
  document.addEventListener('click', function (e) {
    const cb = e.target && e.target.closest ? e.target.closest('.note-preview input.v11-task-cb') : null;
    if (!cb) return;
    try {
      e.preventDefault();
      const wrap = cb.closest('.note-editor-card, .sb-note-editor'); if (!wrap) return;
      const ta = wrap.querySelector('textarea.note-body'); if (!ta) return;
      const txt = String(cb.dataset.v11TaskText || '');
      const lines = String(ta.value || '').split('\n');
      const findRe = (l) => l.replace(/^\s*[-*]\s+\[[ xX]\]\s+/, '').trim() === txt.trim();
      for (let i = 0; i < lines.length; i++) {
        if (findRe(lines[i])) { lines[i] = /^\s*[-*]\s+\[[xX]\]/.test(lines[i]) ? lines[i].replace(/\[[xX]\]/, '[ ]') : lines[i].replace(/\[ \]/, '[x]'); break; }
      }
      ta.value = lines.join('\n'); ta.dispatchEvent(new Event('input', { bubbles: true }));
    } catch {}
  }, true);
  function decorateNotes(el, tab) {
    try {
      const root = el.querySelector('.page'); if (!root) return;
      const layout = root.querySelector('.notes-layout'); if (!layout) return;
      let bar = root.querySelector('.v11-collections'); if (bar) bar.remove();
      bar = document.createElement('div'); bar.className = 'v11-collections';
      const cols = (V().notes && V().notes.collections) || [];
      const curQ = (tab.pageState && tab.pageState.query) || '';
      bar.innerHTML = '<span class="v11-coll-label">' + esc(L('Подборки:', 'Collections:')) + '</span>'
        + cols.map((c) => '<button class="chip v11-coll' + (curQ === c.query ? ' active' : '') + '" data-v11-coll="' + esc(c.id) + '">' + esc(c.name) + '</button>').join('')
        + '<button class="btn tiny" data-v11-coll-add>' + esc(L('＋ Сохранить подборку', '＋ Save collection')) + '</button>'
        + '<button class="btn tiny" data-v11-versions-open>' + esc(L('Версии', 'Versions')) + '</button>';
      const head = root.querySelector('.page-head');
      if (head) head.insertAdjacentElement('afterend', bar); else root.insertBefore(bar, layout);
      bar.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-v11-coll]');
        if (b) { const c = cols.find((x) => x.id === b.dataset.v11Coll); if (c) { tab.pageState.query = c.query || ''; Pages.renderNotes(el, tab); } return; }
        if (e.target.closest('[data-v11-coll-add]')) {
          const r = await PA.promptModal({ title: L('Умная подборка', 'Smart collection'), okLabel: L('Сохранить', 'Save'), fields: [{ name: 'name', label: L('Название', 'Name'), value: '' }, { name: 'query', label: L('Слова для поиска в заметках', 'Words to search in notes'), value: curQ || '' }] });
          if (!r || !String(r.name || '').trim()) return;
          const list = (cols || []).slice(); list.push({ id: 'c' + Date.now().toString(36), name: String(r.name).trim().slice(0, 80), query: String(r.query || '').trim().slice(0, 200) });
          await V11.save({ notes: { collections: list } }); tab.pageState.query = String(r.query || '').trim(); Pages.renderNotes(el, tab); V11.toast(L('Подборка сохранена', 'Collection saved'), 'ok'); return;
        }
        if (e.target.closest('[data-v11-versions-open]')) { QSDECLazy.run('v11tools', 'openNoteVersions'); }
      });
    } catch (e) { console.error('v11 decorateNotes', e); }
  }
  function decorateHistory(el, tab) {
    try {
      const head = el.querySelector('.page-head'); if (!head || head.querySelector('[data-v11-cal]')) return;
      const b = document.createElement('button'); b.className = 'btn'; b.dataset.v11Cal = '1'; b.innerHTML = svg('clock', 15) + ' ' + esc(L('Календарь-архив', 'Calendar archive'));
      b.addEventListener('click', () => { QSDECLazy.run('v11tools', 'openCalendar'); });
      head.appendChild(b);
    } catch {}
  }
  try {
    if (window.Pages) {
      const rn = Pages.renderNotes;
      if (rn) Pages.renderNotes = async function (el, tab) { const r = await rn.call(Pages, el, tab); try { decorateNotes(el, tab); } catch {} return r; };
      const rh = Pages.renderHistory;
      if (rh) Pages.renderHistory = async function (el, tab) { const r = await rh.call(Pages, el, tab); try { decorateHistory(el, tab); } catch {} return r; };
    }
  } catch (e) { console.error('v11 wrap pages', e); }

  // ---------------- Настройки v11 ----------------
  function row(label, control, hint) { return '<div class="set-row"><div class="set-label"><div class="t">' + esc(label) + '</div>' + (hint ? '<div class="set-hint">' + esc(hint) + '</div>' : '') + '</div><div class="set-control">' + control + '</div></div>'; }
  function sw(path, on) { return '<label class="switch"><input type="checkbox" data-v11="' + esc(path) + '"' + (on ? ' checked' : '') + '><span class="track"></span></label>'; }
  function sel(path, cur, opts) { return '<select class="select" data-v11-sel="' + esc(path) + '">' + opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>'; }
  function num(path, val, mn, mx) { return '<input class="input num" type="number" min="' + mn + '" max="' + mx + '" data-v11-in="' + esc(path) + '" value="' + Number(val || 0) + '">'; }
  function btn(act, label, cls) { return '<button class="btn ' + (cls || '') + '" data-v11-act="' + esc(act) + '">' + esc(label) + '</button>'; }
  function card(title, inner) { return '<div class="sect v11-sect"><h2 class="sect-title" style="font-size:14px;margin-top:6px">' + esc(title) + '</h2><div class="sect-card">' + inner + '</div></div>'; }
  function enhanceSettings(content, sec, pageEl, tab) {
    if (!content || content.querySelector('.v11-enh') || !S().v11) return;
    const v = V(); const ui = v.ui || {}; const pr = v.privacy || {}; const sr = v.search || {}; const pf = v.perf || {}; const net = v.network || {};
    let html = '';
    if (sec === 'appearance') {
      html += card(L('Панель и оформление', 'Panel & look'),
        row(L('Верхняя панель', 'Top bar'), sel('ui.panelMode', ui.panelMode || 'full', [['full', L('Полная (двухэтажная)', 'Full (two-row)')], ['compact', L('Компактная', 'Compact')]]), L('Компактная — для ноутбуков с небольшим экраном. По умолчанию полная.', 'Compact — for smaller laptop screens. Default is full.'))
        + row(L('Анимации интерфейса', 'Interface animations'), sw('ui.animations', ui.animations !== false))
        + row(L('Дзен-режим', 'Zen mode'), sw('ui.zen', ui.zen === true), L('Скрывает всё лишнее, оставляя страницу и адресную строку. Ctrl+Shift+Z.', 'Hides everything except the page and address bar. Ctrl+Shift+Z.'))
        + row(L('Акцентные цвета', 'Accent colors'), '<input type="color" class="color-input" data-v11-in="ui.theme.accent" value="' + esc((ui.theme && ui.theme.accent) || '#8b5cf6') + '"> <input type="color" class="color-input" data-v11-in="ui.theme.accent2" value="' + esc((ui.theme && ui.theme.accent2) || '#22d3ee') + '"> ' + btn('theme-reset', L('Сбросить', 'Reset')), L('Редактор тем: свои акцентные цвета поверх выбранной темы.', 'Theme editor: custom accent colors on top of the current theme.'))
        + row(L('Фон боковой панели', 'Sidebar background'), (ui.sidebarBg ? btn('wp-clear', L('Убрать фон', 'Remove')) : '') + ' ' + btn('wp-upload', L('Выбрать изображение…', 'Choose image…')), L('PNG, JPEG или WebP до 3 МБ.', 'PNG, JPEG or WebP up to 3 MB.'))
        + row(L('Кнопки панели инструментов', 'Toolbar buttons'), '<label class="chk-inline"><input type="checkbox" data-v11="ui.toolbar.adblock"' + ((ui.toolbar || {}).adblock !== false ? ' checked' : '') + '> Щит</label> <label class="chk-inline"><input type="checkbox" data-v11="ui.toolbar.downloads"' + ((ui.toolbar || {}).downloads !== false ? ' checked' : '') + '> Загрузки</label> <label class="chk-inline"><input type="checkbox" data-v11="ui.toolbar.private"' + ((ui.toolbar || {}).private !== false ? ' checked' : '') + '> Приват</label> <label class="chk-inline"><input type="checkbox" data-v11="ui.toolbar.photo"' + ((ui.toolbar || {}).photo !== false ? ' checked' : '') + '> Фото</label> <label class="chk-inline"><input type="checkbox" data-v11="ui.toolbar.sidebar"' + ((ui.toolbar || {}).sidebar !== false ? ' checked' : '') + '> Панель</label>', L('Настройка панели: скрыть ненужные кнопки.', 'Panel setup: hide unneeded buttons.')));
    } else if (sec === 'search') {
      html += card(L('Поиск и омнибокс', 'Search & omnibox'),
        row(L('Единый поиск', 'Unified search'), sw('search.unified', sr.unified !== false), L('В подсказках одновременно ищутся история, закладки, заметки, цитаты и офлайн-архив.', 'Suggestions search history, bookmarks, notes, citations and offline archive at once.'))
        + row(L('Операторы поиска', 'Search operators'), sw('search.operators', sr.operators !== false), L('in:notes, in:history, in:offline, in:citations, site:, before:ГГГГ-ММ-ДД, after:ГГГГ-ММ-ДД.', 'in:notes, in:history, in:offline, in:citations, site:, before:YYYY-MM-DD, after:YYYY-MM-DD.'))
        + row(L('Поиск по офлайн-архиву', 'Search offline archive'), sw('search.offline', sr.offline !== false), L('Искать по тексту сохранённых офлайн-страниц.', 'Search text of saved offline pages.'))
        + row(L('Конвертер в омнибоксе', 'Omnibox converter'), sw('search.converter', sr.converter !== false), L('Валюты по курсу ЦБ РФ и единицы: «100 usd в rub», «5 км в мили», «20 c в f».', 'Currencies via CBR and units: “100 usd to rub”, “5 km to miles”.'))
        + row(L('Быстрые команды', 'Quick commands'), btn('quickcmd', L('Настроить команды…', 'Configure commands…')), L('Например: yt %s → поиск на YouTube.', 'For example: yt %s → search on YouTube.')));
    } else if (sec === 'privacy') {
      const ac = pr.autoClear || {}; const aci = ac.items || {};
      html += card(L('Приватность и безопасность', 'Privacy & security'),
        row(L('Чистка UTM-меток', 'Strip UTM tags'), sw('privacy.stripUtm', pr.stripUtm !== false), L('Удаляет utm_*, fbclid, gclid и др. из адресов при переходе.', 'Removes utm_*, fbclid, gclid etc. on navigation.'))
        + row(L('Автоблокировка cookie-баннеров', 'Auto-block cookie banners'), sw('privacy.bannerBlock', pr.bannerBlock !== false))
        + row(L('Шифровать заметки', 'Encrypt notes'), sw('privacy.encryptNotes', pr.encryptNotes === true), L('Файл заметок шифруется средствами ОС (DPAPI / Keychain / libsecret).', 'Notes file is encrypted by the OS (DPAPI / Keychain / libsecret).'))
        + row(L('Контейнеры сайтов', 'Site containers'), btn('containers', L('Управление контейнерами…', 'Manage containers…')), L('Изолированные хранилища cookie для разных аккаунтов.', 'Isolated cookie stores for different accounts.'))
        + row(L('Менеджер cookies', 'Cookie manager'), btn('cookies', L('Открыть менеджер cookies…', 'Open cookie manager…')))
        + row(L('Проверка утечек паролей', 'Password leak check'), btn('pwned', L('Проверить пароли…', 'Check passwords…')), L('HIBP k-anonymity: наружу уходят только первые 5 символов SHA-1.', 'HIBP k-anonymity: only first 5 SHA-1 chars are sent.'))
        + row(L('Автоочистка по расписанию', 'Scheduled auto-clear'), sw('privacy.autoClear.enabled', ac.enabled === true) + ' ' + num('privacy.autoClear.days', ac.days || 7, 1, 365) + ' ' + btn('autoclear-now', L('Очистить сейчас', 'Clear now')), L('Раз в N дней удаляет выбранные данные.', 'Every N days removes selected data.'))
        + row(L('Что удалять', 'What to clear'), '<label class="chk-inline"><input type="checkbox" data-v11="privacy.autoClear.items.history"' + (aci.history !== false ? ' checked' : '') + '> История</label> <label class="chk-inline"><input type="checkbox" data-v11="privacy.autoClear.items.cookies"' + (aci.cookies !== false ? ' checked' : '') + '> Cookies</label> <label class="chk-inline"><input type="checkbox" data-v11="privacy.autoClear.items.cache"' + (aci.cache !== false ? ' checked' : '') + '> Кэш</label> <label class="chk-inline"><input type="checkbox" data-v11="privacy.autoClear.items.downloads"' + (aci.downloads === true ? ' checked' : '') + '> Загрузки</label>')
        + row(L('Пароль на профиль', 'Profile password'), (pr.profilePinHash ? btn('pin-clear', L('Снять пароль', 'Remove password')) + ' ' + btn('lock-now', L('Заблокировать', 'Lock')) : btn('pin-set', L('Установить PIN…', 'Set PIN…'))), L('Запрашивается при запуске браузера и при блокировке.', 'Asked at startup and when locking.'))
        + row(L('Правила всплывающих окон', 'Popup rules'), sel('privacy.popupPolicy', pr.popupPolicy || 'allow', [['allow', L('Разрешать', 'Allow')], ['allowlist', L('Только из списка', 'Allowlist only')], ['blockAll', L('Блокировать все', 'Block all')]]), L('Для режима «Только из списка» укажите домены ниже.', 'For allowlist mode enter domains below.'))
        + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Белый список всплывающих окон', 'Popup allowlist')) + '</div><div class="set-hint">' + esc(L('По одному домену в строке.', 'One domain per line.')) + '</div></div><div class="set-control"><textarea class="textarea" rows="2" data-v11-ta="privacy.popupAllow" data-v11-lines="1" style="width:220px">' + esc((pr.popupAllow || []).join('\n')) + '</textarea></div></div>'
        + row(L('Безопасный DNS (DoH)', 'Secure DNS (DoH)'), sel('network.doh', net.doh || 'off', [['off', L('Выключен', 'Off')], ['cloudflare', 'Cloudflare 1.1.1.1'], ['quad9', 'Quad9 9.9.9.9'], ['adguard', 'AdGuard DNS'], ['google', 'Google DNS 8.8.8.8'], ['custom', L('Свой сервер', 'Custom')]]), L('Custom: https://…/dns-query', 'Custom: https://…/dns-query'))
        + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Свой DoH-сервер', 'Custom DoH server')) + '</div></div><div class="set-control"><input class="input" style="width:240px" data-v11-in="network.custom" value="' + esc(net.custom || '') + '"></div></div>'
        + row(L('Сертификат сайта', 'Site certificate'), btn('cert', L('Просмотр сертификата', 'View certificate')))
        + row(L('Cookie-менеджер и буфер обмена', 'Cookies & clipboard'), btn('clip', L('История буфера…', 'Clipboard history…'))));
    } else if (sec === 'tools') {
      const ai = v.ai || {};
      html += card(L('Инструменты, ИИ и медиа', 'Tools, AI & media'),
        row(L('Центр инструментов', 'Tools hub'), btn('hub', L('Открыть инструменты…', 'Open tools…'), 'primary'), L('Все новые инструменты: OCR, скриншоты, ИИ, макросы, задачи, слежение и др.', 'All new tools: OCR, screenshots, AI, macros, tasks, watches and more.'))
        + row(L('Путь к ffmpeg', 'ffmpeg path'), '<input class="input" style="width:240px" data-v11-in="ai.ffmpegPath" value="' + esc(ai.ffmpegPath || '') + '" placeholder="ffmpeg">', L('Нужен для извлечения аудио из видео.', 'Needed to extract audio from video.'))
        + row(L('Путь к whisper-cli', 'whisper-cli path'), '<input class="input" style="width:240px" data-v11-in="ai.whisperPath" value="' + esc(ai.whisperPath || '') + '">', L('Локальная транскрипция видео и аудио.', 'Local video/audio transcription.'))
        + row(L('Модель whisper (.bin)', 'whisper model (.bin)'), '<input class="input" style="width:240px" data-v11-in="ai.whisperModel" value="' + esc(ai.whisperModel || '') + '">')
        + row(L('Ускорение видео', 'Video speed'), sel('media.speed', (v.media && v.media.speed) || 1, [[0.5, '0.5×'], [0.75, '0.75×'], [1, '1×'], [1.25, '1.25×'], [1.5, '1.5×'], [2, '2×'], [3, '3×'], [4, '4×']]), L('Применяется к новым и открытым вкладкам.', 'Applies to new and open tabs.'))
        + row(L('Диспетчер задач', 'Task manager'), btn('tasks', L('Открыть диспетчер…', 'Open task manager…')) + ' ' + btn('stats', L('Статистика блокировок', 'Blocking stats')))
        + row(L('Слежение за страницами', 'Page watch'), btn('watch', L('Настроить слежение…', 'Configure watch…')) + ' ' + btn('schedules', L('Задачи по расписанию…', 'Scheduled tasks…')) + ' ' + btn('rules', L('Правила для сайтов…', 'Site rules…')))
        + row(L('Экспорт / импорт правил', 'Export / import rules'), btn('rules-export', L('Экспорт правил', 'Export rules')) + ' ' + btn('rules-import', L('Импорт правил', 'Import rules'))));
    } else if (sec === 'data') {
      html += card(L('Перенос и сохранность данных', 'Data & backup'),
        row(L('Импорт закладок', 'Bookmark import'), btn('import-chrome', L('Из Chrome', 'From Chrome')) + ' ' + btn('import-firefox', L('Из Firefox', 'From Firefox')), L('Импорт закладок из установленных браузеров или файла bookmarks.html.', 'Import bookmarks from installed browsers or bookmarks.html.'))
        + row(L('Экспорт профиля', 'Profile export'), btn('export-zip', L('Экспорт в ZIP…', 'Export to ZIP…'), 'primary'), L('Настройки, закладки, история, заметки, цитаты и скриншоты в одном архиве.', 'Settings, bookmarks, history, notes, citations and screenshots in one archive.'))
        + row(L('Версии заметок', 'Note versions'), btn('versions', L('Открыть версии…', 'Open versions…')), L('До 8 последних версий каждой заметки, восстановление в один клик.', 'Up to 8 latest versions per note, restore in one click.'))
        + row(L('Пароль на профиль', 'Profile password'), (pr.profilePinHash ? btn('pin-clear', L('Снять пароль', 'Remove password')) : btn('pin-set', L('Установить PIN…', 'Set PIN…'))), L('Запрашивается при запуске браузера и при блокировке.', 'Asked at startup and when locking.'))
        + row(L('Расписание профилей', 'Profile schedule'), btn('profiles', L('Настроить…', 'Configure…')), L('Автоматическое предложение переключить профиль по расписанию.', 'Automatically offers to switch profile on schedule.')));
    } else if (sec === 'energy') {
      html += card(L('Производительность и сеть', 'Performance & network'),
        row(L('Экономия трафика', 'Data saver'), sw('perf.dataSaver', pf.dataSaver === true), L('Ленивая загрузка изображений, без автопредзагрузки видео.', 'Lazy images, no video preloading.'))
        + row(L('Предзагрузка сайтов', 'Site prefetch'), sw('perf.prefetch', pf.prefetch === true), L('Предзагружает топ-сайты при запуске.', 'Prefetches top sites at startup.'))
        + row(L('Лимит памяти всех вкладок, МБ', 'Total memory limit, MB'), num('perf.memoryLimitMb', pf.memoryLimitMb || 0, 0, 16384), L('0 — выключено. При превышении усыпляются старые неактивные вкладки.', '0 — off. Old inactive tabs are suspended when exceeded.'))
        + row(L('Расписание профилей', 'Profile schedule'), btn('profiles', L('Настроить расписание профилей…', 'Configure profile schedule…')), L('В заданное время предложит переключиться на нужный профиль.', 'Offers to switch to a profile at a given time.'))
        + row(L('Данные и перенос', 'Data & migration'), btn('import-chrome', L('Импорт из Chrome', 'Import from Chrome')) + ' ' + btn('import-firefox', L('Импорт из Firefox', 'Import from Firefox')) + ' ' + btn('export-zip', L('Экспорт профиля в ZIP', 'Export profile ZIP'))));
    }
    if (!html) return;
    const wrap = document.createElement('div'); wrap.className = 'v10-enh v11-enh'; wrap.innerHTML = html;
    content.appendChild(wrap);
    wrap.addEventListener('change', async (e) => {
      const cb = e.target.closest('[data-v11]');
      if (cb) { try { await V11.save(nest(cb.dataset.v11, cb.checked)); } catch {} return; }
      const sl = e.target.closest('[data-v11-sel]');
      if (sl) { try { await V11.save(nest(sl.dataset.v11Sel, sl.value)); if (sl.dataset.v11Sel === 'network.doh') { try { const dr = await inv('v11:setDoh', { confirm: true }); if (dr && dr.error && !dr.canceled && window.PA) PA.toast(dr.error, 'error'); } catch {} } } catch {} return; }
      const inp = e.target.closest('[data-v11-in]');
      if (inp) { let val = inp.value; if (inp.type === 'number') val = Math.max(0, Number(val) || 0); try { await V11.save(nest(inp.dataset.v11In, val)); if (inp.dataset.v11In === 'network.custom' || inp.dataset.v11In === 'network.doh') { try { const dr = await inv('v11:setDoh', { confirm: true }); if (dr && dr.error && !dr.canceled && window.PA) PA.toast(dr.error, 'error'); } catch {} } } catch {} return; }
      const ta = e.target.closest('[data-v11-ta]');
      if (ta) { let val = ta.value; if (ta.dataset.v11Lines === '1') val = String(val).split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean); try { await V11.save(nest(ta.dataset.v11Ta, val)); } catch {} return; }
    });
    wrap.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-v11-act]'); if (!b) return;
      const act = b.dataset.v11Act.replace(/-/g, '_');
      try {
        if (window.V11 && typeof V11['act_' + act] === 'function') await V11['act_' + act](b);
        else V11.toast(L('Действие недоступно', 'Action unavailable'));
      } catch (err) { console.error('v11 action', act, err); V11.toast(String((err && err.message) || err), 'error'); }
    });
  }
  try {
    if (window.PF3) {
      const oe = PF3.enhanceSettings;
      if (!oe || !oe._v11wrapped) {
        const wrapped = function (content, sec, pageEl, tab) { if (oe) { try { oe.call(PF3, content, sec, pageEl, tab); } catch {} } try { enhanceSettings(content, sec, pageEl, tab); } catch (e) { console.error('v11 enhance', e); } };
        wrapped._v11wrapped = true; PF3.enhanceSettings = wrapped;
      }
      const oo = PF3.onSettings;
      if (!oo || !oo._v11wrapped) { const w2 = function () { if (oo) { try { oo.apply(PF3, arguments); } catch {} } applyUi(); }; w2._v11wrapped = true; PF3.onSettings = w2; }
    }
  } catch (e) { console.error('v11 wrap PF3', e); }

  // ---------------- Меню инструментов ----------------
  V11.extendMenu = function (toolItems) {
    try {
      toolItems.push({ sep: true });
      toolItems.push({ label: L('Инструменты QSDEC…', 'QSDEC tools…'), icon: 'qsdec', action: () => { QSDECLazy.run('v11tools', 'openToolsHub'); } });
      toolItems.push({ label: (S().v11 && S().v11.ui && S().v11.ui.zen) ? L('Выключить дзен-режим', 'Disable zen mode') : L('Дзен-режим', 'Zen mode'), icon: 'eye', action: () => { const on = !(S().v11 && S().v11.ui && S().v11.ui.zen); V11.save({ ui: { zen: on } }); V11.toast(on ? L('Дзен-режим включён', 'Zen mode on') : L('Дзен-режим выключен', 'Zen mode off')); } });
      toolItems.push({ label: L('Что нового', "What's new"), icon: 'qsdec', action: () => QSDECLazy.run('v11tools', 'openWhatsNew11') });
    } catch {}
  };

  // ---------------- Сообщения из webview ----------------
  V11.onWebviewMessage = function (tab, channel, arg) {
    try {
      if (channel === 'qsdec-v11-macro') { if (V11.macro && V11.macro.active && arg) V11.macro.steps.push(Object.assign({ tabId: tab.id, ts: Date.now() }, arg)); return; }
      if (channel !== 'qsdec-v11-sel' || !arg) return;
      const act = arg.action; const text = String(arg.text || ''); if (!text) return;
      if (act === 'copy') { PA.copyText(text); V11.toast(L('Скопировано', 'Copied'), 'ok'); return; }
      if (act === 'hl') {
        inv('v11:saveHighlight', { url: arg.url || tab.url, text }).then((r) => {
          if (r && r.ok) { V11.toast(L('Выделение сохранено', 'Highlight saved'), 'ok'); try { tab.webview.executeJavaScript('(()=>{try{const t=' + JSON.stringify(text) + ';const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){const ix=(n.nodeValue||"").indexOf(t);if(ix>=0){const p=n.parentNode;if(!p||/SCRIPT|STYLE|MARK/.test(p.tagName))continue;const before=n.nodeValue.slice(0,ix);const after=n.nodeValue.slice(ix+t.length);const mk=document.createElement("mark");mk.className="qsdec-v11-hl";mk.textContent=t;mk.style.cssText="background:rgba(250,204,21,.42);color:inherit;border-radius:2px;padding:0 1px";const f=document.createDocumentFragment();if(before)f.appendChild(document.createTextNode(before));f.appendChild(mk);if(after)f.appendChild(document.createTextNode(after));p.replaceChild(f,n);break;}}}catch(e){}})()', true).catch(() => {}); } catch {} }
        });
        return;
      }
      if (act === 'note') {
        const url = arg.url || tab.url || ''; const host = PA.hostOf(url || '');
        const note = { id: PA.uid(), title: L('Клип: ', 'Clip: ') + String(arg.title || host || L('страница', 'page')).slice(0, 80), body: text + '\n\n' + L('Источник: ', 'Source: ') + url, host: host || null, url: url || null, createdAt: Date.now(), updatedAt: Date.now() };
        PA.noteSaveNow(note).then((saved) => { if (saved) { V11.toast(L('Сохранено в заметки', 'Saved to notes'), 'ok'); try { PA.refreshInternalRoute('notes'); } catch {} } });
      }
    } catch (e) { console.error('v11 webview msg', e); }
  };

  // ---------------- Блокировка профиля ----------------
  function showLock() {
    if (q('#v11-lock')) return;
    const d = document.createElement('div'); d.id = 'v11-lock';
    d.innerHTML = '<div class="v11-lock-card"><div class="v11-lock-logo">' + svg('lock', 34) + '</div><div class="v11-lock-title">QSDEC Browser</div><div class="small muted">' + esc(L('Введите PIN для разблокировки профиля', 'Enter PIN to unlock the profile')) + '</div><input class="input" type="password" id="v11-lock-pin" inputmode="numeric" autocomplete="off"><div class="v11-lock-err small"></div><button class="btn primary" id="v11-lock-go">' + esc(L('Разблокировать', 'Unlock')) + '</button></div>';
    document.body.appendChild(d);
    const inp = q('#v11-lock-pin'); const err = q('.v11-lock-err');
    const go = async () => { const r = await inv('v11:checkPin', { pin: inp.value }); if (r && r.ok) { d.remove(); } else { err.textContent = L('Неверный PIN', 'Wrong PIN'); inp.value = ''; inp.focus(); } };
    q('#v11-lock-go').addEventListener('click', go);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    setTimeout(() => { try { inp.focus(); } catch {} }, 60);
  }
  V11.lockNow = showLock;

  // ---------------- Таймеры автоматизации ----------------
  function startTimers() {
    // Задачи по расписанию
    setInterval(async () => {
      try {
        const list = ((V().automation || {}).schedules) || []; if (!list.length) return;
        const now = new Date(); const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'); const day = now.toISOString().slice(0, 10);
        let changed = false; const next = list.map((x) => Object.assign({}, x));
        for (const s of next) {
          if (!s || !s.enabled || s.time !== hm || s.lastRun === day) continue;
          s.lastRun = day; changed = true;
          if (s.action === 'open-url' && /^https?:\/\//i.test(s.arg || '')) { try { PA.openUrlNewTab(s.arg, { activate: false }); V11.toast(L('Задача по расписанию: открыт сайт', 'Scheduled task: opened URL'), 'ok'); } catch {} }
          else if (s.action === 'clear-history') { try { await inv('history:clear'); PA.refreshInternalRoute('history'); V11.toast(L('История очищена по расписанию', 'History cleared by schedule'), 'ok'); } catch {} }
          else if (s.action === 'clear-cache') { try { await inv('v11:clearCache'); V11.toast(L('Кэш очищен по расписанию', 'Cache cleared by schedule'), 'ok'); } catch {} }
        }
        if (changed) await V11.save({ automation: { schedules: next } });
      } catch {}
    }, 30000);
    // Слежение за страницами
    setInterval(async () => {
      try {
        const list = ((V().automation || {}).watches) || []; if (!list.length) return;
        const next = list.map((x) => Object.assign({}, x)); let changed = false;
        for (const w of next) {
          if (!w || !w.enabled || Date.now() - (w.lastCheck || 0) < 4 * 60000) continue;
          const r = await inv('v11:watchCheck', { url: w.url }); if (!r || !r.ok) continue;
          w.lastCheck = Date.now(); changed = true;
          if (!w.hash) { w.hash = r.hash; }
          else if (w.hash !== r.hash) { w.hash = r.hash; w.changedAt = Date.now(); V11.toast(L('Страница изменилась: ', 'Page changed: ') + (w.title || w.url), 'info', 6000); }
        }
        if (changed) await V11.save({ automation: { watches: next } });
      } catch {}
    }, 5 * 60000);
    // Лимит памяти
    setInterval(async () => {
      try {
        const lim = Number((V().perf || {}).memoryLimitMb) || 0; if (lim <= 0) return;
        const tabs = (PA.state.tabs || []).filter((x) => x && !x.isInternal && x.webview && x.wcId != null && !x.suspended);
        let total = 0; const arr = [];
        for (const t of tabs) { let m = t.metrics; if (!m) { try { const r = await inv('tab:metrics', { wcId: t.wcId }); if (r && r.ok) m = t.metrics = { cpu: Number(r.cpu) || 0, ram: Number(r.memoryMB) || 0 }; } catch {} } if (m) { total += m.ram; arr.push(t); } }
        if (total <= lim) return;
        const act = PA.state.activeId; const cand = arr.filter((t) => t.id !== act && !t.audible).sort((a, b) => (a.lastActiveAt || 0) - (b.lastActiveAt || 0));
        if (cand.length) { PA.suspendTab(cand[0]); V11.toast(L('Лимит памяти: вкладка усыплена — ', 'Memory limit: tab suspended — ') + (cand[0].title || PA.hostOf(cand[0].url)), 'info'); }
      } catch {}
    }, 45000);
    // Расписание профилей
    const prompted = new Set();
    setInterval(async () => {
      try {
        const sch = ((V().profiles || {}).schedule) || []; if (!sch.length) return;
        const now = new Date(); const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        const curDir = (PA.state.shared && PA.state.shared.profileDir) || '';
        for (const s of sch) {
          if (!s || !s.from || !s.to || !s.profileDir) continue;
          const inRange = s.from <= s.to ? (hm >= s.from && hm <= s.to) : (hm >= s.from || hm <= s.to);
          if (!inRange) continue;
          if (String(s.profileDir).toLowerCase() === String(curDir).toLowerCase()) continue;
          const key = s.from + '-' + s.to + '-' + s.profileDir; if (prompted.has(key)) continue; prompted.add(key);
          const ok = await PA.confirmModal({ title: L('Расписание профилей', 'Profile schedule'), text: L('Сейчас действует профиль «', 'Scheduled profile: “') + (s.name || s.profileDir) + L('». Переключиться? Браузер перезапустится.', '”. Switch now? The browser will restart.'), okLabel: L('Переключить', 'Switch') });
          if (ok) { const r = await inv('profiles:relaunch', { action: 'switch', dir: s.profileDir }); if (r && r.error) V11.toast(r.error, 'error'); }
        }
      } catch {}
    }, 60000);
  }

  // ---------------- Операторы на стартовой странице ----------------
  function hookNewTabSearch() {
    document.addEventListener('submit', async (e) => {
      const f = e.target && e.target.closest ? e.target.closest('.nt-search') : null; if (!f) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const inp = f.querySelector('.nt-search-input'); const v = inp ? String(inp.value || '').trim() : ''; if (!v) return;
      let tv = v; try { tv = (await V11.transformQuery(v)) || v; } catch {}
      const url = PA.normalizeInput(tv) || tv; PA.navigateActiveTab(url);
    }, true);
  }

  // ---------------- Запуск ----------------
  let booted = false;
  function boot() {
    if (booted) return; booted = true;
    applyUi(); fixPreview(); hookNewTabSearch(); startTimers();
    try {
      const menuBtn = document.getElementById('btn-menu');
      if (menuBtn && !document.getElementById('btn-v11')) {
        const b = document.createElement('button'); b.id = 'btn-v11'; b.className = 'icon-btn'; b.title = L('Инструменты QSDEC', 'QSDEC tools'); b.innerHTML = svg('bolt', 18);
        b.addEventListener('click', () => { QSDECLazy.run('v11tools', 'openToolsHub'); });
        menuBtn.parentNode.insertBefore(b, menuBtn);
      }
    } catch {}
    // Ctrl+Shift+Z — дзен-режим
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'Z' || e.key === 'z' || e.code === 'KeyZ')) { e.preventDefault(); const on = !(S().v11 && S().v11.ui && S().v11.ui.zen); V11.save({ ui: { zen: on } }); V11.toast(on ? L('Дзен-режим включён', 'Zen mode on') : L('Дзен-режим выключен', 'Zen mode off')); }
    });
    // Блокировка профиля
    try { if (S().v11 && S().v11.privacy && S().v11.privacy.profilePinHash) showLock(); } catch {}
    // Предзагрузка
    try { if (V().perf && V().perf.prefetch) { inv('history:top', { limit: 5 }).then((list) => { if (Array.isArray(list) && list.length) inv('v11:prefetch', { urls: list.map((x) => x.url) }).catch(() => {}); }).catch(() => {}); } } catch {}
  }
  V11.boot = boot;
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    try { if (window.PA && PA.state && PA.state.settings && PA.state.shared && window.Pages && window.PF && (window.PF3 || tries > 10)) { clearInterval(timer); setTimeout(boot, 500); return; } } catch {}
    if (tries > 400) clearInterval(timer);
  }, 50);
})();
