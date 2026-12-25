'use strict';
const fs = require('fs');
const path = require('path');
const { ipcMain, net } = require('electron');
const safeNet = require('./safe-net');
let ElectronBlocker = null;
let fromElectronDetails = null;
function loadAdblockLib() {
  if (ElectronBlocker) return;
  const lib = require('@ghostery/adblocker-electron');
  ElectronBlocker = lib.ElectronBlocker;
  fromElectronDetails = lib.fromElectronDetails;
}
const PRELOAD_PATH = require.resolve('@ghostery/adblocker-electron-preload');

let tldts = null;
try {
  tldts = require('tldts-experimental');
} catch {
  tldts = null;
}

const BUNDLED_DIR = path.join(__dirname, '..', '..', 'assets', 'filters');

const SOURCES = [
  { key: 'easylist', title: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt', bundled: 'easylist.txt' },
  { key: 'easyprivacy', title: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt', bundled: 'easyprivacy.txt' },
  {
    key: 'ruadlist',
    title: 'RU AdList',
    url: 'https://raw.githubusercontent.com/easylist/ruadlist/master/advblock.txt',
    includeBase: 'https://raw.githubusercontent.com/easylist/ruadlist/master/',
    bundled: 'ruadlist.txt',
  },
  {
    key: 'cookiemonster',
    title: 'EasyList Cookie',
    url: 'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt',
    bundled: 'cookiemonster.txt',
  },
];

let profileDir = '';
let store = null;
let blocker = null;
let meta = { lastUpdate: 0, lists: [] };
let updating = false;
let updateError = null;
let sessionBlocked = 0;
let blockedCb = () => {};
let statusCb = () => {};
let mainCb = null;
let handlersRegistered = false;
const attachedSessions = new Set();
const topHosts = new Map();
const thirdPartyByWc = new Map();
const blockedBySite = new Map();
const TRACKER_HOST_RE = /(^|\.)(doubleclick\.net|googlesyndication\.com|google-analytics\.com|googletagmanager\.com|googleadservices\.com|facebook\.net|scorecardresearch\.com|hotjar\.com|adsrvr\.org|adnxs\.com|criteo\.com|criteo\.net|taboola\.com|outbrain\.com|amplitude\.com|mixpanel\.com|quantserve\.com|mc\.yandex\.ru|metrika\.yandex\.ru|top-fwz1\.mail\.ru|adfox\.ru|adriver\.ru|smartadserver\.com|yieldmo\.com|bidswitch\.net|casalemedia\.com|rubiconproject\.com|pubmatic\.com|openx\.net|teads\.tv|zemanta\.com)$/i;

function classifyBlock(details) {
  if (details && details.custom) return { category: 'Свои фильтры', threat: 'Пользовательское правило' };
  return { category: 'Не классифицировано', threat: 'Не определён' };
}
function filterRuleInfo(resp) {
  try {
    const f = resp && (resp.filter || resp.exception);
    if (!f) return {};
    let rule = '';
    try { if (typeof f.rawLine === 'string' && f.rawLine) rule = f.rawLine; } catch {}
    if (!rule && typeof f.toString === 'function') { try { rule = f.toString(); } catch {} }
    let filterId = '';
    try { if (typeof f.getId === 'function') filterId = String(f.getId()); } catch {}
    const out = {};
    if (rule && rule !== '[object Object]') out.rule = String(rule).slice(0, 500);
    if (filterId) out.filterId = filterId.slice(0, 40);
    return out;
  } catch { return {}; }
}
function customHit(details) {
  const text = store && store.settings && store.settings.adblock ? store.settings.adblock.customFilters : '';
  if (!text) return false;
  const url = details.url || '';
  const host = hostOf(url);
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '!' || line[0] === '[' || line.startsWith('@@') || line.includes('##') || line.includes('#@#') || line.includes('#?#')) continue;
    if (line.startsWith('||')) {
      const d = line.slice(2).split(/[\^\/$|]/)[0].toLowerCase().replace(/^\*\./, '');
      if (d && host && (host === d || host.endsWith('.' + d))) return line;
      continue;
    }
    if (line.length > 2 && line[0] === '/' && line.lastIndexOf('/') > 0) {
      try { const end = line.lastIndexOf('/'); if (new RegExp(line.slice(1, end)).test(url)) return line; } catch {}
      continue;
    }
    const pat = line.replace(/^\|/, '').replace(/\|$/, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\^/g, '(?:[^a-zA-Z0-9_.%-]|$)');
    try { if (new RegExp(pat).test(url)) return line; } catch {}
  }
  return false;
}

