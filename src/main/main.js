'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, clipboard, Notification, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { pathToFileURL, fileURLToPath } = require('url');
const guards = require('../shared/security-guards');

const ipcSecurity = require('./ipc-security');
ipcSecurity.install(ipcMain, {
  getRendererHtml: () => RENDERER_HTML,
  getScreenCaptureHtml: () => SCREEN_CAPTURE_HTML,
  isManagedWindow: (wc) => {
    try {
      const win = BrowserWindow.fromWebContents(wc);
      return !!(win && !win.isDestroyed() && winInfo.has(win.id));
    } catch { return false; }
  },
});

const { Store } = require('./store');
const adblock = require('./adblock');
const extras = require('./extras');
const screenCaptureSecurity = require('./screen-capture');

const ROOT = path.join(__dirname, '..', '..');
const RENDERER_HTML = path.join(__dirname, '..', 'renderer', 'index.html');
const SCREEN_CAPTURE_HTML = path.join(__dirname, '..', 'renderer', 'screen-capture.html');
const PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'preload.js');
const SCREEN_CAPTURE_PRELOAD = path.join(__dirname, '..', 'preload', 'screen-capture-preload.js');
const WEBVIEW_PRELOAD = path.join(__dirname, '..', 'preload', 'webview-preload.js');
const platform = require('./platform');
const diagnostics = require('./diagnostics');
const ICON_PATH = platform.iconPath(ROOT);
const WEBVIEW_PRELOAD_URL = pathToFileURL(WEBVIEW_PRELOAD).href;
const LEGAL_VERSION_FALLBACK = '2026-12-25.5';
let LEGAL_VERSION = LEGAL_VERSION_FALLBACK;
let LEGAL_MANIFEST = { version: LEGAL_VERSION, revisions: { eula: 8, privacy: 6, license: 6, sourceCodeLicense: 2, thirdParty: 8 }, files: { eula: 'EULA.txt', privacy: 'PRIVACY.txt', license: 'LICENSE.txt', sourceCodeLicense: 'SOURCE-CODE-LICENSE.txt', thirdParty: 'THIRD-PARTY-NOTICES.txt' } };
function legalDir() { return app.isPackaged ? path.join(process.resourcesPath, 'legal') : path.join(ROOT, 'legal'); }
function loadLegalMeta() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(legalDir(), 'manifest.json'), 'utf8'));
    if (raw && typeof raw === 'object') {
      if (typeof raw.version === 'string' && /^\d{4}-\d{2}-\d{2}\.\d+$/.test(raw.version)) LEGAL_VERSION = raw.version;
      if (raw.revisions && typeof raw.revisions === 'object') LEGAL_MANIFEST.revisions = raw.revisions;
      if (raw.files && typeof raw.files === 'object') LEGAL_MANIFEST.files = raw.files;
      LEGAL_MANIFEST = { ...LEGAL_MANIFEST, version: LEGAL_VERSION };
    }
  } catch {}
}
function legalInfoPublic() { return { version: LEGAL_VERSION, revisions: LEGAL_MANIFEST.revisions || {} }; }
diagnostics.install();
diagnostics.mark('main-loaded');

function isRendererUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol !== 'file:') return false;
    u.search = '';
    u.hash = '';
    return platform.pathsEqual(path.resolve(fileURLToPath(u)), RENDERER_HTML);
  } catch { return false; }
}

if (process.platform === 'win32') app.setAppUserModelId('com.qsdec.browser');

let store = null;
let profileDir = '';
const windows = new Set();
const winInfo = new Map();
let lastFocusedWin = null;
const activeDownloads = new Map();
const screenCaptureSessions = new WeakSet();
let screenCapturePending = null;
let screenCaptureIpcReady = false;

