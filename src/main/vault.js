'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PW_MIN = 10;
const MAX_TAGS = 20;

function now() { return Date.now(); }

function validateMasterPassword(password) {
  const s = String(password == null ? '' : password);
  if (s.length < PW_MIN) return 'Пароль должен быть не короче ' + PW_MIN + ' символов';
  if (s.length > 256) return 'Пароль слишком длинный';
  let classes = 0;
  if (/[a-zа-яё]/.test(s)) classes++;
  if (/[A-ZА-ЯЁ]/.test(s)) classes++;
  if (/\d/.test(s)) classes++;
  if (/[^A-Za-zА-Яа-яЁё0-9]/.test(s)) classes++;
  if (classes < 3) return 'Используйте минимум 3 типа символов: строчные, заглавные, цифры, символы';
  if (/^(.)\1+$/.test(s) || /^(123|abc|qwerty|password|пароль)/i.test(s)) return 'Пароль слишком простой';
  return '';
}

function normTags(v) {
  let arr = [];
  if (Array.isArray(v)) arr = v;
  else if (typeof v === 'string') arr = v.split(/[,;]+/);
  const out = [];
  for (const x of arr) {
    const t = String(x == null ? '' : x).trim().slice(0, 40);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

function normEntry(src, existing) {
  const e = src && typeof src === 'object' ? src : {};
  const old = existing && typeof existing === 'object' ? existing : null;
  const t = now();
  const id = String((e.id || (old && old.id) || ('p' + t.toString(36) + Math.random().toString(36).slice(2, 8)))).slice(0, 80);
  const createdAt = Number(old && old.createdAt) || Number(e.createdAt) || t;
  return {
    id,
    title: String((e.title !== undefined ? e.title : (old && old.title)) || '').slice(0, 120),
    url: String((e.url !== undefined ? e.url : (old && old.url)) || '').slice(0, 500),
    username: String((e.username !== undefined ? e.username : (old && old.username)) || '').slice(0, 200),
    password: String((e.password !== undefined ? e.password : (old && old.password)) || '').slice(0, 500),
    note: String((e.note !== undefined ? e.note : (old && old.note)) || '').slice(0, 1000),
    tags: normTags(e.tags !== undefined ? e.tags : (old && old.tags)),
    totpSecret: String((e.totpSecret !== undefined ? e.totpSecret : (old && old.totpSecret)) || '').replace(/\s+/g, '').slice(0, 128),
    createdAt,
    updatedAt: t,
    lastUsed: Number(old && old.lastUsed) || Number(e.lastUsed) || 0,
  };
}

function hostOf(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch { return ''; }
}

function hostMatches(targetHost, entryUrl) {
  const h = hostOf(entryUrl);
  if (!targetHost || !h) return false;
  return targetHost === h || targetHost.endsWith('.' + h) || h.endsWith('.' + targetHost);
}

function b32decode(s) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(s || '').toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '');
  if (!clean) return null;
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function totpCode(secret, timestamp) {
  const key = b32decode(secret);
  if (!key || !key.length) return '';
  const counter = Math.floor((Number(timestamp) || Date.now()) / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[off] & 0x7f) << 24 | hmac[off + 1] << 16 | hmac[off + 2] << 8 | hmac[off + 3]) % 1000000;
  return String(code).padStart(6, '0');
}

function pwStrength(p) {
  const s = String(p || '');
  if (!s) return { score: 0, label: 'пусто' };
  let sc = 0;
  if (s.length >= 8) sc++;
  if (s.length >= 12) sc++;
  if (s.length >= 16) sc++;
  if (/[a-zа-яё]/.test(s) && /[A-ZА-ЯЁ]/.test(s)) sc++;
  if (/\d/.test(s)) sc++;
  if (/[^A-Za-zА-Яа-яЁё0-9]/.test(s)) sc++;
  if (/^(.)\1+$/.test(s) || /^(123|abc|qwerty|password|пароль)/i.test(s)) sc = Math.min(sc, 1);
  sc = Math.max(0, Math.min(4, Math.round(sc * 4 / 6)));
  return { score: sc, label: sc <= 1 ? 'слабый' : sc === 2 ? 'средний' : sc === 3 ? 'хороший' : 'надёжный' };
}

class Vault {
  constructor(dir) {
    this.file = path.join(dir, 'vault.json');
    this.key = null;
    this.salt = null;
    this.entries = [];
  }

  _derive(password, salt) {
    return crypto.scryptSync(String(password), salt, 32);
  }

