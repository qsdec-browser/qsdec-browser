'use strict';
// QSDEC Browser 1.5.0 — SEC-09: whitelist настроек WebDAV-синхронизации, diff и оценка passphrase.
// Чистый модуль для unit-тестов.

// Строгий whitelist: только безопасные визуальные/языковые настройки.
// Исключены: downloads (включая openAfter), privacy, v10/v11/v12/v13, extensions, localai,
// updates, cloud, hotkeys, adblock, поиск, модули, пароли, панель, поведение безопасности.
const SYNC_SETTING_WHITELIST = ['theme', 'startPage', 'ui', 'language', 'nsv'];

const MAX_SYNC_BOOKMARKS = 5000;
const MAX_SYNC_NOTES = 2000;
const MAX_NOTE_TITLE = 500;
const MAX_NOTE_BODY = 200000;

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Оставляет только разрешённые top-level ключи (простые объекты/строки) + косметику v13.
function filterSyncSettings(remote) {
  const out = {};
  if (!isPlainObject(remote)) return out;
  for (const k of SYNC_SETTING_WHITELIST) {
    const v = remote[k];
    if (v === undefined) continue;
    if (k === 'language') { if (typeof v === 'string' && ['system', 'ru', 'en'].includes(v)) out.language = v; continue; }
    if (isPlainObject(v)) out[k] = JSON.parse(JSON.stringify(v));
  }
  return out;
}

function filterRemoteV13(remoteV13) {
  const out = {};
  if (!isPlainObject(remoteV13)) return out;
  if (isPlainObject(remoteV13.appearance)) out.appearance = JSON.parse(JSON.stringify(remoteV13.appearance));
  if (isPlainObject(remoteV13.layout)) out.layout = JSON.parse(JSON.stringify(remoteV13.layout));
  return out;
}

function diffSettings(local, remoteFiltered) {
  const changes = [];
  const l = isPlainObject(local) ? local : {};
  const r = isPlainObject(remoteFiltered) ? remoteFiltered : {};
  for (const k of Object.keys(r)) {
    const a = JSON.stringify(l[k] === undefined ? null : l[k]);
    const b = JSON.stringify(r[k]);
    if (a !== b) changes.push(k);
  }
  return changes;
}