function getReport() {
  return Array.from(blockedBySite.entries()).map(([host, blocked]) => ({ host, blocked })).sort((a, b) => b.blocked - a.blocked);
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function setTopUrl(wcId, url) {
  const h = hostOf(url);
  if (h) topHosts.set(wcId, h);
  else topHosts.delete(wcId);
  thirdPartyByWc.delete(wcId);
}

function clearTop(wcId) {
  topHosts.delete(wcId);
  thirdPartyByWc.delete(wcId);
}

function getThirdParty(wcId) {
  const set = thirdPartyByWc.get(wcId);
  return set ? Array.from(set) : [];
}

function sameSite(a, b) {
  if (!a || !b) return false;
  a = String(a).toLowerCase();
  b = String(b).toLowerCase();
  if (a === b) return true;
  if (tldts) {
    try {
      const da = tldts.getDomain(a);
      const db = tldts.getDomain(b);
      if (da && db) return da === db;
    } catch {}
  }
  const pa = a.split('.');
  const pb = b.split('.');
  return pa.slice(-2).join('.') === pb.slice(-2).join('.');
}

function isThirdParty(url, topHost) {
  const h = hostOf(url);
  return !!(h && topHost && !sameSite(h, topHost));
}

function isException(host) {
  if (!host || !store) return false;
  const list = store.settings.adblock.exceptions || [];
  const h = host.toLowerCase();
  return list.some((ex) => h === ex || h.endsWith('.' + ex));
}

function isActive() {
  return !!(store && blocker && store.settings.adblock.enabled);
}

function registerIpcHandlers() {
  if (handlersRegistered) return;
  handlersRegistered = true;
  ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', async (event, url, msg) => {
    if (!isActive()) return;
    try {
      const host = topHosts.get(event.sender.id);
      if (host && isException(host)) return;
      return await blocker.onInjectCosmeticFilters(event, url, msg);
    } catch (e) {
      console.error('cosmetic inject failed', e);
    }
  });
  ipcMain.handle('@ghostery/adblocker/is-mutation-observer-enabled', async () => isActive());
}

function emitStatus() {
  try {
    statusCb(getStatus());
  } catch {}
}

function getStatus() {
  return {
    ready: !!blocker,
    enabled: !!(store && store.settings.adblock.enabled),
    lastUpdate: meta.lastUpdate || 0,
    lists: meta.lists || [],
    updating,
    error: updateError,
    sessionBlocked,
  };
}

