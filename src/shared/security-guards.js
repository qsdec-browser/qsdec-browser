'use strict';
// QSDEC Browser 1.5.0 — единые проверки URL, загрузок и Custom DoH (SEC-06, SEC-08, SEC-10).
// Чистый Node-модуль без зависимостей от Electron, пригодный для unit-тестов.

const MAX_URL_LEN = 2048;

const INTERNAL_ROUTES = new Set([
  'newtab', 'settings', 'history', 'bookmarks', 'downloads', 'notes',
  'security', 'citations', 'search-compare', 'passwords',
]);

// Расширения, которые Windows может исполнять/запускать через обработчик (SEC-06).
const DANGEROUS_DOWNLOAD_EXTS = new Set([
  'exe', 'com', 'bat', 'cmd', 'scr', 'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'js', 'jse',
  'wsf', 'wsh', 'lnk', 'msi', 'msp', 'reg', 'cpl', 'jar', 'hta', 'pif', 'scf', 'gadget',
  'application', 'appref-ms', 'url', 'xll', 'dll', 'msc', 'msix', 'appx', 'ws', 'wsc',
  'vb', 'vba', 'mst', 'mde', 'mdt', 'ops', 'prf', 'sys', 'ocx', 'shb', 'shs', 'inf',
]);

function hasControlChars(s) {
  return /[\x00-\x1f\x7f]/.test(s);
}

function isHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || s.length > MAX_URL_LEN || hasControlChars(s)) return false;
  if (/\s/.test(s)) return false;
  let u;
  try { u = new URL(s); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (!u.hostname) return false;
  return true;
}

function isAllowedExternalUrl(raw) {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || s.length > MAX_URL_LEN || hasControlChars(s) || /\s/.test(s)) return false;
  if (/^(mailto:|tel:|magnet:)/i.test(s)) return true;
  return isHttpUrl(s);
}

// Возвращает { ok, kind: 'web' | 'internal' | 'external', url } либо { ok:false, error }.
function checkTabUrl(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'URL должен быть строкой' };
  let s = raw.trim();
  if (!s || s.length > MAX_URL_LEN || hasControlChars(s)) return { ok: false, error: 'Некорректный URL' };
  if (s.startsWith('//')) s = 'https:' + s;
  if (/^qsdec:\/\//i.test(s)) {
    const route = parseInternalRoute(s);
    if (!route) return { ok: false, error: 'Недопустимый внутренний маршрут' };
    return { ok: true, kind: 'internal', route, url: 'qsdec://' + route };
  }
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (m) {
    const scheme = m[1].toLowerCase();
    if (scheme === 'http' || scheme === 'https') {
      if (!isHttpUrl(s)) return { ok: false, error: 'Некорректный HTTP(S) URL' };
      return { ok: true, kind: 'web', url: s };
    }
    if (scheme === 'mailto' || scheme === 'tel' || scheme === 'magnet') {
      if (/\s/.test(s)) return { ok: false, error: 'Некорректный внешний URL' };
      return { ok: true, kind: 'external', url: s };
    }
    return { ok: false, error: 'Схема запрещена: ' + scheme };
  }
  return { ok: false, error: 'URL без схемы' };
}

function parseInternalRoute(raw) {
  const m = String(raw || '').match(/^qsdec:\/\/([a-z-]+)(\/[A-Za-z0-9_\-./?=&%]*)?$/i);
  if (!m) return null;
  const r = m[1].toLowerCase();
  return INTERNAL_ROUTES.has(r) ? r : null;
}

function isEpubPath(filePath) {
  return typeof filePath === 'string' && /\.epub$/i.test(filePath.trim());
}