const BUILTIN_ENGINES = {
  duckduckgo: { name: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s' },
  yandex: { name: 'Яндекс', template: 'https://yandex.ru/search/?text=%s' },
  google: { name: 'Google', template: 'https://www.google.com/search?q=%s' },
  bing: { name: 'Bing', template: 'https://www.bing.com/search?q=%s' },
  brave: { name: 'Brave Search', template: 'https://search.brave.com/search?q=%s' },
  startpage: { name: 'Startpage', template: 'https://www.startpage.com/sp/search?query=%s' },
  mojeek: { name: 'Mojeek', template: 'https://www.mojeek.com/search?q=%s' },
};

function uiLang() {
  const s = store ? store.settings : null;
  const l = s ? s.language : 'system';
  if (l === 'ru' || l === 'en') return l;
  return app.getLocale().toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

function tr(ru, en) {
  return uiLang() === 'en' ? en : ru;
}

function getEngine() {
  const s = store.settings;
  const custom = (s.search.customEngines || []).find((e) => e.id === s.search.engine);
  return custom || BUILTIN_ENGINES[s.search.engine] || BUILTIN_ENGINES.duckduckgo;
}

function buildSearchUrl(q) {
  return getEngine().template.split('%s').join(encodeURIComponent(q));
}

// ---------------------------------------------------------------------------
// Профиль
// ---------------------------------------------------------------------------

// Однократный перенос данных из каталога прежней версии (%APPDATA%\Prism Browser)
// в новый каталог QSDEC Browser при первом запуске после ребрендинга.
function migrateLegacyUserData() {
  try {
    const userData = app.getPath('userData');
    const bootstrapFile = path.join(userData, 'bootstrap.json');
    if (fs.existsSync(bootstrapFile)) return;
    const legacyDir = path.join(app.getPath('appData'), 'Prism Browser');
    if (path.resolve(legacyDir).toLowerCase() === path.resolve(userData).toLowerCase()) return;
    const legacyBootstrap = path.join(legacyDir, 'bootstrap.json');
    if (!fs.existsSync(legacyBootstrap)) return;
    let legacyProfile = path.join(legacyDir, 'Profile');
    try {
      const j = JSON.parse(fs.readFileSync(legacyBootstrap, 'utf8'));
      if (j && typeof j.profileDir === 'string' && j.profileDir) legacyProfile = j.profileDir;
    } catch {}
    const newProfile = path.join(userData, 'Profile');
    fs.mkdirSync(userData, { recursive: true });
    if (fs.existsSync(legacyProfile) && !fs.existsSync(newProfile)) {
      fs.cpSync(legacyProfile, newProfile, { recursive: true });
    }
    fs.writeFileSync(bootstrapFile, JSON.stringify({ profileDir: newProfile }, null, 2), 'utf8');
    const icons = path.join(legacyDir, 'profile-icons.json');
    if (fs.existsSync(icons) && !fs.existsSync(path.join(userData, 'profile-icons.json'))) {
      fs.copyFileSync(icons, path.join(userData, 'profile-icons.json'));
    }
    console.log('legacy profile migrated to', newProfile);
  } catch (e) {
    console.error('legacy profile migration failed', e);
  }
}

function ensureProfileDir() {
  const profileArg = process.argv.find((a) => typeof a === 'string' && a.startsWith('--qsdec-profile='));
  if (profileArg) return profileArg.slice('--qsdec-profile='.length);
  if (process.env.QSDEC_PROFILE_DIR) return process.env.QSDEC_PROFILE_DIR;
  migrateLegacyUserData();
  const bootstrapFile = path.join(app.getPath('userData'), 'bootstrap.json');
  try {
    const j = JSON.parse(fs.readFileSync(bootstrapFile, 'utf8'));
    if (j && typeof j.profileDir === 'string' && j.profileDir) return j.profileDir;
  } catch {}
  const def = path.join(app.getPath('userData'), 'Profile');
  let dir = null;
  if (!process.env.QSDEC_NO_PROMPT) {
    const res = dialog.showMessageBoxSync({
      type: 'question',
      title: 'QSDEC Browser',
      message: 'Где хранить данные браузера?',
      detail: 'Рекомендуется папка в AppData. Можно выбрать другую папку, например на диске D:.',
      buttons: ['В AppData (рекомендуется)', 'Выбрать папку…'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (res === 1) {
      const picked = dialog.showOpenDialogSync({
        title: 'Выберите папку для данных QSDEC Browser',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (picked && picked[0]) dir = path.join(picked[0], 'QSDECBrowser-Data');
    }
  }
  if (!dir) dir = def;
  try {
    fs.mkdirSync(path.dirname(bootstrapFile), { recursive: true });
    fs.writeFileSync(bootstrapFile, JSON.stringify({ profileDir: dir }, null, 2), 'utf8');
  } catch (e) {
    console.error('bootstrap write failed', e);
  }
  return dir;
}

// ---------------------------------------------------------------------------
// Рассылка событий
// ---------------------------------------------------------------------------

function broadcast(channel, payload, excludeWcId) {
  for (const w of windows) {
    if (w.isDestroyed()) continue;
    if (excludeWcId && w.webContents.id === excludeWcId) continue;
    try {
      w.webContents.send(channel, payload);
    } catch {}
  }
}

let dlTimer = null;
function broadcastDownloads(immediate) {
  const send = () => {
    dlTimer = null;
    for (const w of windows) {
      if (w.isDestroyed()) continue;
      const info = winInfo.get(w.id);
      if (info && info.isPrivate) continue;
      try {
        w.webContents.send('downloads:update', store.downloads);
      } catch {}
    }
  };
  if (immediate) {
    if (dlTimer) clearTimeout(dlTimer);
    send();
    return;
  }
  if (dlTimer) return;
  dlTimer = setTimeout(send, 200);
}

// ---------------------------------------------------------------------------
// Загрузки
// ---------------------------------------------------------------------------

function getDownloadsDir() {
  const f = store && store.settings.downloads ? store.settings.downloads.folder : '';
  if (f) {
    try { fs.mkdirSync(f, { recursive: true }); return f; } catch {}
  }
  return app.getPath('downloads');
}

function defaultVideoDir() {
  try {
    const base = app.getPath('videos') || path.join(app.getPath('home'), 'Videos');
    return path.join(base, 'QSDEC Browser');
  } catch { return path.join(app.getPath('downloads'), 'QSDEC Browser'); }
}

function isSafeVideoFolder(raw) {
  try {
    const p = path.resolve(String(raw || ''));
    if (!raw || !path.isAbsolute(p)) return false;
    const root = path.parse(p).root;
    if (p.toLowerCase() === root.toLowerCase()) return false;
    const forbidden = [process.env.SystemRoot, process.env.windir, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData]
      .filter(Boolean).map((x) => path.resolve(x).toLowerCase());
    const low = p.toLowerCase();
    for (const base of forbidden) {
      if (low === base || low.startsWith(base + path.sep)) return false;
    }
    return true;
  } catch { return false; }
}

function testDirWritable(dir) {
  try {
    const probe = path.join(dir, '.qsdec-write-test-' + process.pid + '-' + Date.now() + '.tmp');
    fs.writeFileSync(probe, 'ok', { flag: 'wx' });
    try { fs.unlinkSync(probe); } catch {}
    return { ok: true };
  } catch (e) {
    return { ok: false, code: (e && e.code) || 'EACCES', message: String((e && e.message) || e) };
  }
}

function videoSaveStatus() {
  const configured = String((store && store.settings.videoSave && store.settings.videoSave.folder) || '').trim();
  const dir = configured || defaultVideoDir();
  const isDefault = !configured;
  let exists = false, isDir = false, writable = false, error = '';
  try {
    if (fs.existsSync(dir)) {
      const st = fs.statSync(dir);
      exists = true; isDir = st.isDirectory();
      if (isDir) {
        const probe = testDirWritable(dir);
        writable = probe.ok;
        if (!probe.ok) error = probe.code || 'EACCES';
      } else error = 'ENOTDIR';
    } else error = 'ENOENT';
  } catch (e) { error = (e && e.code) || String((e && e.message) || e); }
  return { dir, configured, isDefault, exists, isDir, writable, error, safe: isSafeVideoFolder(dir) };
}

function ensureVideoSaveDir() {
  const st = videoSaveStatus();
  if (!st.safe) {
    return { ok: false, code: 'VIDEO_DIR_UNSAFE', error: tr('Недопустимый путь сохранения видео. Выберите другую папку в настройках → QSDEC-инструменты → Путь сохранения видео.', 'Unsafe video save path. Choose another folder in Settings → QSDEC tools → Video save path.') };
  }
  if (!st.isDefault && (!st.exists || !st.isDir)) {
    return { ok: false, code: 'VIDEO_DIR_MISSING', error: tr('Папка для сохранения видео не найдена: ', 'Video save folder not found: ') + st.dir + tr('. Выберите другую папку в настройках → QSDEC-инструменты → Путь сохранения видео.', '. Choose another folder in Settings → QSDEC tools → Video save path.') };
  }
  if (!st.isDefault && !st.writable) {
    return { ok: false, code: 'VIDEO_DIR_NO_ACCESS', error: tr('Нет прав на запись в папку сохранения видео: ', 'No write access to video save folder: ') + st.dir + tr('. Выберите другую папку в настройках.', '. Choose another folder in settings.') };
  }
  try {
    if (!st.exists) fs.mkdirSync(st.dir, { recursive: true });
    const probe = testDirWritable(st.dir);
    if (!probe.ok) return { ok: false, code: 'VIDEO_DIR_NO_ACCESS', error: tr('Нет прав на запись в папку сохранения видео: ', 'No write access to video save folder: ') + st.dir + tr('. Выберите другую папку в настройках.', '. Choose another folder in settings.') };
    return { ok: true, dir: st.dir, isDefault: st.isDefault };
  } catch (e) {
    return { ok: false, code: 'VIDEO_DIR_NO_ACCESS', error: tr('Не удалось открыть или создать папку для сохранения видео: ', 'Could not open or create video save folder: ') + st.dir + tr('. Выберите другую папку в настройках.', '. Choose another folder in settings.') };
  }
}

function uniqueFilePath(dir, baseName, ext) {
  let base = String(baseName || 'video').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').replace(/[. ]+$/g, '').trim().slice(0, 80) || 'video';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(base)) base = '_' + base;
  fs.mkdirSync(dir, { recursive: true });
  let candidate = path.join(dir, base + ext);
  if (!fs.existsSync(candidate)) return candidate;
  for (let i = 2; i < 1000; i++) {
    candidate = path.join(dir, base + '-' + i + ext);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, base + '-' + Date.now() + ext);
}

function uniqueSavePath(dir, filename) {
  let base = String(filename || 'download')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!base) base = 'download';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(base)) base = '_' + base;
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {}
  let candidate = path.join(dir, base);
  if (!fs.existsSync(candidate)) return candidate;
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  for (let i = 1; i < 1000; i++) {
    candidate = path.join(dir, `${stem} (${i})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, `${stem} (${Date.now()})${ext}`);
}

function handleWillDownload(item, isPrivate) {
  const id = 'dl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const filename = item.getFilename() || 'download';
  const entry = {
    id,
    filename,
    url: item.getURL(),
    path: '',
    totalBytes: item.getTotalBytes() || 0,
    receivedBytes: 0,
    state: 'progressing',
    paused: false,
    speed: 0,
    startedAt: Date.now(),
    endedAt: 0,
  };
  activeDownloads.set(id, { item, entry, isPrivate });
  try {
    if (store.settings.downloads.askWhere) {
      item.setSaveDialogOptions({
        title: tr('Сохранить файл', 'Save file'),
        defaultPath: path.join(getDownloadsDir(), filename),
      });
    } else {
      const p = uniqueSavePath(getDownloadsDir(), filename);
      item.setSavePath(p);
      entry.path = p;
    }
  } catch (e) {
    console.error('download setup failed', e);
  }
  if (!isPrivate) {
    store.addDownload(entry);
    broadcastDownloads(true);
  }
  let lastSpeedBytes = 0;
  let lastSpeedTs = Date.now();
  const sync = () => {
    entry.receivedBytes = item.getReceivedBytes();
    entry.totalBytes = item.getTotalBytes() || entry.totalBytes;
    entry.paused = item.isPaused();
  };
  item.on('updated', (_e, state) => {
    sync();
    const nowTs = Date.now();
    if (nowTs - lastSpeedTs >= 400) {
      const db = entry.receivedBytes - lastSpeedBytes;
      entry.speed = db > 0 ? Math.max(0, Math.round((db * 1000) / (nowTs - lastSpeedTs))) : 0;
      lastSpeedBytes = entry.receivedBytes;
      lastSpeedTs = nowTs;
    }
    entry.state = state === 'interrupted' ? 'interrupted' : entry.paused ? 'paused' : 'progressing';
    // QSDEC 1.0.0: ограничение скорости загрузки (плавное торможение паузами)
    try {
      const limKB = Number(store.settings.v10 && store.settings.v10.downloads && store.settings.v10.downloads.speedLimitKB) || 0;
      if (limKB > 0 && entry.state === 'progressing' && !entry._thrPaused && entry.speed > limKB * 1024) {
        const nowT = Date.now();
        if (!entry._thrUntil || nowT >= entry._thrUntil) {
          const wait = Math.min(1500, Math.max(220, Math.round(45000 / Math.max(1, limKB))));
          entry._thrUntil = nowT + wait + 250; entry._thrPaused = true;
          try { item.pause(); } catch {}
          setTimeout(() => { entry._thrPaused = false; try { if (item.getState && item.getState() === 'paused' && item.canResume && item.canResume()) item.resume(); } catch {} }, wait);
        }
      }
    } catch {}
    const savePath = item.getSavePath() || entry.path;
    if (savePath) entry.path = savePath;
    if (!isPrivate) {
      store.updateDownload(id, {
        receivedBytes: entry.receivedBytes,
        totalBytes: entry.totalBytes,
        paused: entry.paused,
        state: entry.state,
        path: entry.path,
        speed: entry.paused ? 0 : entry.speed,
      });
      broadcastDownloads(false);
    }
  });
  item.once('done', (_e, state) => {
    sync();
    entry.state = state;
    entry.endedAt = Date.now();
    entry.path = item.getSavePath() || entry.path;
    entry.paused = false;
    entry.speed = 0;
    activeDownloads.delete(id);
    if (!isPrivate) {
      store.updateDownload(id, {
        receivedBytes: entry.receivedBytes,
        totalBytes: entry.totalBytes,
        state,
        path: entry.path,
        paused: false,
        speed: 0,
        endedAt: entry.endedAt,
      });
      broadcastDownloads(true);
    }
    if (state === 'completed') {
      if (store.settings.downloads.openAfter && entry.path) {
        autoOpenDownload(entry, isPrivate);
      }
      if (store.settings.downloads.notify && Notification.isSupported()) {
        try {
          const n = new Notification({
            title: 'QSDEC Browser',
            body: tr('Загрузка завершена: ', 'Download complete: ') + entry.filename,
          });
          n.on('click', () => {
            if (entry.path) shell.showItemInFolder(entry.path);
          });
          n.show();
        } catch {}
      }
    }
  });
}

function attachDownloads(ses, isPrivate) {
  ses.on('will-download', (_event, item) => {
    handleWillDownload(item, isPrivate);
  });
}

// SEC-06: EPUB открывается внутренней читалкой, опасные типы не открываются автоматически,
// ручное открытие опасного типа требует явного подтверждения, private-загрузки не автооткрываются.
function autoOpenDownload(entry, isPrivate) {
  try {
    if (isPrivate || !entry || !entry.path) return;
    if (guards.isEpubPath(entry.path)) { broadcast('downloads:open-epub', { path: entry.path }); return; }
    if (guards.isDangerousDownloadPath(entry.path)) return;
    shell.openPath(entry.path).catch(() => {});
  } catch {}
}

async function openDownloadManual(entry) {
  try {
    if (!entry || !entry.path) return;
    if (guards.isEpubPath(entry.path)) { broadcast('downloads:open-epub', { path: entry.path }); return; }
    if (guards.isDangerousDownloadPath(entry.path)) {
      const win = BrowserWindow.getFocusedWindow();
      const opts = {
        type: 'warning', buttons: [tr('Открыть всё равно', 'Open anyway'), tr('Отмена', 'Cancel')],
        defaultId: 1, cancelId: 1, noLink: true, title: tr('Открытие файла', 'Open file'),
        message: tr('Файл потенциально опасен', 'This file may be dangerous'),
        detail: tr('«' + (entry.filename || path.basename(entry.path)) + '» — исполняемый или потенциально опасный тип файла. Открыть его системным обработчиком?', '“' + (entry.filename || path.basename(entry.path)) + '” is an executable or potentially dangerous file type. Open it with the system handler?'),
      };
      const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
      if (!r || r.response !== 0) return;
    }
    shell.openPath(entry.path).catch(() => {});
  } catch {}
}

async function downloadsAction(id, action) {
  const rec = activeDownloads.get(id);
  const item = rec ? rec.item : null;
  const entry = store.downloads.find((d) => d.id === id) || (rec ? rec.entry : null);
  try {
    if (action === 'pause' && item) {
      if (item.canPause && item.canPause()) item.pause();
    } else if (action === 'resume' && item) {
      if (item.canResume && item.canResume()) item.resume();
    } else if (action === 'cancel' && item) {
      item.cancel();
    } else if (action === 'open' && entry && entry.path) {
      await openDownloadManual(entry);
    } else if (action === 'folder' && entry && entry.path) {
      shell.showItemInFolder(entry.path);
    } else if (action === 'retry' && entry && entry.url) {
      if (/^https?:\/\//i.test(String(entry.url))) session.defaultSession.downloadURL(entry.url);
    } else if (action === 'remove' && !item) {
      store.removeDownload(id);
    }
  } catch (e) {
    console.error('download action failed', e);
  }
}

// ---------------------------------------------------------------------------
// Окна
// ---------------------------------------------------------------------------

function createWindow({ isPrivate = false, startUrl = '' } = {}) {
  const partition = isPrivate ? 'private-' + crypto.randomBytes(6).toString('hex') : null;
  let ses = null;
  if (isPrivate) {
    ses = session.fromPartition(partition, { cache: false });
    try { ses.setSpellCheckerEnabled(false); } catch {}
    adblock.attachSession(ses);
    attachDownloads(ses, true);
  }
  const isMac = platform.isMac();
  const win = new BrowserWindow({
    width: isPrivate ? 1280 : 1360,
    height: isPrivate ? 820 : 860,
    minWidth: 960,
    minHeight: 580,
    show: false,
    backgroundColor: isPrivate ? '#1b1230' : '#0f0d1a',
    title: 'QSDEC Browser',
    icon: isMac ? undefined : ICON_PATH,
    titleBarStyle: isMac ? 'hiddenInset' : (platform.isWindows() ? 'hidden' : 'default'),
    ...(platform.isWindows() ? {
      titleBarOverlay: isPrivate
        ? { color: '#2a1b4a', symbolColor: '#f3e8ff', height: 38 }
        : { color: '#0f0d1a', symbolColor: '#ece9ff', height: 38 },
    } : {}),
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: false,
      backgroundThrottling: true,
    additionalArguments: [
      isPrivate ? '--qsdec-private=1' : '--qsdec-private=0',
      partition ? '--qsdec-partition=' + partition : '--qsdec-partition=',
      process.env.QSDEC_SKIP_EULA === '1' ? '--qsdec-skip-eula=1' : '--qsdec-skip-eula=0',
      '--qsdec-internal-html=' + RENDERER_HTML,
      '--qsdec-webview-preload-url=' + WEBVIEW_PRELOAD_URL,
    ],
    },
  });
  windows.add(win);
  winInfo.set(win.id, { isPrivate, partition, ses, startUrl });
  lastFocusedWin = win;
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.show();
  });
  win.webContents.once('did-finish-load', () => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  });
  win.on('focus', () => {
    lastFocusedWin = win;
  });
  win.on('closed', () => {
    windows.delete(win);
    winInfo.delete(win.id);
    if (isPrivate && ses) {
      try {
        ses.clearStorageData().catch(() => {});
      } catch {}
    }
    if (lastFocusedWin === win) lastFocusedWin = [...windows][0] || null;
  });
  win.loadFile(RENDERER_HTML);
  return win;
}

function hostWindowOf(contents) {
  try {
    const host = contents.hostWebContents;
    const wc = host || contents;
    return BrowserWindow.fromWebContents(wc) || null;
  } catch {
    return BrowserWindow.fromWebContents(contents) || null;
  }
}

// ---------------------------------------------------------------------------
// Контекстное меню
// ---------------------------------------------------------------------------

function openContextMenu(contents, params) {
  const win = hostWindowOf(contents);
  const isWebview = contents.getType() === 'webview';
  const template = [];
  if (!isWebview) {
    if (params.isEditable) {
      template.push(
        { label: tr('Вырезать', 'Cut'), role: 'cut', enabled: params.editFlags.canCut },
        { label: tr('Копировать', 'Copy'), role: 'copy', enabled: params.editFlags.canCopy },
        { label: tr('Вставить', 'Paste'), role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: tr('Выделить всё', 'Select all'), role: 'selectAll' }
      );
    } else if (params.selectionText) {
      template.push({ label: tr('Копировать', 'Copy'), role: 'copy' });
    }
    if (template.length) {
      Menu.buildFromTemplate(template).popup({ window: win || undefined });
    }
    return;
  }

  const sendOpen = (url) => {
    if (win && !win.isDestroyed()) win.webContents.send('open-new-tab', { url, background: false });
  };

  if (params.linkURL) {
    template.push(
      { label: tr('Открыть в новой вкладке', 'Open in new tab'), click: () => sendOpen(params.linkURL) },
      { label: tr('Скопировать ссылку', 'Copy link'), click: () => clipboard.writeText(params.linkURL) },
      { type: 'separator' }
    );
  }
  if (params.mediaType === 'image' && params.srcURL) {
    template.push(
      { label: tr('Открыть изображение в новой вкладке', 'Open image in new tab'), click: () => sendOpen(params.srcURL) },
      {
        label: tr('Сохранить изображение…', 'Save image as…'),
        click: () => {
          try {
            if (/^(https?:|data:image\/)/i.test(String(params.srcURL || ''))) contents.downloadURL(params.srcURL);
          } catch {}
        },
      },
      { label: tr('Копировать изображение', 'Copy image'), click: () => contents.copyImageAt(params.x, params.y) },
      { label: tr('Копировать адрес изображения', 'Copy image address'), click: () => clipboard.writeText(params.srcURL) },
      { type: 'separator' }
    );
  }
  if (params.selectionText && params.selectionText.trim()) {
    const sel = params.selectionText.trim();
    const short = sel.length > 28 ? sel.slice(0, 28) + '…' : sel;
    template.push({ label: tr('Искать', 'Search') + ': «' + short + '»', click: () => sendOpen(buildSearchUrl(sel)) });
    template.push({
      label: tr('Объяснить выделенное (QSDEC AI)', 'Explain selection (QSDEC AI)'),
      click: () => {
        if (win && !win.isDestroyed()) win.webContents.send('v13:ai-command', { action: 'explain', text: sel, url: params.pageURL || (contents.getURL ? contents.getURL() : '') || '' });
      },
    });
    if (store.settings.modules && store.settings.modules.citations) {
      template.push({
        label: tr('Сохранить цитату', 'Save as citation'),
        click: () => {
          if (win && !win.isDestroyed()) {
            win.webContents.send('qsdec:add-citation', {
              quote: sel,
              url: params.pageURL || (contents.getURL ? contents.getURL() : '') || '',
              title: contents.getTitle ? contents.getTitle() || '' : '',
            });
          }
        },
      });
    }
    template.push({ type: 'separator' });
  }
  template.push({
    label: tr('Сделать сводку по странице (QSDEC AI)', 'Summarize page (QSDEC AI)'),
    click: () => {
      if (win && !win.isDestroyed()) win.webContents.send('v13:ai-command', { action: 'summarize', url: params.pageURL || (contents.getURL ? contents.getURL() : '') || '' });
    },
  });
  template.push({ type: 'separator' });
  if (params.isEditable) {
    template.push(
      { label: tr('Вырезать', 'Cut'), role: 'cut' },
      { label: tr('Копировать', 'Copy'), role: 'copy' },
      { label: tr('Вставить', 'Paste'), role: 'paste' },
      { label: tr('Выделить всё', 'Select all'), role: 'selectAll' },
      { type: 'separator' }
    );
  }

  const nav = contents.navigationHistory;
  const canBack = nav ? nav.canGoBack() : false;
  const canFwd = nav ? nav.canGoForward() : false;
  template.push(
    {
      label: tr('Назад', 'Back'),
      enabled: canBack,
      click: () => {
        if (nav) nav.goBack();
      },
    },
    {
      label: tr('Вперёд', 'Forward'),
      enabled: canFwd,
      click: () => {
        if (nav) nav.goForward();
      },
    },
    { label: tr('Обновить', 'Reload'), click: () => contents.reload() }
  );
  if (!app.isPackaged || process.env.QSDEC_DEV) {
    template.push(
      { type: 'separator' },
      { label: tr('Просмотреть элемент', 'Inspect element'), click: () => contents.inspectElement(params.x, params.y) }
    );
  }
  if (template.length) Menu.buildFromTemplate(template).popup({ window: win || undefined });
}

// ---------------------------------------------------------------------------
// Меню и горячие клавиши
// ---------------------------------------------------------------------------

function buildAppMenu() {
  const hk = store.settings.hotkeys || {};
  const accel = (id) => {
    const h = hk[id];
    return h && h.enabled && h.accel ? platform.normalizeAccelerator(h.accel) : undefined;
  };
  const focusWin = () => BrowserWindow.getFocusedWindow() || lastFocusedWin || [...windows][0] || null;
  const cmd = (name, extra) => () => {
    const w = focusWin();
    if (w && !w.isDestroyed()) w.webContents.send('command', { name, ...(extra || {}) });
  };
  const items = [
    { label: tr('Новая вкладка', 'New tab'), accelerator: accel('newTab'), click: cmd('new-tab') },
    { label: tr('Закрыть вкладку', 'Close tab'), accelerator: accel('closeTab'), click: cmd('close-tab') },
    { label: tr('Вернуть закрытую вкладку', 'Reopen closed tab'), accelerator: accel('reopenClosed'), click: cmd('reopen-closed') },
    { label: tr('Новое приватное окно', 'New private window'), accelerator: accel('newPrivate'), click: () => createWindow({ isPrivate: true }) },
    { type: 'separator' },
    { label: tr('Адресная строка', 'Address bar'), accelerator: accel('focusAddress'), click: cmd('focus-address') },
    { label: tr('Обновить', 'Reload'), accelerator: accel('reload'), click: cmd('reload') },
    { label: tr('Поиск на странице', 'Find in page'), accelerator: accel('find'), click: cmd('find') },
    { label: tr('Добавить в закладки', 'Bookmark page'), accelerator: accel('bookmark'), click: cmd('bookmark') },
    { type: 'separator' },
    { label: tr('История', 'History'), accelerator: accel('history'), click: cmd('open-internal', { route: 'history' }) },
    { label: tr('Загрузки', 'Downloads'), accelerator: accel('downloads'), click: cmd('open-internal', { route: 'downloads' }) },
    { type: 'separator' },
    { label: tr('Следующая вкладка', 'Next tab'), accelerator: accel('nextTab'), click: cmd('next-tab') },
    { label: tr('Предыдущая вкладка', 'Previous tab'), accelerator: accel('prevTab'), click: cmd('prev-tab') },
  ];
  for (let i = 1; i <= 9; i++) {
    items.push({ label: tr('Р’РєР»Р°РґРєР° ', 'Tab ') + i, accelerator: accel('tab' + i), click: cmd('goto-tab', { index: i - 1 }) });
  }
  for (let i = 1; i <= 9; i++) {
    items.push({ label: tr('Быстрая ссылка ', 'Quick link ') + i, accelerator: accel('quickLink' + i), click: cmd('open-quick-link', { index: i - 1 }) });
  }
  for (let i = 1; i <= 3; i++) {
    items.push({ label: tr('Раскладка панели ', 'Sidebar layout ') + i, accelerator: accel('layout' + i), click: cmd('apply-layout', { index: i - 1 }) });
  }
  items.push(
    { type: 'separator' },
    { label: tr('Увеличить масштаб', 'Zoom in'), accelerator: accel('zoomIn'), click: cmd('zoom-in') },
    { label: tr('Уменьшить масштаб', 'Zoom out'), accelerator: accel('zoomOut'), click: cmd('zoom-out') },
    { label: tr('Сбросить масштаб', 'Reset zoom'), accelerator: accel('zoomReset'), click: cmd('zoom-reset') },
    { type: 'separator' },
    { label: tr('Назад', 'Back'), accelerator: accel('back'), click: cmd('back') },
    { label: tr('Вперёд', 'Forward'), accelerator: accel('forward'), click: cmd('forward') },
    {
      label: tr('Полный экран', 'Full screen'),
      accelerator: accel('fullscreen'),
      click: () => {
        const w = focusWin();
        if (w) w.setFullScreen(!w.isFullScreen());
      },
    },
    {
      label: tr('Панель доступности', 'Accessibility panel'),
      accelerator: store.settings.accessibility && store.settings.accessibility.panelEnabled ? accel('a11yPanel') : undefined,
      click: cmd('a11y-panel'),
    },
    {
      label: tr('Память и энергосбережение', 'Memory & energy'),
      accelerator: accel('energyToggle'),
      click: cmd('energy-toggle'),
    },
    {
      label: 'QSDEC Panic',
      accelerator: store.settings.modules && store.settings.modules.panic ? accel('panic') : undefined,
      click: () => { runPanic(); },
    },
    { label: tr('Сменить поисковик', 'Switch search engine'), accelerator: accel('engineSwitch'), click: cmd('switch-engine') },
    { label: tr('Скриншот страницы', 'Page screenshot'), accelerator: accel('screenshot'), click: cmd('screenshot') },
    { label: tr('Медиа: плей/пауза', 'Media: play/pause'), accelerator: accel('mediaPlay'), click: cmd('media-play') },
    { label: tr('Медиа: следующий', 'Media: next'), accelerator: accel('mediaNext'), click: cmd('media-next') },
  { label: tr('Медиа: предыдущий', 'Media: previous'), accelerator: accel('mediaPrev'), click: cmd('media-prev') },
  ...((!app.isPackaged || process.env.QSDEC_DEV) ? [{ label: 'DevTools', accelerator: 'F12', click: () => { const w = focusWin(); if (w) w.webContents.toggleDevTools(); } }] : [])
);

  const apply = (stripBad) => {
    const list = stripBad
      ? items.map((it) => {
          if (!it.accelerator) return it;
          const c = { ...it };
          delete c.accelerator;
          return c;
        })
      : items;
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'QSDEC', submenu: list }]));
  };

  try {
    apply(false);
  } catch (e) {
    console.error('app menu build failed:', e && e.message);
    try {
      // Проверяем каждый акселератор по отдельности и убираем невалидные
      const cleaned = [];
      for (const it of items) {
        if (!it.accelerator) {
          cleaned.push(it);
          continue;
        }
        try {
          Menu.buildFromTemplate([{ label: 'x', submenu: [{ label: 'y', accelerator: it.accelerator, click() {} }] }]);
          cleaned.push(it);
        } catch (err) {
          console.error('invalid accelerator:', it.accelerator);
          const c = { ...it };
          delete c.accelerator;
          cleaned.push(c);
        }
      }
      Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'QSDEC', submenu: cleaned }]));
    } catch (e2) {
      console.error('app menu fallback failed', e2);
    }
  }
}

// ---------------------------------------------------------------------------
// Браузер по умолчанию (Windows)
// ---------------------------------------------------------------------------

async function runPanic() {
  const cfg = (store.settings && store.settings.panic) || {};
  for (const w of [...windows]) {
    if (w.isDestroyed()) continue;
    const info = winInfo.get(w.id);
    if (info && info.isPrivate) {
      try { w.close(); } catch {}
    }
  }
  if (cfg.closeTabs !== false) {
    for (const w of windows) {
      if (w.isDestroyed()) continue;
      const info = winInfo.get(w.id);
      if (info && info.isPrivate) continue;
      try { w.webContents.send('command', { name: 'panic-cleanup' }); } catch {}
    }
  }
  if (cfg.clearHistory !== false) store.clearHistory();
  if (cfg.clearCookies !== false) {
    try {
      await session.defaultSession.clearStorageData();
      await session.defaultSession.clearCache();
    } catch {}
  }
  if (cfg.clearClipboard !== false) {
    try { clipboard.clear(); } catch {}
  }
  return { ok: true };
}

function makeDefaultBrowser() {
  if (process.platform !== 'win32') return { ok: false, reason: 'unsupported' };
  try {
    shell.openExternal('ms-settings:defaultapps').catch(() => {});
  } catch {}
  if (!app.isPackaged) return { ok: false, reason: 'dev' };
  try {
    const exe = process.execPath;
    const regDefault = (key, value) => spawnSync('reg', ['add', key, '/ve', '/d', value, '/f'], { windowsHide: true });
    const regValue = (key, name, value) => spawnSync('reg', ['add', key, '/v', name, '/d', value, '/f'], { windowsHide: true });
    regDefault('HKCU\\Software\\Classes\\QSDECBrowser', 'QSDEC Document');
    regDefault('HKCU\\Software\\Classes\\QSDECBrowser\\DefaultIcon', `${ICON_PATH},0`);
    regDefault('HKCU\\Software\\Classes\\QSDECBrowser\\shell\\open\\command', `"${exe}" "%1"`);
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities', 'QSDEC Browser');
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities\\ApplicationName', 'QSDEC Browser');
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities\\ApplicationDescription', 'QSDEC Browser');
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities\\ApplicationIcon', `${ICON_PATH},0`);
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities\\FileAssociations\\.htm', 'QSDECBrowser');
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities\\FileAssociations\\.html', 'QSDECBrowser');
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities\\URLAssociations\\http', 'QSDECBrowser');
    regDefault('HKCU\\Software\\QSDECBrowser\\Capabilities\\URLAssociations\\https', 'QSDECBrowser');
    regValue('HKCU\\Software\\RegisteredApplications', 'QSDECBrowser', 'Software\\QSDECBrowser\\Capabilities');
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: String(e.message || e) };
  }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.on('qsdec:get-autoplay', (e) => {
    e.returnValue = !!(store && store.settings.autoplayBlock);
  });
  ipcMain.on('qsdec:get-antifp', (e) => {
    const fp = (store && store.settings.v10 && store.settings.v10.privacy && store.settings.v10.privacy.fpProfile) || 'off';
    e.returnValue = fp !== 'off' || !!(store && store.settings.privacy && store.settings.privacy.antiFingerprint);
  });
  ipcMain.on('qsdec:get-fpprofile', (e) => {
    const fp = (store && store.settings.v10 && store.settings.v10.privacy && store.settings.v10.privacy.fpProfile) || 'off';
    e.returnValue = fp;
  });

  ipcMain.handle('app:bootstrap', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const info = win ? winInfo.get(win.id) : null;
    const isPrivate = !!(info && info.isPrivate);
    return {
      settings: store.settings,
      bookmarks: store.bookmarks,
      notes: store.notes,
      downloads: isPrivate ? [] : store.downloads,
      session: isPrivate ? null : store.session,
      groups: (!isPrivate && store.session && store.session.groups) || [],
      closed: (!isPrivate && store.session && store.session.closed) || [],
      profileDir,
      startUrl: (info && info.startUrl) || '',
      appVersion: app.getVersion(),
      isPrivate,
      partition: info ? info.partition : null,
      platform: process.platform,
      locale: app.getLocale(),
      webviewPreloadUrl: pathToFileURL(WEBVIEW_PRELOAD).href,
      downloadsDir: getDownloadsDir(),
      systemDownloadsDir: app.getPath('downloads'),
      videoSaveDir: videoSaveStatus().dir,
      videoSaveDefault: defaultVideoDir(),
      citations: store.getCitations(),
      adblock: adblock.getStatus(),
    };
  });

  ipcMain.handle('settings:set', (e, patch) => {
    const s = store.updateSettings(patch || {});
    buildAppMenu();
    broadcast('settings:changed', s, e.sender.id);
    adblock.kickAutoUpdate();
    try { if (require('./extra4').applyDoh) require('./extra4').applyDoh(); } catch {}
    return s;
  });

  ipcMain.on('win:theme', (e, data) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win || win.isDestroyed() || !data) return;
    const hex = (v) => /^#[0-9a-fA-F]{6}$/.test(String(v));
    if (hex(data.color) && hex(data.symbolColor)) {
      try {
        win.setTitleBarOverlay({ color: data.color, symbolColor: data.symbolColor, height: 38 });
        win.setBackgroundColor(data.color);
      } catch {}
    }
  });

  function legalAcceptanceFile() {
  return profileDir ? path.join(profileDir, 'legal-accepted.json') : '';
}

function isLegalAccepted() {
  try {
    const file = legalAcceptanceFile();
    if (!file) return false;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return !!data && data.version === LEGAL_VERSION;
  } catch { return false; }
}

ipcMain.handle('app:legalInfo', () => {
  const dir = legalDir();
  const read = (name) => { try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch { return ''; } };
  const f = LEGAL_MANIFEST.files || {};
  return {
    ok: true,
    version: LEGAL_VERSION,
    revisions: LEGAL_MANIFEST.revisions || {},
    accepted: isLegalAccepted(),
    product: 'QSDEC Browser',
    appVersion: app.getVersion(),
    copyright: 'Copyright (c) 2026 dmitriyrp_ru (Qsdec Browser). Все права защищены. / All rights reserved.',
    eula: read(f.eula || 'EULA.txt'),
    privacy: read(f.privacy || 'PRIVACY.txt'),
    license: read(f.license || 'LICENSE.txt'),
    sourceCode: read(f.sourceCodeLicense || 'SOURCE-CODE-LICENSE.txt'),
    thirdParty: read(f.thirdParty || 'THIRD-PARTY-NOTICES.txt'),
  };
});

ipcMain.handle('app:legalAccept', (_e, version) => {
  try {
    if (String(version || '') !== LEGAL_VERSION) return { ok: false, error: 'version mismatch' };
    const file = legalAcceptanceFile();
    if (!file || !profileDir) return { ok: false, error: 'profile is not ready' };
    fs.mkdirSync(profileDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ version: LEGAL_VERSION, acceptedAt: Date.now() }, null, 2), 'utf8');
    return { ok: true, version: LEGAL_VERSION };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle('app:copyText', (_e, text) => {
    try { clipboard.writeText(String(text || '')); return true; } catch { return false; }
  });
  ipcMain.handle('app:copySecret', (_e, { text, clearAfterMs } = {}) => {
    try {
      const s = String(text || '');
      if (!s) return false;
      clipboard.writeText(s);
      const ms = Math.max(1000, Math.min(120000, Number(clearAfterMs) || 30000));
      setTimeout(() => { try { if (clipboard.readText() === s) clipboard.clear(); } catch {} }, ms);
      return true;
    } catch { return false; }
  });

  ipcMain.handle('app:openExternal', (_e, url) => {
    const s = String(url || '');
    if (/^(https?|mailto|tel|magnet):/i.test(s)) return shell.openExternal(s);
    return null;
  });

  ipcMain.handle('app:newPrivate', () => {
    createWindow({ isPrivate: true });
  });

  ipcMain.handle('v11:newWindow', (_e, { url } = {}) => {
    createWindow({ startUrl: /^https?:\/\//i.test(String(url || '')) ? String(url) : '' });
    return { ok: true };
  });

  ipcMain.handle('app:makeDefault', () => makeDefaultBrowser());

  // --- Закладки ---
  ipcMain.handle('bookmarks:add', (e, b) => {
    const created = store.addBookmark(b || {});
    const list = store.getBookmarks();
    broadcast('bookmarks:changed', list, e.sender.id);
    return { bookmark: created, list };
  });
  ipcMain.handle('bookmarks:update', (e, { id, patch }) => {
    store.updateBookmark(id, patch || {});
    const list = store.getBookmarks();
    broadcast('bookmarks:changed', list, e.sender.id);
    return list;
  });
  ipcMain.handle('bookmarks:delete', (e, { id }) => {
    store.removeBookmark(id);
    const list = store.getBookmarks();
    broadcast('bookmarks:changed', list, e.sender.id);
    return list;
  });
  ipcMain.handle('bookmarks:deleteByUrl', (e, { url }) => {
    store.removeBookmarkByUrl(url);
    const list = store.getBookmarks();
    broadcast('bookmarks:changed', list, e.sender.id);
    return list;
  });
  ipcMain.handle('bookmarks:dedupe', (e) => {
    const r = store.dedupeBookmarks();
    broadcast('bookmarks:changed', r.list, e.sender.id);
    return r;
  });
  ipcMain.handle('bookmarks:import', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, {
      title: tr('Импорт закладок', 'Import bookmarks'),
      filters: [{ name: 'HTML', extensions: ['html', 'htm'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true, added: 0 };
    try {
      const html = fs.readFileSync(r.filePaths[0], 'utf8');
      const res = store.importBookmarksHtml(html);
      const list = store.getBookmarks();
      broadcast('bookmarks:changed', list, e.sender.id);
      return { canceled: false, added: res.added, total: res.total, list };
    } catch (err) {
      return { canceled: false, added: 0, error: String(err.message || err) };
    }
  });
  ipcMain.handle('bookmarks:export', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(win, {
      title: tr('Экспорт закладок', 'Export bookmarks'),
      defaultPath: 'qsdec-bookmarks.html',
      filters: [{ name: 'HTML', extensions: ['html'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    try {
      fs.writeFileSync(r.filePath, store.exportBookmarksHtml(), 'utf8');
      return { canceled: false, path: r.filePath };
    } catch (err) {
      return { canceled: false, error: String(err.message || err) };
    }
  });
  ipcMain.handle('settings:export', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(win, {
      title: tr('Экспорт настроек', 'Export settings'),
      defaultPath: 'qsdec-settings.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    try {
      fs.writeFileSync(r.filePath, JSON.stringify(store.settings, null, 2), 'utf8');
      return { canceled: false, path: r.filePath };
    } catch (err) {
      return { canceled: false, error: String(err.message || err) };
    }
  });

  // --- История ---
  ipcMain.handle('history:add', (e, entry) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const info = win ? winInfo.get(win.id) : null;
    if (info && info.isPrivate) return null;
    return store.addHistory(entry || {});
  });
  ipcMain.on('history:setTitle', (e, { id, title }) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const info = win ? winInfo.get(win.id) : null;
    if (!info || !info.isPrivate) store.setHistoryTitle(id, title);
  });
  ipcMain.handle('history:list', (_e, opts) => store.historyList(opts || {}));
  ipcMain.handle('history:delete', (_e, { id }) => {
    store.deleteHistory(id);
    return true;
  });
  ipcMain.handle('history:clear', () => {
    store.clearHistory();
    return true;
  });
  ipcMain.handle('history:hosts', (_e, { limit } = {}) => store.historyHosts(limit || 40));
  ipcMain.handle('history:clearOlder', (_e, { days } = {}) => store.clearHistoryOlder(days));
  ipcMain.handle('history:top', (_e, { limit } = {}) => store.topSites(limit || 200));
  ipcMain.handle('history:suggest', (_e, { query } = {}) => store.historySuggest(query || ''));

  // --- Заметки ---
  ipcMain.handle('notes:save', (e, note) => {
    const saved = store.saveNote(note);
    broadcast('notes:changed', store.notes, e.sender.id);
    return saved;
  });
  ipcMain.handle('notes:delete', (e, { id }) => {
    store.deleteNote(id);
    broadcast('notes:changed', store.notes, e.sender.id);
    return store.notes;
  });

  // --- Сессия ---
  ipcMain.on('session:save', (e, state) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const info = win ? winInfo.get(win.id) : null;
    if (!info || !info.isPrivate) {
      try {
        store.saveSession(state);
      } catch {}
    }
  });

  // --- Загрузки ---
  ipcMain.handle('downloads:action', async (_e, { id, action }) => {
    await downloadsAction(id, action);
    return store.downloads;
  });
  ipcMain.handle('downloads:clear', () => {
    store.clearDownloads();
    broadcastDownloads(true);
    return store.downloads;
  });
  ipcMain.handle('downloads:chooseFolder', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, {
      title: tr('Папка для загрузок', 'Downloads folder'),
      defaultPath: getDownloadsDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const s = store.updateSettings({ downloads: { folder: r.filePaths[0] } });
    broadcast('settings:changed', s, e.sender.id);
    return { canceled: false, settings: s, folder: r.filePaths[0] };
  });
  ipcMain.handle('downloads:resetFolder', (e) => {
    const s = store.updateSettings({ downloads: { folder: '' } });
    broadcast('settings:changed', s, e.sender.id);
    return { settings: s };
  });
  // --- Путь сохранения видео (отдельно от обычных загрузок) ---
  ipcMain.handle('video:saveFolderInfo', () => videoSaveStatus());
  ipcMain.handle('video:chooseSaveFolder', async (e) => {
    try {
      const win = BrowserWindow.fromWebContents(e.sender);
      const cur = videoSaveStatus();
      const defaultPath = cur.exists && cur.isDir ? cur.dir : defaultVideoDir();
      const r = await dialog.showOpenDialog(win, {
        title: tr('Папка для сохранения видео', 'Video save folder'),
        defaultPath,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (r.canceled || !r.filePaths || !r.filePaths[0]) return { canceled: true };
      const chosen = path.resolve(r.filePaths[0]);
      if (!isSafeVideoFolder(chosen)) {
        return { ok: false, code: 'VIDEO_DIR_UNSAFE', error: tr('Эта папка недоступна для сохранения видео. Выберите папку в «Видео», «Документы» или на другом диске.', 'This folder cannot be used for videos. Choose a folder in Videos, Documents or another drive.') };
      }
      try {
        const st = fs.statSync(chosen);
        if (!st.isDirectory()) return { ok: false, code: 'VIDEO_DIR_INVALID', error: tr('Выбранный путь не является папкой.', 'The selected path is not a folder.') };
        const probe = testDirWritable(chosen);
        if (!probe.ok) return { ok: false, code: 'VIDEO_DIR_NO_ACCESS', error: tr('Нет прав на запись в выбранную папку: ', 'No write access to the selected folder: ') + chosen };
      } catch (err) {
        return { ok: false, code: 'VIDEO_DIR_NO_ACCESS', error: tr('Нет прав на запись в выбранную папку: ', 'No write access to the selected folder: ') + chosen };
      }
      const s = store.updateSettings({ videoSave: { folder: chosen } });
      broadcast('settings:changed', s, e.sender.id);
      return { ok: true, canceled: false, folder: chosen, settings: s, message: tr('Папка сохранения видео изменена', 'Video save folder changed') };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('video:openSaveFolder', async () => {
    try {
      const st = videoSaveStatus();
      if (!st.safe) return { ok: false, code: 'VIDEO_DIR_UNSAFE', error: tr('Недопустимый путь сохранения видео. Выберите другую папку в настройках.', 'Unsafe video save path. Choose another folder in settings.') };
      if (!st.isDefault && (!st.exists || !st.isDir)) return { ok: false, code: 'VIDEO_DIR_MISSING', error: tr('Папка для сохранения видео не найдена: ', 'Video save folder not found: ') + st.dir + tr('. Выберите другую папку в настройках → QSDEC-инструменты → Путь сохранения видео.', '. Choose another folder in Settings → QSDEC tools → Video save path.') };
      if (!st.exists) fs.mkdirSync(st.dir, { recursive: true });
      const err = await shell.openPath(st.dir);
      if (err) return { ok: false, error: String(err) };
      return { ok: true, folder: st.dir };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('video:resetSaveFolder', (e) => {
    try {
      const s = store.updateSettings({ videoSave: { folder: '' } });
      broadcast('settings:changed', s, e.sender.id);
      return { ok: true, folder: defaultVideoDir(), isDefault: true, settings: s, message: tr('Путь сохранения видео сброшен', 'Video save path reset') };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('citations:list', () => store.getCitations());
  ipcMain.handle('citations:add', (e, data) => {
    const created = store.addCitation(data || {});
    const list = store.getCitations();
    broadcast('citations:changed', list, e.sender.id);
    return { citation: created, list };
  });
  ipcMain.handle('citations:delete', (e, { id }) => {
    const list = store.deleteCitation(id);
    broadcast('citations:changed', list, e.sender.id);
    return list;
  });
  ipcMain.handle('security:audit', (_e, { wcId } = {}) => ({ thirdParty: adblock.getThirdParty(wcId) }));
  ipcMain.handle('app:panic', () => runPanic());

  // --- Блокировщик ---
  ipcMain.handle('adblock:update', () => adblock.updateNow());
  ipcMain.handle('adblock:setException', (e, { host, excluded }) => {
    if (!host) return store.settings;
    const ex = new Set(store.settings.adblock.exceptions || []);
    if (excluded) ex.add(String(host).toLowerCase());
    else ex.delete(String(host).toLowerCase());
    const s = store.updateSettings({ adblock: { exceptions: Array.from(ex) } });
    broadcast('settings:changed', s, e.sender.id);
    return s;
  });

  // --- Горячие клавиши ---
  ipcMain.handle('hotkeys:set', (e, { hotkeys }) => {
    const s = store.updateSettings({ hotkeys: hotkeys || {} });
    buildAppMenu();
    broadcast('settings:changed', s, e.sender.id);
    return s;
  });
}

// ---------------------------------------------------------------------------
// S-01: безопасный захват экрана (только с явным согласием и выбором источника)
// ---------------------------------------------------------------------------

function registerScreenCaptureIpc() {
  if (screenCaptureIpcReady) return;
  screenCaptureIpcReady = true;
  ipcMain.handle('qsdec:screen-capture:data', (e) => {
    try {
      const p = screenCapturePending;
      if (!p || !p.win || p.win.isDestroyed() || e.sender !== p.win.webContents) return null;
      return p.data;
    } catch { return null; }
  });
  ipcMain.on('qsdec:screen-capture:choice', (e, action, sourceId) => {
    try {
      const p = screenCapturePending;
      if (!p || !p.win || p.win.isDestroyed() || e.sender !== p.win.webContents) return;
      if (String(action) === 'choose') p.resolve(String(sourceId || ''));
      else if (String(action) === 'cancel') p.resolve(null);
    } catch {}
  });
}

function promptScreenCapture(hostWin, originInfo, prepared) {
  return new Promise((resolve) => {
    if (screenCapturePending) { resolve(null); return; }
    let chooser = null;
    let settled = false;
    let timeout = null;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      try { if (timeout) clearTimeout(timeout); } catch {}
      const p = screenCapturePending;
      if (p && p.win === chooser) screenCapturePending = null;
      try { if (chooser && !chooser.isDestroyed()) chooser.destroy(); } catch {}
      resolve(value);
    };
    try {
      const parent = hostWin && !hostWin.isDestroyed() ? hostWin : null;
      const opts = {
        width: 760,
        height: 640,
        minWidth: 620,
        minHeight: 500,
        show: false,
        resizable: true,
        minimizable: false,
        maximizable: false,
        autoHideMenuBar: true,
        title: tr('Доступ к экрану', 'Screen sharing'),
        backgroundColor: '#0f0d1a',
        icon: ICON_PATH,
        webPreferences: {
          preload: SCREEN_CAPTURE_PRELOAD,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webviewTag: false,
          devTools: false,
          spellcheck: false,
        },
      };
      if (parent) { opts.parent = parent; opts.modal = true; }
      chooser = new BrowserWindow(opts);
      chooser.setMenuBarVisibility(false);
      screenCapturePending = {
        win: chooser,
        data: {
          origin: originInfo.label,
          originUrl: originInfo.origin,
          internal: originInfo.internal === true,
          lang: uiLang(),
          sources: prepared,
        },
        resolve: finish,
      };
      chooser.once('ready-to-show', () => { try { if (!chooser.isDestroyed()) chooser.show(); } catch {} });
      chooser.on('closed', () => finish(null));
      try { chooser.webContents.on('will-navigate', (ev) => ev.preventDefault()); } catch {}
      try { chooser.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); } catch {}
      timeout = setTimeout(() => finish(null), 120000);
      chooser.loadFile(SCREEN_CAPTURE_HTML).catch(() => finish(null));
    } catch (e) {
      console.error('screen capture prompt failed', e);
      finish(null);
    }
  });
}

function attachDisplayMediaHandler(ses) {
  if (!ses || screenCaptureSessions.has(ses)) return;
  screenCaptureSessions.add(ses);
  try {
    ses.setDisplayMediaRequestHandler(async (request, callback) => {
      const deny = () => { try { callback(null); } catch {} };
      try {
        if (!request || request.videoRequested !== true) return deny();
        if (request.userGesture !== true) return deny();
        if (screenCapturePending) return deny();
        const rawUrl = (request.frame && request.frame.url) || request.securityOrigin || '';
        const originInfo = screenCaptureSecurity.resolveCaptureOrigin(rawUrl, RENDERER_HTML);
        if (!originInfo) return deny();
        const hostWin = (request.frame && request.frame.webContents ? BrowserWindow.fromWebContents(request.frame.webContents) : null)
          || BrowserWindow.getFocusedWindow() || lastFocusedWin || [...windows][0] || null;
        const rawSources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false });
        const prepared = screenCaptureSecurity.sanitizeSources(rawSources);
        if (!prepared.length) return deny();
        const choiceId = await promptScreenCapture(hostWin, originInfo, prepared);
        const chosen = screenCaptureSecurity.pickSourceById(rawSources, choiceId);
        if (!chosen) return deny();
        const streams = { video: chosen };
        if (request.audioRequested === true && process.platform === 'win32') streams.audio = 'loopback';
        callback(streams);
      } catch (e) {
        console.error('displayMedia request failed', e);
        deny();
      }
    });
  } catch (e) {
    console.error('attachDisplayMediaHandler failed', e);
  }
}

// ---------------------------------------------------------------------------
// web-contents-created
// ---------------------------------------------------------------------------

function onWebContentsCreated(_event, contents) {
  try { diagnostics.attachWebContents(contents); } catch {}
  const type = contents.getType();
  contents.on('did-navigate', (_e, url) => {
    adblock.setTopUrl(contents.id, url);
  });
  contents.on('did-navigate-in-page', (_e, url, isMainFrame) => {
    if (isMainFrame) adblock.setTopUrl(contents.id, url);
  });
  contents.on('destroyed', () => adblock.clearTop(contents.id));

  // SEC-10: main-процесс фильтрует схемы до передачи open-new-tab во внутренний renderer.
  contents.setWindowOpenHandler(({ url, disposition }) => {
    let target = null;
    try {
      const host = contents.hostWebContents;
      target = host ? BrowserWindow.fromWebContents(host) : type === 'window' ? BrowserWindow.fromWebContents(contents) : null;
    } catch {}
    try {
      const verdict = guards.checkTabUrl(url);
      if (verdict.ok && verdict.kind === 'external') {
        if (guards.isAllowedExternalUrl(verdict.url)) shell.openExternal(verdict.url).catch(() => {});
        return { action: 'deny' };
      }
      if (verdict.ok && verdict.kind === 'web' && target && !target.isDestroyed()) {
        target.webContents.send('open-new-tab', { url: verdict.url, background: disposition === 'background-tab' });
      }
    } catch {}
    return { action: 'deny' };
  });

  contents.on('will-navigate', (ev, url) => {
    if (type === 'webview') {
      try {
        const u = new URL(url);
        if (!['http:', 'https:'].includes(u.protocol)) {
          ev.preventDefault();
          if (['mailto:', 'tel:', 'magnet:'].includes(u.protocol)) shell.openExternal(url).catch(() => {});
        }
      } catch { ev.preventDefault(); }
      return;
    }
    if (type === 'window') {
      // Основное окно может находиться только на локальном index.html (SHA-подобная проверка пути).
      if (!isRendererUrl(url)) ev.preventDefault();
    }
  });

  // SEC-10 + SEC-01: не даём подменить preload или параметры webview из renderer.
  if (type === 'window') {
    try {
      contents.on('will-attach-webview', (event, webPreferences, params) => {
        try {
          if (webPreferences) {
            webPreferences.preload = WEBVIEW_PRELOAD;
            webPreferences.nodeIntegration = false;
            webPreferences.contextIsolation = true;
            webPreferences.webSecurity = true;
          }
          if (params && typeof params === 'object') {
            try { delete params.allowpopups; } catch {}
            try { delete params.nodeintegration; } catch {}
            const src = String(params.src || '');
            if (src) {
              const verdict = guards.checkTabUrl(src);
              if (!verdict.ok || verdict.kind !== 'web') event.preventDefault();
            }
          }
        } catch { try { event.preventDefault(); } catch {} }
      });
    } catch {}
  }

  contents.on('context-menu', (_ev, params) => openContextMenu(contents, params));

  contents.on('enter-html-full-screen', () => {
    const w = hostWindowOf(contents);
    if (w) w.setFullScreen(true);
  });
  contents.on('leave-html-full-screen', () => {
    const w = hostWindowOf(contents);
    if (w) w.setFullScreen(false);
  });

  contents.on('audio-state-changed', (ev) => {
    const w = hostWindowOf(contents);
    if (w && !w.isDestroyed()) w.webContents.send('wc-audio', { wcId: contents.id, audible: !!ev.audible });
  });

  contents.on('before-input-event', (_ev, input) => {
    // Ctrl+колесо мыши не обрабатывается здесь — зум реализован в webview-preload.
if ((!app.isPackaged || process.env.QSDEC_DEV) && type === 'window' && input.type === 'keyDown' && input.key === 'F12') {
  contents.toggleDevTools();
}
  });
}

// ---------------------------------------------------------------------------
// Запуск
// ---------------------------------------------------------------------------

async function onReady() {
  diagnostics.mark('app-ready');
  loadLegalMeta();
  try {
    profileDir = ensureProfileDir();
  } catch (e) {
    console.error('profile resolve failed', e);
    profileDir = path.join(app.getPath('userData'), 'Profile');
  }
  store = new Store(profileDir);

  const clearOnExitTask = async () => {
    try {
      const p = store.settings.privacy || {};
      const items = p.clearOnExitItems || { history: true, cookies: true, cache: true, downloads: false, clipboard: true };
      if (items.history) store.clearHistory();
      if (items.downloads) store.clearDownloads();
      if (items.cookies) await session.defaultSession.clearStorageData();
      if (items.cache) await session.defaultSession.clearCache();
      if (items.clipboard) { try { clipboard.clear(); } catch {} }
    } catch (e) { console.error('clearOnExit failed', e); }
  };
  if (store.settings.privacy.clearOnExit) await clearOnExitTask();
  app.on('before-quit', () => {
    try {
      const p = store.settings.privacy || {};
      if (!p.clearOnExit) return;
      const items = p.clearOnExitItems || { history: true, cookies: true, cache: true, downloads: false, clipboard: true };
      if (items.history) store.clearHistory();
      if (items.downloads) store.clearDownloads();
      if (items.clipboard) { try { clipboard.clear(); } catch {} }
      session.defaultSession.clearStorageData().catch(() => {});
      session.defaultSession.clearCache().catch(() => {});
    } catch {}
  });

  adblock.init({
    profileDir,
    store,
    onBlocked: (details) => {
      broadcast('adblock:blocked', {
        wcId: details.webContentsId, url: details.url, type: details.resourceType,
        category: details.category || 'Не классифицировано', threat: details.threat || 'Не определён',
        custom: !!details.custom, rule: details.rule || '', filterId: details.filterId || '',
      });
    },
    onStatus: (st) => broadcast('adblock:status', st),
  });

  registerIpc();
  diagnostics.register({ store, getLegalInfo: legalInfoPublic });
  buildAppMenu();
  require('./fonts').register({
    store,
    getProfileDir: () => profileDir,
    broadcast,
  });
  extras.register({
    store, adblock, app,
    getProfileDir: () => profileDir,
    getDownloadsDir,
    broadcast,
    buildAppMenu,
  });
  require('./extra2').register({
    store, adblock, app,
    getProfileDir: () => profileDir,
    getDownloadsDir,
    broadcast,
  });
  require('./extra3').register({
    store, app, session,
    getProfileDir: () => profileDir,
    getDownloadsDir,
    broadcast,
    iconPath: ICON_PATH,
    isTrustedCaptureUrl: (raw) => !!screenCaptureSecurity.resolveCaptureOrigin(raw, RENDERER_HTML),
  });
  require('./extra4').register({
    store, app, session,
    getProfileDir: () => profileDir,
    getDownloadsDir,
    broadcast,
  });
  require('./v12').register({
    store, app, session,
    getProfileDir: () => profileDir,
    getDownloadsDir,
    broadcast,
  });
  require('./v130').register({ store });
  require('./v13').register({
    store, app, session,
    getProfileDir: () => profileDir,
    getDownloadsDir,
    broadcast,
  });
  app.on('session-created', (ses) => {
    try {
      if (!ses || ses === session.defaultSession) return;
      try { ses.setSpellCheckerEnabled(false); } catch {}
      adblock.attachSession(ses);
      attachDownloads(ses, false);
    } catch {}
  });

  ipcMain.handle('profiles:info', () => ({
    current: profileDir,
    base: path.join(app.getPath('userData'), 'Profiles'),
  }));
  ipcMain.handle('profiles:relaunch', async (e, opts = {}) => {
    try {
      const base = path.join(app.getPath('userData'), 'Profiles');
      let target = '';
      if (opts.action === 'create') {
        const name = String(opts.name || '').trim().slice(0, 60).replace(/[\\/:*?"<>|]+/g, '_');
        if (!name) return { error: tr('Введите название профиля', 'Enter a profile name') };
        target = path.join(base, name);
        fs.mkdirSync(target, { recursive: true });
      } else if (opts.action === 'choose') {
        const win = BrowserWindow.getFocusedWindow();
        const dialogOpts = {
          title: tr('Выберите папку профиля', 'Choose profile folder'),
          properties: ['openDirectory', 'createDirectory'],
        };
        const res = win ? await dialog.showOpenDialog(win, dialogOpts) : await dialog.showOpenDialog(dialogOpts);
        if (!res || res.canceled || !res.filePaths || !res.filePaths[0]) return { canceled: true };
        target = res.filePaths[0];
      } else if (opts.action === 'switch') {
        target = String(opts.dir || '').trim();
        if (!target || !fs.existsSync(target)) return { error: tr('Папка профиля не найдена', 'Profile folder not found') };
      } else {
        return { error: tr('Неизвестное действие', 'Unknown action') };
      }
      target = path.resolve(target);
      if (target.toLowerCase() === path.resolve(profileDir).toLowerCase()) {
        return { error: tr('Этот профиль уже открыт', 'This profile is already active') };
      }
      try { if (store) store.flush('all'); } catch {}
      try { if (store) store.flush('profile'); } catch {}
      const cleanArgs = process.argv.slice(1).filter((a) => !String(a).startsWith('--qsdec-profile='));
      app.relaunch({ args: [...cleanArgs, `--qsdec-profile=${target}`], env: { ...process.env, QSDEC_PROFILE_DIR: target } });
      setTimeout(() => app.exit(0), 250);
      return { ok: true, path: target };
    } catch (err) {
      return { error: String((err && err.message) || err) };
    }
  });
  ipcMain.handle('recording:save', async (e, payload = {}) => {
    try {
      const raw = payload && payload.data;
      if (!raw) return { ok: false, error: tr('Пустая запись', 'Empty recording') };
      const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      if (!buf.length) return { ok: false, error: tr('Пустая запись', 'Empty recording') };
      // Расширение и MIME определяем по фактическим байтам контейнера, а не по имени от renderer.
      let container = '', ext = '', mime = '';
      if (buf.length >= 12 && buf.slice(4, 8).toString('latin1') === 'ftyp') { container = 'mp4'; ext = '.mp4'; mime = 'video/mp4'; }
      else if (buf.length >= 4 && buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3) { container = 'webm'; ext = '.webm'; mime = 'video/webm'; }
      else return { ok: false, error: tr('Неподдерживаемый или повреждённый формат записи', 'Unsupported or corrupted recording format') };
      const claimed = String(payload.mime || '').trim().toLowerCase();
      if (claimed && !claimed.startsWith(mime)) return { ok: false, error: tr('Формат записи не совпадает с заявленным MIME-типом', 'Recording format does not match declared MIME type') };
      const ensured = ensureVideoSaveDir();
      if (!ensured.ok) return ensured;
      const dir = ensured.dir;
      let base = String(payload.name || ('qsdec-recording-' + new Date().toISOString().replace(/[:.]/g, '-'))).replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
      base = base.replace(/\.(mp4|webm|mkv|mov|avi|exe|bat|cmd|ps1|dll|js)$/i, '').replace(/[. ]+$/g, '') || 'qsdec-recording';
      const filePath = uniqueFilePath(dir, base, ext);
      fs.writeFileSync(filePath, buf, { flag: 'wx' });
      return { ok: true, path: filePath, folder: dir, ext, container, mime, size: buf.length };
    } catch (err) {
      const code = err && err.code;
      if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return { ok: false, code: 'VIDEO_DIR_NO_ACCESS', error: tr('Нет прав на запись в папку сохранения видео. Выберите другую папку в настройках → QSDEC-инструменты → Путь сохранения видео.', 'No write access to the video save folder. Choose another folder in Settings → QSDEC tools → Video save path.') };
      if (code === 'ENOENT' || code === 'ENOTDIR') return { ok: false, code: 'VIDEO_DIR_MISSING', error: tr('Папка сохранения видео недоступна. Выберите другую папку в настройках.', 'Video save folder is unavailable. Choose another folder in settings.') };
      if (code === 'ENOSPC') return { ok: false, code: 'VIDEO_DIR_NO_SPACE', error: tr('На диске недостаточно места для сохранения видео.', 'Not enough disk space to save the video.') };
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
  registerScreenCaptureIpc();
  attachDisplayMediaHandler(session.defaultSession);
  try { app.on('session-created', (ses) => attachDisplayMediaHandler(ses)); } catch {}

  try { session.defaultSession.setSpellCheckerEnabled(false); } catch {}
  adblock.attachSession(session.defaultSession);
  attachDownloads(session.defaultSession, false);

  createWindow({ isPrivate: false });
  extras.startup();

  setTimeout(() => adblock.kickAutoUpdate(), 30000);
  setInterval(() => adblock.kickAutoUpdate(), 6 * 60 * 60 * 1000);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = lastFocusedWin || [...windows][0];
    if (w && !w.isDestroyed()) {
      if (w.isMinimized()) w.restore();
      w.show();
      w.focus();
    }
  });
  app.on('window-all-closed', () => {
    if (!platform.isMac()) app.quit();
  });
  app.on('activate', () => {
    if (windows.size === 0) createWindow({ isPrivate: false });
  });
  app.on('web-contents-created', onWebContentsCreated);
  app.on('before-quit', () => {
    if (store) {
      try {
        store.flush('all');
      } catch {}
    }
  });
  app.whenReady().then(onReady).catch((e) => {
    console.error('startup failed', e);
    dialog.showErrorBox('QSDEC Browser', 'Не удалось запустить браузер:\n' + (e && e.stack ? e.stack : String(e)));
    app.quit();
  });
}
