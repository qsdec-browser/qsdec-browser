'use strict';
/* QSDEC Browser 1.5.0 — v17: пакет продуктивности.
   Загружается лениво через QSDECLazy; стили и фоновые таймеры поднимаются только при необходимости. */
(function () {
  const PA = () => window.PA || {};
  const inv = (ch, arg) => (window.qsdec && typeof window.qsdec.invoke === 'function' ? window.qsdec.invoke(ch, arg) : Promise.resolve({ ok: false, error: 'IPC недоступен' }));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const L = (ru, en) => { try { return (PA().state && PA().state.lang === 'en') ? en : ru; } catch { return ru; } };
  const toast = (m, k, ms) => { try { PA().toast(m, k || 'info', ms); } catch {} };
  const clone = (o) => JSON.parse(JSON.stringify(o));

  const STATE_KEY = 'qsdec.v17.state';
  const DEFAULT_FOCUS_SITES = ['youtube.com', 'tiktok.com', 'instagram.com', 'vk.com', 'ok.ru', 'x.com', 'twitch.tv', 'reddit.com'];
  const DEFAULT_STATE = () => ({
    version: 1,
    snoozed: [],
    focus: { blocked: DEFAULT_FOCUS_SITES.slice(), activeUntil: 0, startedAt: 0 },
    siteRules: {},
    translate: { target: 'ru', autoSites: [] },
  });

  function loadState() {
    const base = DEFAULT_STATE();
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return base;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return base;
      if (Array.isArray(obj.snoozed)) base.snoozed = obj.snoozed.filter((x) => x && typeof x.url === 'string' && Number(x.until) > 0).slice(0, 500);
      if (obj.focus && typeof obj.focus === 'object') {
        base.focus.blocked = Array.isArray(obj.focus.blocked) ? obj.focus.blocked.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean).slice(0, 300) : base.focus.blocked;
        base.focus.activeUntil = Number(obj.focus.activeUntil) || 0;
        base.focus.startedAt = Number(obj.focus.startedAt) || 0;
      }
      if (obj.siteRules && typeof obj.siteRules === 'object' && !Array.isArray(obj.siteRules)) base.siteRules = obj.siteRules;
      if (obj.translate && typeof obj.translate === 'object') {
        base.translate.target = /^[a-z]{2}$/.test(String(obj.translate.target || '')) ? obj.translate.target : 'ru';
        base.translate.autoSites = Array.isArray(obj.translate.autoSites) ? obj.translate.autoSites.map((x) => normalizeDomain(x)).filter(Boolean).slice(0, 200) : [];
      }
      return base;
    } catch { return base; }
  }
  function saveState(st) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(st || loadState())); } catch {}
  }
  function normalizeDomain(raw) {
    let s = String(raw == null ? '' : raw).trim().toLowerCase();
    if (!s) return '';
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split('/')[0].split('?')[0].split('#')[0].replace(/^www\./, '').replace(/^\*\./, '');
    try { return new URL('http://' + s).hostname.toLowerCase().replace(/^www\./, ''); } catch { return s.replace(/[^a-z0-9.-]/g, '').replace(/\.+$/, ''); }
  }
  function hostOf(raw) {
    try { const u = new URL(String(raw || '')); if (!/^https?:$/i.test(u.protocol)) return ''; return normalizeDomain(u.hostname); } catch { return ''; }
  }
  function hostMatches(host, patterns) {
    const h = normalizeDomain(host); if (!h) return false;
    return (Array.isArray(patterns) ? patterns : []).some((p) => { const d = normalizeDomain(p); return !!d && (h === d || h.endsWith('.' + d)); });
  }
  function fmtTime(ts) { try { return new Date(ts).toLocaleString(); } catch { return String(ts); } }
  function fmtRemain(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000)); const m = Math.floor(s / 60); const r = s % 60;
    if (m >= 60) return Math.floor(m / 60) + ' ч ' + (m % 60) + ' мин';
    return m + ' мин ' + String(r).padStart(2, '0') + ' с';
  }

  function ensureStyle() {
    if (document.getElementById('v17-style')) return;
    const st = document.createElement('style'); st.id = 'v17-style';
    st.textContent = `
.v17-modal .modal-card{width:min(780px,94vw);max-height:88vh;display:flex;flex-direction:column;overflow:hidden;background:var(--bg-elev,var(--surface,#171622));color:var(--text,#e8e6f2);border:1px solid var(--border,rgba(255,255,255,.14));border-radius:16px;box-shadow:0 24px 64px rgba(0,0,0,.45)}
.v17-modal.v17-wide .modal-card{width:min(1040px,96vw)}
.v17-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;border-bottom:1px solid var(--border,rgba(255,255,255,.12));flex:none}
.v17-title{font-size:16px;font-weight:700}
.v17-body{padding:14px 16px 16px;overflow:auto;flex:1;min-height:0}
.v17-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}
.v17-col{display:flex;flex-direction:column;gap:6px}
.v17-grow{flex:1;min-width:0}
.v17-muted{color:var(--muted,#94a3b8);font-size:12px;line-height:1.5}
.v17-card{border:1px solid var(--border,rgba(255,255,255,.12));background:var(--surface-2,rgba(255,255,255,.05));border-radius:12px;padding:12px;margin:10px 0}
.v17-list{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.v17-item{display:flex;align-items:center;gap:8px;justify-content:space-between;border:1px solid var(--border,rgba(255,255,255,.1));background:var(--surface-2,rgba(255,255,255,.04));border-radius:10px;padding:8px 10px}
.v17-item-main{min-width:0;flex:1}
.v17-item-title{font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v17-item-sub{font-size:11px;color:var(--muted,#94a3b8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v17-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted,#94a3b8);min-width:0}
.v17-field .input,.v17-field .select,.v17-field textarea{color:var(--text,#e8e6f2)}
.v17-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
.v17-grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.v17-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,.15));background:var(--surface-2,rgba(255,255,255,.05));font-size:12px}
.v17-chip.ok{border-color:rgba(34,197,94,.5);color:#22c55e}
.v17-chip.warn{border-color:rgba(245,158,11,.55);color:#f59e0b}
.v17-chip.bad{border-color:rgba(239,68,68,.55);color:#ef4444}
.v17-dot{width:9px;height:9px;border-radius:50%;display:inline-block;flex:none}
.v17-textarea{width:100%;min-height:86px;resize:vertical;font:12px/1.5 Consolas,monospace}
.v17-btn-row{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:10px}
.v17-table{width:100%;border-collapse:collapse;font-size:12px}
.v17-table th,.v17-table td{padding:7px 8px;border-bottom:1px solid var(--border,rgba(255,255,255,.1));text-align:left;vertical-align:middle}
.v17-table th{color:var(--muted,#94a3b8);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.04em}
.v17-table tr:hover td{background:var(--surface-2,rgba(255,255,255,.04))}
.v17-url{max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted,#94a3b8)}
.v17-bar{height:6px;border-radius:999px;background:var(--surface-2,rgba(255,255,255,.1));overflow:hidden;margin:6px 0}
.v17-bar > i{display:block;height:100%;background:linear-gradient(90deg,#8b5cf6,#22d3ee)}
.v17-check{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text,#e8e6f2)}
.v17-big{font-size:22px;font-weight:700;line-height:1.2}
.v17-focus-overlay{position:absolute;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--bg,#0f0e17);color:var(--text,#e8e6f2);overflow:auto}
.v17-focus-overlay.hidden{display:none}
.v17-focus-card{max-width:520px;width:100%;text-align:center;border:1px solid var(--border,rgba(255,255,255,.15));background:var(--surface,#1a1824);border-radius:18px;padding:26px 24px;box-shadow:0 24px 60px rgba(0,0,0,.35)}
.v17-focus-ico{width:54px;height:54px;margin:0 auto 12px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:24px;color:#fff;background:linear-gradient(135deg,#8b5cf6,#22d3ee)}
.v17-focus-card h3{margin:0 0 8px;font-size:20px}
.v17-focus-host{font-weight:700;word-break:break-all;margin:8px 0}
.v17-shot-overlay{position:fixed;inset:0;z-index:1400;background:rgba(6,6,12,.78);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:14px}
.v17-shot-card{width:min(1200px,97vw);max-height:95vh;display:flex;flex-direction:column;overflow:hidden;background:var(--bg-elev,var(--surface,#171622));color:var(--text,#e8e6f2);border:1px solid var(--border,rgba(255,255,255,.16));border-radius:16px;box-shadow:0 28px 80px rgba(0,0,0,.55)}
.v17-shot-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid var(--border,rgba(255,255,255,.1));flex:none}
.v17-shot-stage{overflow:auto;padding:12px;display:flex;justify-content:center;align-items:flex-start;background:var(--surface-2,rgba(255,255,255,.04));flex:1;min-height:0}
.v17-shot-stage canvas{max-width:100%;max-height:66vh;border-radius:8px;background:#000;box-shadow:0 10px 30px rgba(0,0,0,.35);cursor:crosshair;touch-action:none}
.v17-shot-tools .btn.active{border-color:var(--accent,#8b5cf6);box-shadow:0 0 0 1px var(--accent,#8b5cf6) inset}
.v17-shot-text{width:130px}
.v17-pill{font-size:11px;padding:2px 7px;border-radius:999px;background:var(--surface-2,rgba(255,255,255,.08));color:var(--muted,#94a3b8)}
@media (max-width:620px){.v17-modal .modal-card,.v17-modal.v17-wide .modal-card{width:98vw;max-height:94vh}.v17-body{padding:10px 12px 12px}.v17-url{max-width:140px}}
`;
    document.head.appendChild(st);
  }

  function modal(title, html, opts = {}) {
    ensureStyle();
    const root = document.getElementById('modal-root') || document.body;
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop v17-modal' + (opts.wide ? ' v17-wide' : '');
    wrap.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true"><div class="v17-head"><div class="v17-title">' + esc(title) + '</div><button class="icon-btn small" type="button" data-v17-close aria-label="' + esc(L('Закрыть', 'Close')) + '">✕</button></div><div class="v17-body">' + html + '</div></div>';
    root.appendChild(wrap);
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      document.removeEventListener('keydown', onKey, true);
      try { if (opts.onClose) opts.onClose(); } catch {}
      try { wrap.remove(); } catch {}
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    wrap.querySelector('[data-v17-close]').addEventListener('click', close);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    return { el: wrap, body: wrap.querySelector('.v17-body'), close, isOpen: () => !closed && document.body.contains(wrap) };
  }
  function activeWeb() { try { return PA().activeWebTab ? PA().activeWebTab() : null; } catch { return null; } }
  function wcIdOf(t) { try { return t.wcId || (t.webview && t.webview.getWebContentsId && t.webview.getWebContentsId()) || null; } catch { return null; } }

  // =====================================================================
  // 1. Перевод страниц (лениво, с кэшем и возвратом оригинала)
  // =====================================================================
  const trCache = new Map();
  function cacheSet(key, val) {
    if (trCache.size > 2500) trCache.delete(trCache.keys().next().value);
    trCache.set(key, val);
  }
  function updateTranslateButton(active) {
    const b = document.getElementById('btn-translate'); if (!b) return;
    b.classList.toggle('active', !!active);
    b.title = active ? L('Показать оригинал', 'Show original') : L('Перевести страницу', 'Translate page');
  }
  async function pageTranslated(tab) {
    if (!tab || !tab.webview) return false;
    try { return !!(await tab.webview.executeJavaScript('!!(window.__qsdecV17TrState && window.__qsdecV17TrState.translated)', true)); } catch { return false; }
  }
  async function refreshTranslateButton(tab) {
    const b = document.getElementById('btn-translate'); if (!b) return;
    if (!tab || !tab.webview) { b.classList.remove('active'); b.disabled = true; return; }
    b.disabled = false;
    const on = await pageTranslated(tab);
    const cur = PA().activeTab ? PA().activeTab() : null;
    if (cur && cur.id === tab.id) updateTranslateButton(on);
  }
  async function restoreTab(tab) {
    if (!tab || !tab.webview) return 0;
    let n = 0;
    try {
      n = await tab.webview.executeJavaScript("(() => { try { const arr = window.__qsdecV17TrNodes || []; let c = 0; arr.forEach((it) => { if (it.node && it.node.isConnected) { it.node.nodeValue = it.lead + it.text + it.trail; c++; } }); window.__qsdecV17TrState = null; window.__qsdecV17TrNodes = null; window.__qsdecV17TrPending = false; return c; } catch (e) { return 0; } })()", true);
    } catch {}
    n = Number(n) || 0;
    if (PA().activeTab && PA().activeTab() && PA().activeTab().id === tab.id) updateTranslateButton(false);
    toast(L('Оригинал восстановлен', 'Original restored') + (n ? ' (' + n + ')' : ''), 'ok');
    return n;
  }
  async function translateTab(tab, opts = {}) {
    const A = PA();
    if (!tab || !tab.webview) { toast(L('Откройте веб-страницу', 'Open a web page')); return null; }
    if (await pageTranslated(tab)) { return restoreTab(tab); }
    const st = loadState();
    let target = String(opts.target || st.translate.target || ((A.state && A.state.lang === 'en') ? 'en' : 'ru')).toLowerCase();
    if (!/^[a-z]{2}$/.test(target)) target = 'ru';
    if (A.state && A.state.isPrivate && !opts.allowPrivate) {
      toast(L('В приватном окне перевод страницы отключён, чтобы не отправлять текст во внешний сервис', 'Page translation is disabled in private windows to avoid sending text to an external service'), 'warn', 4500);
      return null;
    }
    let ex;
    try {
      ex = await tab.webview.executeJavaScript("(() => { try { if (window.__qsdecV17TrState && window.__qsdecV17TrState.translated) return { translated: true }; if (window.__qsdecV17TrPending) return { pending: true }; const w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT); const arr = []; let n, total = 0; while ((n = w.nextNode()) && arr.length < 400) { const p = n.parentElement; if (!p) continue; if (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|SVG|OPTION|SELECT)$/.test(p.tagName)) continue; if (p.isContentEditable) continue; const raw = n.nodeValue || ''; const text = raw.trim(); if (text.length < 2 || !/[A-Za-z\\u0400-\\u04FF]/.test(text)) continue; if (total + text.length > 30000) break; const lead = (raw.match(/^\\s*/) || [''])[0]; const trail = (raw.match(/\\s*$/) || [''])[0]; arr.push({ node: n, lead, trail, text }); total += text.length; } window.__qsdecV17TrNodes = arr; window.__qsdecV17TrPending = true; return { translated: false, pending: false, lang: String((document.documentElement && document.documentElement.lang) || '').toLowerCase().slice(0, 2), texts: arr.map((x) => x.text) }; } catch (e) { return { error: String((e && e.message) || e) }; } })()", true);
    } catch (e) { toast(L('Не удалось прочитать текст страницы', 'Failed to read page text') + ': ' + String((e && e.message) || e), 'error'); return null; }
    if (ex && ex.translated) { toast(L('Страница уже переведена', 'Page already translated')); return null; }
    if (ex && ex.pending) { toast(L('Перевод уже выполняется', 'Translation is already in progress')); return null; }
    if (!ex || ex.error) { toast(L('Ошибка чтения страницы', 'Page read failed') + (ex && ex.error ? ': ' + ex.error : ''), 'error'); return null; }
    const texts = Array.isArray(ex.texts) ? ex.texts : [];
    if (!texts.length) { toast(L('На странице не найден текст для перевода', 'No text to translate on this page')); return null; }
    if (!opts.forceTarget && ex.lang && ex.lang === target) target = target === 'ru' ? 'en' : 'ru';
    const results = new Array(texts.length);
    const missing = []; const missingIdx = [];
    texts.forEach((t, i) => { const key = target + '\u0000' + t; if (trCache.has(key)) results[i] = trCache.get(key); else { missing.push(t); missingIdx.push(i); } });
    if (!opts.silent) toast(L('Перевод страницы…', 'Translating page…'));
    try {
      if (missing.length) {
        const tr = await inv('translate:texts', { texts: missing, target });
        if (!Array.isArray(tr)) throw new Error(L('Сервис перевода вернул пустой ответ', 'Translation service returned an empty response'));
        tr.forEach((v, k) => { const s = String(v == null ? '' : v); results[missingIdx[k]] = s; cacheSet(target + '\u0000' + missing[k], s); });
      }
    } catch (e) {
      try { await tab.webview.executeJavaScript('window.__qsdecV17TrPending = false', true); } catch {}
      toast(L('Ошибка перевода', 'Translation failed') + ': ' + String((e && e.message) || e), 'error');
      return null;
    }
    let applied = 0;
    try {
      applied = Number(await tab.webview.executeJavaScript("(() => { try { const arr = window.__qsdecV17TrNodes || []; const vals = " + JSON.stringify(results) + "; let c = 0; arr.forEach((it, i) => { if (it.node && it.node.isConnected && typeof vals[i] === 'string') { it.node.nodeValue = it.lead + vals[i] + it.trail; c++; } }); window.__qsdecV17TrState = { translated: true, target: " + JSON.stringify(target) + ", count: c }; window.__qsdecV17TrPending = false; return c; } catch (e) { window.__qsdecV17TrPending = false; return 0; } })()", true)) || 0;
    } catch {}
    if (PA().activeTab && PA().activeTab() && PA().activeTab().id === tab.id) updateTranslateButton(applied > 0);
    if (!opts.silent || applied) toast(L('Переведено фрагментов: ', 'Translated fragments: ') + applied + L('. Нажмите кнопку перевода ещё раз, чтобы вернуть оригинал.', '. Press translate again to restore the original.'), 'ok', 4500);
    return { applied, target };
  }
  async function toggleTranslateActive() {
    const tab = activeWeb();
    if (!tab || !tab.webview) { toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    if (await pageTranslated(tab)) await restoreTab(tab);
    else await translateTab(tab, { target: loadState().translate.target });
  }
  function openTranslatePanel() {
    const tab = activeWeb();
    const st = loadState();
    const host = tab ? hostOf(tab.url) : '';
    const target = st.translate.target || ((PA().state && PA().state.lang === 'en') ? 'en' : 'ru');
    const langs = [['ru', 'Русский'], ['en', 'English'], ['de', 'Deutsch'], ['fr', 'Français'], ['es', 'Español'], ['zh', '中文'], ['tr', 'Türkçe'], ['uk', 'Українська']];
    const autoOn = !!host && st.translate.autoSites.includes(host);
    const body = '<div class="v17-row"><span class="v17-pill">' + esc(host || L('нет активной веб-вкладки', 'no active web tab')) + '</span></div>'
      + '<div class="v17-grid2"><label class="v17-field">' + esc(L('Язык перевода', 'Translate to')) + '<select class="select" id="v17-tr-target">' + langs.map(([v, n]) => '<option value="' + v + '"' + (v === target ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>'
      + '<label class="v17-field">' + esc(L('Автоперевод сайта', 'Auto-translate site')) + '<span class="v17-check"><input type="checkbox" id="v17-tr-auto"' + (autoOn ? ' checked' : '') + (host ? '' : ' disabled') + '> ' + esc(L('Переводить этот сайт автоматически', 'Translate this site automatically')) + '</span></label></div>'
      + '<div class="v17-card"><div class="v17-muted">' + esc(L('Кнопка в панели инструментов переводит страницу одним нажатием; повторное нажатие возвращает оригинал. Текст страницы отправляется во внешний сервис перевода Google. В приватных окнах перевод отключён.', 'The toolbar button translates the page in one click; press again to restore the original. Page text is sent to Google Translate. Disabled in private windows.')) + '</div></div>'
      + '<div class="v17-btn-row"><button class="btn" id="v17-tr-restore" type="button">' + esc(L('Показать оригинал', 'Show original')) + '</button><button class="btn" id="v17-tr-open" type="button">' + esc(L('Открыть перевод страницы', 'Translate page in toolbar')) + '</button><button class="btn primary" id="v17-tr-go" type="button">' + esc(L('Перевести страницу', 'Translate page')) + '</button></div>';
    const m = modal(L('Перевод страниц', 'Page translation'), body);
    const targetEl = q('#v17-tr-target', m.el), autoEl = q('#v17-tr-auto', m.el);
    const saveCfg = () => { const s = loadState(); s.translate.target = targetEl.value; saveState(s); };
    targetEl.addEventListener('change', saveCfg);
    if (autoEl) autoEl.addEventListener('change', () => {
      if (!host) return;
      const s = loadState(); const set = new Set(s.translate.autoSites || []);
      if (autoEl.checked) set.add(host); else set.delete(host);
      s.translate.autoSites = Array.from(set); saveState(s);
      toast(autoEl.checked ? L('Сайт добавлен в автоперевод', 'Site added to auto-translate') : L('Автоперевод сайта выключен', 'Site auto-translate disabled'), 'ok');
    });
    q('#v17-tr-go', m.el).addEventListener('click', async () => {
      if (!tab) { toast(L('Откройте веб-страницу', 'Open a web page')); return; }
      saveCfg(); m.close(); await translateTab(tab, { target: targetEl.value, forceTarget: true });
    });
    q('#v17-tr-restore', m.el).addEventListener('click', async () => { if (!tab) return; m.close(); await restoreTab(tab); });
    q('#v17-tr-open', m.el).addEventListener('click', async () => { if (!tab) return; saveCfg(); m.close(); await toggleTranslateActive(); });
  }

  // =====================================================================
  // 2. Отложенные вкладки
  // =====================================================================
  let snoozeTimer = null;
  let snoozePanelRefresh = null;
  function scheduleSnoozeTimer() {
    try { if (snoozeTimer) { clearTimeout(snoozeTimer); snoozeTimer = null; } } catch {}
    const st = loadState();
    if (!st.snoozed.length) return;
    const next = Math.min.apply(null, st.snoozed.map((x) => Number(x.until) || 0));
    const delay = Math.max(1000, Math.min(next - Date.now(), 2147483647));
    snoozeTimer = setTimeout(() => { checkSnoozed(); scheduleSnoozeTimer(); }, delay);
  }
  function notifySnoozed(it) {
    const title = it.title || it.url || L('Вкладка', 'Tab');
    toast(L('Отложенная вкладка: ', 'Snoozed tab: ') + title, 'ok', 6000);
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('QSDEC Browser', { body: L('Пора открыть: ', 'Time to open: ') + title });
      }
    } catch {}
  }
  function checkSnoozed() {
    const st = loadState();
    if (!st.snoozed.length) return;
    const now = Date.now();
    const due = st.snoozed.filter((x) => Number(x.until) <= now);
    if (!due.length) return;
    st.snoozed = st.snoozed.filter((x) => Number(x.until) > now);
    saveState(st);
    for (const it of due) {
      try { if (PA().openUrlNewTab) PA().openUrlNewTab(it.url, { activate: false }); } catch {}
      notifySnoozed(it);
    }
    try { if (snoozePanelRefresh) snoozePanelRefresh(); } catch {}
  }
  function snoozeTab(tab, untilTs) {
    if (!tab || tab.isInternal || !/^https?:/i.test(tab.url || '')) { toast(L('Отложить можно только веб-страницу', 'Only web pages can be snoozed')); return null; }
    const until = Number(untilTs) > Date.now() ? Number(untilTs) : Date.now() + 15 * 60000;
    const st = loadState();
    const item = { id: 'sn' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), url: tab.url, title: tab.title || tab.url, favicon: tab.favicon || null, until, createdAt: Date.now() };
    st.snoozed.push(item);
    saveState(st);
    try { if (PA().closeTab) PA().closeTab(tab.id); } catch {}
    scheduleSnoozeTimer();
    try { if (snoozePanelRefresh) snoozePanelRefresh(); } catch {}
    toast(L('Вкладка отложена до ', 'Tab snoozed until ') + fmtTime(until), 'ok', 4500);
    return item;
  }
  function openSnoozedPanel() {
    const body = '<div class="v17-card"><div class="v17-row"><span class="v17-grow"><b>' + esc(L('Отложить текущую вкладку', 'Snooze current tab')) + '</b><div class="v17-muted">' + esc(L('Вкладка закроется и не будет занимать память, а в назначенное время откроется снова.', 'The tab closes to save memory and reopens at the chosen time.')) + '</div></span></div>'
      + '<div class="v17-row"><select class="select" id="v17-sn-min"><option value="15">' + esc(L('Через 15 минут', 'In 15 minutes')) + '</option><option value="30">' + esc(L('Через 30 минут', 'In 30 minutes')) + '</option><option value="60">' + esc(L('Через 1 час', 'In 1 hour')) + '</option><option value="180">' + esc(L('Через 3 часа', 'In 3 hours')) + '</option></select><button class="btn primary" id="v17-sn-add" type="button">' + esc(L('Отложить', 'Snooze')) + '</button><span class="v17-grow"></span><button class="btn" id="v17-sn-notify" type="button">' + esc(L('Разрешить уведомления', 'Allow notifications')) + '</button></div></div>'
      + '<div id="v17-sn-list" class="v17-list"></div>';
    const m = modal(L('Отложенные вкладки', 'Snoozed tabs'), body, { wide: true, onClose: () => { snoozePanelRefresh = null; } });
    const listEl = q('#v17-sn-list', m.el);
    const notifyBtn = q('#v17-sn-notify', m.el);
    if (!('Notification' in window) || Notification.permission === 'granted') notifyBtn.classList.add('hidden');
    notifyBtn.addEventListener('click', async () => { try { await Notification.requestPermission(); } catch {} notifyBtn.classList.add('hidden'); });
    const paint = () => {
      if (!m.isOpen()) return;
      const st = loadState();
      const list = st.snoozed.slice().sort((a, b) => a.until - b.until);
      listEl.innerHTML = list.length ? list.map((it, i) => '<div class="v17-item"><div class="v17-item-main"><div class="v17-item-title">' + esc(it.title || it.url || L('Вкладка', 'Tab')) + '</div><div class="v17-item-sub">' + esc(it.url || '') + '</div><div class="v17-item-sub">' + esc(L('Откроется: ', 'Reopens: ')) + esc(fmtTime(it.until)) + ' · ' + esc(L('осталось ', 'in ')) + esc(fmtRemain(it.until - Date.now())) + '</div></div><button class="btn small-btn primary" data-sn-open="' + i + '" type="button">' + esc(L('Открыть сейчас', 'Open now')) + '</button><button class="btn small-btn" data-sn-del="' + i + '" type="button">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="v17-muted">' + esc(L('Отложенных вкладок пока нет. Отложите вкладку из её контекстного меню или кнопкой выше.', 'No snoozed tabs yet. Snooze a tab from its context menu or the button above.')) + '</div>';
    };
    snoozePanelRefresh = paint;
    paint();
    q('#v17-sn-add', m.el).addEventListener('click', () => {
      const tab = activeWeb(); if (!tab) { toast(L('Откройте веб-страницу', 'Open a web page')); return; }
      const mins = Number(q('#v17-sn-min', m.el).value) || 15;
      snoozeTab(tab, Date.now() + mins * 60000);
      paint();
    });
    listEl.addEventListener('click', (e) => {
      const op = e.target.closest('[data-sn-open]'); const del = e.target.closest('[data-sn-del]');
      if (!op && !del) return;
      const st = loadState();
      const list = st.snoozed.slice().sort((a, b) => a.until - b.until);
      const idx = Number(op ? op.dataset.snOpen : del.dataset.snDel);
      const it = list[idx]; if (!it) return;
      st.snoozed = st.snoozed.filter((x) => x.id !== it.id); saveState(st);
      if (op) { m.close(); try { PA().openUrlNewTab(it.url, { activate: true }); } catch {} }
      else paint();
    });
  }

  // =====================================================================
  // 3. Сессии и группы вкладок
  // =====================================================================
  function collectCurrentTabs() {
    const A = PA(); const s = A.state || {};
    return (s.tabs || []).map((t) => ({ internal: !!t.isInternal, route: t.route || null, url: t.isInternal ? '' : (t.url || ''), title: t.title || t.url || t.route || '', pinned: !!t.pinned, groupId: t.groupId || null }));
  }
  function openSession(ws) {
    if (!ws) return;
    const A = PA(); if (!A.openWorkspace) return;
    const list = Array.isArray(ws.tabs) ? ws.tabs : [];
    A.openWorkspace(ws.id);
    try {
      const tabs = (A.state.tabs || []).slice();
      for (let i = 0; i < tabs.length && i < list.length; i++) {
        const tb = tabs[i], it = list[i]; if (!tb || !it) continue;
        if (it.groupId) tb.groupId = it.groupId;
        if (typeof it.pinned === 'boolean') tb.pinned = !!it.pinned;
      }
      if (A.renderTabs) A.renderTabs();
    } catch {}
  }
  function openSessionsPanel() {
    const body = '<div class="v17-card"><div class="v17-row"><input class="input v17-grow" id="v17-sess-name" placeholder="' + esc(L('Название сессии, например «Работа» или «Учёба»', 'Session name, e.g. Work or Study')) + '"><button class="btn primary" id="v17-sess-save" type="button">' + esc(L('Сохранить текущие вкладки', 'Save current tabs')) + '</button></div><div class="v17-muted">' + esc(L('Сохраняет открытые вкладки, закрепление и группы. Потом сессию можно открыть одной кнопкой.', 'Saves open tabs, pinned state and tab groups. Reopen later with one click.')) + '</div></div>'
      + '<div class="v17-card"><b>' + esc(L('Группы вкладок', 'Tab groups')) + '</b><div id="v17-sess-groups" class="v17-list"></div></div>'
      + '<div class="v17-card"><b>' + esc(L('Сохранённые сессии', 'Saved sessions')) + '</b><div id="v17-sess-list" class="v17-list"></div></div>';
    const m = modal(L('Сессии и группы вкладок', 'Sessions & tab groups'), body, { wide: true });
    const groupsEl = q('#v17-sess-groups', m.el);
    const listEl = q('#v17-sess-list', m.el);
    async function paint() {
      if (!m.isOpen()) return;
      const A = PA();
      try { A.state.workspaces = await inv('workspaces:list'); } catch {}
      const wsList = Array.isArray(A.state.workspaces) ? A.state.workspaces : [];
      const groups = Array.isArray(A.state.groups) ? A.state.groups : [];
      const tabs = A.state.tabs || [];
      groupsEl.innerHTML = groups.length ? groups.map((g) => { const cnt = tabs.filter((t) => t.groupId === g.id).length; return '<div class="v17-item"><div class="v17-item-main"><div class="v17-item-title"><span class="v17-dot" style="background:' + esc(g.color || '#8b5cf6') + '"></span> ' + esc(g.name || L('Группа', 'Group')) + '</div><div class="v17-item-sub">' + esc(L('вкладок в группе: ', 'tabs in group: ')) + cnt + '</div></div><button class="btn small-btn" data-grp-open="' + esc(g.id) + '" type="button">' + esc(L('Показать', 'Show')) + '</button></div>'; }).join('') : '<div class="v17-muted">' + esc(L('Групп пока нет. Создайте группу в контекстном меню вкладки.', 'No groups yet. Create one from the tab context menu.')) + '</div>';
      listEl.innerHTML = wsList.length ? wsList.map((w) => '<div class="v17-item"><div class="v17-item-main"><div class="v17-item-title">' + esc(w.name || L('Сессия', 'Session')) + '</div><div class="v17-item-sub">' + esc((Array.isArray(w.tabs) ? w.tabs.length : 0) + ' ' + L('вкладок', 'tabs')) + (Array.isArray(w.groups) && w.groups.length ? ' · ' + w.groups.length + ' ' + L('групп', 'groups') : '') + '</div></div><button class="btn small-btn primary" data-ws-open="' + esc(w.id) + '" type="button">' + esc(L('Открыть', 'Open')) + '</button><button class="btn small-btn danger" data-ws-del="' + esc(w.id) + '" type="button">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="v17-muted">' + esc(L('Сохранённых сессий пока нет. Откройте нужные вкладки и нажмите «Сохранить текущие вкладки».', 'No saved sessions yet. Open the tabs you need and click Save current tabs.')) + '</div>';
    }
    q('#v17-sess-save', m.el).addEventListener('click', async () => {
      const A = PA();
      const nameEl = q('#v17-sess-name', m.el);
      const name = (nameEl.value || '').trim() || (L('Сессия ', 'Session ') + new Date().toLocaleString());
      const tabs = collectCurrentTabs();
      if (!tabs.length) { toast(L('Нет вкладок для сохранения', 'No tabs to save')); return; }
      try {
        await inv('workspaces:save', { name, tabs, netProfile: 'shared', groups: (A.state.groups || []).slice() });
        nameEl.value = '';
        toast(L('Сессия сохранена', 'Session saved'), 'ok');
        await paint();
      } catch (e) { toast(L('Не удалось сохранить сессию', 'Failed to save session') + ': ' + String((e && e.message) || e), 'error'); }
    });
    listEl.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-ws-open]'); const d = e.target.closest('[data-ws-del]');
      if (!o && !d) return;
      const A = PA(); const list = Array.isArray(A.state.workspaces) ? A.state.workspaces : [];
      if (o) { const ws = list.find((x) => String(x.id) === String(o.dataset.wsOpen)); if (!ws) return; m.close(); openSession(ws); return; }
      if (d) {
        try { A.state.workspaces = await inv('workspaces:delete', { id: d.dataset.wsDel }); } catch {}
        paint();
      }
    });
    groupsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-grp-open]'); if (!b) return;
      const A = PA(); const tab = (A.state.tabs || []).find((t) => t.groupId === b.dataset.grpOpen);
      if (tab) { try { A.selectTab(tab.id); m.close(); } catch {} } else toast(L('В группе нет открытых вкладок', 'No open tabs in this group'));
    });
    paint();
  }

  // =====================================================================
  // 4. Фокус-блокировка отвлекающих сайтов
  // =====================================================================
  let focusEndTimer = null;
  let focusOverlayInterval = null;
  let focusPanelUpdate = null;
  function shouldBlockUrl(rawUrl) {
    if (!rawUrl || !/^https?:/i.test(String(rawUrl))) return false;
    const st = loadState();
    if (!(st.focus.activeUntil > Date.now())) return false;
    const host = hostOf(rawUrl); if (!host) return false;
    return hostMatches(host, st.focus.blocked);
  }
  function ensureFocusOverlay() {
    let ov = document.getElementById('v17-focus-overlay');
    if (ov) return ov;
    const vp = document.getElementById('viewport'); if (!vp) return null;
    try { if (getComputedStyle(vp).position === 'static') vp.style.position = 'relative'; } catch {}
    ov = document.createElement('div'); ov.id = 'v17-focus-overlay'; ov.className = 'v17-focus-overlay hidden';
    ov.innerHTML = '<div class="v17-focus-card"><div class="v17-focus-ico">!</div><h3>' + esc(L('Сайт заблокирован на время фокуса', 'Site blocked during focus')) + '</h3><div class="v17-muted">' + esc(L('Сейчас действует режим без отвлечений.', 'Focus mode is active right now.')) + '</div><div class="v17-focus-host" data-v17-host></div><div class="v17-muted">' + esc(L('До конца сессии: ', 'Time remaining: ')) + '<b data-v17-remaining></b></div><div class="v17-row" style="justify-content:center;margin-top:16px"><button class="btn primary" type="button" data-v17-focus="home">' + esc(L('На стартовую', 'Go home')) + '</button><button class="btn" type="button" data-v17-focus="close">' + esc(L('Закрыть вкладку', 'Close tab')) + '</button><button class="btn danger" type="button" data-v17-focus="stop">' + esc(L('Завершить фокус', 'End focus')) + '</button></div></div>';
    vp.appendChild(ov);
    ov.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v17-focus]'); if (!b) return;
      const tabId = ov.dataset.tabId || '';
      if (b.dataset.v17Focus === 'close') { hideFocusBlocked(); if (tabId && PA().closeTab) PA().closeTab(tabId); }
      else if (b.dataset.v17Focus === 'home') { if (PA().openInternal) PA().openInternal('newtab'); if (tabId && PA().closeTab) PA().closeTab(tabId); hideFocusBlocked(); }
      else if (b.dataset.v17Focus === 'stop') endFocus(true);
    });
    return ov;
  }
  function updateFocusOverlayTime() {
    const ov = document.getElementById('v17-focus-overlay'); if (!ov || ov.classList.contains('hidden')) return;
    const st = loadState(); const rem = st.focus.activeUntil - Date.now();
    if (!(rem > 0)) { endFocus(true); return; }
    const el = ov.querySelector('[data-v17-remaining]'); if (el) el.textContent = fmtRemain(rem);
  }
  function showFocusBlocked(tab, url) {
    const ov = ensureFocusOverlay(); if (!ov) return;
    ov.dataset.tabId = tab && tab.id ? tab.id : '';
    const hostEl = ov.querySelector('[data-v17-host]'); if (hostEl) hostEl.textContent = hostOf(url) || String(url || '');
    updateFocusOverlayTime();
    ov.classList.remove('hidden');
    if (!focusOverlayInterval) focusOverlayInterval = setInterval(updateFocusOverlayTime, 1000);
  }
  function hideFocusBlocked() {
    const ov = document.getElementById('v17-focus-overlay'); if (ov) ov.classList.add('hidden');
    if (focusOverlayInterval) { clearInterval(focusOverlayInterval); focusOverlayInterval = null; }
  }
  function endFocus(notify) {
    const st = loadState();
    const wasActive = st.focus.activeUntil > Date.now();
    st.focus.activeUntil = 0; st.focus.startedAt = 0; saveState(st);
    if (focusEndTimer) { clearTimeout(focusEndTimer); focusEndTimer = null; }
    try { for (const tb of ((PA().state && PA().state.tabs) || [])) delete tb._v17BlockedUrl; } catch {}
    hideFocusBlocked();
    if (notify && wasActive) toast(L('Фокус-режим завершён', 'Focus session finished'), 'ok', 4500);
    try { if (focusPanelUpdate) focusPanelUpdate(); } catch {}
  }
  function scheduleFocusTimer() {
    if (focusEndTimer) { clearTimeout(focusEndTimer); focusEndTimer = null; }
    const st = loadState(); const rem = st.focus.activeUntil - Date.now();
    if (rem <= 0) { if (st.focus.activeUntil) { st.focus.activeUntil = 0; st.focus.startedAt = 0; saveState(st); } return; }
    focusEndTimer = setTimeout(() => { endFocus(true); }, Math.min(rem, 2147483647));
  }
  function openFocusPanel() {
    const st = loadState();
    const body = '<div id="v17-focus-status" class="v17-card"></div>'
      + '<div class="v17-grid2"><label class="v17-field">' + esc(L('Длительность', 'Duration')) + '<select class="select" id="v17-focus-min"><option value="15">15 ' + esc(L('минут', 'minutes')) + '</option><option value="30">30 ' + esc(L('минут', 'minutes')) + '</option><option value="45">45 ' + esc(L('минут', 'minutes')) + '</option><option value="60" selected>1 ' + esc(L('час', 'hour')) + '</option><option value="90">1,5 ' + esc(L('часа', 'hours')) + '</option><option value="120">2 ' + esc(L('часа', 'hours')) + '</option></select></label></div>'
      + '<label class="v17-field" style="margin-top:8px">' + esc(L('Отвлекающие сайты (по одному на строку)', 'Distracting sites (one per line)')) + '<textarea class="input v17-textarea" id="v17-focus-sites">' + esc((st.focus.blocked || []).join('\n')) + '</textarea></label>'
      + '<div class="v17-muted" style="margin-top:6px">' + esc(L('Пока таймер идёт, сайты из списка не открываются в браузере: вместо них показывается экран блокировки. Домены блокируют и поддомены.', 'While the timer runs, listed sites are blocked and a block screen is shown. Subdomains are blocked too.')) + '</div>'
      + '<div class="v17-btn-row"><button class="btn" id="v17-focus-stop" type="button">' + esc(L('Завершить фокус', 'End focus')) + '</button><button class="btn primary" id="v17-focus-start" type="button">' + esc(L('Включить фокус', 'Start focus')) + '</button></div>';
    let tick = null;
    const m = modal(L('Фокус-блокировка сайтов', 'Focus site blocker'), body, { onClose: () => { if (tick) { clearInterval(tick); tick = null; } focusPanelUpdate = null; } });
    const statusEl = q('#v17-focus-status', m.el), startBtn = q('#v17-focus-start', m.el), stopBtn = q('#v17-focus-stop', m.el), sitesEl = q('#v17-focus-sites', m.el);
    const paint = () => {
      if (!m.isOpen()) return;
      const cur = loadState(); const active = cur.focus.activeUntil > Date.now();
      statusEl.innerHTML = active ? '<div class="v17-row" style="margin:0"><span class="v17-chip ok">' + esc(L('Фокус активен', 'Focus active')) + '</span><b>' + esc(fmtRemain(cur.focus.activeUntil - Date.now())) + '</b><span class="v17-grow"></span><span class="v17-muted">' + esc(L('сайтов в списке: ', 'blocked sites: ')) + cur.focus.blocked.length + '</span></div>' : '<div class="v17-row" style="margin:0"><span class="v17-chip">' + esc(L('Фокус выключен', 'Focus is off')) + '</span><span class="v17-muted">' + esc(L('Выберите длительность и нажмите «Включить фокус».', 'Choose duration and click Start focus.')) + '</span></div>';
      startBtn.disabled = false; stopBtn.disabled = !active;
      if (active && !tick) tick = setInterval(paint, 1000);
      if (!active && tick) { clearInterval(tick); tick = null; }
    };
    focusPanelUpdate = paint;
    paint();
    startBtn.addEventListener('click', () => {
      const sites = Array.from(new Set(String(sitesEl.value || '').split(/[\s,;]+/).map((x) => normalizeDomain(x)).filter(Boolean))).slice(0, 300);
      if (!sites.length) { toast(L('Добавьте хотя бы один сайт в список', 'Add at least one site to the list'), 'error'); return; }
      const mins = Number(q('#v17-focus-min', m.el).value) || 60;
      const cur = loadState(); cur.focus.blocked = sites; cur.focus.startedAt = Date.now(); cur.focus.activeUntil = Date.now() + mins * 60000; saveState(cur);
      scheduleFocusTimer(); paint();
      toast(L('Фокус включён на ', 'Focus started for ') + mins + L(' мин', ' min'), 'ok');
    });
    stopBtn.addEventListener('click', () => { endFocus(true); paint(); });
    sitesEl.addEventListener('change', () => {
      const cur = loadState(); cur.focus.blocked = Array.from(new Set(String(sitesEl.value || '').split(/[\s,;]+/).map((x) => normalizeDomain(x)).filter(Boolean))).slice(0, 300); saveState(cur);
    });
  }

  // =====================================================================
  // 5. Умные правила для сайтов (масштаб, тема, CSS, реклама, разрешения)
  // =====================================================================
  async function clearRuleCss(tab) {
    if (!tab || !tab.webview) return;
    const keys = Array.isArray(tab._v17CssKeys) ? tab._v17CssKeys : [];
    tab._v17CssKeys = [];
    for (const key of keys) { try { if (key && typeof tab.webview.removeInsertedCSS === 'function') await tab.webview.removeInsertedCSS(key); } catch {} }
  }
  async function applySiteRule(tab, url) {
    if (!tab || !tab.webview || !/^https?:/i.test(url || '')) return;
    const host = hostOf(url); if (!host) return;
    const st = loadState();
    const rule = st.siteRules && st.siteRules[host];
    if (!rule) { await clearRuleCss(tab); return; }
    const zoom = Number(rule.zoom) || 1;
    if (Math.abs(zoom - (Number(tab.zoom) || 1)) > 0.001 || Math.abs(zoom - 1) > 0.001) {
      try { tab.webview.setZoomFactor(zoom); tab.zoom = zoom; const cur = PA().activeTab ? PA().activeTab() : null; if (cur && cur.id === tab.id && PA().renderToolbar) PA().renderToolbar(); } catch {}
    }
    await clearRuleCss(tab);
    const parts = [];
    if (rule.theme === 'dark') parts.push('html{filter:invert(1) hue-rotate(180deg)!important;background:#0d0d12!important}img,video,picture,canvas,svg,iframe,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}');
    if (rule.theme === 'light') parts.push('html{color-scheme:light!important;background:#fff!important;color:#111!important}body{background:#fff!important;color:#111!important}');
    if (rule.css && String(rule.css).trim()) parts.push(String(rule.css));
    if (parts.length) {
      try {
        const key = await tab.webview.insertCSS(parts.join('\n'));
        if (key) tab._v17CssKeys = [key];
      } catch {}
    }
  }
  function openSiteRulesPanel() {
    const tab = activeWeb();
    const currentHost = tab ? hostOf(tab.url) : '';
    const st = loadState();
    const existing = (st.siteRules && st.siteRules[currentHost]) || {};
    const perms = existing.perms || {};
    const zoomOpts = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
    const curZoom = Number(existing.zoom) || 1;
    if (!zoomOpts.some((z) => Math.abs(z - curZoom) < 0.001)) zoomOpts.push(curZoom);
    zoomOpts.sort((a, b) => a - b);
    const selOpts = (opts, val) => opts.map(([v, label]) => '<option value="' + esc(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
    const permField = (key, labelRu, labelEn) => '<label class="v17-field">' + esc(L(labelRu, labelEn)) + '<select class="select" data-v17-perm="' + key + '">' + selOpts([['default', L('Как в браузере', 'Browser default')], ['allow', L('Разрешить', 'Allow')], ['deny', L('Запретить', 'Deny')]], perms[key] || 'default') + '</select></label>';
    const body = '<div class="v17-grid2"><label class="v17-field">' + esc(L('Домен или URL', 'Domain or URL')) + '<input class="input" id="v17-sr-host" value="' + esc(currentHost) + '" placeholder="example.com"></label>'
      + '<label class="v17-field">' + esc(L('Масштаб страницы', 'Page zoom')) + '<select class="select" id="v17-sr-zoom">' + selOpts(zoomOpts.map((z) => [String(z), Math.round(z * 100) + '%']), String(curZoom)) + '</select></label></div>'
      + '<div class="v17-grid3" style="margin-top:10px"><label class="v17-field">' + esc(L('Тема сайта', 'Site theme')) + '<select class="select" id="v17-sr-theme">' + selOpts([['auto', L('Как в браузере', 'Browser default')], ['dark', L('Тёмная', 'Dark')], ['light', L('Светлая', 'Light')]], existing.theme || 'auto') + '</select></label>'
      + '<label class="v17-field">' + esc(L('Блокировка рекламы', 'Ad blocking')) + '<select class="select" id="v17-sr-adblock">' + selOpts([['default', L('Как в браузере', 'Browser default')], ['on', L('Включить', 'Enable')], ['off', L('Выключить', 'Disable')]], existing.adblock || 'default') + '</select></label></div>'
      + '<div class="v17-grid3" style="margin-top:10px">' + permField('camera', 'Камера', 'Camera') + permField('microphone', 'Микрофон', 'Microphone') + permField('notifications', 'Уведомления', 'Notifications') + permField('geolocation', 'Геолокация', 'Geolocation') + '</div>'
      + '<label class="v17-field" style="margin-top:10px">' + esc(L('Свой CSS для сайта (необязательно)', 'Custom CSS for this site (optional)')) + '<textarea class="input v17-textarea" id="v17-sr-css" placeholder="body { font-size: 16px; }">' + esc(existing.css || '') + '</textarea></label>'
      + '<div class="v17-btn-row"><button class="btn" id="v17-sr-clear" type="button">' + esc(L('Сбросить правило', 'Reset rule')) + '</button><button class="btn primary" id="v17-sr-save" type="button">' + esc(L('Сохранить правило', 'Save rule')) + '</button></div>'
      + '<div class="v17-card" style="margin-top:12px"><b>' + esc(L('Сохранённые правила', 'Saved rules')) + '</b><div id="v17-sr-list" class="v17-list"></div></div>';
    const m = modal(L('Правила для сайтов', 'Site rules'), body, { wide: true });
    const hostEl = q('#v17-sr-host', m.el), zoomEl = q('#v17-sr-zoom', m.el), themeEl = q('#v17-sr-theme', m.el), adEl = q('#v17-sr-adblock', m.el), cssEl = q('#v17-sr-css', m.el);
    const permEls = () => qa('[data-v17-perm]', m.el);
    function fillForm(host) {
      const cur = loadState(); const r = (cur.siteRules && cur.siteRules[normalizeDomain(host)]) || {};
      hostEl.value = normalizeDomain(host);
      const z = Number(r.zoom) || 1;
      if (!Array.from(zoomEl.options).some((o) => Math.abs(Number(o.value) - z) < 0.001)) { const o = document.createElement('option'); o.value = String(z); o.textContent = Math.round(z * 100) + '%'; zoomEl.appendChild(o); }
      zoomEl.value = String(z); themeEl.value = r.theme || 'auto'; adEl.value = r.adblock || 'default'; cssEl.value = r.css || '';
      const p = r.perms || {};
      for (const el of permEls()) el.value = p[el.dataset.v17Perm] || 'default';
    }
    function paintList() {
      const cur = loadState(); const rules = cur.siteRules || {};
      const keys = Object.keys(rules).sort();
      const listEl = q('#v17-sr-list', m.el); if (!listEl) return;
      listEl.innerHTML = keys.length ? keys.map((h) => { const r = rules[h] || {}; const bits = []; if (r.zoom && Math.abs(Number(r.zoom) - 1) > 0.001) bits.push(Math.round(Number(r.zoom) * 100) + '%'); if (r.theme && r.theme !== 'auto') bits.push(r.theme === 'dark' ? L('тёмная', 'dark') : L('светлая', 'light')); if (r.adblock && r.adblock !== 'default') bits.push(r.adblock === 'off' ? L('без рекламы выкл.', 'ads off') : L('реклама вкл.', 'ads on')); if (r.css) bits.push('CSS'); return '<div class="v17-item"><div class="v17-item-main"><div class="v17-item-title">' + esc(h) + '</div><div class="v17-item-sub">' + esc(bits.join(' · ') || L('базовое правило', 'base rule')) + '</div></div><button class="btn small-btn" data-sr-edit="' + esc(h) + '" type="button">' + esc(L('Изменить', 'Edit')) + '</button><button class="btn small-btn danger" data-sr-del="' + esc(h) + '" type="button">' + esc(L('Удалить', 'Delete')) + '</button></div>'; }).join('') : '<div class="v17-muted">' + esc(L('Правил пока нет. Настройте параметры выше и нажмите «Сохранить правило».', 'No rules yet. Configure above and click Save rule.')) + '</div>';
    }
    async function syncLegacyRule(host, rule) {
      const A = PA(); if (!A.state || !A.state.settings) return;
      try {
        const zp = Object.assign({}, A.state.settings.zoomPerSite || {});
        const zoom = Number(rule && rule.zoom) || 1;
        if (Math.abs(zoom - 1) < 0.001) delete zp[host]; else zp[host] = zoom;
        if (A.saveSettings) await A.saveSettings({ zoomPerSite: zp });
      } catch {}
      try {
        const updated = await inv('adblock:setException', { host, excluded: !!(rule && rule.adblock === 'off') });
        if (updated && A.applySettings) A.applySettings(updated, { external: false });
      } catch {}
    }
    async function syncLegacyPermissions(host, rule) {
      try {
        const activeTab = activeWeb();
        const origin = (activeTab && hostOf(activeTab.url) === host && /^https?:/i.test(activeTab.url)) ? new URL(activeTab.url).origin : ('https://' + host);
        await inv('perm:clear', { origin });
        const p = (rule && rule.perms) || {};
        for (const key of ['camera', 'microphone', 'notifications', 'geolocation']) {
          if (p[key] === 'allow') await inv('perm:set', { origin, permission: key, allowed: true });
          else if (p[key] === 'deny') await inv('perm:set', { origin, permission: key, allowed: false });
        }
      } catch {}
    }
    async function applyToOpenTabs(host) {
      const tabs = (PA().state && PA().state.tabs) || [];
      for (const tb of tabs) { if (tb && tb.webview && hostOf(tb.url) === host) { try { await applySiteRule(tb, tb.url); } catch {} } }
    }
    q('#v17-sr-save', m.el).addEventListener('click', async () => {
      const host = normalizeDomain(hostEl.value);
      if (!host) { toast(L('Укажите домен или URL сайта', 'Enter a site domain or URL'), 'error'); return; }
      const prev = loadState();
      const prevRule = (prev.siteRules || {})[host] || {};
      const rule = {
        zoom: Number(zoomEl.value) || 1,
        theme: ['auto', 'dark', 'light'].includes(themeEl.value) ? themeEl.value : 'auto',
        adblock: ['default', 'on', 'off'].includes(adEl.value) ? adEl.value : 'default',
        css: String(cssEl.value || '').slice(0, 20000),
        perms: {},
      };
      for (const el of permEls()) rule.perms[el.dataset.v17Perm] = ['default', 'allow', 'deny'].includes(el.value) ? el.value : 'default';
      prev.siteRules = prev.siteRules || {}; prev.siteRules[host] = rule; saveState(prev);
      await syncLegacyRule(host, rule);
      await syncLegacyPermissions(host, rule);
      await applyToOpenTabs(host);
      if (prevRule.adblock !== rule.adblock && activeWeb() && hostOf(activeWeb().url) === host) { try { activeWeb().webview.reload(); } catch {} }
      toast(L('Правило для ', 'Rule saved for ') + host + L(' сохранено', ''), 'ok');
      paintList();
    });
    q('#v17-sr-clear', m.el).addEventListener('click', async () => {
      const host = normalizeDomain(hostEl.value); if (!host) return;
      const cur = loadState(); if (cur.siteRules) delete cur.siteRules[host]; saveState(cur);
      await syncLegacyRule(host, { zoom: 1, adblock: 'default' });
      try { const activeTab = activeWeb(); const origin = (activeTab && hostOf(activeTab.url) === host) ? new URL(activeTab.url).origin : ('https://' + host); await inv('perm:clear', { origin }); } catch {}
      await applyToOpenTabs(host);
      fillForm(host); paintList(); toast(L('Правило сброшено', 'Rule reset'), 'ok');
    });
    hostEl.addEventListener('change', () => fillForm(hostEl.value));
    q('#v17-sr-list', m.el).addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-sr-edit]'); const del = e.target.closest('[data-sr-del]');
      if (ed) { fillForm(ed.dataset.srEdit); try { hostEl.scrollIntoView({ block: 'nearest' }); } catch {} return; }
      if (del) {
        const host = normalizeDomain(del.dataset.srDel); if (!host) return;
        const cur = loadState(); if (cur.siteRules) delete cur.siteRules[host]; saveState(cur);
        await syncLegacyRule(host, { zoom: 1, adblock: 'default' });
        try { await inv('perm:clear', { origin: 'https://' + host }); } catch {}
        await applyToOpenTabs(host);
        paintList(); fillForm(hostEl.value || host); toast(L('Правило удалено', 'Rule deleted'), 'ok');
      }
    });
    paintList();
  }

  // =====================================================================
  // 6. Монитор ресурсов по вкладкам (опрос только пока окно открыто)
  // =====================================================================
  function openResourceMonitor() {
    const body = '<div id="v17-rm-summary" class="v17-row"></div><div style="overflow:auto"><table class="v17-table"><thead><tr><th>' + esc(L('Вкладка', 'Tab')) + '</th><th>' + esc(L('Память', 'Memory')) + '</th><th>CPU</th><th>' + esc(L('Действия', 'Actions')) + '</th></tr></thead><tbody id="v17-rm-body"><tr><td colspan="4" class="v17-muted">' + esc(L('Собираю данные…', 'Collecting…')) + '</td></tr></tbody></table></div><div class="v17-muted" style="margin-top:8px">' + esc(L('Данные обновляются каждые 2 секунды, пока это окно открыто. После закрытия опрос останавливается.', 'Data refreshes every 2 seconds while this window is open. Polling stops when closed.')) + '</div>';
    let timer = null, busy = false;
    const m = modal(L('Монитор ресурсов вкладок', 'Tab resource monitor'), body, { wide: true, onClose: () => { if (timer) { clearInterval(timer); timer = null; } } });
    const summaryEl = q('#v17-rm-summary', m.el), tbody = q('#v17-rm-body', m.el);
    async function tick() {
      if (busy || !m.isOpen()) return; busy = true;
      try {
        const A = PA(); const tabs = (A.state.tabs || []).filter((t) => !t.isInternal && (t.webview || t.suspended));
        const data = await Promise.all(tabs.map(async (t) => {
          let met = null;
          if (t.webview && !t.suspended) { const id = wcIdOf(t); if (id) { try { const r = await inv('tab:metrics', { wcId: id }); if (r && r.ok) met = r; } catch {} } }
          return { tab: t, met };
        }));
        let totalApp = null; try { totalApp = await inv('app:memoryStats'); } catch {}
        const rows = data.map((x) => ({ id: x.tab.id, title: x.tab.title || x.tab.url || L('Без названия', 'Untitled'), url: x.tab.url || '', ram: x.met ? Number(x.met.memoryMB) || 0 : 0, cpu: x.met ? Number(x.met.cpu) || 0 : 0, alive: !!x.met && !x.tab.suspended, suspended: !!x.tab.suspended || !x.tab.webview, pinned: !!x.tab.pinned })).sort((a, b) => b.ram - a.ram || b.cpu - a.cpu);
        const sumRam = rows.reduce((a, r) => a + r.ram, 0);
        const sumCpu = rows.reduce((a, r) => a + r.cpu, 0);
        summaryEl.innerHTML = '<span class="v17-chip">' + esc(L('Вкладок: ', 'Tabs: ')) + rows.length + '</span><span class="v17-chip">' + esc(L('Память вкладок: ', 'Tab memory: ')) + sumRam + ' ' + esc(L('МБ', 'MB')) + '</span><span class="v17-chip">CPU: ' + (Math.round(sumCpu * 10) / 10) + '%</span>' + (totalApp && totalApp.ok ? '<span class="v17-chip">' + esc(L('Весь браузер: ', 'Whole browser: ')) + esc(String(totalApp.totalMb || 0)) + ' ' + esc(L('МБ', 'MB')) + '</span>' : '');
        tbody.innerHTML = rows.length ? rows.map((r) => { const cls = r.ram >= 600 ? 'bad' : r.ram >= 300 ? 'warn' : ''; return '<tr><td><div class="v17-item-title">' + esc(r.title) + '</div><div class="v17-url" title="' + esc(r.url) + '">' + esc(r.url) + '</div></td><td>' + (r.alive ? '<span class="v17-chip ' + cls + '">' + r.ram + ' ' + esc(L('МБ', 'MB')) + '</span>' : '<span class="v17-chip">' + esc(L('спит', 'sleeping')) + '</span>') + '</td><td>' + (r.alive ? esc(String(r.cpu)) + '%' : '—') + '</td><td><div class="v17-row" style="margin:0;gap:4px"><button class="btn small-btn" data-rm-act="open" data-rm-id="' + esc(r.id) + '" type="button">' + esc(L('Открыть', 'Open')) + '</button><button class="btn small-btn" data-rm-act="sleep" data-rm-id="' + esc(r.id) + '" type="button"' + (r.suspended || r.pinned ? ' disabled' : '') + '>' + esc(L('Усыпить', 'Sleep')) + '</button><button class="btn small-btn danger" data-rm-act="close" data-rm-id="' + esc(r.id) + '" type="button">' + esc(L('Закрыть', 'Close')) + '</button></div></td></tr>'; }).join('') : '<tr><td colspan="4" class="v17-muted">' + esc(L('Нет открытых веб-вкладок', 'No open web tabs')) + '</td></tr>';
      } finally { busy = false; }
    }
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rm-act]'); if (!b) return;
      const A = PA(); const id = b.dataset.rmId; const tab = (A.state.tabs || []).find((t) => t.id === id); if (!tab) return;
      if (b.dataset.rmAct === 'open') { m.close(); try { A.selectTab(id); } catch {} return; }
      if (b.dataset.rmAct === 'sleep') { try { if (A.suspendTab) A.suspendTab(tab); } catch {} }
      else if (b.dataset.rmAct === 'close') { try { A.closeTab(id); } catch {} }
      tick();
    });
    tick();
    timer = setInterval(tick, 2000);
  }

  // =====================================================================
  // 7. Пароли и автозаполнение (ленивая панель поверх существующего vault)
  // =====================================================================
  function pwMasterIssue(p) {
    const s = String(p == null ? '' : p);
    if (s.length < 10) return L('Пароль должен быть не короче 10 символов', 'Password must be at least 10 characters');
    if (s.length > 256) return L('Пароль слишком длинный', 'Password is too long');
    let classes = 0;
    if (/[a-zа-яё]/.test(s)) classes++; if (/[A-ZА-ЯЁ]/.test(s)) classes++; if (/\d/.test(s)) classes++; if (/[^A-Za-zА-Яа-яЁё0-9]/.test(s)) classes++;
    if (classes < 3) return L('Используйте минимум 3 типа символов: строчные, заглавные, цифры, символы', 'Use at least 3 character types: lowercase, uppercase, digits, symbols');
    if (/^(.)\1+$/.test(s) || /^(123|abc|qwerty|password|пароль)/i.test(s)) return L('Пароль слишком простой', 'Password is too simple');
    return '';
  }
  async function autofillEntry(entry, secret) {
    const tab = activeWeb();
    if (!tab || !tab.webview) { toast(L('Откройте страницу с формой входа', 'Open a page with a login form'), 'error'); return { ok: false }; }
    const script = "(() => { try { const user = " + JSON.stringify(String(entry && entry.username || '')) + "; const pass = " + JSON.stringify(String(secret || '')) + "; const passEl = document.querySelector('input[type=\"password\"]:not([disabled]):not([readonly])'); const userEl = document.querySelector('input[type=\"email\"]:not([disabled]), input[autocomplete=\"username\"], input[name*=\"user\" i], input[name*=\"login\" i], input[name*=\"email\" i]') || document.querySelector('input[type=\"text\"]:not([disabled]):not([readonly])'); const setVal = (el, val) => { if (!el) return; try { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const desc = Object.getOwnPropertyDescriptor(proto, 'value'); if (desc && desc.set) desc.set.call(el, val); else el.value = val; } catch (e) { try { el.value = val; } catch (e2) {} } try { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {} }; setVal(userEl, user); setVal(passEl, pass); if (passEl) { try { passEl.focus(); } catch (e) {} } return { user: !!userEl, pass: !!passEl }; } catch (e) { return { error: String((e && e.message) || e) }; } })()";
    try { return (await tab.webview.executeJavaScript(script, true)) || { ok: false }; } catch (e) { return { error: String((e && e.message) || e) }; }
  }
  function openPasswordsPanel() {
    const body = '<div id="v17-pw-body"><div class="v17-muted">' + esc(L('Загрузка хранилища…', 'Loading vault…')) + '</div></div>';
    const m = modal(L('Пароли и автозаполнение', 'Passwords & autofill'), body, { wide: false });
    let mode = 'list';
    const bodyEl = () => q('#v17-pw-body', m.el);
    async function render() {
      if (!m.isOpen()) return;
      const A = PA();
      const root = bodyEl(); if (!root) return;
      const enabled = !!(A.state.settings && A.state.settings.passwords && A.state.settings.passwords.enabled);
      if (!enabled) {
        root.innerHTML = '<div class="v17-card"><b>' + esc(L('Менеджер паролей включён не полностью', 'Password manager is disabled')) + '</b><div class="v17-muted" style="margin-top:6px">' + esc(L('Пароли хранятся локально в шифрованном виде (AES-256-GCM) и не попадают в облако. Включите менеджер, чтобы создать хранилище и пользоваться автозаполнением.', 'Passwords are stored locally encrypted (AES-256-GCM). Enable the manager to create a vault and use autofill.')) + '</div><div class="v17-btn-row"><button class="btn primary" id="v17-pw-enable" type="button">' + esc(L('Включить менеджер паролей', 'Enable password manager')) + '</button></div></div>';
        const btn = q('#v17-pw-enable', root);
        btn.addEventListener('click', async () => { try { await A.saveSettings({ passwords: { enabled: true } }); toast(L('Менеджер паролей включён', 'Password manager enabled'), 'ok'); } catch (e) { toast(String((e && e.message) || e), 'error'); } render(); });
        return;
      }
      let st = {}; try { st = (await inv('vault:status')) || {}; } catch {}
      if (!st.exists) {
        root.innerHTML = '<div class="v17-card"><b>' + esc(L('Создание хранилища паролей', 'Create password vault')) + '</b><div class="v17-muted" style="margin:6px 0 8px">' + esc(L('Придумайте мастер-пароль: минимум 10 символов и 3 типа символов. Он не сохраняется — не потеряйте его.', 'Choose a master password: at least 10 chars and 3 character types. It is not stored — do not forget it.')) + '</div><div class="v17-col"><input class="input" id="pw-new1" type="password" placeholder="' + esc(L('Мастер-пароль', 'Master password')) + '" autocomplete="new-password"><input class="input" id="pw-new2" type="password" placeholder="' + esc(L('Повторите пароль', 'Repeat password')) + '" autocomplete="new-password"></div><div class="v17-btn-row"><button class="btn primary" id="v17-pw-create" type="button">' + esc(L('Создать хранилище', 'Create vault')) + '</button></div></div>';
        q('#v17-pw-create', root).addEventListener('click', async () => {
          const p1 = q('#pw-new1', root).value, p2 = q('#pw-new2', root).value; const issue = pwMasterIssue(p1);
          if (issue) { toast(issue, 'error'); return; }
          if (p1 !== p2) { toast(L('Пароли не совпадают', 'Passwords do not match'), 'error'); return; }
          try { const r = await inv('vault:setup', { password: p1 }); if (r && r.ok) { toast(L('Хранилище создано', 'Vault created'), 'ok'); render(); } else toast((r && r.error) || L('Ошибка создания хранилища', 'Vault creation failed'), 'error'); } catch (e) { toast(String((e && e.message) || e), 'error'); }
        });
        return;
      }
      if (!st.unlocked) {
        root.innerHTML = '<div class="v17-card"><b>' + esc(L('Хранилище заблокировано', 'Vault is locked')) + '</b><div class="v17-row" style="margin-top:8px"><input class="input v17-grow" id="v17-pw-unlock-in" type="password" placeholder="' + esc(L('Мастер-пароль', 'Master password')) + '" autocomplete="current-password"><button class="btn primary" id="v17-pw-unlock" type="button">' + esc(L('Разблокировать', 'Unlock')) + '</button></div></div>';
        const unlock = async () => {
          const inp = q('#v17-pw-unlock-in', root); const r = await inv('vault:unlock', { password: inp.value }); inp.value = '';
          if (r && r.ok) { toast(L('Хранилище разблокировано', 'Vault unlocked'), 'ok'); render(); } else toast((r && r.error) || L('Неверный пароль', 'Wrong password'), 'error');
        };
        q('#v17-pw-unlock', root).addEventListener('click', unlock);
        q('#v17-pw-unlock-in', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') unlock(); });
        return;
      }
      if (mode === 'add') {
        root.innerHTML = '<div class="v17-card"><b>' + esc(L('Новая запись', 'New entry')) + '</b><div class="v17-grid2" style="margin-top:8px"><label class="v17-field">' + esc(L('Название', 'Title')) + '<input class="input" id="v17-pw-title" placeholder="GitHub"></label><label class="v17-field">' + esc(L('Сайт', 'Site')) + '<input class="input" id="v17-pw-url" placeholder="https://github.com"></label><label class="v17-field">' + esc(L('Логин / e-mail', 'Login / email')) + '<input class="input" id="v17-pw-user" autocomplete="off"></label><label class="v17-field">' + esc(L('Пароль', 'Password')) + '<input class="input" id="v17-pw-pass" type="password" autocomplete="new-password"></label></div><label class="v17-field" style="margin-top:8px">' + esc(L('Заметка', 'Note')) + '<input class="input" id="v17-pw-note"></label><div class="v17-btn-row"><button class="btn" id="v17-pw-cancel" type="button">' + esc(L('Назад', 'Back')) + '</button><button class="btn primary" id="v17-pw-save" type="button">' + esc(L('Сохранить', 'Save')) + '</button></div></div>';
        q('#v17-pw-cancel', root).addEventListener('click', () => { mode = 'list'; render(); });
        q('#v17-pw-save', root).addEventListener('click', async () => {
          const payload = { title: q('#v17-pw-title', root).value.trim(), url: q('#v17-pw-url', root).value.trim(), username: q('#v17-pw-user', root).value, password: q('#v17-pw-pass', root).value, note: q('#v17-pw-note', root).value };
          if (!payload.password) { toast(L('Введите пароль', 'Enter a password'), 'error'); return; }
          if (payload.url && !/^https?:\/\//i.test(payload.url) && payload.url.includes('.')) payload.url = 'https://' + payload.url;
          let r; try { r = await inv('vault:save', payload); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
          payload.password = '';
          if (r && r.ok) { toast(L('Запись сохранена', 'Entry saved'), 'ok'); mode = 'list'; render(); } else toast((r && r.error) || L('Не удалось сохранить', 'Save failed'), 'error');
        });
        return;
      }
      let list = []; try { list = (await inv('vault:list')) || []; } catch {}
      const tab = activeWeb(); const curHost = tab ? hostOf(tab.url) : '';
      const score = (e) => { const h = hostOf(e.url || '') || normalizeDomain(e.url || ''); return curHost && h === curHost ? 0 : 1; };
      const sorted = list.slice().sort((a, b) => score(a) - score(b) || String(a.title || a.url || '').localeCompare(String(b.title || b.url || '')));
      root.innerHTML = '<div class="v17-row"><span class="v17-pill">' + esc(curHost ? L('Сайт: ', 'Site: ') + curHost : L('нет активной веб-вкладки', 'no active web tab')) + '</span><span class="v17-grow"></span><button class="btn small-btn primary" id="v17-pw-add" type="button">' + esc(L('Добавить', 'Add')) + '</button><button class="btn small-btn" id="v17-pw-full" type="button">' + esc(L('Полный менеджер', 'Full manager')) + '</button><button class="btn small-btn" id="v17-pw-lock" type="button">' + esc(L('Заблокировать', 'Lock')) + '</button></div>'
        + '<div class="v17-list">' + (sorted.length ? sorted.map((e) => '<div class="v17-item"><div class="v17-item-main"><div class="v17-item-title">' + esc(e.title || e.url || L('Запись', 'Entry')) + '</div><div class="v17-item-sub">' + esc(e.username || '') + (e.url ? ' · ' + esc(e.url) : '') + '</div></div><div class="v17-row" style="margin:0;gap:4px"><button class="btn small-btn primary" data-pw-act="fill" data-pw-id="' + esc(e.id) + '" type="button">' + esc(L('Заполнить', 'Fill')) + '</button><button class="btn small-btn" data-pw-act="login" data-pw-id="' + esc(e.id) + '" type="button">' + esc(L('Логин', 'Login')) + '</button><button class="btn small-btn" data-pw-act="pass" data-pw-id="' + esc(e.id) + '" type="button">' + esc(L('Пароль', 'Password')) + '</button></div></div>').join('') : '<div class="v17-muted">' + esc(L('Записей пока нет. Нажмите «Добавить».', 'No entries yet. Click Add.')) + '</div>') + '</div>'
        + '<div class="v17-muted" style="margin-top:8px">' + esc(L('«Заполнить» подставляет логин и пароль в форму на открытой странице. Скопированные пароли очищаются из буфера через 30 секунд.', 'Fill inserts login and password into the form on the active page. Copied passwords are cleared from the clipboard after 30 seconds.')) + '</div>';
      q('#v17-pw-add', root).addEventListener('click', () => { mode = 'add'; render(); });
      q('#v17-pw-full', root).addEventListener('click', () => { m.close(); try { PA().openInternal('passwords'); } catch {} });
      q('#v17-pw-lock', root).addEventListener('click', async () => { try { await inv('vault:lock'); } catch {} toast(L('Хранилище заблокировано', 'Vault locked'), 'ok'); render(); });
      root.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-pw-act]'); if (!b) return;
        const entry = sorted.find((x) => x.id === b.dataset.pwId); if (!entry) return;
        if (b.dataset.pwAct === 'login') {
          const ok = await inv('app:copySecret', { text: String(entry.username || ''), clearAfterMs: 30000 });
          toast(ok ? L('Логин скопирован на 30 секунд', 'Login copied for 30s') : L('Не удалось скопировать', 'Copy failed'), ok ? 'ok' : 'error'); return;
        }
        let r; try { r = await inv('vault:getSecret', { id: entry.id }); } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
        if (!r || !r.ok || !r.password) { toast((r && r.error) || L('Не удалось получить пароль', 'Failed to get password'), 'error'); return; }
        if (b.dataset.pwAct === 'pass') {
          const ok = await inv('app:copySecret', { text: r.password, clearAfterMs: 30000 }); r.password = '';
          toast(ok ? L('Пароль скопирован. Буфер очистится через 30 секунд', 'Password copied. Clipboard clears in 30 seconds') : L('Не удалось скопировать', 'Copy failed'), ok ? 'ok' : 'error'); return;
        }
        if (b.dataset.pwAct === 'fill') {
          const res = await autofillEntry(entry, r.password); r.password = '';
          if (res && (res.pass || res.user)) { m.close(); toast(res.pass ? L('Логин и пароль подставлены в форму', 'Login and password filled') : L('Логин подставлен, поле пароля не найдено', 'Login filled, password field not found'), 'ok', 4000); }
          else toast((res && res.error) || L('На странице не найдено поле пароля', 'No password field found on this page'), 'error');
        }
      });
    }
    render();
  }

  // =====================================================================
  // 8. Скриншот с разметкой и скрытием личного (лениво)
  // =====================================================================
  async function openScreenshotEditor() {
    const tab = activeWeb();
    if (!tab || !tab.webview) { toast(L('Откройте веб-страницу для скриншота', 'Open a web page to capture'), 'error'); return; }
    const wcId = wcIdOf(tab);
    if (!wcId) { toast(L('Страница ещё не готова', 'Page is not ready yet'), 'error'); return; }
    let cap; try { cap = await inv('screenshot:capture', { wcId }); } catch (e) { cap = { ok: false, error: String((e && e.message) || e) }; }
    if (!cap || !cap.ok || !cap.dataUrl) { toast((cap && cap.error) || L('Не удалось сделать скриншот', 'Screenshot failed'), 'error'); return; }
    const img = new Image();
    img.src = cap.dataUrl;
    try { await img.decode(); } catch {}
    if (!img.naturalWidth) { toast(L('Не удалось декодировать скриншот', 'Failed to decode screenshot'), 'error'); return; }
    ensureStyle();
    const ov = document.createElement('div'); ov.className = 'v17-shot-overlay';
    ov.innerHTML = '<div class="v17-shot-card"><div class="v17-shot-tools">'
      + '<button class="btn small-btn active" data-tool="brush" type="button">' + esc(L('Кисть', 'Brush')) + '</button>'
      + '<button class="btn small-btn" data-tool="arrow" type="button">' + esc(L('Стрелка', 'Arrow')) + '</button>'
      + '<button class="btn small-btn" data-tool="rect" type="button">' + esc(L('Рамка', 'Rect')) + '</button>'
      + '<button class="btn small-btn" data-tool="black" type="button">' + esc(L('Чёрный', 'Black bar')) + '</button>'
      + '<button class="btn small-btn" data-tool="mosaic" type="button">' + esc(L('Мозаика', 'Mosaic')) + '</button>'
      + '<button class="btn small-btn" data-tool="text" type="button">' + esc(L('Текст', 'Text')) + '</button>'
      + '<button class="btn small-btn" data-tool="crop" type="button">' + esc(L('Обрезать', 'Crop')) + '</button>'
      + '<input type="color" id="v17-shot-color" value="#ff3b30" title="' + esc(L('Цвет', 'Color')) + '">'
      + '<input type="range" id="v17-shot-size" min="2" max="24" value="4" title="' + esc(L('Размер', 'Size')) + '">'
      + '<input type="text" class="input v17-shot-text" id="v17-shot-text" placeholder="' + esc(L('Текст', 'Text')) + '">'
      + '<span style="flex:1"></span><button class="btn small-btn" data-shot="undo" type="button">' + esc(L('Отменить', 'Undo')) + '</button>'
      + '<button class="btn small-btn" data-shot="copy" type="button">' + esc(L('Копировать', 'Copy')) + '</button>'
      + '<button class="btn small-btn primary" data-shot="save" type="button">' + esc(L('Сохранить', 'Save')) + '</button>'
      + '<button class="btn small-btn" data-shot="close" type="button">' + esc(L('Закрыть', 'Close')) + '</button>'
      + '</div><div class="v17-shot-stage"><canvas id="v17-shot-canvas"></canvas></div></div>';
    document.body.appendChild(ov);
    const canvas = q('#v17-shot-canvas', ov); const ctx = canvas.getContext('2d');
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; ctx.drawImage(img, 0, 0);
    const history = [];
    let tool = 'brush', drawing = false, start = null, last = null, before = null;
    const colorEl = q('#v17-shot-color', ov), sizeEl = q('#v17-shot-size', ov), textEl = q('#v17-shot-text', ov);
    const snap = () => { try { history.push(canvas.toDataURL('image/png')); if (history.length > 12) history.shift(); } catch {} };
    const restoreUrl = (url) => new Promise((resolve) => { const im = new Image(); im.onload = () => { if (im.naturalWidth) { canvas.width = im.naturalWidth; canvas.height = im.naturalHeight; } ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(im, 0, 0); resolve(); }; im.onerror = () => resolve(); im.src = url; });
    const pt = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
    const drawArrow = (a, b, color, size) => { const ang = Math.atan2(b.y - a.y, b.x - a.x); const head = Math.max(10, size * 3.2); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = size; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - head * Math.cos(ang - Math.PI / 7), b.y - head * Math.sin(ang - Math.PI / 7)); ctx.lineTo(b.x - head * Math.cos(ang + Math.PI / 7), b.y - head * Math.sin(ang + Math.PI / 7)); ctx.closePath(); ctx.fill(); };
    const drawShape = (t, a, b) => {
      const color = colorEl.value || '#ff3b30', size = Number(sizeEl.value) || 4;
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
      if (t === 'arrow') drawArrow(a, b, color, size);
      else if (t === 'rect') { ctx.strokeStyle = color; ctx.lineWidth = size; ctx.strokeRect(x, y, w, h); }
      else if (t === 'black') { ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); }
      else if (t === 'mosaic') {
        if (w < 2 || h < 2) return;
        const block = Math.max(8, Math.round(Math.min(w, h) / 14));
        const tw = Math.max(1, Math.round(w / block)), th = Math.max(1, Math.round(h / block));
        const tmp = document.createElement('canvas'); tmp.width = tw; tmp.height = th;
        try { tmp.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, tw, th); ctx.imageSmoothingEnabled = false; ctx.drawImage(tmp, 0, 0, tw, th, x, y, w, h); ctx.imageSmoothingEnabled = true; } catch {}
      } else if (t === 'crop') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h); }
    };
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const p = pt(e); try { canvas.setPointerCapture(e.pointerId); } catch {}
      if (tool === 'text') {
        const txt = textEl.value.trim(); if (!txt) { toast(L('Введите текст для подписи в поле «Текст»', 'Type text into the Text field first')); return; }
        snap(); const size = Math.max(14, (Number(sizeEl.value) || 4) * 4); ctx.font = '700 ' + size + 'px Segoe UI, Arial, sans-serif'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 4; ctx.strokeText(txt, p.x, p.y); ctx.fillStyle = colorEl.value || '#ff3b30'; ctx.fillText(txt, p.x, p.y); return;
      }
      snap(); start = p; last = p; drawing = true;
      if (tool === 'brush') {
        const size = Number(sizeEl.value) || 4; ctx.strokeStyle = colorEl.value || '#ff3b30'; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = size; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.1, p.y); ctx.stroke();
      } else { try { before = ctx.getImageData(0, 0, canvas.width, canvas.height); } catch { before = null; } }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing || !start) return; const p = pt(e);
      if (tool === 'brush') { ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; return; }
      if (before) { ctx.putImageData(before, 0, 0); }
      drawShape(tool, start, p); last = p;
    });
    const finish = (e) => {
      if (!drawing || !start) return; drawing = false;
      const p = e && e.clientX !== undefined ? pt(e) : last; const a = start; start = null; last = null;
      if (tool === 'brush') return;
      if (before) { try { ctx.putImageData(before, 0, 0); } catch {} }
      const b = before; before = null;
      if (!p) return;
      if (tool === 'crop') {
        const x = Math.max(0, Math.min(a.x, p.x)), y = Math.max(0, Math.min(a.y, p.y)); const w = Math.min(canvas.width - x, Math.abs(p.x - a.x)), h = Math.min(canvas.height - y, Math.abs(p.y - a.y));
        if (w > 8 && h > 8) {
          const tmp = document.createElement('canvas'); tmp.width = Math.round(w); tmp.height = Math.round(h);
          tmp.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
          canvas.width = tmp.width; canvas.height = tmp.height; ctx.drawImage(tmp, 0, 0);
        } else if (b) { try { ctx.putImageData(b, 0, 0); } catch {} }
        return;
      }
      drawShape(tool, a, p);
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', () => { drawing = false; start = null; last = null; before = null; });
    const close = () => { try { ov.remove(); } catch {} document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', async (e) => {
      const tb = e.target.closest('[data-tool]'); if (tb) { tool = tb.dataset.tool; qa('[data-tool]', ov).forEach((b) => b.classList.toggle('active', b === tb)); return; }
      const b = e.target.closest('[data-shot]'); if (!b) return;
      const act = b.dataset.shot;
      if (act === 'close') close();
      else if (act === 'undo') { const snapUrl = history.pop(); if (snapUrl) await restoreUrl(snapUrl); }
      else if (act === 'copy') { const ok = await inv('screenshot:copy', { dataUrl: canvas.toDataURL('image/png') }); toast(ok ? L('Скриншот скопирован', 'Screenshot copied') : L('Не удалось скопировать', 'Copy failed'), ok ? 'ok' : 'error'); }
      else if (act === 'save') {
        const r = await inv('screenshot:save', { dataUrl: canvas.toDataURL('image/png'), name: 'qsdec-shot-' + Date.now() + '.png' });
        if (r && r.ok) toast(L('Сохранено: ', 'Saved: ') + r.path, 'ok', 5000);
        else if (!r || !r.canceled) toast((r && r.error) || L('Ошибка сохранения', 'Save failed'), 'error');
      }
    });
  }

  // =====================================================================
  // 9. Синхронизация между устройствами (шифрованный файл, LocalSync, WebDAV)
  // =====================================================================
  async function reloadAfterImport() {
    try {
      const b = await inv('app:bootstrap');
      if (!b) return;
      const A = PA();
      if (b.settings && A.applySettings) A.applySettings(b.settings, { external: false });
      if (Array.isArray(b.bookmarks)) A.state.bookmarks = b.bookmarks;
      if (Array.isArray(b.notes)) A.state.notes = b.notes;
      if (Array.isArray(b.downloads)) A.state.downloads = b.downloads;
      if (Array.isArray(b.citations)) A.state.citations = b.citations;
      if (A.refreshAllInternalPages) A.refreshAllInternalPages();
      if (A.renderSidebar) A.renderSidebar();
    } catch {}
  }
  function openSyncPanel() {
    const body = '<div class="v17-card"><b>' + esc(L('Шифрованный файл профиля', 'Encrypted profile file')) + '</b><div class="v17-muted" style="margin:6px 0 8px">' + esc(L('Экспортирует закладки, заметки, историю, настройки и цитаты в один файл .qsdecenc с шифрованием AES-256-GCM. Пароли, cookies и 2FA-секреты не включаются. Файл можно перенести на телефон или другой компьютер и импортировать там.', 'Exports bookmarks, notes, history, settings and citations into a single .qsdecenc file encrypted with AES-256-GCM. Passwords, cookies and 2FA secrets are not included. Move the file to a phone or another computer and import it there.')) + '</div>'
      + '<div class="v17-grid2"><label class="v17-field">' + esc(L('Пароль шифрования (минимум 4 символа)', 'Encryption password (min 4 chars)')) + '<input class="input" id="v17-sync-pass" type="password" autocomplete="new-password" placeholder="' + esc(L('Пароль файла', 'File password')) + '"></label><label class="v17-field">' + esc(L('Режим импорта', 'Import mode')) + '<select class="select" id="v17-sync-mode"><option value="merge">' + esc(L('Объединить с текущими данными', 'Merge with current data')) + '</option><option value="replace">' + esc(L('Заменить текущие данные', 'Replace current data')) + '</option></select></label></div>'
      + '<div class="v17-row">' + [['settings', L('Настройки', 'Settings')], ['bookmarks', L('Закладки', 'Bookmarks')], ['notes', L('Заметки', 'Notes')], ['history', L('История', 'History')], ['citations', L('Цитаты', 'Citations')]].map(([v, n]) => '<label class="v17-check"><input type="checkbox" data-sync-sec value="' + v + '" checked> ' + esc(n) + '</label>').join('') + '</div>'
      + '<div class="v17-btn-row"><button class="btn" id="v17-sync-import" type="button">' + esc(L('Импортировать из файла…', 'Import from file…')) + '</button><button class="btn primary" id="v17-sync-export" type="button">' + esc(L('Экспортировать в файл…', 'Export to file…')) + '</button></div><div class="v17-muted" id="v17-sync-file-status" style="margin-top:6px"></div></div>'
      + '<div class="v17-card"><b>' + esc(L('Синхронизация с Android по Wi-Fi (LocalSync)', 'Wi-Fi sync with Android (LocalSync)')) + '</b><div class="v17-muted" style="margin:6px 0 8px">' + esc(L('Запустите синхронизацию в приложении на телефоне и введите адрес и код с экрана. Устройства должны быть в одной сети Wi-Fi.', 'Start sync in the phone app and enter the address and code shown there. Both devices must be on the same Wi-Fi network.')) + '</div><div class="v17-grid2"><label class="v17-field">' + esc(L('Адрес, например 192.168.1.5:8765', 'Address, e.g. 192.168.1.5:8765')) + '<input class="input" id="v17-sync-addr" placeholder="192.168.1.5:8765"></label><label class="v17-field">' + esc(L('Код подключения', 'Pairing code')) + '<input class="input" id="v17-sync-code" placeholder="123456"></label></div><div class="v17-btn-row"><button class="btn" data-sync-local="ping" type="button">' + esc(L('Проверить связь', 'Test connection')) + '</button><button class="btn" data-sync-local="push" type="button">' + esc(L('Отправить на телефон', 'Push to phone')) + '</button><button class="btn primary" data-sync-local="pull" type="button">' + esc(L('Скачать с телефона', 'Pull from phone')) + '</button></div><div class="v17-muted" id="v17-sync-local-status" style="margin-top:6px"></div></div>'
      + '<div class="v17-card"><b>' + esc(L('Свой сервер / WebDAV', 'Own server / WebDAV')) + '</b><div class="v17-muted" style="margin:6px 0 8px">' + esc(L('Закладки, заметки и настройки шифруются на устройстве (AES-256-GCM) и сохраняются в ваш WebDAV. Настройка находится в разделе «Данные» настроек браузера.', 'Bookmarks, notes and settings are encrypted on-device (AES-256-GCM) and stored in your WebDAV. Configuration is in Settings → Data.')) + '</div><div class="v17-btn-row"><button class="btn" id="v17-sync-settings" type="button">' + esc(L('Открыть настройки синхронизации', 'Open sync settings')) + '</button></div></div>';
    const m = modal(L('Синхронизация устройств', 'Device sync'), body, { wide: true });
    const fileStatus = q('#v17-sync-file-status', m.el), localStatus = q('#v17-sync-local-status', m.el);
    const getPass = () => q('#v17-sync-pass', m.el).value;
    q('#v17-sync-export', m.el).addEventListener('click', async () => {
      const pass = getPass();
      if (pass.length < 4) { toast(L('Пароль должен быть не короче 4 символов', 'Password must be at least 4 characters'), 'error'); return; }
      const sections = qa('[data-sync-sec]:checked', m.el).map((x) => x.value);
      if (!sections.length) { toast(L('Выберите хотя бы один раздел', 'Select at least one section'), 'error'); return; }
      fileStatus.textContent = L('Экспорт…', 'Exporting…');
      let r; try { r = await inv('v13:profileExport', { password: pass, sections }); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
      if (r && r.canceled) { fileStatus.textContent = ''; return; }
      if (r && r.ok) { fileStatus.textContent = L('Сохранено: ', 'Saved: ') + (r.path || '') + (r.size ? ' (' + Math.round(r.size / 1024) + ' КБ)' : ''); toast(L('Профиль экспортирован', 'Profile exported'), 'ok', 5000); }
      else { const msg = (r && r.error) || L('Ошибка экспорта', 'Export failed'); fileStatus.textContent = msg; toast(msg, 'error', 5000); }
    });
    q('#v17-sync-import', m.el).addEventListener('click', async () => {
      const pass = getPass();
      if (pass.length < 4) { toast(L('Введите пароль от файла профиля', 'Enter the profile file password'), 'error'); return; }
      const mode = q('#v17-sync-mode', m.el).value;
      if (mode === 'replace' && !window.confirm(L('Заменить текущий профиль данными из файла? Будет создана резервная копия.', 'Replace the current profile with file data? A backup will be created.'))) return;
      fileStatus.textContent = L('Импорт…', 'Importing…');
      let r; try { r = await inv('v13:profileImport', { password: pass, mode }); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
      if (r && r.canceled) { fileStatus.textContent = ''; return; }
      if (r && r.ok) {
        await reloadAfterImport();
        const c = r.counts || {};
        fileStatus.textContent = L('Импортировано: закладок ', 'Imported: bookmarks ') + (c.bookmarks || 0) + L(', заметок ', ', notes ') + (c.notes || 0);
        toast(L('Профиль импортирован', 'Profile imported'), 'ok', 5000);
      } else { const msg = (r && r.error) || L('Ошибка импорта', 'Import failed'); fileStatus.textContent = msg; toast(msg, 'error', 5000); }
    });
    m.el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-sync-local]'); if (!b) return;
      const address = q('#v17-sync-addr', m.el).value.trim(), code = q('#v17-sync-code', m.el).value.trim();
      if (!address || !code) { toast(L('Введите адрес и код с телефона', 'Enter address and code from the phone'), 'error'); return; }
      const act = b.dataset.syncLocal; const ch = act === 'ping' ? 'localsync:ping' : act === 'pull' ? 'localsync:pull' : 'localsync:push';
      localStatus.textContent = act === 'ping' ? L('Проверка связи…', 'Testing…') : act === 'pull' ? L('Скачивание данных…', 'Pulling data…') : L('Отправка данных…', 'Pushing data…');
      let r; try { r = await inv(ch, { address, code }); } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
      if (r && r.ok) {
        if (act === 'ping') { localStatus.textContent = L('Связь есть', 'Connection OK'); toast(L('Связь с устройством установлена', 'Device reachable'), 'ok'); }
        else if (act === 'pull') { await reloadAfterImport(); localStatus.textContent = L('Данные с устройства загружены', 'Pulled from device'); toast(L('Данные с устройства загружены', 'Pulled from device'), 'ok', 5000); }
        else { localStatus.textContent = L('Данные отправлены на устройство', 'Sent to device'); toast(L('Данные отправлены на устройство', 'Sent to device'), 'ok', 5000); }
      } else { const msg = (r && r.error) || L('Ошибка синхронизации', 'Sync failed'); localStatus.textContent = msg; toast(msg, 'error', 5000); }
    });
    q('#v17-sync-settings', m.el).addEventListener('click', () => { m.close(); try { PA().openInternal('settings'); } catch {} });
  }

  // =====================================================================
  // Ленивый запуск: поднимает только фоновые таймеры и правила при наличии данных
  // =====================================================================
  let booted = false;
  async function boot() {
    const st = loadState();
    if (st.focus.activeUntil && st.focus.activeUntil <= Date.now()) { st.focus.activeUntil = 0; st.focus.startedAt = 0; saveState(st); }
    scheduleSnoozeTimer();
    scheduleFocusTimer();
    updateTranslateButton(false);
    const tabs = (PA().state && PA().state.tabs) || [];
    for (const tb of tabs) {
      if (!tb || !tb.webview || !/^https?:/i.test(tb.url || '')) continue;
      if (shouldBlockUrl(tb.url)) {
        try { tb.webview.stop(); } catch {}
        tb._v17BlockedUrl = tb.url;
        try { const cur = PA().activeTab ? PA().activeTab() : null; if (cur && cur.id === tb.id) showFocusBlocked(tb, tb.url); } catch {}
        continue;
      }
      try { applySiteRule(tb, tb.url); } catch {}
    }
    booted = true;
  }
  function onTabSelected(tab) {
    if (!tab) { hideFocusBlocked(); return; }
    if (tab._v17BlockedUrl && shouldBlockUrl(tab._v17BlockedUrl)) showFocusBlocked(tab, tab._v17BlockedUrl);
    else hideFocusBlocked();
    refreshTranslateButton(tab);
    const b = document.getElementById('btn-translate'); if (b) b.disabled = !tab.webview;
  }
  function onNavigated(tab, url, inPage) {
    if (!tab) return;
    if (shouldBlockUrl(url)) {
      try { if (tab.webview) tab.webview.stop(); } catch {}
      tab._v17BlockedUrl = url;
      try { const cur = PA().activeTab ? PA().activeTab() : null; if (cur && cur.id === tab.id) showFocusBlocked(tab, url); } catch {}
      return;
    }
    if (!inPage) {
      if (tab._v17BlockedUrl) delete tab._v17BlockedUrl;
      try { const cur = PA().activeTab ? PA().activeTab() : null; if (cur && cur.id === tab.id) { hideFocusBlocked(); updateTranslateButton(false); } } catch {}
    }
    try { applySiteRule(tab, url).catch(function () {}); } catch {}
    if (!inPage && tab.webview) {
      try {
        const host = hostOf(url); const st = loadState();
        if (host && st.translate.autoSites.includes(host) && !(PA().state && PA().state.isPrivate)) {
          const targetUrl = url;
          clearTimeout(tab._v17AutoTrTimer);
          tab._v17AutoTrTimer = setTimeout(function () {
            try {
              const curTab = ((PA().state && PA().state.tabs) || []).find((t) => t.id === tab.id);
              if (!curTab || !curTab.webview || curTab.url !== targetUrl) return;
              translateTab(curTab, { target: st.translate.target, forceTarget: true, silent: true }).catch(function () {});
            } catch {}
          }, 1500);
        }
      } catch {}
    }
  }

  window.V17 = {
    boot, openTranslatePanel, toggleTranslateActive, translateTab, restoreTab,
    openSnoozedPanel, snoozeTab, openSessionsPanel, openFocusPanel, shouldBlockUrl, showFocusBlocked, hideFocusBlocked, onTabSelected, onNavigated,
    applySiteRule, openSiteRulesPanel, openResourceMonitor, openPasswordsPanel, openScreenshotEditor, openSyncPanel,
  };
})();