function validateRemoteBookmark(b) {
  if (!isPlainObject(b)) return null;
  if (typeof b.url !== 'string' || b.url.length > 2048 || !/^https?:\/\//i.test(b.url)) return null;
  const title = String(b.title || b.url).slice(0, 500);
  return { id: String(b.id || '').slice(0, 80), url: b.url, title, folder: b.folder === 'bar' ? 'bar' : 'other' };
}

function validateRemoteNote(n) {
  if (!isPlainObject(n)) return null;
  const title = String(n.title || '').slice(0, MAX_NOTE_TITLE);
  const body = String(n.body || '');
  if (body.length > MAX_NOTE_BODY) return null;
  if (!title && !body) return null;
  return { id: String(n.id || '').slice(0, 80), title, body, createdAt: Number(n.createdAt) || Date.now(), updatedAt: Number(n.updatedAt) || Date.now() };
}

function validateRemoteCitation(c) {
  if (!isPlainObject(c)) return null;
  const quote = String(c.quote || '').slice(0, 8000);
  const title = String(c.title || '').slice(0, 500);
  if (!quote && !title) return null;
  let url = String(c.url || ''); if (url.length > 2048 || (url && !/^https?:\/\//i.test(url))) url = '';
  return { id: String(c.id || '').slice(0, 80), quote, url, title, author: String(c.author || '').slice(0, 300), year: String(c.year || '').slice(0, 40), createdAt: Number(c.createdAt) || Date.now() };
}
function validateRemoteHighlight(h) {
  if (!isPlainObject(h)) return null;
  const url = String(h.url || ''); if (!/^https?:\/\//i.test(url) || url.length > 2048) return null;
  const text = String(h.text || '').slice(0, 4000); if (!text.trim()) return null;
  return { id: String(h.id || '').slice(0, 80), url, text, createdAt: Number(h.createdAt) || Date.now() };
}
function validateRemoteWorkspace(w) {
  if (!isPlainObject(w)) return null;
  const name = String(w.name || '').slice(0, 200); if (!name) return null;
  const tabs = Array.isArray(w.tabs) ? w.tabs.slice(0, 200).map((tb) => isPlainObject(tb) ? { url: String(tb.url || '').slice(0, 2048), title: String(tb.title || '').slice(0, 300), pinned: !!tb.pinned, groupId: String(tb.groupId || '').slice(0, 80), internal: !!tb.internal, route: String(tb.route || '').slice(0, 40) } : null).filter(Boolean) : [];
  const groups = Array.isArray(w.groups) ? w.groups.slice(0, 100).map((g) => isPlainObject(g) ? { id: String(g.id || '').slice(0, 80), name: String(g.name || '').slice(0, 120), color: /^#[0-9a-f]{3,8}$/i.test(String(g.color || '')) ? g.color : '#8b5cf6' } : null).filter(Boolean) : [];
  return { id: String(w.id || '').slice(0, 80), name, tabs, groups, netProfile: String(w.netProfile || '').slice(0, 40), createdAt: Number(w.createdAt) || Date.now(), updatedAt: Number(w.updatedAt) || Date.now() };
}
function validateRemotePayload(payload) {
  const p = isPlainObject(payload) ? payload : {};
  const bookmarks = Array.isArray(p.bookmarks) ? p.bookmarks.map(validateRemoteBookmark).filter(Boolean).slice(0, MAX_SYNC_BOOKMARKS) : [];
  const notes = Array.isArray(p.notes) ? p.notes.map(validateRemoteNote).filter(Boolean).slice(0, MAX_SYNC_NOTES) : [];
  const citations = Array.isArray(p.citations) ? p.citations.map(validateRemoteCitation).filter(Boolean).slice(0, 5000) : [];
  const highlights = Array.isArray(p.highlights) ? p.highlights.map(validateRemoteHighlight).filter(Boolean).slice(0, 5000) : [];
  const workspaces = Array.isArray(p.workspaces) ? p.workspaces.map(validateRemoteWorkspace).filter(Boolean).slice(0, 200) : [];
  const settings = filterSyncSettings(p.settings);
  const v13 = filterRemoteV13(isPlainObject(p.settings) ? p.settings.v13 : null);
  return { bookmarks, notes, settings, v13, citations, highlights, workspaces };
}

// Оценка passphrase: длина + разнообразие классов символов.
function scorePassphrase(pass) {
  const s = String(pass || '');
  if (!s) return { bits: 0, score: 'empty', weak: true, message: 'Пароль не задан' };
  let classes = 0;
  if (/[a-z]/.test(s)) classes += 26;
  if (/[A-Z]/.test(s)) classes += 26;
  if (/[0-9]/.test(s)) classes += 10;
  if (/[^a-zA-Z0-9]/.test(s)) classes += 32;
  const charset = Math.max(classes, 1);
  const bits = Math.round(s.length * Math.log2(charset));
  let score = 'weak';
  if (bits >= 60 && s.length >= 10) score = 'strong';
  else if (bits >= 45 && s.length >= 8) score = 'medium';
  return {
    bits,
    score,
    weak: score === 'weak',
    message: score === 'strong' ? 'Надёжный пароль' : score === 'medium' ? 'Средняя стойкость' : 'Слабый пароль: используйте минимум 10 символов и разные регистры/цифры/символы',
  };
}

function isAcceptablePassphrase(pass) {
  const s = String(pass || '');
  return s.length >= 8 && !scorePassphrase(s).weak;
}

module.exports = {
  SYNC_SETTING_WHITELIST,
  MAX_SYNC_BOOKMARKS,
  MAX_SYNC_NOTES,
  filterSyncSettings,
  filterRemoteV13,
  diffSettings,
  validateRemotePayload,
  validateRemoteBookmark,
  validateRemoteNote,
  validateRemoteCitation,
  validateRemoteHighlight,
  validateRemoteWorkspace,
  scorePassphrase,
  isAcceptablePassphrase,
};
