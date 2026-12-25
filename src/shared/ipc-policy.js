'use strict';
// QSDEC Browser 1.5.0 — S-03: единая политика IPC-каналов и аргументов.
// Используется и в preload (ранняя проверка), и в main (авторитетная проверка).
const CH = require('./ipc-channels.json');
const RAW_KEYS = require('./ipc-args-generated.json');
const SETTINGS_KEYS = new Set(require('./ipc-settings-keys.json'));
const NOARGS = new Set(require('./ipc-noargs.json'));

const INTERNAL_INVOKE = new Set(CH.internalInvoke);
const INTERNAL_SEND = new Set(CH.internalSend);
const EVENTS = new Set(CH.events);
const WEBVIEW_SYNC = new Set(CH.webviewSync);
const WEBVIEW_INVOKE = new Set(CH.webviewInvoke);
const SCREEN_INVOKE = new Set(CH.screenInvoke);
const SCREEN_SEND = new Set(CH.screenSend);
const ALL_HANDLERS = new Set(CH.allHandlers);
const ALLOWED_ORIGIN = new Set(['internal', 'webview', 'screen']);

const SUPPLEMENT = {
  'app:saveTextFile': ['filters'],
  'reader:epub': ['text'],
  'reader:pdf': ['text'],
  'translate:texts': ['target', 'texts'],
  'v13:profileExport': ['filePath', 'sections', 'password'],
  'v13:profileImport': ['filePath', 'mode', 'password'],
  'v13:sync:saveSecret': ['password', 'passphrase'],
  'v13:sync:saveConfig': ['enabled', 'url', 'username', 'remoteDir', 'intervalMin', 'auto'],
  'notes:exportPdf': ['title', 'html'],
  'v11:saveHighlight': ['url', 'text'],
  'v11:autoClearNow': ['url', 'text'],
  'v11:deleteHighlight': ['url', 'id'],
  'v11:saveImage': ['dataUrl', 'prefix'],
  'v11:convert': ['amount', 'from', 'to'],
  'clipHistory:clear': ['amount', 'from', 'to'],
  'screenshot:save': ['dataUrl', 'name'],
  'screenshot:copy': ['dataUrl'],
  'v11:saveHighlight': ['url', 'text'],
  'citations:add': ['year'],
  'downloads:virusTotal': ['uploadConsent'],
  'v12:fetchFeed': ['url'],
  'v12:fetchPrice': ['url'],
  'v12:fetchIcs': ['url'],
  'v12:totpAdd': ['name', 'secret'],
  'v12:epubOpen': ['path'],
  'v13:ollama:pull': ['model'],
  'v13:ollama:delete': ['model'],
  'v13:bookmarksCheck': ['ids'],
  'scripts:save': ['id', 'name', 'match', 'updateUrl', 'code', 'enabled', 'version', 'hotkey'],
  'plugins:save': ['id', 'name', 'code', 'enabled', 'version', 'updatedAt'],
  'extensions:add': [],
  'v11:setDoh': ['confirm', 'custom'],
  'localsync:ping': ['address', 'code'],
  'localsync:pull': ['address', 'code'],
  'localsync:push': ['address', 'code'],
  'fonts:import': ['target'],
  'fonts:delete': ['id'],
  'fonts:select': ['id', 'target'],
  'fonts:data': ['id'],
  'fonts:reset': ['target'],
  'profiles:relaunch': ['action', 'name', 'dir', 'path', 'profileDir', 'password'],
  'pack:create': ['tabs', 'defaultName'],
  'export:epubMulti': ['title', 'sections'],
  'vault:save': ['id', 'title', 'url', 'username', 'password', 'note', 'notes', 'totp', 'category', 'createdAt', 'updatedAt', 'tags', 'totpSecret', 'lastUsed'],
  'vault:getSecret': ['id'],
  'vault:getEntry': ['id'],
  'vault:changePassword': ['oldPassword', 'newPassword'],
  'app:copySecret': ['text', 'clearAfterMs'],
  'app:memoryStats': [],
  'diagnostics:get': [],
  'diagnostics:export': [],
  'diagnostics:clear': [],
  'workspaces:save': ['id', 'name', 'tabs', 'netProfile', 'groups'],
  'win:theme': ['color', 'symbolColor'],
  'qsdec:screen-capture:choice': ['__SCREEN_CHOICE__'],
};

