/* QSDEC Browser — ядро интерфейса: утилиты, иконки, темы, модалки */
'use strict';
const P = window.qsdec;
const I18N = window.QSDECI18n;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9));
function hostOf(url) { try { return new URL(String(url)).hostname.toLowerCase(); } catch { return ''; } }
function hashStr(s) { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
function letterFor(text) { const m = String(text || '').match(/[\p{L}\p{N}]/u); return m ? m[0].toUpperCase() : '•'; }
function colorFor(host) { return `hsl(${hashStr(host || 'x') % 360} 62% 46%)`; }
function isSafeFavicon(u) { return typeof u === 'string' && u.length > 0 && u.length < 20000 && (/^https?:\/\//i.test(u) || /^data:image\//i.test(u)); }
function faviconHtml(url, title, host) {
  if (isSafeFavicon(url)) return `<img class="favicon-img" src="${esc(url)}" referrerpolicy="no-referrer" data-fb="${esc(letterFor(title || host || '?'))}" data-fbc="${esc(colorFor(host || title || ''))}">`;
  return `<span class="favicon-letter" style="background:${colorFor(host || title || '')}">${esc(letterFor(title || host || '?'))}</span>`;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function fmtTime(d) { d = d instanceof Date ? d : new Date(d); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function fmtDateFull(d) {
  d = d instanceof Date ? d : new Date(d);
  const lang = (state && state.lang) || 'ru';
  try { return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(d); } catch { return d.toLocaleDateString(); }
}
function fmtDateLong(ts) {
  const d = new Date(ts); const lang = (state && state.lang) || 'ru';
  try { return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(d); } catch { return d.toLocaleDateString(); }
}
function fmtDateTime(ts) { const d = new Date(ts); return fmtDateLong(ts) + ' ' + fmtTime(d); }
function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' Б';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' КБ';
  if (n < 1073741824) return (n / 1048576).toFixed(1) + ' МБ';
  return (n / 1073741824).toFixed(2) + ' ГБ';
}

// ---------------------------------------------------------------------------
// Иконки
// ---------------------------------------------------------------------------
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  forward: '<path d="M9 5l7 7-7 7"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>',
  stop: '<path d="M6 6l12 12M18 6L6 18"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 9v5"/><path d="M12 17.5v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5v.01"/>',
  star: '<path d="M12 3.6l2.65 5.5 6.05.8-4.4 4.2 1.1 6-5.4-3-5.4 3 1.1-6-4.4-4.2 6.05-.8z"/>',
  starFill: '<path fill="currentColor" stroke="none" d="M12 3.6l2.65 5.5 6.05.8-4.4 4.2 1.1 6-5.4-3-5.4 3 1.1-6-4.4-4.2 6.05-.8z"/>',
  download: '<path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>',
  private: '<path d="M3 12l2.2-6 4 1.8L12 4l2.8 3.8 4-1.8L21 12"/><path d="M5 12h14v3a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><circle cx="8.7" cy="15.2" r="1.1"/><circle cx="15.3" cy="15.2" r="1.1"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  menu: '<circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none"/>',
  bookmarks: '<path d="M7 3h10v18l-5-4-5 4z"/>',
  history: '<path d="M3 12a9 9 0 1 0 2.8-6.5"/><path d="M3 4v5h5"/><path d="M12 8v4.5l3 1.8"/>',
  notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h7M9 16h7"/>',
  tabs: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18"/><path d="M7 5V3h6v2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  move: '<path d="M4 12h16"/><path d="M8 8l-4 4 4 4"/><path d="M16 8l4 4-4 4"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  pin: '<path d="M9 3h6l-1 6 3 3H7l3-3z"/><path d="M12 12v9"/>',
  audio: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4.2 4.2 0 0 1 0 6"/>',
  audioMute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l4 6M21 9l-4 6"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4L10 14"/><path d="M18 13v6H5V6h6"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z"/>',
  play: '<path d="M7 4.5l12.5 7.5L7 19.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  retry: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08A1.7 1.7 0 0 0 9 4.09V4a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08c.24.65.85 1.1 1.56 1.11H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.04z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.9 2-2 0-.6-.2-1-.6-1.4-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.2-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01"/><path d="M9 14h6"/>',
  database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  check: '<path d="M4 12l5 5 11-11"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  chevUp: '<path d="M6 15l6-6 6 6"/>',
  chevDown: '<path d="M6 9l6 6 6-6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
  access: '<circle cx="12" cy="4.6" r="2"/><path d="M5 8.6h14M12 8.6v5M12 13.6l-3.5 7M12 13.6l3.5 7"/>',
  quote: '<path d="M9 7H5a2 2 0 0 0-2 2v3h4v4H3v2h6V9a2 2 0 0 0 0-2z"/><path d="M19 7h-4a2 2 0 0 0-2 2v3h4v4h-4v2h6V9a2 2 0 0 0 0-2z"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  ai: '<path d="M12 3l1.7 4.6L18.3 9l-4.2 2.4L15.8 16 12 13.7 8.2 16l1.7-4.6L5.7 9l4.6-1.4z"/>',
  expand: '<path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5"/>',
  compress: '<path d="M8 8H3M8 8V3M16 8h5M16 8V3M8 16H3M8 16v5M16 16h5M16 16v5"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14h1"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5L5 20"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>',
  camera: '<path d="M4 7h4l2-2h4l2 2h4v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  translate: '<path d="M4 5h10M9 3v2M11 5c-1 4-4 8-7 10M7 9c1 3 4 5 7 6"/><path d="M14 19l3-8 3 8M15 16h4"/>',
  mediaPrev: '<path d="M6 5v14"/><path d="M19 6l-9 6 9 6z"/>',
  mediaNext: '<path d="M18 5v14"/><path d="M5 6l9 6-9 6z"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8"/><path d="M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  package: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4"/><path d="M12 11v10"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h10M18 18h2"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
};
function svg(name, size = 18) {
  if (name === 'qsdec') {
    return `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="11.04" r="5.24" fill="none" stroke="url(#qsdec-grad)" stroke-width="2.23"/><path d="M14.58 13.62L18.45 17.49" fill="none" stroke="url(#qsdec-grad)" stroke-width="2.35" stroke-linecap="round"/></svg>`;
  }
  const body = ICONS[name] || ICONS.globe;
  return `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
function routeIcon(route) { return { newtab: 'qsdec', settings: 'settings', history: 'history', bookmarks: 'bookmarks', downloads: 'download', notes: 'notes', security: 'shield', citations: 'quote', 'search-compare': 'columns', passwords: 'key' }[route] || 'globe'; }
const INTERNAL_TITLE_KEYS = { newtab: 'titleNewTab', settings: 'titleSettings', history: 'titleHistory', bookmarks: 'titleBookmarks', downloads: 'titleDownloads', notes: 'titleNotes', security: 'titleSecurity', citations: 'titleCitations', 'search-compare': 'titleSearchCompare', passwords: 'titlePasswords' };

// ---------------------------------------------------------------------------
// Состояние
// ---------------------------------------------------------------------------
const state = {
  isPrivate: !!(P && P.env && P.env.isPrivate),
  partition: (P && P.env && P.env.partition) || null,
  settings: null, bookmarks: [], notes: [], downloads: [], citations: [], securityTarget: null,
  tabs: [], activeId: null, recentlyClosed: [], groups: [],
  lang: 'ru', locale: 'ru', shared: {},
  adblockStatus: {},
  capturingHotkey: null, lastSettingsSection: 'general',
  find: { open: false, query: '', matches: 0, index: 0, tabId: null },
  sbQuery: { bookmarks: '', notes: '', tabs: '' },
  noteEditId: null,
  restoring: false, ctxEls: [], ctxOwnerEl: null, wizardOpen: false, workspaces: [],
  downloadsDir: '',
};

function effectiveLang() {
  const l = (state.settings && state.settings.language) || 'system';
  if (l === 'ru' || l === 'en') return l;
  return String(state.locale || 'ru').toLowerCase().startsWith('ru') ? 'ru' : 'en';
}
function t(key, vars) { return I18N.t(state.lang || 'ru', key, vars); }
const invoke = (ch, ...a) => P.invoke(ch, ...a);
const send = (ch, ...a) => P.send(ch, ...a);

// ---------------------------------------------------------------------------
// Поиск и адреса
// ---------------------------------------------------------------------------
const BUILTIN_ENGINES = {
  duckduckgo: { name: 'DuckDuckGo', key: 'builtinDuck', template: 'https://duckduckgo.com/?q=%s' },
  yandex: { name: 'Яндекс', key: 'builtinYandex', template: 'https://yandex.ru/search/?text=%s' },
  google: { name: 'Google', key: 'builtinGoogle', template: 'https://www.google.com/search?q=%s' },
  bing: { name: 'Bing', key: 'builtinBing', template: 'https://www.bing.com/search?q=%s' },
  brave: { name: 'Brave Search', key: 'builtinBrave', template: 'https://search.brave.com/search?q=%s' },
  startpage: { name: 'Startpage', key: 'builtinStartpage', template: 'https://www.startpage.com/sp/search?query=%s' },
  mojeek: { name: 'Mojeek', key: 'builtinMojeek', template: 'https://www.mojeek.com/search?q=%s' },
};
function engineName(eng) {
  if (!eng) return '';
  const s = (state && state.settings) || {};
  const alias = s.search && s.search.engineAliases && s.search.engineAliases[eng.id];
  if (alias && String(alias).trim()) return String(alias).trim();
  return eng.key ? t(eng.key) : eng.name || '';
}
function allEngines() {
  const s = (state && state.settings) || {};
  const search = s.search || {};
  const items = [];
  for (const id of Object.keys(BUILTIN_ENGINES)) {
    const e = BUILTIN_ENGINES[id];
    items.push({ id, name: engineName({ id, key: e.key, name: e.name }), template: e.template, builtin: true });
  }
  for (const e of (search.customEngines || [])) {
    if (!e || !e.id) continue;
    items.push({ id: e.id, name: engineName({ id: e.id, name: e.name }), template: e.template, builtin: false });
  }
  const order = Array.isArray(search.engineOrder) ? search.engineOrder : [];
  const pos = new Map(order.map((id, i) => [id, i]));
  items.sort((a, b) => {
    const pa = pos.has(a.id) ? pos.get(a.id) : 1000 + items.findIndex((x) => x.id === a.id);
    const pb = pos.has(b.id) ? pos.get(b.id) : 1000 + items.findIndex((x) => x.id === b.id);
    return pa - pb;
  });
  return items;
}
function validateEngineTemplate(tpl) {
  const raw = String(tpl || '').trim();
  if (!raw) return { ok: false, error: 'Укажите шаблон URL' };
  if (raw.length > 500) return { ok: false, error: 'Слишком длинный шаблон URL' };
  if (!/%s/.test(raw)) return { ok: false, error: 'В шаблоне должен быть %s' };
  for (const bad of ['javascript:', 'data:', 'file:', 'vbscript:']) if (raw.toLowerCase().startsWith(bad)) return { ok: false, error: 'Недопустимая схема URL' };
  let u;
  try { u = new URL(raw.replace(/%s/g, 'test')); } catch { return { ok: false, error: 'Некорректный URL-шаблон' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: 'Только http или https' };
  return { ok: true };
}
function getEngine() {
  const s = state.settings || {};
  const custom = (((s.search && s.search.customEngines) || [])).find((e) => e.id === (s.search && s.search.engine));
  if (custom) return custom;
  const id = (s.search && s.search.engine) || 'duckduckgo';
  return { id, ...(BUILTIN_ENGINES[id] || BUILTIN_ENGINES.duckduckgo) };
}
function searchUrlFor(q) { return getEngine().template.split('%s').join(encodeURIComponent(q)); }
function parseInternalRoute(url) {
  const m = String(url || '').match(/^qsdec:\/\/([a-z-]+)/i);
  const r = m ? m[1].toLowerCase() : null;
  return r && INTERNAL_TITLE_KEYS[r] ? r : null;
}
function normalizeInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^qsdec:\/\//i.test(s)) { const r = parseInternalRoute(s); return r ? 'qsdec://' + r : null; }
  if (/^(https?|about|data|view-source):/i.test(s)) return s;
  if (/^(mailto|tel|magnet):/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) { try { return new URL(s).href; } catch { return null; } }
  if (/\s/.test(s)) return searchUrlFor(s);
  if (/^localhost(:\d+)?(\/.*)?$/i.test(s) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(s)) return 'http://' + s;
  const first = s.split(/[\/?#:]/)[0];
  if (first.includes('.')) {
    const tld = first.split('.').pop();
    if (/^[a-zA-Zа-яА-Я]{2,}$/.test(tld) || /^xn--[a-z0-9-]+$/i.test(tld)) return 'https://' + s;
  }
  return searchUrlFor(s);
}

// ---------------------------------------------------------------------------
// Темы
// ---------------------------------------------------------------------------
const THEME_PRESETS = {
  dark: { bg: '#0f0d1a', surface: '#171428', text: '#ece9ff', accent: '#8b5cf6', accent2: '#22d3ee' },
  light: { bg: '#f4f2fb', surface: '#ffffff', text: '#1c1830', accent: '#7c3aed', accent2: '#0891b2' },
  custom: { bg: '#0c0920', surface: '#171038', text: '#f1ecff', accent: '#8b5cf6', accent2: '#22d3ee' },
  ocean: { bg: '#071322', surface: '#0f2438', text: '#e6f4ff', accent: '#38bdf8', accent2: '#2dd4bf' },
  forest: { bg: '#0b1711', surface: '#14271c', text: '#e7f5ea', accent: '#34d399', accent2: '#a3e635' },
  rose: { bg: '#1c0f17', surface: '#2a1622', text: '#fce8f0', accent: '#fb7185', accent2: '#c084fc' },
};
const CB_MATRICES = {
  protanopia: '0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0',
  deuteranopia: '0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0',
  tritanopia: '0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0',
  achromatopsia: '0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0 0 0 1 0',
};
function hexToRgb(h) {
  h = String(h || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
function mix(a, b, k) { const A = hexToRgb(a); const B = hexToRgb(b); return rgbToHex(A.r + (B.r - A.r) * k, A.g + (B.g - A.g) * k, A.b + (B.b - A.b) * k); }
function alpha(hex, a) { const c = hexToRgb(hex); return `rgba(${c.r},${c.g},${c.b},${a})`; }
function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function v13CropStyle(crop, cw, ch) {
  try {
    if (!crop || typeof crop !== 'object') return null;
    const W = Number(crop.imgW) || 0, H = Number(crop.imgH) || 0;
    if (!(W > 0) || !(H > 0) || !(cw > 0) || !(ch > 0)) return null;
    const x = Math.max(0, Math.min(1, Number(crop.x) || 0));
    const y = Math.max(0, Math.min(1, Number(crop.y) || 0));
    const w = Math.max(0.01, Math.min(1 - x, Number(crop.w) || 1));
    const h = Math.max(0.01, Math.min(1 - y, Number(crop.h) || 1));
    const cwSrc = w * W, chSrc = h * H;
    if (!(cwSrc > 0) || !(chSrc > 0)) return null;
    const scale = Math.max(cw / cwSrc, ch / chSrc);
    const rw = W * scale, rh = H * scale;
    const left = cw / 2 - (x * W + cwSrc / 2) * scale;
    const top = ch / 2 - (y * H + chSrc / 2) * scale;
    return { size: rw.toFixed(2) + 'px ' + rh.toFixed(2) + 'px', pos: left.toFixed(2) + 'px ' + top.toFixed(2) + 'px' };
  } catch { return null; }
}
let v13BgResizeT = null;
function scheduleV13BgRefresh() {
  try { clearTimeout(v13BgResizeT); v13BgResizeT = setTimeout(() => { try { if (state.settings) applyTheme(); } catch {} }, 120); } catch {}
}
function computePalette() {
  const s = state.settings || {};
  const mode = (s.theme && s.theme.mode) || 'dark';
  const preset = THEME_PRESETS[mode] || THEME_PRESETS.dark;
  const ap = (s.v13 && s.v13.appearance) || {};
  const hx = (v, fb) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fb);
  const base = Object.assign({}, preset, {
    bg: hx(ap.bg, preset.bg), surface: hx(ap.surface, preset.surface), text: hx(ap.text, preset.text),
    accent: hx(ap.accent, preset.accent), accent2: hx(ap.accent2, preset.accent2 || preset.accent),
  });
  const isLight = luminance(base.bg) > 0.45;
  const a11y = s.accessibility || {};
  const brand = mode === 'custom';
  const p = {};
  p.bg = base.bg; p.surface = base.surface; p.text = base.text; p.accent = base.accent;
  p.accent2 = base.accent2 || mix(base.accent, '#22d3ee', 0.5);
  p.ntA = mix(base.bg, base.accent, brand ? 0.34 : isLight ? 0.16 : 0.2);
  p.ntB = mix(base.bg, base.accent2, brand ? 0.26 : isLight ? 0.12 : 0.14);
  p.surface2 = mix(base.surface, base.text, isLight ? 0.055 : 0.085);
  p.surface3 = mix(base.surface, base.text, isLight ? 0.12 : 0.17);
  p.border = hx(ap.border, mix(base.surface, base.text, isLight ? 0.11 : 0.13));
  p.borderStrong = mix(base.surface, base.text, isLight ? 0.23 : 0.26);
  p.textDim = mix(base.text, base.bg, 0.42);
  p.textFaint = mix(base.text, base.bg, 0.62);
  p.onAccent = luminance(base.accent) > 0.6 ? '#141021' : '#ffffff';
  p.warning = isLight ? '#b45309' : '#fbbf24';
  p.warningBg = isLight ? '#fdf0d5' : '#4a3410';
  p.warningText = isLight ? '#6b4206' : '#ffe6b0';
  p.danger = isLight ? '#dc2626' : '#f87171';
  p.ok = isLight ? '#059669' : '#34d399';
  p.accentSoft = alpha(base.accent, isLight ? 0.14 : 0.18);
  p.dangerSoft = alpha(p.danger, 0.14);
  p.shadow = isLight ? '0 14px 40px rgba(30, 20, 60, .16)' : '0 16px 44px rgba(0, 0, 0, .5)';
  if (a11y.contrast) {
    p.textDim = base.text;
    p.textFaint = mix(base.text, base.bg, 0.3);
    p.border = mix(base.surface, base.text, 0.45);
    p.borderStrong = mix(base.surface, base.text, 0.72);
  }
  return p;
}
function applyAccessibilityChrome() {
  const a = (state.settings && state.settings.accessibility) || {};
  const cb = ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'].includes(a.colorBlind) ? a.colorBlind : '';
  document.documentElement.dataset.cb = cb;
  if (document.body) {
    document.body.classList.toggle('a11y-dyslexia', !!a.dyslexia);
    document.body.classList.toggle('a11y-keyboard', !!a.keyboardNav);
  }
  try { if (P && P.setHostZoom) P.setHostZoom((Number(a.uiScale) || 100) / 100); } catch {}
}
function applyTheme() {
  if (!state.settings) return;
  const p = computePalette();
  const r = document.documentElement.style;
  const map = {
    '--bg': p.bg, '--surface': p.surface, '--surface-2': p.surface2, '--surface-3': p.surface3,
    '--border': p.border, '--border-strong': p.borderStrong, '--text': p.text, '--text-dim': p.textDim,
    '--text-faint': p.textFaint, '--accent': p.accent, '--accent-2': p.accent2, '--accent-soft': p.accentSoft,
    '--on-accent': p.onAccent, '--danger': p.danger, '--danger-soft': p.dangerSoft, '--warning': p.warning,
    '--warning-bg': p.warningBg, '--warning-text': p.warningText, '--ok': p.ok, '--shadow': p.shadow,
    '--nt-a': p.ntA, '--nt-b': p.ntB,
  };
  for (const k of Object.keys(map)) r.setProperty(k, map[k]);
  document.documentElement.dataset.theme = (state.settings.theme && state.settings.theme.mode) || 'dark';
  const nsv = !!(state.settings.nsv && state.settings.nsv.enabled === true);
  const nsvPalette = (state.settings.nsv && state.settings.nsv.palette) || 'aurora';
  const nsvEffects = (state.settings.nsv && state.settings.nsv.effects) || 'full';
  document.documentElement.classList.toggle('nsv', nsv);
  document.documentElement.dataset.nsvPalette = nsvPalette;
  document.documentElement.dataset.nsvEffects = nsvEffects;
  if (document.body) {
    document.body.classList.toggle('nsv', nsv);
    document.body.dataset.nsvPalette = nsvPalette;
    document.body.dataset.nsvEffects = nsvEffects;
  }
  applyAccessibilityChrome();
  try {
    const ap = (state.settings.v13 && state.settings.v13.appearance) || {};
    const cl = document.body && document.body.classList;
    if (cl) {
      ['v13-density-compact', 'v13-density-spacious', 'v13-no-shadows', 'v13-no-anim', 'v13-custom-radius', 'v13-custom-font', 'v13-tabs-square', 'v13-tabs-minimal', 'v13-main-bg', 'v13-side-bg'].forEach((c) => cl.remove(c));
      if (ap.density === 'compact') cl.add('v13-density-compact');
      else if (ap.density === 'spacious') cl.add('v13-density-spacious');
      if (ap.shadows === false) cl.add('v13-no-shadows');
      if (ap.animations === false) cl.add('v13-no-anim');
      const rad = Number(ap.radius) || 0;
      if (rad > 0) { cl.add('v13-custom-radius'); r.setProperty('--v13-radius', rad + 'px'); } else r.removeProperty('--v13-radius');
      if (ap.fontFamily) { cl.add('v13-custom-font'); r.setProperty('--v13-font', '"' + String(ap.fontFamily).replace(/"/g, '') + '", sans-serif'); } else r.removeProperty('--v13-font');
      if (ap.tabStyle === 'square') cl.add('v13-tabs-square');
      else if (ap.tabStyle === 'minimal') cl.add('v13-tabs-minimal');
      const hx = (v, fb) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fb);
      let layer = document.getElementById('v13-bg-layer');
      if (!layer) { layer = document.createElement('div'); layer.id = 'v13-bg-layer'; layer.setAttribute('aria-hidden', 'true'); document.body.insertBefore(layer, document.body.firstChild); }
      const mb = ap.mainBg || {};
      if (mb.mode && mb.mode !== 'theme') {
        let img = 'none', bgSize = mb.fit === 'contain' ? 'contain' : 'cover', bgPos = mb.pos || 'center';
        if (mb.mode === 'gradient') img = 'linear-gradient(135deg, ' + hx(mb.c1, p.bg) + ', ' + hx(mb.c2, p.accent) + ')';
        else if (mb.mode === 'image' && /^data:image\//i.test(String(mb.image || ''))) {
          const dim = Math.max(0, Math.min(0.9, (Number(mb.dim) || 0) / 100));
          img = 'linear-gradient(rgba(0,0,0,' + dim + '), rgba(0,0,0,' + dim + ')), url("' + mb.image + '")';
          const cr = v13CropStyle(mb.crop, layer.clientWidth || (window.innerWidth + 48), layer.clientHeight || (window.innerHeight + 48));
          if (cr) { bgSize = '100% 100%, ' + cr.size; bgPos = '0 0, ' + cr.pos; }
        }
        layer.style.backgroundColor = hx(mb.color, p.bg);
        layer.style.backgroundImage = img;
        layer.style.backgroundSize = bgSize;
        layer.style.backgroundPosition = bgPos;
        layer.style.backgroundRepeat = 'no-repeat';
        layer.style.opacity = String(Math.max(0.3, Math.min(1, (Number(mb.opacity) || 100) / 100)));
        layer.style.filter = 'blur(' + Math.max(0, Math.min(20, Number(mb.blur) || 0)) + 'px)';
        layer.style.display = 'block';
        cl.add('v13-main-bg');
      } else { layer.style.display = 'none'; layer.style.backgroundImage = 'none'; }
      const sb = ap.sideBg || {};
      if (sb.mode && sb.mode !== 'theme') {
        let img = 'none', sideSize = 'cover', sidePos = 'center';
        if (sb.mode === 'gradient') img = 'linear-gradient(135deg, ' + hx(sb.c1, p.surface) + ', ' + hx(sb.c2, p.accent) + ')';
        else if (sb.mode === 'image' && /^data:image\//i.test(String(sb.image || ''))) {
          const dim = Math.max(0, Math.min(0.9, (Number(sb.dim) || 0) / 100));
          img = 'linear-gradient(rgba(0,0,0,' + dim + '), rgba(0,0,0,' + dim + ')), url("' + sb.image + '")';
          const sideEl = document.getElementById('sidebar-panel') || document.getElementById('sidebar');
          const rect = sideEl ? sideEl.getBoundingClientRect() : null;
          const cw = (rect && rect.width) || (state.settings.sidebar && Number(state.settings.sidebar.width)) || 280;
          const ch = (rect && rect.height) || window.innerHeight || 720;
          const cr = v13CropStyle(sb.crop, cw, ch);
          if (cr) { sideSize = '100% 100%, ' + cr.size; sidePos = '0 0, ' + cr.pos; }
        }
        r.setProperty('--v13-side-bg-color', hx(sb.color, p.surface));
        r.setProperty('--v13-side-bg-image', img);
        r.setProperty('--v13-side-bg-size', sideSize);
        r.setProperty('--v13-side-bg-pos', sidePos);
        cl.add('v13-side-bg');
      } else {
        cl.remove('v13-side-bg');
        r.removeProperty('--v13-side-bg-color'); r.removeProperty('--v13-side-bg-image');
        r.removeProperty('--v13-side-bg-size'); r.removeProperty('--v13-side-bg-pos');
      }
      if (!window.__v13BgObs && window.ResizeObserver) {
        try {
          const ro = new ResizeObserver(() => scheduleV13BgRefresh());
          [document.getElementById('sidebar'), document.getElementById('sidebar-panel')].forEach((el) => { if (el) ro.observe(el); });
          window.__v13BgObs = ro;
          window.addEventListener('resize', scheduleV13BgRefresh);
        } catch {}
      }
    }
    if (window.V13 && typeof window.V13.applyLayout === 'function') window.V13.applyLayout();
  } catch (e) { console.error('v13 appearance apply failed', e); }
  try { send('win:theme', { color: nsv ? '#05040f' : p.bg, symbolColor: nsv ? '#eef2ff' : p.text }); } catch {}
}

// ---------------------------------------------------------------------------
// Тосты и модальные окна
// ---------------------------------------------------------------------------
function toast(msg, type = 'info', ms = 3200) {
  const box = $('#toasts'); if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (type || 'info');
  el.textContent = String(msg || '');
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; setTimeout(() => el.remove(), 220); }, ms);
  try {
    const st = window.PA && window.PA.state && window.PA.state.settings;
    if (st && st.accessibility && st.accessibility.ttsUi && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(msg || ''));
      u.lang = (window.PA.state.lang === 'en') ? 'en-US' : 'ru-RU';
      u.rate = Number(st.accessibility.ttsRate) || 1;
      window.speechSynthesis.speak(u);
    }
  } catch {}
}
function closeModal() { const root = $('#modal-root'); if (root) root.innerHTML = ''; }
function confirmModal({ title, text, okLabel, danger }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card"><h3 class="modal-title">${esc(title || '')}</h3>${text ? `<div class="modal-text">${esc(text)}</div>` : ''}<div class="modal-actions"><button class="btn" data-m="cancel">${esc(t('cancel'))}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-m="ok">${esc(okLabel || t('ok'))}</button></div></div></div>`;
    const done = (v) => { document.removeEventListener('keydown', onKey, true); closeModal(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); } };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('[data-m="cancel"]').addEventListener('click', () => done(false));
    root.querySelector('[data-m="ok"]').addEventListener('click', () => done(true));
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done(false); });
    setTimeout(() => { const b = root.querySelector('[data-m="ok"]'); if (b) b.focus(); }, 20);
  });
}
function promptModal({ title, fields = [], okLabel, colors }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    const fieldsHtml = fields.map((f, i) => {
      if (f.type === 'select') return `<div class="form-row"><label class="form-label">${esc(f.label)}</label><select class="select" data-f="${i}">${(f.options || []).map((o) => `<option value="${esc(o.value)}"${o.value === f.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></div>`;
      if (f.type === 'textarea') return `<div class="form-row"><label class="form-label">${esc(f.label)}</label><textarea class="textarea" rows="4" data-f="${i}">${esc(f.value || '')}</textarea></div>`;
      return `<div class="form-row"><label class="form-label">${esc(f.label)}</label><input class="input" data-f="${i}" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}"></div>`;
    }).join('');
    const colorsHtml = Array.isArray(colors) && colors.length ? `<div class="form-row"><label class="form-label">${esc(t('groupColor'))}</label><div class="swatches">${colors.map((c, i) => `<button type="button" class="swatch${i === 0 ? ' active' : ''}" data-color="${esc(c)}" style="background:${esc(c)}"></button>`).join('')}</div></div>` : '';
    root.innerHTML = `<div class="modal-backdrop"><form class="modal-card"><h3 class="modal-title">${esc(title || '')}</h3>${fieldsHtml}${colorsHtml}<div class="modal-actions"><button type="button" class="btn" data-m="cancel">${esc(t('cancel'))}</button><button type="submit" class="btn primary">${esc(okLabel || t('ok'))}</button></div></form></div>`;
    let selectedColor = Array.isArray(colors) && colors.length ? colors[0] : undefined;
    const done = (v) => { document.removeEventListener('keydown', onKey, true); closeModal(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); } };
    document.addEventListener('keydown', onKey, true);
    const form = root.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const values = {};
      fields.forEach((f, i) => { const el = form.querySelector(`[data-f="${i}"]`); values[f.name] = el ? el.value : ''; });
      if (selectedColor !== undefined) values.color = selectedColor;
      done(values);
    });
    root.querySelector('[data-m="cancel"]').addEventListener('click', () => done(null));
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done(null); });
    root.querySelectorAll('.swatch').forEach((s) => s.addEventListener('click', () => { selectedColor = s.dataset.color; root.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('active', x === s)); }));
    setTimeout(() => { const first = form.querySelector('input, textarea'); if (first) first.focus(); }, 20);
  });
}

