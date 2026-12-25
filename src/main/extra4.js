'use strict';
// QSDEC Browser 1.1 — main-process модуль дополнительных возможностей
const { ipcMain, app, session, BrowserWindow, dialog, webContents, clipboard, desktopCapturer, shell, net } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tls = require('tls');
const { spawnSync } = require('child_process');
const { makeZip } = require('./extra2');
const safeFs = require('./safe-fs');
const safeNet = require('./safe-net');
const guards = require('../shared/security-guards');

let ctx = null;
const issuedMedia = new Set();
let applyDohRef = null;
let clipLast = '';
let clipList = [];
let clipSaveTimer = null;
let rates = null;
let ratesAt = 0;

function v11() { try { return (ctx.store.settings && ctx.store.settings.v11) || {}; } catch { return {}; } }
function hostOfUrl(u) { try { return new URL(String(u)).hostname.toLowerCase(); } catch { return ''; } }
function cookieUrl(c) { const d = String(c.domain || '').replace(/^\./, ''); return 'http' + (c.secure ? 's' : '') + '://' + d + (c.path || '/'); }
function clipFile() { return path.join(ctx.getProfileDir(), 'v11-clipboard.json'); }
function loadClip() { try { const j = JSON.parse(fs.readFileSync(clipFile(), 'utf8')); if (Array.isArray(j)) clipList = j.slice(0, 60); } catch {} }
function saveClipSoon() { clearTimeout(clipSaveTimer); clipSaveTimer = setTimeout(() => { try { fs.writeFileSync(clipFile(), JSON.stringify(clipList.slice(0, 60)), 'utf8'); } catch {} }, 800); }
function shotsDir() { const d = path.join(ctx.getProfileDir(), 'screenshots'); try { fs.mkdirSync(d, { recursive: true }); } catch {} return d; }

// S-04: критичные подтверждения — только нативный диалог main-процесса (renderer/XSS не может его обойти).
async function nativeConfirm(e, { title, message, detail, confirmLabel }) {
  const parent = e && e.sender ? BrowserWindow.fromWebContents(e.sender) : null;
  const opts = {
    type: 'question', title: String(title || 'QSDEC Browser'),
    message: String(message || ''), detail: String(detail || ''),
    buttons: [String(confirmLabel || 'Разрешить'), 'Отмена'],
    defaultId: 1, cancelId: 1, noLink: true,
  };
  let r;
  try { r = parent ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts); }
  catch { return false; }
  return !!r && r.response === 0;
}