const ARG_KEYS = {};
for (const [ch, keys] of Object.entries(RAW_KEYS)) {
  if (Array.isArray(keys)) ARG_KEYS[ch] = Array.from(new Set(keys));
}
for (const [ch, keys] of Object.entries(SUPPLEMENT)) {
  ARG_KEYS[ch] = Array.from(new Set((ARG_KEYS[ch] || []).concat(keys)));
}

const MAX_STR = 2 * 1024 * 1024;
const MAX_TOTAL = 4 * 1024 * 1024;
const MAX_BINARY = 1024 * 1024 * 1024;
const MAX_RECORDING = 1536 * 1024 * 1024;
const MAX_DEPTH = 6;
const MAX_ARRAY = 400;
const MAX_KEYS = 120;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SIZE_LIMITS = {
  'settings:set': { maxString: 8 * 1024 * 1024, maxTotal: 16 * 1024 * 1024, maxKeys: 120 },
  'ai:chats:save': { maxString: 8 * 1024 * 1024, maxTotal: 16 * 1024 * 1024, maxArray: 200 },
  'ai:history:save': { maxString: 8 * 1024 * 1024, maxTotal: 16 * 1024 * 1024, maxArray: 200 },
  'notes:save': { maxString: 8 * 1024 * 1024, maxTotal: 16 * 1024 * 1024 },
  'app:saveTextFile': { maxString: 34 * 1024 * 1024, maxTotal: 36 * 1024 * 1024 },
  'reader:epub': { maxString: 32 * 1024 * 1024, maxTotal: 36 * 1024 * 1024 },
  'reader:pdf': { maxString: 32 * 1024 * 1024, maxTotal: 36 * 1024 * 1024 },
  'export:epubMulti': { maxString: 32 * 1024 * 1024, maxTotal: 36 * 1024 * 1024 },
  'notes:exportPdf': { maxString: 32 * 1024 * 1024, maxTotal: 36 * 1024 * 1024 },
  'profile:code': { maxString: 4 * 1024 * 1024, maxTotal: 8 * 1024 * 1024 },
  'profile:importCode': { maxString: 4 * 1024 * 1024, maxTotal: 8 * 1024 * 1024 },
  'translate:texts': { maxString: 2 * 1024 * 1024, maxTotal: 8 * 1024 * 1024 },
};

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  } catch { return false; }
}

function isBinary(v) {
  return Buffer.isBuffer(v) || v instanceof ArrayBuffer || ArrayBuffer.isView(v);
}

function checkValue(v, limits, state, depth) {
  if (depth > (limits.maxDepth || MAX_DEPTH)) return 'Глубина данных превышена';
  if (v === undefined) return '';
  if (v === null || typeof v === 'boolean') { state.bytes += 4; return state.bytes <= (limits.maxTotal || MAX_TOTAL) ? '' : 'Слишком большой объём данных'; }
  if (typeof v === 'number') { if (!Number.isFinite(v)) return 'Некорректное число'; state.bytes += 8; return state.bytes <= (limits.maxTotal || MAX_TOTAL) ? '' : 'Слишком большой объём данных'; }
  if (typeof v === 'string') {
    const max = limits.maxString || MAX_STR;
    if (v.length > max) return 'Слишком длинная строка';
    state.bytes += v.length * 2;
    return state.bytes <= (limits.maxTotal || MAX_TOTAL) ? '' : 'Слишком большой объём данных';
  }
  if (typeof v === 'bigint' || typeof v === 'function' || typeof v === 'symbol') return 'Недопустимый тип данных';
  if (isBinary(v)) {
    const len = v.byteLength || v.length || 0;
    if (!limits.allowBinary) return 'Двоичные данные не разрешены для этого канала';
    if (len <= 0 || len > (limits.maxBinary || MAX_BINARY)) return 'Недопустимый размер двоичных данных';
    state.bytes += len;
    return state.bytes <= (limits.maxTotal || MAX_TOTAL) ? '' : 'Слишком большой объём данных';
  }
  if (Array.isArray(v)) {
    if (v.length > (limits.maxArray || MAX_ARRAY)) return 'Слишком большой массив';
    for (const item of v) { const e = checkValue(item, limits, state, depth + 1); if (e) return e; }
    return '';
  }
  if (isPlainObject(v)) {
    const keys = Object.keys(v);
    if (keys.length > (limits.maxKeys || MAX_KEYS)) return 'Слишком много полей';
    for (const k of keys) {
      if (FORBIDDEN_KEYS.has(k)) return 'Недопустимое имя поля';
      if (k.length > 120) return 'Слишком длинное имя поля';
      const e = checkValue(v[k], limits, state, depth + 1); if (e) return e;
    }
    return '';
  }
  return 'Недопустимый тип данных';
}