  _newId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  _persist() {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(JSON.stringify(this.entries), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    fs.writeFileSync(this.file, JSON.stringify({
      v: 1,
      salt: this.salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      data: enc.toString('base64'),
    }), 'utf8');
  }

  status() {
    return { exists: fs.existsSync(this.file), unlocked: !!this.key, minLength: PW_MIN };
  }

  setup(password) {
    const issue = validateMasterPassword(password);
    if (issue) throw new Error(issue);
    if (fs.existsSync(this.file)) throw new Error('Хранилище уже создано');
    this.salt = crypto.randomBytes(16);
    this.key = this._derive(password, this.salt);
    this.entries = [];
    this._persist();
    return this.status();
  }

  unlock(password) {
    try {
      const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const salt = Buffer.from(j.salt, 'base64');
      const key = this._derive(password, salt);
      const iv = Buffer.from(j.iv, 'base64');
      const tag = Buffer.from(j.tag, 'base64');
      const data = Buffer.from(j.data, 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(tag);
      const raw = Buffer.concat([d.update(data), d.final()]).toString('utf8');
      const arr = JSON.parse(raw);
      this.entries = Array.isArray(arr) ? arr.map((x) => normEntry(x, x)) : [];
      this.salt = salt;
      this.key = key;
      return true;
    } catch {
      return false;
    }
  }

  lock() {
    this.key = null;
    this.salt = null;
    this.entries = [];
  }

  _meta(x) {
    return {
      id: x.id, title: x.title, url: x.url, username: x.username, note: x.note,
      tags: Array.isArray(x.tags) ? x.tags : [],
      createdAt: x.createdAt || 0, updatedAt: x.updatedAt || 0, lastUsed: x.lastUsed || 0,
      hasPassword: !!x.password, hasTotp: !!x.totpSecret,
    };
  }

  list() {
    if (!this.key) return null;
    return this.entries.map((x) => this._meta(x));
  }

  getSecret(id, targetUrl) {
    if (!this.key) return { ok: false, locked: true, error: 'Хранилище заблокировано' };
    const x = this.entries.find((e) => e.id === String(id || ''));
    if (!x) return { ok: false, error: 'Запись не найдена' };
    if (targetUrl) {
      const th = hostOf(targetUrl);
      if (!hostMatches(th, x.url)) return { ok: false, error: 'Запись не относится к этому сайту' };
    }
    let totp = '';
    if (x.totpSecret) { try { totp = totpCode(x.totpSecret); } catch { totp = ''; } }
    x.lastUsed = now();
    x.updatedAt = x.updatedAt || now();
    try { this._persist(); } catch {}
    return { ok: true, id: x.id, username: x.username, password: x.password, totp };
  }

  getEntry(id) {
    if (!this.key) return { ok: false, locked: true, error: 'Хранилище заблокировано' };
    const x = this.entries.find((e) => e.id === String(id || ''));
    if (!x) return { ok: false, error: 'Запись не найдена' };
    return { ok: true, entry: Object.assign({}, x, { tags: Array.isArray(x.tags) ? x.tags.slice() : [] }) };
  }

  save(entry) {
    if (!this.key) throw new Error('Хранилище заблокировано');
    const id = entry && entry.id ? String(entry.id) : '';
    const i = id ? this.entries.findIndex((x) => x.id === id) : -1;
    const existing = i >= 0 ? this.entries[i] : null;
    const src = Object.assign({}, entry || {});
    if (!src.id) src.id = this._newId();
    if (!src.title && src.url) { try { src.title = new URL(src.url).hostname; } catch {} }
    const e = normEntry(src, existing);
    if (i >= 0) this.entries[i] = e; else this.entries.push(e);
    this._persist();
    return this._meta(e);
  }

  remove(id) {
    if (!this.key) throw new Error('Хранилище заблокировано');
    this.entries = this.entries.filter((x) => x.id !== String(id || ''));
    this._persist();
    return true;
  }

  changePassword(oldPassword, newPassword) {
    if (!fs.existsSync(this.file)) return { ok: false, error: 'Хранилище не создано' };
    if (!this.unlock(oldPassword)) return { ok: false, error: 'Неверный текущий пароль' };
    const issue = validateMasterPassword(newPassword);
    if (issue) return { ok: false, error: issue };
    const salt = crypto.randomBytes(16);
    const key = this._derive(newPassword, salt);
    this.salt = salt;
    this.key = key;
    this._persist();
    return { ok: true, status: this.status() };
  }

  match(url) {
    if (!this.key) return [];
    const th = hostOf(url);
    if (!th) return [];
    return this.entries
      .filter((x) => hostMatches(th, x.url))
      .sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0))
      .map((x) => this._meta(x));
  }

  findForSave(url, username) {
    if (!this.key) return null;
    const th = hostOf(url);
    const u = String(username || '').trim().toLowerCase();
    return this.entries.find((x) => hostOf(x.url) === th && String(x.username || '').trim().toLowerCase() === u) || null;
  }

  audit() {
    if (!this.key) return { ok: false, locked: true, weak: [], reused: [] };
    const weak = [];
    const counts = new Map();
    for (const x of this.entries) {
      const k = x.password || '';
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
      const st = pwStrength(k);
      if (st.score <= 2) weak.push(Object.assign(this._meta(x), { score: st.score, label: st.label }));
    }
    const reused = [];
    for (const x of this.entries) {
      const k = x.password || '';
      if (k && (counts.get(k) || 0) > 1) reused.push(this._meta(x));
    }
    return { ok: true, weak, reused };
  }
}

module.exports = { Vault, validateMasterPassword, totpCode, hostMatches };
