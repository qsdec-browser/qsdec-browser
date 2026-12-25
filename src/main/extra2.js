'use strict';
const { ipcMain, dialog, BrowserWindow, webContents, net, safeStorage, session, clipboard, app } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const safeFs = require('./safe-fs');
const safeNet = require('./safe-net');

let ctx = null;

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    let c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(files) {
  const parts = []; const central = []; let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'); const data = f.data; const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8); local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    parts.push(local, name, data);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(0, 10); cd.writeUInt16LE(0, 12); cd.writeUInt16LE(0, 14); cd.writeUInt16LE(0, 16);
    cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt16LE(0, 30); cd.writeUInt16LE(0, 32); cd.writeUInt16LE(0, 34); cd.writeUInt16LE(0, 36); cd.writeUInt32LE(0, 38); cd.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([cd, name]));
    offset += local.length + name.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(centralBuf.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, centralBuf, end]);
}

function collectFiles(root, prefix = '') {
  const out = [];
  const walk = (dir, rel) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const abs = path.join(dir, ent.name);
      const r = rel ? rel + '/' + ent.name : ent.name;
      if (ent.isDirectory()) walk(abs, r);
      else if (ent.isFile()) { try { out.push({ rel: r, buf: fs.readFileSync(abs) }); } catch {} }
    }
  };
  walk(root, prefix);
  return out;
}

function aiChatFile() {
  return path.join(ctx.getProfileDir(), 'ai-chats.dat');
}