function validatePlainValue(args, limits = {}) {
  if (!Array.isArray(args)) return { ok: false, error: 'Аргументы должны быть массивом' };
  if (args.length > (limits.maxArgs || 3)) return { ok: false, error: 'Слишком много аргументов' };
  const state = { bytes: 0 };
  const lim = Object.assign({ maxString: MAX_STR, maxTotal: MAX_TOTAL, maxDepth: MAX_DEPTH, maxArray: MAX_ARRAY, maxKeys: MAX_KEYS, maxArgs: 3, allowBinary: false }, limits);
  for (const a of args) { const e = checkValue(a, lim, state, 0); if (e) return { ok: false, error: e }; }
  return { ok: true };
}

function validateKeys(channel, obj) {
  if (!isPlainObject(obj)) return 'Ожидается объект параметров';
  const allowed = ARG_KEYS[channel];
  if (!allowed) return '';
  const set = new Set(allowed);
  if (set.has('__SETTINGS__')) {
    for (const k of Object.keys(obj)) {
      if (FORBIDDEN_KEYS.has(k) || !SETTINGS_KEYS.has(k)) return 'Неожиданное поле настроек: ' + k;
    }
    return '';
  }
  for (const k of Object.keys(obj)) {
    if (!set.has(k)) return 'Неожиданное поле параметров';
  }
  return '';
}

const URL_HTTP = /^(https?:\/\/[^\s]{1,2040})$/i;
const URL_EXTERNAL = /^(https?:\/\/|mailto:|tel:|magnet:)[^\s]{1,2040}$/i;
const URL_WEBVIEW = /^(https?:\/\/|file:\/\/|data:)[^\s]{1,2040}$/i;
const SAFE_ID = /^[A-Za-z0-9_.:-]{0,120}$/;
const SAFE_ID_NONEMPTY = /^[A-Za-z0-9_.:-]{1,120}$/;
const SAFE_SOURCE = /^(screen|window):[^\s]{1,400}$/;

function isSafeAbsPath(v) {
  if (typeof v !== 'string' || v.length < 4 || v.length >= 2048) return false;
  if (!/^[A-Za-z]:[\\/]/.test(v)) return false;
  if (/[\x00-\x1f\x7f]/.test(v)) return false;
  if (/^[\\/]{2}/.test(v)) return false;
  if (v.indexOf(':', 2) !== -1) return false;
  if (/[ .]$/.test(v)) return false;
  const parts = v.slice(3).split(/[\\/]+/);
  if (parts.some((x) => x === '..' || x === '.')) return false;
  return true;
}

