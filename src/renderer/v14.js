'use strict';
/* QSDEC Browser 1.5.0 — модуль v14: вкладки/окно, отложенное чтение, RSS-агрегатор. */
(function () {
  const PA = () => window.PA;
  const L = (ru, en) => (window.PA && PA().state && PA().state.lang === 'en' ? en : ru);
  const esc = (s) => PA().esc(s == null ? '' : s);
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const inv = (c, ...a) => PA().invoke(c, ...a);
  const S = () => ((window.PA && PA().state && PA().state.settings) || {});
  const V14S = () => (S().v14 || {});
  const saveV14 = (patch) => PA().saveSettings({ v14: patch });
  const V11 = () => window.V11 || {};
  const modal = (h, o) => V11().modal(h, o);
  const head = (t) => V11().head(t);
  const toast = (m, k, t) => { try { PA().toast(m, k || 'info', t || 3500); } catch {} };
  const V14 = window.V14 = {};

  function openUrl(u) {
    const url = String(u || '');
    if (!/^https?:\/\//i.test(url)) return;
    try { if (window.PA && typeof PA.openUrlNewTab === 'function') { PA.openUrlNewTab(url); return; } } catch {}
    try { inv('app:openExternal', url); } catch {}
  }

  // ===================== Отложенное чтение =====================
  async function addReadLater(tab) {
    if (!tab || !tab.url || tab.isInternal) { toast(L('Эту вкладку нельзя отложить', 'This tab cannot be saved for later')); return; }
    const items = ((V14S().readLater || {}).items || []).slice();
    const url = String(tab.url);
    if (items.some((x) => x.url === url && !x.read)) { toast(L('Уже в списке отложенного чтения', 'Already in read later')); return; }
    let offlineText = '';
    try {
      if (tab.webview) {
        offlineText = String(await tab.webview.executeJavaScript("(() => { try { const c = document.body.cloneNode(true); c.querySelectorAll('script,style,nav,header,footer,aside,iframe,noscript,svg,video,audio,form,button').forEach((e) => e.remove()); const root = c.querySelector('article') || c.querySelector('main') || c; return String((root.innerText || root.textContent || '')).replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 60000); } catch (e) { return ''; } })()", true) || '');
      }
    } catch {}
    const words = offlineText ? offlineText.split(/\\s+/).filter(Boolean).length : 0;
    items.unshift({ id: 'rl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), url, title: String(tab.title || tab.url).slice(0, 300), favicon: tab.favicon || null, addedAt: Date.now(), read: false, offlineText, readMinutes: words ? Math.max(1, Math.round(words / 200)) : 3 });
    try { await saveV14({ readLater: { items: items.slice(0, 500) } }); } catch (e) { toast(String((e && e.message) || e), 'error'); return; }
    toast(L('Добавлено в «Прочитать позже»', 'Added to Read later'), 'ok');
  }
  V14.addReadLater = addReadLater;

  function showOffline(it) {
    const ov = document.createElement('div'); ov.className = 'reader-overlay';
    const body = String(it.offlineText || '').split(/\n{2,}/).map((x) => '<p>' + esc(x) + '</p>').join('');
    ov.innerHTML = '<div class="reader-card"><div class="reader-head"><div class="reader-title">' + esc(it.title || '') + '</div><div class="reader-actions"><button class="btn" data-v14off-close>' + esc(L('Закрыть', 'Close')) + '</button></div></div><div class="small muted" style="padding:0 16px 8px;word-break:break-all">' + esc(it.url || '') + ' · ' + esc(L('офлайн-копия', 'offline copy')) + '</div><div class="reader-text">' + body + '</div></div>';
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-v14off-close]')) close(); });
  }
  V14.openReadLater = function () {
    const m = modal(head(L('Отложенное чтение', 'Read later')) + '<div class="set-hint">' + esc(L('Список страниц «прочитать позже»: отметка о прочтении и оценка времени чтения.', 'Pages saved to read later with read status and estimated reading time.')) + '</div><div class="v11-form"><div class="v11-list" id="v14-rl-list"></div></div><div class="modal-actions"><button class="btn" data-v14rl="clear">' + esc(L('Удалить прочитанные', 'Clear read')) + '</button><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const items = () => ((V14S().readLater || {}).items || []);
    const paint = () => {
      const box = q('#v14-rl-list', m.card); if (!box) return;
      const list = items();
      if (!list.length) { box.innerHTML = '<div class="small muted">' + esc(L('Список пуст. Правый клик по вкладке → «Прочитать позже».', 'List is empty. Right-click a tab → “Read later”.')) + '</div>'; return; }
      box.innerHTML = list.map((it, i) => {
        const mins = Math.max(1, Math.round(Number(it.readMinutes) || 3));
        return '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(it.title || it.url) + '</div><div class="v11-row-sub">' + esc(it.url) + ' · ~' + mins + ' ' + esc(L('мин чтения', 'min read')) + ' · ' + esc(it.read ? L('прочитано', 'read') : L('не прочитано', 'unread')) + '</div></div>' + (it.offlineText ? '<button class="btn small-btn" data-v14rl-off="' + i + '">' + esc(L('Офлайн', 'Offline')) + '</button>' : '') + '<button class="btn small-btn primary" data-v14rl-open="' + i + '">' + esc(L('Открыть', 'Open')) + '</button><button class="btn small-btn" data-v14rl-toggle="' + i + '">' + esc(it.read ? L('Вернуть', 'Mark unread') : L('Прочитано', 'Mark read')) + '</button><button class="btn small-btn danger" data-v14rl-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>';
      }).join('');
      qa('[data-v14rl-open]', box).forEach((b) => b.addEventListener('click', () => { const it = items()[Number(b.dataset.v14rlOpen)]; if (it) openUrl(it.url); }));
      qa('[data-v14rl-off]', box).forEach((b) => b.addEventListener('click', () => { const it = items()[Number(b.dataset.v14rlOff)]; if (it) showOffline(it); }));
      qa('[data-v14rl-toggle]', box).forEach((b) => b.addEventListener('click', async () => { const i = Number(b.dataset.v14rlToggle); const list2 = items().slice(); if (!list2[i]) return; list2[i] = Object.assign({}, list2[i], { read: !list2[i].read }); await saveV14({ readLater: { items: list2 } }); paint(); }));
      qa('[data-v14rl-del]', box).forEach((b) => b.addEventListener('click', async () => { const i = Number(b.dataset.v14rlDel); const list2 = items().slice(); list2.splice(i, 1); await saveV14({ readLater: { items: list2 } }); paint(); }));
    };
    const clear = q('[data-v14rl="clear"]', m.card);
    if (clear) clear.addEventListener('click', async () => { const list2 = items().filter((it) => !it.read); await saveV14({ readLater: { items: list2 } }); paint(); });
    paint();
  };

  // ===================== RSS-агрегатор =====================
  V14.openRss = function () {
    const m = modal(head(L('RSS-лента', 'RSS reader')) + '<div class="v14-rss-wrap"><div class="v14-rss-bar"><input class="input" id="v14-rss-url" placeholder="https://example.com/rss.xml" style="flex:1;min-width:200px"><select class="select" id="v14-rss-folder"></select><button class="btn primary" id="v14-rss-add">' + esc(L('Добавить ленту', 'Add feed')) + '</button><button class="btn" id="v14-rss-newfolder">' + esc(L('Новая папка', 'New folder')) + '</button><button class="btn" id="v14-rss-opml">' + esc(L('Импорт OPML', 'Import OPML')) + '</button><button class="btn" id="v14-rss-refresh">' + esc(L('Обновить', 'Refresh')) + '</button></div><div id="v14-rss-list" class="v11-list"></div></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const R = () => Object.assign({ folders: [], feeds: [], read: [] }, V14S().rss || {});
    const saveR = async (r) => { await saveV14({ rss: { folders: r.folders, feeds: r.feeds, read: r.read.slice(-3000) } }); };
    let itemsCache = [];
    let curFolder = 'all';
    const folderSel = () => q('#v14-rss-folder', m.card);
    const paintFolders = () => {
      const sel = folderSel(); if (!sel) return;
      const r = R();
      sel.innerHTML = '<option value="all">' + esc(L('Все папки', 'All folders')) + '</option><option value="">' + esc(L('Без папки', 'No folder')) + '</option>' + r.folders.map((f) => '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>').join('');
      sel.value = curFolder;
    };
    const paintItems = () => {
      const box = q('#v14-rss-list', m.card); if (!box) return;
      const r = R();
      const feedsIn = (fid) => curFolder === 'all' ? r.feeds : r.feeds.filter((f) => (f.folderId || '') === (curFolder || ''));
      const feedIds = new Set(feedsIn(curFolder).map((f) => f.id));
      const list = itemsCache.filter((it) => feedIds.has(it.feedId));
      if (!r.feeds.length) { box.innerHTML = '<div class="small muted">' + esc(L('Лент пока нет. Добавьте URL или импортируйте OPML.', 'No feeds yet. Add a URL or import OPML.')) + '</div>'; return; }
      if (!list.length) { box.innerHTML = '<div class="small muted">' + esc(L('Нет записей для выбранной папки. Нажмите «Обновить».', 'No items for the selected folder. Click “Refresh”.')) + '</div>'; return; }
      box.innerHTML = list.slice(0, 120).map((it, i) => {
        const isRead = r.read.includes(it.link || '');
        return '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(it.title || it.link) + (isRead ? ' <span class="small muted">· ' + esc(L('прочитано', 'read')) + '</span>' : '') + '</div><div class="v11-row-sub">' + esc(it.feedTitle || '') + (it.date ? ' · ' + esc(it.date) : '') + '</div><div class="v11-row-text small muted">' + esc(String(it.description || '').slice(0, 220)) + '</div></div><button class="btn small-btn primary" data-v14rss-open="' + i + '">' + esc(L('Открыть', 'Open')) + '</button></div>';
      }).join('');
      qa('[data-v14rss-open]', box).forEach((b) => b.addEventListener('click', async () => {
        const it = list[Number(b.dataset.v14rssOpen)]; if (!it) return;
        if (it.link && !R().read.includes(it.link)) { const r2 = R(); r2.read.push(it.link); await saveR(r2); paintItems(); }
        openUrl(it.link);
      }));
    };
    const refresh = async () => {
      const r = R(); const box = q('#v14-rss-list', m.card);
      if (!r.feeds.length) { paintItems(); return; }
      if (box) box.innerHTML = '<div class="small muted">' + esc(L('Загрузка лент…', 'Loading feeds…')) + '</div>';
      const out = [];
      await Promise.all(r.feeds.map(async (f) => {
        try {
          const res = await inv('v12:fetchFeed', { url: f.url });
          if (res && res.ok && Array.isArray(res.items)) {
            for (const it of res.items) out.push(Object.assign({ feedId: f.id, feedTitle: res.title || f.title || f.url }, it));
          }
        } catch {}
      }));
      itemsCache = out;
      paintItems();
    };
    paintFolders();
    const add = q('#v14-rss-add', m.card);
    if (add) add.addEventListener('click', async () => {
      const inp = q('#v14-rss-url', m.card); const url = String((inp && inp.value) || '').trim();
      if (!/^https?:\/\//i.test(url)) { toast(L('Укажите http(s)-ссылку на ленту', 'Enter an http(s) feed URL'), 'error'); return; }
      const r = R();
      if (!r.feeds.some((f) => f.url === url)) { r.feeds.push({ id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), url, title: url, folderId: folderSel() ? (folderSel().value === 'all' ? '' : folderSel().value) : '' }); await saveR(r); }
      if (inp) inp.value = '';
      await refresh();
    });
    const nf = q('#v14-rss-newfolder', m.card);
    if (nf) nf.addEventListener('click', async () => {
      const name = window.prompt ? '' : '';
      const res = await PA().promptModal({ title: L('Новая папка RSS', 'New RSS folder'), okLabel: L('Создать', 'Create'), fields: [{ name: 'name', label: L('Название папки', 'Folder name'), value: '' }] });
      if (!res || !String(res.name || '').trim()) return;
      const r = R(); const id = 'd' + Date.now().toString(36); r.folders.push({ id, name: String(res.name).trim().slice(0, 80) }); await saveR(r); curFolder = id; paintFolders();
    });
    const opml = q('#v14-rss-opml', m.card);
    if (opml) opml.addEventListener('click', () => {
      const input = document.createElement('input'); input.type = 'file'; input.accept = '.opml,.xml,text/xml'; input.style.display = 'none'; document.body.appendChild(input);
      input.addEventListener('change', async () => {
        const f = input.files && input.files[0]; try { input.remove(); } catch {}
        if (!f) return;
        try {
          const text = await f.text();
          const doc = new DOMParser().parseFromString(text, 'text/xml');
          const r = R(); let added = 0;
          const folderMap = new Map();
          const ensureFolder = (name) => { const nm = String(name || '').trim().slice(0, 80) || L('Импорт OPML', 'OPML import'); let f0 = r.folders.find((x) => x.name === nm); if (!f0) { f0 = { id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: nm }; r.folders.push(f0); } return f0.id; };
          const walk = (el, folderName) => {
            for (const child of Array.from(el.children)) {
              if (child.tagName.toLowerCase() !== 'outline') continue;
              const xmlUrl = child.getAttribute('xmlUrl') || child.getAttribute('xmlurl');
              if (xmlUrl && /^https?:\/\//i.test(xmlUrl)) {
                const fid = folderName ? ensureFolder(folderName) : '';
                if (!r.feeds.some((x) => x.url === xmlUrl)) { r.feeds.push({ id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), url: xmlUrl, title: child.getAttribute('title') || child.getAttribute('text') || xmlUrl, folderId: fid }); added++; }
              } else {
                walk(child, child.getAttribute('title') || child.getAttribute('text') || folderName || '');
              }
            }
          };
          const body = doc.querySelector('body') || doc.documentElement; walk(body, '');
          await saveR(r); paintFolders(); toast(L('Импортировано лент: ', 'Imported feeds: ') + added, 'ok'); await refresh();
        } catch (e) { toast(L('Не удалось прочитать OPML', 'Failed to parse OPML') + ': ' + String((e && e.message) || e), 'error'); }
      });
      input.click();
    });
    const ref = q('#v14-rss-refresh', m.card);
    if (ref) ref.addEventListener('click', () => refresh());
    const sel = folderSel();
    if (sel) sel.addEventListener('change', () => { curFolder = sel.value; paintItems(); });
    paintFolders(); refresh();
  };

  if (window.V11) {
    window.V11.tool_readlater = () => V14.openReadLater();
    window.V11.tool_rss = () => V14.openRss();
  }

  // ===================== Шрифты: применение к читалке/EPUB =====================
  function applyV14Settings() {
    try {
      const f = (V14S().fonts || {});
      const de = document.documentElement;
      de.classList.toggle('v14-font-reader', !!f.applyReader);
      de.classList.toggle('v14-font-epub', !!f.applyEpub);
      de.classList.toggle('v14-font-text', !!f.applyText);
      let st = document.getElementById('v14-font-style');
      if (!st) { st = document.createElement('style'); st.id = 'v14-font-style'; (document.head || document.documentElement).appendChild(st); }
      st.textContent = 'html.v14-font-epub .v12-epub-content{font-family:"QSDECUiFont",Georgia,serif !important;}' + 'html.v14-font-reader .reader-text,html.v14-font-reader .reader-card .reader-text{font-family:"QSDECUiFont",Georgia,serif !important;}' + 'html.v14-font-text .reader-text{font-family:"QSDECUiFont",Georgia,serif !important;}';
    } catch {}
  }

  // ===================== Перевод: кэш и язык по сайту =====================
  function installTranslate() {
    const PF = window.PF; if (!PF || typeof PF.translatePage !== 'function' || PF._v14Tr) return;
    PF._v14Tr = true;
    PF.translatePage = async () => {
      const A = PA(); const tab = A.activeWebTab();
      if (!tab || !tab.webview) { toast(L('Откройте веб-страницу', 'Open a web page')); return; }
      const host = String((PA().hostOf && PA().hostOf(tab.url)) || '').toLowerCase();
      const trS = Object.assign({}, (V14S().translate || {}));
      const bySite = Object.assign({}, trS.bySite || {});
      let target = bySite[host] || (A.state.lang === 'en' ? 'en' : 'ru');
      if (!bySite[host]) {
        const res = await A.promptModal({ title: L('Язык перевода', 'Translation language'), okLabel: L('Продолжить', 'Continue'), fields: [{ name: 'lang', label: L('Язык (ru или en)', 'Language (ru or en)'), value: target }] });
        if (!res) return;
        const pick = String(res.lang || '').trim().toLowerCase();
        if (pick !== 'ru' && pick !== 'en') { toast(L('Укажите ru или en', 'Enter ru or en'), 'error'); return; }
        target = pick;
        if (host) { bySite[host] = target; try { await saveV14({ translate: { bySite, cache: trS.cache || {} } }); } catch {} }
      }
      try {
        const ex = await tab.webview.executeJavaScript("(() => { if (window.__qsdecTrDone) { const orig = window.__qsdecTrOrig || []; const arr = window.__qsdecTrNodes || []; if (orig.length) { arr.forEach((it, i) => { if (it.node && it.node.isConnected && typeof orig[i] === 'string') it.node.nodeValue = it.lead + orig[i] + it.trail; }); window.__qsdecTrDone = false; return { restored: true, count: orig.length }; } } const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const arr = []; let n, total = 0; while ((n = w.nextNode()) && arr.length < 160) { const p = n.parentElement; if (!p) continue; if (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|SVG)$/.test(p.tagName)) continue; const raw = n.nodeValue || ''; const text = raw.trim(); if (text.length < 2) continue; if (total + text.length > 15000) break; const lead = (raw.match(/^\\s*/) || [''])[0]; const trail = (raw.match(/\\s*$/) || [''])[0]; arr.push({ node: n, lead, trail, text }); total += text.length; } window.__qsdecTrNodes = arr; window.__qsdecTrOrig = arr.map((x) => x.text); return { texts: arr.map((x) => x.text) }; })()", true);
        if (ex && ex.restored) { toast(L('Показан оригинал', 'Original shown'), 'ok'); return; }
        if (!ex || !ex.texts || !ex.texts.length) { toast(L('На странице нет текста', 'No text found')); return; }
        const cache = Object.assign({}, trS.cache || {});
        const keyOf = (t) => target + '\\u0001' + t;
        const missing = []; const seen = new Set();
        for (const t of ex.texts) { const k = keyOf(t); if (!(k in cache) && !seen.has(t)) { seen.add(t); missing.push(t); } }
        if (missing.length) {
          toast(L('Перевод страницы…', 'Translating…'));
          const tr = await A.invoke('translate:texts', { texts: missing, target });
          if (Array.isArray(tr)) missing.forEach((t, i) => { if (typeof tr[i] === 'string') cache[keyOf(t)] = tr[i]; });
        }
        const vals = ex.texts.map((t) => (keyOf(t) in cache ? cache[keyOf(t)] : t));
        const expr = "(() => { const arr = window.__qsdecTrNodes || []; const vals = " + JSON.stringify(vals) + "; let c = 0; arr.forEach((it, i) => { if (it.node && it.node.isConnected && typeof vals[i] === 'string') { it.node.nodeValue = it.lead + vals[i] + it.trail; c++; } }); window.__qsdecTrDone = true; return c; })()";
        const applied = await tab.webview.executeJavaScript(expr, true);
        const keys = Object.keys(cache); let cacheOut = cache;
        if (keys.length > 1500) { cacheOut = {}; for (const k of keys.slice(-1200)) cacheOut[k] = cache[k]; }
        try { await saveV14({ translate: { bySite, cache: cacheOut } }); } catch {}
        toast(L('Переведено фрагментов: ', 'Translated fragments: ') + applied + (missing.length ? '' : ' ' + L('(из кэша)', '(from cache)')), 'ok');
      } catch (e) { toast(L('Ошибка перевода', 'Translation failed'), 'error'); }
    };
  }

  // ===================== Вертикальные вкладки: применение настройки =====================
  let vtabBusy = false;
  async function applyVerticalTabs() {
    if (vtabBusy) return;
    const t = (V14S().tabs || {});
    const sb = (S().sidebar || {});
    if (t.verticalTabs && (sb.section !== 'tabs' || sb.alwaysVisible !== true)) {
      vtabBusy = true;
      try { await PA().saveSettings({ sidebar: { section: 'tabs', alwaysVisible: true } }); } catch {} finally { vtabBusy = false; }
    }
  }
  V14.applyVerticalTabs = applyVerticalTabs;
  function applyAll() { try { applyVerticalTabs(); } catch {} try { applyV14Settings(); } catch {} }
  function hookSettings() {
    const P3 = window.PF3;
    if (P3 && !P3._v14Hooked) {
      const orig = P3.onSettings;
      P3.onSettings = function () { try { if (typeof orig === 'function') orig.apply(this, arguments); } catch {} applyAll(); };
      P3._v14Hooked = true;
    }
  }
  installTranslate();
  setTimeout(() => { installTranslate(); hookSettings(); applyAll(); }, 1500);
  setTimeout(hookSettings, 3500);

  // ===================== RSS-виджет на стартовой =====================
  function injectRssCss() {
    if (document.getElementById('v14-rss-style')) return;
    const st = document.createElement('style'); st.id = 'v14-rss-style';
    st.textContent = '.nt-rss{display:none;width:100%;max-width:640px;margin:14px auto 0;padding:10px 14px;border-radius:14px;background:rgba(20,18,38,.72);border:1px solid rgba(255,255,255,.12);color:inherit;text-align:left;font-size:13px;backdrop-filter:blur(8px)}.nt-rss.on{display:block}.nt-rss-head{display:flex;align-items:center;gap:8px;font-weight:600;margin-bottom:6px}.nt-rss-head button{margin-left:auto;font-size:11px;padding:3px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:inherit;cursor:pointer}.nt-rss-item{display:block;width:100%;text-align:left;background:none;border:0;color:inherit;padding:5px 0;cursor:pointer;font:inherit}.nt-rss-item:hover{text-decoration:underline}.nt-rss-meta{opacity:.6;font-size:11px;margin-left:6px}';
    (document.head || document.documentElement).appendChild(st);
  }
  const rssW = { host: null, loading: false, loadedAt: 0, items: [] };
  function rssReadList() { return Array.isArray((V14S().rss || {}).read) ? V14S().rss.read : []; }
  function renderRssWidget() {
    const host = rssW.host; if (!host) return;
    const r = V14S().rss || {}; const feeds = Array.isArray(r.feeds) ? r.feeds : [];
    if (!feeds.length) { host.classList.remove('on'); host.innerHTML = ''; return; }
    const read = rssReadList();
    let html = '<div class="nt-rss-head"><span>' + esc(L('RSS-лента', 'RSS reader')) + '</span><button type="button" data-v14-ntrss-refresh>' + esc(L('Обновить', 'Refresh')) + '</button></div>';
    if (rssW.loading) html += '<div class="nt-rss-meta">' + esc(L('Загрузка…', 'Loading…')) + '</div>';
    else if (!rssW.items.length) html += '<div class="nt-rss-meta">' + esc(L('Нет записей', 'No items')) + '</div>';
    else html += rssW.items.slice(0, 5).map((it, i) => '<button type="button" class="nt-rss-item" data-v14-ntrss-open="' + i + '">' + (read.includes(it.link) ? '✓ ' : '') + esc(String(it.title || it.link).slice(0, 140)) + '<span class="nt-rss-meta">' + esc(it.feedTitle || '') + (it.date ? ' · ' + esc(it.date) : '') + '</span></button>').join('');
    host.innerHTML = html; host.classList.add('on');
  }
  async function loadRssWidget(force) {
    const r = V14S().rss || {}; const feeds = Array.isArray(r.feeds) ? r.feeds.slice(0, 8) : [];
    if (!feeds.length || rssW.loading) return;
    if (!force && Date.now() - rssW.loadedAt < 5 * 60000) return;
    rssW.loading = true; renderRssWidget();
    const out = [];
    await Promise.all(feeds.map(async (f) => {
      try { const res = await inv('v12:fetchFeed', { url: f.url }); if (res && res.ok && Array.isArray(res.items)) { for (const it of res.items.slice(0, 10)) out.push(Object.assign({ feedTitle: res.title || f.title || f.url, link: it.link }, it)); } } catch {}
    }));
    rssW.items = out.slice(0, 40); rssW.loading = false; rssW.loadedAt = Date.now(); renderRssWidget();
  }
  function setupRssWidget() {
    injectRssCss();
    const host = document.getElementById('nt-rss-widget'); if (!host) { rssW.host = null; return; }
    if (rssW.host !== host) { rssW.host = host; rssW.loadedAt = 0; rssW.items = []; }
    const r = V14S().rss || {}; const feeds = Array.isArray(r.feeds) ? r.feeds : [];
    if (!feeds.length) { host.classList.remove('on'); host.innerHTML = ''; return; }
    if (!rssW.items.length && !rssW.loading) loadRssWidget(false);
    renderRssWidget();
  }
  document.addEventListener('click', (e) => {
    try {
      const ref = e.target && e.target.closest ? e.target.closest('[data-v14-ntrss-refresh]') : null;
      if (ref) { rssW.loadedAt = 0; loadRssWidget(true); return; }
      const op = e.target && e.target.closest ? e.target.closest('[data-v14-ntrss-open]') : null;
      if (op) {
        const it = rssW.items[Number(op.dataset.v14NtrssOpen)]; if (!it) return;
        if (it.link && !rssReadList().includes(it.link)) { const r = V14S().rss || {}; const read = (r.read || []).slice(); read.push(it.link); saveV14({ rss: { folders: r.folders || [], feeds: r.feeds || [], read: read.slice(-3000) } }).then(renderRssWidget).catch(() => {}); }
        openUrl(it.link);
      }
    } catch {}
  });
  setInterval(setupRssWidget, 1200);
  setTimeout(setupRssWidget, 300);
})();
