'use strict';
// QSDEC Browser — локальный журнал ошибок и диагностика без телеметрии.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { app, dialog, ipcMain } = require('electron');

const MAX_LOGS = 400;
const logs = [];
const timings = {};
let ctx = null;
let installed = false;

function sanitize(value) {
  let s = String(value == null ? '' : value);
  const home = os.homedir();
  if (home) s = s.split(home).join('~');
  s = s.replace(/(token|password|passphrase|secret|api[_-]?key|cookie)\s*[:=]\s*\S+/gi, '$1=[redacted]');
  return s.slice(0, 2000);
}

function push(kind, message) {
  try {
    logs.push({ at: new Date().toISOString(), kind: String(kind || 'info'), message: sanitize(message) });
    if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
  } catch {}
}

function mark(name) { try { timings[String(name)] = Date.now(); } catch {} }

function install() {
  if (installed) return;
  installed = true;
  mark('main-install');
  try { process.on('uncaughtExceptionMonitor', (err) => push('uncaughtException', (err && err.stack) || err)); } catch {}
  try { process.on('unhandledRejection', (reason) => push('unhandledRejection', (reason && reason.stack) || reason)); } catch {}
}

function attachWebContents(wc) {
  if (!wc || typeof wc.on !== 'function') return;
  try { wc.on('render-process-gone', (_e, d) => push('render-process-gone', (d && d.reason) || 'unknown')); } catch {}
  try {
    wc.on('console-message', (_e, level, message, line, sourceId) => {
      if (Number(level) >= 2) push('console-error', String(message || '') + ' (' + String(sourceId || '').replace(/^.*[\\/]/, '') + ':' + String(line || 0) + ')');
    });
  } catch {}
}

function getReport() {
  let legal = {};
  try { if (ctx && typeof ctx.getLegalInfo === 'function') legal = ctx.getLegalInfo(); } catch {}
  return {
    schema: 1,
    product: 'QSDEC Browser',
    generatedAt: new Date().toISOString(),
    app: {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      locale: app.getLocale(),
      packaged: app.isPackaged,
    },
    legal,
    profile: { schemaVersion: (ctx && ctx.store && ctx.store.settings && ctx.store.settings.schemaVersion) || null },
    timings: { ...timings },
    logs: logs.slice(),
    note: 'Локальная диагностика: телеметрия не отправляется, домашний каталог и секреты редактируются.',
  };
}

async function exportReport() {
  const win = require('electron').BrowserWindow.getFocusedWindow();
  const defaultName = 'QSDEC-diagnostics-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  const options = { title: 'Экспорт диагностики', defaultPath: path.join(app.getPath('documents'), defaultName), filters: [{ name: 'JSON', extensions: ['json'] }] };
  const r = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (!r || r.canceled || !r.filePath) return { ok: false, canceled: true };
  try {
    await fs.promises.writeFile(r.filePath, JSON.stringify(getReport(), null, 2), 'utf8');
    return { ok: true, path: r.filePath };
  } catch (e) {
    return { ok: false, error: sanitize((e && e.message) || e) };
  }
}

function register(context) {
  ctx = context || null;
  ipcMain.handle('diagnostics:get', () => getReport());
  ipcMain.handle('diagnostics:clear', () => { logs.length = 0; return { ok: true }; });
  ipcMain.handle('diagnostics:export', () => exportReport());
}

module.exports = { install, attachWebContents, mark, push, getReport, exportReport, register };