function validateSpecial(channel, args) {
  const a0 = args[0];
  // SEC-02: установка расширения — только через нативный диалог main-процесса, аргументы IPC запрещены.
  if (channel === 'extensions:add') {
    return args.length === 0 ? '' : 'Расширение устанавливается только через системный диалог выбора папки';
  }
  // SEC-08: подтверждение custom DoH.
  if (channel === 'v11:setDoh') {
    if (args.length === 0) return '';
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект подтверждения DoH';
    const kErr = validateKeysWith(channel, a0, ['confirm', 'custom']); if (kErr) return kErr;
    if (a0.confirm !== undefined && typeof a0.confirm !== 'boolean') return 'confirm должен быть boolean';
    if (a0.custom !== undefined && (typeof a0.custom !== 'string' || a0.custom.length > 600)) return 'Некорректный адрес DoH';
    return '';
  }
  // SEC-03: LocalSync — pairing-код и адрес.
  if (channel === 'localsync:ping' || channel === 'localsync:pull' || channel === 'localsync:push') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект { address, code }';
    const kErr = validateKeysWith(channel, a0, ['address', 'code']); if (kErr) return kErr;
    if (typeof a0.address !== 'string' || a0.address.length > 500) return 'Некорректный адрес LocalSync';
    if (a0.code !== undefined && (typeof a0.code !== 'string' || a0.code.length > 200)) return 'Некорректный код сопряжения';
    return '';
  }
  if (channel === 'v11:ocrScreen' || channel === 'v11:desktopShot') {
    if (args.length !== 0) return 'Канал не принимает аргументы';
    return '';
  }
  if (channel === 'v11:openPath' || channel === 'v11:fileDataUrl' || channel === 'v11:screenshots:delete' || channel === 'v11:transcribePath' || channel === 'v12:epubOpen' || channel === 'downloads:defender') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект { path }';
    const kErr = validateKeysWith(channel, a0, ['path']); if (kErr) return kErr;
    if (!isSafeAbsPath(a0.path)) return 'Некорректный или недопустимый путь';
    return '';
  }
  if (channel === 'localai:hashFile') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект { filePath }';
    const kErr = validateKeysWith(channel, a0, ['filePath']); if (kErr) return kErr;
    if (!isSafeAbsPath(a0.filePath)) return 'Некорректный или недопустимый путь';
    return '';
  }
  if (channel === 'downloads:virusTotal') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект { path, uploadConsent }';
    const kErr = validateKeysWith(channel, a0, ['path', 'uploadConsent']); if (kErr) return kErr;
    if (!isSafeAbsPath(a0.path)) return 'Некорректный или недопустимый путь';
    if (a0.uploadConsent !== undefined && typeof a0.uploadConsent !== 'boolean') return 'uploadConsent должен быть boolean';
    return '';
  }
  if (channel === 'bookmarks:update') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект закладки';
    const kErr = validateKeysWith(channel, a0, ['id', 'patch']); if (kErr) return kErr;
    if (typeof a0.id !== 'string' || !SAFE_ID_NONEMPTY.test(a0.id)) return 'Некорректный id закладки';
    if (!isPlainObject(a0.patch)) return 'Ожидается объект patch';
    const keys = Object.keys(a0.patch);
    const allowed = new Set(['title', 'url', 'folder', 'tags', 'favicon']);
    for (const k of keys) if (!allowed.has(k)) return 'Неожиданное поле patch';
    if (!keys.length) return 'Пустой patch';
    const p = a0.patch;
    if (p.title !== undefined && (typeof p.title !== 'string' || p.title.length > 500 || /[\x00-\x1f\x7f]/.test(p.title))) return 'Некорректное название закладки';
    if (p.url !== undefined) {
      if (typeof p.url !== 'string' || p.url.length > 2048 || /[\x00-\x1f\x7f\s]/.test(p.url)) return 'Некорректный URL закладки';
      try { const u = new URL(p.url); if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'Допустимы только HTTP/HTTPS URL закладок'; } catch { return 'Некорректный URL закладки'; }
    }
    if (p.folder !== undefined && (typeof p.folder !== 'string' || p.folder.length > 200 || /[\x00-\x1f\x7f]/.test(p.folder))) return 'Некорректная папка закладки';
    if (p.tags !== undefined) {
      if (typeof p.tags === 'string') { if (p.tags.length > 500 || /[\x00-\x1f\x7f]/.test(p.tags)) return 'Некорректные теги закладки'; }
      else if (Array.isArray(p.tags)) { if (p.tags.length > 30 || p.tags.some((x) => typeof x !== 'string' || x.length > 64 || /[\x00-\x1f\x7f]/.test(x))) return 'Некорректные теги закладки'; }
      else return 'Некорректные теги закладки';
    }
    if (p.favicon !== undefined && p.favicon !== null) {
      if (typeof p.favicon !== 'string' || p.favicon.length > 65536 || !(/^https?:\/\//i.test(p.favicon) || /^data:image\//i.test(p.favicon))) return 'Некорректная иконка закладки';
    }
    return '';
  }
  if (channel === 'recording:save') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Некорректные параметры записи';
    const keysErr = validateKeysWith(channel, a0, ['data', 'name', 'mime']);
    if (keysErr) return keysErr;
    if (!a0.data || !isBinary(a0.data) || !((a0.data.byteLength || a0.data.length || 0) > 0) || (a0.data.byteLength || a0.data.length || 0) > MAX_RECORDING) return 'Некорректные или слишком большие данные записи';
    if (a0.name !== undefined && (typeof a0.name !== 'string' || a0.name.length > 120)) return 'Некорректное имя записи';
    if (a0.mime !== undefined && (typeof a0.mime !== 'string' || a0.mime.length > 100 || !/^video\/(mp4|webm)/i.test(a0.mime))) return 'Некорректный MIME записи';
    return '';
  }
  if (channel === 'app:openExternal') {
    if (args.length !== 1 || typeof a0 !== 'string' || !URL_EXTERNAL.test(a0)) return 'Недопустимый внешний URL';
    return '';
  }
  if (channel === 'app:copyText') {
    if (args.length !== 1 || typeof a0 !== 'string' || a0.length > 4 * 1024 * 1024) return 'Некорректный текст для буфера обмена';
    return '';
  }
  if (channel === 'app:copySecret') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект секрета';
    const kErr = validateKeysWith(channel, a0, ['text', 'clearAfterMs']); if (kErr) return kErr;
    if (typeof a0.text !== 'string' || a0.text.length < 1 || a0.text.length > 512) return 'Некорректный секрет';
    if (a0.clearAfterMs !== undefined && (typeof a0.clearAfterMs !== 'number' || !Number.isFinite(a0.clearAfterMs) || a0.clearAfterMs < 1000 || a0.clearAfterMs > 120000)) return 'Некорректная задержка очистки';
    return '';
  }
  if (channel === 'app:memoryStats') {
    if (args.length !== 0) return 'Канал не принимает аргументы';
    return '';
  }
  if (channel === 'vault:audit') {
    if (args.length !== 0) return 'Канал не принимает аргументы';
    return '';
  }
  if (channel === 'vault:getSecret' || channel === 'vault:getEntry') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект id';
    const kErr = validateKeysWith(channel, a0, ['id']); if (kErr) return kErr;
    if (typeof a0.id !== 'string' || a0.id.length < 1 || a0.id.length > 80) return 'Некорректный id записи';
    return '';
  }
  if (channel === 'vault:changePassword') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект паролей';
    const kErr = validateKeysWith(channel, a0, ['oldPassword', 'newPassword']); if (kErr) return kErr;
    if (typeof a0.oldPassword !== 'string' || typeof a0.newPassword !== 'string' || a0.oldPassword.length > 512 || a0.newPassword.length > 512) return 'Некорректные пароли';
    return '';
  }
  if (channel === 'app:legalAccept') {
    if (args.length !== 1 || typeof a0 !== 'string' || a0.length > 40) return 'Некорректная версия соглашения';
    return '';
  }
  if (channel === 'media:download' || channel === 'localai:pageText' || channel === 'scripts:fetch' || channel === 'v12:fetchFeed' || channel === 'v12:fetchPrice' || channel === 'v12:fetchIcs' || channel === 'v11:watchCheck') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект с URL';
    const kErr = validateKeysWith(channel, a0, ['url']);
    if (kErr) return kErr;
    if (typeof a0.url !== 'string' || !URL_HTTP.test(a0.url)) return 'Допустимы только HTTP/HTTPS URL';
    return '';
  }
  if (channel === 'v11:prefetch') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект urls';
    const kErr = validateKeysWith(channel, a0, ['urls']); if (kErr) return kErr;
    if (!Array.isArray(a0.urls) || a0.urls.length > 200 || a0.urls.some((u) => typeof u !== 'string' || !URL_HTTP.test(u))) return 'Недопустимый список URL';
    return '';
  }
  if (channel === 'settings:set') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект настроек';
    return validateKeys(channel, a0);
  }
  if (channel === 'bookmarks:import' || channel === 'pack:open' || channel === 'profile:import' || channel === 'cloud:chooseFolder' || channel === 'v12:epubPick' || channel === 'downloads:chooseFolder' || channel === 'video:chooseSaveFolder' || channel === 'video:openSaveFolder' || channel === 'video:resetSaveFolder' || channel === 'video:saveFolderInfo' || channel === 'settings:export' || channel === 'profile:export' || channel === 'profile:exportZip' || channel === 'v11:transcribePick' || channel === 'v13:sync:getConfig' || channel === 'v13:sync:test' || channel === 'v13:sync:now' || channel === 'v13:updates:check' || channel === 'v13:updates:download' || channel === 'v13:updates:install' || channel === 'v13:updates:state' || channel === 'updates:check' || channel === 'updates:download' || channel === 'qsdec:screen-capture:data') {
    if (args.length !== 0) return 'Этот канал не принимает аргументы';
    return '';
  }
  if (channel === 'screenshot:copy') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект изображения';
    const kErr = validateKeysWith(channel, a0, ['dataUrl']); if (kErr) return kErr;
    if (typeof a0.dataUrl !== 'string' || a0.dataUrl.length > 32 * 1024 * 1024 || !/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/i.test(a0.dataUrl)) return 'Недопустимое изображение';
    return '';
  }
  if (channel === 'screenshot:save' || channel === 'v11:saveImage') {
    if (args.length !== 1 || !isPlainObject(a0)) return 'Ожидается объект изображения';
    const kErr = channel === 'screenshot:save' ? validateKeysWith(channel, a0, ['dataUrl', 'name']) : validateKeysWith(channel, a0, ['dataUrl', 'prefix']);
    if (kErr) return kErr;
    if (typeof a0.dataUrl !== 'string' || a0.dataUrl.length > 32 * 1024 * 1024 || !/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/i.test(a0.dataUrl)) return 'Недопустимое изображение';
    if (channel === 'screenshot:save' && a0.name !== undefined && (typeof a0.name !== 'string' || a0.name.length > 160)) return 'Некорректное имя файла';
    if (channel === 'v11:saveImage' && a0.prefix !== undefined && (typeof a0.prefix !== 'string' || a0.prefix.length > 80)) return 'Некорректный префикс';
    return '';
  }
  return '';
}

