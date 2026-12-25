'use strict';
// QSDEC Browser 1.3 — main-process: закладки, профиль, Ollama, обновления, WebDAV-синхронизация
const { ipcMain, app, net, dialog, BrowserWindow, safeStorage, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const updates = require('./updates');
const safeNet = require('./safe-net');
const syncPolicy = require('../shared/sync-policy');
const projectMeta = require('../shared/project-meta');

let ctx = null;
const updateState = { lastCheck: 0, last: null, downloaded: null, busy: false };
const syncState = { busy: false, last: 0 };
const syncIntervals = new Map();

const UA = 'QSDECBrowser/1.5.0';
const DEFAULT_FEED = projectMeta.TRUSTED_FEED;
const MAGIC = Buffer.from('QSDECENC1');

function settings() { return (ctx && ctx.store && ctx.store.settings) || {}; }
function v13() { const s = settings(); return (s.v13 && typeof s.v13 === 'object') ? s.v13 : {}; }
function profileDir() { try { return ctx.getProfileDir(); } catch { return app.getPath('userData'); } }
function broadcast(ch, payload, exclude) { try { ctx.broadcast(ch, payload, exclude); } catch {} }

async function fetchWithTimeout(url, opts = {}, ms = 20000) {
  const r = await safeNet.safeRequest(String(url || ''), {
    method: opts.method || 'GET', headers: opts.headers || {},
    requireHttps: true, maxBytes: 256 * 1024, timeoutMs: ms, maxRedirects: 5, discardBody: true,
  });
  if (!r.ok && r.status === undefined) throw new Error(r.error || 'Ошибка сети');
  return { status: r.status || 0, ok: !!r.ok };
}
function safeJson(t) { try { return JSON.parse(t); } catch { return null; } }
function cmpVer(a, b) {
  const x = String(a || '').replace(/^v/, '').split('.').map((n) => Number(n) || 0);
  const y = String(b || '').replace(/^v/, '').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(x.length, y.length, 3); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
  return 0;
}

// ---------------------------------------------------------------------------
// Шифрование (AES-256-GCM + scrypt)
// ---------------------------------------------------------------------------
function encryptBuffer(buf, pass) {
  const salt = crypto.randomBytes(16); const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(String(pass), salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(buf), c.final()]);
  const tag = c.getAuthTag();
  return Buffer.concat([MAGIC, Buffer.from([1]), salt, iv, tag, data]);
}
function decryptBuffer(buf, pass) {
  if (!buf || buf.length < MAGIC.length + 1 + 28 + 16 || !buf.slice(0, MAGIC.length).equals(MAGIC)) throw new Error('Файл не является зашифрованным профилем QSDEC');
  const salt = buf.slice(MAGIC.length + 1, MAGIC.length + 17);
  const iv = buf.slice(MAGIC.length + 17, MAGIC.length + 29);
  const tag = buf.slice(MAGIC.length + 29, MAGIC.length + 45);
  const data = buf.slice(MAGIC.length + 45);
  const key = crypto.scryptSync(String(pass), salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}
function encryptJson(obj, pass) { return encryptBuffer(Buffer.from(JSON.stringify(obj), 'utf8'), pass); }
function decryptJson(buf, pass) { return JSON.parse(decryptBuffer(buf, pass).toString('utf8')); }

function announceProfile() {
  try { broadcast('settings:changed', ctx.store.settings); } catch {}
  try { broadcast('bookmarks:changed', ctx.store.bookmarks); } catch {}
  try { broadcast('notes:changed', ctx.store.notes); } catch {}
  try { broadcast('profile:changed', {}); } catch {}
}

// ---------------------------------------------------------------------------
// Проверка битых ссылок
// ---------------------------------------------------------------------------
async function checkOne(bm) {
  const url = String(bm.url || '');
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return { id: bm.id, url, status: 0, state: 'skipped', label: 'Не http(s)' };
    const one = async (method) => {
      const res = await fetchWithTimeout(url, { method, redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } }, 9000);
      try { if (res.body && res.body.cancel) await res.body.cancel(); } catch {}
      return res.status;
    };
    let status = 0;
    try { status = await one('HEAD'); } catch { status = 0; }
    if (!status || [403, 404, 405, 410, 429, 501].includes(status)) {
      try { const gs = await one('GET'); if (gs) status = gs; } catch { if (!status) status = 0; }
    }
    let state = 'ok';
    if (!status) state = 'timeout';
    else if (status === 404 || status === 410) state = 'broken';
    else if (status === 401 || status === 403) state = 'auth';
    else if (status === 429 || status >= 500) state = 'unavailable';
    else if (status >= 400) state = 'broken';
    return { id: bm.id, url, status, state, label: state === 'ok' ? 'OK' : status ? ('HTTP ' + status) : 'Нет ответа' };
  } catch (err) {
    const msg = String((err && err.message) || err);
    return { id: bm.id, url, status: 0, state: /abort|timeout/i.test(msg) ? 'timeout' : 'broken', label: /abort|timeout/i.test(msg) ? 'Таймаут' : msg.slice(0, 120) };
  }
}
async function checkBookmarks(ids) {
  const all = Array.isArray(ctx.store.bookmarks) ? ctx.store.bookmarks : [];
  const wanted = Array.isArray(ids) && ids.length ? new Set(ids.map(String)) : null;
  const list = all.filter((b) => b && b.url && (!wanted || wanted.has(String(b.id))));
  const out = []; let next = 0;
  const workers = Array.from({ length: Math.min(6, Math.max(1, list.length)) }, async () => {
    while (next < list.length) { const b = list[next++]; const r = await checkOne(b); out.push(r); broadcast('v13:link-check-progress', { done: out.length, total: list.length }); }
  });
  await Promise.all(workers);
  return { ok: true, total: list.length, results: out };
}