function attachSession(ses) {
  if (!ses || attachedSessions.has(ses)) return;
  attachedSessions.add(ses);
  try {
    ses.registerPreloadScript({ type: 'frame', filePath: PRELOAD_PATH });
  } catch (e) {
    console.error('adblock preload register failed', e);
  }

  ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    try { if (!blocker && store && store.settings && store.settings.adblock && store.settings.adblock.enabled) ensureEngine(); } catch {}
    const st0 = store && store.settings;
    if (st0 && st0.privacy && st0.privacy.blockTrackers) {
      try {
        const reqHost = hostOf(details.url);
        const top0 = topHosts.get(details.webContentsId);
        if (reqHost && TRACKER_HOST_RE.test(reqHost) && (!top0 || !sameSite(reqHost, top0))) {
          const site = top0 || reqHost || 'unknown';
          blockedBySite.set(site, (blockedBySite.get(site) || 0) + 1);
          sessionBlocked++;
          return callback({ cancel: true });
        }
      } catch {}
    }
    if (!isActive()) return callback({});
    const host = topHosts.get(details.webContentsId);
    if (host && isException(host)) return callback({});
    const customRule = customHit(details);
    if (customRule) {
      const site = host || hostOf(details.url) || 'unknown';
      blockedBySite.set(site, (blockedBySite.get(site) || 0) + 1);
      sessionBlocked++;
      try { blockedCb(Object.assign({}, details, classifyBlock({ custom: true }), { custom: true, rule: String(customRule).slice(0, 500) }), { cancel: true, custom: true }); } catch {}
      return callback({ cancel: true });
    }
    try {
      const request = fromElectronDetails(details);
      if (blocker.config && blocker.config.guessRequestTypeFromUrl === true && request.type === 'other' && typeof request.guessTypeOfRequest === 'function') request.guessTypeOfRequest();
      if (typeof request.isMainFrame === 'function' && request.isMainFrame()) return callback({});
      const resp = blocker.match(request) || {};
      const out = resp.redirect ? { redirectURL: resp.redirect.dataUrl } : (resp.match ? { cancel: true } : {});
      if (out.cancel || out.redirectURL) {
        sessionBlocked++;
        const site = topHosts.get(details.webContentsId) || hostOf(details.url) || 'unknown';
        blockedBySite.set(site, (blockedBySite.get(site) || 0) + 1);
        try {
          blockedCb(Object.assign({}, details, classifyBlock(details), filterRuleInfo(resp)), out);
        } catch {}
      }
      callback(out);
    } catch (e) {
      callback({});
    }
  });

  ses.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, (details, callback) => {
    if (!store) return callback({});
    const top = topHosts.get(details.webContentsId);
    if (top) {
      const reqHost = hostOf(details.url);
      if (reqHost && !sameSite(reqHost, top)) {
        let set = thirdPartyByWc.get(details.webContentsId);
        if (!set) { set = new Set(); thirdPartyByWc.set(details.webContentsId, set); }
        if (set.size < 80) set.add(reqHost);
      }
    }
    const s = store.settings;
    const headers = details.requestHeaders || {};
    let changed = false;
    if (s.privacy.sendDNT && headers.DNT !== '1') {
      headers.DNT = '1';
      changed = true;
    }
    if (s.privacy.sendGpc !== false && headers['Sec-GPC'] !== '1') {
      headers['Sec-GPC'] = '1';
      changed = true;
    }
    if (s.privacy.blockThirdPartyCookies) {
      const top = topHosts.get(details.webContentsId);
      if (top && isThirdParty(details.url, top)) {
        for (const k of Object.keys(headers)) {
          if (k.toLowerCase() === 'cookie') {
            delete headers[k];
            changed = true;
          }
        }
      }
    }
    callback(changed ? { requestHeaders: headers } : {});
  });

  ses.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (details, callback) => {
    if (!store) return callback({});
    const top = topHosts.get(details.webContentsId);
    const block3p = store.settings.privacy.blockThirdPartyCookies && top && isThirdParty(details.url, top);
    const finish = (res) => {
      const out = res ? { ...res } : {};
      if (block3p) {
        const headers = { ...(out.responseHeaders || details.responseHeaders || {}) };
        for (const k of Object.keys(headers)) {
          if (k.toLowerCase() === 'set-cookie') delete headers[k];
        }
        out.responseHeaders = headers;
      }
      callback(out);
    };
    if (isActive() && !(top && isException(top))) {
      try {
        blocker.onHeadersReceived(details, finish);
      } catch {
        finish({});
      }
    } else {
      finish({});
    }
  });
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function cachePath() {
  return path.join(profileDir, 'adblock-engine.bin');
}

function metaPath() {
  return path.join(profileDir, 'adblock-meta.json');
}

function saveMeta() {
  try {
    fs.writeFileSync(metaPath(), JSON.stringify(meta), 'utf8');
  } catch (e) {
    console.error('save adblock meta failed', e);
  }
}

function buildCombinedFromBundled() {
  const parts = [];
  const lists = [];
  for (const src of SOURCES) {
    const file = path.join(BUNDLED_DIR, src.bundled);
    if (fs.existsSync(file)) {
      const text = fs.readFileSync(file, 'utf8');
      parts.push(text);
      lists.push({ key: src.key, title: src.title, ok: true, bytes: text.length });
    } else {
      lists.push({ key: src.key, title: src.title, ok: false, error: 'нет файла', bytes: 0 });
    }
  }
  return { text: parts.join('\n'), lists };
}

function parseEngine(text) {
  loadAdblockLib();
  return ElectronBlocker.parse(text, { loadCosmeticFilters: true, loadNetworkFilters: true });
}

function saveEngineCache() {
  if (!blocker) return;
  try {
    const data = blocker.serialize();
    fs.writeFileSync(cachePath(), Buffer.from(data));
  } catch (e) {
    console.error('serialize failed', e);
  }
}

function ensureEngine() {
  if (blocker) return true;
  try {
    if (!store || !profileDir) return false;
    loadAdblockLib();
    if (fs.existsSync(cachePath())) {
      try {
        blocker = ElectronBlocker.deserialize(new Uint8Array(fs.readFileSync(cachePath())));
      } catch (e) {
        console.error('adblock cache load failed', e);
        blocker = null;
      }
    }
    if (!blocker) {
      const built = buildCombinedFromBundled();
      if (built.text.trim()) {
        blocker = parseEngine(built.text);
        meta = { lastUpdate: Date.now(), lists: built.lists };
        saveEngineCache();
        saveMeta();
      }
    }
    if (meta.lastUpdate && !meta.lists.length) {
      try {
        const bm = readJson(path.join(BUNDLED_DIR, 'meta.json'));
        if (bm && Array.isArray(bm.lists)) meta.lists = bm.lists;
      } catch {}
    }
    emitStatus();
    return !!blocker;
  } catch (e) {
    console.error('adblock engine load failed', e);
    emitStatus();
    return false;
  }
}