// ---------------------------------------------------------------------------
// Markdown (безопасный рендер)
// ---------------------------------------------------------------------------
function mdToHtml(src) {
  let text = String(src || '').replace(/\r\n/g, '\n');
  const blocks = [];
  text = text.replace(/```([\s\S]*?)```/g, (_, code) => { blocks.push(code.replace(/^\n+|\n+$/g, '')); return '\u0000CB' + (blocks.length - 1) + '\u0000'; });
  const tb = [];
  text = text.replace(/(^|\n)(\|[^\n]+\|\n\|[ :|\-]+\|\n(?:\|[^\n]*\|\n?)+)/g, (m, lead, block) => {
    const rows = block.trim().split('\n').filter((l) => l.trim());
    if (rows.length < 2) return m;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    let h = '<table class="v11-table"><thead><tr>' + cells(rows[0]).map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>';
    for (const r of rows.slice(2)) h += '<tr>' + cells(r).map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>';
    h += '</tbody></table>';
    tb.push(h); return lead + '\u0000TB' + (tb.length - 1) + '\u0000\n';
  });
  text = text.replace(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/gm, (m, mk, body) => {
    const b = esc(body);
    tb.push('<div class="v11-task"><input type="checkbox" class="v11-task-cb" data-v11-task-text="' + b.replace(/"/g, '&quot;') + '"' + (mk.trim() ? ' checked' : '') + '><span>' + b + '</span></div>');
    return '\u0000TB' + (tb.length - 1) + '\u0000\n';
  });
  let html = esc(text);
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  html = html.replace(/^### (.*)$/gm, '<h3>$1</h3>').replace(/^## (.*)$/gm, '<h2>$1</h2>').replace(/^# (.*)$/gm, '<h1>$1</h1>');
  html = html.replace(/^\s*&gt;\s?(.*)$/gm, '<blockquote>$1</blockquote>');
  html = html.replace(/^\s*[-*]\s+(.*)$/gm, '<li>$1</li>');
  html = html.replace(/(?:<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`);
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  html = html.replace(/^---+$/gm, '<hr>');
  const lines = html.split('\n'); const out = []; let para = [];
  const flush = () => { if (para.length) { out.push(`<p>${para.join('<br>')}</p>`); para = []; } };
  for (const ln of lines) {
    const tr = ln.trim();
    if (/^<(h[1-6]|ul|ol|li|blockquote|pre|hr)/.test(tr) || /^\u0000CB\d+\u0000$/.test(tr) || /^\u0000TB\d+\u0000$/.test(tr)) { flush(); out.push(ln); }
    else if (tr === '') flush();
    else para.push(ln);
  }
  flush();
  return out.join('\n').replace(/\u0000CB(\d+)\u0000/g, (_, i) => `<pre><code>${esc(blocks[Number(i)] || '')}</code></pre>`).replace(/\u0000TB(\d+)\u0000/g, (_, i) => tb[Number(i)] || '');
}

// ---------------------------------------------------------------------------
// Горячие клавиши — метаданные
// ---------------------------------------------------------------------------
const HOTKEY_ACTIONS = [
  { id: 'newTab', key: 'hkNewTab', accel: 'Ctrl+T' }, { id: 'closeTab', key: 'hkCloseTab', accel: 'Ctrl+W' },
  { id: 'reopenClosed', key: 'hkReopenClosed', accel: 'Ctrl+Shift+T' }, { id: 'newPrivate', key: 'hkNewPrivate', accel: 'Ctrl+Shift+N' },
  { id: 'focusAddress', key: 'hkFocusAddress', accel: 'Ctrl+L' }, { id: 'reload', key: 'hkReload', accel: 'Ctrl+R' },
  { id: 'find', key: 'hkFind', accel: 'Ctrl+F' }, { id: 'bookmark', key: 'hkBookmark', accel: 'Ctrl+D' },
  { id: 'history', key: 'hkHistory', accel: 'Ctrl+H' }, { id: 'downloads', key: 'hkDownloads', accel: 'Ctrl+J' },
  { id: 'nextTab', key: 'hkNextTab', accel: 'Ctrl+Tab' }, { id: 'prevTab', key: 'hkPrevTab', accel: 'Ctrl+Shift+Tab' },
  ...Array.from({ length: 9 }, (_, i) => ({ id: 'tab' + (i + 1), key: 'hkTabN', accel: 'Alt+' + (i + 1), tabIndex: i + 1 })),
  { id: 'zoomIn', key: 'hkZoomIn', accel: 'Ctrl+=' }, { id: 'zoomOut', key: 'hkZoomOut', accel: 'Ctrl+-' },
  { id: 'zoomReset', key: 'hkZoomReset', accel: 'Ctrl+0' }, { id: 'fullscreen', key: 'hkFullscreen', accel: 'F11' },
  { id: 'back', key: 'hkBack', accel: 'Alt+Left' }, { id: 'forward', key: 'hkForward', accel: 'Alt+Right' },
  { id: 'energyToggle', key: 'hkEnergyToggle', accel: 'Ctrl+Shift+E' },
  { id: 'a11yPanel', key: 'hkA11yPanel', accel: 'Ctrl+Shift+A' },
  { id: 'panic', key: 'hkPanic', accel: 'Ctrl+Alt+P' },
  { id: 'engineSwitch', key: 'hkEngineSwitch', accel: 'Ctrl+Shift+Q' },
  { id: 'screenshot', key: 'hkScreenshot', accel: 'Ctrl+Shift+S' },
  { id: 'mediaPlay', key: 'hkMediaPlay', accel: 'Ctrl+Shift+Space' },
  { id: 'mediaNext', key: 'hkMediaNext', accel: 'Ctrl+Shift+Right' },
  { id: 'mediaPrev', key: 'hkMediaPrev', accel: 'Ctrl+Shift+Left' },
  ...Array.from({ length: 9 }, (_, i) => ({ id: 'quickLink' + (i + 1), key: 'hkQuickLinkN', accel: 'Ctrl+Shift+' + (i + 1), tabIndex: i + 1 })),
];
function hotkeyDefaults() {
  const out = {};
  for (const a of HOTKEY_ACTIONS) out[a.id] = { accel: a.accel, enabled: true };
  return out;
}

window.PA = {
  state, t, effectiveLang, esc, uid, svg, hostOf, letterFor, colorFor, isSafeFavicon, faviconHtml, hashStr,
  fmtTime, fmtDateFull, fmtDateLong, fmtDateTime, fmtBytes, routeIcon, INTERNAL_TITLE_KEYS,
  BUILTIN_ENGINES, engineName, allEngines, validateEngineTemplate, getEngine, searchUrlFor, normalizeInput, parseInternalRoute,
  THEME_PRESETS, CB_MATRICES, computePalette, applyTheme, applyAccessibilityChrome,
  toast, confirmModal, promptModal, mdToHtml, invoke, send,
  HOTKEY_ACTIONS, hotkeyDefaults,
};
