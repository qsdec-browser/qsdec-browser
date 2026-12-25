'use strict';
const { ipcMain, dialog, BrowserWindow, webContents, nativeImage, net, clipboard, app, Notification, session } = require('electron');
const fs = require('fs');
const path = require('path');
const safeNet = require('./safe-net');
const safeFs = require('./safe-fs');
const extGuard = require('./extensions-guard');
const lsCrypto = require('../shared/localsync-crypto');
const zlib = require('zlib');
const http = require('http');
const https = require('https');
const { Vault } = require('./vault');

let ctx = null;
let vault = null;
const confirmedLocalSyncOrigins = new Set();

function getVault() {
  if (!vault) vault = new Vault(ctx.getProfileDir());
  return vault;
}

async function fetchJson(url) {
  const r = await safeNet.safeRequest(url, { requireHttps: true, maxBytes: 4 * 1024 * 1024, timeoutMs: 20000, maxRedirects: 3 });
  if (!r.ok) throw new Error(r.status ? ('HTTP ' + r.status) : (r.error || 'Ошибка сети'));
  return r.json();
}

function sharedProfile() {
  const s = ctx.store.settings;
  const theme = s.theme && s.theme.mode === 'light' ? 'light' : (s.theme && s.theme.mode === 'custom' ? 'qsdec' : 'dark');
  const eng = String((s.search && s.search.engine) || 'duckduckgo').toLowerCase();
  const searchEngine = ['duckduckgo', 'yandex', 'google', 'bing'].includes(eng) ? eng : 'duckduckgo';
  return {
    app: 'QSDEC Browser',
    sync: 1,
    device: 'PC',
    settings: {
      theme,
      searchEngine,
      adBlockEnabled: !!(s.adblock && s.adblock.enabled),
      loadImages: true,
    },
    bookmarks: (ctx.store.bookmarks || []).filter((b) => b && /^https?:/i.test(String(b.url || ''))).map((b) => ({
      url: b.url,
      title: b.title || b.url,
      folder: b.folder === 'bar' ? 'Панель закладок' : 'Общие',
    })),
    notes: (ctx.store.notes || []).filter((n) => n && typeof n === 'object').map((n) => ({
      title: n.title || '',
      body: n.body || '',
      createdAt: Number(n.createdAt) || Date.now(),
      updatedAt: Number(n.updatedAt) || Date.now(),
    })),
    quickLinks: (s.pinnedQuickLinks || []).filter((q) => q && /^https?:/i.test(String(q.url || ''))).map((q) => {
      const title = q.title || q.url;
      return { title, url: q.url, color: '#7C3AED', letter: String(title).slice(0, 1).toUpperCase() };
    }),
  };
}

