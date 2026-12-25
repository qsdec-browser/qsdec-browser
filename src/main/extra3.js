'use strict';
// QSDEC Browser 1.0.0 — main-process модуль новых возможностей
const { ipcMain, app, session, BrowserWindow, dialog, webContents, powerMonitor, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

let ctx = null;
const SAFE_PERMS = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write', 'keyboardLock']);
const dbgAttached = new Set();

function profileFile(name) { return path.join(ctx.getProfileDir(), name); }

function normOrigin(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (/^https?:$/.test(u.protocol)) return u.origin.toLowerCase();
  } catch {}
  return '';
}

function v10Privacy() {
  const v10 = (ctx.store.settings && ctx.store.settings.v10) || {};
  return v10.privacy || { fpProfile: 'standard', permissions: {}, permLog: [] };
}

function decidePermission(origin, permission) {
  const p = v10Privacy();
  const map = (p.permissions && p.permissions[origin]) || {};
  if (typeof map[permission] === 'boolean') return map[permission];
  return SAFE_PERMS.has(permission);
}

function logPermission(origin, permission, allowed) {
  try {
    const p = v10Privacy();
    const cur = Array.isArray(p.permLog) ? p.permLog : [];
    const entry = { origin, permission, allowed: !!allowed, ts: Date.now() };
    const next = cur.concat([entry]).slice(-100);
    ctx.store.updateSettings({ v10: { privacy: { permLog: next } } });
    ctx.broadcast('perm:log', entry);
  } catch (e) { console.error('perm log failed', e); }
}

function isTrustedInternalCapture(raw) {
  try { return typeof ctx.isTrustedCaptureUrl === 'function' && !!ctx.isTrustedCaptureUrl(raw); } catch { return false; }
}

function attachSession(ses) {
  if (!ses || ses.__qsdecPermAttached) return;
  try { ses.__qsdecPermAttached = true; } catch {}
  try {
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
      try {
        const rawUrls = [details && details.requestingUrl, details && details.securityOrigin, wc && wc.getURL ? wc.getURL() : ''].filter(Boolean);
        if (permission === 'display-capture' && rawUrls.some(isTrustedInternalCapture)) { callback(true); return; }
        const origin = normOrigin((details && (details.requestingUrl || details.securityOrigin)) || (wc && wc.getURL ? wc.getURL() : ''));
        const ok = origin ? decidePermission(origin, permission) : false;
        if (origin) logPermission(origin, permission, ok);
        callback(!!ok);
      } catch { try { callback(false); } catch {} }
    });
  } catch (e) { console.error('perm request handler failed', e); }
  try {
    ses.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
      try {
        const rawUrls = [details && details.requestingUrl, requestingOrigin, wc && wc.getURL ? wc.getURL() : ''].filter(Boolean);
        if (permission === 'display-capture' && rawUrls.some(isTrustedInternalCapture)) return true;
        const origin = normOrigin(requestingOrigin || (details && details.requestingUrl) || (wc && wc.getURL ? wc.getURL() : ''));
        if (!origin) return SAFE_PERMS.has(permission);
        return decidePermission(origin, permission);
      } catch { return false; }
    });
  } catch (e) { console.error('perm check handler failed', e); }
}

function readChats() {
  try {
    const file = profileFile('ai-chats-v10.dat');
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, 'utf8');
    if (raw.startsWith('enc:')) {
      if (!safeStorage.isEncryptionAvailable()) return [];
      return JSON.parse(safeStorage.decryptString(Buffer.from(raw.slice(4), 'base64')));
    }
    return JSON.parse(raw);
  } catch { return []; }
}

function writeChats(chats) {
  const file = profileFile('ai-chats-v10.dat');
  const data = JSON.stringify(Array.isArray(chats) ? chats.slice(0, 30) : []);
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(file, 'enc:' + safeStorage.encryptString(data).toString('base64'), 'utf8');
  else fs.writeFileSync(file, data, 'utf8');
}