// ---------------------------------------------------------------------------
// Шифрованный экспорт / импорт профиля
// ---------------------------------------------------------------------------
function filterProfileData(data, sections) {
  const allowed = new Set(Array.isArray(sections) && sections.length ? sections : ['settings', 'bookmarks', 'notes', 'citations', 'history']);
  const out = { app: 'qsdec-browser', schema: 1, exportedAt: Date.now() };
  for (const k of ['settings', 'bookmarks', 'notes', 'citations', 'history']) if (allowed.has(k)) out[k] = data[k];
  return out;
}
function mergeById(local, remote, key = 'id') {
  const map = new Map();
  for (const x of Array.isArray(local) ? local : []) if (x && x[key]) map.set(String(x[key]), x);
  for (const x of Array.isArray(remote) ? remote : []) {
    if (!x) continue;
    const id = x[key] ? String(x[key]) : '';
    if (id && map.has(id)) {
      const a = map.get(id); const ta = Number(a.updatedAt || a.createdAt || a.ts || 0); const tb = Number(x.updatedAt || x.createdAt || x.ts || 0);
      if (tb >= ta) map.set(id, x);
    } else map.set(id || x.url || ('x' + Math.random().toString(36).slice(2)), x);
  }
  return Array.from(map.values());
}
function applyProfileImport(data, mode) {
  if (!data || typeof data !== 'object') throw new Error('Некорректные данные профиля');
  try { ctx.store.backupNow(); } catch {}
  if (mode === 'merge') {
    const mergedBookmarks = mergeById(ctx.store.bookmarks, data.bookmarks, 'id');
    const byUrl = new Set();
    ctx.store.bookmarks = mergedBookmarks.filter((b) => { if (!b || !b.url) return false; const k = String(b.url); if (byUrl.has(k)) return false; byUrl.add(k); return true; });
    if (Array.isArray(data.notes)) ctx.store.notes = mergeById(ctx.store.notes, data.notes, 'id');
    if (Array.isArray(data.citations)) ctx.store.citations = mergeById(ctx.store.citations, data.citations, 'id');
    if (Array.isArray(data.history)) {
      const seen = new Set((ctx.store.history || []).map((h) => String(h.url) + '|' + Number(h.ts || 0)));
      const add = data.history.filter((h) => h && h.url && !seen.has(String(h.url) + '|' + Number(h.ts || 0)));
      ctx.store.history = (ctx.store.history || []).concat(add).slice(-5000);
    }
    if (data.settings && typeof data.settings === 'object') ctx.store.updateSettings(data.settings);
    try { ctx.store.flush('all'); } catch {}
  } else {
    ctx.store.importProfileData(data);
    try { ctx.store.flush('all'); } catch {}
  }
  announceProfile();
}
function registerProfileIpc() {
  ipcMain.handle('v13:profileExport', async (e, { password, sections, filePath } = {}) => {
    try {
      const pass = String(password || '');
      if (pass.length < 4) return { ok: false, error: 'Пароль должен быть не короче 4 символов' };
      const win = BrowserWindow.fromWebContents(e.sender);
      if (filePath !== undefined) return { ok: false, error: 'Путь экспорта выбирается только через системный диалог' };
      const r = await dialog.showSaveDialog(win, { title: 'Экспорт зашифрованного профиля QSDEC', defaultPath: path.join(ctx.getDownloadsDir(), 'qsdec-profile.qsdecenc'), filters: [{ name: 'Зашифрованный профиль QSDEC', extensions: ['qsdecenc'] }] });
      if (r.canceled || !r.filePath) return { canceled: true };
      const outPath = r.filePath;
      const data = filterProfileData(ctx.store.getProfileData(), sections);
      const buf = encryptJson(data, pass);
      fs.writeFileSync(outPath, buf);
      return { ok: true, path: outPath, size: buf.length };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v13:profileImport', async (e, { password, mode, filePath } = {}) => {
    try {
      const pass = String(password || '');
      if (pass.length < 4) return { ok: false, error: 'Введите пароль от файла профиля' };
      const win = BrowserWindow.fromWebContents(e.sender);
      if (filePath !== undefined) return { ok: false, error: 'Путь импорта выбирается только через системный диалог' };
      const r = await dialog.showOpenDialog(win, { title: 'Импорт зашифрованного профиля QSDEC', properties: ['openFile'], filters: [{ name: 'Зашифрованный профиль QSDEC', extensions: ['qsdecenc'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      const inPath = r.filePaths[0];
      const buf = fs.readFileSync(inPath);
      let data;
      try { data = decryptJson(buf, pass); } catch (err) { return { ok: false, error: /Unsupported state|auth/i.test(String(err.message || err)) ? 'Неверный пароль или файл повреждён' : String((err && err.message) || err) }; }
      applyProfileImport(data, mode === 'merge' ? 'merge' : 'replace');
      return { ok: true, exportedAt: data.exportedAt || 0, counts: { bookmarks: (data.bookmarks || []).length, notes: (data.notes || []).length } };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
}

// ---------------------------------------------------------------------------
// Ollama: модели
// ---------------------------------------------------------------------------
function ollamaEndpoint() {
  const raw = String((settings().localai && settings().localai.endpoint) || 'http://127.0.0.1:11434').trim();
  const v = safeNet.validateUrlSync(raw, { allowLoopback: true, requireHttps: true, allowLocalHttp: true });
  if (!v.ok) return null;
  if (!v.local && settings().localai && settings().localai.allowRemote !== true) return { error: 'REMOTE_CONFIRM', endpoint: v.endpoint };
  return { endpoint: v.endpoint, remote: !v.local };
}
async function ollamaFetch(pathname, opts = {}, timeoutMs = 20000) {
  const ep = ollamaEndpoint();
  if (!ep || ep.error) throw new Error(ep && ep.error === 'REMOTE_CONFIRM' ? 'Удалённый Ollama не разрешён. Включите «Разрешить удалённый Ollama» в настройках.' : 'Некорректный адрес Ollama');
  const body = opts.body !== undefined ? opts.body : undefined;
  const res = await safeNet.safeRequest(ep.endpoint + pathname, {
    allowLoopback: true, requireHttps: true, allowLocalHttp: true,
    method: opts.method || 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {}),
    body, maxBytes: 4 * 1024 * 1024, timeoutMs: timeoutMs || 20000,
  });
  if (!res.ok) throw new Error(res.error || ('Ollama HTTP ' + res.status));
  try { return res.json(); } catch { return safeJson(res.text()); }
}
function registerOllamaIpc() {
  ipcMain.handle('v13:ollama:list', async () => {
    try {
      const ep = ollamaEndpoint();
      if (!ep || ep.error) return { ok: false, error: ep && ep.error === 'REMOTE_CONFIRM' ? 'Удалённый Ollama не разрешён' : 'Некорректный адрес Ollama' };
      const tags = await ollamaFetch('/api/tags', { method: 'GET' }, 8000);
      const models = ((tags && tags.models) || []).map((m) => ({ name: String(m.name || ''), size: Number(m.size) || 0, modifiedAt: m.modified_at || '', digest: m.digest || '', details: m.details || {} })).filter((m) => m.name);
      let version = '';
      try { const v = await ollamaFetch('/api/version', { method: 'GET' }, 5000); version = (v && v.version) || ''; } catch {}
      return { ok: true, endpoint: ep.endpoint, version, models };
    } catch (err) { return { ok: false, error: String((err && err.message) || err), models: [] }; }
  });
  ipcMain.handle('v13:ollama:pull', async (e, { model } = {}) => {
    const name = String(model || '').trim();
    if (!name) return { ok: false, error: 'Укажите название модели' };
    try {
      const ep = ollamaEndpoint();
      if (!ep || ep.error) return { ok: false, error: 'Ollama недоступен' };
      const res = await safeNet.safeRequestStream(ep.endpoint + '/api/pull', {
        allowLoopback: true, requireHttps: true, allowLocalHttp: true,
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, stream: true }), timeoutMs: 600000, maxRedirects: 2,
      });
      if (!res.ok) return { ok: false, error: res.error || 'Ollama недоступен' };
      if (res.status < 200 || res.status >= 300) { try { res.stream.resume(); } catch {} return { ok: false, error: 'Ollama HTTP ' + res.status }; }
      let last = { status: '', completed: 0, total: 0 }, buf = '', bytes = 0, lastError = '';
      const send = (p) => { try { e.sender.send('v13:ollama:progress', Object.assign({ model: name }, p)); } catch {} };
      await new Promise((resolve) => {
        res.stream.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > 16 * 1024 * 1024) { lastError = 'Слишком большой ответ Ollama'; try { res.stream.destroy(); } catch {} resolve(); return; }
          buf += chunk.toString('utf8');
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
            if (!line) continue;
            const j = safeJson(line);
            if (j) {
              last = { status: j.status || '', completed: Number(j.completed) || last.completed, total: Number(j.total) || last.total };
              if (j.error) { lastError = String(j.error); try { res.stream.destroy(); } catch {} resolve(); return; }
              send(last);
            }
          }
        });
        res.stream.on('end', resolve);
        res.stream.on('error', (err) => { lastError = String((err && err.message) || err); resolve(); });
      });
      if (lastError) return { ok: false, error: lastError };
      send({ status: 'success', completed: last.total, total: last.total, percent: 100 });
      return { ok: true, model: name };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v13:ollama:delete', async (_e, { model } = {}) => {
    const name = String(model || '').trim();
    if (!name) return { ok: false, error: 'Не указана модель' };
    try {
      const ep = ollamaEndpoint();
      if (!ep || ep.error) return { ok: false, error: 'Ollama недоступен' };
      const res = await safeNet.safeRequest(ep.endpoint + '/api/delete', {
        allowLoopback: true, requireHttps: true, allowLocalHttp: true,
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: name }), maxBytes: 1024 * 1024, timeoutMs: 15000,
      });
      if (!res.ok) return { ok: false, error: res.status ? ('Ollama HTTP ' + res.status) : (res.error || 'Ошибка запроса') };
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
}

// ---------------------------------------------------------------------------
// Обновления
// ---------------------------------------------------------------------------
async function checkUpdates() {
  return updates.checkUpdates();
}
async function downloadUpdate() {
  return updates.downloadUpdate();
}
function installDownloaded() {
  return updates.installUpdate();
}
async function autoUpdateTick() {
  try {
    const s = settings();
    if (!s.updates || s.updates.auto !== true) return;
    const r = await checkUpdates();
    if (!r.ok || !r.available) return;
    let seen = ''; try { seen = (s.v13 && s.v13.updates && s.v13.updates.seenVersion) || ''; } catch {}
    broadcast('v13:update-available', { available: true, current: r.current, latest: r.latest, notes: r.notes, url: r.url, pageUrl: r.pageUrl, sha256: r.sha256, assetName: r.assetName });
    if (Notification.isSupported() && seen !== r.latest) {
      try { new Notification({ title: 'QSDEC Browser', body: 'Доступна новая версия ' + r.latest + '. Нажмите «Обновить» в браузере.' }).show(); } catch {}
      try { ctx.store.updateSettings({ v13: { updates: { seenVersion: r.latest } } }); } catch {}
    }
    // Важно: фоновая проверка только уведомляет. Скачивание и установка запускаются только по кнопке «Обновить».
  } catch (err) { console.error('auto update failed', err); }
}
function registerUpdatesIpc() {
  ipcMain.handle('v13:updates:check', async () => { try { return await updates.checkUpdates(); } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });
  // Аргументы от renderer намеренно игнорируются: URL, SHA-256 и путь установки задаёт только main-процесс.
  ipcMain.handle('v13:updates:download', async () => updates.downloadUpdate());
  ipcMain.handle('v13:updates:install', () => updates.installUpdate());
  ipcMain.handle('v13:updates:state', () => Object.assign(updates.getState(), { auto: (settings().updates || {}).auto === true, autoInstall: !!(v13().updates && v13().updates.autoInstall) }));
}

// ---------------------------------------------------------------------------
// WebDAV синхронизация (E2E)
// ---------------------------------------------------------------------------
function secretFile() { return path.join(profileDir(), 'v13-sync-secret.dat'); }
function readSecret() {
  try {
    const raw = fs.readFileSync(secretFile());
    let txt;
    if (safeStorage.isEncryptionAvailable()) txt = safeStorage.decryptString(raw); else return null;
    const j = JSON.parse(txt); return { password: j.password || '', passphrase: j.passphrase || '' };
  } catch { return { password: '', passphrase: '' }; }
}
function writeSecret(sec) {
  try {
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: 'Системное хранилище секретов недоступно' };
    const enc = safeStorage.encryptString(JSON.stringify({ password: String(sec.password || ''), passphrase: String(sec.passphrase || '') }));
    fs.writeFileSync(secretFile(), enc, { mode: 0o600 });
    return { ok: true };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
}
function syncCfg() { const s = v13().sync || {}; return { enabled: s.enabled === true, url: String(s.url || ''), username: String(s.username || ''), remoteDir: String(s.remoteDir || 'QSDECSync'), intervalMin: Math.max(5, Math.min(1440, Number(s.intervalMin) || 15)), auto: s.auto === true, lastSync: Number(s.lastSync) || 0 }; }
function syncBase() {
  const raw = syncCfg().url.trim();
  if (!raw) throw new Error('Не указан WebDAV URL');
  const v = safeNet.validateUrlSync(raw, { allowLoopback: true, requireHttps: true, allowLocalHttp: true });
  if (!v.ok) throw new Error(v.error || 'Недопустимый WebDAV URL');
  return v.endpoint;
}
function davAuthHeaders(sec, extra = {}) { const h = Object.assign({ 'User-Agent': UA }, extra); if (syncCfg().username || sec.password) h.Authorization = 'Basic ' + Buffer.from(syncCfg().username + ':' + (sec.password || '')).toString('base64'); return h; }
async function davRequest(method, url, sec, opts = {}) {
  const r = await safeNet.safeRequest(url, {
    allowLoopback: true, requireHttps: true, allowLocalHttp: true,
    method, headers: davAuthHeaders(sec, opts.headers || {}), body: opts.body,
    maxBytes: 20 * 1024 * 1024, timeoutMs: 20000, maxRedirects: 0,
  });
  if (!r.ok && r.status === undefined) throw new Error(r.error || 'WebDAV запрос не выполнен');
  return r;
}
function syncRemoteFileUrl() { const base = syncBase(); const dir = syncCfg().remoteDir.replace(/^\/+|\/+$/g, '') || 'QSDECSync'; return base + '/' + dir.split('/').map(encodeURIComponent).join('/') + '/profile.qsdecsync'; }
async function ensureRemoteDir(sec) {
  const base = syncBase(); const dir = syncCfg().remoteDir.replace(/^\/+|\/+$/g, '') || 'QSDECSync'; let cur = base;
  for (const part of dir.split('/').filter(Boolean)) { cur += '/' + encodeURIComponent(part); try { const r = await davRequest('MKCOL', cur, sec); if (!r.ok && r.status !== 405 && r.status !== 301) { /* existing dirs may return 405 */ } } catch {} }
}
function safeSyncAppearance() {
  const v = (ctx.store.settings && ctx.store.settings.v13) || {};
  const out = {};
  if (v.appearance && typeof v.appearance === 'object') out.appearance = JSON.parse(JSON.stringify(v.appearance));
  if (v.layout && typeof v.layout === 'object') out.layout = JSON.parse(JSON.stringify(v.layout));
  return out;
}
// SEC-09: строгий whitelist настроек (безопасные визуальные/языковые) вместо широкого разрешения.
// downloads.openAfter, privacy, сеть/DoH, плагины, расширения, обновления, LocalAI и т.п. не синхронизируются.
function collectHighlights(st) {
  const map = (st && st.v11 && st.v11.highlights) || {}; const out = [];
  for (const url of Object.keys(map)) { const arr = Array.isArray(map[url]) ? map[url] : []; for (const h of arr) { if (!h) continue; out.push({ id: String(h.id || ''), url, text: String(h.text || '').slice(0, 4000), createdAt: Number(h.createdAt || h.ts || 0) || Date.now() }); } }
  return out.slice(0, 5000);
}
function syncPayload() {
  const st = ctx.store.settings || {};
  const cleanSettings = syncPolicy.filterSyncSettings(st);
  const cosmetic = syncPolicy.filterRemoteV13({ appearance: v13().appearance, layout: v13().layout });
  if (Object.keys(cosmetic).length) cleanSettings.v13 = cosmetic;
  let ws = []; try { ws = ctx.store.getWorkspaces() || []; } catch {}
  return { app: 'qsdec-browser', schema: 1, updatedAt: Date.now(), deviceId: (v13().deviceId || ''), bookmarks: Array.isArray(ctx.store.bookmarks) ? ctx.store.bookmarks : [], notes: Array.isArray(ctx.store.notes) ? ctx.store.notes : [], citations: Array.isArray(ctx.store.citations) ? ctx.store.citations : [], highlights: collectHighlights(st), workspaces: ws, settings: cleanSettings };
}
function syncStateFile() { return path.join(profileDir(), 'v13-sync-state.json'); }
function readSyncState() { try { const j = JSON.parse(fs.readFileSync(syncStateFile(), 'utf8')); return (j && typeof j === 'object') ? j : {}; } catch { return {}; } }
function writeSyncState(s) { try { fs.writeFileSync(syncStateFile(), JSON.stringify({ updatedAt: Date.now(), settings: s.settings || {} }), 'utf8'); } catch {} }
function mergeSettings3(local, remote, base) {
  const out = {}; const keys = new Set([...Object.keys(base || {}), ...Object.keys(remote || {}), ...Object.keys(local || {})]);
  for (const k of keys) {
    const b = base ? base[k] : undefined, l = local ? local[k] : undefined, r = remote ? remote[k] : undefined;
    const lb = JSON.stringify(l) === JSON.stringify(b), rb = JSON.stringify(r) === JSON.stringify(b);
    if (!lb && rb) out[k] = l;
    else if (lb && !rb) out[k] = r;
    else if (lb && rb) out[k] = l !== undefined ? l : r;
    else out[k] = JSON.stringify(l) === JSON.stringify(r) ? l : l;
  }
  return out;
}
// SEC-09: типы/количество/размер remote bookmarks/notes валидируются; настройки — только whitelist.
function mergeSync(local, remote, base) {
  const rv = syncPolicy.validateRemotePayload(remote);
  const stamp = Date.now().toString(36);
  const remoteBookmarks = rv.bookmarks.map((b, i) => ({ id: b.id || ('rb_' + stamp + '_' + i), url: b.url, title: b.title, folder: b.folder, createdAt: Date.now() }));
  const remoteNotes = rv.notes.map((n, i) => ({ id: n.id || ('rn_' + stamp + '_' + i), title: n.title, body: n.body, createdAt: n.createdAt, updatedAt: n.updatedAt }));
  const merged = { updatedAt: Date.now() };
  merged.bookmarks = mergeById(local.bookmarks, remoteBookmarks, 'id');
  const seenB = new Set(); merged.bookmarks = merged.bookmarks.filter((b) => { if (!b || !b.url) return false; const k = String(b.url); if (seenB.has(k)) return false; seenB.add(k); return true; });
  const byId = new Map((local.notes || []).filter((n) => n && n.id).map((n) => [String(n.id), n]));
  const notesOut = []; const seenN = new Set();
  for (const rn of remoteNotes) {
    if (!rn || !rn.id) continue; seenN.add(String(rn.id)); const ln = byId.get(String(rn.id));
    if (!ln) { notesOut.push(rn); continue; }
    const lt = Number(ln.updatedAt || 0), rt = Number(rn.updatedAt || 0);
    if (ln.body !== rn.body && Math.abs(lt - rt) < 3000) notesOut.push(Object.assign({}, rn, { id: rn.id + '-conflict-' + Date.now().toString(36), title: (rn.title || 'Заметка') + ' (конфликт)' }));
    notesOut.push(rt >= lt ? rn : ln);
  }
  for (const ln of Array.isArray(local.notes) ? local.notes : []) if (ln && ln.id && !seenN.has(String(ln.id))) notesOut.push(ln);
  merged.notes = notesOut;
  const cByKey = new Map(); for (const c of (Array.isArray(local.citations) ? local.citations : [])) if (c) cByKey.set(String(c.id || ((c.url || '') + '|' + String(c.quote || '').slice(0, 120))), c);
  for (const rc of rv.citations) { const k = String(rc.id || ((rc.url || '') + '|' + String(rc.quote || '').slice(0, 120))); if (!cByKey.has(k)) cByKey.set(k, rc); }
  merged.citations = Array.from(cByKey.values()).slice(0, 5000);
  const hByKey = new Map(); for (const h of (Array.isArray(local.highlights) ? local.highlights : [])) if (h) hByKey.set(String(h.id || ((h.url || '') + '|' + String(h.text || '').slice(0, 160))), h);
  for (const rh of rv.highlights) { const k = String(rh.id || ((rh.url || '') + '|' + String(rh.text || '').slice(0, 160))); if (!hByKey.has(k)) hByKey.set(k, rh); }
  merged.highlights = Array.from(hByKey.values()).slice(0, 5000);
  const wsBy = new Map(); for (const w of (Array.isArray(local.workspaces) ? local.workspaces : [])) if (w && w.name) wsBy.set(String(w.id || w.name), w);
  for (const rw of rv.workspaces) { const k = String(rw.id || rw.name); if (!wsBy.has(k)) wsBy.set(k, rw); }
  merged.workspaces = Array.from(wsBy.values()).slice(0, 200);
  merged.settings = mergeSettings3(local.settings || {}, rv.settings, (base && base.settings) || {});
  if (Object.keys(rv.v13).length) merged.v13 = rv.v13;
  merged.pulledAt = Date.now();
  return merged;
}
function applySyncSettings(remoteSettings) {
  if (!remoteSettings || typeof remoteSettings !== 'object') return;
  const safe = syncPolicy.filterSyncSettings(remoteSettings);
  const vv = syncPolicy.filterRemoteV13(remoteSettings.v13);
  if (Object.keys(vv).length) safe.v13 = vv;
  if (Object.keys(safe).length) ctx.store.updateSettings(safe);
}
async function syncNow() {
  if (syncState.busy) return { ok: false, error: 'Синхронизация уже выполняется' };
  syncState.busy = true;
  try {
    const cfg = syncCfg(); if (!cfg.url) return { ok: false, error: 'Укажите WebDAV URL в настройках' };
    const sec = readSecret(); if (!sec || !sec.passphrase) return { ok: false, error: 'Задайте пароль шифрования синхронизации' };
    await ensureRemoteDir(sec);
    const remoteUrl = syncRemoteFileUrl();
    let remoteData = null;
    const rg = await davRequest('GET', remoteUrl, sec);
    if (rg.ok) {
      const buf = Buffer.from(await rg.arrayBuffer());
      try { remoteData = decryptJson(buf, sec.passphrase); } catch { return { ok: false, error: 'Не удалось расшифровать удалённые данные (неверный пароль?)' }; }
    } else if (rg.status !== 404) { return { ok: false, error: 'WebDAV GET HTTP ' + rg.status }; }
    const local = syncPayload();
    let merged = local;
    if (remoteData) {
      merged = mergeSync(local, remoteData, readSyncState());
      const rv = syncPolicy.validateRemotePayload(remoteData);
      const incomingSettings = Object.assign({}, rv.settings, Object.keys(rv.v13).length ? { v13: rv.v13 } : {});
      const changed = syncPolicy.diffSettings(ctx.store.settings, incomingSettings);
      const win = BrowserWindow.getFocusedWindow();
      const opts = {
        type: 'question', buttons: [tr('Применить', 'Apply'), tr('Отмена', 'Cancel')], defaultId: 1, cancelId: 1, noLink: true,
        title: 'WebDAV-синхронизация',
        message: tr('Применить данные с сервера?', 'Apply data from the server?'),
        detail: tr('Закладки: ' + merged.bookmarks.length + ' (было ' + ((ctx.store.bookmarks || []).length) + ')\nЗаметки: ' + merged.notes.length + ' (было ' + ((ctx.store.notes || []).length) + ')\nНастройки: ' + (changed.length ? changed.join(', ') : 'изменений нет') + '\nСинхронизируются только безопасные настройки (whitelist); загрузки/сеть/приватность/расширения исключены. Новые данные сервера: цитаты +' + merged.citations.filter((c) => !(ctx.store.citations || []).some((x) => x && x.id === c.id)).length + ', выделения +' + (merged.highlights.length - collectHighlights(ctx.store.settings).length) + ', рабочие пространства +' + (merged.workspaces.length - ((ctx.store.getWorkspaces() || []).length)) + '.',
          'Bookmarks: ' + merged.bookmarks.length + ' (was ' + ((ctx.store.bookmarks || []).length) + ')\nNotes: ' + merged.notes.length + ' (was ' + ((ctx.store.notes || []).length) + ')\nSettings: ' + (changed.length ? changed.join(', ') : 'no changes') + '\nOnly safe whitelisted settings are synced; downloads/network/privacy/extensions are excluded. New from server: citations +' + merged.citations.filter((c) => !(ctx.store.citations || []).some((x) => x && x.id === c.id)).length + ', highlights +' + (merged.highlights.length - collectHighlights(ctx.store.settings).length) + ', workspaces +' + (merged.workspaces.length - ((ctx.store.getWorkspaces() || []).length)) + '.'),
      };
      const dr = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
      if (!dr || dr.response !== 0) return { ok: false, canceled: true, error: tr('Синхронизация отменена пользователем', 'Sync canceled by user') };
      try { ctx.store.backupNow(); } catch {}
      ctx.store.bookmarks = merged.bookmarks;
      ctx.store.notes = merged.notes;
      if (Array.isArray(merged.citations)) ctx.store.citations = merged.citations;
      if (Array.isArray(merged.highlights)) { const hmap = {}; for (const h of merged.highlights) { if (!h || !h.url) continue; (hmap[h.url] = hmap[h.url] || []).push({ id: h.id, text: h.text, createdAt: h.createdAt }); } ctx.store.updateSettings({ v11: { highlights: hmap } }); }
      if (Array.isArray(merged.workspaces) && typeof ctx.store.saveWorkspace === 'function') { for (const w of merged.workspaces) { try { ctx.store.saveWorkspace(w); } catch {} } }
      applySyncSettings(merged.settings || {});
      try { ctx.store.flush('all'); } catch {}
      announceProfile();
    }
    const payload = encryptJson(merged, sec.passphrase);
    const pr = await davRequest('PUT', remoteUrl, sec, { body: payload, headers: { 'Content-Type': 'application/octet-stream' } });
    if (!pr.ok) return { ok: false, error: 'WebDAV PUT HTTP ' + pr.status };
    writeSyncState(merged);
    ctx.store.updateSettings({ v13: { sync: { lastSync: Date.now() } } });
    syncState.last = Date.now();
    return { ok: true, pushed: !remoteData, merged: !!remoteData, bookmarks: merged.bookmarks.length, notes: merged.notes.length, at: Date.now() };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  finally { syncState.busy = false; }
}
function scheduleSync() {
  for (const t of syncIntervals.values()) clearInterval(t);
  syncIntervals.clear();
  const cfg = syncCfg();
  if (cfg.enabled && cfg.auto && cfg.url) {
    const ms = Math.max(5, cfg.intervalMin) * 60000;
    syncIntervals.set('main', setInterval(() => { syncNow().catch(() => {}); }, ms));
  }
}
async function testSync() {
  try {
    const cfg = syncCfg(); if (!cfg.url) return { ok: false, error: 'Укажите WebDAV URL' };
    const sec = readSecret();
    await ensureRemoteDir(sec);
    const r = await davRequest('PROPFIND', syncBase() + '/', sec, { headers: { Depth: '0' } });
    if (r.ok || r.status === 207 || r.status === 405) return { ok: true, status: r.status };
    return { ok: false, error: 'WebDAV HTTP ' + r.status };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
}
function registerSyncIpc() {
  ipcMain.handle('v13:sync:getConfig', () => { const cfg = syncCfg(); const sec = readSecret() || {}; return { ok: true, config: cfg, hasPassword: !!sec.password, hasPassphrase: !!sec.passphrase, busy: syncState.busy }; });
  ipcMain.handle('v13:sync:saveConfig', (_e, patch = {}) => {
    try {
      const next = Object.assign({}, syncCfg(), patch);
      if (next.url) {
        const v = safeNet.validateUrlSync(String(next.url), { allowLoopback: true, requireHttps: true, allowLocalHttp: true });
        if (!v.ok) return { ok: false, error: 'Недопустимый WebDAV URL: ' + v.error };
      }
      ctx.store.updateSettings({ v13: { sync: { enabled: next.enabled === true, url: String(next.url || '').trim().slice(0, 1000), username: String(next.username || '').slice(0, 200), remoteDir: String(next.remoteDir || 'QSDECSync').replace(/^\/+|\/+$/g, '').slice(0, 200) || 'QSDECSync', intervalMin: Math.max(5, Math.min(1440, Number(next.intervalMin) || 15)), auto: next.auto === true } } });
      scheduleSync();
      return { ok: true, config: syncCfg() };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v13:sync:saveSecret', (_e, { password, passphrase } = {}) => {
    const cur = readSecret() || {};
    const next = { password: password != null ? String(password) : (cur.password || ''), passphrase: passphrase != null ? String(passphrase) : (cur.passphrase || '') };
    if (passphrase != null) {
      const score = syncPolicy.scorePassphrase(passphrase);
      if (!syncPolicy.isAcceptablePassphrase(passphrase)) return { ok: false, error: score.message || 'Слишком слабый пароль шифрования (минимум 8 символов, разные регистры/цифры/символы)' };
    }
    const r = writeSecret(next);
    if (r && r.ok && next.passphrase) { const sc = syncPolicy.scorePassphrase(next.passphrase); return { ok: true, warning: sc.weak ? sc.message : '' }; }
    return r;
  });
  ipcMain.handle('v13:sync:test', () => testSync());
  ipcMain.handle('v13:sync:now', () => syncNow());
}

function register(c) {
  ctx = c;
  updates.configure(c);
  try { if (!v13().deviceId) ctx.store.updateSettings({ v13: { deviceId: crypto.randomBytes(8).toString('hex') } }); } catch {}
  registerProfileIpc();
  registerOllamaIpc();
  registerUpdatesIpc();
  registerSyncIpc();
  ipcMain.handle('v13:bookmarksCheck', async (_e, { ids } = {}) => { try { return await checkBookmarks(ids); } catch (err) { return { ok: false, error: String((err && err.message) || err), results: [] }; } });
  ipcMain.on('qsdec:get-fpsite', (e, url) => {
    try {
      const st = settings();
      let mode = (st.v10 && st.v10.privacy && st.v10.privacy.fpProfile) || 'off';
      if (mode === 'off' && st.privacy && st.privacy.antiFingerprint) mode = 'standard';
      const host = (() => { try { return new URL(String(url || '')).hostname.toLowerCase(); } catch { return ''; } })();
      const ex = Array.isArray(v13().privacy && v13().privacy.fpExceptions) ? v13().privacy.fpExceptions : [];
      const exempt = ex.some((p) => { const x = String(p || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\*\./, ''); return x && (host === x || host.endsWith('.' + x)); });
      e.returnValue = exempt ? 'off' : mode;
    } catch { e.returnValue = 'off'; }
  });
  scheduleSync();
  setTimeout(() => { if (!process.env.QSDEC_NO_AUTO_UPDATE) autoUpdateTick().catch(() => {}); }, 4000);
  setInterval(() => { if (!process.env.QSDEC_NO_AUTO_UPDATE) autoUpdateTick().catch(() => {}); }, 5 * 60 * 1000);
}

module.exports = { register, syncNow, checkUpdates, _enc: { encryptBuffer, decryptBuffer, encryptJson, decryptJson } };