// ---- SEC-03: фильтрация, diff и безопасное объединение данных LocalSync ----
function cleanSharedProfile(data) {
  if (!data || typeof data !== 'object') throw new Error('Некорректные данные синхронизации');
  const out = { settings: {}, bookmarks: [], notes: [], quickLinks: [] };
  const st = (data.settings && typeof data.settings === 'object') ? data.settings : {};
  if (['light', 'dark', 'qsdec'].includes(st.theme)) out.settings.theme = st.theme;
  if (['duckduckgo', 'yandex', 'google', 'bing'].includes(st.searchEngine)) out.settings.searchEngine = st.searchEngine;
  if (typeof st.adBlockEnabled === 'boolean') out.settings.adBlockEnabled = st.adBlockEnabled;
  if (Array.isArray(data.bookmarks)) {
    const seen = new Set();
    for (const b of data.bookmarks) {
      if (!b || typeof b !== 'object' || out.bookmarks.length >= 1000) continue;
      const url = String(b.url || '').trim();
      if (!/^https?:\/\//i.test(url) || url.length > 2048 || seen.has(url)) continue;
      seen.add(url);
      out.bookmarks.push({ url, title: String(b.title || url).slice(0, 500) });
    }
  }
  if (Array.isArray(data.notes)) {
    for (const n of data.notes) {
      if (!n || typeof n !== 'object' || out.notes.length >= 1000) continue;
      const title = String(n.title || '').slice(0, 500); const body = String(n.body || '').slice(0, 200000);
      if (!title && !body) continue;
      out.notes.push({ title, body, createdAt: Number(n.createdAt) || Date.now(), updatedAt: Number(n.updatedAt) || Date.now() });
    }
  }
  if (Array.isArray(data.quickLinks)) {
    const seen = new Set();
    for (const q of data.quickLinks) {
      if (!q || typeof q !== 'object' || out.quickLinks.length >= 40) continue;
      const url = String(q.url || '').trim();
      if (!/^https?:\/\//i.test(url) || url.length > 2048 || seen.has(url)) continue;
      seen.add(url);
      out.quickLinks.push({ url, title: String(q.title || url).slice(0, 300) });
    }
  }
  return out;
}

function buildSyncPreview(incoming) {
  const s = ctx.store.settings || {};
  const localB = Array.isArray(ctx.store.bookmarks) ? ctx.store.bookmarks : [];
  const localN = Array.isArray(ctx.store.notes) ? ctx.store.notes : [];
  const localQ = Array.isArray(s.pinnedQuickLinks) ? s.pinnedQuickLinks : [];
  const haveB = new Set(localB.map((b) => String((b && b.url) || '')));
  const addB = incoming.bookmarks.filter((b) => !haveB.has(b.url)).length;
  const noteKey = (n) => String((n && n.title) || '') + '\u0000' + String((n && n.body) || '');
  const haveN = new Set(localN.map(noteKey));
  const addN = incoming.notes.filter((n) => !haveN.has(noteKey(n))).length;
  const haveQ = new Set(localQ.map((q) => String((q && q.url) || '')));
  const addQ = incoming.quickLinks.filter((q) => !haveQ.has(q.url)).length;
  const changes = [];
  const curTheme = s.theme && s.theme.mode === 'light' ? 'light' : (s.theme && s.theme.mode === 'custom' ? 'qsdec' : 'dark');
  if (incoming.settings.theme && incoming.settings.theme !== curTheme) changes.push('тема → ' + incoming.settings.theme);
  if (incoming.settings.searchEngine && incoming.settings.searchEngine !== String((s.search && s.search.engine) || 'duckduckgo').toLowerCase()) changes.push('поисковик → ' + incoming.settings.searchEngine);
  if (typeof incoming.settings.adBlockEnabled === 'boolean' && incoming.settings.adBlockEnabled !== !!(s.adblock && s.adblock.enabled)) changes.push('блокировщик → ' + (incoming.settings.adBlockEnabled ? 'вкл' : 'выкл'));
  const detail = [
    'Закладки: +' + addB + ' новых (локально ' + localB.length + ', получено ' + incoming.bookmarks.length + ')',
    'Заметки: +' + addN + ' новых (локально ' + localN.length + ', получено ' + incoming.notes.length + ')',
    'Быстрые ссылки: +' + addQ + ' новых (получено ' + incoming.quickLinks.length + ')',
    changes.length ? ('Настройки: ' + changes.join(', ')) : 'Настройки: изменений нет',
    'Локальные данные не удаляются — выполняется объединение.',
  ].join('\n');
  return { addB, addN, addQ, changes, detail };
}

// Безопасное объединение вместо молчаливой замены локальных закладок/заметок.
function applySharedProfile(data) {
  const incoming = cleanSharedProfile(data);
  const now = Date.now();
  const localB = Array.isArray(ctx.store.bookmarks) ? ctx.store.bookmarks : [];
  const seenB = new Set(localB.map((b) => String((b && b.url) || '')));
  const mergedB = localB.slice();
  for (const b of incoming.bookmarks) {
    if (seenB.has(b.url) || mergedB.length >= 5000) continue;
    seenB.add(b.url);
    mergedB.push({ id: 'b_' + now.toString(36) + '_' + mergedB.length + '_' + Math.random().toString(36).slice(2, 6), url: b.url, title: b.title, folder: 'other', createdAt: now });
  }
  ctx.store.bookmarks = mergedB;
  try { ctx.store._write('bookmarks.json', ctx.store.bookmarks); } catch {}
  const localN = Array.isArray(ctx.store.notes) ? ctx.store.notes : [];
  const noteKey = (n) => String((n && n.title) || '') + '\u0000' + String((n && n.body) || '');
  const seenN = new Set(localN.map(noteKey));
  const mergedN = localN.slice();
  for (const n of incoming.notes) {
    const key = noteKey(n);
    if (seenN.has(key) || mergedN.length >= 2000) continue;
    seenN.add(key);
    mergedN.push({ id: 'n_' + now.toString(36) + '_' + mergedN.length + '_' + Math.random().toString(36).slice(2, 6), title: n.title, body: n.body, createdAt: n.createdAt, updatedAt: n.updatedAt });
  }
  ctx.store.notes = mergedN;
  try { ctx.store._write('notes.json', ctx.store.notes); } catch {}
  const patch = {};
  if (incoming.settings.theme) patch.theme = { mode: incoming.settings.theme === 'light' ? 'light' : (incoming.settings.theme === 'qsdec' ? 'custom' : 'dark') };
  if (incoming.settings.searchEngine) patch.search = { engine: incoming.settings.searchEngine };
  if (typeof incoming.settings.adBlockEnabled === 'boolean' && ctx.store.settings.adblock) patch.adblock = { enabled: incoming.settings.adBlockEnabled };
  const localQ = Array.isArray(ctx.store.settings.pinnedQuickLinks) ? ctx.store.settings.pinnedQuickLinks : [];
  const qSeen = new Set(localQ.map((q) => String((q && q.url) || '')));
  const mergedQ = localQ.slice();
  for (const q of incoming.quickLinks) { if (qSeen.has(q.url) || mergedQ.length >= 40) continue; qSeen.add(q.url); mergedQ.push({ url: q.url, title: q.title }); }
  patch.pinnedQuickLinks = mergedQ;
  ctx.store.updateSettings(patch);
  broadcastProfile();
  return { bookmarks: mergedB.length, notes: mergedN.length, quickLinks: mergedQ.length };
}

function parseSyncAddress(raw) {
  let s = String(raw || '').trim();
  if (!s) throw new Error('Укажите адрес телефона');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  let u; try { u = new URL(s); } catch { throw new Error('Некорректный адрес LocalSync'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('LocalSync поддерживает только HTTP/HTTPS');
  if (u.username || u.password) throw new Error('Адрес с логином и паролем запрещён');
  if (!u.port) u.port = u.protocol === 'https:' ? '443' : '80';
  const v = safeNet.validateUrlSync(u.origin + '/', { allowLan: true });
  if (!v.ok) throw new Error(v.error);
  return new URL(u.origin);
}

function localsyncPairingFile() { return path.join(ctx.getProfileDir(), 'localsync-pairing.json'); }
function readPairings() { try { const j = JSON.parse(fs.readFileSync(localsyncPairingFile(), 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } }
function writePairings(p) { try { fs.writeFileSync(localsyncPairingFile(), JSON.stringify(p), { mode: 0o600 }); } catch {} }

async function confirmLocalSync(e, address, key) {
  const u = parseSyncAddress(address);
  const origin = u.origin;
  const fp = lsCrypto.fingerprint(key);
  const cacheKey = origin + '|' + fp;
  if (confirmedLocalSyncOrigins.has(cacheKey)) return origin;
  const win = BrowserWindow.fromWebContents(e.sender);
  const opts = {
    type: 'question', buttons: ['Подключиться', 'Отмена'], defaultId: 1, cancelId: 1, noLink: true,
    title: 'LocalSync',
    message: 'Подключиться к устройству в локальной сети ' + origin + '?',
    detail: 'Отпечаток сопряжения: ' + fp + '\nПодключение разрешено только к этому адресу с этим кодом до конца сеанса. Данные подписываются HMAC; при HTTP канал не шифруется — используйте доверенную сеть.',
  };
  const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
  if (r.response !== 0) { const err = new Error('Подключение отклонено пользователем'); err.code = 'LOCALSYNC_CANCELED'; throw err; }
  confirmedLocalSyncOrigins.add(cacheKey);
  const pairings = readPairings();
  pairings[origin] = { fingerprint: fp, updatedAt: Date.now() };
  writePairings(pairings);
  return origin;
}

async function syncRequest(address, pathname, method, bodyObj, key, code) {
  const base = parseSyncAddress(address).origin;
  const body = bodyObj ? JSON.stringify(bodyObj) : undefined;
  const bodyBuf = body ? Buffer.from(body, 'utf8') : Buffer.alloc(0);
  const m = String(method || 'GET').toUpperCase();
  const headers = Object.assign({ Accept: 'application/json' }, lsCrypto.buildHeaders(key, m, pathname, bodyBuf, code || ''));
  if (body) headers['Content-Type'] = 'application/json';
  const r = await safeNet.safeRequest(base + pathname, { allowLan: true, requireHttps: false, method: m, headers, body: bodyBuf.length ? bodyBuf : undefined, maxBytes: 4 * 1024 * 1024, timeoutMs: 10000, maxRedirects: 0 });
  if (!r.ok) throw new Error(r.status ? ('HTTP ' + r.status) : (r.error || 'Ошибка подключения LocalSync'));
  // Проверка подлинности ответа: nonce должен совпасть, подпись — HMAC над телом ответа.
  const rh = r.headers || {};
  const respNonce = String(rh[lsCrypto.HEADER_NONCE] || '');
  const respSig = String(rh[lsCrypto.HEADER_SIG] || '');
  if (!respNonce || respNonce !== headers[lsCrypto.HEADER_NONCE]) throw new Error('Ответ LocalSync не прошёл проверку подлинности (nonce)');
  const expected = crypto.createHmac('sha256', key).update('RESPONSE\n' + respNonce + '\n').update(r.body || Buffer.alloc(0)).digest('hex');
  const a = Buffer.from(expected, 'utf8'), b = Buffer.from(respSig, 'utf8');
  if (a.length !== b.length || !a.length || !crypto.timingSafeEqual(a, b)) throw new Error('Ответ LocalSync не прошёл проверку HMAC-подписи');
  let json = null; try { json = r.json(); } catch {}
  if (r.status >= 200 && r.status < 300) return json || {};
  throw new Error((json && json.error) || ('HTTP ' + r.status));
}

function buildMultipart(boundary, parts) {
  const chunks = [];
  for (const p of parts) {
    let head = '--' + boundary + '\r\n';
    if (p.filename) head += 'Content-Disposition: form-data; name="' + p.name + '"; filename="' + p.filename + '"\r\nContent-Type: ' + (p.contentType || 'application/octet-stream') + '\r\n\r\n';
    else head += 'Content-Disposition: form-data; name="' + p.name + '"\r\n\r\n';
    chunks.push(Buffer.from(head, 'utf8'));
    chunks.push(Buffer.isBuffer(p.data) ? p.data : Buffer.from(String(p.data == null ? '' : p.data), 'utf8'));
    chunks.push(Buffer.from('\r\n', 'utf8'));
  }
  chunks.push(Buffer.from('--' + boundary + '--\r\n', 'utf8'));
  return Buffer.concat(chunks);
}

async function httpsPost(urlStr, headers, body) {
  const r = await safeNet.safeRequest(urlStr, {
    method: 'POST', headers, body, requireHttps: true, maxRedirects: 0,
    maxBytes: 8 * 1024 * 1024, timeoutMs: 35000,
  });
  if (!r.ok && r.status === undefined) throw new Error(r.error || 'Ошибка загрузки фото');
  return { status: r.status, headers: r.headers, body: r.body ? r.text() : '' };
}

const PHOTO_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function uploadYandexImage(buf) {
  const boundary = '----QSDECBoundary' + Date.now();
  const req = '{"blocks":[{"block":"b-page_type_search-by-image__link"}]}';
  const url = 'https://yandex.ru/images/search?rpt=imageview&format=json&request=' + encodeURIComponent(req);
  const body = buildMultipart(boundary, [
    { name: 'upfile', filename: 'blob', contentType: 'image/jpeg', data: buf },
    { name: 'image_content', data: '' },
  ]);
  const res = await httpsPost(url, {
    'User-Agent': PHOTO_UA,
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'multipart/form-data; boundary=' + boundary,
  }, body);
  const m = /"cbir_id"\s*:\s*"([^"]+)"/.exec(res.body);
  if (m) return 'https://yandex.ru/images/search?rpt=imageview&cbir_id=' + encodeURIComponent(m[1]);
  const re = /"url"\s*:\s*"(https?:[^"]+)"/g;
  let u;
  while ((u = re.exec(res.body))) {
    const cand = u[1].replace(/\\\//g, '/');
    if (cand.includes('cbir') || cand.includes('images/search')) return cand;
  }
  return null;
}

async function uploadGoogleImage(buf) {
  const boundary = '----QSDECBoundary' + Date.now();
  const body = buildMultipart(boundary, [
    { name: 'encoded_image', filename: 'image.jpg', contentType: 'image/jpeg', data: buf },
    { name: 'image_content', data: '' },
  ]);
  const res = await httpsPost('https://www.google.com/searchbyimage/upload', {
    'User-Agent': PHOTO_UA,
    'Content-Type': 'multipart/form-data; boundary=' + boundary,
  }, body);
  const loc = res.headers.location;
  if (loc) {
    try { return new URL(loc, 'https://www.google.com').toString(); } catch {}
  }
  const m = /https:\/\/(?:lens\.google\.com|www\.google\.com)\/(?:uploadbyurl|search)[^"'\s<]+/.exec(res.body);
  if (m) return m[0];
  return null;
}

function broadcastProfile() {
  const s = ctx.store.settings;
  ctx.buildAppMenu();
  ctx.broadcast('settings:changed', s);
  ctx.broadcast('bookmarks:changed', ctx.store.bookmarks);
  ctx.broadcast('notes:changed', ctx.store.notes);
  ctx.broadcast('citations:changed', ctx.store.citations);
}

function register(context) {
  ctx = context;

  // --- Chrome/Edge extensions (unpacked) ---
  // SEC-02: путь принимается только из нативного диалога; никакого allowFileAccess:true;
  // каталог и manifest проверяются (без symlink/junction, корректный manifest_version 2/3).
  async function loadExtensionPath(dir) {
    try {
      const val = extGuard.validateExtensionDir(dir);
      if (!val.ok) return { ok: false, path: typeof dir === 'string' ? path.resolve(dir) : '', error: val.error };
      const already = session.defaultSession.getAllExtensions().find((e) => e.path && path.resolve(e.path).toLowerCase() === val.abs.toLowerCase());
      if (already) return { ok: true, path: val.abs, id: already.id, name: already.name, version: already.version, existing: true };
      const ext = await session.defaultSession.loadExtension(val.abs, { allowFileAccess: false });
      return { ok: true, path: val.abs, id: ext.id, name: ext.name, version: ext.version, permissions: val.manifest.permissions || [] };
    } catch (err) {
      return { ok: false, path: typeof dir === 'string' ? dir : '', error: String((err && err.message) || err) };
    }
  }
  async function syncExtensions() {
    const paths = (ctx.store.settings.extensions && ctx.store.settings.extensions.paths) || [];
    const out = [];
    for (const p of paths) out.push(await loadExtensionPath(p));
    return out;
  }
  ipcMain.handle('extensions:list', () => {
    const paths = (ctx.store.settings.extensions && ctx.store.settings.extensions.paths) || [];
    const loaded = session.defaultSession.getAllExtensions().map((e) => ({ id: e.id, name: e.name, version: e.version, path: e.path || '', description: (e.manifest && e.manifest.description) || '', permissions: Array.isArray(e.manifest && e.manifest.permissions) ? e.manifest.permissions.slice(0, 40) : [] }));
    const disabled = ((ctx.store.settings.v14 && ctx.store.settings.v14.extDisabled) || []).slice();
    return { paths, loaded, disabled };
  });
  ipcMain.handle('extensions:add', async (e) => {
    // Никаких аргументов из IPC: путь возможен только через системный chooser main-процесса.
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: 'Выберите распакованное расширение (папка с manifest.json)', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return { canceled: true };
    const dir = r.filePaths[0];
    const res = await loadExtensionPath(dir);
    if (!res.ok) return res;
    const abs = path.resolve(res.path || dir);
    const paths = ((ctx.store.settings.extensions && ctx.store.settings.extensions.paths) || []).slice();
    if (!paths.some((p) => path.resolve(p).toLowerCase() === abs.toLowerCase())) {
      paths.push(abs);
      const settings = ctx.store.updateSettings({ extensions: { paths } });
      if (ctx.broadcast) ctx.broadcast('settings:changed', settings);
    }
    return { ok: true, extension: res };
  });
  ipcMain.handle('extensions:remove', async (_e, { id } = {}) => {
    const ext = session.defaultSession.getAllExtensions().find((x) => x.id === id);
    if (!ext) return { ok: false, error: 'Расширение не найдено' };
    try { session.defaultSession.removeExtension(id); } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
    const extPath = ext.path ? path.resolve(ext.path).toLowerCase() : '';
    const paths = ((ctx.store.settings.extensions && ctx.store.settings.extensions.paths) || []).filter((p) => path.resolve(p).toLowerCase() !== extPath);
    const settings = ctx.store.updateSettings({ extensions: { paths } });
    if (ctx.broadcast) ctx.broadcast('settings:changed', settings);
    return { ok: true };
  });
  ipcMain.handle('extensions:toggle', async (_e, { id, path: extPath, enable } = {}) => {
    try {
      if (enable) {
        const dir = extGuard.validateExtensionDir(extPath);
        if (!dir.ok) return { ok: false, error: dir.error };
        const res = await loadExtensionPath(dir.abs);
        if (!res.ok) return res;
        const disabled = ((ctx.store.settings.v14 && ctx.store.settings.v14.extDisabled) || []).filter((p) => path.resolve(p).toLowerCase() !== dir.abs.toLowerCase());
        const paths = ((ctx.store.settings.extensions && ctx.store.settings.extensions.paths) || []).slice();
        if (!paths.some((p) => path.resolve(p).toLowerCase() === dir.abs.toLowerCase())) paths.push(dir.abs);
        const settings = ctx.store.updateSettings({ extensions: { paths }, v14: { extDisabled: disabled } });
        if (ctx.broadcast) ctx.broadcast('settings:changed', settings);
        return { ok: true };
      }
      const ext = session.defaultSession.getAllExtensions().find((x) => x.id === id);
      if (!ext) return { ok: false, error: 'Расширение не найдено' };
      const abs = ext.path ? path.resolve(ext.path) : '';
      const paths = ((ctx.store.settings.extensions && ctx.store.settings.extensions.paths) || []).filter((p) => path.resolve(p).toLowerCase() !== abs.toLowerCase());
      const disabled = ((ctx.store.settings.v14 && ctx.store.settings.v14.extDisabled) || []).slice();
      if (abs && !disabled.some((p) => path.resolve(p).toLowerCase() === abs.toLowerCase())) disabled.push(abs);
      try { session.defaultSession.removeExtension(id); } catch {}
      const settings = ctx.store.updateSettings({ extensions: { paths }, v14: { extDisabled: disabled } });
      if (ctx.broadcast) ctx.broadcast('settings:changed', settings);
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('extensions:reload', async () => ({ ok: true, results: await syncExtensions() }));
  setTimeout(() => { syncExtensions().catch(() => {}); }, 800);

  // --- Local AI agent (Ollama, loopback only) ---
  function localEndpoint() {
    const raw = (ctx.store.settings.localai && ctx.store.settings.localai.endpoint) || 'http://127.0.0.1:11434';
    const v = safeNet.validateUrlSync(String(raw), { allowLoopback: true, requireHttps: true, allowLocalHttp: true });
    if (!v.ok) throw new Error(v.error);
    if (!v.local && !(ctx.store.settings.localai && ctx.store.settings.localai.allowRemote === true)) {
      const e = new Error('REMOTE_CONFIRM'); e.code = 'REMOTE_CONFIRM'; e.endpoint = v.endpoint; throw e;
    }
    return { ep: v.endpoint, remote: !v.local, origin: v.origin };
  }
  ipcMain.handle('localai:status', async () => {
    try {
      const { ep, remote } = localEndpoint();
      const res = await safeNet.safeRequest(ep + '/api/tags', { allowLoopback: true, requireHttps: true, allowLocalHttp: true, maxBytes: 2 * 1024 * 1024, timeoutMs: 10000 });
      if (!res.ok) return { ok: false, error: res.status ? ('HTTP ' + res.status) : (res.error || 'Ошибка запроса') };
      const j = res.json();
      return { ok: true, endpoint: ep, remote, models: (j.models || []).map((m) => ({ name: m.name, size: m.size, modified_at: m.modified_at })) };
    } catch (err) {
      if (err && err.code === 'REMOTE_CONFIRM') return { ok: false, error: 'REMOTE_CONFIRM', remote: true, endpoint: err.endpoint || '' };
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
  ipcMain.handle('localai:chat', async (_e, { model, messages } = {}) => {
    try {
      const { ep, remote } = localEndpoint();
      const settingsModel = (ctx.store.settings.localai && ctx.store.settings.localai.model) || '';
      const useModel = String(model || settingsModel || '').trim();
      if (!useModel) return { ok: false, error: 'Не выбрана модель. Установите модель в Ollama и укажите её в настройках.' };
      if (!Array.isArray(messages) || !messages.length) return { ok: false, error: 'Пустой запрос' };
      const res = await safeNet.safeRequest(ep + '/api/chat', { allowLoopback: true, requireHttps: true, allowLocalHttp: true, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: useModel, messages, stream: false }), maxBytes: 4 * 1024 * 1024, timeoutMs: 60000 });
      if (!res.ok) return { ok: false, error: res.status ? ('HTTP ' + res.status) : (res.error || 'Ошибка запроса') };
      const j = res.json();
      return { ok: true, content: (j.message && j.message.content) || '', model: useModel, remote };
    } catch (err) {
      if (err && err.code === 'REMOTE_CONFIRM') return { ok: false, error: 'REMOTE_CONFIRM', remote: true };
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  const localAiStreams = new Map();
  ipcMain.handle('localai:chatStream', async (e, { model, messages, id } = {}) => {
    const sid = String(id || '').slice(0, 64);
    try {
      const { ep, remote } = localEndpoint();
      const settingsModel = (ctx.store.settings.localai && ctx.store.settings.localai.model) || '';
      const useModel = String(model || settingsModel || '').trim();
      if (!useModel) return { ok: false, error: 'Не выбрана модель. Установите модель в Ollama и укажите её в настройках.' };
      if (!Array.isArray(messages) || !messages.length) return { ok: false, error: 'Пустой запрос' };
      if (!sid) return { ok: false, error: 'Не указан идентификатор запроса' };
      const sender = e.sender;
      const send = (payload) => { try { if (sender && !sender.isDestroyed()) sender.send('localai:stream', Object.assign({ id: sid }, payload)); } catch {} };
      (async () => {
        let finished = false;
        try {
          const res = await safeNet.safeRequestStream(ep + '/api/chat', { allowLoopback: true, requireHttps: true, allowLocalHttp: true, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: useModel, messages, stream: true }), timeoutMs: 120000 });
          if (!res.ok) { send({ error: res.error || 'Ошибка запроса', done: true }); return; }
          if (res.status < 200 || res.status >= 300) { try { res.stream.resume(); } catch {} send({ error: 'HTTP ' + res.status, done: true }); return; }
          let aborted = false; let buf = '';
          const handleLine = (line) => {
            const s = String(line || '').trim(); if (!s) return;
            try {
              const j = JSON.parse(s);
              const delta = (j.message && j.message.content) || j.response || '';
              if (delta) send({ delta });
              if (j.done) { finished = true; send({ done: true, model: useModel, remote }); }
            } catch {}
          };
          await new Promise((resolve) => {
            localAiStreams.set(sid, { abort: () => { aborted = true; try { res.stream.destroy(); } catch {} send({ done: true, aborted: true }); resolve(); } });
            res.stream.on('data', (chunk) => {
              if (aborted) return;
              buf += chunk.toString('utf8'); let idx;
              while ((idx = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, idx); buf = buf.slice(idx + 1); handleLine(line); }
            });
            res.stream.on('end', () => {
              if (aborted) { resolve(); return; }
              if (buf) handleLine(buf);
              if (!finished) { finished = true; send({ done: true, model: useModel, remote }); }
              resolve();
            });
            res.stream.on('error', (err) => { if (aborted) resolve(); else { if (!finished) { finished = true; send({ error: String((err && err.message) || err), done: true }); } resolve(); } });
          });
        } catch (err) { if (!finished) send({ error: String((err && err.message) || err), done: true }); }
        finally { localAiStreams.delete(sid); }
      })();
      return { ok: true, id: sid, model: useModel };
    } catch (err) {
      if (err && err.code === 'REMOTE_CONFIRM') return { ok: false, error: 'REMOTE_CONFIRM', remote: true };
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
  ipcMain.handle('localai:abort', (_e, { id } = {}) => {
    const s = localAiStreams.get(String(id || ''));
    if (!s) return { ok: false, error: 'Поток не найден' };
    try { s.abort(); } catch {}
    return { ok: true };
  });

  // --- Direct media download ---
  ipcMain.handle('media:download', async (_e, { url } = {}) => {
    let entry = null; let candidate = '';
    try {
      const res = await safeNet.safeRequestStream(url, { maxRedirects: 5, timeoutMs: 120000 });
      if (!res.ok) return { ok: false, error: res.error || 'Ошибка загрузки' };
      if (res.status < 200 || res.status >= 300) { try { res.stream.resume(); } catch {} return { ok: false, error: 'HTTP ' + res.status }; }
      const u = new URL(res.url);
      let name = decodeURIComponent(path.basename(u.pathname) || 'media').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim() || 'media';
      if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name)) name = '_' + name;
      const dir = ctx.getDownloadsDir(); fs.mkdirSync(dir, { recursive: true });
      candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) {
        const ext = path.extname(name); const stem = name.slice(0, name.length - ext.length);
        for (let i = 1; i < 1000; i++) { const c = path.join(dir, `${stem} (${i})${ext}`); if (!fs.existsSync(c)) { candidate = c; break; } }
      }
      entry = {
        id: 'dl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), filename: path.basename(candidate), url: res.url,
        path: candidate, totalBytes: Number(res.headers['content-length']) || 0, receivedBytes: 0, state: 'progressing', paused: false, speed: 0, startedAt: Date.now(), endedAt: 0,
      };
      ctx.store.addDownload(entry);
      ctx.broadcast('downloads:update', ctx.store.downloads);
      let received = 0; const maxBytes = 512 * 1024 * 1024;
      await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(candidate);
        let failed = false;
        const fail = (e) => { if (failed) return; failed = true; try { res.stream.destroy(); } catch {} try { out.destroy(); } catch {} try { fs.unlinkSync(candidate); } catch {} reject(e); };
        res.stream.on('data', (chunk) => { received += chunk.length; if (received > maxBytes) { fail(new Error('Файл слишком большой')); return; } if (!out.write(chunk)) { res.stream.pause(); out.once('drain', () => res.stream.resume()); } });
        res.stream.on('error', fail);
        res.stream.on('end', () => { if (failed) return; out.end(() => resolve()); });
        out.on('error', fail);
      });
      entry.receivedBytes = received; entry.totalBytes = entry.totalBytes || received; entry.state = 'completed'; entry.endedAt = Date.now();
      ctx.store.updateDownload(entry.id, { receivedBytes: entry.receivedBytes, totalBytes: entry.totalBytes, state: 'completed', path: candidate, paused: false, speed: 0, endedAt: entry.endedAt });
      ctx.broadcast('downloads:update', ctx.store.downloads);
      return { ok: true, path: candidate, filename: entry.filename };
    } catch (err) {
      try { if (entry) { ctx.store.updateDownload(entry.id, { state: 'interrupted', endedAt: Date.now(), receivedBytes: 0, speed: 0 }); ctx.broadcast('downloads:update', ctx.store.downloads); } } catch {}
      try { if (candidate && fs.existsSync(candidate)) fs.unlinkSync(candidate); } catch {}
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('reader:pdf', async (e, { title, url, text } = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const safe = (String(title || 'article').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'article');
    const r = await dialog.showSaveDialog(win, {
      title: 'Сохранить статью в PDF',
      defaultPath: path.join(ctx.getDownloadsDir(), safe + '.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Georgia,serif;max-width:720px;margin:40px auto;line-height:1.65;color:#111}h1{font-size:26px}small{color:#666}p{white-space:pre-wrap}</style></head><body><h1>${esc(title)}</h1><small>${esc(url)}</small><hr>${String(text || '').split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('')}</body></html>`;
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      const buf = await w.webContents.printToPDF({ printBackground: true });
      fs.writeFileSync(r.filePath, buf);
      return { ok: true, path: r.filePath };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    } finally {
      try { w.destroy(); } catch {}
    }
  });

  ipcMain.handle('screenshot:capture', async (_e, { wcId } = {}) => {
    const wc = webContents.fromId(wcId);
    if (!wc) return { ok: false, error: 'Вкладка недоступна' };
    try { return { ok: true, dataUrl: (await wc.capturePage()).toDataURL() }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('screenshot:save', async (e, { dataUrl, name } = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(win, {
      title: 'Сохранить скриншот',
      defaultPath: path.join(ctx.getDownloadsDir(), name || ('qsdec-shot-' + Date.now() + '.png')),
      filters: [{ name: 'PNG', extensions: ['png'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    try {
      const m = String(dataUrl || '').match(/^data:image\/png;base64,(.+)$/);
      if (!m) throw new Error('Некорректное изображение');
      fs.writeFileSync(r.filePath, Buffer.from(m[1], 'base64'));
      return { ok: true, path: r.filePath };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('screenshot:copy', (_e, { dataUrl } = {}) => {
    try { clipboard.writeImage(nativeImage.createFromDataURL(String(dataUrl || ''))); return true; } catch { return false; }
  });

  ipcMain.handle('translate:texts', async (_e, { texts = [], target = 'ru' } = {}) => {
    const tl = /^[a-z]{2}$/.test(target) ? target : 'ru';
    const arr = Array.isArray(texts) ? texts.map((x) => String(x == null ? '' : x)) : [];
    const one = async (s) => {
      if (!s.trim()) return s;
      const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' + tl + '&dt=t&q=' + encodeURIComponent(s);
      const j = await fetchJson(u);
      return (j[0] || []).map((seg) => seg[0] || '').join('');
    };
    const out = [];
    for (let i = 0; i < arr.length; i += 15) {
      const chunk = arr.slice(i, i + 15);
      try {
        const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' + tl + '&dt=t&q=' + encodeURIComponent(chunk.join('\n'));
        const j = await fetchJson(u);
        const tr = (j[0] || []).map((seg) => seg[0] || '').join('');
        const parts = tr.split('\n');
        if (parts.length === chunk.length) out.push(...parts);
        else for (const s of chunk) out.push(await one(s));
      } catch {
        for (const s of chunk) out.push(await one(s));
      }
    }
    return out;
  });

  ipcMain.handle('media:control', async (_e, { wcId, action } = {}) => {
    const wc = webContents.fromId(wcId);
    if (!wc) return false;
    if (action === 'toggle') {
      try {
        await wc.executeJavaScript("(() => { const ms = Array.from(document.querySelectorAll('video,audio')); const m = ms.find((x) => !x.paused) || ms[ms.length - 1]; if (!m) return false; if (m.paused) { m.play().catch(() => {}); } else { m.pause(); } return true; })()", true);
        return true;
      } catch { return false; }
    }
    const key = action === 'next' ? 'MediaNextTrack' : action === 'prev' ? 'MediaPreviousTrack' : 'MediaPlayPause';
    try {
      wc.sendInputEvent({ type: 'keyDown', keyCode: key });
      wc.sendInputEvent({ type: 'keyUp', keyCode: key });
      return true;
    } catch { return false; }
  });

  ipcMain.handle('weather:get', async (_e, { city } = {}) => {
    const name = String(city || (ctx.store.settings.weather && ctx.store.settings.weather.city) || 'Москва').trim().slice(0, 80);
    try {
      const g = await fetchJson('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name) + '&count=1&language=ru&format=json');
      const place = g.results && g.results[0];
      if (!place) return { ok: false, error: 'Город не найден' };
      const fdays = Math.max(1, Math.min(7, Number(ctx.store.settings.v10 && ctx.store.settings.v10.weather && ctx.store.settings.v10.weather.days) || 3));
      const f = await fetchJson('https://api.open-meteo.com/v1/forecast?latitude=' + place.latitude + '&longitude=' + place.longitude + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=' + fdays + '&timezone=auto');
      return { ok: true, city: place.name + (place.country_code ? ', ' + place.country_code : ''), current: f.current || {}, daily: f.daily || {} };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('workspaces:list', () => ctx.store.getWorkspaces());
  ipcMain.handle('workspaces:save', (_e, ws) => ctx.store.saveWorkspace(ws || {}));
  ipcMain.handle('workspaces:delete', (_e, { id } = {}) => ctx.store.deleteWorkspace(id));

  function lockVaultNow(reason) {
    try {
      const v = getVault();
      if (v.status().unlocked) v.lock();
      if (ctx && typeof ctx.broadcast === 'function') ctx.broadcast('vault:locked', { reason: String(reason || '') });
    } catch {}
  }
  ipcMain.handle('vault:status', () => getVault().status());
  ipcMain.handle('vault:setup', (_e, { password } = {}) => {
    const v = getVault();
    try { return { ok: true, status: v.setup(password) }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('vault:unlock', (_e, { password } = {}) => {
    const v = getVault();
    const ok = v.unlock(password);
    return { ok, status: v.status(), error: ok ? '' : 'Неверный пароль' };
  });
  ipcMain.handle('vault:lock', () => { const v = getVault(); v.lock(); return v.status(); });
  ipcMain.handle('vault:list', () => getVault().list());
  ipcMain.handle('vault:getSecret', (_e, { id } = {}) => getVault().getSecret(id));
  ipcMain.handle('vault:getEntry', (_e, { id } = {}) => getVault().getEntry(id));
  ipcMain.handle('vault:audit', () => getVault().audit());
  ipcMain.handle('vault:changePassword', (_e, { oldPassword, newPassword } = {}) => {
    try { return getVault().changePassword(oldPassword, newPassword); }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('vault:save', (_e, entry = {}) => {
    try { const saved = getVault().save(entry); return { ok: true, entry: saved, list: getVault().list() }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('vault:delete', (_e, { id } = {}) => {
    try { getVault().remove(id); return { ok: true, list: getVault().list() }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.on('qsdec:vault-secret', (e, req = {}) => {
    try {
      if (!ctx.store.settings.passwords || ctx.store.settings.passwords.enabled !== true) { e.returnValue = { ok: false, error: 'Менеджер паролей выключен' }; return; }
      const r = getVault().getSecret(req.id, req.url);
      e.returnValue = r && r.ok ? r : { ok: false, error: (r && r.error) || 'Запись не найдена' };
    } catch { e.returnValue = { ok: false }; }
  });
  ipcMain.on('qsdec:vault-save', (e, req = {}) => {
    try {
      if (!ctx.store.settings.passwords || ctx.store.settings.passwords.enabled !== true) { e.returnValue = { ok: false, error: 'Менеджер паролей выключен' }; return; }
      const v = getVault();
      if (!v.status().unlocked) { e.returnValue = { ok: false, locked: true, error: 'Хранилище заблокировано' }; return; }
      const url = String(req.url || ''); const username = String(req.username || ''); const password = String(req.password || '');
      if (!/^https?:\/\//i.test(url) || !password) { e.returnValue = { ok: false, error: 'Некорректные данные' }; return; }
      const existing = v.findForSave(url, username);
      let saved; let updated = false;
      if (existing) { saved = v.save({ id: existing.id, url, username, password }); updated = true; }
      else { saved = v.save({ title: String(req.title || '').slice(0, 120) || (() => { try { return new URL(url).hostname; } catch { return 'Сайт'; } })(), url, username, password, tags: [] }); }
      e.returnValue = { ok: true, updated, id: saved && saved.id };
    } catch (err) { e.returnValue = { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('app:memoryStats', () => {
    try {
      const raw = app.getAppMetrics().map((m) => ({
        pid: m.pid,
        type: m.type || m.serviceName || 'Процесс',
        memoryMb: Math.round((((m.memory && m.memory.workingSetSize) || 0) / 1024) * 10) / 10,
        privateMb: Math.round((((m.memory && m.memory.privateBytes) || 0) / 1024) * 10) / 10,
      }));
      const metrics = raw.map(({ privateMb, ...x }) => x);
      const totalMb = Math.round(raw.reduce((a, x) => a + (Number(x.memoryMb) || 0), 0) * 10) / 10;
      const totalPrivateMb = Math.round(raw.reduce((a, x) => a + (Number(x.privateMb) || 0), 0) * 10) / 10;
      return { ok: true, totalMb, totalPrivateMb, metrics };
    } catch { return { ok: false, totalMb: 0, metrics: [] }; }
  });
  try {
    const { powerMonitor } = require('electron');
    if (powerMonitor && typeof powerMonitor.on === 'function') {
      powerMonitor.on('lock-screen', () => lockVaultNow('lock-screen'));
      powerMonitor.on('suspend', () => lockVaultNow('suspend'));
    }
    if (app && typeof app.on === 'function') {
      app.on('browser-window-created', (_ev, win) => { try { win.on('minimize', () => lockVaultNow('minimize')); } catch {} });
    }
    BrowserWindow.getAllWindows().forEach((win) => { try { win.on('minimize', () => lockVaultNow('minimize')); } catch {} });
  } catch {}

  ipcMain.handle('adblock:report', () => (ctx.adblock && ctx.adblock.getReport ? ctx.adblock.getReport() : []));

  ipcMain.handle('profile:export', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(win, {
      title: 'Экспорт профиля',
      defaultPath: path.join(ctx.getDownloadsDir(), 'qsdec-profile-' + new Date().toISOString().slice(0, 10) + '.json'),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    try { fs.writeFileSync(r.filePath, JSON.stringify(ctx.store.getProfileData(), null, 2), 'utf8'); return { ok: true, path: r.filePath }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('profile:import', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: 'Импорт профиля', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    try {
      ctx.store.importProfileData(JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')));
      broadcastProfile();
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('profile:code', () => {
    const packed = zlib.deflateRawSync(Buffer.from(JSON.stringify(ctx.store.getProfileData()), 'utf8')).toString('base64');
    return { code: packed, size: packed.length };
  });
  ipcMain.handle('profile:importCode', (_e, { code } = {}) => {
    try {
      const raw = zlib.inflateRawSync(Buffer.from(String(code || ''), 'base64')).toString('utf8');
      ctx.store.importProfileData(JSON.parse(raw));
      broadcastProfile();
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('cloud:chooseFolder', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: 'Папка облачной синхронизации', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const s = ctx.store.updateSettings({ cloud: { folder: r.filePaths[0] } });
    ctx.broadcast('settings:changed', s, e.sender.id);
    return { canceled: false, settings: s };
  });
  function syncEncrypt(text, passphrase) {
    const salt = crypto.randomBytes(16); const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(String(passphrase), salt, 32);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(Buffer.from(text, 'utf8')), cipher.final()]);
    return JSON.stringify({ qsdecEnc: 'v1', kdf: 'scrypt', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: enc.toString('base64') });
  }
  function syncDecrypt(text, passphrase) {
    const j = JSON.parse(text);
    if (!j || j.qsdecEnc !== 'v1') return text;
    const key = crypto.scryptSync(String(passphrase || ''), Buffer.from(j.salt, 'base64'), 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(j.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(j.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(j.data, 'base64')), decipher.final()]).toString('utf8');
  }
  ipcMain.handle('cloud:push', (_e, { passphrase } = {}) => {
    try {
      const folder = ctx.store.settings.cloud && ctx.store.settings.cloud.folder;
      if (!folder) return { ok: false, error: 'Папка не выбрана' };
      fs.mkdirSync(folder, { recursive: true });
      let payload = JSON.stringify(ctx.store.getProfileData());
      const enc = !!(ctx.store.settings.v10 && ctx.store.settings.v10.profiles && ctx.store.settings.v10.profiles.encryptOnSync);
      if (enc) {
        if (!passphrase) return { ok: false, error: 'Введите пароль шифрования синхронизации' };
        payload = syncEncrypt(payload, passphrase);
      }
      fs.writeFileSync(path.join(folder, 'qsdec-profile-sync.json'), payload, 'utf8');
      return { ok: true, encrypted: enc };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('cloud:pull', (_e, { passphrase } = {}) => {
    try {
      const folder = ctx.store.settings.cloud && ctx.store.settings.cloud.folder;
      if (!folder) return { ok: false, error: 'Папка не выбрана' };
      const file = path.join(folder, 'qsdec-profile-sync.json');
      if (!fs.existsSync(file)) return { ok: false, error: 'Файл синхронизации не найден' };
      let raw = fs.readFileSync(file, 'utf8');
      try { if (JSON.parse(raw).qsdecEnc) raw = syncDecrypt(raw, passphrase); } catch (e) { return { ok: false, error: (e && /Unsupported state|auth/i.test(String(e.message)) ? 'Неверный пароль шифрования' : String((e && e.message) || e)) }; }
      ctx.store.importProfileData(JSON.parse(raw));
      broadcastProfile();
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('photo:search', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, {
      title: 'Поиск по фото',
      properties: ['openFile'],
      filters: [{ name: 'Изображения', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const engine = String((ctx.store.settings.search && ctx.store.settings.search.engine) || 'duckduckgo').toLowerCase();
    if (engine !== 'yandex' && engine !== 'google') {
      return { ok: false, error: 'Поиск по фото доступен для Яндекса и Google. Выберите поисковик в настройках.' };
    }
    try {
      const buf = fs.readFileSync(r.filePaths[0]);
      if (!buf.length) return { ok: false, error: 'Файл пустой' };
      if (buf.length > 25 * 1024 * 1024) return { ok: false, error: 'Файл больше 25 МБ' };
      let url = null;
      let fallback = false;
      try { url = engine === 'yandex' ? await uploadYandexImage(buf) : await uploadGoogleImage(buf); } catch {}
      if (!url) {
        fallback = true;
        url = engine === 'yandex' ? 'https://yandex.ru/images/' : 'https://www.google.com/imghp';
      }
      return { ok: true, url, fallback };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  // SEC-03: code передаётся только в заголовке, запросы и ответы подписываются HMAC (pairing-код → ключ).
  ipcMain.handle('localsync:ping', async (e, { address, code } = {}) => {
    try {
      const origin = parseSyncAddress(address).origin;
      const key = lsCrypto.derivePairingKey(code, origin);
      await confirmLocalSync(e, address, key);
      const info = await syncRequest(address, '/ping', 'GET', null, key, code);
      return { ok: true, info, fingerprint: lsCrypto.fingerprint(key) };
    } catch (err) { return { ok: false, canceled: err && err.code === 'LOCALSYNC_CANCELED', error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('localsync:pull', async (e, { address, code, passphrase } = {}) => {
    try {
      const origin = parseSyncAddress(address).origin;
      const key = lsCrypto.derivePairingKey(code, origin);
      await confirmLocalSync(e, address, key);
      let data = await syncRequest(address, '/profile', 'GET', null, key, code);
      if (lsCrypto.isEncryptedPayload(data)) data = lsCrypto.decryptPayload(data, passphrase, origin);
      const incoming = cleanSharedProfile(data);
      const preview = buildSyncPreview(incoming);
      const win = BrowserWindow.fromWebContents(e.sender);
      const opts = {
        type: 'question', buttons: ['Объединить', 'Отмена'], defaultId: 1, cancelId: 1, noLink: true,
        title: 'LocalSync: данные с устройства', message: 'Применить данные от ' + origin + '?', detail: preview.detail,
      };
      const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
      if (!r || r.response !== 0) return { ok: false, canceled: true, error: 'Импорт данных отменён пользователем' };
      const counts = applySharedProfile(data);
      return Object.assign({ ok: true, fingerprint: lsCrypto.fingerprint(key) }, counts);
    } catch (err) { return { ok: false, canceled: err && err.code === 'LOCALSYNC_CANCELED', error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('localsync:push', async (e, { address, code, passphrase } = {}) => {
    try {
      const origin = parseSyncAddress(address).origin;
      const key = lsCrypto.derivePairingKey(code, origin);
      await confirmLocalSync(e, address, key);
      const payload = sharedProfile();
      const body = passphrase ? lsCrypto.encryptPayload(payload, passphrase, origin) : payload;
      await syncRequest(address, '/profile', 'POST', body, key, code);
      return { ok: true, fingerprint: lsCrypto.fingerprint(key) };
    } catch (err) { return { ok: false, canceled: err && err.code === 'LOCALSYNC_CANCELED', error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('backup:list', async () => (typeof ctx.store.listBackupsAsync === 'function' ? await ctx.store.listBackupsAsync() : ctx.store.listBackups()));
  ipcMain.handle('backup:create', async () => (typeof ctx.store.backupNowAsync === 'function' ? await ctx.store.backupNowAsync() : ctx.store.backupNow()));
  ipcMain.handle('backup:restore', async (_e, { name } = {}) => {
    try {
      const list = typeof ctx.store.listBackupsAsync === 'function' ? await ctx.store.listBackupsAsync() : ctx.store.listBackups();
      const target = name || ((list[0] || {}).name);
      const r = typeof ctx.store.restoreBackupAsync === 'function' ? await ctx.store.restoreBackupAsync(target) : ctx.store.restoreBackup(target);
      if (r.ok) broadcastProfile();
      return r;
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('updates:check', async () => { try { return await require('./updates').checkUpdates(); } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });
}

function startup() {
  if (!ctx) return;
  try { if (!ctx.store.settings.backups || ctx.store.settings.backups.auto !== false) ctx.store.backupNow(); } catch {}
  setInterval(() => {
    try { if (!ctx.store.settings.backups || ctx.store.settings.backups.auto !== false) ctx.store.backupNow(); } catch {}
  }, 12 * 3600 * 1000);
  const upd = ctx.store.settings.updates || {};
  if (upd.auto === true) {
    setTimeout(async () => {
      try {
        const r = await require('./updates').checkUpdates();
        if (r && r.ok && r.available && r.latest && Notification.isSupported()) {
          new Notification({ title: 'QSDEC Browser', body: 'Доступно обновление ' + r.latest }).show();
        }
      } catch {}
    }, 8000);
  }
}

module.exports = { register, startup, getVault };
