/* QSDEC Browser — 0.8.0: действия над страницей, инспектор элемента, простой DevTools,
   офлайн-пакеты, панель приватности, приветствие и баннер обновлений */
(function () {
  'use strict';
  const PA = () => window.PA;
  const PF = window.PF = window.PF || {};
  const L = (ru, en) => { const A = PA(); return A && A.state && A.state.lang === 'en' ? en : ru; };
  const esc = (s) => PA().esc(s);
  const svg = (n, s) => PA().svg(n, s);
  function activeWebTab() { const A = PA(); return A.activeWebTab ? A.activeWebTab() : null; }
  function modalRoot() { return document.getElementById('modal-root'); }

  // ---------------------------------------------------------------------
  // 4) Действия над страницей
  // ---------------------------------------------------------------------
  const CLEAN_CODE = `(() => {
    let n = 0;
    try {
      const bad = (el) => {
        const cs = getComputedStyle(el);
        const idc = ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '')).toLowerCase();
        if (/(cookie|consent|popup|modal|newsletter|subscribe|promo|banner|advert|sponsored|paywall|overlay)/.test(idc)) {
          if (cs.position === 'fixed' || cs.position === 'sticky' || cs.position === 'absolute' || el.tagName === 'IFRAME' || el.tagName === 'ASIDE') return true;
        }
        if (cs.position === 'fixed' || cs.position === 'sticky') {
          const r = el.getBoundingClientRect();
          if (r.width > 20 && r.height > 20 && r.height < window.innerHeight * 0.6) return true;
        }
        if (el.tagName === 'ASIDE' && !el.closest('main, article')) return true;
        return false;
      };
      const all = Array.from(document.body ? document.body.querySelectorAll('*') : []);
      for (const el of all) {
        try {
          if (!el.isConnected) continue;
          if (el.closest('article')) continue;
          if (bad(el)) { el.remove(); n++; }
        } catch (e) {}
      }
      document.documentElement.style.overflow = 'auto';
      if (document.body) document.body.style.overflow = 'auto';
    } catch (e) {}
    return n;
  })()`;

  const MEDIA_CODE = `(() => {
    const out = []; const seen = new Set();
    const add = (u) => { try { const a = new URL(u, location.href).href; if (/^https?:/i.test(a) && !seen.has(a)) { seen.add(a); out.push(a); } } catch (e) {} };
    document.querySelectorAll('img[src]').forEach((x) => add(x.currentSrc || x.src));
    document.querySelectorAll('video, audio').forEach((m) => { if (m.currentSrc) add(m.currentSrc); if (m.src) add(m.src); m.querySelectorAll('source[src]').forEach((s) => add(s.src)); });
    document.querySelectorAll('a[href]').forEach((a) => { const h = (a.href || '').split('?')[0].split('#')[0].toLowerCase(); if (/\\.(mp4|webm|mkv|mp3|m4a|wav|ogg|flac|jpg|jpeg|png|gif|webp)$/.test(h)) add(a.href); });
    return out.slice(0, 60);
  })()`;

  async function extractArticle(tab) {
    try {
      const d = await tab.webview.executeJavaScript(`(() => {
        const pick = document.querySelector('article') || document.querySelector('main') || document.body;
        const title = (document.title || '').trim();
        const text = ((pick && pick.innerText) || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 80000);
        return { title, url: location.href, text };
      })()`, true);
      return d || { title: tab.title || '', url: tab.url || '', text: '' };
    } catch { return { title: tab.title || '', url: tab.url || '', text: '' }; }
  }

  PF.openPageActions = () => {
    const A = PA();
    const tab = activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    const root = modalRoot(); if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card pa-card">
      <div class="pa-head"><span class="modal-title">${esc(L('Действия над страницей', 'Page actions'))}</span><button class="icon-btn small" data-pa="close">${svg('close', 16)}</button></div>
      <div class="pa-grid">
        <button class="btn pa-btn" data-pa="clean">${svg('trash', 15)} ${esc(L('Очистить от мусора', 'Clean up clutter'))}</button>
        <button class="btn pa-btn" data-pa="print">${svg('download', 15)} ${esc(L('Версия для печати', 'Print version'))}</button>
        <button class="btn pa-btn" data-pa="md">${svg('notes', 15)} ${esc(L('Статья в Markdown', 'Article to Markdown'))}</button>
        <button class="btn pa-btn" data-pa="epub">${svg('bookmarks', 15)} ${esc(L('Статья в EPUB', 'Article to EPUB'))}</button>
        <button class="btn pa-btn" data-pa="media">${svg('package', 15)} ${esc(L('Все медиа в папку', 'All media into folder'))}</button>
      </div>
      <div class="pa-status small muted" data-pa="status"></div>
    </div></div>`;
    const q = (s) => root.querySelector(s);
    const status = (t) => { const el = q('[data-pa="status"]'); if (el) el.textContent = t || ''; };
    const close = () => { root.innerHTML = ''; };
    q('[data-pa="close"]').addEventListener('click', close);
    q('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    q('[data-pa="clean"]').addEventListener('click', async () => {
      try {
        const n = await tab.webview.executeJavaScript(CLEAN_CODE, true);
        status(L('Убрано элементов: ', 'Elements removed: ') + (n || 0));
        A.toast(L('Страница очищена', 'Page cleaned'), 'ok');
      } catch (e) { status(String((e && e.message) || e)); }
    });
    q('[data-pa="print"]').addEventListener('click', async () => {
      try {
        const wcId = tab.wcId || (tab.webview.getWebContentsId && tab.webview.getWebContentsId());
        const r = await A.invoke('page:print', { wcId });
        if (r && r.ok) status(L('Открыт диалог печати', 'Print dialog opened')); else status((r && r.error) || '—');
      } catch (e) { status(String((e && e.message) || e)); }
    });
    q('[data-pa="md"]').addEventListener('click', async () => {
      status(L('Готовим Markdown…', 'Preparing Markdown…'));
      const art = await extractArticle(tab);
      const safe = String(art.title || 'article').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'article';
      const md = '# ' + (art.title || '') + '\n\n> ' + art.url + '\n\n' + art.text;
      const r = await A.invoke('app:saveTextFile', { defaultName: safe + '.md', content: md, filters: [{ name: 'Markdown', extensions: ['md'] }] });
      if (r && r.ok) { status(L('Сохранено: ', 'Saved: ') + r.path); A.toast(L('Markdown сохранён', 'Markdown saved'), 'ok'); }
      else if (r && r.canceled) status(L('Отменено', 'Canceled'));
      else status((r && r.error) || '—');
    });
    q('[data-pa="epub"]').addEventListener('click', async () => {
      status(L('Готовим EPUB…', 'Preparing EPUB…'));
      const art = await extractArticle(tab);
      const r = await A.invoke('reader:epub', { title: art.title, url: art.url, text: art.text });
      if (r && r.ok) { status(L('Сохранено: ', 'Saved: ') + r.path); A.toast(L('EPUB сохранён', 'EPUB saved'), 'ok'); }
      else if (r && r.canceled) status(L('Отменено', 'Canceled'));
      else status((r && r.error) || '—');
    });
    q('[data-pa="media"]').addEventListener('click', async () => {
      status(L('Ищем медиа…', 'Collecting media…'));
      let urls = [];
      try { urls = await tab.webview.executeJavaScript(MEDIA_CODE, true) || []; } catch {}
      if (!urls.length) { status(L('Медиа на странице не найдено', 'No media found on the page')); return; }
      status(L('Найдено медиа: ', 'Media found: ') + urls.length + L('. Выберите папку…', '. Choose a folder…'));
      const r = await A.invoke('page:saveMedia', { urls, title: tab.title || '' });
      if (r && r.ok) { status(L('Сохранено файлов: ', 'Files saved: ') + r.saved + (r.failed ? L(', ошибок: ', ', failed: ') + r.failed : '') + ' → ' + r.dir); A.toast(L('Медиа сохранены в папку', 'Media saved to folder'), 'ok'); }
      else if (r && r.canceled) status(L('Отменено', 'Canceled'));
      else status((r && r.error) || '—');
    });
  };

  // ---------------------------------------------------------------------
  // 7) Плавающий инспектор элемента
  // ---------------------------------------------------------------------
  const INSPECT_CODE = `(() => {
    if (window.__qsdecInspector) { try { window.__qsdecInspector.destroy(); } catch (e) {} window.__qsdecInspector = null; return 'off'; }
    const mk = (css) => { const d = document.createElement('div'); d.setAttribute('data-qsdec-ui', '1'); d.style.cssText = css; document.documentElement.appendChild(d); return d; };
    const hl = mk('position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #22d3ee;background:rgba(34,211,238,.12);border-radius:3px;display:none;');
    const tip = mk('position:fixed;pointer-events:none;z-index:2147483647;background:#0b1020ee;color:#e8f6ff;font:12px/1.35 Segoe UI,Arial,sans-serif;padding:6px 8px;border-radius:6px;border:1px solid #22d3ee88;max-width:360px;display:none;white-space:pre-wrap;');
    const bar = mk('position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147483647;display:flex;gap:8px;align-items:center;background:#0b1020f2;color:#e8f6ff;font:12px Segoe UI,Arial,sans-serif;padding:8px 10px;border-radius:10px;border:1px solid #22d3ee66;');
    bar.innerHTML = '<span data-pi=\"info\">Наведите на элемент</span><button data-pi=\"block\" style=\"background:#22d3ee;color:#04121a;border:0;border-radius:6px;padding:4px 10px;font-weight:700;cursor:pointer\">Заблокировать навсегда</button><button data-pi=\"close\" style=\"background:#233;color:#fff;border:0;border-radius:6px;padding:4px 8px;cursor:pointer\">Выход</button>';
    const info = bar.querySelector('[data-pi=\"info\"]');
    const selOf = (el) => {
      if (!el || el.nodeType !== 1) return '';
      if (el.id) return '#' + CSS.escape(el.id);
      const parts = []; let e = el; let depth = 0;
      while (e && e.nodeType === 1 && depth < 4) {
        const cls = (typeof e.className === 'string' ? e.className : '').trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((c) => '.' + CSS.escape(c)).join('');
        let part = e.tagName.toLowerCase() + cls;
        const p = e.parentElement;
        if (p) { const same = Array.from(p.children).filter((x) => x.tagName === e.tagName); if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(e) + 1) + ')'; }
        parts.unshift(part);
        e = e.parentElement;
        if (e === document.body || e === document.documentElement) break;
        depth++;
      }
      return parts.join(' > ');
    };
    const move = (e) => {
      const el = e.target;
      if (!el || el.nodeType !== 1 || el.hasAttribute('data-qsdec-ui') || (el.closest && el.closest('[data-qsdec-ui]'))) return;
      const r = el.getBoundingClientRect();
      hl.style.display = 'block'; hl.style.left = r.left + 'px'; hl.style.top = r.top + 'px'; hl.style.width = r.width + 'px'; hl.style.height = r.height + 'px';
      const cls = (typeof el.className === 'string' ? el.className : '').trim().slice(0, 70);
      const media = el.querySelectorAll('img, video, iframe').length;
      const links = el.querySelectorAll('a[href]').length;
      const res = Array.from(el.querySelectorAll('img[src], iframe[src], video[src]')).slice(0, 3).map((x) => String(x.src || '').slice(0, 90));
      const head = el.tagName.toLowerCase() + (cls ? '.' + cls.split(/\\s+/).join('.') : '');
      const line = head + '  ' + Math.round(r.width) + '×' + Math.round(r.height) + (media ? ' · media: ' + media : '') + (links ? ' · links: ' + links : '');
      info.textContent = line;
      tip.style.display = 'block';
      tip.textContent = line + (res.length ? '\\n' + res.join('\\n') : '');
      tip.style.left = Math.min(window.innerWidth - 370, Math.max(4, r.left)) + 'px';
      tip.style.top = Math.max(4, r.top - (tip.offsetHeight + 8)) + 'px';
      bar.dataset.selector = selOf(el);
      bar.dataset.host = location.hostname.replace(/^www\\./, '');
    };
    const blkClick = (e) => {
      if (e.target && e.target.closest && e.target.closest('[data-qsdec-ui]')) { e.stopPropagation(); return; }
      if (e.target && e.target.closest && e.target.closest('a[href]')) e.preventDefault();
    };
    const doClose = () => { try { window.__qsdecInspector.destroy(); } catch (e) {} window.__qsdecInspector = null; };
    bar.querySelector('[data-pi=\"block\"]').addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const selector = bar.dataset.selector || '';
      const host = bar.dataset.host || location.hostname;
      if (selector) { try { window.postMessage({ source: 'qsdec-inspector', type: 'block-element', selector, host }, '*'); } catch (err) {} }
      doClose();
    });
    bar.querySelector('[data-pi=\"close\"]').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doClose(); });
    const destroy = () => {
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('click', blkClick, true);
      try { hl.remove(); tip.remove(); bar.remove(); } catch (e) {}
    };
    document.addEventListener('mousemove', move, true);
    document.addEventListener('click', blkClick, true);
    window.__qsdecInspector = { destroy };
    return 'on';
  })()`;

  PF.openElementInspector = async () => {
    const A = PA();
    const tab = activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    try {
      const r = await tab.webview.executeJavaScript(INSPECT_CODE, true);
      A.toast(r === 'off' ? L('Инспектор выключен', 'Inspector off') : L('Инспектор включён: наведите на элемент', 'Inspector on: hover an element'), 'ok');
    } catch (e) { A.toast(String((e && e.message) || e), 'error'); }
  };

  // ---------------------------------------------------------------------
  // 9) Панель «Инструменты разработчика для всех»
  // ---------------------------------------------------------------------
  const DT_GATHER = `(() => {
    const res = { fonts: [], colors: [], contrast: [], scripts: [], slow: [], animations: 0, stylesheets: 0, nodes: 0, longTasks: 0 };
    try {
      const fc = new Map(); const cc = new Map();
      const all = document.querySelectorAll('body *');
      res.nodes = all.length;
      const limit = Math.min(all.length, 3500);
      for (let i = 0; i < limit; i++) {
        const el = all[i]; const cs = getComputedStyle(el);
        if (!cs || cs.display === 'none' || cs.visibility === 'hidden') continue;
        const f = cs.fontFamily; if (f) fc.set(f, (fc.get(f) || 0) + 1);
        const c = cs.color; if (c) cc.set(c, (cc.get(c) || 0) + 1);
        const an = cs.animationName; if (an && an !== 'none') res.animations++;
        if (el.children.length === 0 && el.textContent && el.textContent.trim().length > 2 && res.contrast.length < 200) {
          let bg = ''; let p = el;
          while (p) { const b = getComputedStyle(p).backgroundColor; if (b && b !== 'rgba(0, 0, 0, 0)' && b !== 'transparent') { bg = b; break; } p = p.parentElement; }
          if (bg && bg !== 'rgba(0, 0, 0, 0)') res.contrast.push({ color: cs.color, bg, text: el.textContent.trim().slice(0, 50), size: parseFloat(cs.fontSize) || 16, weight: cs.fontWeight });
        }
      }
      res.fonts = Array.from(fc.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
      res.colors = Array.from(cc.entries()).sort((a, b) => b[1] - a[1]).slice(0, 14);
    } catch (e) {}
    try {
      const entries = performance.getEntriesByType('resource');
      for (const e of entries) {
        const sz = e.transferSize || e.decodedBodySize || 0;
        if (e.initiatorType === 'script' || /\\.js(\\?|$)/i.test(e.name)) res.scripts.push({ url: String(e.name).slice(0, 160), size: sz, ms: Math.round(e.duration) });
        if (e.duration > 200) res.slow.push({ url: String(e.name).slice(0, 160), ms: Math.round(e.duration), size: sz });
      }
      res.scripts.sort((a, b) => b.size - a.size); res.scripts = res.scripts.slice(0, 20);
      res.slow.sort((a, b) => b.ms - a.ms); res.slow = res.slow.slice(0, 15);
    } catch (e) {}
    try { res.stylesheets = document.querySelectorAll('link[rel=\"stylesheet\"], style').length; } catch (e) {}
    try { res.longTasks = (performance.getEntriesByType('longtask') || []).length; } catch (e) {}
    return JSON.stringify(res);
  })()`;

  function parseRgb(c) {
    if (!c) return null;
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function relLum(c) {
    const f = (v) => { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function contrastRatio(a, b) { const l1 = relLum(a), l2 = relLum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }

  PF.openSimpleDevtools = async () => {
    const A = PA();
    const tab = activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    const root = modalRoot(); if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card dt-card">
      <div class="pa-head"><span class="modal-title">${esc(L('Инструменты разработчика для всех', 'Developer tools for everyone'))}</span><button class="icon-btn small" data-dt="close">${svg('close', 16)}</button></div>
      <div class="dt-tabs">${[['fonts', L('Шрифты страницы', 'Page fonts')], ['colors', L('Цвета и контраст', 'Colors & contrast')], ['scripts', L('Скрипты', 'Scripts')], ['slow', L('Что тормозит', 'Render blockers')]].map(([k, l], i) => `<button class="tab-pill${i === 0 ? ' active' : ''}" data-dt-tab="${k}">${esc(l)}</button>`).join('')}</div>
      <div class="dt-body" data-dt-body>${esc(L('Анализ страницы…', 'Analyzing page…'))}</div>
      <div class="dt-actions">
        <button class="btn small-btn" data-dt-css="anim">${esc(L('Отключить анимации', 'Disable animations'))}</button>
        <button class="btn small-btn" data-dt-css="dark">${esc(L('Принудительно тёмная тема сайта', 'Force dark theme'))}</button>
        <button class="btn small-btn" data-dt-css="grid">${esc(L('Показать сетку layout’а', 'Show layout grid'))}</button>
      </div>
    </div></div>`;
    const q = (s) => root.querySelector(s);
    const bodyEl = q('[data-dt-body]');
    const close = () => { root.innerHTML = ''; };
    q('[data-dt="close"]').addEventListener('click', close);
    q('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });

    let data = {};
    try { data = JSON.parse(await tab.webview.executeJavaScript(DT_GATHER, true) || '{}'); } catch {}

    const cssState = { anim: false, dark: false, grid: false };
    const cssMap = {
      anim: '*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
      dark: 'html{filter:invert(1) hue-rotate(180deg)!important}img,video,canvas,picture,svg,iframe{filter:invert(1) hue-rotate(180deg)!important}',
      grid: '*{outline:1px solid rgba(255,0,255,.25)!important}',
    };
    const applyCss = async () => {
      const css = Object.keys(cssState).filter((k) => cssState[k]).map((k) => cssMap[k]).join('\n');
      try { await tab.webview.executeJavaScript(`(() => { try { const st = document.getElementById('qsdec-devtools-style') || document.createElement('style'); st.id = 'qsdec-devtools-style'; st.textContent = ${JSON.stringify(css)}; (document.head || document.documentElement).appendChild(st); } catch(e){} })()`, true); } catch {}
    };

    let curTab = 'fonts';
    const paintTab = () => {
      if (curTab === 'fonts') {
        const rows = (data.fonts || []).map(([f, n]) => `<div class="dt-row"><span class="dt-main" style="font-family:${esc(f)}">${esc(f)}</span><span class="chip">${n}</span></div>`).join('');
        bodyEl.innerHTML = `<div class="small muted" style="margin-bottom:6px">${esc(L('Найдено шрифтовых семейств: ', 'Font families found: '))}${(data.fonts || []).length}</div>${rows || `<div class="empty">${esc(L('Нет данных', 'No data'))}</div>`}`;
      } else if (curTab === 'colors') {
        const colors = (data.colors || []).map(([c, n]) => `<div class="dt-row"><span class="dt-swatch" style="background:${esc(c)}"></span><span class="dt-main">${esc(c)}</span><span class="chip">${n}</span></div>`).join('');
        const fails = (data.contrast || []).map((x) => {
          const fg = parseRgb(x.color); const bg = parseRgb(x.bg);
          if (!fg || !bg) return null;
          const ratio = contrastRatio(fg, bg);
          const large = (Number(x.size) || 16) >= 18 && Number(x.weight) >= 600;
          const min = large ? 3 : 4.5;
          return { ...x, ratio, pass: ratio >= min };
        }).filter(Boolean).sort((a, b) => a.ratio - b.ratio).slice(0, 15);
        const failRows = fails.map((x) => `<div class="dt-row${x.pass ? '' : ' dt-fail'}"><span class="dt-swatch" style="background:${esc(x.bg)};color:${esc(x.color)}">Aa</span><span class="dt-main">${esc(x.text)}</span><span class="chip">${x.ratio.toFixed(2)}:1${x.pass ? '' : ' ⚠'}</span></div>`).join('');
        bodyEl.innerHTML = `<div class="small muted" style="margin-bottom:6px">${esc(L('Цвета текста (топ):', 'Text colors (top):'))}</div>${colors}${fails.length ? `<div class="small muted" style="margin:10px 0 6px">${esc(L('Контраст (худшие):', 'Contrast (worst):'))}</div>${failRows}` : ''}`;
      } else if (curTab === 'scripts') {
        const rows = (data.scripts || []).map((s) => `<div class="dt-row"><span class="dt-main dt-url">${esc(s.url)}</span><span class="chip">${Math.round(s.size / 1024)} KB</span><span class="chip">${s.ms} ms</span></div>`).join('');
        bodyEl.innerHTML = `<div class="small muted" style="margin-bottom:6px">${esc(L('Загружено скриптов: ', 'Scripts loaded: '))}${(data.scripts || []).length}</div>${rows || `<div class="empty">${esc(L('Скрипты не найдены', 'No scripts found'))}</div>`}`;
      } else {
        const rows = (data.slow || []).map((s) => `<div class="dt-row"><span class="dt-main dt-url">${esc(s.url)}</span><span class="chip">${s.ms} ms</span><span class="chip">${Math.round((s.size || 0) / 1024)} KB</span></div>`).join('');
        bodyEl.innerHTML = `<div class="small muted" style="margin-bottom:6px">${esc(L('Элементов: ', 'Nodes: '))}${data.nodes || 0} · ${esc(L('стилей: ', 'styles: '))}${data.stylesheets || 0} · ${esc(L('анимаций: ', 'animations: '))}${data.animations || 0} · ${esc(L('долгих задач: ', 'long tasks: '))}${data.longTasks || 0}</div>${rows || `<div class="empty">${esc(L('Долгих запросов не найдено', 'No slow requests found'))}</div>`}`;
      }
    };
    root.querySelectorAll('[data-dt-tab]').forEach((b) => b.addEventListener('click', () => {
      curTab = b.dataset.dtTab;
      root.querySelectorAll('[data-dt-tab]').forEach((x) => x.classList.toggle('active', x === b));
      paintTab();
    }));
    root.querySelectorAll('[data-dt-css]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.dtCss;
      cssState[k] = !cssState[k];
      b.classList.toggle('primary', cssState[k]);
      applyCss();
    }));
    paintTab();
  };

  // ---------------------------------------------------------------------
  // 8) Офлайн-пакеты .qsdec-pack
  // ---------------------------------------------------------------------
  PF.openOfflinePacks = () => {
    const A = PA();
    const root = modalRoot(); if (!root) return;
    const tabs = (A.state.tabs || []).filter((t) => !t.isInternal && t.url && /^https?:/i.test(t.url) && t.wcId);
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card pack-card">
      <div class="pa-head"><span class="modal-title">${esc(L('Офлайн-пакеты сайтов', 'Offline site packs'))}</span><button class="icon-btn small" data-pk="close">${svg('close', 16)}</button></div>
      <div class="set-hint">${esc(L('Выберите вкладки и соберите .qsdec-pack. Пакет открывается без интернета: вкладки и их ресурсы сохраняются внутри одного файла.', 'Select tabs and build a .qsdec-pack. The pack opens offline: tabs and their resources are stored inside one file.'))}</div>
      <div class="pack-list">${tabs.length ? tabs.map((t, i) => `<label class="pack-row"><input type="checkbox" data-pk-tab="${i}" checked> <span>${esc(t.title || t.url)} — ${esc(String(t.url).slice(0, 90))}</span></label>`).join('') : `<div class="empty">${esc(L('Нет открытых веб-вкладок', 'No open web tabs'))}</div>`}</div>
      <div class="modal-actions"><button class="btn primary" data-pk="build">${esc(L('Собрать офлайн-пакет', 'Build offline pack'))}</button><button class="btn" data-pk="open">${esc(L('Открыть .qsdec-pack', 'Open .qsdec-pack'))}</button><button class="btn" data-pk="close2">${esc(L('Закрыть', 'Close'))}</button></div>
    </div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-pk="close"]').addEventListener('click', close);
    root.querySelector('[data-pk="close2"]').addEventListener('click', close);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    root.querySelector('[data-pk="build"]').addEventListener('click', async () => {
      const sel = [];
      root.querySelectorAll('[data-pk-tab]').forEach((cb) => { if (cb.checked) { const t = tabs[Number(cb.dataset.pkTab)]; if (t) sel.push({ wcId: t.wcId, title: t.title || t.url, url: t.url }); } });
      if (!sel.length) { A.toast(L('Выберите хотя бы одну вкладку', 'Select at least one tab')); return; }
      A.toast(L('Собираем офлайн-пакет…', 'Building offline pack…'));
      const r = await A.invoke('pack:create', { tabs: sel, defaultName: 'qsdec-pack' });
      if (r && r.ok) { A.toast(L('Пакет собран: ', 'Pack built: ') + r.pages + L(' вкладок → ', ' tabs → ') + r.path, 'ok'); close(); }
      else if (r && r.canceled) { /* отменено */ }
      else A.toast((r && r.error) || L('Не удалось собрать пакет', 'Failed to build pack'), 'error');
    });
    root.querySelector('[data-pk="open"]').addEventListener('click', async () => {
      const r = await A.invoke('pack:open');
      if (r && r.ok) {
        (r.pages || []).forEach((p, i) => { if (p.file) A.openUrlNewTab(p.file, { activate: i === 0 }); });
        A.toast(L('Открыто вкладок из пакета: ', 'Opened tabs from pack: ') + (r.pages || []).length, 'ok');
        close();
      } else if (r && r.canceled) { /* отменено */ }
      else A.toast((r && r.error) || L('Не удалось открыть пакет', 'Failed to open pack'), 'error');
    });
  };

  // ---------------------------------------------------------------------
  // Панель приватности (боковая панель)
  // ---------------------------------------------------------------------
  PF.sidebar = PF.sidebar || {};
  PF.sidebar.privacy = (body) => {
    const A = PA();
    const s = A.state.settings;
    const row = (key, title, desc, val) => `<label class="priv-row"><span class="priv-text"><span class="priv-title">${esc(title)}</span>${desc ? `<span class="priv-desc">${esc(desc)}</span>` : ''}</span><input type="checkbox" class="priv-chk" data-priv="${key}" ${val ? 'checked' : ''}></label>`;
    body.innerHTML = `<div class="priv-panel">
      <div class="priv-head">${esc(L('Панель приватности', 'Privacy panel'))}</div>
      <div class="priv-note">${esc(L('Изменения применяются сразу, без перезапуска.', 'Changes apply immediately, no restart needed.'))}</div>
      ${row('warnSearchSend', L('Показывать предупреждение об отправке запросов поисковику', 'Warn before sending searches to search engines'), L('Подтверждение перед отправкой поискового запроса.', 'Confirmation before sending a search query.'), !!(s.privacy && s.privacy.warnSearchSend))}
      ${row('clearAiOnExit', L('Очищать историю ИИ-чата при закрытии', 'Clear AI chat history on exit'), '', !!(s.privacy && s.privacy.clearAiOnExit))}
      ${row('blockTrackers', L('Блокировать сторонние трекеры', 'Block third-party trackers'), L('Блокирует запросы к известным трекерам-аналитике.', 'Blocks requests to known tracker/analytics hosts.'), !!(s.privacy && s.privacy.blockTrackers))}
    </div>`;
    body.querySelectorAll('[data-priv]').forEach((cb) => cb.addEventListener('change', async () => {
      try { await A.saveSettings({ privacy: { [cb.dataset.priv]: cb.checked } }); A.toast(L('Применено', 'Applied'), 'ok'); }
      catch (e) { A.toast(String((e && e.message) || e), 'error'); }
    }));
  };

  // Расширяем список инструментов в боковой панели
  if (PF.sidebar && typeof PF.sidebar.tools === 'function') {
    const origTools = PF.sidebar.tools;
    PF.sidebar.tools = (body) => {
      origTools(body);
      const extra = [
        ['sliders', L('Действия над страницей', 'Page actions'), () => PF.openPageActions()],
        ['crosshair', L('Инспектор элемента', 'Element inspector'), () => PF.openElementInspector()],
        ['sliders', L('Инструменты разработчика', 'Simple devtools'), () => PF.openSimpleDevtools()],
        ['package', L('Офлайн-пакеты', 'Offline packs'), () => PF.openOfflinePacks()],
        ['tabs', L('Карта вкладок', 'Tab map'), () => PF.openTabMap()],
      ];
      const anchor = body.querySelector('.sb-link');
      for (const [ic, label, fn] of extra) {
        const b = document.createElement('button');
        b.className = 'sb-tool';
        b.innerHTML = `${svg(ic, 16)}<span>${esc(label)}</span>`;
        b.addEventListener('click', fn);
        if (anchor) body.insertBefore(b, anchor); else body.appendChild(b);
      }
    };
  }

  // Предупреждение об отправке поискового запроса
  window.PA.maybeWarnSearch = async (rawInput, url) => {
    const A = window.PA;
    try {
      const st = A.state.settings;
      if (!(st.privacy && st.privacy.warnSearchSend)) return false;
      if (A.state._searchWarned) return false;
      const v = String(rawInput || '').trim();
      const isSearch = url && url === A.searchUrlFor(v);
      if (!isSearch) return false;
      const eng = A.engineName(A.getEngine());
      const ok = await A.confirmModal({ title: L('Отправить запрос в ' + eng + '?', 'Send the query to ' + eng + '?'), text: L('Запрос «' + v.slice(0, 120) + '» уйдёт напрямую в ' + eng + ' согласно его политике конфиденциальности.', 'The query "' + v.slice(0, 120) + '" will go directly to ' + eng + ' under its privacy policy.'), okLabel: L('Отправить', 'Send') });
      if (!ok) return true;
      A.state._searchWarned = true;
      return false;
    } catch { return false; }
  };

  // ---------------------------------------------------------------------
  // Одноразовое приветствие + баннер обновлений
  // ---------------------------------------------------------------------
  function showWelcome() {
    const A = PA();
    const root = modalRoot(); if (!root) return;
    if (root.querySelector('.welcome-card')) return;
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<div class="modal-card welcome-card">
      <div class="pa-head"><span class="modal-title">${esc(L('QSDEC Browser — первый запуск', 'QSDEC Browser — first launch'))}</span></div>
      <div class="welcome-body">
        <p>${esc(L('Браузер не собирает данные. Локальный ИИ работает на твоём устройстве. Запросы к сайтам идут напрямую выбранному поисковику.', 'The browser does not collect data. Local AI runs on your device. Requests to sites go directly to the selected search engine.'))}</p>
        <label class="welcome-check"><input type="checkbox" data-wl="dont"> ${esc(L('Больше не показывать', 'Do not show again'))}</label>
      </div>
      <div class="modal-actions"><button class="btn primary" data-wl="ok">${esc(L('Понятно', 'Got it'))}</button></div>
    </div>`;
    root.appendChild(wrap);
    const close = async () => {
      const cb = wrap.querySelector('[data-wl="dont"]');
      if (cb && cb.checked) { try { await A.saveSettings({ welcome: { noticeDismissed: true } }); } catch {} }
      wrap.remove();
    };
    wrap.querySelector('[data-wl="ok"]').addEventListener('click', close);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  }

  async function checkUpdatesBanner() {
    if (window.V13 && typeof window.V13.runUpdateNow === 'function') return;
    const A = PA();
    const st = A.state.settings;
    const up = st.updates || {};
    if (!up.auto || !up.feedUrl) return;
    let r = null;
    try { r = await A.invoke('updates:check'); } catch {}
    if (!r || !r.ok || !r.available) return;
    if (up.postponedVersion && up.postponedVersion === r.latest) return;
    if (document.getElementById('qsdec-update-banner')) return;
    const ban = document.createElement('div');
    ban.id = 'qsdec-update-banner';
    ban.className = 'update-banner';
    ban.innerHTML = `<div class="ub-text"><b>${esc(L('Доступно обновление v', 'Update available v'))}${esc(r.latest)}</b>${r.notes ? `<div class="ub-notes">${esc(String(r.notes).slice(0, 160))}</div>` : ''}</div><button class="btn small-btn" data-ub="more">${esc(L('Подробнее', 'Details'))}</button><button class="btn small-btn primary" data-ub="download">${esc(L('Обновить', 'Update'))}</button><button class="btn small-btn" data-ub="later">${esc(L('Отложить', 'Later'))}</button><button class="icon-btn small" data-ub="close">${svg('close', 14)}</button>`;
    document.body.appendChild(ban);
    ban.querySelector('[data-ub="more"]').addEventListener('click', () => { const open = r.pageUrl || r.url; if (open) A.invoke('app:openExternal', open).catch(() => {}); });
    ban.querySelector('[data-ub="later"]').addEventListener('click', async () => { try { await A.saveSettings({ updates: { postponedVersion: r.latest } }); } catch {} ban.remove(); });
    ban.querySelector('[data-ub="close"]').addEventListener('click', () => ban.remove());
    ban.querySelector('[data-ub="download"]').addEventListener('click', async () => {
      if (!r.url) { A.toast(L('В манифесте нет ссылки на файл', 'Manifest has no file URL'), 'error'); return; }
      const btn = ban.querySelector('[data-ub="download"]');
      btn.disabled = true; btn.textContent = L('Загрузка…', 'Downloading…');
      const d = await A.invoke('updates:download');
      if (d && d.ok) {
        if (d.match) A.toast(L('Файл загружен, хэш совпал: ', 'File downloaded, hash matches: ') + d.path, 'ok');
        else A.toast(L('Хэш НЕ совпал! Ожидалось ', 'Hash MISMATCH! Expected ') + (d.expected || '—') + ', ' + L('получено ', 'got ') + d.actual, 'error');
        ban.remove();
      } else {
        A.toast((d && d.error) || L('Ошибка загрузки', 'Download error'), 'error');
        btn.disabled = false; btn.textContent = L('Обновить', 'Update');
      }
    });
  }

  // =====================================================================
  // 0.9.0
  // =====================================================================
  function hostOfUrl(u) { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } }

  window.PA.ensureAiPageAccess = async (url) => {
    const A = PA();
    const host = hostOfUrl(url || '');
    if (!host) return true;
    const map = (A.state.settings.privacy && A.state.settings.privacy.aiPageAccess) || {};
    if (map[host] === 'site' || map[host] === 'always') return true;
    if (Object.values(map).includes('always')) return true;
    const root = modalRoot(); if (!root) return false;
    return await new Promise((resolve) => {
      root.innerHTML = `<div class="modal-backdrop"><div class="modal-card ai-access-card">
        <h3 class="modal-title">${esc(L('ИИ может читать содержимое этой вкладки?', 'Allow AI to read this tab?'))}</h3>
        <div class="modal-text">${esc(host)} — ${esc(L('ИИ получит URL, заголовок и выделенный текст. Данные уходят только локальной модели на вашем устройстве.', 'AI will get the URL, title and selected text. Data goes only to the local model on your device.'))}</div>
        <div class="modal-actions ai-access-actions">
          <button class="btn" data-access="once">${esc(L('Разрешить один раз', 'Allow once'))}</button>
          <button class="btn" data-access="site">${esc(L('Для сайта', 'For this site'))}</button>
          <button class="btn" data-access="always">${esc(L('Всегда', 'Always'))}</button>
          <button class="btn" data-access="deny">${esc(L('Отмена', 'Cancel'))}</button>
        </div></div></div>`;
      const done = async (mode) => {
        root.innerHTML = '';
        if (mode === 'site' || mode === 'always') {
          const cur = Object.assign({}, (A.state.settings.privacy && A.state.settings.privacy.aiPageAccess) || {});
          cur[host] = mode;
          try { await A.saveSettings({ privacy: { aiPageAccess: cur } }); } catch {}
        }
        resolve(mode === 'once' || mode === 'site' || mode === 'always');
      };
      root.querySelectorAll('[data-access]').forEach((b) => b.addEventListener('click', () => done(b.dataset.access)));
      root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done('deny'); });
    });
  };

  // Функции openSiteInfo/openPageSummary/localTranslateSelection/openKnowledgeExport/openTabMap/openAiSheet вынесены в модуль page-insights.js.

  window.PA.applyA11yPreset = async (name) => {
    const A = PA();
    const presets = {
      reading: { dyslexia: true, dyslexiaWeb: true, contrast: false, uiScale: 100, keyboardNav: false, colorBlind: 'off', colorBlindWeb: false },
      colorblind: { colorBlind: 'deuteranopia', colorBlindWeb: true, contrast: false },
      largeui: { uiScale: 125, contrast: true },
    };
    const p = presets[name]; if (!p) return false;
    await A.saveSettings({ accessibility: p });
    A.toast(L('Пресет доступности применён', 'Accessibility preset applied'), 'ok');
    return true;
  };

  let ttsQueue = null;
  PF.speakArticle = async () => {
    const A = PA();
    const tab = activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    if (!window.speechSynthesis) { A.toast(L('Озвучивание недоступно', 'TTS is not available'), 'error'); return; }
    if (ttsQueue) {
      try { window.speechSynthesis.cancel(); } catch {}
      ttsQueue = null;
      try { await tab.webview.executeJavaScript("(() => { const o = document.getElementById('qsdec-tts-bar'); if (o) o.remove(); })()", true); } catch {}
      A.toast(L('Озвучивание остановлено', 'Reading stopped'));
      return;
    }
    let d = null;
    try { d = await tab.webview.executeJavaScript(`(() => { const pick = document.querySelector('article') || document.querySelector('main') || document.body; return { text: ((pick && pick.innerText) || '').replace(/\\s+/g, ' ').trim().slice(0, 6000) }; })()`, true); } catch {}
    const text = (d && d.text) || '';
    if (!text) { A.toast(L('Нечего читать', 'Nothing to read')); return; }
    const sentences = text.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) || [text];
    const rate = Number(A.state.settings.accessibility && A.state.settings.accessibility.ttsRate) || 1;
    const voiceName = (A.state.settings.accessibility && A.state.settings.accessibility.ttsVoice) || '';
    let voices = [];
    try { voices = window.speechSynthesis.getVoices() || []; } catch {}
    const voice = voices.find((v) => voiceName && v.name === voiceName) || null;
    await tab.webview.executeJavaScript(`(() => { let b = document.getElementById('qsdec-tts-bar'); if (!b) { b = document.createElement('div'); b.id = 'qsdec-tts-bar'; b.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:2147483647;background:#0b1020f2;color:#e8f6ff;font:13px Segoe UI,Arial,sans-serif;padding:10px 14px;border-radius:12px;border:1px solid #22d3ee66;max-width:80vw;box-shadow:0 8px 24px rgba(0,0,0,.4)'; document.documentElement.appendChild(b); } return true; })()`, true).catch(() => {});
    let stopped = false;
    ttsQueue = { stop: () => { stopped = true; try { window.speechSynthesis.cancel(); } catch {} } };
    let i = 0;
    const next = () => {
      if (stopped || i >= sentences.length) {
        ttsQueue = null;
        try { tab.webview.executeJavaScript("(() => { const o = document.getElementById('qsdec-tts-bar'); if (o) o.remove(); })()", true); } catch {}
        return;
      }
      const sent = sentences[i].trim();
      if (!sent) { i++; next(); return; }
      try { tab.webview.executeJavaScript(`(() => { const b = document.getElementById('qsdec-tts-bar'); if (b) b.textContent = ${JSON.stringify(sent.slice(0, 220))}; })()`, true); } catch {}
      const u = new SpeechSynthesisUtterance(sent);
      u.lang = (A.state.lang === 'en') ? 'en-US' : 'ru-RU';
      u.rate = rate; if (voice) u.voice = voice;
      u.onend = () => { i++; next(); };
      u.onerror = () => { i++; next(); };
      try { window.speechSynthesis.speak(u); } catch { i++; next(); }
    };
    next();
    A.toast(L('Озвучивание запущено — нажмите ещё раз, чтобы остановить', 'Reading started — press again to stop'));
  };

  // Текстовый режим («Только текст») вынесен в отдельный модуль text-only-mode.js.

  window.PA.setEnergyProfile = async (profile) => {
    const A = PA();
    const p = ['saver', 'balanced', 'performance'].includes(profile) ? profile : 'balanced';
    const energy = { profile: p, enabled: p === 'saver' };
    await A.saveSettings({ energy });
    if (p === 'performance' && A.wakeSuspendedTabs) { try { A.wakeSuspendedTabs(); } catch {} }
    A.toast(L('Энергопрофиль: ', 'Energy profile: ') + (p === 'saver' ? L('Экономия', 'Saver') : p === 'performance' ? L('Производительность', 'Performance') : L('Сбалансировано', 'Balanced')), 'ok');
    for (const tab of (A.state.tabs || [])) {
      if (tab && tab.webview) { try { if (p === 'saver') tab.webview.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}').catch(() => {}); } catch {} }
    }
  };

  // ---- нижняя панель инструментов + переключатель энергопрофиля ----
  function renderBottomToolbar() {
    const A = PA();
    let bar = document.getElementById('qsdec-bottom-bar');
    const on = !!(A.state.settings.ui && A.state.settings.ui.bottomToolbar);
    if (!on) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'qsdec-bottom-bar'; bar.className = 'bottom-bar'; document.body.appendChild(bar); }
    const prof = (A.state.settings.energy && A.state.settings.energy.profile) || 'balanced';
    const btn = (id, ic, label) => `<button class="bottom-btn" data-btb="${id}" title="${esc(label)}">${svg(ic, 16)}<span>${esc(label)}</span></button>`;
    bar.innerHTML = `${btn('ai', 'ai', L('ИИ', 'AI'))}${btn('inspector', 'crosshair', L('Инспектор', 'Inspector'))}${btn('actions', 'sliders', L('Действия', 'Actions'))}${btn('textonly', 'notes', L('Фокус-чтение', 'Focus reading'))}${btn('tabmap', 'tabs', L('Вкладки', 'Tabs'))}
      <span class="bottom-sep"></span><label class="bottom-prof" title="${esc(L('Энергопрофиль', 'Energy profile'))}">${svg('bolt', 14)}<select class="select" data-btb-prof><option value="saver"${prof === 'saver' ? ' selected' : ''}>${esc(L('Экономия', 'Saver'))}</option><option value="balanced"${prof === 'balanced' ? ' selected' : ''}>${esc(L('Сбалансировано', 'Balanced'))}</option><option value="performance"${prof === 'performance' ? ' selected' : ''}>${esc(L('Производительность', 'Performance'))}</option></select></label>`;
    bar.querySelectorAll('[data-btb]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.btb;
      if (k === 'ai') { if (PF.openAiSheet) PF.openAiSheet(); }
      else if (k === 'inspector') { if (PF.openElementInspector) PF.openElementInspector(); }
      else if (k === 'actions') { if (PF.openPageActions) PF.openPageActions(); }
      else if (k === 'textonly') { if (window.PA.toggleTextOnly) window.PA.toggleTextOnly(); }
      else if (k === 'tabmap') { if (PF.openTabMap) PF.openTabMap(); }
    }));
    const sel = bar.querySelector('[data-btb-prof]');
    if (sel) sel.addEventListener('change', () => { if (window.PA.setEnergyProfile) window.PA.setEnergyProfile(sel.value); });
  }

  // ---- плагины (простой JS API) ----
  const pluginActions = [];
  const pluginWidgets = [];
  window.QSDECPluginRegister = {
    pageAction(a) { if (a && a.title && typeof a.run === 'function') { pluginActions.push({ id: String(a.id || ('pa_' + pluginActions.length)), title: String(a.title).slice(0, 80), icon: String(a.icon || 'bolt'), run: a.run }); } },
    sidebarWidget(w) { if (w && w.id && typeof w.render === 'function') { pluginWidgets.push({ id: String(w.id).slice(0, 80), title: String(w.title || w.id).slice(0, 80), render: w.render }); } },
  };
  PF.getPluginActions = () => pluginActions.slice();
  PF.getPluginWidgets = () => pluginWidgets.slice();
  async function loadPlugins() {
    // SEC-05 (1.5.0): исполнение кода плагинов в основном renderer ОТКЛЮЧЕНО.
    // CSP без 'unsafe-eval' не позволяет new Function; безопасная изоляция не реализована.
    pluginActions.length = 0; pluginWidgets.length = 0;
  }
  PF.openPluginsManager = async () => {
    const A = PA();
    const root = modalRoot(); if (!root) return;
    const list = await A.invoke('plugins:list') || [];
    const rows = list.map((p) => `<div class="engine-row"><div class="er-name" style="flex:1">${esc(p.name || p.id)}</div><label class="chk-inline"><input type="checkbox" data-pl-tog="${esc(p.id)}" ${p.enabled !== false ? 'checked' : ''}> ${esc(L('вкл', 'on'))}</label><button class="btn small-btn" data-pl-del="${esc(p.id)}">${esc(L('Удалить', 'Delete'))}</button></div>`).join('');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card dup-modal"><div class="pa-head"><span class="modal-title">${esc(L('Плагины (API расширений)', 'Plugins (extension API)'))}</span><button class="icon-btn small" data-plm="close">${svg('close', 16)}</button></div>
      <div class="set-hint">${esc(L('Мини-плагин — JS-код с объектом QSDECPlugin: registerPageAction({id,title,icon,run}) и registerSidebarWidget({id,title,render(container, api)}). Выполнение кода плагинов временно отключено в 1.5.0 по требованиям безопасности (CSP без unsafe-eval, изоляция не реализована).', 'Plugin code execution is temporarily disabled in 1.5.0 for security reasons (CSP without unsafe-eval; isolation not implemented).'))}</div>
      <div class="dup-list">${rows || `<div class="small muted">${esc(L('Плагинов нет', 'No plugins yet'))}</div>`}</div>
      <div class="modal-actions"><button class="btn primary" data-plm="add">${esc(L('Добавить плагин', 'Add plugin'))}</button><button class="btn" data-plm="close2">${esc(L('Закрыть', 'Close'))}</button></div></div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-plm="close"]').addEventListener('click', close);
    root.querySelector('[data-plm="close2"]').addEventListener('click', close);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    root.querySelector('[data-plm="add"]').addEventListener('click', async () => {
      const res = await A.promptModal({ title: L('Новый плагин', 'New plugin'), okLabel: L('Сохранить', 'Save'), fields: [{ name: 'name', label: L('Название', 'Name'), value: '' }, { name: 'code', label: L('Код JS', 'JS code'), value: '' }] });
      if (!res || !String(res.code || '').trim()) return;
      await A.invoke('plugins:save', { name: res.name || 'Plugin', code: res.code, enabled: true });
      await loadPlugins();
      PF.openPluginsManager();
    });
    root.querySelectorAll('[data-pl-tog]').forEach((cb) => cb.addEventListener('change', async () => {
      const p = list.find((x) => x.id === cb.dataset.plTog); if (!p) return;
      await A.invoke('plugins:save', Object.assign({}, p, { enabled: cb.checked }));
      await loadPlugins();
    }));
    root.querySelectorAll('[data-pl-del]').forEach((b) => b.addEventListener('click', async () => {
      await A.invoke('plugins:delete', { id: b.dataset.plDel });
      await loadPlugins();
      PF.openPluginsManager();
    }));
  };

  // ---- пользовательские скрипты 2.0 ----
  function syncScriptsLocal(list) {
    try { localStorage.setItem('qsdec_user_scripts', JSON.stringify((list || []).map((s) => ({ name: s.name, match: s.match, pattern: s.match, code: s.code, enabled: s.enabled !== false })))); } catch {}
  }
  PF.openScriptsManager = async () => {
    const A = PA();
    const root = modalRoot(); if (!root) return;
    const list = await A.invoke('scripts:list') || [];
    syncScriptsLocal(list);
    const rows = list.map((s) => `<div class="engine-row"><div class="er-name" style="flex:1">${esc(s.name || s.id)}<div class="small muted">${esc(s.match || '—')}${s.version ? ' · v' + esc(s.version) : ''}</div></div><label class="chk-inline"><input type="checkbox" data-sc-tog="${esc(s.id)}" ${s.enabled !== false ? 'checked' : ''}> ${esc(L('вкл', 'on'))}</label>${s.updateUrl ? `<button class="btn small-btn" data-sc-upd="${esc(s.id)}">${esc(L('Обновить', 'Update'))}</button>` : ''}<button class="btn small-btn" data-sc-del="${esc(s.id)}">${esc(L('Удалить', 'Delete'))}</button></div>`).join('');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card dup-modal"><div class="pa-head"><span class="modal-title">${esc(L('Пользовательские скрипты 2.0', 'User scripts 2.0'))}</span><button class="icon-btn small" data-scm="close">${svg('close', 16)}</button></div>
      <div class="set-hint">${esc(L('Скрипт выполняется только на сайтах, подходящих под шаблон (regex или часть URL в поле «Разрешённые сайты»). Обновление — с URL по кнопке.', 'A script runs only on sites matching the pattern (regex or URL substring in “Allowed sites”). Update from URL via the button.'))}</div>
      <div class="dup-list">${rows || `<div class="small muted">${esc(L('Скриптов нет', 'No scripts yet'))}</div>`}</div>
      <div class="modal-actions"><button class="btn primary" data-scm="add">${esc(L('Добавить скрипт', 'Add script'))}</button><button class="btn" data-scm="close2">${esc(L('Закрыть', 'Close'))}</button></div></div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-scm="close"]').addEventListener('click', close);
    root.querySelector('[data-scm="close2"]').addEventListener('click', close);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    root.querySelector('[data-scm="add"]').addEventListener('click', async () => {
      const res = await A.promptModal({ title: L('Новый скрипт', 'New script'), okLabel: L('Сохранить', 'Save'), fields: [{ name: 'name', label: L('Название', 'Name'), value: '' }, { name: 'match', label: L('Разрешённые сайты (regex/URL)', 'Allowed sites (regex/URL)'), value: '' }, { name: 'updateUrl', label: 'URL обновления', value: '' }, { name: 'code', label: L('Код JS', 'JS code'), value: '' }] });
      if (!res || !String(res.code || '').trim()) return;
      await A.invoke('scripts:save', { name: res.name || 'Script', match: res.match || '', updateUrl: res.updateUrl || '', code: res.code, enabled: true });
      PF.openScriptsManager();
    });
    root.querySelectorAll('[data-sc-tog]').forEach((cb) => cb.addEventListener('change', async () => {
      const s = list.find((x) => x.id === cb.dataset.scTog); if (!s) return;
      await A.invoke('scripts:save', Object.assign({}, s, { enabled: cb.checked }));
      const nl = await A.invoke('scripts:list'); syncScriptsLocal(nl);
    }));
    root.querySelectorAll('[data-sc-upd]').forEach((b) => b.addEventListener('click', async () => {
      const s = list.find((x) => x.id === b.dataset.scUpd); if (!s) return;
      const r = await A.invoke('scripts:fetch', { url: s.updateUrl });
      if (r && r.ok) { await A.invoke('scripts:save', Object.assign({}, s, { code: r.code })); A.toast(L('Скрипт обновлён', 'Script updated'), 'ok'); const nl = await A.invoke('scripts:list'); syncScriptsLocal(nl); PF.openScriptsManager(); }
      else A.toast((r && r.error) || L('Не удалось обновить', 'Update failed'), 'error');
    }));
    root.querySelectorAll('[data-sc-del]').forEach((b) => b.addEventListener('click', async () => {
      const nl = await A.invoke('scripts:delete', { id: b.dataset.scDel }); syncScriptsLocal(nl); PF.openScriptsManager();
    }));
  };

  // ---- дополнительные настройки: встраиваются в «Настройки → Приватность» ----
  PF.extraSettingsInnerHtml = (opts) => {
    const A = PA();
    const s = A.state.settings;
    const inline = !!(opts && opts.inline);
    const pr = s.privacy || {}; const cei = pr.clearOnExitItems || {}; const acc = s.accessibility || {};
    const apa = pr.aiPageAccess || {}; const ks = Object.keys(apa);
    const clipOpts = [[0, L('Выкл.', 'Off')], [15, '15 ' + L('сек', 's')], [30, '30 ' + L('сек', 's')], [60, '60 ' + L('сек', 's')]].map(([v, l]) => `<option value="${v}"${Number(pr.clipboardClearSec) === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const rateOpts = [0.75, 1, 1.25, 1.5, 2].map((v) => `<option value="${v}"${Number(acc.ttsRate) === v ? ' selected' : ''}>${v}×</option>`).join('');
    const fontOpts = [['serif', 'Serif'], ['sans', 'Sans'], ['dyslexic', L('Для дислексии', 'Dyslexia')]].map(([v, l]) => `<option value="${v}"${s.textOnlyFont === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const energyOpts = [['saver', L('Экономия', 'Saver')], ['balanced', L('Сбалансировано', 'Balanced')], ['performance', L('Производительность', 'Performance')]].map(([v, l]) => `<option value="${v}"${(s.energy || {}).profile === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const aiText = ks.length ? ks.map((k) => k + ' (' + apa[k] + ')').join(', ') : L('нет', 'none');
    const toSites = (s.textOnlySites || []).length ? (s.textOnlySites || []).join(', ') : L('нет', 'none');

    if (!inline) {
      const chk = (key, label) => `<label class="chk-inline"><input type="checkbox" data-xs="${key}"> ${esc(label)}</label>`;
      const ceiLabel = (k) => L({ history: 'История', cookies: 'Куки', cache: 'Кэш', downloads: 'Загрузки', clipboard: 'Буфер' }[k], { history: 'History', cookies: 'Cookies', cache: 'Cache', downloads: 'Downloads', clipboard: 'Clipboard' }[k]);
      return `<div class="xs-extra">
      <div class="xs-group">${esc(L('Защита данных и буфер', 'Data protection & clipboard'))}</div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Очищать буфер через', 'Clear clipboard after'))}</div><select class="select" data-xsel="privacy.clipboardClearSec">${clipOpts}</select></div>
      <div class="xs-checks">${chk('priv_clipTab', L('Очищать буфер при переключении вкладки', 'Clear clipboard on tab switch'))}${chk('priv_clearExit', L('Очищать данные при выходе', 'Clear data on exit'))}</div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Очищать при выходе', 'Clear on exit'))}</div><div class="xs-checks">${['history', 'cookies', 'cache', 'downloads', 'clipboard'].map((k) => `<label class="chk-inline"><input type="checkbox" data-cei="${k}" ${cei[k] ? 'checked' : ''}> ${esc(ceiLabel(k))}</label>`).join('')}</div></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Пресеты очистки', 'Cleanup presets'))}</div><div class="xs-checks"><button class="btn small-btn" data-cei-preset="clean">${esc(L('Пресет «Чистый выход»', 'Preset “Clean exit”'))}</button><button class="btn small-btn" data-cei-preset="private">${esc(L('Только приватные вкладки', 'Private tabs only'))}</button></div></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Доступ ИИ к сайтам', 'AI access by site'))}</div><div class="small muted" style="flex:1;text-align:right;word-break:break-word">${esc(aiText)}${ks.length ? ' <button class="btn tiny" data-xai-reset="1">' + esc(L('Сбросить', 'Reset')) + '</button>' : ''}</div></div>
      <div class="xs-group">${esc(L('Доступность', 'Accessibility'))}</div>
      <div class="xs-checks">${chk('acc_ttsUi', L('Озвучивать уведомления (TTS)', 'Speak notifications (TTS)'))}</div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Скорость речи', 'Speech rate'))}</div><select class="select" data-xsel="accessibility.ttsRate">${rateOpts}</select></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Голос (имя)', 'Voice (name)'))}</div><input class="input" style="width:170px" data-xin="accessibility.ttsVoice" value="${esc(acc.ttsVoice || '')}"></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Пресеты доступности', 'Accessibility presets'))}</div><div class="xs-checks"><button class="btn small-btn" data-a11y-preset="reading">${esc(L('Чтение', 'Reading'))}</button><button class="btn small-btn" data-a11y-preset="colorblind">${esc(L('Цветослепота', 'Color blindness'))}</button><button class="btn small-btn" data-a11y-preset="largeui">${esc(L('Крупный UI', 'Large UI'))}</button></div></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Шрифт «Только текст»', 'Text-only font'))}</div><select class="select" data-xsel="textOnlyFont">${fontOpts}</select></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Интерлиньяж', 'Line height'))}</div><input class="input num" type="number" step="0.1" min="1.3" max="2.4" data-xnum="textOnlyLineHeight" value="${Number(s.textOnlyLineHeight) || 1.7}"></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Сайты «Только текст»', 'Text-only sites'))}</div><div class="small muted" style="flex:1;text-align:right;word-break:break-word">${esc(toSites)}</div></div>
      <div class="xs-group">${esc(L('Производительность и интерфейс', 'Performance & interface'))}</div>
      <div class="xs-checks">${chk('ui_bottomToolbar', L('Нижняя панель инструментов', 'Bottom toolbar'))}${chk('ui_showWeather', L('Погода на стартовой (плашка в правом верхнем углу)', 'Weather on start page (top-right pill)'))}${chk('lim_enabled', L('Лимиты ресурсов на вкладку', 'Per-tab resource limits'))}</div>
      <div class="engine-row"><div class="er-name" style="flex:1">CPU %</div><input class="input num" type="number" min="10" max="100" data-xnum="tabLimits.cpuPct" value="${Number((s.tabLimits || {}).cpuPct) || 70}"></div>
      <div class="engine-row"><div class="er-name" style="flex:1">RAM МБ</div><input class="input num" type="number" min="100" max="8192" data-xnum="tabLimits.ramMb" value="${Number((s.tabLimits || {}).ramMb) || 700}"></div>
      <div class="engine-row"><div class="er-name" style="flex:1">${esc(L('Энергопрофиль', 'Energy profile'))}</div><select class="select" data-xsel="energy.profile">${energyOpts}</select></div>
    </div>`;
    }

    const row = (label, control, hint) => `<div class="set-row"><div class="set-label"><div class="t">${esc(label)}</div>${hint ? `<div class="set-hint">${esc(hint)}</div>` : ''}</div><div class="set-control">${control}</div></div>`;
    const swRow = (attr, key, on, label, hint) => `<div class="set-row"><div class="set-label"><div class="t">${esc(label)}</div>${hint ? `<div class="set-hint">${esc(hint)}</div>` : ''}</div><div class="set-control"><label class="switch"><input type="checkbox" ${attr}="${key}"${on ? ' checked' : ''}><span class="track"></span></label></div></div>`;
    const head = (title) => `<h2 class="sect-title" style="font-size:14px;margin-top:6px">${esc(title)}</h2>`;
    return `${head(L('Защита данных и буфер', 'Data protection & clipboard'))}
      <div class="sect-card">
        ${row(L('Очищать буфер через', 'Clear clipboard after'), `<select class="select" data-xsel="privacy.clipboardClearSec">${clipOpts}</select>`)}
        ${swRow('data-xs', 'priv_clipTab', pr.clipboardClearOnTab, L('Очищать буфер при переключении вкладки', 'Clear clipboard on tab switch'))}
        ${swRow('data-cei', 'history', cei.history, L('Очищать историю при выходе', 'Clear history on exit'))}
        ${swRow('data-cei', 'cookies', cei.cookies, L('Очищать куки при выходе', 'Clear cookies on exit'))}
        ${swRow('data-cei', 'cache', cei.cache, L('Очищать кэш при выходе', 'Clear cache on exit'))}
        ${swRow('data-cei', 'downloads', cei.downloads, L('Очищать список загрузок при выходе', 'Clear downloads on exit'))}
        ${swRow('data-cei', 'clipboard', cei.clipboard, L('Очищать буфер при выходе', 'Clear clipboard on exit'))}
        ${row(L('Пресеты очистки', 'Cleanup presets'), `<div class="xs-btns"><button class="btn small-btn" data-cei-preset="clean">${esc(L('Пресет «Чистый выход»', 'Preset “Clean exit”'))}</button><button class="btn small-btn" data-cei-preset="private">${esc(L('Только приватные вкладки', 'Private tabs only'))}</button></div>`)}
        ${row(L('Доступ ИИ к сайтам', 'AI access by site'), `<div class="xs-inline-val">${ks.length ? `<span class="small muted">${esc(aiText)}</span><button class="btn tiny" data-xai-reset="1">${esc(L('Сбросить', 'Reset'))}</button>` : `<span class="small muted">${esc(aiText)}</span>`}</div>`)}
      </div>
      ${head(L('Доступность', 'Accessibility'))}
      <div class="sect-card">
        ${swRow('data-xs', 'acc_ttsUi', acc.ttsUi, L('Озвучивать уведомления (TTS)', 'Speak notifications (TTS)'))}
        ${row(L('Скорость речи', 'Speech rate'), `<select class="select" data-xsel="accessibility.ttsRate">${rateOpts}</select>`)}
        ${row(L('Голос (имя)', 'Voice (name)'), `<input class="input" style="width:170px" data-xin="accessibility.ttsVoice" value="${esc(acc.ttsVoice || '')}">`)}
        ${row(L('Пресеты доступности', 'Accessibility presets'), `<div class="xs-btns"><button class="btn small-btn" data-a11y-preset="reading">${esc(L('Чтение', 'Reading'))}</button><button class="btn small-btn" data-a11y-preset="colorblind">${esc(L('Цветослепота', 'Color blindness'))}</button><button class="btn small-btn" data-a11y-preset="largeui">${esc(L('Крупный UI', 'Large UI'))}</button></div>`)}
        ${row(L('Шрифт «Только текст»', 'Text-only font'), `<select class="select" data-xsel="textOnlyFont">${fontOpts}</select>`)}
        ${row(L('Интерлиньяж', 'Line height'), `<input class="input num" type="number" step="0.1" min="1.3" max="2.4" data-xnum="textOnlyLineHeight" value="${Number(s.textOnlyLineHeight) || 1.7}">`)}
        ${row(L('Сайты «Только текст»', 'Text-only sites'), `<span class="small muted" style="max-width:320px;text-align:right;word-break:break-word">${esc(toSites)}</span>`)}
      </div>
      `;
  };

  // ---- группа «Производительность и интерфейс»: встроена в «Настройки → Энергосбережение» ----
  PF.perfSettingsInnerHtml = () => {
    const A = PA();
    const s = A.state.settings;
    const energyOpts = [['saver', L('Экономия', 'Saver')], ['balanced', L('Сбалансировано', 'Balanced')], ['performance', L('Производительность', 'Performance')]].map(([v, l]) => `<option value="${v}"${(s.energy || {}).profile === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const row = (label, control, hint) => `<div class="set-row"><div class="set-label"><div class="t">${esc(label)}</div>${hint ? `<div class="set-hint">${esc(hint)}</div>` : ''}</div><div class="set-control">${control}</div></div>`;
    const swRow = (attr, key, on, label, hint) => `<div class="set-row"><div class="set-label"><div class="t">${esc(label)}</div>${hint ? `<div class="set-hint">${esc(hint)}</div>` : ''}</div><div class="set-control"><label class="switch"><input type="checkbox" ${attr}="${key}"${on ? ' checked' : ''}><span class="track"></span></label></div></div>`;
    const head = (title) => `<h2 class="sect-title" style="font-size:14px;margin-top:6px">${esc(title)}</h2>`;
    return `${head(L('Производительность и интерфейс', 'Performance & interface'))}
      <div class="sect-card">
        ${swRow('data-xs', 'ui_bottomToolbar', s.ui && s.ui.bottomToolbar, L('Нижняя панель инструментов', 'Bottom toolbar'))}
        ${swRow('data-xs', 'ui_showWeather', !(s.startPage && s.startPage.showWeather === false), L('Погода на стартовой (плашка в правом верхнем углу)', 'Weather on start page (top-right pill)'))}
        ${swRow('data-xs', 'lim_enabled', s.tabLimits && s.tabLimits.enabled, L('Лимиты ресурсов на вкладку', 'Per-tab resource limits'))}
        ${row('CPU %', `<input class="input num" type="number" min="10" max="100" data-xnum="tabLimits.cpuPct" value="${Number((s.tabLimits || {}).cpuPct) || 70}">`)}
        ${row(L('RAM, МБ', 'RAM, MB'), `<input class="input num" type="number" min="100" max="8192" data-xnum="tabLimits.ramMb" value="${Number((s.tabLimits || {}).ramMb) || 700}">`)}
        ${row(L('Энергопрофиль', 'Energy profile'), `<select class="select" data-xsel="energy.profile">${energyOpts}</select>`)}
      </div>`;
  };

  PF.bindExtraSettings = (container, opts = {}) => {
    if (!container) return;
    const A = PA();
    const root = container;
    const close = typeof opts.close === 'function' ? opts.close : () => {};
    const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
    const s = A.state.settings; const pr = s.privacy || {}; const acc = s.accessibility || {};
    const setChk = (key, val) => { const el = root.querySelector(`[data-xs="${key}"]`); if (el) el.checked = !!val; };
    setChk('priv_clipTab', pr.clipboardClearOnTab); setChk('priv_clearExit', pr.clearOnExit);
    setChk('acc_ttsUi', acc.ttsUi); setChk('ui_bottomToolbar', s.ui && s.ui.bottomToolbar);
    setChk('ui_showWeather', !(s.startPage && s.startPage.showWeather === false));
    setChk('lim_enabled', s.tabLimits && s.tabLimits.enabled);
    root.querySelectorAll('[data-xs]').forEach((cb) => cb.addEventListener('change', async () => {
      const k = cb.dataset.xs;
      const patch = {};
      if (k === 'priv_clipTab') patch.privacy = { clipboardClearOnTab: cb.checked };
      else if (k === 'priv_clearExit') patch.privacy = { clearOnExit: cb.checked };
      else if (k === 'acc_ttsUi') patch.accessibility = { ttsUi: cb.checked };
      else if (k === 'ui_bottomToolbar') patch.ui = { bottomToolbar: cb.checked };
      else if (k === 'ui_showWeather') patch.startPage = { showWeather: cb.checked };
      else if (k === 'lim_enabled') patch.tabLimits = { enabled: cb.checked };
      if (Object.keys(patch).length) { try { await A.saveSettings(patch); } catch {} }
    }));
    root.querySelectorAll('[data-cei]').forEach((cb) => cb.addEventListener('change', async () => {
      const cur = Object.assign({ history: true, cookies: true, cache: true, downloads: false, clipboard: true }, (A.state.settings.privacy && A.state.settings.privacy.clearOnExitItems) || {});
      cur[cb.dataset.cei] = cb.checked;
      try { await A.saveSettings({ privacy: { clearOnExitItems: cur } }); } catch {}
    }));
    root.querySelectorAll('[data-cei-preset]').forEach((b) => b.addEventListener('click', async () => {
      const kind = b.dataset.ceiPreset;
      if (kind === 'clean') { await A.saveSettings({ privacy: { clearOnExit: true, clearOnExitItems: { history: true, cookies: true, cache: true, downloads: true, clipboard: true } } }); A.toast(L('Пресет «Чистый выход» применён', 'Clean exit preset applied'), 'ok'); }
      else { await A.saveSettings({ privacy: { clearOnExit: false } }); A.toast(L('Только приватные вкладки: очистка при выходе выключена', 'Private tabs only: clear on exit disabled'), 'ok'); }
      if (onChange) onChange();
    }));
    root.querySelectorAll('[data-a11y-preset]').forEach((b) => b.addEventListener('click', async () => { if (A.applyA11yPreset) { await A.applyA11yPreset(b.dataset.a11yPreset); close(); } }));
    const xr = root.querySelector('[data-xai-reset]'); if (xr) xr.addEventListener('click', async () => { await A.saveSettings({ privacy: { aiPageAccess: {} } }); if (onChange) onChange(); });
    root.querySelectorAll('[data-xsel]').forEach((sel) => sel.addEventListener('change', async () => {
      const p = sel.dataset.xsel; const val = p === 'energy.profile' ? sel.value : Number(sel.value);
      const patch = {};
      if (p === 'privacy.clipboardClearSec') patch.privacy = { clipboardClearSec: Number(val) };
      else if (p === 'accessibility.ttsRate') patch.accessibility = { ttsRate: Number(val) };
      else if (p === 'textOnlyFont') patch.textOnlyFont = sel.value;
      else if (p === 'energy.profile') patch.energy = { profile: sel.value, enabled: sel.value === 'saver' };
      try { await A.saveSettings(patch); } catch {}
    }));
    root.querySelectorAll('[data-xin]').forEach((inp) => inp.addEventListener('change', async () => {
      const p = inp.dataset.xin;
      if (p === 'accessibility.ttsVoice') await A.saveSettings({ accessibility: { ttsVoice: inp.value.trim() } });
    }));
    root.querySelectorAll('[data-xnum]').forEach((inp) => inp.addEventListener('change', async () => {
      const p = inp.dataset.xnum; const val = Number(inp.value);
      if (p === 'textOnlyLineHeight') await A.saveSettings({ textOnlyLineHeight: Math.min(2.4, Math.max(1.3, val || 1.7)) });
      else if (p === 'tabLimits.cpuPct') await A.saveSettings({ tabLimits: { cpuPct: val || 70 } });
      else if (p === 'tabLimits.ramMb') await A.saveSettings({ tabLimits: { ramMb: val || 700 } });
    }));
    root.querySelectorAll('[data-xopen]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.xopen; close();
      if (k === 'scripts' && PF.openScriptsManager) PF.openScriptsManager();
      else if (k === 'plugins' && PF.openPluginsManager) PF.openPluginsManager();
      else if (k === 'site' && PF.openSiteInfo) PF.openSiteInfo();
    }));
  };

  PF.openExtraSettings = () => {
    const root = modalRoot(); if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card dup-modal"><div class="pa-head"><span class="modal-title">${esc(L('Дополнительные настройки', 'Extra settings'))}</span><button class="icon-btn small" data-xs-cl="1">${svg('close', 16)}</button></div>
      ${PF.extraSettingsInnerHtml()}
      <div class="modal-actions"><button class="btn" data-xopen="scripts">${esc(L('Скрипты 2.0…', 'User scripts 2.0…'))}</button><button class="btn" data-xopen="plugins">${esc(L('Плагины…', 'Plugins…'))}</button><button class="btn" data-xopen="site">${esc(L('Что знает сайт', 'Site info'))}</button><button class="btn primary" data-xs-cl="2">${esc(L('Готово', 'Done'))}</button></div></div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelectorAll('[data-xs-cl]').forEach((b) => b.addEventListener('click', close));
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    PF.bindExtraSettings(root, { close, onChange: () => PF.openExtraSettings() });
  };

  window.PF2 = {
    init() {
      const A = PA();
      const st = A && A.state && A.state.settings;
      if (!st) return;
      if (st.firstRunDone !== false && !(st.welcome && st.welcome.noticeDismissed)) {
        setTimeout(showWelcome, 700);
      }
      setTimeout(checkUpdatesBanner, 2500);
      renderBottomToolbar();
      loadPlugins();
    },
    onSettings() { try { renderBottomToolbar(); } catch {} },
    showWelcome,
    checkUpdatesBanner,
    renderBottomToolbar,
    loadPlugins,
  };
})();