// Проверка опасного типа файла по имени (последнее расширение + все сегменты после первой точки,
// двойные расширения, регистр, завершающие точки/пробелы, ADS-поток).
function isDangerousDownloadPath(filePath) {
  if (typeof filePath !== 'string' || !filePath) return false;
  let base = filePath.replace(/\\/g, '/').split('/').pop() || '';
  // Срезаем возможный ADS-поток (имя:поток) — опасность определяем по части до двоеточия.
  const colon = base.indexOf(':');
  if (colon > 0) base = base.slice(0, colon);
  base = base.replace(/[ .]+$/g, '').trim();
  if (!base) return false;
  const parts = base.toLowerCase().split('.');
  if (parts.length < 2) return false;
  for (const ext of parts.slice(1)) {
    if (!ext) continue;
    if (DANGEROUS_DOWNLOAD_EXTS.has(ext)) return true;
  }
  return false;
}

function isPrivateOrLocalHost(hostRaw) {
  const h = String(hostRaw || '').replace(/^\[|\]$/g, '').toLowerCase().replace(/\.+$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
  if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
  if (h.includes(':')) {
    // IPv6: fc00::/7 (ULA), fe80::/10 (link-local), ::ffff:a.b.c.d (IPv4-mapped)
    if (/^(fc|fd)[0-9a-f]{2}:/.test(h)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(h)) return true;
    const v4 = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(h);
    if (v4) return isPrivateOrLocalHost(v4[1]);
    return false;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  return false;
}

// Проверка пользовательского DoH URL (SEC-08): только https, без учётных данных,
// запрещены localhost/loopback/private/link-local и управляющие символы.
function validateCustomDohUrl(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'Некорректный адрес DoH' };
  const s = raw.trim();
  if (!s || s.length > 300 || hasControlChars(s) || /\s/.test(s)) return { ok: false, error: 'Некорректный адрес DoH' };
  let u;
  try { u = new URL(s); } catch { return { ok: false, error: 'Некорректный URL DoH' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'Требуется HTTPS для DoH' };
  if (u.username || u.password) return { ok: false, error: 'URL с логином и паролем запрещён' };
  if (!u.hostname) return { ok: false, error: 'URL без хоста' };
  if (u.port) {
    const p = Number(u.port);
    if (!Number.isInteger(p) || p < 1 || p > 65535 || p === 25 || p === 23) return { ok: false, error: 'Недопустимый порт DoH' };
  }
  if (u.hash) return { ok: false, error: 'Фрагмент в URL DoH недопустим' };
  if (isPrivateOrLocalHost(u.hostname)) return { ok: false, error: 'Локальные и частные адреса DoH запрещены' };
  if (!u.pathname || u.pathname === '/') return { ok: false, error: 'Укажите путь DoH-эндпоинта' };
  return { ok: true, url: u.href };
}

function splitCustomDohServers(raw) {
  const list = String(raw || '').split(/[\s,]+/).filter(Boolean).slice(0, 8);
  const out = [];
  for (const item of list) {
    const v = validateCustomDohUrl(item);
    if (!v.ok) return { ok: false, error: v.error, servers: [] };
    if (!out.includes(v.url)) out.push(v.url);
    if (out.length >= 4) break;
  }
  if (!out.length) return { ok: false, error: 'Не указан сервер DoH', servers: [] };
  return { ok: true, servers: out };
}

// Для main-процесса: оригинальный прелоад webview должен быть только нашим файлом.
function isAllowedWebviewPreloadUrl(preloadUrl) {
  const s = String(preloadUrl || '').replace(/\\/g, '/').toLowerCase();
  return s.endsWith('/src/preload/webview-preload.js') || s.endsWith('/app.asar/src/preload/webview-preload.js') || s.endsWith('/resources/app/src/preload/webview-preload.js');
}

module.exports = {
  MAX_URL_LEN,
  INTERNAL_ROUTES,
  DANGEROUS_DOWNLOAD_EXTS,
  isHttpUrl,
  isAllowedExternalUrl,
  checkTabUrl,
  parseInternalRoute,
  isEpubPath,
  isDangerousDownloadPath,
  isPrivateOrLocalHost,
  validateCustomDohUrl,
  splitCustomDohServers,
  isAllowedWebviewPreloadUrl,
};
