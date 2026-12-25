'use strict';
// QSDEC Browser 1.5.0 — пользовательские шрифты (TTF/OTF/WOFF2) внутри профиля QSDEC.
const { ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const safeFs = require('./safe-fs');
const fontGuard = require('../shared/fonts-guard');

let ctx = null;
const BUILTIN_CLOCK = ['default', 'mono', 'serif', 'sans', 'rounded'];

function fontsDir() { const d = path.join(ctx.getProfileDir(), 'fonts'); try { fs.mkdirSync(d, { recursive: true }); } catch {} return d; }
function metaFile() { return path.join(fontsDir(), 'fonts.json'); }
function loadMeta() {
  try {
    const j = JSON.parse(fs.readFileSync(metaFile(), 'utf8'));
    return {
      ui: typeof j.ui === 'string' ? j.ui : '',
      clock: typeof j.clock === 'string' ? j.clock : 'default',
      items: Array.isArray(j.items) ? j.items.filter((x) => x && typeof x.id === 'string' && typeof x.file === 'string').slice(0, 40) : [],
    };
  } catch { return { ui: '', clock: 'default', items: [] }; }
}
function saveMeta(meta) { try { fs.writeFileSync(metaFile(), JSON.stringify(meta, null, 2), { mode: 0o600 }); } catch {} }
function publicState(meta) {
  return {
    ok: true,
    ui: meta.ui || '',
    clock: meta.clock || 'default',
    builtinClock: BUILTIN_CLOCK.slice(),
    items: meta.items.map((x) => ({ id: x.id, name: x.name, format: x.format, size: x.size, importedAt: x.importedAt })),
  };
}
function emit(meta) { try { if (ctx.broadcast) ctx.broadcast('settings:changed', ctx.store.settings); } catch {} return publicState(meta); }

function register(context) {
  ctx = context;
  ipcMain.handle('fonts:state', () => publicState(loadMeta()));

  ipcMain.handle('fonts:import', async (e, opts = {}) => {
    try {
      const target = (opts && (opts.target === 'clock' ? 'clock' : 'ui')) || 'ui';
      const win = BrowserWindow.fromWebContents(e.sender);
      const dlgOpts = { title: 'Выберите файл шрифта (TTF, OTF, WOFF2)', properties: ['openFile'], filters: [{ name: 'Шрифты', extensions: ['ttf', 'otf', 'woff2'] }] };
      const r = win ? await dialog.showOpenDialog(win, dlgOpts) : await dialog.showOpenDialog(dlgOpts);
      if (!r || r.canceled || !r.filePaths || !r.filePaths[0]) return { canceled: true };
      const src = r.filePaths[0];
      const vp = safeFs.validatePathString(src, { requireAbsolute: true });
      if (!vp.ok) return { ok: false, error: vp.error };
      let st; try { st = fs.lstatSync(src); } catch { return { ok: false, error: 'Файл шрифта не найден' }; }
      if (!st.isFile() || st.isSymbolicLink()) return { ok: false, error: 'Недопустимый файл шрифта' };
      if (st.size <= 0 || st.size > fontGuard.MAX_FONT_BYTES) return { ok: false, error: 'Файл шрифта слишком большой (максимум 20 МБ)' };
      const ext = path.extname(src).toLowerCase();
      if (!fontGuard.ALLOWED_EXTS.includes(ext)) return { ok: false, error: 'Поддерживаются только TTF, OTF и WOFF2' };
      let buf; try { buf = fs.readFileSync(src); } catch { return { ok: false, error: 'Не удалось прочитать файл шрифта' }; }
      const valid = fontGuard.validateFontBuffer(buf, ext);
      if (!valid.ok) return valid;
      const id = 'f_' + crypto.randomBytes(6).toString('hex');
      const file = id + ext;
      const dest = path.join(fontsDir(), file);
      try { fs.writeFileSync(dest, buf, { flag: 'wx', mode: 0o600 }); } catch { return { ok: false, error: 'Не удалось сохранить шрифт в профиль' }; }
      const meta = loadMeta();
      const item = { id, name: fontGuard.sanitizeFontName(path.basename(src)), file, format: valid.format, size: buf.length, importedAt: Date.now() };
      meta.items.push(item);
      if (target === 'clock') meta.clock = id; else meta.ui = id;
      saveMeta(meta);
      return { ok: true, item, state: publicState(meta) };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('fonts:delete', (_e, { id } = {}) => {
    try {
      if (typeof id !== 'string' || !/^f_[0-9a-f]{12}$/.test(id)) return { ok: false, error: 'Некорректный идентификатор шрифта' };
      const meta = loadMeta();
      const item = meta.items.find((x) => x.id === id);
      if (!item) return { ok: false, error: 'Шрифт не найден' };
      const resolved = safeFs.resolveInside(fontsDir(), path.join(fontsDir(), item.file), { requireAbsolute: true, mustExist: false });
      if (!resolved.ok && resolved.error !== 'Файл не найден') return { ok: false, error: resolved.error };
      try { fs.unlinkSync(path.join(fontsDir(), item.file)); } catch {}
      meta.items = meta.items.filter((x) => x.id !== id);
      if (meta.ui === id) meta.ui = '';
      if (meta.clock === id) meta.clock = 'default';
      saveMeta(meta);
      return { ok: true, state: publicState(meta) };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('fonts:select', (_e, { target, id } = {}) => {
    try {
      const t = target === 'clock' ? 'clock' : 'ui';
      const val = String(id || '');
      const meta = loadMeta();
      if (val) {
        if (t === 'clock' && BUILTIN_CLOCK.includes(val)) { /* builtin */ }
        else if (!meta.items.some((x) => x.id === val)) return { ok: false, error: 'Шрифт не найден' };
      }
      if (t === 'clock') meta.clock = val || 'default';
      else meta.ui = val;
      saveMeta(meta);
      return { ok: true, state: publicState(meta) };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('fonts:reset', (_e, { target } = {}) => {
    try {
      const meta = loadMeta();
      if (target === 'clock') meta.clock = 'default'; else meta.ui = '';
      saveMeta(meta);
      return { ok: true, state: publicState(meta) };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  ipcMain.handle('fonts:data', (_e, { id } = {}) => {
    try {
      if (typeof id !== 'string' || !/^f_[0-9a-f]{12}$/.test(id)) return { ok: false, error: 'Некорректный идентификатор шрифта' };
      const meta = loadMeta();
      const item = meta.items.find((x) => x.id === id);
      if (!item) return { ok: false, error: 'Шрифт не найден' };
      if (!/^f_[0-9a-f]{12}\.(ttf|otf|woff2)$/.test(item.file)) return { ok: false, error: 'Недопустимый файл шрифта' };
      const r = safeFs.readFileInside(fontsDir(), path.join(fontsDir(), item.file), { requireAbsolute: true, allowedExt: fontGuard.ALLOWED_EXTS, maxBytes: fontGuard.MAX_FONT_BYTES });
      if (!r.ok) return { ok: false, error: r.error };
      const v = fontGuard.validateFontBuffer(r.buf, path.extname(item.file).toLowerCase());
      if (!v.ok) return v;
      return { ok: true, id: item.id, name: item.name, format: v.format, dataUrl: 'data:' + fontGuard.mimeForFormat(v.format) + ';base64,' + r.buf.toString('base64') };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
}

module.exports = { register, _test: { fontGuard } };