function profilesBase() { return path.join(app.getPath('userData'), 'Profiles'); }
function iconsFile() { return path.join(app.getPath('userData'), 'profile-icons.json'); }
function readIcons() { try { const j = JSON.parse(fs.readFileSync(iconsFile(), 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } }
function profilesList() {
  const base = profilesBase();
  const icons = readIcons();
  let dirs = [];
  try { dirs = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch {}
  const cur = path.resolve(ctx.getProfileDir());
  const list = [];
  for (const name of dirs.slice(0, 40)) {
    const dir = path.resolve(path.join(base, name));
    list.push({ name, dir, active: dir.toLowerCase() === cur.toLowerCase(), icon: icons[name] || '' });
  }
  const curName = path.basename(cur);
  if (!list.some((x) => x.active)) list.unshift({ name: curName || 'Профиль', dir: cur, active: true, icon: icons[curName] || '' });
  return list;
}

function register(c) {
  ctx = c;
  try { attachSession(session.defaultSession); } catch {}
  try { app.on('session-created', (ses) => attachSession(ses)); } catch {}

  // --- Разрешения сайтов ---
  ipcMain.handle('perm:set', (e, { origin, permission, allowed } = {}) => {
    const o = normOrigin(origin); const p = String(permission || '').slice(0, 40);
    if (!o || !p) return ctx.store.settings;
    const cur = v10Privacy();
    const perms = Object.assign({}, cur.permissions || {});
    perms[o] = Object.assign({}, perms[o] || {}, { [p]: allowed === true });
    const s = ctx.store.updateSettings({ v10: { privacy: { permissions: perms } } });
    ctx.broadcast('settings:changed', s, e.sender.id);
    return s;
  });
  ipcMain.handle('perm:clear', (e, { origin } = {}) => {
    const cur = v10Privacy();
    const perms = Object.assign({}, cur.permissions || {});
    if (origin) delete perms[normOrigin(origin)]; else { for (const k of Object.keys(perms)) delete perms[k]; }
    const s = ctx.store.updateSettings({ v10: { privacy: { permissions: perms } } });
    ctx.broadcast('settings:changed', s, e.sender.id);
    return s;
  });
  ipcMain.handle('perm:log:clear', (e) => {
    const s = ctx.store.updateSettings({ v10: { privacy: { permLog: [] } } });
    ctx.broadcast('settings:changed', s, e.sender.id);
    return s;
  });

  // --- Превью вкладки при наведении ---
  ipcMain.handle('tab:preview', async (_e, { wcId } = {}) => {
    try {
      const wc = webContents.fromId(Number(wcId));
      if (!wc || wc.isDestroyed() || wc.isCrashed()) return { ok: false };
      const img = await wc.capturePage();
      if (!img || img.isEmpty()) return { ok: false };
      const size = img.getSize();
      const out = size.width > 440 ? img.resize({ width: 440 }) : img;
      return { ok: true, dataUrl: out.toDataURL(), width: out.getSize().width, height: out.getSize().height };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // --- Две страницы рядом ---
  ipcMain.handle('compare:open', (_e, { a, b } = {}) => {
    try {
      const ua = String(a || ''); const ub = String(b || '');
      if (!/^https?:\/\//i.test(ua) || !/^https?:\/\//i.test(ub)) return { ok: false, error: 'Нужны две веб-страницы' };
      const win = new BrowserWindow({
        width: 1320, height: 820, minWidth: 820, minHeight: 520, show: false,
        title: 'QSDEC Browser — ' + trTitle(), icon: ctx.iconPath,
        backgroundColor: '#0f0d1a',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: false, webviewTag: true, spellcheck: false },
      });
      win.setMenuBarVisibility(false);
      win.once('ready-to-show', () => { if (!win.isDestroyed()) win.show(); });
      win.loadFile(path.join(__dirname, '..', 'renderer', 'compare.html'), { query: { a: ua, b: ub } });
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // --- Проверка загрузки Microsoft Defender ---
  ipcMain.handle('downloads:defender', (_e, { path: filePath } = {}) => {
    if (process.platform !== 'win32') return { ok: false, error: 'Проверка Microsoft Defender доступна только в Windows' };
    try {
      const safeFs = require('./safe-fs');
      const raw = String(filePath || '').trim();
      const pv = safeFs.validatePathString(raw, { requireAbsolute: true });
      if (!pv.ok) return { ok: false, error: pv.error };
      let real;
      try { real = fs.realpathSync.native(raw); } catch { return { ok: false, error: 'Файл не найден на диске' }; }
      const downloads = Array.isArray(ctx && ctx.store && ctx.store.downloads) ? ctx.store.downloads : [];
      let linked = false;
      for (const d of downloads) {
        if (!d || !d.path) continue;
        try { if (fs.realpathSync.native(String(d.path)).toLowerCase() === real.toLowerCase()) { linked = true; break; } } catch {}
      }
      if (!linked) return { ok: false, error: 'Файл не связан с загрузкой браузера' };
      const st0 = fs.lstatSync(real);
      if (!st0.isFile() || st0.isSymbolicLink()) return { ok: false, error: 'Недопустимый файл' };
      const fp = real;
      if (!fp) return { ok: false, error: 'Файл не найден на диске' };
      const cands = [
        path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe'),
        path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Defender', 'MpCmdRun.exe'),
      ];
      const exe = cands.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
      if (!exe) return { ok: false, error: 'MpCmdRun.exe (Microsoft Defender) не найден в системе' };
      const r = spawnSync(exe, ['-Scan', '-ScanType', '3', '-File', fp], { windowsHide: true, timeout: 180000, encoding: 'utf8' });
      const out = (((r.stdout || '') + '\n' + (r.stderr || '')).trim()).slice(-600);
      const code = typeof r.status === 'number' ? r.status : -1;
      if (r.error) return { ok: false, error: String(r.error.message || r.error) };
      const clean = code === 0;
      return { ok: true, clean, code, threat: !clean, output: out };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // --- Экспорт заметок/цитат в PDF ---
  ipcMain.handle('notes:exportPdf', async (e, { title, html } = {}) => {
    let hw = null;
    try {
      const win = BrowserWindow.fromWebContents(e.sender);
      const safe = String(title || 'qsdec-notes').replace(/[\\/:*?"<>|]/g, '_').slice(0, 70) || 'qsdec-notes';
      const r = await dialog.showSaveDialog(win, { title: 'Сохранить PDF', defaultPath: path.join(ctx.getDownloadsDir(), safe + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      if (r.canceled || !r.filePath) return { canceled: true };
      hw = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
      await hw.loadURL('data:text/html;charset=utf-8;base64,' + Buffer.from(String(html || ''), 'utf8').toString('base64'));
      await new Promise((res) => setTimeout(res, 250));
      const data = await hw.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
      fs.writeFileSync(r.filePath, data);
      try { hw.destroy(); } catch {}
      return { ok: true, path: r.filePath };
    } catch (err) { try { if (hw && !hw.isDestroyed()) hw.destroy(); } catch {} return { ok: false, error: String((err && err.message) || err) }; }
  });

  // --- Несколько чатов ИИ ---
  ipcMain.handle('ai:chats:load', () => { try { return { ok: true, chats: readChats() }; } catch (err) { return { ok: false, chats: [], error: String((err && err.message) || err) }; } });
  ipcMain.handle('ai:chats:save', (_e, { chats } = {}) => { try { writeChats(chats); return { ok: true }; } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });

  // --- Питание: автопрофиль ---
  ipcMain.handle('power:get', () => ({ onBattery: powerMonitor.isOnBatteryPower() }));
  try {
    powerMonitor.on('on-battery', () => ctx.broadcast('power:source', { onBattery: true }));
    powerMonitor.on('on-ac', () => ctx.broadcast('power:source', { onBattery: false }));
  } catch {}

  // --- Профили: список и иконки ---
  ipcMain.handle('profiles:list', () => profilesList());
  ipcMain.handle('profiles:icon:set', (_e, { name, icon } = {}) => {
    try {
      const icons = readIcons();
      const key = String(name || '').slice(0, 80);
      if (key) icons[key] = String(icon || '').slice(0, 8);
      fs.writeFileSync(iconsFile(), JSON.stringify(icons), 'utf8');
      return { ok: true, list: profilesList() };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // --- Обратная связь ---
  ipcMain.handle('feedback:save', (_e, { text } = {}) => {
    try {
      const body = String(text || '').trim().slice(0, 4000);
      if (!body) return { ok: false, error: 'Пустé сообщение' };
      const dir = path.join(ctx.getProfileDir(), 'feedback');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'feedback-' + new Date().toISOString().replace(/[:.]/g, '-') + '.txt');
      fs.writeFileSync(file, body + '\n\n---\nQSDEC Browser ' + app.getVersion() + ' · ' + process.platform + ' ' + process.arch + '\n', 'utf8');
      return { ok: true, path: file };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // --- Лимит сети для фоновых вкладок (CDP emulation) ---
  ipcMain.handle('perf:netLimit', async (_e, { wcId, enabled } = {}) => {
    try {
      const wc = webContents.fromId(Number(wcId));
      if (!wc || wc.isDestroyed()) return { ok: false };
      const id = Number(wcId);
      if (!dbgAttached.has(id)) {
        try { wc.debugger.attach('1.3'); } catch {}
        dbgAttached.add(id);
        wc.once('destroyed', () => dbgAttached.delete(id));
        try { await wc.debugger.sendCommand('Network.enable'); } catch {}
      }
      if (!wc.debugger.isAttached()) return { ok: false, error: 'debugger not attached' };
      await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
        offline: false, latency: enabled ? 350 : 0,
        downloadThroughput: enabled ? 64 * 1024 : -1,
        uploadThroughput: enabled ? 32 * 1024 : -1,
      });
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
}

function trTitle() { return 'Сравнение страниц'; }

module.exports = { register };