function init(opts) {
  profileDir = opts.profileDir;
  store = opts.store;
  blockedCb = opts.onBlocked || blockedCb;
  statusCb = opts.onStatus || statusCb;
  registerIpcHandlers();
  meta = readJson(metaPath()) || { lastUpdate: 0, lists: [] };
  if (meta.lastUpdate && !meta.lists.length) {
    try {
      const bm = readJson(path.join(BUNDLED_DIR, 'meta.json'));
      if (bm && Array.isArray(bm.lists)) meta.lists = bm.lists;
    } catch {}
  }
  // Движок и библиотека блокировщика загружаются лениво при первом сетевом запросе.
  emitStatus();
}

async function fetchText(url) {
  const r = await safeNet.safeRequest(String(url || ''), {
    requireHttps: true, headers: { 'User-Agent': 'QSDECBrowser/1.5.0' },
    maxBytes: 16 * 1024 * 1024, timeoutMs: 45000, maxRedirects: 5,
  });
  if (!r.ok) throw new Error(r.status ? ('HTTP ' + r.status) : (r.error || 'Ошибка загрузки списка'));
  return r.text();
}

async function resolveIncludes(text, base, depth, seen) {
  if (depth > 3) return text;
  const lines = String(text).split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const m = line.match(/^%include\s+(.+?)%\s*$/);
    if (!m) {
      out.push(line);
      continue;
    }
    const rel = m[1].trim();
    if (seen.has(rel)) continue;
    seen.add(rel);
    try {
      const sub = await fetchText(new URL(rel, base).href);
      out.push(await resolveIncludes(sub, base, depth + 1, seen));
    } catch (e) {
      console.warn('filter include failed', rel, e.message);
    }
  }
  return out.join('\n');
}

async function updateNow() {
  if (updating) return { ok: false, error: 'busy' };
  if (!store) return { ok: false, error: 'not ready' };
  updating = true;
  updateError = null;
  emitStatus();
  try {
    const cacheDir = path.join(profileDir, 'filters-cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    const parts = [];
    const lists = [];
    for (const src of SOURCES) {
      let text = null;
      let error = null;
      try {
        const raw = await fetchText(src.url);
        text = src.includeBase ? await resolveIncludes(raw, src.includeBase, 0, new Set()) : raw;
        fs.writeFileSync(path.join(cacheDir, src.key + '.txt'), text, 'utf8');
      } catch (e) {
        error = e.message || String(e);
      }
      if (!text) {
        const cached = path.join(cacheDir, src.key + '.txt');
        const bundled = path.join(BUNDLED_DIR, src.bundled);
        if (fs.existsSync(cached)) text = fs.readFileSync(cached, 'utf8');
        else if (fs.existsSync(bundled)) text = fs.readFileSync(bundled, 'utf8');
      }
      if (text) {
        parts.push(text);
        lists.push({ key: src.key, title: src.title, ok: !error, error: error || null, bytes: text.length });
      } else {
        lists.push({ key: src.key, title: src.title, ok: false, error: error || 'no data', bytes: 0 });
      }
    }
    if (!parts.length) throw new Error('Нет доступных списков фильтров');
    const engine = parseEngine(parts.join('\n'));
    blocker = engine;
    meta = { lastUpdate: Date.now(), lists };
    saveEngineCache();
    saveMeta();
    return { ok: true, lastUpdate: meta.lastUpdate, lists, partial: lists.filter((l) => !l.ok).map((l) => l.title) };
  } catch (e) {
    updateError = e.message || String(e);
    return { ok: false, error: updateError };
  } finally {
    updating = false;
    emitStatus();
  }
}

function kickAutoUpdate() {
  if (!store) return;
  if (!store.settings.adblock.enabled) return;
  if (store.settings.adblock.autoUpdate !== true) return;
  if (updating) return;
  const age = Date.now() - (meta.lastUpdate || 0);
  if (age > 24 * 3600 * 1000 && net) {
    updateNow().then((res) => {
      if (res && res.ok) {
        mainCb && mainCb();
      }
    });
  }
}

module.exports = {
  init,
  attachSession,
  setTopUrl,
  clearTop,
  getStatus,
  ensureEngine,
  updateNow,
  kickAutoUpdate,
  isException,
  getThirdParty,
  getReport,
  setMainCallback(fn) {
    mainCb = fn;
  },
};
