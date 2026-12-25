'use strict';
// QSDEC Browser 1.5.0 — SEC-01: минимальный preload, совместимый с sandbox:true.
// В sandboxed preload нельзя требовать локальные файлы, поэтому проверка канала и аргументов
// выполняется авторитетно в main-процессе (ipc-security.js + ipc-policy.js).
const { contextBridge, ipcRenderer, webFrame } = require('electron');

const argv = (typeof process !== 'undefined' && Array.isArray(process.argv)) ? process.argv : [];
function argValue(prefix) {
  const a = argv.find((x) => typeof x === 'string' && x.startsWith(prefix));
  return a ? a.slice(prefix.length) : '';
}

const isPrivate = argValue('--qsdec-private=') === '1';
const partition = argValue('--qsdec-partition=') || null;
const webviewPreloadUrl = argValue('--qsdec-webview-preload-url=') || '';
const skipEula = argValue('--qsdec-skip-eula=') === '1';
const platform = (typeof process !== 'undefined' && process.platform) ? process.platform : '';
const internalHtml = argValue('--qsdec-internal-html=');

function normPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}
function currentFsPath() {
  try {
    const u = new URL(window.location.href);
    if (u.protocol !== 'file:') return '';
    u.search = '';
    u.hash = '';
    let p = decodeURIComponent(u.pathname);
    if (/^\/[A-Za-z]:\//.test(p)) p = p.slice(1);
    return p;
  } catch { return ''; }
}
const trustedPage = !!internalHtml && normPath(currentFsPath()) === normPath(internalHtml);

// Список событий, которые main может отправлять в рендерер (синхронно с ipc-channels.json).
const EVENTS = new Set([
  'adblock:blocked', 'adblock:status', 'bookmarks:changed', 'citations:changed', 'clipboard:cleared',
  'command', 'downloads:open-epub', 'downloads:update', 'notes:changed', 'open-new-tab', 'perm:log',
  'power:source', 'qsdec:add-citation', 'profile:changed', 'settings:changed', 'toast',
  'v13:ai-command', 'v13:link-check-progress', 'v13:ollama:progress', 'v13:update-available',
  'v13:update-progress', 'wc-audio', 'localai:stream', 'vault:locked',
]);

const denied = () => Promise.reject(new Error('Операция IPC недоступна'));

function redactSecrets(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return value;
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, depth + 1));
  const out = {};
  for (const k of Object.keys(value)) {
    if (k === 'vtApiKey') {
      out.hasVtApiKey = !!(value[k] || value.hasVtApiKey);
      out.vtApiKey = '';
    } else if (k === 'hasVtApiKey') out.hasVtApiKey = !!value[k];
    else out[k] = redactSecrets(value[k], depth + 1);
  }
  return out;
}

function invoke(channel, ...args) {
  if (!trustedPage || typeof channel !== 'string' || !channel || channel.length > 160) return denied();
  try { return ipcRenderer.invoke(channel, ...args).then((r) => redactSecrets(r)); } catch { return denied(); }
}

function send(channel, ...args) {
  if (!trustedPage || typeof channel !== 'string' || !channel || channel.length > 160) return;
  try { ipcRenderer.send(channel, ...args); } catch {}
}

function on(channel, listener) {
  if (!trustedPage || typeof channel !== 'string' || !EVENTS.has(channel) || typeof listener !== 'function') return () => {};
  const wrapped = (_event, ...args) => { try { listener(...args.map((a) => redactSecrets(a))); } catch {} };
  try {
    ipcRenderer.on(channel, wrapped);
    return () => { try { ipcRenderer.removeListener(channel, wrapped); } catch {} };
  } catch { return () => {}; }
}

if (trustedPage) {
  contextBridge.exposeInMainWorld('qsdec', {
    env: {
      isPrivate,
      partition,
      platform,
      skipEula,
      webviewPreloadUrl,
    },
    invoke,
    send,
    on,
    setHostZoom: (factor) => {
      try { webFrame.setZoomFactor(Number(factor) || 1); } catch {}
    },
  });
}