function validateKeysWith(channel, obj, keys) {
  if (!isPlainObject(obj)) return 'Ожидается объект параметров';
  const set = new Set(keys);
  for (const k of Object.keys(obj)) if (!set.has(k)) return 'Неожиданное поле параметров';
  return '';
}

function validateInternalInvokeArgs(channel, args) {
  if (!INTERNAL_INVOKE.has(channel)) return { ok: false, error: 'Канал не разрешён для внутреннего интерфейса' };
  if (!Array.isArray(args)) return { ok: false, error: 'Аргументы должны быть массивом' };
  const arr = args;
  if (NOARGS.has(channel) && arr.length !== 0) return { ok: false, error: 'Канал не принимает аргументы' };
  const special = validateSpecial(channel, arr);
  if (special) return { ok: false, error: special };
  const FULLY_VALIDATED = new Set([
    'recording:save', 'app:openExternal', 'app:copyText', 'app:legalAccept',
    'media:download', 'localai:pageText', 'scripts:fetch', 'v12:fetchFeed', 'v12:fetchPrice', 'v12:fetchIcs', 'v11:watchCheck',
    'v11:prefetch', 'settings:set', 'screenshot:copy', 'screenshot:save', 'v11:saveImage',
    'v11:ocrScreen', 'v11:desktopShot', 'v11:openPath', 'v11:fileDataUrl', 'v11:screenshots:delete',
    'app:copySecret', 'app:memoryStats', 'diagnostics:get', 'diagnostics:export', 'diagnostics:clear', 'vault:audit', 'vault:getSecret', 'vault:getEntry', 'vault:changePassword',
    'v11:transcribePath', 'v12:epubOpen', 'downloads:defender', 'downloads:virusTotal', 'localai:hashFile', 'bookmarks:update',
    'extensions:add', 'v11:setDoh', 'localsync:ping', 'localsync:pull', 'localsync:push',
  ]);
  if (FULLY_VALIDATED.has(channel)) return { ok: true };
  const lim = Object.assign({ maxArgs: 3 }, SIZE_LIMITS[channel] || {});
  const base = validatePlainValue(arr, lim);
  if (!base.ok) return base;
  if (arr.length >= 1 && ARG_KEYS[channel]) {
    const kErr = validateKeys(channel, arr[0]);
    if (kErr) return { ok: false, error: kErr };
  }
  // Типы для строковых/объектных каналов с известной сигнатурой.
  if (channel === 'app:saveTextFile') {
    if (arr.length !== 1 || !isPlainObject(arr[0])) return { ok: false, error: 'Ожидается объект файла' };
    if (typeof arr[0].defaultName !== 'string' || arr[0].defaultName.length > 200) return { ok: false, error: 'Некорректное имя файла' };
    if (typeof arr[0].content !== 'string' || arr[0].content.length > 32 * 1024 * 1024) return { ok: false, error: 'Некорректное содержимое файла' };
  }
  if (channel === 'bookmarks:add' || channel === 'bookmarks:update') {
    if (arr.length !== 1 || !isPlainObject(arr[0])) return { ok: false, error: 'Ожидается объект закладки' };
    if (arr[0].url !== undefined && (typeof arr[0].url !== 'string' || arr[0].url.length > 2048)) return { ok: false, error: 'Некорректный URL закладки' };
  }
  if (channel === 'history:add') {
    if (arr.length !== 1 || !isPlainObject(arr[0])) return { ok: false, error: 'Ожидается объект истории' };
    if (typeof arr[0].url !== 'string' || arr[0].url.length > 2048 || typeof arr[0].title !== 'string' || arr[0].title.length > 1000) return { ok: false, error: 'Некорректная запись истории' };
  }
  return { ok: true };
}

