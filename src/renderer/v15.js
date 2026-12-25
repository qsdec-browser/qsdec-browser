'use strict';
/* QSDEC Browser 1.5 — пакет новых функций (кроме редактора тем/обоев: он уже есть). */
(function () {
  const PA = () => window.PA;
  const inv = (ch, arg) => (window.qsdec && typeof window.qsdec.invoke === 'function' ? window.qsdec.invoke(ch, arg) : Promise.resolve({ ok: false }));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const L = (ru, en) => { try { return (PA().state && PA().state.lang === 'en') ? en : ru; } catch { return ru; } };
  const toast = (m, k) => { try { PA().toast(m, k || 'info'); } catch {} };
  const storeGet = (k, d) => { try { const v = localStorage.getItem('v15.' + k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const storeSet = (k, v) => { try { localStorage.setItem('v15.' + k, JSON.stringify(v)); } catch {} };

  function ensureStyle() {
    if (document.getElementById('v15-style')) return;
    const st = document.createElement('style'); st.id = 'v15-style';
    st.textContent = `.v15-modal .modal-card{width:min(980px,94vw);max-height:88vh;overflow:auto}.v15-wide .modal-card{width:min(1240px,96vw);max-height:92vh;overflow:auto}
    .v15-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}.v15-list{display:flex;flex-direction:column;gap:6px;margin-top:8px}
    .v15-item{border:1px solid #ffffff1f;border-radius:9px;padding:8px 10px;display:flex;gap:8px;align-items:center;justify-content:space-between;background:#ffffff08}
    .v15-item-main{min-width:0;flex:1}.v15-item-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.v15-item-sub{font-size:12px;opacity:.72;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .v15-pre{white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto;background:#00000030;border-radius:8px;padding:8px;font:12px Consolas,monospace}
    .v15-split{display:flex;gap:8px;height:62vh;margin-top:8px}.v15-split webview{flex:1;min-width:0;border-radius:8px;background:#fff}
    .v15-grid{display:grid;grid-template-columns:220px 1fr;gap:10px;min-height:360px}.v15-mdlist{display:flex;flex-direction:column;gap:4px;max-height:420px;overflow:auto}.v15-mdlist button{text-align:left}
    .v15-ta{width:100%;min-height:220px;resize:vertical;font:13px Consolas,monospace}.v15-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}`;
    document.head.appendChild(st);
  }
  function modal(title, html, opts) {
    ensureStyle();
    const root = document.getElementById('modal-root') || document.body;
    const wrap = document.createElement('div'); wrap.className = 'modal-backdrop v15-modal ' + ((opts && opts.cls) || '');
    wrap.innerHTML = `<div class="modal-card"><div class="pa-head"><span class="modal-title">${esc(title)}</span><button class="icon-btn small" data-v15-close>✕</button></div><div class="v15-body">${html}</div></div>`;
    root.appendChild(wrap);
    const close = () => { try { if (opts && opts.onClose) opts.onClose(); } catch {} try { wrap.remove(); } catch {} };
    wrap.querySelector('[data-v15-close]').addEventListener('click', close);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    return { el: wrap, body: wrap.querySelector('.v15-body'), close };
  }
  const activeWeb = () => { try { return PA().activeWebTab && PA().activeWebTab(); } catch { return null; } };
  const wcIdOf = (t) => { try { return t.wcId || (t.webview && t.webview.getWebContentsId()); } catch { return null; } };
  const safeUrl = (u) => String(u || '').trim();

  // 1. Split View
  function openSplitView() {
    const a = activeWeb();
    const tabs = (PA().state && PA().state.tabs || []).filter((t) => !t.isInternal && t.url);
    const other = tabs.find((t) => !a || t.id !== a.id);
    const preload = (window.qsdec && window.qsdec.env && window.qsdec.env.webviewPreloadUrl) || '';
    const m = modal(L('Разделённый экран', 'Split View'), `<div class="v15-row"><input class="input" id="v15-sv-l" style="flex:1" value="${esc(a && a.url || 'https://example.com')}"><input class="input" id="v15-sv-r" style="flex:1" value="${esc(other && other.url || 'https://example.org')}"><button class="btn primary" id="v15-sv-go">${esc(L('Открыть', 'Open'))}</button></div><div class="v15-split"><webview id="v15-sv-wl" webpreferences="backgroundThrottling=yes,spellcheck=no"></webview><webview id="v15-sv-wr" webpreferences="backgroundThrottling=yes,spellcheck=no"></webview></div>`, { cls: 'v15-wide' });
    const wl = q('#v15-sv-wl', m.el), wr = q('#v15-sv-wr', m.el);
    if (preload) { wl.setAttribute('preload', preload); wr.setAttribute('preload', preload); }
    const load = () => { wl.setAttribute('src', safeUrl(q('#v15-sv-l', m.el).value)); wr.setAttribute('src', safeUrl(q('#v15-sv-r', m.el).value)); };
    q('#v15-sv-go', m.el).addEventListener('click', load); load();
  }

  // 2. Tab Manager + 3. Session snapshots
  function snapshots() { return storeGet('sessions', []); }
  function saveCurrentSession(name) {
    const tabs = (PA().state && PA().state.tabs || []).filter((t) => (t.url && /^https?:/i.test(t.url)) || (t.isInternal && t.route && t.route !== 'newtab'));
    if (!tabs.length) { toast(L('Нет вкладок для сохранения', 'No tabs to save')); return; }
    const list = snapshots();
    list.unshift({ id: 's' + Date.now().toString(36), name: name || ('Сессия ' + new Date().toLocaleString()), at: Date.now(), tabs: tabs.map((t) => ({ url: t.url || '', route: t.isInternal ? t.route : '', title: t.title || t.url || t.route || '', pinned: !!t.pinned })) });
    storeSet('sessions', list.slice(0, 40)); toast(L('Сессия сохранена', 'Session saved'), 'ok');
  }
  function restoreSession(s) {
    let n = 0;
    for (const t of (s.tabs || [])) {
      try {
        if (t.route) PA().createTab({ internal: t.route, activate: false });
        else if (/^https?:/i.test(t.url || '')) PA().createTab({ url: t.url, activate: false });
        n++;
      } catch {}
    }
    toast(L('Открыто вкладок: ', 'Tabs opened: ') + n, 'ok');
  }
  function openTabManager() {
    const m = modal(L('Менеджер вкладок', 'Tab Manager'), `<div class="v15-row"><input class="input" id="v15-sess-name" placeholder="${esc(L('Название сессии', 'Session name'))}" style="flex:1"><button class="btn" id="v15-sess-save">${esc(L('Сохранить сессию', 'Save session'))}</button><button class="btn danger" id="v15-sleep-bg">${esc(L('Усыпить фоновые', 'Sleep background'))}</button></div><div id="v15-tabs" class="v15-list"><div class="small muted">…</div></div><div class="v15-row" style="margin-top:12px"><b>${esc(L('Сохранённые сессии', 'Saved sessions'))}</b></div><div id="v15-sessions" class="v15-list"></div>`, { cls: 'v15-wide' });
    const tabs = PA().state.tabs || [];
    q('#v15-tabs', m.el).innerHTML = tabs.map((t) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(t.title || t.url || (t.isInternal ? t.route : '—'))}</div><div class="v15-item-sub">${esc(t.url || (t.isInternal ? 'internal:' + t.route : ''))}${t.pinned ? ' · pinned' : ''}${t.audible ? ' · audio' : ''}${t.suspended ? ' · suspended' : ''}</div></div><span class="small" data-v15-mem="${esc(t.id)}">—</span><button class="btn small-btn" data-v15-tab="sel" data-id="${esc(t.id)}">${esc(L('Открыть', 'Open'))}</button><button class="btn small-btn" data-v15-tab="sleep" data-id="${esc(t.id)}">${esc(L('Усыпить', 'Sleep'))}</button><button class="btn small-btn danger" data-v15-tab="close" data-id="${esc(t.id)}">✕</button></div>`).join('') || '<div class="small muted">Нет вкладок</div>';
    (async () => { for (const t of tabs) { const el = q(`[data-v15-mem="${CSS.escape(t.id)}"]`, m.el); if (!el) continue; const id = wcIdOf(t); if (!id) { el.textContent = '—'; continue; } try { const r = await inv('tab:metrics', { wcId: id }); if (r && r.ok) el.textContent = `${Math.round(Number(r.memoryMB) || 0)} МБ · ${Math.round(Number(r.cpu) || 0)}%`; } catch {} } })();
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v15-tab]'); if (!b) return;
      const t = tabs.find((x) => x.id === b.dataset.id); if (!t) return;
      if (b.dataset.v15Tab === 'sel') PA().selectTab(t.id);
      else if (b.dataset.v15Tab === 'sleep') { try { PA().suspendTab(t); } catch {} }
      else if (b.dataset.v15Tab === 'close') { try { PA().closeTab(t.id); m.close(); } catch {} }
    });
    q('#v15-sess-save', m.el).addEventListener('click', () => { saveCurrentSession(q('#v15-sess-name', m.el).value.trim()); m.close(); openTabManager(); });
    q('#v15-sleep-bg', m.el).addEventListener('click', () => { let n = 0; for (const t of tabs) { if (t.id !== PA().state.activeId && t.webview && !t.pinned && !t.audible) { try { PA().suspendTab(t); n++; } catch {} } } toast(L('Усыплено фоновых: ', 'Slept background: ') + n, 'ok'); m.close(); openTabManager(); });
    const sList = snapshots();
    q('#v15-sessions', m.el).innerHTML = sList.length ? sList.map((s) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(s.name)}</div><div class="v15-item-sub">${esc(new Date(s.at).toLocaleString())} · ${s.tabs.length} ${esc(L('вкладок', 'tabs'))}</div></div><button class="btn small-btn primary" data-v15-sess-open="${esc(s.id)}">${esc(L('Восстановить', 'Restore'))}</button><button class="btn small-btn danger" data-v15-sess-del="${esc(s.id)}">✕</button></div>`).join('') : `<div class="small muted">${esc(L('Пока нет сохранённых сессий', 'No saved sessions yet'))}</div>`;
    q('#v15-sessions', m.el).addEventListener('click', (e) => {
      const o = e.target.closest('[data-v15-sess-open]'), d = e.target.closest('[data-v15-sess-del]');
      if (o) { const s = snapshots().find((x) => x.id === o.dataset.v15SessOpen); if (s) { restoreSession(s); m.close(); } }
      if (d) { storeSet('sessions', snapshots().filter((x) => x.id !== d.dataset.v15SessDel)); m.close(); openTabManager(); }
    });
  }

  // 4. PWA windows
  function openPwa(url, name) {
    url = safeUrl(url); if (!url) return;
    if (!/^[a-z]+:\/\//i.test(url)) url = 'https://' + url;
    try {
      const names = storeGet('pwa', []);
      if (!names.some((x) => x.url === url)) { names.push({ url, name: name || url }); storeSet('pwa', names.slice(0, 30)); }
      const w = window.open(url, 'qsdec-app-' + encodeURIComponent(url).slice(0, 40), 'width=1200,height=800,popup=yes');
      if (!w) { PA().openUrlNewTab(url, { activate: true }); toast(L('Открыто в отдельной вкладке', 'Opened in a tab')); }
    } catch { try { PA().openUrlNewTab(url, { activate: true }); } catch {} }
  }
  function openPwaManager() {
    const list = storeGet('pwa', []);
    const m = modal(L('PWA-окна (сайты как приложения)', 'PWA windows'), `<div class="v15-row"><input class="input" id="v15-pwa-url" placeholder="https://..." style="flex:1"><input class="input" id="v15-pwa-name" placeholder="${esc(L('Название', 'Name'))}" style="width:180px"><button class="btn primary" id="v15-pwa-add">${esc(L('Создать окно', 'Create window'))}</button></div><div id="v15-pwa-list" class="v15-list"></div>`);
    const paint = () => { const arr = storeGet('pwa', []); q('#v15-pwa-list', m.el).innerHTML = arr.map((x, i) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(x.name || x.url)}</div><div class="v15-item-sub">${esc(x.url)}</div></div><button class="btn small-btn primary" data-v15-pwa-open="${i}">${esc(L('Открыть', 'Open'))}</button><button class="btn small-btn danger" data-v15-pwa-del="${i}">✕</button></div>`).join('') || `<div class="small muted">${esc(L('Список пуст', 'Empty'))}</div>`; };
    paint();
    q('#v15-pwa-add', m.el).addEventListener('click', () => { const u = q('#v15-pwa-url', m.el).value.trim(); if (!u) return; openPwa(u, q('#v15-pwa-name', m.el).value.trim()); q('#v15-pwa-url', m.el).value = ''; paint(); });
    q('#v15-pwa-list', m.el).addEventListener('click', (e) => { const o = e.target.closest('[data-v15-pwa-open]'), d = e.target.closest('[data-v15-pwa-del]'); const arr = storeGet('pwa', []); if (o) { const x = arr[Number(o.dataset.v15PwaOpen)]; if (x) openPwa(x.url, x.name); } if (d) { arr.splice(Number(d.dataset.v15PwaDel), 1); storeSet('pwa', arr); paint(); } });
  }

  // 5. Privacy report per site
  async function openPrivacyReport() {
    const t = activeWeb(); if (!t) { toast(L('Откройте сайт', 'Open a site first')); return; }
    let host = ''; try { host = new URL(t.url).hostname; } catch {}
    const m = modal(L('Приватный отчёт по сайту', 'Site privacy report') + (host ? ' — ' + host : ''), `<div class="small muted">${esc(L('Собираю данные…', 'Collecting…'))}</div>`);
    let info = null; try { info = await inv('privacy:siteinfo', { wcId: wcIdOf(t), host }); } catch {}
    let report = []; try { report = await inv('adblock:report'); } catch {}
    const mine = Array.isArray(report) ? report.filter((x) => !x.wcId || x.wcId === wcIdOf(t) || String(x.url || '').includes(host)) : [];
    const totalBlocked = Number(t.blocked || 0) || mine.length;
    m.body.innerHTML = `<div class="v15-row"><span class="chip">${esc(L('Заблокировано трекеров/рекламы: ', 'Trackers/ads blocked: '))}${totalBlocked}</span><span class="chip">${esc(L('Cookies/разрешения', 'Cookies/permissions'))}</span></div><div class="v15-pre">${esc(JSON.stringify(info || {}, null, 2)).slice(0, 12000)}</div><div class="v15-row" style="margin-top:8px"><button class="btn danger" id="v15-priv-clear">${esc(L('Очистить данные этого сайта', 'Clear site data'))}</button></div>`;
    q('#v15-priv-clear', m.body).addEventListener('click', async () => { try { await inv('privacy:clearSite', { host, wcId: wcIdOf(t) }); toast(L('Данные сайта очищены', 'Site data cleared'), 'ok'); } catch { toast(L('Не удалось очистить', 'Failed to clear'), 'error'); } });
  }

  // 6. Private screenshot with PII blur
  async function screenshotPrivate() {
    const t = activeWeb(); if (!t || !t.webview) { toast(L('Откройте сайт', 'Open a site first')); return; }
    const wv = t.webview; let found = 0;
    try {
      found = await wv.executeJavaScript(`(() => { try {
        let st = document.getElementById('v15-pii-style');
        if (!st) { st = document.createElement('style'); st.id = 'v15-pii-style'; st.textContent = '.v15-pii-blur{filter:blur(6px)!important}'; (document.head || document.documentElement).appendChild(st); }
        const re = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}|(?:\\+?7|8)?[\\s(-]*\\d{3}[\\s)-]*\\d{3}[\\s-]*\\d{2}[\\s-]*\\d{2}|\\b(?:\\d[ -]?){16}\\b/;
        let n = 0; const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT); let node;
        while ((node = walker.nextNode())) { if (node.parentElement && /SCRIPT|STYLE|NOSCRIPT/.test(node.parentElement.tagName)) continue; if (re.test(node.nodeValue || '')) { node.parentElement.classList.add('v15-pii-blur'); n++; } }
        document.querySelectorAll('input[type=password],input[type=email],input[type=tel]').forEach((el) => { el.classList.add('v15-pii-blur'); n++; });
        return n;
      } catch (e) { return 0; } })()`, true);
    } catch {}
    try {
      const r = await inv('screenshot:capture', { wcId: wcIdOf(t) });
      if (r && r.ok && r.dataUrl) { const s = await inv('screenshot:save', { dataUrl: r.dataUrl, name: 'qsdec-private-' + new Date().toISOString().replace(/[:.]/g, '-') + '.png' }); toast(L('Скриншот сохранён: ', 'Screenshot saved: ') + ((s && (s.path || s.filePath)) || '') + ' · ' + L('скрыто элементов: ', 'blurred: ') + found, 'ok', 5000); }
      else toast(L('Скриншот не удался', 'Screenshot failed') + ': ' + ((r && r.error) || ''), 'error');
    } catch (e) { toast(L('Скриншот не удался', 'Screenshot failed'), 'error'); }
    try { await wv.executeJavaScript(`(() => { document.querySelectorAll('.v15-pii-blur').forEach((el) => el.classList.remove('v15-pii-blur')); const st = document.getElementById('v15-pii-style'); if (st) st.remove(); })()`, true); } catch {}
  }

  // 7. Share page via QR / link
  async function shareCurrentPage() {
    const t = activeWeb(); if (!t || !t.url) { toast(L('Откройте сайт', 'Open a site first')); return; }
    const url = t.url; let qr = '';
    if (typeof window.qrcode !== 'function' && window.QSDECLazy) { try { await QSDECLazy.load('qrcode'); } catch {} }
    try { if (typeof window.qrcode === 'function') { const c = window.qrcode(0, 'M'); c.addData(url); c.make(); qr = c.createDataURL(6, 4); } } catch {}
    const m = modal(L('Поделиться страницей', 'Share page'), `${qr ? `<div style="text-align:center"><img src="${qr}" style="max-width:280px;width:100%;border-radius:10px;background:#fff;padding:8px"></div>` : ''}<div class="v15-row"><input class="input" id="v15-share-url" style="flex:1" value="${esc(url)}"><button class="btn primary" id="v15-share-copy">${esc(L('Копировать ссылку', 'Copy link'))}</button></div><div class="small muted">${esc(L('Отсканируйте QR-код телефоном, чтобы открыть страницу на другом устройстве.', 'Scan the QR code with your phone to open the page on another device.'))}</div>`);
    q('#v15-share-copy', m.el).addEventListener('click', () => { try { PA().copyText(url); toast(L('Ссылка скопирована', 'Link copied'), 'ok'); } catch {} });
  }

  // 8. Isolated site profiles / multi-account
  function openSiteProfiles() {
    const t = activeWeb(); let host = ''; try { host = t ? new URL(t.url).hostname : ''; } catch {}
    const all = storeGet('siteProfiles', {});
    const m = modal(L('Профили сайтов (мультиаккаунты)', 'Site profiles (multi-account)'), `<div class="v15-row"><input class="input" id="v15-sp-host" placeholder="${esc(L('Домен', 'Domain'))}" style="flex:1" value="${esc(host)}"><input class="input" id="v15-sp-url" placeholder="${esc(L('URL для открытия', 'URL to open'))}" style="flex:1" value="${esc(t && t.url || '')}"></div><div class="v15-row"><input class="input" id="v15-sp-name" placeholder="${esc(L('Название профиля (например, Работа)', 'Profile name'))}" style="flex:1"><button class="btn primary" id="v15-sp-add">${esc(L('Открыть в новом профиле', 'Open in new profile'))}</button></div><div id="v15-sp-list" class="v15-list"></div>`);
    const paint = () => { const map = storeGet('siteProfiles', {}); const rows = []; for (const [h, arr] of Object.entries(map)) for (const p of arr) rows.push(`<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(h)} · ${esc(p.name)}</div><div class="v15-item-sub">partition=${esc(p.partition)}</div></div><button class="btn small-btn" data-v15-sp-open="${esc(h)}|${esc(p.id)}">${esc(L('Открыть', 'Open'))}</button><button class="btn small-btn danger" data-v15-sp-del="${esc(h)}|${esc(p.id)}">✕</button></div>`); q('#v15-sp-list', m.el).innerHTML = rows.join('') || `<div class="small muted">${esc(L('Профилей пока нет', 'No profiles yet'))}</div>`; };
    const openProfile = (h, p, url) => {
      const target = url || (h ? 'https://' + h + '/' : ''); if (!target) return;
      try { PA().createTab({ url: target, activate: true, partition: p.partition }); toast(L('Открыто в профиле: ', 'Opened in profile: ') + p.name, 'ok'); }
      catch { try { PA().openUrlNewTab(target, { activate: true }); } catch {} }
    };
    paint();
    q('#v15-sp-add', m.el).addEventListener('click', () => {
      const h = q('#v15-sp-host', m.el).value.trim().toLowerCase(); const name = q('#v15-sp-name', m.el).value.trim() || ('Профиль ' + (Object.keys(storeGet('siteProfiles', {})).length + 1)); const url = q('#v15-sp-url', m.el).value.trim();
      if (!h) return;
      const map = storeGet('siteProfiles', {}); const arr = map[h] || []; const id = 'p' + Date.now().toString(36);
      const p = { id, name, partition: 'persist:v15-' + h.replace(/[^a-z0-9.-]/g, '_') + '-' + id };
      arr.push(p); map[h] = arr; storeSet('siteProfiles', map); paint(); openProfile(h, p, url || ('https://' + h + '/'));
    });
    q('#v15-sp-list', m.el).addEventListener('click', (e) => {
      const o = e.target.closest('[data-v15-sp-open]'), d = e.target.closest('[data-v15-sp-del]'); const map = storeGet('siteProfiles', {});
      if (o) { const [h, id] = o.dataset.v15SpOpen.split('|'); const p = (map[h] || []).find((x) => x.id === id); if (p) openProfile(h, p); }
      if (d) { const [h, id] = d.dataset.v15SpDel.split('|'); map[h] = (map[h] || []).filter((x) => x.id !== id); if (!map[h].length) delete map[h]; storeSet('siteProfiles', map); paint(); }
    });
  }

  // 9-10-11-12. Markdown vault, templates, web clipper, PDF notes
  function mdNotes() { return storeGet('mdNotes', []); }
  function saveMdNotes(arr) { storeSet('mdNotes', arr); }
  async function dirHandle() {
    try { if (typeof window.showDirectoryPicker === 'function') return await window.showDirectoryPicker({ mode: 'readwrite' }); } catch {}
    return null;
  }
  async function exportAllMd() {
    const notes = mdNotes(); if (!notes.length) { toast(L('Заметок нет', 'No notes')); return; }
    const dir = await dirHandle();
    if (dir) { let n = 0; for (const note of notes) { try { const fh = await dir.getFileHandle((note.title || 'note').replace(/[\\/:*?"<>|]+/g, '_') + '.md', { create: true }); const w = await fh.createWritable(); await w.write(`# ${note.title || 'Заметка'}\n\n${note.md || ''}\n`); await w.close(); n++; } catch {} } toast(L('Экспортировано в папку: ', 'Exported to folder: ') + n, 'ok'); return; }
    const all = notes.map((n) => `# ${n.title || 'Заметка'}\n\n${n.md || ''}\n`).join('\n---\n\n');
    try { const r = await inv('app:saveTextFile', { defaultName: 'qsdec-notes.md', content: all, filters: [{ name: 'Markdown', extensions: ['md'] }] }); if (r && r.ok) toast(L('Заметки экспортированы', 'Notes exported'), 'ok'); } catch {}
  }
  async function importMdFolder() {
    const dir = await dirHandle(); if (!dir) { toast(L('Выбор папки недоступен — используется экспорт в файл', 'Folder picker unavailable')); return; }
    const notes = mdNotes(); let n = 0;
    try { for await (const [name, h] of dir.entries()) { if (h.kind !== 'file' || !/\.md$/i.test(name)) continue; const f = await h.getFile(); const text = await f.text(); notes.push({ id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: name.replace(/\.md$/i, ''), md: text.replace(/^#\s+.*\n+/, ''), updatedAt: Date.now() }); n++; } } catch {}
    saveMdNotes(notes); toast(L('Импортировано заметок: ', 'Notes imported: ') + n, 'ok');
  }
  function openMarkdownVault() {
    const m = modal(L('Markdown-хранилище заметок', 'Markdown notes vault'), `<div class="v15-row"><button class="btn primary" id="v15-md-new">＋ ${esc(L('Новая заметка', 'New note'))}</button><button class="btn" id="v15-md-save">${esc(L('Сохранить', 'Save'))}</button><button class="btn" id="v15-md-export">${esc(L('Экспорт в папку/файл', 'Export'))}</button><button class="btn" id="v15-md-import">${esc(L('Импорт папки', 'Import folder'))}</button><span class="small muted">${esc(L('Поддерживаются [[ссылки]] между заметками', 'Supports [[wiki links]]'))}</span></div><div class="v15-grid"><div class="v15-mdlist" id="v15-md-list"></div><div><div class="v15-row"><input class="input" id="v15-md-title" placeholder="${esc(L('Название', 'Title'))}" style="flex:1"></div><textarea class="input v15-ta" id="v15-md-text" placeholder="${esc(L('Текст в Markdown…', 'Markdown text…'))}"></textarea><div class="v15-pre" id="v15-md-preview" style="max-height:160px"></div></div></div>`, { cls: 'v15-wide' });
    let cur = null;
    const paintList = () => { const arr = mdNotes(); q('#v15-md-list', m.el).innerHTML = arr.map((n) => `<button class="btn small-btn" data-v15-md="${esc(n.id)}" style="${cur && cur.id === n.id ? 'border-color:#22d3ee' : ''}">${esc(n.title || 'Без названия')}</button>`).join('') || `<div class="small muted">${esc(L('Пусто', 'Empty'))}</div>`; };
    const show = (n) => { cur = n; q('#v15-md-title', m.el).value = n ? n.title || '' : ''; q('#v15-md-text', m.el).value = n ? n.md || '' : ''; const prev = q('#v15-md-preview', m.el); const md = n ? n.md || '' : ''; prev.innerHTML = esc(md).replace(/^### (.*)$/gm, '<b>$1</b>').replace(/^## (.*)$/gm, '<b>$1</b>').replace(/^# (.*)$/gm, '<b>$1</b>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[\[([^\]]+)\]\]/g, '↗ $1').replace(/\n/g, '<br>'); paintList(); };
    paintList(); const first = mdNotes()[0]; if (first) show(first);
    q('#v15-md-list', m.el).addEventListener('click', (e) => { const b = e.target.closest('[data-v15-md]'); if (!b) return; show(mdNotes().find((x) => x.id === b.dataset.v15Md)); });
    q('#v15-md-new', m.el).addEventListener('click', () => { const arr = mdNotes(); const n = { id: 'n' + Date.now().toString(36), title: 'Новая заметка', md: '', updatedAt: Date.now() }; arr.unshift(n); saveMdNotes(arr); show(n); });
    q('#v15-md-save', m.el).addEventListener('click', () => {
      const arr = mdNotes(); const title = q('#v15-md-title', m.el).value.trim() || 'Без названия'; const md = q('#v15-md-text', m.el).value;
      if (!cur) { cur = { id: 'n' + Date.now().toString(36), title, md, updatedAt: Date.now() }; arr.unshift(cur); } else { const x = arr.find((n) => n.id === cur.id); if (x) { x.title = title; x.md = md; x.updatedAt = Date.now(); } }
      saveMdNotes(arr); paintList(); toast(L('Заметка сохранена', 'Note saved'), 'ok');
    });
    q('#v15-md-export', m.el).addEventListener('click', exportAllMd);
    q('#v15-md-import', m.el).addEventListener('click', async () => { await importMdFolder(); paintList(); const f = mdNotes()[0]; if (f) show(f); });
  }
  function openNoteTemplates() {
    const tpls = [['quote', 'Цитата', '> '], ['task', 'Задача', '- [ ] '], ['summary', 'Конспект', '## Итоги\n\n- '], ['source', 'Источник', 'Источник: ']];
    const m = modal(L('Шаблоны заметок и веб-клиппер', 'Note templates & web clipper'), `<div class="v15-row"><select class="select" id="v15-tpl">${tpls.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select><button class="btn" id="v15-clip">${esc(L('Вставить выделенное со страницы', 'Clip selection'))}</button><input class="input" id="v15-tpl-src" placeholder="${esc(L('Источник (URL)', 'Source URL'))}" style="flex:1"></div><input class="input" id="v15-tpl-title" placeholder="${esc(L('Название заметки', 'Note title'))}" style="width:100%;margin:6px 0"><textarea class="input v15-ta" id="v15-tpl-text" placeholder="${esc(L('Текст заметки', 'Note text'))}"></textarea><div class="v15-row"><button class="btn primary" id="v15-tpl-save">${esc(L('Сохранить в хранилище', 'Save to vault'))}</button></div>`);
    q('#v15-tpl-src', m.el).value = (activeWeb() && activeWeb().url) || ''; q('#v15-tpl-title', m.el).value = (activeWeb() && activeWeb().title) || '';
    q('#v15-clip', m.el).addEventListener('click', async () => { const t = activeWeb(); if (!t || !t.webview) { toast(L('Откройте сайт', 'Open a site')); return; } try { const sel = await t.webview.executeJavaScript('String(window.getSelection && window.getSelection().toString() || "")', true); q('#v15-tpl-text', m.el).value += (sel || ''); toast(L('Выделение добавлено', 'Selection added'), 'ok'); } catch { toast(L('Не удалось получить выделение', 'Could not get selection'), 'error'); } });
    q('#v15-tpl-save', m.el).addEventListener('click', () => { const kind = q('#v15-tpl', m.el).value; const pref = (tpls.find((x) => x[0] === kind) || ['', '', ''])[2]; const title = q('#v15-tpl-title', m.el).value.trim() || 'Заметка'; const text = q('#v15-tpl-text', m.el).value; const src = q('#v15-tpl-src', m.el).value.trim(); const arr = mdNotes(); arr.unshift({ id: 'n' + Date.now().toString(36), title, md: pref + text + (src ? '\n\n' + src : ''), updatedAt: Date.now() }); saveMdNotes(arr); toast(L('Сохранено в Markdown-хранилище', 'Saved to Markdown vault'), 'ok'); m.close(); });
  }
  function openPdfNotes() {
    const t = activeWeb(); const m = modal(L('PDF-заметки и аннотации', 'PDF notes & annotations'), `<div class="small muted">${esc(L('Заметка привязывается к текущему PDF/странице и сохраняется в Markdown-хранилище.', 'The note is attached to the current PDF/page and saved in the Markdown vault.'))}</div><div class="v15-row"><input class="input" id="v15-pdf-page" placeholder="${esc(L('Страница/раздел', 'Page/section'))}" style="width:180px"><input class="input" id="v15-pdf-title" style="flex:1" value="${esc(t && t.title || 'PDF')}"></div><textarea class="input v15-ta" id="v15-pdf-text" placeholder="${esc(L('Комментарий/аннотация', 'Comment/annotation'))}"></textarea><div class="v15-row"><button class="btn primary" id="v15-pdf-save">${esc(L('Сохранить аннотацию', 'Save annotation'))}</button></div>`);
    q('#v15-pdf-save', m.el).addEventListener('click', () => { const arr = mdNotes(); arr.unshift({ id: 'n' + Date.now().toString(36), title: q('#v15-pdf-title', m.el).value.trim() || 'PDF', md: `PDF: ${(t && t.url) || ''}\nСтраница: ${q('#v15-pdf-page', m.el).value || '—'}\n\n${q('#v15-pdf-text', m.el).value}`, updatedAt: Date.now() }); saveMdNotes(arr); toast(L('Аннотация сохранена', 'Annotation saved'), 'ok'); m.close(); });
  }

  // 13-14-15-16. Downloads queue, checksums, ZIP unpack, PiP
  function applyDownloadLimit(limit) { try { const list = (PA().state && PA().state.downloads) || []; let active = 0; for (const d of list) { if (d.state === 'progressing') { active++; if (active > limit) inv('downloads:action', { id: d.id, action: 'pause' }); } } } catch {} }
  async function parseZipAndExtract(file, dir) {
    const buf = await file.arrayBuffer(); const u8 = new Uint8Array(buf); const dv = new DataView(buf);
    let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('ZIP: не найдена центральная директория');
    const count = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true); const dec = new TextDecoder();
    const files = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
      const name = dec.decode(u8.slice(off + 46, off + 46 + nlen)); off += 46 + nlen + elen + clen;
      if (name.endsWith('/')) { files.push({ name, dir: true }); continue; }
      const lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true); const start = lho + 30 + lnlen + lelen; const data = u8.slice(start, start + csize);
      let out;
      if (method === 0) out = data;
      else if (method === 8 && typeof DecompressionStream === 'function') { const ds = new DecompressionStream('deflate-raw'); const stream = new Blob([data]).stream().pipeThrough(ds); out = new Uint8Array(await new Response(stream).arrayBuffer()); }
      else throw new Error('ZIP: неподдерживаемый метод сжатия ' + method);
      files.push({ name, data: out, dir: false });
    }
    let saved = 0;
    for (const f of files) {
      if (f.dir) { if (dir) { try { await dir.getDirectoryHandle(f.name.replace(/\/$/, ''), { create: true }); } catch {} } continue; }
      if (dir) {
        const parts = f.name.split('/').filter(Boolean); let d = dir;
        for (let i = 0; i < parts.length - 1; i++) d = await d.getDirectoryHandle(parts[i], { create: true });
        const fh = await d.getFileHandle(parts[parts.length - 1], { create: true }); const w = await fh.createWritable(); await w.write(f.data); await w.close(); saved++;
      } else { const a = document.createElement('a'); const url = URL.createObjectURL(new Blob([f.data])); a.href = url; a.download = f.name.split('/').pop() || 'file'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 3000); saved++; }
    }
    return saved;
  }
  function openDownloadsPanel() {
    const m = modal(L('Очередь загрузок, проверка и распаковка', 'Download queue, checksum & unpack'), `<div class="v15-row"><label>${esc(L('Одновременно активных:', 'Max active:'))}</label><input class="input" id="v15-dl-limit" type="number" min="1" max="10" style="width:80px" value="${esc(storeGet('dlLimit', 2))}"><button class="btn" id="v15-dl-apply">${esc(L('Применить', 'Apply'))}</button><button class="btn" id="v15-dl-pause">${esc(L('Пауза всех', 'Pause all'))}</button><button class="btn" id="v15-dl-resume">${esc(L('Возобновить все', 'Resume all'))}</button><button class="btn" id="v15-dl-clear">${esc(L('Очистить историю', 'Clear list'))}</button></div><div class="v15-row"><input type="file" id="v15-zip-file" accept=".zip" style="display:none"><button class="btn" id="v15-zip-btn">${esc(L('Распаковать ZIP-архив…', 'Unpack ZIP archive…'))}</button><span id="v15-zip-info" class="small muted"></span></div><div id="v15-dl-list" class="v15-list"></div>`, { cls: 'v15-wide' });
    const paint = () => { const list = (PA().state && PA().state.downloads) || []; q('#v15-dl-list', m.el).innerHTML = list.map((d) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(d.filename || d.url)}</div><div class="v15-item-sub">${esc(d.state)} · ${esc(d.path || '')}</div></div><button class="btn small-btn" data-v15-dl="pause" data-id="${esc(d.id)}" ${d.state !== 'progressing' ? 'disabled' : ''}>Пауза</button><button class="btn small-btn" data-v15-dl="resume" data-id="${esc(d.id)}" ${d.state !== 'paused' ? 'disabled' : ''}>Продолжить</button><button class="btn small-btn" data-v15-dl="hash" data-id="${esc(d.id)}" ${!d.path ? 'disabled' : ''}>SHA-256</button></div>`).join('') || `<div class="small muted">${esc(L('Загрузок нет', 'No downloads'))}</div>`; };
    paint();
    q('#v15-dl-apply', m.el).addEventListener('click', () => { const lim = Math.max(1, Math.min(10, Number(q('#v15-dl-limit', m.el).value) || 2)); storeSet('dlLimit', lim); applyDownloadLimit(lim); toast(L('Лимит: ', 'Limit: ') + lim, 'ok'); });
    q('#v15-dl-pause', m.el).addEventListener('click', () => { ((PA().state && PA().state.downloads) || []).forEach((d) => { if (d.state === 'progressing') inv('downloads:action', { id: d.id, action: 'pause' }); }); });
    q('#v15-dl-resume', m.el).addEventListener('click', () => { ((PA().state && PA().state.downloads) || []).forEach((d) => { if (d.state === 'paused') inv('downloads:action', { id: d.id, action: 'resume' }); }); });
    q('#v15-dl-clear', m.el).addEventListener('click', () => { try { inv('downloads:clear'); } catch {} });
    q('#v15-dl-list', m.el).addEventListener('click', async (e) => {
      const b = e.target.closest('[data-v15-dl]'); if (!b) return; const d = ((PA().state && PA().state.downloads) || []).find((x) => x.id === b.dataset.id); if (!d) return;
      if (b.dataset.v15Dl !== 'hash') { try { await inv('downloads:action', { id: d.id, action: b.dataset.v15Dl }); } catch {} return; }
      const expected = prompt(L('Ожидаемая SHA-256 (необязательно):', 'Expected SHA-256 (optional):'), '') || '';
      try { const r = await inv('localai:hashFile', { filePath: d.path }); const hash = String((r && (r.sha256 || r.hash)) || JSON.stringify(r || {})).toLowerCase(); if (expected && hash !== expected.trim().toLowerCase()) toast(L('SHA-256 НЕ совпадает: ', 'SHA-256 mismatch: ') + hash, 'error', 8000); else toast(L('SHA-256: ', 'SHA-256: ') + hash, 'ok', 8000); } catch (err) { toast(L('Не удалось вычислить хеш', 'Hash failed'), 'error'); }
    });
    const zi = q('#v15-zip-file', m.el); q('#v15-zip-btn', m.el).addEventListener('click', () => zi.click());
    zi.addEventListener('change', async () => { const f = zi.files && zi.files[0]; if (!f) return; let dir = null; try { if (typeof window.showDirectoryPicker === 'function') dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch {} if (!dir && !confirm(L('Папка не выбрана. Сохранить файлы через загрузки браузера?', 'No folder selected. Save files via browser downloads?'))) return; try { const n = await parseZipAndExtract(f, dir); q('#v15-zip-info', m.el).textContent = L('Файлов распаковано: ', 'Extracted: ') + n; toast(L('Файлов распаковано: ', 'Extracted: ') + n, 'ok'); } catch (err) { toast(String(err.message || err), 'error'); } });
  }
  async function openVideoPiP() {
    const t = activeWeb(); if (!t || !t.webview) { toast(L('Откройте сайт с видео', 'Open a page with video')); return; }
    try { const ok = await t.webview.executeJavaScript(`(() => { try { if (document.pictureInPictureElement) { document.exitPictureInPicture(); return 'exit'; } const v = [...document.querySelectorAll('video')].find((x) => !x.paused) || document.querySelector('video'); if (!v) return 'none'; v.requestPictureInPicture(); return 'pip'; } catch (e) { return 'err:' + e.message; } })()`, true); if (String(ok).startsWith('err')) toast(L('PiP: ', 'PiP: ') + ok, 'error'); else if (ok === 'none') toast(L('Видео не найдено', 'No video found')); else toast(L('PiP переключён', 'PiP toggled'), 'ok'); } catch { toast(L('PiP недоступен на этой странице', 'PiP unavailable'), 'error'); }
  }

  // 17. AI agent over tabs
  async function openAiAgent() {
    const tabs = (PA().state && PA().state.tabs || []).filter((t) => !t.isInternal && t.url);
    const m = modal(L('ИИ-агент по вкладкам', 'AI tabs agent'), `<div class="small muted">${esc(L('Агент видит открытые вкладки и текст активной страницы.', 'The agent sees open tabs and the active page text.'))}</div><div class="v15-tabs">${[['summary', L('Собрать статьи в заметку', 'Collect articles into note')], ['compare', L('Сравнить две вкладки', 'Compare two tabs')], ['tasks', L('Список задач со страницы', 'Extract tasks')], ['custom', L('Свой запрос', 'Custom prompt')]].map(([k, n]) => `<button class="btn small-btn" data-v15-ai="${k}">${esc(n)}</button>`).join('')}</div><textarea class="input v15-ta" id="v15-ai-q" placeholder="${esc(L('Запрос к ИИ (для «Свой запрос»)', 'Prompt (for custom)'))}"></textarea><div class="v15-row"><button class="btn primary" id="v15-ai-run">${esc(L('Выполнить', 'Run'))}</button><button class="btn" id="v15-ai-save">${esc(L('Сохранить ответ в заметки', 'Save answer to notes'))}</button></div><div class="v15-pre" id="v15-ai-out">${esc(L('Ответ появится здесь…', 'Answer will appear here…'))}</div>`);
    let mode = 'summary'; qa('[data-v15-ai]', m.el).forEach((b) => b.addEventListener('click', () => { mode = b.dataset.v15Ai; toast(L('Режим: ', 'Mode: ') + mode); }));
    async function pageText(t, limit) { if (!t || !t.webview) return ''; try { return await t.webview.executeJavaScript(`String(document.body && document.body.innerText || '').slice(0, ${limit || 6000})`, true); } catch { return ''; } }
    q('#v15-ai-run', m.el).addEventListener('click', async () => {
      if (!window.PF || typeof window.PF.aiComplete !== 'function') { toast(L('ИИ недоступен: модуль features.js не загружен', 'AI unavailable'), 'error'); return; }
      const out = q('#v15-ai-out', m.el); out.textContent = L('Думаю…', 'Thinking…');
      const active = activeWeb(); const tabsList = tabs.slice(0, 15).map((t, i) => `${i + 1}. ${t.title || ''} — ${t.url}`).join('\n');
      let prompt = '';
      if (mode === 'summary') { let texts = ''; for (const t of tabs.slice(0, 5)) { texts += `\n### ${t.title || t.url}\n${(await pageText(t, 2500)).slice(0, 2500)}\n`; } prompt = `Собери краткие тезисы по открытым статьям и оформи как Markdown-заметку:\n${tabsList}\n${texts}`; }
      else if (mode === 'compare') { const webTabs = tabs.filter((t) => t.webview); const a = active || webTabs[0], b = webTabs.find((t) => t.id !== (a && a.id)) || webTabs[1]; if (!b) { toast(L('Нужно минимум две веб-вкладки', 'Need at least two web tabs')); return; } prompt = `Сравни две страницы: сходства, различия, вывод.\n1) ${a.title} (${a.url})\n${(await pageText(a, 4000)).slice(0, 4000)}\n2) ${b.title} (${b.url})\n${(await pageText(b, 4000)).slice(0, 4000)}`; }
      else if (mode === 'tasks') { prompt = `Выдели задачи и действия со страницы в виде Markdown-чеклиста:\n${active ? active.url : ''}\n${(await pageText(active, 6000)).slice(0, 6000)}`; }
      else prompt = `${q('#v15-ai-q', m.el).value || 'Кратко ответь'}\n\nОткрытые вкладки:\n${tabsList}\n\nАктивная страница:\n${(await pageText(active, 6000)).slice(0, 6000)}`;
      try { const res = await window.PF.aiComplete(prompt, { temperature: 0.3 }); const text = typeof res === 'string' ? res : (res && (res.text || res.content)) || JSON.stringify(res || ''); out.textContent = text; out.dataset.answer = text; } catch (e) { out.textContent = L('Ошибка ИИ: ', 'AI error: ') + String(e.message || e); }
    });
    q('#v15-ai-save', m.el).addEventListener('click', () => { const text = q('#v15-ai-out', m.el).dataset.answer || q('#v15-ai-out', m.el).textContent; const arr = mdNotes(); arr.unshift({ id: 'n' + Date.now().toString(36), title: 'ИИ-агент: ' + new Date().toLocaleString(), md: text, updatedAt: Date.now() }); saveMdNotes(arr); toast(L('Ответ сохранён в Markdown-хранилище', 'Answer saved'), 'ok'); });
  }

  // 18 + 24. Rules builder and dark theme for sites
  function darkCss() { return 'html{filter:invert(1) hue-rotate(180deg)!important;background:#111!important}img,video,picture,canvas,svg,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}'; }
  async function applyDarkToTab(t, on) {
    if (!t || !t.webview) return;
    if (on && !t._v15DarkId) { try { t._v15DarkId = await t.webview.insertCSS(darkCss()); } catch {} }
    else if (!on && t._v15DarkId) { try { await t.webview.removeInsertedCSS(t._v15DarkId); } catch {} t._v15DarkId = null; }
  }
  function hostOf(t) { try { return new URL(t.url).hostname; } catch { return ''; } }
  async function rulesTick() {
    if (document.hidden) return;
    const ds = storeGet('darkSites', { enabled: false, exceptions: [] });
    const rules = storeGet('rules', []);
    for (const t of (PA().state && PA().state.tabs) || []) {
      if (!t || t.isInternal || !t.webview || t.suspended) continue;
      const host = hostOf(t); if (!host) continue;
      const isActive = t.id === PA().state.activeId;
      const darkOn = !!ds.enabled && !(ds.exceptions || []).some((x) => host === x || host.endsWith('.' + x));
      if (isActive || (t._v15DarkId && !darkOn)) await applyDarkToTab(t, darkOn);
      const rule = rules.find((r) => r.enabled !== false && (r.host === host || host.endsWith('.' + r.host)));
      if (rule && t._v15RuleApplied !== rule.id) {
        t._v15RuleApplied = rule.id;
        try {
          if (rule.action === 'mute' && typeof t.webview.setAudioMuted === 'function') t.webview.setAudioMuted(true);
          else if (rule.action === 'noimages') await t.webview.insertCSS('img,picture,video{visibility:hidden!important}');
          else if (rule.action === 'dark') await applyDarkToTab(t, true);
          else if (rule.action === 'reader' && isActive && window.PF && PF.openReaderMode) { try { PF.openReaderMode(); } catch {} }
        } catch {}
      }
    }
  }
  function openRulesBuilder() {
    const m = modal(L('Правила «когда → тогда»', 'When → then rules'), `<div class="v15-row"><input class="input" id="v15-rule-host" placeholder="${esc(L('Домен (example.com)', 'Domain (example.com)'))}" style="flex:1"><select class="select" id="v15-rule-act"><option value="dark">${esc(L('Тёмная тема сайта', 'Dark site theme'))}</option><option value="mute">${esc(L('Без звука', 'Mute audio'))}</option><option value="noimages">${esc(L('Скрыть картинки/видео', 'Hide images/video'))}</option><option value="reader">${esc(L('Режим чтения', 'Reader mode'))}</option></select><button class="btn primary" id="v15-rule-add">${esc(L('Добавить', 'Add'))}</button></div><div id="v15-rule-list" class="v15-list"></div>`);
    const paint = () => { const arr = storeGet('rules', []); q('#v15-rule-list', m.el).innerHTML = arr.map((r, i) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(r.host)} → ${esc(r.action)}</div><div class="v15-item-sub">${r.enabled !== false ? 'включено' : 'выключено'}</div></div><button class="btn small-btn" data-v15-rule-toggle="${i}">${r.enabled !== false ? '⏸' : '▶'}</button><button class="btn small-btn danger" data-v15-rule-del="${i}">✕</button></div>`).join('') || `<div class="small muted">${esc(L('Правил пока нет', 'No rules yet'))}</div>`; };
    paint();
    q('#v15-rule-add', m.el).addEventListener('click', () => { const host = q('#v15-rule-host', m.el).value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); if (!host) return; const arr = storeGet('rules', []); arr.push({ id: 'r' + Date.now().toString(36), host, action: q('#v15-rule-act', m.el).value, enabled: true }); storeSet('rules', arr); q('#v15-rule-host', m.el).value = ''; paint(); });
    q('#v15-rule-list', m.el).addEventListener('click', (e) => { const t = e.target.closest('[data-v15-rule-toggle]'), d = e.target.closest('[data-v15-rule-del]'); const arr = storeGet('rules', []); if (t) { const r = arr[Number(t.dataset.v15RuleToggle)]; if (r) r.enabled = r.enabled === false; } if (d) arr.splice(Number(d.dataset.v15RuleDel), 1); storeSet('rules', arr); paint(); });
  }
  function openDarkSites() {
    const cfg = storeGet('darkSites', { enabled: false, exceptions: [] });
    const m = modal(L('Тёмная тема для сайтов', 'Dark theme for sites'), `<div class="v15-row"><label><input type="checkbox" id="v15-dark-on" ${cfg.enabled ? 'checked' : ''}> ${esc(L('Включить принудительную тёмную тему для сайтов', 'Enable forced dark theme for sites'))}</label></div><div class="v15-row"><textarea class="input" id="v15-dark-ex" style="width:100%;min-height:90px" placeholder="${esc(L('Исключения: по одному домену на строку', 'Exceptions: one domain per line'))}">${esc((cfg.exceptions || []).join('\n'))}</textarea></div><div class="v15-row"><button class="btn primary" id="v15-dark-save">${esc(L('Сохранить', 'Save'))}</button></div>`);
    q('#v15-dark-save', m.el).addEventListener('click', () => { storeSet('darkSites', { enabled: q('#v15-dark-on', m.el).checked, exceptions: q('#v15-dark-ex', m.el).value.split(/\r?\n/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean) }); toast(L('Настройки тёмной темы сохранены', 'Dark theme saved'), 'ok'); m.close(); });
  }

  // 19. Local voice commands
  function execCommand(cmd) {
    const c = String(cmd || '').toLowerCase().trim(); if (!c) return;
    const wv = activeWeb() && activeWeb().webview;
    if (/новая вкладка|new tab/.test(c)) { PA().createTab({ internal: 'newtab', activate: true }); return; }
    if (/закр.*вкладк|close tab/.test(c)) { const t = PA().activeTab(); if (t) PA().closeTab(t.id); return; }
    if (/назад|back/.test(c)) { if (wv) try { wv.goBack(); } catch {} return; }
    if (/вперёд|forward/.test(c)) { if (wv) try { wv.goForward(); } catch {} return; }
    if (/обнов|refresh|reload/.test(c)) { if (wv) try { wv.reload(); } catch {} return; }
    if (/следующ.*вкладк|next tab/.test(c)) { const ts = PA().state.tabs || []; const i = ts.findIndex((t) => t.id === PA().state.activeId); if (ts.length) PA().selectTab(ts[(i + 1) % ts.length].id); return; }
    if (/усыпи|sleep/.test(c)) { let n = 0; for (const t of PA().state.tabs || []) if (t.id !== PA().state.activeId && t.webview && !t.pinned && !t.audible) { PA().suspendTab(t); n++; } toast(L('Усыплено: ', 'Slept: ') + n, 'ok'); return; }
    const mFind = c.match(/^(?:найди|поиск|search)\s+(.+)$/); if (mFind) { PA().navigateActiveTab('https://duckduckgo.com/?q=' + encodeURIComponent(mFind[1])); return; }
    toast(L('Команда не распознана: ', 'Unknown command: ') + cmd);
  }
  function openVoiceCommands() {
    const m = modal(L('Голосовые команды', 'Voice commands'), `<div class="small muted">${esc(L('Команды: новая вкладка, закрыть вкладку, назад, вперёд, обновить, следующая вкладка, усыпить фоновые, найди <текст>.', 'Commands: new tab, close tab, back, forward, reload, next tab, sleep background, find <text>.'))}</div><div class="v15-row"><button class="btn primary" id="v15-voice-start">${esc(L('🎤 Слушать', '🎤 Listen'))}</button><span id="v15-voice-status" class="small muted">${esc(L('Готово', 'Ready'))}</span></div><div class="v15-row"><input class="input" id="v15-voice-text" placeholder="${esc(L('Или введите команду текстом', 'Or type a command'))}" style="flex:1"><button class="btn" id="v15-voice-run">${esc(L('Выполнить', 'Run'))}</button></div><div class="v15-pre" id="v15-voice-log">—</div>`);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    q('#v15-voice-start', m.el).addEventListener('click', () => { if (!SR) { q('#v15-voice-status', m.el).textContent = L('Распознавание речи недоступно в этой сборке', 'Speech recognition unavailable'); return; } try { const rec = new SR(); rec.lang = 'ru-RU'; rec.interimResults = false; rec.onresult = (e) => { const text = e.results[0][0].transcript; q('#v15-voice-log', m.el).textContent = text; execCommand(text); }; rec.onerror = (e) => { q('#v15-voice-status', m.el).textContent = 'Ошибка: ' + e.error; }; rec.onend = () => { q('#v15-voice-status', m.el).textContent = L('Готово', 'Ready'); }; rec.start(); q('#v15-voice-status', m.el).textContent = L('Слушаю…', 'Listening…'); } catch (e) { q('#v15-voice-status', m.el).textContent = String(e.message || e); } });
    q('#v15-voice-run', m.el).addEventListener('click', () => { const v = q('#v15-voice-text', m.el).value.trim(); if (v) { q('#v15-voice-log', m.el).textContent = v; execCommand(v); } });
  }

  // 20. Smart history collections
  async function openHistoryTopics() {
    const m = modal(L('Умные подборки из истории', 'Smart history collections'), `<div class="small muted">${esc(L('Анализирую историю…', 'Analyzing history…'))}</div>`, { cls: 'v15-wide' });
    let list = []; try { list = await inv('history:list', { query: '', limit: 1000 }); } catch {}
    if (!Array.isArray(list)) list = [];
    const hosts = new Map(); const words = new Map();
    for (const h of list) { const host = String(h.host || '').toLowerCase().replace(/^www\./, '') || '—'; hosts.set(host, (hosts.get(host) || 0) + 1); for (const w of String(h.title || '').toLowerCase().split(/[^a-zа-яё0-9]+/i)) if (w.length >= 4) words.set(w, (words.get(w) || 0) + 1); }
    const topHosts = Array.from(hosts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20); const topWords = Array.from(words.entries()).filter(([w]) => !['https', 'http', 'www', 'html', 'entry'].includes(w)).sort((a, b) => b[1] - a[1]).slice(0, 30);
    m.body.innerHTML = `<div class="v15-row"><button class="btn primary" id="v15-hist-save">${esc(L('Сохранить подборку в Markdown-заметки', 'Save collection to Markdown notes'))}</button></div><b>${esc(L('Топ сайтов', 'Top sites'))}</b><div class="v15-list">${topHosts.map(([h, c]) => `<div class="v15-item"><div class="v15-item-main">${esc(h)}</div><span class="chip">${c}</span><button class="btn small-btn" data-v15-hist-host="${esc(h)}">${esc(L('Открыть историю сайта', 'Open site history'))}</button></div>`).join('') || '<div class="small muted">Нет данных</div>'}</div><b style="display:block;margin-top:10px">${esc(L('Частые темы', 'Frequent topics'))}</b><div class="v15-row">${topWords.map(([w, c]) => `<span class="chip">${esc(w)} · ${c}</span>`).join('')}</div><div class="v15-pre" id="v15-hist-pre" style="margin-top:8px">${esc(topHosts.slice(0, 10).map(([h, c]) => `${h}: ${c}`).join('\n'))}</div>`;
    q('#v15-hist-save', m.el).addEventListener('click', () => { const md = `## Умная подборка из истории\n\n` + topHosts.map(([h, c]) => `- ${h} — ${c}`).join('\n') + `\n\nЧастые темы: ${topWords.slice(0, 20).map(([w, c]) => `${w} (${c})`).join(', ')}`; const arr = mdNotes(); arr.unshift({ id: 'n' + Date.now().toString(36), title: 'История: подборка ' + new Date().toLocaleDateString(), md, updatedAt: Date.now() }); saveMdNotes(arr); toast(L('Подборка сохранена', 'Collection saved'), 'ok'); });
    q('body', m.el) && m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-v15-hist-host]'); if (b) { PA().openUrlNewTab('qsdec://history', { activate: true }); } });
  }

  // 21 + 22 + 23. Performance profiles, tab rules, background net limit
  async function applyPerfProfile(kind) {
    const presets = {
      saver: { v10: { perf: { lowMemory: true, autoSleepMin: 3, memoryPressureMb: 350 } }, energy: { enabled: true, sleepAfterMin: 3, pauseVideoInBackground: true } },
      balanced: { v10: { perf: { lowMemory: true, autoSleepMin: 10, memoryPressureMb: 500 } }, energy: { enabled: true, sleepAfterMin: 10, pauseVideoInBackground: true } },
      max: { v10: { perf: { lowMemory: false, autoSleepMin: 0, memoryPressureMb: 900 } }, energy: { enabled: false, sleepAfterMin: 30, pauseVideoInBackground: false } },
    };
    try { await PA().saveSettings(presets[kind] || presets.balanced); storeSet('perfProfile', kind); toast(L('Профиль производительности: ', 'Performance profile: ') + kind, 'ok'); } catch { toast(L('Не удалось применить профиль', 'Failed to apply profile'), 'error'); }
  }
  function openPerfPanel() {
    const cur = storeGet('perfProfile', 'balanced'); const auto = !!storeGet('autoPower', false); const net = !!storeGet('netLimit', false);
    const m = modal(L('Производительность и фоновые правила', 'Performance & background rules'), `<div class="v15-row">${[['saver', L('Экономия', 'Saver')], ['balanced', L('Баланс', 'Balanced')], ['max', L('Максимум', 'Max')]].map(([k, n]) => `<button class="btn ${cur === k ? 'primary' : ''}" data-v15-perf="${k}">${esc(n)}</button>`).join('')}<button class="btn" id="v15-perf-sleep">${esc(L('Усыпить все фоновые сейчас', 'Sleep all background now'))}</button></div><div class="v15-row"><label><input type="checkbox" id="v15-perf-auto" ${auto ? 'checked' : ''}> ${esc(L('Автопереключение профиля от питания (батарея → экономия)', 'Auto switch profile by power (battery → saver)'))}</label><label><input type="checkbox" id="v15-perf-net" ${net ? 'checked' : ''}> ${esc(L('Ограничивать фоновую сеть неактивных вкладок', 'Throttle background tab network'))}</label></div><div class="small muted">${esc(L('Текущий профиль: ', 'Current profile: '))}${esc(cur)}</div><div class="v15-row"><button class="btn primary" id="v15-perf-save">${esc(L('Сохранить переключатели', 'Save toggles'))}</button></div>`);
    q('#v15-perf-save', m.el).addEventListener('click', async () => { storeSet('autoPower', q('#v15-perf-auto', m.el).checked); storeSet('netLimit', q('#v15-perf-net', m.el).checked); toast(L('Сохранено', 'Saved'), 'ok'); m.close(); });
    q('#v15-perf-sleep', m.el).addEventListener('click', () => { let n = 0; for (const t of PA().state.tabs || []) { if (t.id !== PA().state.activeId && t.webview && !t.pinned && !t.audible) { try { PA().suspendTab(t); n++; } catch {} } } toast(L('Усыплено: ', 'Slept: ') + n, 'ok'); });
    qa('[data-v15-perf]', m.el).forEach((b) => b.addEventListener('click', async () => { await applyPerfProfile(b.dataset.v15Perf); m.close(); openPerfPanel(); }));
  }
  async function netLimitTick() {
    if (document.hidden || !storeGet('netLimit', false)) return;
    for (const t of (PA().state && PA().state.tabs) || []) {
      if (!t || t.isInternal || !t.webview) continue; const id = wcIdOf(t); if (!id) continue;
      const want = t.id !== PA().state.activeId;
      if (t._v15NetLimited === want) continue; t._v15NetLimited = want;
      try { await inv('perf:netLimit', { wcId: id, enabled: want }); } catch {}
    }
  }

  // Пакетное обслуживание: правила, тёмная тема, лимит сети, автопрофиль по питанию
  let lastTick = 0;
  async function backgroundTick() {
    if (Date.now() - lastTick < 2500) return; lastTick = Date.now();
    try { await rulesTick(); } catch {}
    try { await netLimitTick(); } catch {}
  }
  function initEvents() {
    try {
      if (window.qsdec && typeof window.qsdec.on === 'function') {
        window.qsdec.on('power:source', (d) => { if (storeGet('autoPower', false)) applyPerfProfile(d && d.onBattery ? 'saver' : 'balanced'); });
        window.qsdec.on('downloads:update', (list) => { try { if (Array.isArray(list) && list.some((x) => x.state === 'progressing')) applyDownloadLimit(Math.max(1, Number(storeGet('dlLimit', 2)) || 2)); } catch {} });
      }
    } catch {}
    setInterval(() => { if (!document.hidden && window.PA && PA().state) backgroundTick(); }, 2500);
  }
  function menuItems() {
    return [
      { label: L('Разделённый экран', 'Split View'), icon: 'tabs', action: openSplitView },
      { label: L('Менеджер вкладок и сессий', 'Tab Manager & sessions'), icon: 'tabs', action: openTabManager },
      { label: L('PWA-окна сайтов', 'Site app windows'), icon: 'external', action: openPwaManager },
      { sep: true },
      { label: L('Приватный отчёт по сайту', 'Site privacy report'), icon: 'shield', action: openPrivacyReport },
      { label: L('Скриншот со скрытием ПДн', 'Screenshot with PII blur'), icon: 'camera', action: screenshotPrivate },
      { label: L('Поделиться страницей (QR)', 'Share page (QR)'), icon: 'external', action: shareCurrentPage },
      { label: L('Профили сайтов (мультиаккаунты)', 'Site profiles (multi-account)'), icon: 'key', action: openSiteProfiles },
      { sep: true },
      { label: L('Markdown-хранилище заметок', 'Markdown notes vault'), icon: 'notes', action: openMarkdownVault },
      { label: L('Шаблоны заметок и веб-клиппер', 'Note templates & web clipper'), icon: 'notes', action: openNoteTemplates },
      { label: L('PDF-заметки и аннотации', 'PDF notes & annotations'), icon: 'notes', action: openPdfNotes },
      { sep: true },
      { label: L('Очередь загрузок, SHA-256 и ZIP', 'Downloads queue, SHA-256 & ZIP'), icon: 'download', action: openDownloadsPanel },
      { label: L('PiP для видео', 'Video PiP'), icon: 'play', action: openVideoPiP },
      { sep: true },
      { label: L('ИИ-агент по вкладкам', 'AI tabs agent'), icon: 'bolt', action: openAiAgent },
      { label: L('Правила «когда → тогда»', 'When → then rules'), icon: 'bolt', action: openRulesBuilder },
      { label: L('Голосовые команды', 'Voice commands'), icon: 'search', action: openVoiceCommands },
      { label: L('Умные подборки из истории', 'Smart history collections'), icon: 'history', action: openHistoryTopics },
      { sep: true },
      { label: L('Производительность и фоновые правила', 'Performance & background rules'), icon: 'bolt', action: openPerfPanel },
      { label: L('Тёмная тема для сайтов', 'Dark theme for sites'), icon: 'eye', action: openDarkSites },
    ];
  }
  function hookMenu() {
    if (!window.V11 || typeof window.V11.extendMenu !== 'function' || window.V11.extendMenu._v15wrapped) return false;
    const prev = window.V11.extendMenu;
    window.V11.extendMenu = function (toolItems) {
      try { prev.call(window.V11, toolItems); } catch {}
      try { toolItems.push({ sep: true }); toolItems.push({ label: L('Новое в QSDEC (1.5)…', 'New in QSDEC (1.5)…'), icon: 'bolt', submenu: menuItems() }); } catch {}
    };
    window.V11.extendMenu._v15wrapped = true;
    return true;
  }
  window.V15 = { openSplitView, openTabManager, openPwaManager, openPrivacyReport, screenshotPrivate, shareCurrentPage, openSiteProfiles, openMarkdownVault, openNoteTemplates, openPdfNotes, openDownloadsPanel, openVideoPiP, openAiAgent, openRulesBuilder, openDarkSites, openVoiceCommands, openHistoryTopics, openPerfPanel, menuItems };
  let tries = 0;
  const timer = setInterval(() => {
    try {
      if (window.PA && PA().state && PA().state.settings && window.V11) { clearInterval(timer); hookMenu(); initEvents(); }
    } catch {}
    if (++tries > 500) clearInterval(timer);
  }, 100);
})();
