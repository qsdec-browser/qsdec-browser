'use strict';
// QSDEC Browser S-04: SSRF-защита и безопасные HTTP(S)-запросы из main process.
const http = require('http');
const https = require('https');
const dns = require('dns').promises;
const net = require('net');

const MAX_URL = 2048;
const DEFAULT_TIMEOUT = 15000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;

function parseIpv4(ip) {
  const parts = String(ip).split('.').map((x) => Number(x));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}
function ipv4Blocked(ip) {
  const p = parseIpv4(ip); if (!p) return true;
  const [a, b, c] = p;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}
function ipv6Bytes(ip) {
  let s = String(ip).toLowerCase();
  const zone = s.indexOf('%'); if (zone >= 0) s = s.slice(0, zone);
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  if (s.includes('.')) {
    const lastColon = s.lastIndexOf(':');
    const v4 = parseIpv4(s.slice(lastColon + 1));
    if (!v4) return null;
    s = s.slice(0, lastColon + 1) + ((v4[0] << 8 | v4[1]).toString(16)) + ':' + ((v4[2] << 8 | v4[3]).toString(16));
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const a = halves[0] ? halves[0].split(':').filter((x) => x !== '') : [];
  const b = halves.length === 2 && halves[1] ? halves[1].split(':').filter((x) => x !== '') : [];
  if (halves.length === 1 && a.length !== 8) return null;
  if (a.length + b.length > 8) return null;
  const groups = [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
  if (groups.length !== 8) return null;
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    if (!/^[0-9a-f]{1,4}$/.test(groups[i])) return null;
    const n = parseInt(groups[i], 16); bytes[i * 2] = n >> 8; bytes[i * 2 + 1] = n & 0xff;
  }
  return bytes;
}
function ipv6Blocked(ip) {
  const b = ipv6Bytes(ip); if (!b) return true;
  let zero10 = true; for (let i = 0; i < 10; i++) if (b[i] !== 0) zero10 = false;
  // ::, ::1, IPv4-mapped ::ffff:a.b.c.d, IPv4-compatible ::a.b.c.d
  if (zero10 && b[10] === 0 && b[11] === 0) {
    if (b[12] === 0 && b[13] === 0 && b[14] === 0 && (b[15] === 0 || b[15] === 1)) return true;
    return ipv4Blocked(`${b[12]}.${b[13]}.${b[14]}.${b[15]}`);
  }
  if (zero10 && b[10] === 0xff && b[11] === 0xff) return ipv4Blocked(`${b[12]}.${b[13]}.${b[14]}.${b[15]}`);
  if ((b[0] & 0xfe) === 0xfc) return true; // fc00::/7 ULA
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true; // fe80::/10 link-local
  if (b[0] === 0xff) return true; // multicast
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true; // documentation
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return true; // NAT64
  if (b[0] === 0x01 && b[1] === 0x00 && b[2] === 0 && b[3] === 0 && b[4] === 0 && b[5] === 0 && b[6] === 0 && b[7] === 0) return true; // discard
  return false;
}
function isBlockedIp(ip) {
  const family = net.isIP(String(ip || ''));
  if (family === 4) return ipv4Blocked(ip);
  if (family === 6) return ipv6Blocked(ip);
  return true;
}
function isLoopbackHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}
function isPrivateLanIp(ip) {
  if (net.isIP(String(ip || '')) !== 4) return false;
  const p = parseIpv4(ip); if (!p) return false;
  const [a, b] = p;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

async function validateUrl(raw, opts = {}) {
  if (typeof raw !== 'string') return { ok: false, error: 'URL должен быть строкой' };
  const s = raw.trim();
  if (!s || s.length > MAX_URL) return { ok: false, error: 'Некорректная длина URL' };
  if (/[\x00-\x1f\x7f]/.test(s)) return { ok: false, error: 'Управляющие символы в URL' };
  let u;
  try { u = new URL(s); } catch { return { ok: false, error: 'Некорректный URL' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'Разрешены только HTTP/HTTPS URL' };
  if (u.username || u.password) return { ok: false, error: 'URL с логином и паролем запрещён' };
  if (!u.hostname) return { ok: false, error: 'URL без хоста' };
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const origin = u.origin;
  const allowOrigins = Array.isArray(opts.allowOrigins) ? opts.allowOrigins.map((x) => String(x).toLowerCase()) : [];
  const testOriginAllowed = allowOrigins.includes(origin.toLowerCase());
  if (opts.requireHttps && u.protocol !== 'https:') {
    if (!(opts.allowLocalHttp && isLoopbackHost(host))) return { ok: false, error: 'Требуется HTTPS' };
  }
  const allowLoopback = opts.allowLoopback === true;
  const allowLan = opts.allowLan === true;
  const lanOnly = allowLan && !allowLoopback;
  const ipAllowed = (addr) => {
    if (allowLoopback && isLoopbackHost(addr)) return true;
    if (lanOnly) return isPrivateLanIp(addr);
    return !isBlockedIp(addr);
  };
  const localHost = isLoopbackHost(host);
  if (localHost && !allowLoopback && !testOriginAllowed) return { ok: false, error: 'Локальные адреса и localhost запрещены' };
  if (testOriginAllowed) {
    // Тестовый origin разрешён только для контролируемого локального тестового сервера.
    const port = u.port || (u.protocol === 'https:' ? '443' : '80');
    return { ok: true, url: u.toString(), hostname: host, port, family: net.isIP(host) || 4, address: host, origin: u.origin, testOrigin: true };
  }
  const literalFamily = net.isIP(host);
  let addrs;
  if (literalFamily) {
    if (!ipAllowed(host)) return { ok: false, error: lanOnly ? 'Разрешены только частные адреса локальной сети' : 'Внутренние и служебные адреса запрещены' };
    addrs = [{ address: host, family: literalFamily }];
  } else {
    if (lanOnly) return { ok: false, error: 'LocalSync требует прямой IP-адрес локальной сети' };
    let resolved;
    try { resolved = await dns.lookup(host, { all: true, verbatim: true }); } catch { return { ok: false, error: 'DNS-ошибка' }; }
    if (!Array.isArray(resolved) || !resolved.length) return { ok: false, error: 'DNS не вернул адреса' };
    if (resolved.some((r) => !ipAllowed(r.address))) return { ok: false, error: 'Адрес назначения запрещён (внутренняя сеть или служебный диапазон)' };
    addrs = resolved;
  }
  const first = addrs[0];
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  return { ok: true, url: u.toString(), hostname: host, port, family: first.family, address: first.address, origin: u.origin };
}

// S-04: при cross-origin redirect удаляем возможные секретные заголовки, чтобы не утекли токены/ключи/cookies.
const SENSITIVE_HEADER_RE = /(^|[-_])(authorization|cookie|proxy-authorization|token|secret|api[-_]?key|apikey|session|password|auth)([-_]|$)/i;
function sanitizeHeadersForRedirect(headers, fromOrigin, toOrigin) {
  const out = Object.assign({}, headers || {});
  if (String(fromOrigin).toLowerCase() === String(toOrigin).toLowerCase()) return out;
  for (const k of Object.keys(out)) {
    if (SENSITIVE_HEADER_RE.test(k)) delete out[k];
  }
  return out;
}

function requestOnce(v, opts) {
  const u = new URL(v.url);
  const lib = u.protocol === 'https:' ? https : http;
  const method = String(opts.method || 'GET').toUpperCase();
  const headers = Object.assign({ 'User-Agent': 'QSDECBrowser/1.4', Accept: '*/*' }, opts.headers || {});
  let bodyBuf = null;
  if (opts.body !== undefined && opts.body !== null) {
    bodyBuf = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(String(opts.body), 'utf8');
    if (!headers['Content-Length'] && !headers['content-length']) headers['Content-Length'] = bodyBuf.length;
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    let onAbort = null;
    const cleanup = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      if (onAbort && opts.signal && typeof opts.signal.removeEventListener === 'function') {
        try { opts.signal.removeEventListener('abort', onAbort); } catch {}
      }
      onAbort = null;
    };
    const done = (fn, val) => { if (!settled) { settled = true; cleanup(); fn(val); } };
    if (opts.signal && opts.signal.aborted) { reject(new Error('Запрос отменён')); return; }
    const reqOpts = {
      protocol: u.protocol, hostname: u.hostname, port: v.port, path: u.pathname + u.search,
      method, headers, agent: false,
      lookup: (hostname, lookupOpts, cb) => {
        if (lookupOpts && lookupOpts.all) cb(null, [{ address: v.address, family: v.family }]);
        else cb(null, v.address, v.family);
      },
    };
    const req = lib.request(reqOpts, (res) => {
      const status = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
        res.resume();
        done(resolve, { redirect: true, status, location: res.headers.location, headers: res.headers });
        return;
      }
      if (opts.discardBody === true) {
        res.resume();
        res.on('end', () => done(resolve, { status, headers: res.headers, body: Buffer.alloc(0), url: v.url }));
        res.on('error', (e) => done(reject, e));
        return;
      }
      const cl = Number(res.headers['content-length'] || 0);
      if (cl && cl > v.maxBytes) { res.destroy(); done(reject, new Error('Ответ слишком большой')); return; }
      const chunks = []; let total = 0;
      res.on('data', (c) => {
        total += c.length;
        if (total > v.maxBytes) { res.destroy(); done(reject, new Error('Ответ слишком большой')); return; }
        chunks.push(c);
      });
      res.on('end', () => done(resolve, { status, headers: res.headers, body: Buffer.concat(chunks), url: v.url }));
      res.on('error', (e) => done(reject, e));
    });
    if (opts.signal && typeof opts.signal.addEventListener === 'function') {
      onAbort = () => { try { req.destroy(new Error('Запрос отменён')); } catch {} };
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }
    const timeoutMs = Number(opts.timeoutMs) || DEFAULT_TIMEOUT;
    req.setTimeout(timeoutMs, () => { req.destroy(new Error('Тайм-аут запроса')); });
    req.on('error', (e) => done(reject, new Error(String((e && e.message) || e))));
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

async function safeRequest(rawUrl, opts = {}) {
  const maxRedirects = Number.isFinite(Number(opts.maxRedirects)) ? Math.max(0, Number(opts.maxRedirects)) : DEFAULT_MAX_REDIRECTS;
  const maxBytes = Math.max(1, Number(opts.maxBytes) || DEFAULT_MAX_BYTES);
  let current = rawUrl;
  let method = String(opts.method || 'GET').toUpperCase();
  let body = opts.body;
  let headers = Object.assign({}, opts.headers || {});
  const chain = [];
  for (let i = 0; i <= maxRedirects; i++) {
    if (opts.signal && opts.signal.aborted) return { ok: false, canceled: true, error: 'Запрос отменён' };
    const v = await validateUrl(current, opts);
    if (!v.ok) return { ok: false, error: v.error };
    v.maxBytes = maxBytes;
    chain.push(v.url);
    let r;
    try { r = await requestOnce(v, { method, headers, body, timeoutMs: opts.timeoutMs, discardBody: opts.discardBody === true, signal: opts.signal }); }
    catch (e) { if (opts.signal && opts.signal.aborted) return { ok: false, canceled: true, error: 'Запрос отменён' }; return { ok: false, error: String((e && e.message) || e) }; }
    if (r.redirect) {
      if (i === maxRedirects) return { ok: false, error: 'Слишком много перенаправлений' };
      let next;
      try { next = new URL(r.location, v.url).toString(); } catch { return { ok: false, error: 'Некорректный адрес перенаправления' }; }
      const nextV = await validateUrl(next, opts);
      if (!nextV.ok) return { ok: false, error: 'Перенаправление запрещено: ' + nextV.error };
      headers = sanitizeHeadersForRedirect(headers, v.origin, nextV.origin);
      if (r.status === 303 || ((r.status === 301 || r.status === 302) && method === 'POST')) { method = 'GET'; body = undefined; }
      current = next;
      continue;
    }
    const ok = r.status >= 200 && r.status < 300;
    return {
      ok, status: r.status, headers: r.headers, body: r.body, url: r.url, redirects: i, chain,
      arrayBuffer: async () => r.body,
      text: () => r.body.toString('utf8'),
      json: () => JSON.parse(r.body.toString('utf8')),
    };
  }
  return { ok: false, error: 'Слишком много перенаправлений' };
}

function validateUrlSync(raw, opts = {}) {
  if (typeof raw !== 'string') return { ok: false, error: 'URL должен быть строкой' };
  const s = raw.trim();
  if (!s || s.length > MAX_URL || /[\x00-\x1f\x7f]/.test(s)) return { ok: false, error: 'Некорректный URL' };
  let u; try { u = new URL(s); } catch { return { ok: false, error: 'Некорректный URL' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'Разрешены только HTTP/HTTPS URL' };
  if (u.username || u.password) return { ok: false, error: 'URL с логином и паролем запрещён' };
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return { ok: false, error: 'URL без хоста' };
  const local = isLoopbackHost(host);
  if (opts.requireHttps && u.protocol !== 'https:' && !(opts.allowLocalHttp && local)) return { ok: false, error: 'Требуется HTTPS' };
  const allowLan = opts.allowLan === true && opts.allowLoopback !== true;
  if (local) {
    if (opts.allowLoopback !== true) return { ok: false, error: 'Локальные адреса и localhost запрещены' };
  } else {
    const fam = net.isIP(host);
    if (allowLan) {
      if (!fam || !isPrivateLanIp(host)) return { ok: false, error: 'Разрешены только частные адреса локальной сети' };
    } else if (fam && isBlockedIp(host)) return { ok: false, error: 'Внутренние и служебные адреса запрещены' };
  }
  return { ok: true, url: u.toString(), origin: u.origin, hostname: host, local, endpoint: s.replace(/\/+$/, '') };
}

function requestStreamOnce(v, opts) {
  const u = new URL(v.url);
  const lib = u.protocol === 'https:' ? https : http;
  const method = String(opts.method || 'GET').toUpperCase();
  const headers = Object.assign({ 'User-Agent': 'QSDECBrowser/1.4', Accept: '*/*' }, opts.headers || {});
  let bodyBuf = null;
  if (opts.body !== undefined && opts.body !== null) {
    bodyBuf = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(String(opts.body), 'utf8');
    if (!headers['Content-Length'] && !headers['content-length']) headers['Content-Length'] = bodyBuf.length;
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => { if (!settled) { settled = true; fn(val); } };
    if (opts.signal && opts.signal.aborted) { reject(new Error('Запрос отменён')); return; }
    const req = lib.request({
      protocol: u.protocol, hostname: u.hostname, port: v.port, path: u.pathname + u.search,
      method, headers, agent: false,
      lookup: (hostname, lookupOpts, cb) => { if (lookupOpts && lookupOpts.all) cb(null, [{ address: v.address, family: v.family }]); else cb(null, v.address, v.family); },
    }, (res) => { finish(resolve, { status: res.statusCode || 0, headers: res.headers, stream: res }); });
    if (opts.signal && typeof opts.signal.addEventListener === 'function') {
      const onAbort = () => { try { req.destroy(new Error('Запрос отменён')); } catch {} };
      opts.signal.addEventListener('abort', onAbort, { once: true });
      req.on('close', () => { try { opts.signal.removeEventListener('abort', onAbort); } catch {} });
    }
    req.setTimeout(Number(opts.timeoutMs) || DEFAULT_TIMEOUT, () => req.destroy(new Error('Тайм-аут запроса')));
    req.on('error', (e) => finish(reject, new Error(String((e && e.message) || e))));
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

async function safeRequestStream(rawUrl, opts = {}) {
  const maxRedirects = Number.isFinite(Number(opts.maxRedirects)) ? Math.max(0, Number(opts.maxRedirects)) : DEFAULT_MAX_REDIRECTS;
  let current = rawUrl;
  let headers = Object.assign({}, opts.headers || {});
  for (let i = 0; i <= maxRedirects; i++) {
    if (opts.signal && opts.signal.aborted) return { ok: false, canceled: true, error: 'Запрос отменён' };
    const v = await validateUrl(current, opts);
    if (!v.ok) return { ok: false, error: v.error };
    let r;
    try { r = await requestStreamOnce(v, Object.assign({}, opts, { headers, signal: opts.signal })); }
    catch (e) { if (opts.signal && opts.signal.aborted) return { ok: false, canceled: true, error: 'Запрос отменён' }; return { ok: false, error: String((e && e.message) || e) }; }
    if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) {
      try { r.stream.resume(); } catch {}
      if (i === maxRedirects) return { ok: false, error: 'Слишком много перенаправлений' };
      let next; try { next = new URL(r.headers.location, v.url).toString(); } catch { return { ok: false, error: 'Некорректный адрес перенаправления' }; }
      const nv = await validateUrl(next, opts);
      if (!nv.ok) return { ok: false, error: 'Перенаправление запрещено: ' + nv.error };
      headers = sanitizeHeadersForRedirect(headers, v.origin, nv.origin);
      current = next; continue;
    }
    return { ok: true, status: r.status, headers: r.headers, stream: r.stream, url: v.url, redirects: i };
  }
  return { ok: false, error: 'Слишком много перенаправлений' };
}

module.exports = { validateUrl, validateUrlSync, safeRequest, safeRequestStream, isBlockedIp, ipv4Blocked, ipv6Blocked, isLoopbackHost, isPrivateLanIp };