function register(c) {
  ctx = c;

  ipcMain.handle('app:saveTextFile', async (e, { defaultName, content, filters } = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const safe = String(defaultName || 'export.txt').replace(/[\\/:*?"<>|]/g, '_').slice(0, 90);
    const r = await dialog.showSaveDialog(win, { title: 'Сохранить файл', defaultPath: path.join(ctx.getDownloadsDir(), safe), filters: Array.isArray(filters) ? filters : undefined });
    if (r.canceled || !r.filePath) return { canceled: true };
    try { fs.writeFileSync(r.filePath, String(content == null ? '' : content), 'utf8'); return { ok: true, path: r.filePath }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Закладки: версии, дубли ----
  ipcMain.handle('bookmarks:snapshots', () => ctx.store.listBookmarkSnapshots());
  ipcMain.handle('bookmarks:snapshot', (_e, { reason } = {}) => {
    ctx.store.snapshotBookmarks(reason || 'manual');
    return ctx.store.listBookmarkSnapshots();
  });
  ipcMain.handle('bookmarks:restoreSnapshot', (e, { id } = {}) => {
    const r = ctx.store.restoreBookmarkSnapshot(id);
    if (r.ok) { try { ctx.broadcast('bookmarks:changed', r.list, e.sender.id); } catch {} }
    return r;
  });
  ipcMain.handle('bookmarks:duplicates', () => ctx.store.duplicateBookmarkGroups());
  ipcMain.handle('bookmarks:mergeDuplicates', (e, { ids } = {}) => {
    const r = ctx.store.mergeBookmarks(ids || []);
    try { ctx.broadcast('bookmarks:changed', r.list, e.sender.id); } catch {}
    return r;
  });

  // ---- История: пресеты ----
  ipcMain.handle('history:cleanupPreset', (_e, { kind } = {}) => ctx.store.cleanupHistoryPreset(kind));

  // ---- Действия над страницей ----
  ipcMain.handle('page:print', async (_e, { wcId } = {}) => {
    try {
      const wc = webContents.fromId(Number(wcId));
      if (!wc || wc.isDestroyed()) return { ok: false, error: 'Страница недоступна' };
      wc.print({ silent: false, printBackground: true });
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('page:saveMedia', async (e, { urls, title } = {}) => {
    const list = Array.isArray(urls) ? urls.slice(0, 60) : [];
    if (!list.length) return { ok: false, error: 'Медиа на странице не найдено' };
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: 'Папка для сохранения медиа', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    let saved = 0; let failed = 0;
    for (let i = 0; i < list.length; i++) {
      try {
        const u = new URL(String(list[i]));
        if (!/^https?:$/.test(u.protocol)) { failed++; continue; }
        const res = await safeNet.safeRequest(u.toString(), { maxBytes: 200 * 1024 * 1024, timeoutMs: 60000 });
        if (!res.ok) { failed++; continue; }
        const base = decodeURIComponent(path.basename(u.pathname) || 'media').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'media';
        const target = safeFs.resolveRelativeInside(r.filePaths[0], `${i + 1}-${base}`);
        if (!target.ok) { failed++; continue; }
        try { if (fs.existsSync(target.target) && fs.lstatSync(target.target).isSymbolicLink()) { failed++; continue; } } catch {}
        fs.writeFileSync(target.target, res.body);
        saved++;
      } catch { failed++; }
    }
    return { ok: true, dir: r.filePaths[0], saved, failed };
  });

  // ---- EPUB ----
  ipcMain.handle('reader:epub', async (e, { title, url, text } = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const safe = (String(title || 'article').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'article');
    const r = await dialog.showSaveDialog(win, { title: 'Сохранить статью в EPUB', defaultPath: path.join(ctx.getDownloadsDir(), safe + '.epub'), filters: [{ name: 'EPUB', extensions: ['epub'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    try {
      const esc = (s) => String(s || '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
      const ttl = String(title || 'Статья').slice(0, 200);
      const paras = String(text || '').split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('\n');
      const chap = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="ru"><head><meta charset="utf-8"/><title>${esc(ttl)}</title><style>body{font-family:Georgia,serif;line-height:1.65;margin:1em}p{margin:0 0 1em}</style></head><body><h1>${esc(ttl)}</h1><p><small>${esc(url || '')}</small></p>${paras}</body></html>`;
      const opf = `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="pub-id">urn:uuid:qsdec-${Date.now().toString(36)}</dc:identifier><dc:title>${esc(ttl)}</dc:title><dc:language>ru</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="chap1" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chap1"/></spine></package>`;
      const nav = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ru"><head><meta charset="utf-8"/><title>${esc(ttl)}</title></head><body><nav epub:type="toc"><ol><li><a href="chapter1.xhtml">${esc(ttl)}</a></li></ol></nav></body></html>`;
      const container = `<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;
      const zip = makeZip([
        { name: 'mimetype', data: Buffer.from('application/epub+zip', 'utf8') },
        { name: 'META-INF/container.xml', data: Buffer.from(container, 'utf8') },
        { name: 'OEBPS/content.opf', data: Buffer.from(opf, 'utf8') },
        { name: 'OEBPS/nav.xhtml', data: Buffer.from(nav, 'utf8') },
        { name: 'OEBPS/chapter1.xhtml', data: Buffer.from(chap, 'utf8') },
      ]);
      fs.writeFileSync(r.filePath, zip);
      return { ok: true, path: r.filePath };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Хранение истории ИИ-чата (шифруется ключом ОС/профиля через safeStorage) ----
  ipcMain.handle('ai:history:load', () => {
    try {
      if (!fs.existsSync(aiChatFile())) return { ok: true, messages: [], encrypted: false };
      const raw = fs.readFileSync(aiChatFile(), 'utf8');
      if (raw.startsWith('enc:')) {
        if (!safeStorage.isEncryptionAvailable()) return { ok: false, messages: [], error: 'Шифрование недоступно' };
        const dec = safeStorage.decryptString(Buffer.from(raw.slice(4), 'base64'));
        return { ok: true, messages: JSON.parse(dec), encrypted: true };
      }
      return { ok: true, messages: JSON.parse(raw), encrypted: false };
    } catch (err) { return { ok: false, messages: [], error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('ai:history:save', (_e, { messages } = {}) => {
    try {
      const data = JSON.stringify(Array.isArray(messages) ? messages.slice(-100) : []);
      if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(aiChatFile(), 'enc:' + safeStorage.encryptString(data).toString('base64'), 'utf8');
      else fs.writeFileSync(aiChatFile(), data, 'utf8');
      return { ok: true };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('ai:history:clear', () => {
    try { if (fs.existsSync(aiChatFile())) fs.unlinkSync(aiChatFile()); return { ok: true }; } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- Безопасность подключения к Ollama ----
  function localaiEndpoint() {
    const raw = (ctx.store.settings.localai && ctx.store.settings.localai.endpoint) || 'http://127.0.0.1:11434';
    const v = safeNet.validateUrlSync(String(raw), { allowLoopback: true, requireHttps: true, allowLocalHttp: true });
    if (!v.ok) throw new Error(v.error);
    return { ep: v.endpoint, remote: !v.local, origin: v.origin };
  }

  ipcMain.handle('localai:info', async () => {
    try {
      const { ep, remote } = localaiEndpoint();
      const allowRemote = !!(ctx.store.settings.localai && ctx.store.settings.localai.allowRemote);
      if (remote && !allowRemote) return { ok: false, error: 'REMOTE_CONFIRM', remote: true, endpoint: ep };
      const info = { ok: true, endpoint: ep, remote, version: '', model: (ctx.store.settings.localai && ctx.store.settings.localai.model) || '', details: null };
      try {
        const r = await safeNet.safeRequest(ep + '/api/version', { allowLoopback: true, requireHttps: true, allowLocalHttp: true, maxBytes: 1024 * 1024, timeoutMs: 8000 });
        if (r.ok) { const j = r.json(); info.version = j.version || ''; }
      } catch {}
      if (info.model) {
        try {
          const r = await safeNet.safeRequest(ep + '/api/show', { allowLoopback: true, requireHttps: true, allowLocalHttp: true, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: info.model }), maxBytes: 1024 * 1024, timeoutMs: 8000 });
          if (r.ok) { const j = r.json(); const d = j.details || {}; info.details = { family: d.family || '', parameter_size: d.parameter_size || '', quantization: d.quantization_level || '', modified_at: d.modified_at || '' }; }
        } catch {}
      }
      return info;
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('localai:hashFile', async (_e, { filePath } = {}) => {
    try {
      const raw = String(filePath || '').trim();
      if (!raw) return { ok: false, error: 'Файл не указан' };
      const pv = safeFs.validatePathString(raw, { requireAbsolute: true });
      if (!pv.ok) return { ok: false, error: pv.error };
      const binary = String((ctx.store.settings.localai && ctx.store.settings.localai.binaryPath) || '').trim();
      if (!binary) return { ok: false, error: 'Сначала укажите путь к файлу Ollama в настройках' };
      let realRaw, realBin;
      try { realRaw = fs.realpathSync.native(raw); realBin = fs.realpathSync.native(binary); } catch { return { ok: false, error: 'Файл не найден' }; }
      if (realRaw.toLowerCase() !== realBin.toLowerCase()) return { ok: false, error: 'Хешировать можно только указанный в настройках файл Ollama' };
      const st = fs.lstatSync(realRaw);
      if (!st.isFile() || st.isSymbolicLink()) return { ok: false, error: 'Недопустимый файл' };
      if (st.size > 512 * 1024 * 1024) return { ok: false, error: 'Файл слишком большой' };
      const hash = crypto.createHash('sha256');
      await new Promise((resolve, reject) => {
        const s = fs.createReadStream(realRaw);
        s.on('data', (d) => hash.update(d));
        s.on('end', resolve);
        s.on('error', reject);
      });
      return { ok: true, sha256: hash.digest('hex'), size: st.size };
    } catch (err) { return { ok: false, error: 'Не удалось вычислить хеш файла' }; }
  });

  ipcMain.handle('localai:pageText', async (_e, { url } = {}) => {
    try {
      const res = await safeNet.safeRequest(url, { maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 });
      if (!res.ok) return { ok: false, error: res.status ? ('HTTP ' + res.status) : (res.error || 'Ошибка запроса') };
      const html = res.text();
      const title = ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
      const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 6000);
      return { ok: true, title, text };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // S-02: загрузка обновления перенесена в защищённый main-модуль updates.js.
  ipcMain.handle('updates:download', async () => require('./updates').downloadUpdate());

  // ---- Офлайн-пакеты .qsdec-pack ----
  ipcMain.handle('pack:create', async (e, { tabs, defaultName } = {}) => {
    const list = Array.isArray(tabs) ? tabs.filter((t) => t && Number.isFinite(Number(t.wcId)) && /^https?:/i.test(String(t.url || ''))).slice(0, 40) : [];
    if (!list.length) return { ok: false, error: 'Нет открытых вкладок для пакета' };
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showSaveDialog(win, {
      title: 'Собрать офлайн-пакет',
      defaultPath: path.join(ctx.getDownloadsDir(), (String(defaultName || 'qsdec-pack').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'qsdec-pack') + '.qsdec-pack'),
      filters: [{ name: 'QSDEC Pack', extensions: ['qsdec-pack'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qsdec-pack-'));
    const pages = []; const files = {};
    try {
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        try {
          const wc = webContents.fromId(Number(t.wcId));
          if (!wc || wc.isDestroyed()) continue;
          const dir = path.join(tmp, 'p' + i);
          fs.mkdirSync(dir, { recursive: true });
          const htmlPath = path.join(dir, 'page.html');
          await wc.savePage(htmlPath, 'HTMLComplete');
          if (!fs.existsSync(htmlPath)) continue;
          for (const f of collectFiles(dir, 'p' + i)) files[f.rel] = f.buf.toString('base64');
          pages.push({ title: String(t.title || t.url).slice(0, 200), url: String(t.url), entry: 'p' + i + '/page.html' });
        } catch {}
      }
    } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }
    if (!pages.length) return { ok: false, error: 'Не удалось сохранить страницы' };
    try {
      const pack = { app: 'qsdec-browser', kind: 'qsdec-pack', v: 1, createdAt: Date.now(), pages, files };
      const json = JSON.stringify(pack);
      fs.writeFileSync(r.filePath, json, 'utf8');
      return { ok: true, path: r.filePath, pages: pages.length, size: Buffer.byteLength(json) };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('pack:open', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { title: 'Открыть офлайн-пакет', filters: [{ name: 'QSDEC Pack', extensions: ['qsdec-pack'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    try {
      const pack = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
      if (!pack || pack.kind !== 'qsdec-pack' || !Array.isArray(pack.pages)) return { ok: false, error: 'Некорректный .qsdec-pack' };
      const root = path.join(ctx.getProfileDir(), 'packs', 'pack-' + Date.now().toString(36));
      const absRoot = path.resolve(root);
      fs.mkdirSync(absRoot, { recursive: true });
      const entries = Object.entries(pack.files || {});
      if (entries.length > 5000) return { ok: false, error: 'Слишком много файлов в пакете' };
      for (const [rel, b64] of entries) {
        const target = safeFs.resolveRelativeInside(absRoot, String(rel));
        if (!target.ok) continue;
        fs.mkdirSync(path.dirname(target.target), { recursive: true });
        fs.writeFileSync(target.target, Buffer.from(String(b64), 'base64'));
      }
      const pages = [];
      for (const p of pack.pages) {
        const entry = safeFs.resolveRelativeInside(absRoot, String(p.entry || ''));
        if (!entry.ok) return { ok: false, error: 'Недопустимый путь страницы в пакете' };
        let real;
        try { real = fs.realpathSync.native(entry.target); } catch { return { ok: false, error: 'Файл страницы не найден в пакете' }; }
        if (!safeFs.isInside(entry.baseReal, real)) return { ok: false, error: 'Путь страницы вне пакета' };
        if (/\.(exe|dll|bat|cmd|ps1|vbs|js|jse|wsf|msi|scr|com|lnk|url)$/i.test(real)) return { ok: false, error: 'Исполняемые файлы в пакете запрещены' };
        pages.push({ title: String(p.title || p.url || '').slice(0, 300), url: String(p.url || ''), file: pathToFileURL(real).href });
      }
      return { ok: true, pages };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- 0.9.0: приватность сайта, буфер, метрики, EPUB-сборник, скрипты, плагины ----
  ipcMain.handle('privacy:siteinfo', async (_e, { wcId, host } = {}) => {
    try {
      const h = String(host || '').toLowerCase();
      const wc = wcId ? webContents.fromId(Number(wcId)) : null;
      const ses = (wc && !wc.isDestroyed()) ? wc.session : session.defaultSession;
      const all = await ses.cookies.get({});
      const cookies = all.filter((c) => {
        const d = String(c.domain || '').toLowerCase().replace(/^\./, '');
        return d === h || d.endsWith('.' + h);
      }).map((c) => ({ name: c.name, domain: c.domain, path: c.path, secure: !!c.secure, httpOnly: !!c.httpOnly, session: !!c.session }));
      let trackers = [];
      try { if (ctx.adblock && ctx.adblock.getThirdParty) trackers = ctx.adblock.getThirdParty(Number(wcId)) || []; } catch {}
      if (!Array.isArray(trackers)) trackers = [];
      return { ok: true, host: h, cookies, trackers };
    } catch (err) { return { ok: false, error: String((err && err.message) || err), cookies: [], trackers: [] }; }
  });

  ipcMain.handle('privacy:clearSite', async (_e, { host, wcId } = {}) => {
    try {
      const h = String(host || '').toLowerCase();
      if (!h) return { ok: false, error: 'Нет домена' };
      const wc = wcId ? webContents.fromId(Number(wcId)) : null;
      const ses = (wc && !wc.isDestroyed()) ? wc.session : session.defaultSession;
      const all = await ses.cookies.get({});
      let removed = 0;
      for (const c of all) {
        const d = String(c.domain || '').toLowerCase().replace(/^\./, '');
        if (d === h || d.endsWith('.' + h) || h.endsWith('.' + d)) {
          try { await ses.cookies.remove('http' + (c.secure ? 's' : '') + '://' + d + (c.path || '/'), c.name); removed++; } catch {}
        }
      }
      try { await ses.clearStorageData({ origins: ['https://' + h, 'http://' + h, 'https://www.' + h, 'http://www.' + h], storages: ['localstorage', 'indexdb', 'websql', 'serviceworkers', 'cachestorage'] }); } catch {}
      return { ok: true, removed };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('clipboard:clear', () => { try { clipboard.clear(); return { ok: true }; } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });

  let clipLast = '';
  let clipTimer = null;
  setInterval(() => {
    try {
      const st = ctx.store && ctx.store.settings && ctx.store.settings.privacy;
      const sec = st ? Number(st.clipboardClearSec) || 0 : 0;
      const nowText = clipboard.readText() || '';
      if (nowText !== clipLast) {
        clipLast = nowText;
        clearTimeout(clipTimer);
        if (nowText && sec > 0) {
          clipTimer = setTimeout(() => {
            try {
              if ((clipboard.readText() || '') === nowText) { clipboard.clear(); clipLast = ''; ctx.broadcast('clipboard:cleared', {}); }
            } catch {}
          }, sec * 1000);
        }
      }
    } catch {}
  }, 900);

  ipcMain.handle('tab:metrics', (_e, { wcId } = {}) => {
    try {
      const wc = webContents.fromId(Number(wcId));
      if (!wc || wc.isDestroyed()) return { ok: false };
      const pid = wc.getOSProcessId ? wc.getOSProcessId() : 0;
      const metrics = app.getAppMetrics();
      const m = metrics.find((x) => x.pid === pid);
      if (!m) return { ok: false };
      return { ok: true, cpu: m.cpu ? Math.round((m.cpu.percentCPUUsage || 0) * 10) / 10 : 0, memoryMB: m.memory ? Math.round(m.memory.workingSetSize / 1024) : 0 };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('export:epubMulti', async (e, { title, sections } = {}) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const safe = (String(title || 'knowledge').replace(/[\\/:*?"<>|]/g, '_').slice(0, 70) || 'knowledge');
    const r = await dialog.showSaveDialog(win, { title: 'Сохранить документ в EPUB', defaultPath: path.join(ctx.getDownloadsDir(), safe + '.epub'), filters: [{ name: 'EPUB', extensions: ['epub'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    try {
      const xmlEsc = (s) => String(s || '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
      const ttl = String(title || 'Knowledge').slice(0, 200);
      const secs = Array.isArray(sections) && sections.length ? sections : [{ heading: ttl, content: '' }];
      const files = [];
      const manifestItems = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'];
      const spine = [];
      const navLis = [];
      secs.forEach((s, i) => {
        const id = 'ch' + i;
        const heading = String(s.heading || ('Раздел ' + (i + 1))).slice(0, 200);
        const paras = String(s.content || '').split(/\n{2,}/).map((p) => `<p>${xmlEsc(p)}</p>`).join('\n');
        const xhtml = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="ru"><head><meta charset="utf-8"/><title>${xmlEsc(heading)}</title><style>body{font-family:Georgia,serif;line-height:1.6;margin:1em}h1{font-size:1.3em}p{margin:0 0 .8em}</style></head><body><h1>${xmlEsc(heading)}</h1>${paras}</body></html>`;
        files.push({ name: 'OEBPS/' + id + '.xhtml', data: Buffer.from(xhtml, 'utf8') });
        manifestItems.push(`<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`);
        spine.push(`<itemref idref="${id}"/>`);
        navLis.push(`<li><a href="${id}.xhtml">${xmlEsc(heading)}</a></li>`);
      });
      const opf = `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="pub-id">urn:uuid:qsdec-${Date.now().toString(36)}</dc:identifier><dc:title>${xmlEsc(ttl)}</dc:title><dc:language>ru</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest>${manifestItems.join('')}</manifest><spine>${spine.join('')}</spine></package>`;
      const nav = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ru"><head><meta charset="utf-8"/><title>${xmlEsc(ttl)}</title></head><body><nav epub:type="toc"><h1>${xmlEsc(ttl)}</h1><ol>${navLis.join('')}</ol></nav></body></html>`;
      const containerXml = `<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;
      const zip = makeZip([{ name: 'mimetype', data: Buffer.from('application/epub+zip', 'utf8') }, { name: 'META-INF/container.xml', data: Buffer.from(containerXml, 'utf8') }, { name: 'OEBPS/content.opf', data: Buffer.from(opf, 'utf8') }, { name: 'OEBPS/nav.xhtml', data: Buffer.from(nav, 'utf8') }, ...files]);
      fs.writeFileSync(r.filePath, zip);
      return { ok: true, path: r.filePath };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('scripts:list', () => ctx.store.getUserScripts());
  ipcMain.handle('scripts:save', (_e, s) => ctx.store.saveUserScript(s || {}));
  ipcMain.handle('scripts:delete', (_e, { id } = {}) => ctx.store.deleteUserScript(id));
  ipcMain.handle('scripts:fetch', async (_e, { url } = {}) => {
    try {
      const res = await safeNet.safeRequest(url, { maxBytes: 512 * 1024, timeoutMs: 15000 });
      if (!res.ok) return { ok: false, error: res.status ? ('HTTP ' + res.status) : (res.error || 'Ошибка запроса') };
      return { ok: true, code: res.text().slice(0, 200000) };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('plugins:list', () => ctx.store.getPlugins());
  ipcMain.handle('plugins:save', (_e, p) => ctx.store.savePlugin(p || {}));
  ipcMain.handle('plugins:delete', (_e, { id } = {}) => ctx.store.deletePlugin(id));
}

module.exports = { register, makeZip, crc32 };
