'use strict';
// QSDEC Browser 1.5.0 — SEC-03: криптографическая аутентификация LocalSync (pairing + HMAC).
const crypto = require('crypto');

const HEADER_CODE = 'x-qsdec-code';
const HEADER_TS = 'x-qsdec-timestamp';
const HEADER_NONCE = 'x-qsdec-nonce';
const HEADER_SIG = 'x-qsdec-signature';
const PAIRING_CONTEXT = 'qsdec-localsync-v1:';
const MAX_SKEW_SEC = 300;

function derivePairingKey(pairingCode, origin) {
  const code = String(pairingCode || '').trim();
  if (code.length < 6) throw new Error('Код сопряжения слишком короткий (минимум 6 символов)');
  const salt = Buffer.from(PAIRING_CONTEXT + String(origin || '').toLowerCase(), 'utf8');
  return crypto.scryptSync(code, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

function newNonce() { return crypto.randomBytes(16).toString('hex'); }
function nowSec() { return Math.floor(Date.now() / 1000); }

function canonical(method, pathWithQuery, timestamp, nonce, bodyBuf) {
  const bodyHash = crypto.createHash('sha256').update(bodyBuf || Buffer.alloc(0)).digest('hex');
  return [String(method || 'GET').toUpperCase(), String(pathWithQuery || '/'), String(timestamp), String(nonce), bodyHash].join('\n');
}

function signRequest(key, method, pathWithQuery, timestamp, nonce, bodyBuf) {
  return crypto.createHmac('sha256', key).update(canonical(method, pathWithQuery, timestamp, nonce, bodyBuf)).digest('hex');
}

function timingSafeEqualHex(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  if (x.length !== y.length || x.length === 0) return false;
  try { return crypto.timingSafeEqual(x, y); } catch { return false; }
}

function verifySignature(key, method, pathWithQuery, timestamp, nonce, bodyBuf, signature) {
  if (!signature || !/^[0-9a-f]{64}$/i.test(String(signature))) return false;
  const expected = signRequest(key, method, pathWithQuery, timestamp, nonce, bodyBuf);
  return timingSafeEqualHex(expected, signature);
}

function isFreshTimestamp(timestamp, now) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const n = Number.isFinite(now) ? now : nowSec();
  return Math.abs(n - ts) <= MAX_SKEW_SEC;
}

function fingerprint(key) {
  const fp = crypto.createHmac('sha256', key).update('qsdec-localsync-fingerprint').digest('hex').slice(0, 16).toUpperCase();
  return fp.replace(/(.{4})/g, '$1-').replace(/-$/, '');
}

// Заголовки запроса: code передаётся в заголовке (не в query-string).
function buildHeaders(key, method, pathWithQuery, bodyBuf, code, opts = {}) {
  const ts = opts.timestamp || nowSec();
  const nonce = opts.nonce || newNonce();
  const sig = signRequest(key, method, pathWithQuery, ts, nonce, bodyBuf);
  const headers = { [HEADER_TS]: String(ts), [HEADER_NONCE]: nonce, [HEADER_SIG]: sig };
  if (code) headers[HEADER_CODE] = String(code);
  return headers;
}


function encryptPayload(obj, passphrase, origin) {
  const pass = String(passphrase || '').trim();
  if (pass.length < 6) throw new Error('Парольная фраза шифрования слишком короткая (минимум 6 символов)');
  const salt = crypto.randomBytes(16); const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(pass, Buffer.concat([salt, Buffer.from(String(origin || '').toLowerCase(), 'utf8')]), 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  return { qsdecEnc: 'e2e-v1', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: enc.toString('base64') };
}
function isEncryptedPayload(x) { return !!(x && typeof x === 'object' && x.qsdecEnc === 'e2e-v1'); }
function decryptPayload(env, passphrase, origin) {
  if (!isEncryptedPayload(env)) return env;
  const pass = String(passphrase || '').trim();
  if (pass.length < 6) throw new Error('Данные LocalSync зашифрованы (E2E). Введите парольную фразу шифрования.');
  const salt = Buffer.from(env.salt, 'base64'); const iv = Buffer.from(env.iv, 'base64'); const tag = Buffer.from(env.tag, 'base64'); const data = Buffer.from(env.data, 'base64');
  const key = crypto.scryptSync(pass, Buffer.concat([salt, Buffer.from(String(origin || '').toLowerCase(), 'utf8')]), 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
}
module.exports = {
  encryptPayload, isEncryptedPayload, decryptPayload,
  HEADER_CODE, HEADER_TS, HEADER_NONCE, HEADER_SIG, MAX_SKEW_SEC,
  derivePairingKey, newNonce, nowSec, signRequest, verifySignature, isFreshTimestamp, fingerprint, buildHeaders,
};