function parseHtmlBookmarks(html) {
  const items = []; const stack = []; let pending = null; let inBar = false;
  const re = /<DL[^>]*>|<\/DL>|<H3[^>]*>([\s\S]*?)<\/H3>|<A\s+[^>]*?HREF\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/A>/gi; let m;
  const clean = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  while ((m = re.exec(String(html || ''))) !== null) {
    const tok = m[0];
    if (/^<DL/i.test(tok)) { stack.push(pending); pending = null; }
    else if (/^<\/DL/i.test(tok)) { stack.pop(); }
    else if (/^<H3/i.test(tok)) { pending = clean(m[1]); }
    else { const url = clean(m[2]); if (!/^https?:\/\//i.test(url)) continue; const names = stack.filter(Boolean); const isBar = names.some((n) => /bookmarks bar|bookmarks toolbar|bookmarks menu|панель закладок|панель инструментов/i.test(n)); const sub = names.filter((n) => !/bookmarks bar|bookmarks toolbar|bookmarks menu|панель закладок|панель инструментов/i.test(n)).slice(0, 3).join('/'); items.push({ url, title: clean(m[3]) || url, folder: isBar ? 'bar' : (sub ? 'other/' + sub : 'other') }); }
  }
  return items;
}

function chromeBookmarkItems(root) {
  const out = [];
  const walk = (node, folder) => { if (!node || typeof node !== 'object') return; if (node.type === 'url' && node.url) { out.push({ url: String(node.url), title: String(node.name || node.url), folder: folder === 'bar' ? 'bar' : (folder ? 'other/' + folder : 'other') }); return; }
    const name = node.name ? String(node.name).slice(0, 60) : '';
    const next = folder === 'bar' ? 'bar' : (name ? (folder ? folder + '/' + name : name) : folder);
    for (const ch of node.children || []) walk(ch, next); };
  const roots = (root && root.roots) || {};
  for (const ch of (roots.bookmark_bar && roots.bookmark_bar.children) || []) walk(ch, 'bar');
  for (const ch of (roots.other && roots.other.children) || []) walk(ch, 'other');
  for (const ch of (roots.synced && roots.synced.children) || []) walk(ch, 'other');
  return out;
}

function addBookmarksBulk(items) {
  const existing = new Set((ctx.store.getBookmarks() || []).map((b) => b.url));
  let added = 0;
  for (const it of items || []) {
    if (!it || !it.url || !/^https?:\/\//i.test(it.url) || existing.has(it.url)) continue;
    try { ctx.store.addBookmark({ url: it.url, title: it.title || it.url, folder: it.folder || 'other' }); existing.add(it.url); added++; } catch {}
  }
  try { ctx.broadcast('bookmarks:changed', ctx.store.getBookmarks()); } catch {}
  return added;
}

function register(c) {
  ctx = c;
  loadClip();
  try { fs.copyFileSync(path.join(ctx.getProfileDir(), 'v11-ocr.ps1'), path.join(ctx.getProfileDir(), 'v11-ocr.ps1')); } catch {}

  // ---- sync-конфиг для webview-preload ----
  ipcMain.on('qsdec:get-v11flags', (e, url) => {
    try {
      const v = v11(); const pr = v.privacy || {}; const host = hostOfUrl(url || '');
      const allow = Array.isArray(pr.popupAllow) ? pr.popupAllow.map((x) => String(x).toLowerCase()) : [];
      const rules = Array.isArray(v.siteRules) ? v.siteRules : [];
      const rule = rules.find((r) => { const p = String((r && r.pattern) || '').toLowerCase().replace(/^\*\./, ''); return p && (host === p || host.endsWith('.' + p)); }) || null;
      const popupBlocked = rule && typeof rule.popups === 'boolean' ? !rule.popups : (pr.popupPolicy === 'blockAll' ? true : pr.popupPolicy === 'allowlist' ? !allow.some((h) => host === h || host.endsWith('.' + h)) : false);
      const speed = rule && Number(rule.speed) ? Number(rule.speed) : (Number(v.media && v.media.speed) || 1);
      const bannerBlock = rule && typeof rule.banner === 'boolean' ? rule.banner : pr.bannerBlock !== false;
      const darkMode = !!(rule && rule.dark);
      e.returnValue = { dataSaver: !!(v.perf && v.perf.dataSaver), videoSpeed: speed !== 1 ? speed : 0, bannerBlock, popupBlocked, darkMode };
    } catch { e.returnValue = {}; }
  });
  ipcMain.on('qsdec:get-v11hl', (e, url) => { try { const m = (v11().highlights || {})[String(url || '')]; e.returnValue = Array.isArray(m) ? m.slice(0, 100) : []; } catch { e.returnValue = []; } });

  // ---- чистка UTM-меток при навигации ----
  app.on('web-contents-created', (_ev, wc) => {
    try {
      wc.on('will-navigate', (ev, url) => {
        try {
          if ((v11().privacy || {}).stripUtm === false) return;
          if (!/^https?:\/\//i.test(url)) return;
          const u = new URL(url); let changed = false;
          for (const k of Array.from(u.searchParams.keys())) { if (/^(utm_|fbclid$|gclid$|yclid$|mc_eid$|mc_cid$|ref_src$|igshid$|_openstat$)/i.test(k)) { u.searchParams.delete(k); changed = true; } }
          if (changed) { ev.preventDefault(); const clean = u.toString(); setTimeout(() => { try { if (!wc.isDestroyed()) wc.loadURL(clean); } catch {} }, 15); }
        } catch {}
      });
    } catch {}
  });

  // ---- история кнопки «Назад» ----
  ipcMain.handle('tab:history', (_e, { wcId } = {}) => {
    try {
      const wc = webContents.fromId(Number(wcId)); if (!wc || wc.isDestroyed()) return { ok: false, entries: [], activeIndex: -1 };
      const nh = wc.navigationHistory; if (!nh || !nh.getAllEntries) return { ok: false, entries: [], activeIndex: -1 };
      const entries = nh.getAllEntries().map((x, i) => ({ index: i, url: x.url || '', title: x.title || '' }));
      return { ok: true, entries, activeIndex: nh.getActiveIndex() };
    } catch (err) { return { ok: false, entries: [], activeIndex: -1, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('tab:goHistory', (_e, { wcId, index } = {}) => {
    try { const wc = webContents.fromId(Number(wcId)); if (!wc || wc.isDestroyed()) return false; wc.navigationHistory.goToIndex(Number(index)); return true; } catch { return false; }
  });

  // ---- Cookies ----
  ipcMain.handle('cookies:list', async (_e, { query } = {}) => {
    try {
      const all = await session.defaultSession.cookies.get({});
      const q = String(query || '').toLowerCase();
      const cookies = all.filter((x) => !q || String(x.domain || '').toLowerCase().includes(q) || String(x.name || '').toLowerCase().includes(q)).slice(0, 1000).map((x) => ({ name: x.name, domain: x.domain, path: x.path, secure: !!x.secure, httpOnly: !!x.httpOnly, session: !!x.session, expirationDate: x.expirationDate || 0, value: String(x.value || '').slice(0, 160) }));
      return { ok: true, total: all.length, cookies };
    } catch (err) { return { ok: false, cookies: [], error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('cookies:delete', async (_e, { cookie } = {}) => {
    try { if (!cookie || !cookie.name) return { ok: false }; await session.defaultSession.cookies.remove(cookieUrl(cookie), cookie.name); return { ok: true }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('cookies:clearHost', async (_e, { host } = {}) => {
    try {
      const h = String(host || '').toLowerCase().replace(/^\./, ''); if (!h) return { ok: false };
      const all = await session.defaultSession.cookies.get({}); let n = 0;
      for (const x of all) { const d = String(x.domain || '').toLowerCase().replace(/^\./, ''); if (d === h || d.endsWith('.' + h)) { try { await session.defaultSession.cookies.remove(cookieUrl(x), x.name); n++; } catch {} } }
      try { await session.defaultSession.clearStorageData({ origins: ['https://' + h, 'http://' + h, 'https://www.' + h, 'http://www.' + h], storages: ['localstorage', 'indexdb', 'cookies'] }); } catch {}
      return { ok: true, removed: n };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- История буфера обмена ----
  setInterval(() => {
    try { const t = clipboard.readText() || ''; if (t && t !== clipLast) { clipLast = t; if (t.length <= 20000) { clipList = clipList.filter((x) => x.text !== t); clipList.unshift({ text: t, ts: Date.now() }); if (clipList.length > 60) clipList.length = 60; saveClipSoon(); } } } catch {}
  }, 1200);
  ipcMain.handle('clipHistory:list', (_e, { query } = {}) => { const q = String(query || '').toLowerCase(); return clipList.filter((x) => !q || x.text.toLowerCase().includes(q)).slice(0, 80); });
  ipcMain.handle('clipHistory:copy', (_e, { index } = {}) => { const it = clipList[Number(index)]; if (!it) return { ok: false }; try { clipboard.writeText(it.text); clipLast = it.text; return { ok: true, text: it.text }; } catch { return { ok: false }; } });
  ipcMain.handle('clipHistory:delete', (_e, { index } = {}) => { const i = Number(index); if (i >= 0) clipList.splice(i, 1); saveClipSoon(); return true; });
  ipcMain.handle('clipHistory:clear', () => { clipList = []; saveClipSoon(); return true; });

  // ---- Конвертер валют (курсы ЦБ РФ) ----
  ipcMain.handle('v11:convert', async (_e, { amount, from, to } = {}) => {
    try {
      const f = String(from || '').toLowerCase(); const t = String(to || '').toLowerCase();
      if (Date.now() - ratesAt > 12 * 3600 * 1000 || !rates) {
        const res = await safeNet.safeRequest('https://www.cbr-xml-daily.ru/daily_json.js', { requireHttps: true, maxBytes: 2 * 1024 * 1024, timeoutMs: 15000, maxRedirects: 2 });
        if (!res.ok) throw new Error(res.status ? ('HTTP ' + res.status) : (res.error || 'Ошибка загрузки курса'));
        const j = res.json(); rates = { rub: 1 };
        for (const k of Object.keys(j.Valute || {})) { const v = j.Valute[k]; rates[k.toLowerCase()] = Number(v.Value) / (Number(v.Nominal) || 1); }
        ratesAt = Date.now();
      }
      const pf = rates[f]; const pt = rates[t];
      if (!pf || !pt) return { ok: false, error: 'Нет курса валюты' };
      return { ok: true, result: Math.round(Number(amount) * pf / pt * 100) / 100, from: f, to: t };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- OCR экрана (Windows.Media.Ocr) ----
  ipcMain.handle('v11:ocrScreen', async (e) => {
    let file = '';
    if (process.platform !== 'win32') return { ok: false, error: 'Встроенное OCR доступно только в Windows' };
    try {
      const ok = await nativeConfirm(e, {
        title: 'Распознавание текста', message: 'Распознать текст с экрана?',
        detail: 'QSDEC Browser сделает снимок экрана и распознает текст на нём.', confirmLabel: 'Распознать',
      });
      if (!ok) return { ok: false, canceled: true, error: 'Отменено пользователем' };
      const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
      const img = srcs[0] && srcs[0].thumbnail; if (!img || img.isEmpty()) return { ok: false, error: 'Не удалось захватить экран' };
      file = path.join(shotsDir(), 'ocr-' + Date.now() + '.png'); fs.writeFileSync(file, img.toPNG());
      const ps = [
        "$ErrorActionPreference='Stop'",
        'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
        '$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]',
        '$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]',
        '$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]',
        "$m = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1",
        'function Await($op, $t) { $task = $m.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; return $task.Result }',
        '$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($args[0])) ([Windows.Storage.StorageFile])',
        '$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])',
        '$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])',
        '$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])',
        '$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()',
        "if ($null -eq $engine) { throw 'Windows OCR недоступен' }",
        '$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        'Write-Output $result.Text',
      ].join('\r\n');
      const psFile = path.join(ctx.getProfileDir(), 'v11-ocr.ps1'); fs.writeFileSync(psFile, '\ufeff' + ps, 'utf8');
      const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psFile, file], { windowsHide: true, timeout: 90000, encoding: 'utf8' });
      const out = String(r.stdout || '').trim();
      if (r.status !== 0 || !out) return { ok: false, error: (String(r.stderr || '').trim().slice(0, 300) || 'Windows OCR недоступен или текст не найден'), file };
      return { ok: true, text: out.slice(0, 20000), file };
    } catch (err) { return { ok: false, error: String((err && err.message) || err), file }; }
  });

  // ---- Скриншоты: сохранение/галерея ----
  ipcMain.handle('v11:saveImage', async (_e, { dataUrl, prefix } = {}) => {
    try {
      const m = String(dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i); if (!m) return { ok: false, error: 'Нет изображения' };
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      const name = String(prefix || 'shot').replace(/[^\w.-]+/g, '_').slice(0, 40) + '-' + Date.now() + '.' + ext;
      const file = path.join(shotsDir(), name); fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
      return { ok: true, path: file, name };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v11:screenshots:list', () => {
    try { const dir = shotsDir(); return fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).map((f) => { const st = fs.statSync(path.join(dir, f)); return { name: f, path: path.join(dir, f), size: st.size, mtime: st.mtimeMs }; }).sort((a, b) => b.mtime - a.mtime).slice(0, 200); } catch { return []; }
  });
  ipcMain.handle('v11:screenshots:delete', (_e, { path: fp } = {}) => {
    try {
      const r = safeFs.unlinkInside(shotsDir(), fp, { requireAbsolute: true, allowedExt: ['.png', '.jpg', '.jpeg', '.webp'] });
      return !!r.ok;
    } catch { return false; }
  });
  ipcMain.handle('v11:fileDataUrl', (_e, { path: fp } = {}) => {
    try {
      const r = safeFs.readFileInside(shotsDir(), fp, { requireAbsolute: true, allowedExt: ['.png', '.jpg', '.jpeg', '.webp'], maxBytes: 12 * 1024 * 1024 });
      if (!r.ok) return '';
      const ext = path.extname(r.path).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return 'data:' + mime + ';base64,' + r.buf.toString('base64');
    } catch { return ''; }
  });
  ipcMain.handle('v11:openPath', async (_e, { path: fp } = {}) => {
    try {
      const c = safeFs.assertOpenableInside(shotsDir(), fp, { requireAbsolute: true, allowedExt: ['.png', '.jpg', '.jpeg', '.webp'] });
      if (!c.ok) return false;
      // Повторная проверка прямо перед передачей пути оболочке; канонический путь должен совпасть.
      const c2 = safeFs.assertOpenableInside(shotsDir(), fp, { requireAbsolute: true, allowedExt: ['.png', '.jpg', '.jpeg', '.webp'] });
      if (!c2.ok || c2.path !== c.path) return false;
      const err = await shell.openPath(c2.path);
      return !err;
    } catch { return false; }
  });

  // ---- Снимок всей страницы ----
  ipcMain.handle('media:fullScreenshot', async (_e, { wcId } = {}) => {
    let wc = null; let mine = false;
    try {
      wc = webContents.fromId(Number(wcId)); if (!wc || wc.isDestroyed()) return { ok: false, error: 'Нет вкладки' };
      try { wc.debugger.attach('1.3'); mine = true; } catch {}
      await wc.debugger.sendCommand('Page.enable');
      const lm = await wc.debugger.sendCommand('Page.getLayoutMetrics');
      const cs = (lm && (lm.cssContentSize || lm.contentSize)) || {};
      const w = Math.max(1, Math.min(8000, Math.ceil(cs.width || wc.getSize()[0] || 1280)));
      const h = Math.max(1, Math.min(20000, Math.ceil(cs.height || wc.getSize()[1] || 800)));
      const shot = await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
      const file = path.join(shotsDir(), 'full-' + Date.now() + '.png'); fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      if (mine) { try { wc.debugger.detach(); } catch {} }
      return { ok: true, path: file };
    } catch (err) { try { if (mine && wc && wc.debugger && wc.debugger.isAttached()) wc.debugger.detach(); } catch {} return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Извлечение аудио ----
  ipcMain.handle('v11:extractAudio', async (_e, { url } = {}) => {
    try {
      const u = new URL(String(url || '')); if (!/^https?:$/.test(u.protocol)) return { ok: false, error: 'Только http/https' };
      const res = await safeNet.safeRequest(u.toString(), { maxBytes: 200 * 1024 * 1024, timeoutMs: 120000 });
      if (!res.ok) return { ok: false, error: res.status ? ('HTTP ' + res.status) : (res.error || 'Ошибка загрузки') };
      const buf = res.body;
      const base = decodeURIComponent(path.basename(u.pathname) || 'media').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'media';
      const dir = ctx.getDownloadsDir(); fs.mkdirSync(dir, { recursive: true });
      const direct = safeFs.resolveRelativeInside(dir, base);
      if (!direct.ok) return { ok: false, error: 'Недопустимое имя файла' };
      if (/\.(mp3|m4a|aac|ogg|wav|flac)$/i.test(base)) {
        try { if (fs.existsSync(direct.target) && fs.lstatSync(direct.target).isSymbolicLink()) return { ok: false, error: 'Недопустимый путь сохранения' }; } catch {}
        fs.writeFileSync(direct.target, buf); issuedMedia.add(path.resolve(direct.target));
        return { ok: true, path: direct.target };
      }
      const tmp = path.join(ctx.getProfileDir(), 'v11-audio-' + Date.now() + (path.extname(base) || '.mp4')); fs.writeFileSync(tmp, buf);
      const outName = base.replace(/\.[a-z0-9]+$/i, '') + '.mp3';
      const targetR = safeFs.resolveRelativeInside(dir, outName);
      if (!targetR.ok) { try { fs.unlinkSync(tmp); } catch {} return { ok: false, error: 'Недопустимое имя файла' }; }
      const target = targetR.target;
      const ffmpeg = String((v11().ai && v11().ai.ffmpegPath) || 'ffmpeg').trim() || 'ffmpeg';
      let r;
      try { r = spawnSync(ffmpeg, ['-y', '-i', tmp, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', target], { windowsHide: true, timeout: 180000, encoding: 'utf8' }); }
      finally { try { fs.unlinkSync(tmp); } catch {} }
      if (r.error || !fs.existsSync(target)) return { ok: false, error: 'ffmpeg не найден или не смог извлечь звук. Укажите путь к ffmpeg в настройках → Инструменты.' };
      issuedMedia.add(path.resolve(target));
      return { ok: true, path: target };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Транскрипция (whisper-cli) ----
  function runWhisper(fp) {
    const ai = v11().ai || {};
    if (!fp || !fs.existsSync(fp)) return { ok: false, error: 'Файл не найден' };
    if (!ai.whisperPath || !fs.existsSync(ai.whisperPath)) return { ok: false, error: 'Укажите путь к whisper-cli в настройках → Инструменты' };
    if (!ai.whisperModel || !fs.existsSync(ai.whisperModel)) return { ok: false, error: 'Укажите путь к модели whisper (.bin) в настройках → Инструменты' };
    const outp = path.join(ctx.getProfileDir(), 'v11-transcript-' + Date.now());
    const r = spawnSync(ai.whisperPath, ['-m', ai.whisperModel, '-f', fp, '-otxt', '-of', outp, '-l', 'auto'], { windowsHide: true, timeout: 900000, encoding: 'utf8' });
    const tf = outp + '.txt';
    if (!fs.existsSync(tf)) return { ok: false, error: (String(r.stderr || r.stdout || '').trim().slice(0, 300) || 'Ошибка транскрипции') };
    return { ok: true, text: fs.readFileSync(tf, 'utf8').slice(0, 60000), path: tf };
  }
  ipcMain.handle('v11:transcribePick', async (e) => {
    try {
      const win = BrowserWindow.fromWebContents(e.sender);
      const r = await dialog.showOpenDialog(win, { title: 'Выберите аудио или видео', properties: ['openFile'], filters: [{ name: 'Аудио и видео', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'mp4', 'webm', 'mkv', 'mov', 'avi'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      return runWhisper(r.filePaths[0]);
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Сертификат сайта ----
  ipcMain.handle('sys:certInfo', async (_e, { host } = {}) => {
    try {
      const hostname = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
      if (!hostname || !/^[a-z0-9.-]{1,253}$/.test(hostname)) return { ok: false, error: 'Некорректный домен' };
      // S-04: проверяем хост через safe-net (DNS/IP, запрет внутренних адресов) и не отключаем TLS-проверку.
      const v = await safeNet.validateUrl('https://' + hostname + '/', { requireHttps: true });
      if (!v.ok) return { ok: false, error: v.error };
      return await new Promise((resolve) => {
        const sock = tls.connect({
          host: hostname, port: 443, servername: hostname, timeout: 6000,
          rejectUnauthorized: true,
          lookup: (h, opts, cb) => { if (opts && opts.all) cb(null, [{ address: v.address, family: v.family }]); else cb(null, v.address, v.family); },
        }, () => {
          try { const cert = sock.getPeerCertificate(true); resolve({ ok: true, valid: true, subject: cert.subject || {}, issuer: cert.issuer || {}, valid_from: cert.valid_from || '', valid_to: cert.valid_to || '', fingerprint256: cert.fingerprint256 || '', serialNumber: cert.serialNumber || '', subjectaltname: cert.subjectaltname || '' }); }
          catch (e) { resolve({ ok: false, error: String(e.message || e) }); } finally { try { sock.end(); } catch {} }
        });
        sock.on('error', (e) => resolve({ ok: false, error: String((e && e.message) || e) }));
        sock.on('timeout', () => { try { sock.destroy(); } catch {} resolve({ ok: false, error: 'Таймаут соединения' }); });
      });
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Импорт закладок ----
  ipcMain.handle('import:chrome', async (e) => {
    try {
      const home = process.env.HOME || '';
      const cands = process.platform === 'win32' ? [
        path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks'),
        path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data', 'Profile 1', 'Bookmarks'),
        path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks'),
        path.join(process.env.LOCALAPPDATA || '', 'Yandex', 'YandexBrowser', 'User Data', 'Default', 'Bookmarks'),
      ] : process.platform === 'darwin' ? [
        path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'Default', 'Bookmarks'),
        path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'Profile 1', 'Bookmarks'),
        path.join(home, 'Library', 'Application Support', 'Microsoft Edge', 'Default', 'Bookmarks'),
        path.join(home, 'Library', 'Application Support', 'Yandex', 'YandexBrowser', 'Default', 'Bookmarks'),
      ] : [
        path.join(home, '.config', 'google-chrome', 'Default', 'Bookmarks'),
        path.join(home, '.config', 'google-chrome', 'Profile 1', 'Bookmarks'),
        path.join(home, '.config', 'microsoft-edge', 'Default', 'Bookmarks'),
        path.join(home, '.config', 'yandex-browser', 'Default', 'Bookmarks'),
        path.join(home, '.config', 'chromium', 'Default', 'Bookmarks'),
      ];
      for (const fp of cands) {
        try { if (!fs.existsSync(fp)) continue; const j = JSON.parse(fs.readFileSync(fp, 'utf8')); const items = chromeBookmarkItems(j); if (!items.length) continue; const added = addBookmarksBulk(items); return { ok: true, added, found: items.length, source: fp }; } catch {}
      }
      const win = BrowserWindow.fromWebContents(e.sender);
      const r = await dialog.showOpenDialog(win, { title: 'Файл закладок Chrome/Edge (Bookmarks или bookmarks.html)', properties: ['openFile'], filters: [{ name: 'Закладки', extensions: ['json', 'html', 'htm'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      const raw = fs.readFileSync(r.filePaths[0], 'utf8');
      let items = [];
      if (/^\s*\{/.test(raw)) { try { items = chromeBookmarkItems(JSON.parse(raw)); } catch {} }
      if (!items.length) items = parseHtmlBookmarks(raw);
      const added = addBookmarksBulk(items);
      return { ok: true, added, found: items.length, source: r.filePaths[0] };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('import:firefox', async (e) => {
    try {
      const win = BrowserWindow.fromWebContents(e.sender);
      const r = await dialog.showOpenDialog(win, { title: 'Выберите bookmarks.html из Firefox', properties: ['openFile'], filters: [{ name: 'HTML', extensions: ['html', 'htm'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      const raw = fs.readFileSync(r.filePaths[0], 'utf8');
      const items = parseHtmlBookmarks(raw);
      const added = addBookmarksBulk(items);
      return { ok: true, added, found: items.length, source: r.filePaths[0] };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Экспорт профиля в ZIP ----
  ipcMain.handle('profile:exportZip', async (e) => {
    try {
      const win = BrowserWindow.fromWebContents(e.sender);
      const r = await dialog.showSaveDialog(win, { title: 'Экспорт профиля в ZIP', defaultPath: path.join(ctx.getDownloadsDir(), 'qsdec-profile-' + new Date().toISOString().slice(0, 10) + '.zip'), filters: [{ name: 'ZIP', extensions: ['zip'] }] });
      if (r.canceled || !r.filePath) return { canceled: true };
      const root = ctx.getProfileDir(); const files = [];
      for (const d of fs.readdirSync(root, { withFileTypes: true })) {
        if (!d.isFile() || !/\.(json|dat|txt)$/i.test(d.name) || d.name.length > 80) continue;
        const fp = path.join(root, d.name); try { if (fs.statSync(fp).size < 30 * 1024 * 1024) files.push({ name: d.name, data: fs.readFileSync(fp) }); } catch {}
      }
      const sd = shotsDir();
      for (const f of fs.readdirSync(sd).slice(0, 120)) { const fp = path.join(sd, f); try { if (fs.statSync(fp).isFile() && fs.statSync(fp).size < 10 * 1024 * 1024) files.push({ name: 'screenshots/' + f, data: fs.readFileSync(fp) }); } catch {} }
      files.push({ name: 'export-info.txt', data: Buffer.from('QSDEC Browser profile export\n' + new Date().toISOString() + '\n', 'utf8') });
      fs.writeFileSync(r.filePath, makeZip(files));
      return { ok: true, path: r.filePath, count: files.length };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Слежение за страницей / предзагрузка ----
  ipcMain.handle('v11:watchCheck', async (_e, { url } = {}) => {
    try {
      const res = await safeNet.safeRequest(url, { maxBytes: 1024 * 1024, timeoutMs: 15000 });
      if (!res.ok) return { ok: false, error: res.status ? ('HTTP ' + res.status) : (res.error || 'Ошибка запроса') };
      const html = res.text();
      const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 5000);
      return { ok: true, text, hash: crypto.createHash('sha256').update(text).digest('hex') };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v11:prefetch', async (_e, { urls } = {}) => {
    const list = (Array.isArray(urls) ? urls : []).filter((u) => /^https?:\/\//i.test(String(u))).slice(0, 5);
    for (const u of list) { try { await safeNet.safeRequest(u, { method: 'HEAD', maxBytes: 4096, timeoutMs: 8000 }); } catch {} }
    return { ok: true, count: list.length };
  });

  // ---- Автоочистка по расписанию ----
  function autoClearTick(force) {
    try {
      const ac = (v11().privacy && v11().privacy.autoClear) || {};
      if (!ac.enabled && !force) return;
      const days = Math.max(1, Number(ac.days) || 7);
      const last = Number(ac.lastRun) || 0;
      if (!force && Date.now() - last < days * 86400000) return;
      const items = ac.items || {};
      if (items.history !== false) ctx.store.clearHistory();
      if (items.downloads === true) ctx.store.clearDownloads();
      if (items.cookies !== false) session.defaultSession.clearStorageData().catch(() => {});
      if (items.cache !== false) session.defaultSession.clearCache().catch(() => {});
      const st = ctx.store.updateSettings({ v11: { privacy: { autoClear: { lastRun: Date.now() } } } });
      try { ctx.broadcast('settings:changed', st); ctx.broadcast('toast', 'Автоочистка выполнена'); } catch {}
    } catch {}
  }
  ipcMain.handle('v11:autoClearNow', () => { autoClearTick(true); return { ok: true }; });

  // ---- Выделения на страницах ----
  ipcMain.handle('v11:saveHighlight', (_e, { url, text } = {}) => {
    try {
      const u = String(url || '').slice(0, 1000); const t = String(text || '').trim().slice(0, 2000);
      if (!u || !t) return { ok: false };
      const cur = Object.assign({}, (v11().highlights || {}));
      const arr = Array.isArray(cur[u]) ? cur[u].slice() : [];
      const item = { id: crypto.randomBytes(5).toString('hex'), text: t, ts: Date.now() };
      arr.push(item); cur[u] = arr.slice(-100);
      ctx.store.updateSettings({ v11: { highlights: cur } });
      return { ok: true, item };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v11:deleteHighlight', (_e, { url, id } = {}) => {
    try {
      const u = String(url || '').slice(0, 1000); if (!u) return { ok: false };
      const cur = Object.assign({}, (v11().highlights || {}));
      const arr = (Array.isArray(cur[u]) ? cur[u] : []).filter((x) => x && x.id !== id);
      if (arr.length) cur[u] = arr; else delete cur[u];
      ctx.store.updateSettings({ v11: { highlights: cur } });
      return { ok: true, list: arr };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v11:allHighlights', () => (v11().highlights || {}));

  // ---- Проверка утечек паролей (HIBP k-anonymity: уходит только 5 символов SHA-1) ----
  const pwnCache = new Map();
  ipcMain.handle('v11:pwnedCheck', async (_e, { passwords } = {}) => {
    try {
      const list = Array.isArray(passwords) ? passwords.map((p) => String(p || '')) : [];
      if (!list.length) return { ok: true, results: [] };
      const results = [];
      for (const pw of list) {
        if (!pw) { results.push(0); continue; }
        const sha1 = crypto.createHash('sha1').update(pw).digest('hex').toUpperCase();
        const prefix = sha1.slice(0, 5); const suffix = sha1.slice(5);
        let body = pwnCache.get(prefix);
        if (body === undefined) {
          try {
            const res = await safeNet.safeRequest('https://api.pwnedpasswords.com/range/' + prefix, { requireHttps: true, headers: { 'Add-Padding': 'true' }, maxBytes: 2 * 1024 * 1024, timeoutMs: 15000, maxRedirects: 2 });
            body = res.ok ? res.text() : '';
          } catch { body = ''; }
          pwnCache.set(prefix, body);
          if (pwnCache.size > 200) pwnCache.clear();
        }
        let count = 0;
        if (body) { for (const line of body.split(/\r?\n/)) { const ix = line.indexOf(':'); if (ix > 0 && line.slice(0, ix).toUpperCase() === suffix) { count = Number(line.slice(ix + 1).trim()) || 0; break; } } }
        results.push(count);
      }
      return { ok: true, results };
    } catch (err) { return { ok: false, error: String((err && err.message) || err), results: [] }; }
  });

  // ---- PIN на профиль ----
  const pinHash = (pin) => crypto.createHash('sha256').update('qsdec-profile:' + String(pin || '')).digest('hex');
  ipcMain.handle('v11:setPin', (_e, { pin } = {}) => {
    const p = String(pin || '').trim();
    if (p && p.length < 4) return { ok: false, error: 'PIN должен быть не короче 4 символов' };
    const h = p ? pinHash(p) : '';
    ctx.store.updateSettings({ v11: { privacy: { profilePinHash: h } } });
    return { ok: true, hasPin: !!h };
  });
  ipcMain.handle('v11:checkPin', (_e, { pin } = {}) => {
    const h = (v11().privacy && v11().privacy.profilePinHash) || '';
    if (!h) return { ok: true };
    return { ok: pinHash(pin) === h };
  });
  ipcMain.handle('v11:hasPin', () => !!((v11().privacy && v11().privacy.profilePinHash)));

  // ---- Транскрипция файла по пути ----
  ipcMain.handle('v11:transcribePath', (_e, { path: fp } = {}) => {
    if (typeof fp !== 'string' || !fp) return { ok: false, error: 'Файл не выбран' };
    const key = path.resolve(fp);
    if (!issuedMedia.has(key)) return { ok: false, error: 'Файл не выбран пользователем для транскрибации' };
    try { const st = fs.lstatSync(key); if (!st.isFile() || st.isSymbolicLink()) return { ok: false, error: 'Недопустимый файл' }; } catch { return { ok: false, error: 'Файл не найден' }; }
    return runWhisper(key);
  });

  // ---- Снимок экрана для пипетки ----
  ipcMain.handle('v11:desktopShot', async (e) => {
    try {
      const ok = await nativeConfirm(e, {
        title: 'Пипетка', message: 'Сделать снимок экрана для выбора цвета?',
        detail: 'QSDEC Browser сделает снимок экрана, чтобы вы могли выбрать цвет пипеткой.', confirmLabel: 'Сделать снимок',
      });
      if (!ok) return { ok: false, canceled: true, error: 'Отменено пользователем' };
      const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } });
      const img = srcs[0] && srcs[0].thumbnail; if (!img || img.isEmpty()) return { ok: false, error: 'Не удалось захватить экран' };
      return { ok: true, dataUrl: img.toDataURL() };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Очистка кэша ----
  ipcMain.handle('v11:clearCache', async () => { try { await session.defaultSession.clearCache(); return { ok: true }; } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });

  // ---- Безопасный DNS (DoH) ----
  // SEC-08: custom DoH валидируется (HTTPS, без localhost/private/link-local/учётных данных)
  // и применяется только после явного подтверждения пользователя (файл профиля вне settings/импорта).
  function dohApprovedFile() { return path.join(ctx.getProfileDir(), 'doh-approved.json'); }
  function readDohApproved() { try { const j = JSON.parse(fs.readFileSync(dohApprovedFile(), 'utf8')); return Array.isArray(j && j.servers) ? j.servers : []; } catch { return []; } }
  function writeDohApproved(servers) { try { fs.writeFileSync(dohApprovedFile(), JSON.stringify({ servers, updatedAt: Date.now() }), { mode: 0o600 }); } catch {} }
  function applyDoh() {
    try {
      const n = v11().network || {}; const mode = n.doh || 'off';
      const known = {
        cloudflare: ['https://cloudflare-dns.com/dns-query'],
        quad9: ['https://dns.quad9.net/dns-query'],
        adguard: ['https://dns.adguard-dns.com/dns-query'],
        google: ['https://dns.google/dns-query'],
      };
      let servers = known[mode] || [];
      let warning = '';
      if (mode === 'custom') {
        const v = guards.splitCustomDohServers(n.custom || '');
        if (!v.ok) { servers = []; warning = v.error; }
        else {
          const approved = readDohApproved();
          if (v.servers.every((u) => approved.includes(u))) servers = v.servers;
          else { servers = []; warning = 'Пользовательский DoH не подтверждён — используется обычный DNS'; }
        }
      }
      if (mode === 'off' || !servers.length) app.configureHostResolver({ secureDnsMode: 'off', secureDnsServers: [] });
      else app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: servers });
      return { ok: true, mode, servers, warning };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  }
  applyDohRef = applyDoh;
  ipcMain.handle('v11:setDoh', async (e, opts = {}) => {
    try {
      const o = (opts && typeof opts === 'object') ? opts : {};
      if (o.confirm === true) {
        const n = v11().network || {};
        const rawCustom = (typeof o.custom === 'string' && o.custom.trim()) ? o.custom : (n.custom || '');
        if ((n.doh || 'off') === 'custom' || o.custom) {
          const v = guards.splitCustomDohServers(rawCustom);
          if (!v.ok) return { ok: false, error: v.error };
          const hosts = v.servers.map((u) => { try { return new URL(u).host; } catch { return u; } }).join(', ');
          const win = e && e.sender ? BrowserWindow.fromWebContents(e.sender) : null;
          const dialogOpts = {
            type: 'question', buttons: ['Разрешить', 'Отмена'], defaultId: 1, cancelId: 1, noLink: true,
            title: 'Пользовательский DoH-сервер',
            message: 'Доверять пользовательскому DNS-over-HTTPS серверу?',
            detail: 'Сервер: ' + hosts + '\nDNS-запросы браузера будут направляться на этот сервер. Оператор сервера видит запрашиваемые домены.',
          };
          const r = win ? await dialog.showMessageBox(win, dialogOpts) : await dialog.showMessageBox(dialogOpts);
          if (!r || r.response !== 0) return { ok: false, canceled: true, error: 'DoH-сервер не подтверждён пользователем' };
          writeDohApproved(v.servers);
        }
      }
      return applyDoh();
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  try { applyDoh(); } catch {}

  setInterval(autoClearTick, 30 * 60 * 1000); setTimeout(autoClearTick, 9000);
}

module.exports = { register, applyDoh: () => (applyDohRef ? applyDohRef() : { ok: false, error: 'DoH ещё не инициализирован' }) };
