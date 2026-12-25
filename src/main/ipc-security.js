'use strict';
// QSDEC Browser 1.5.0 — S-03: принудительная проверка IPC на стороне main-процесса.
const path = require('path');
const { fileURLToPath } = require('url');
const policy = require('../shared/ipc-policy.js');

let config = null;
let installed = false;
let stats = null;
const deniedLog = [];
let denySeq = 0;

function fileUrlToPathSafe(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'file:') return '';
    u.search = '';
    u.hash = '';
    return path.resolve(fileURLToPath(u));
  } catch { return ''; }
}

function samePath(a, b) {
  if (!a || !b) return false;
  const x = path.resolve(a), y = path.resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

function frameInfo(event) {
  try {
    const sender = event && event.sender;
    const frame = event && event.senderFrame;
    if (!sender || !frame) return null;
    return {
      sender,
      frame,
      top: !!(sender.mainFrame && frame === sender.mainFrame),
      type: sender.getType ? sender.getType() : '',
      url: String(frame.url || ''),
      senderId: sender.id,
    };
  } catch { return null; }
}

function isInternalMain(event) {
  const fi = frameInfo(event);
  if (!fi || fi.type !== 'window' || !fi.top) return false;
  try { if (typeof config.isManagedWindow === 'function' && !config.isManagedWindow(fi.sender)) return false; } catch { return false; }
  const expected = config.getRendererHtml ? config.getRendererHtml() : '';
  return samePath(fileUrlToPathSafe(fi.url), expected);
}

function isWebview(event) {
  const fi = frameInfo(event);
  if (!fi || fi.type !== 'webview') return false;
  if (!fi.url || !/^(https?|file|data|about|blob):/i.test(fi.url)) return false;
  // webview-preload вызывается в кадрах сайта; разрешаем проверенные read-only каналы только из webview.
  return true;
}

function isScreenCapture(event) {
  const fi = frameInfo(event);
  if (!fi || fi.type !== 'window' || !fi.top) return false;
  const expected = config.getScreenCaptureHtml ? config.getScreenCaptureHtml() : '';
  return samePath(fileUrlToPathSafe(fi.url), expected);
}

function denyRecord(kind, channel, reason, event) {
  let senderType = '', frameUrl = '';
  try { const fi = frameInfo(event); senderType = fi ? fi.type : ''; frameUrl = fi ? fi.url.slice(0, 300) : ''; } catch {}
  const entry = { seq: ++denySeq, at: Date.now(), kind, channel: String(channel || '').slice(0, 120), reason, senderType, frameUrl };
  deniedLog.push(entry);
  if (deniedLog.length > 300) deniedLog.shift();
  return entry;
}

function authorize(kind, channel, event, args) {
  if (typeof channel !== 'string' || !channel || channel.length > 160) return { ok: false, reason: 'invalid_channel' };
  if (!Array.isArray(args)) return { ok: false, reason: 'invalid_args' };
  if (kind === 'invoke') {
    if (policy.isScreenInvoke(channel)) {
      if (!isScreenCapture(event)) return { ok: false, reason: 'sender_not_screen_capture_dialog' };
      return policy.validateScreenInvokeArgs(channel, args);
    }
    if (policy.isWebviewInvoke(channel)) {
      if (!isWebview(event) && !isInternalMain(event)) return { ok: false, reason: 'sender_not_webview' };
      return policy.validateWebviewInvokeArgs(channel, args);
    }
    if (policy.isInternalInvoke(channel)) {
      if (!isInternalMain(event)) return { ok: false, reason: 'sender_not_trusted_internal_renderer' };
      return policy.validateInternalInvokeArgs(channel, args);
    }
    return { ok: false, reason: 'unknown_or_forbidden_channel' };
  }
  if (kind === 'send' || kind === 'sendSync') {
    if (policy.isScreenSend(channel)) {
      if (!isScreenCapture(event)) return { ok: false, reason: 'sender_not_screen_capture_dialog' };
      return policy.validateScreenSendArgs(channel, args);
    }
    if (policy.isWebviewSync(channel)) {
      if (!isWebview(event)) return { ok: false, reason: 'sender_not_webview' };
      return policy.validateWebviewSyncArgs(channel, args);
    }
    if (policy.isInternalSend(channel)) {
      if (!isInternalMain(event)) return { ok: false, reason: 'sender_not_trusted_internal_renderer' };
      return policy.validateInternalSendArgs(channel, args);
    }
    return { ok: false, reason: 'unknown_or_forbidden_channel' };
  }
  return { ok: false, reason: 'unknown_kind' };
}

function isKnownInvokeChannel(channel) {
  return policy.isInternalInvoke(channel) || policy.isWebviewInvoke(channel) || policy.isScreenInvoke(channel);
}
function isKnownSendChannel(channel) {
  return policy.isInternalSend(channel) || policy.isWebviewSync(channel) || policy.isScreenSend(channel);
}

function install(ipcMain, options = {}) {
  if (installed) return stats;
  if (!ipcMain || typeof ipcMain.handle !== 'function' || typeof ipcMain.on !== 'function') throw new Error('ipcMain недоступен для установки IPC security');
  config = Object.assign({ getRendererHtml: () => '', getScreenCaptureHtml: () => '', isManagedWindow: () => false }, options);
  stats = { handlers: 0, listeners: 0, unknownHandlersBlocked: 0 };
  const origHandle = ipcMain.handle.bind(ipcMain);
  const origHandleOnce = typeof ipcMain.handleOnce === 'function' ? ipcMain.handleOnce.bind(ipcMain) : null;
  const origOn = ipcMain.on.bind(ipcMain);
  const origOnce = typeof ipcMain.once === 'function' ? ipcMain.once.bind(ipcMain) : null;

  function registerHandle(orig, once, channel, listener) {
    if (typeof channel !== 'string' || typeof listener !== 'function') return orig(channel, listener);
    if (!isKnownInvokeChannel(channel)) {
      stats.unknownHandlersBlocked++;
      denyRecord('register', channel, 'handler_not_in_allowlist', null);
      const deny = async () => { throw new Error('Операция IPC недоступна'); };
      return orig(channel, deny);
    }
    stats.handlers++;
    const wrapped = async (event, ...args) => {
      const verdict = authorize('invoke', channel, event, args);
      if (!verdict.ok) {
        denyRecord('invoke', channel, verdict.reason || verdict.error || 'denied', event);
        throw new Error('Операция IPC недоступна');
      }
      try {
        return await listener(event, ...args);
      } catch (err) {
        try { console.error('[ipc-security] handler error:', channel, err && err.message ? err.message : String(err)); } catch {}
        const safe = new Error('Операция IPC не выполнена');
        safe.code = 'IPC_HANDLER_ERROR';
        throw safe;
      }
    };
    return orig(channel, wrapped);
  }

  function registerOn(orig, once, channel, listener) {
    if (typeof channel !== 'string' || typeof listener !== 'function') return orig(channel, listener);
    if (!isKnownSendChannel(channel)) {
      stats.unknownHandlersBlocked++;
      const deny = (event) => { denyRecord('send', channel, 'handler_not_in_allowlist', event); try { if (event && 'returnValue' in event) event.returnValue = undefined; } catch {} };
      return orig(channel, deny);
    }
    stats.listeners++;
    const wrapped = (event, ...args) => {
      const sync = policy.isWebviewSync(channel);
      const verdict = authorize(sync ? 'sendSync' : 'send', channel, event, args);
      if (!verdict.ok) {
        denyRecord(sync ? 'sendSync' : 'send', channel, verdict.reason || verdict.error || 'denied', event);
        try { if (event && 'returnValue' in event) event.returnValue = undefined; } catch {}
        return;
      }
      try {
        return listener(event, ...args);
      } catch (err) {
        try { console.error('[ipc-security] listener error:', channel, err && err.message ? err.message : String(err)); } catch {}
        try { if (event && 'returnValue' in event) event.returnValue = undefined; } catch {}
      }
    };
    return orig(channel, wrapped);
  }

  ipcMain.handle = (channel, listener) => registerHandle(origHandle, false, channel, listener);
  if (origHandleOnce) ipcMain.handleOnce = (channel, listener) => registerHandle(origHandleOnce, true, channel, listener);
  ipcMain.on = (channel, listener) => registerOn(origOn, false, channel, listener);
  if (origOnce) ipcMain.once = (channel, listener) => registerOn(origOnce, true, channel, listener);
  installed = true;
  return stats;
}

function getDeniedLog() { return deniedLog.map((x) => Object.assign({}, x)); }
function clearDeniedLog() { deniedLog.length = 0; }
function getStats() { return stats ? Object.assign({}, stats) : null; }
function resetForTests() { installed = false; config = null; stats = null; deniedLog.length = 0; denySeq = 0; }

module.exports = {
  install,
  authorize,
  getDeniedLog,
  clearDeniedLog,
  getStats,
  resetForTests,
  _internal: { fileUrlToPathSafe, samePath, frameInfo, isInternalMain, isWebview, isScreenCapture, isKnownInvokeChannel, isKnownSendChannel },
};