function validateInternalSendArgs(channel, args) {
  if (!INTERNAL_SEND.has(channel)) return { ok: false, error: 'Канал send не разрешён' };
  if (!Array.isArray(args)) return { ok: false, error: 'Аргументы должны быть массивом' };
  if (channel === 'win:theme') {
    if (args.length !== 1 || !isPlainObject(args[0])) return { ok: false, error: 'Ожидается объект темы' };
    const kErr = validateKeysWith(channel, args[0], ['color', 'symbolColor']); if (kErr) return { ok: false, error: kErr };
    if (!/^#[0-9a-fA-F]{6}$/.test(String(args[0].color || '')) || !/^#[0-9a-fA-F]{6}$/.test(String(args[0].symbolColor || ''))) return { ok: false, error: 'Некорректные цвета темы' };
    return { ok: true };
  }
  if (channel === 'history:setTitle') {
    if (args.length !== 1 || !isPlainObject(args[0])) return { ok: false, error: 'Ожидается объект заголовка' };
    const kErr = validateKeysWith(channel, args[0], ['id', 'title']); if (kErr) return { ok: false, error: kErr };
    if (typeof args[0].id !== 'number' && typeof args[0].id !== 'string') return { ok: false, error: 'Некорректный id' };
    if (typeof args[0].title !== 'string' || args[0].title.length > 1000) return { ok: false, error: 'Некорректный заголовок' };
    return { ok: true };
  }
  // session:save
  const v = validatePlainValue(args, { maxArgs: 1, maxString: 200000, maxTotal: 8 * 1024 * 1024, maxArray: 500 });
  return v.ok ? { ok: true } : v;
}

function validateWebviewInvokeArgs(channel, args) {
  if (!WEBVIEW_INVOKE.has(channel)) return { ok: false, error: 'Канал не разрешён для webview' };
  if (!Array.isArray(args)) return { ok: false, error: 'Аргументы должны быть массивом' };
  if (channel === '@ghostery/adblocker/is-mutation-observer-enabled') return args.length === 0 ? { ok: true } : { ok: false, error: 'Канал не принимает аргументы' };
  if (args.length !== 2) return { ok: false, error: 'Некорректные аргументы adblock' };
  if (typeof args[0] !== 'string' || !URL_WEBVIEW.test(args[0])) return { ok: false, error: 'Недопустимый URL' };
  const v = validatePlainValue([args[1]], { maxArgs: 1, maxString: 200000, maxTotal: 1024 * 1024, maxDepth: 6, maxArray: 500 });
  return v.ok ? { ok: true } : v;
}

function validateWebviewSyncArgs(channel, args) {
  if (!WEBVIEW_SYNC.has(channel)) return { ok: false, error: 'Sync-канал не разрешён для webview' };
  if (!Array.isArray(args)) return { ok: false, error: 'Аргументы должны быть массивом' };
  if (channel === 'qsdec:vault-secret') {
    if (args.length !== 1 || !isPlainObject(args[0])) return { ok: false, error: 'Ожидается объект запроса' };
    const kErr = validateKeysWith(channel, args[0], ['id', 'url']); if (kErr) return { ok: false, error: kErr };
    if (typeof args[0].id !== 'string' || args[0].id.length < 1 || args[0].id.length > 80) return { ok: false, error: 'Некорректный id' };
    if (typeof args[0].url !== 'string' || !URL_WEBVIEW.test(args[0].url)) return { ok: false, error: 'Недопустимый URL webview' };
    return { ok: true };
  }
  if (channel === 'qsdec:vault-save') {
    if (args.length !== 1 || !isPlainObject(args[0])) return { ok: false, error: 'Ожидается объект сохранения' };
    const kErr = validateKeysWith(channel, args[0], ['url', 'username', 'password', 'title']); if (kErr) return { ok: false, error: kErr };
    if (typeof args[0].url !== 'string' || !URL_WEBVIEW.test(args[0].url)) return { ok: false, error: 'Недопустимый URL webview' };
    if (typeof args[0].password !== 'string' || args[0].password.length < 1 || args[0].password.length > 500) return { ok: false, error: 'Некорректный пароль' };
    if (args[0].username !== undefined && (typeof args[0].username !== 'string' || args[0].username.length > 200)) return { ok: false, error: 'Некорректный логин' };
    if (args[0].title !== undefined && (typeof args[0].title !== 'string' || args[0].title.length > 200)) return { ok: false, error: 'Некорректный заголовок' };
    return { ok: true };
  }
  if (['qsdec:get-fpsite', 'qsdec:get-v11flags', 'qsdec:get-v11hl', 'qsdec:get-v12flags'].includes(channel)) {
    if (args.length !== 1 || typeof args[0] !== 'string' || !URL_WEBVIEW.test(args[0])) return { ok: false, error: 'Недопустимый URL webview' };
    return { ok: true };
  }
  return args.length === 0 ? { ok: true } : { ok: false, error: 'Канал не принимает аргументы' };
}

function validateScreenInvokeArgs(channel, args) {
  if (!SCREEN_INVOKE.has(channel)) return { ok: false, error: 'Канал не разрешён для окна захвата' };
  return Array.isArray(args) && args.length === 0 ? { ok: true } : { ok: false, error: 'Канал не принимает аргументы' };
}

function validateScreenSendArgs(channel, args) {
  if (!SCREEN_SEND.has(channel)) return { ok: false, error: 'Канал не разрешён для окна захвата' };
  if (!Array.isArray(args) || args.length !== 2) return { ok: false, error: 'Некорректные аргументы выбора источника' };
  const action = args[0], sourceId = args[1];
  if (action !== 'choose' && action !== 'cancel') return { ok: false, error: 'Недопустимое действие' };
  if (typeof sourceId !== 'string' || sourceId.length > 400) return { ok: false, error: 'Некорректный идентификатор источника' };
  if (action === 'choose' && !SAFE_SOURCE.test(sourceId)) return { ok: false, error: 'Некорректный идентификатор источника' };
  if (action === 'cancel' && sourceId !== '') return { ok: false, error: 'Некорректный идентификатор источника' };
  return { ok: true };
}

module.exports = {
  INTERNAL_INVOKE, INTERNAL_SEND, EVENTS, WEBVIEW_SYNC, WEBVIEW_INVOKE, SCREEN_INVOKE, SCREEN_SEND, ALL_HANDLERS,
  isInternalInvoke: (ch) => INTERNAL_INVOKE.has(ch),
  isInternalSend: (ch) => INTERNAL_SEND.has(ch),
  isEvent: (ch) => EVENTS.has(ch),
  isWebviewInvoke: (ch) => WEBVIEW_INVOKE.has(ch),
  isWebviewSync: (ch) => WEBVIEW_SYNC.has(ch),
  isScreenInvoke: (ch) => SCREEN_INVOKE.has(ch),
  isScreenSend: (ch) => SCREEN_SEND.has(ch),
  validateInternalInvokeArgs,
  validateInternalSendArgs,
  validateWebviewInvokeArgs,
  validateWebviewSyncArgs,
  validateScreenInvokeArgs,
  validateScreenSendArgs,
  validatePlainValue,
};
