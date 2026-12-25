'use strict';
// QSDEC Browser 1.2.0 — main-process: автозаполнение (флаги), антифишинг, забыть сайт, TOTP, ленты, цены, ICS, EPUB
const { ipcMain, app, session, BrowserWindow, dialog, net, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { domainToUnicode } = require('url');
const safeNet = require('./safe-net');
const safeFs = require('./safe-fs');

let ctx = null;
// S-04: EPUB, доступные приложению: выбранные пользователем в этой сессии либо подтверждённые нативным диалогом.
const issuedEpubs = new Set();
const v12 = () => { try { return (ctx.store.settings && ctx.store.settings.v12) || {}; } catch { return {}; } };
const baseV11 = () => { try { return (ctx.store.settings && ctx.store.settings.v11) || {}; } catch { return {}; } };

function decodeXml(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return m; } })
    .replace(/&#(\d+);/g, (m, d) => { try { return String.fromCodePoint(Number(d)); } catch { return m; } });
}
function stripTags(html) {
  return decodeXml(String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section|article)>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\r]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function fetchText(url, timeoutMs) {
  const r = await safeNet.safeRequest(String(url || '').trim(), {
    maxBytes: 2 * 1024 * 1024, timeoutMs: timeoutMs || 20000,
    headers: { 'User-Agent': 'Mozilla/5.0 QSDECBrowser/1.4' },
  });
  if (!r.ok) throw new Error(r.status ? ('HTTP ' + r.status) : (r.error || 'Ошибка запроса'));
  return r.text();
}

// ---------------- ZIP / EPUB ----------------
// SEC-04: жёсткие лимиты распаковки ZIP/EPUB до выделения памяти (защита от zip-bomb).
const ZIP_LIMITS = { maxEntries: 2000, maxEntryBytes: 8 * 1024 * 1024, maxTotalBytes: 64 * 1024 * 1024, maxRatio: 200 };
function readZipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) { if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('Файл не является ZIP/EPUB');
  const count = buf.readUInt16LE(eocd + 10); let off = buf.readUInt32LE(eocd + 16);
  if (count > ZIP_LIMITS.maxEntries) throw new Error('Архив содержит слишком много записей');
  const entries = {};
  let totalUncompressed = 0;
  for (let i = 0; i < count && off + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28); const extraLen = buf.readUInt16LE(off + 30); const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.slice(off + 46, off + 46 + nameLen).toString('utf8');
    if (localOff + 30 <= buf.length) {
      const lNameLen = buf.readUInt16LE(localOff + 26); const lExtraLen = buf.readUInt16LE(localOff + 28);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const data = buf.slice(dataStart, Math.min(buf.length, dataStart + compSize));
      let content = null;
      if (method === 0) content = data;
      else if (method === 8) {
        if (compSize <= 0 && data.length === 0) content = Buffer.alloc(0);
        else {
          try { content = zlib.inflateRawSync(data, { maxOutputLength: ZIP_LIMITS.maxEntryBytes + 1 }); }
          catch { throw new Error('Архив превышает допустимые лимиты распаковки'); }
        }
      }
      if (content) {
        if (content.length > ZIP_LIMITS.maxEntryBytes) throw new Error('Файл внутри архива слишком большой');
        // Аномальный коэффициент сжатия (кроме крошечных записей).
        if (method === 8 && content.length > 256 * 1024 && compSize > 0 && content.length / compSize > ZIP_LIMITS.maxRatio) {
          throw new Error('Подозрительный коэффициент сжатия в архиве');
        }
        totalUncompressed += content.length;
        if (totalUncompressed > ZIP_LIMITS.maxTotalBytes) throw new Error('Суммарный распакованный объём архива превышает лимит');
        if (!/\/$/.test(name)) entries[name] = content;
      }
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}
function epubMediaType(opfText, id) {
  const re = /<item\b[^>]*>/gi; let m;
  while ((m = re.exec(opfText))) {
    const tag = m[0];
    const idm = tag.match(/\bid\s*=\s*"([^"]+)"/i);
    if (idm && idm[1] === id) { const t = tag.match(/\bmedia-type\s*=\s*"([^"]+)"/i); const h = tag.match(/\bhref\s*=\s*"([^"]+)"/i); return { mediaType: t ? t[1] : '', href: h ? decodeXml(h[1]) : '' }; }
  }
  return null;
}
function parseEpub(buf) {
  const entries = readZipEntries(buf);
  let opfPath = '';
  try { const container = entries['META-INF/container.xml'].toString('utf8'); const m = container.match(/full-path\s*=\s*"([^"]+)"/i); if (m) opfPath = decodeXml(m[1]); } catch {}
  if (!opfPath || !entries[opfPath]) {
    const k = Object.keys(entries).find((n) => /\.opf$/i.test(n)); if (k) opfPath = k;
  }
  if (!opfPath || !entries[opfPath]) throw new Error('В EPUB не найден OPF-файл');
  const opf = entries[opfPath].toString('utf8');
  const baseDir = path.posix.dirname(opfPath);
  const resolve = (href) => { let h = String(href || '').split('#')[0]; try { h = decodeURIComponent(h); } catch {} h = h.replace(/^\/+/, ''); return path.posix.normalize(baseDir === '.' ? h : path.posix.join(baseDir, h)); };
  const title = decodeXml(stripTags((opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) || [])[1] || '')).trim() || 'Без названия';
  const author = decodeXml(stripTags((opf.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || [])[1] || '')).trim() || '';
  const manifest = {};
  { const re = /<item\b[^>]*>/gi; let m; while ((m = re.exec(opf))) { const tag = m[0]; const id = (tag.match(/\bid\s*=\s*"([^"]+)"/i) || [])[1]; const href = (tag.match(/\bhref\s*=\s*"([^"]+)"/i) || [])[1]; const mt = (tag.match(/\bmedia-type\s*=\s*"([^"]+)"/i) || [])[1] || ''; if (id && href) manifest[id] = { path: resolve(decodeXml(href)), mediaType: mt }; } }
  const spine = []; { const re = /<itemref\b[^>]*idref\s*=\s*"([^"]+)"/gi; let m; while ((m = re.exec(opf))) spine.push(m[1]); }
  let order = spine.filter((id) => manifest[id]).map((id) => manifest[id].path);
  if (!order.length) order = Object.keys(manifest).map((k) => manifest[k]).filter((x) => /x?html/i.test(x.mediaType) || /\.x?html?$/i.test(x.path)).map((x) => x.path);
  const chapters = []; let total = 0;
  for (const fp of order) {
    const raw = entries[fp]; if (!raw) continue;
    if (total > 1600000 || chapters.length >= 200) break;
    const xhtml = raw.toString('utf8');
    let chTitle = (xhtml.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) || xhtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
    chTitle = decodeXml(stripTags(chTitle)).replace(/\s+/g, ' ').trim().slice(0, 160);
    const text = stripTags(xhtml); if (!text || text.length < 2) continue;
    const chunk = text.slice(0, 120000).split(/\n+/).map((p) => p.trim()).filter(Boolean);
    const html = (chTitle ? '<h3>' + esc(chTitle) + '</h3>' : '') + chunk.map((p) => '<p>' + esc(p) + '</p>').join('');
    total += html.length;
    chapters.push({ title: chTitle || ('Глава ' + (chapters.length + 1)), html });
  }
  if (!chapters.length) throw new Error('В EPUB не найден текст');
  return { title, author, chapters };
}

// ---------------- TOTP ----------------
// SEC-07: без safeStorage секреты НЕ пишутся на диск (только память до конца сеанса).
let totpMemory = [];
function totpStorageAvailable() {
  try { return !!(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()); } catch { return false; }
}
function totpFile() { return path.join(ctx.getProfileDir(), 'v12-totp.enc'); }
function totpLoad() {
  if (!totpStorageAvailable()) return totpMemory.map((x) => Object.assign({}, x));
  try {
    const raw = fs.readFileSync(totpFile());
    let txt = '';
    try { txt = safeStorage.decryptString(raw); } catch { txt = raw.toString('utf8'); }
    const a = JSON.parse(txt);
    if (!Array.isArray(a)) return [];
    // Безопасная миграция старого открытого JSON: пересохраняем зашифрованно.
    if (txt === raw.toString('utf8')) { try { totpSave(a); } catch {} }
    return a;
  } catch { return []; }
}
function totpSave(list) {
  const arr = Array.isArray(list) ? list : [];
  if (!totpStorageAvailable()) {
    totpMemory = arr.map((x) => Object.assign({}, x));
    return { persisted: false, warning: 'Системное хранилище секретов недоступно — TOTP-записи хранятся только в памяти до завершения сеанса' };
  }
  if (!arr.length) { try { if (fs.existsSync(totpFile())) fs.unlinkSync(totpFile()); } catch {} return { persisted: true }; }
  const data = safeStorage.encryptString(JSON.stringify(arr));
  fs.writeFileSync(totpFile(), data, { mode: 0o600 });
  try { fs.chmodSync(totpFile(), 0o600); } catch {}
  return { persisted: true };
}
function b32decode(str) {
  let s = String(str || '').toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, ''); if (!s || !/^[A-Z2-7]+$/.test(s)) return null;
  const map = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of s) bits += map.indexOf(ch).toString(2).padStart(5, '0');
  const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totpCode(secret) {
  const key = b32decode(secret); if (!key || key.length < 10) return null;
  const t = Math.floor(Date.now() / 1000 / 30); const buf = Buffer.alloc(8); buf.writeUInt32BE(Math.floor(t / 0x100000000), 0); buf.writeUInt32BE(t >>> 0, 4);
  const h = crypto.createHmac('sha1', key).update(buf).digest(); const off = h[h.length - 1] & 0x0f;
  const num = ((h[off] & 0x7f) << 24 | h[off + 1] << 16 | h[off + 2] << 8 | h[off + 3]) % 1000000;
  return String(num).padStart(6, '0');
}
function totpRemaining() { return 30 - (Math.floor(Date.now() / 1000) % 30); }

// ---------------- Антифишинг ----------------
const BRANDS = [
  ['sberbank.ru', 'Сбербанк', ['sberbank', 'sber', 'сбербанк', 'сбер']], ['tinkoff.ru', 'Т-Банк', ['tinkoff', 'tbank', 'тинькофф']],
  ['alfabank.ru', 'Альфа-Банк', ['alfabank', 'alfa', 'альфабанк']], ['vtb.ru', 'ВТБ', ['vtb', 'втб']], ['gazprombank.ru', 'Газпромбанк', ['gazprombank']],
  ['gosuslugi.ru', 'Госуслуги', ['gosuslugi', 'госуслуги']], ['nalog.ru', 'ФНС', ['nalog', 'налог']], ['mos.ru', 'Мос.ру', ['mos']],
  ['vk.com', 'ВКонтакте', ['vk', 'вконтакте']], ['ok.ru', 'Одноклассники', ['ok', 'одноклассники']], ['mail.ru', 'Mail.ru', ['mail']],
  ['yandex.ru', 'Яндекс', ['yandex', 'яндекс', 'ya']], ['google.com', 'Google', ['google', 'гугл']], ['youtube.com', 'YouTube', ['youtube', 'ютуб']],
  ['ozon.ru', 'Ozon', ['ozon', 'озон']], ['wildberries.ru', 'Wildberries', ['wildberries', 'вайлдберриз']], ['avito.ru', 'Авито', ['avito', 'авито']],
  ['telegram.org', 'Telegram', ['telegram', 'телеграм']], ['t.me', 'Telegram', ['telegram']], ['whatsapp.com', 'WhatsApp', ['whatsapp', 'ватсап']],
  ['github.com', 'GitHub', ['github', 'гитхаб']], ['microsoft.com', 'Microsoft', ['microsoft', 'майкрософт']], ['apple.com', 'Apple', ['apple', 'эпл']],
  ['paypal.com', 'PayPal', ['paypal', 'пейпал']], ['steampowered.com', 'Steam', ['steam', 'стим']], ['instagram.com', 'Instagram', ['instagram', 'инстаграм']],
  ['tiktok.com', 'TikTok', ['tiktok', 'тикток']], ['sbermarket.ru', 'СберМаркет', ['sbermarket']], ['dns-shop.ru', 'DNS', ['dns', 'днс']],
];
const CONFUSE = { 'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b' };
function normalizeLabel(s) {
  let x = String(s || '').toLowerCase(); x = Array.from(x).map((c) => CONFUSE[c] || c).join(''); x = x.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/[^a-z0-9]/g, ''); return x;
}
function levenshtein(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m; const dp = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) { let prev = dp[0]; dp[0] = i; for (let j = 1; j <= n; j++) { const tmp = dp[j]; dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = tmp; } }
  return dp[n];
}
function phishingCheck(hostRaw) {
  const rawHost = String(hostRaw || '').trim().toLowerCase().replace(/\.$/, '');
  if (!rawHost) return { ok: true, risk: false };
  let uni = rawHost; try { uni = domainToUnicode(rawHost) || rawHost; } catch {}
  const hasPuny = rawHost.split('.').some((l) => l.startsWith('xn--'));
  const official = (h) => BRANDS.some(([dom]) => h === dom || h.endsWith('.' + dom));
  if (official(rawHost) || official(uni)) return { ok: true, risk: false };
  for (const [dom, brand, labels] of BRANDS) {
    const parts = uni.toLowerCase().split('.'); const core = parts.length > 2 ? parts[parts.length - 2] : parts[0]; const coreN = normalizeLabel(core);
    for (const lab of labels) {
      const lN = normalizeLabel(lab); if (!lN) continue;
      if (coreN === lN) return { ok: true, risk: true, brand, decoded: uni, reason: 'lookalike', message: 'Домен «' + uni + '» имитирует ' + brand + ' (' + dom + ')' };
      const dist = levenshtein(coreN, lN);
      if ((lN.length >= 4 && dist === 1) || (lN.length >= 7 && dist === 2)) return { ok: true, risk: true, brand, decoded: uni, reason: 'typo', message: 'Домен «' + uni + '» похож на ' + brand + ' (' + dom + ') — возможна опечатка или подделка' };
      if (lN.length >= 4 && coreN.includes(lN) && coreN !== lN && coreN.length <= lN.length + 10) return { ok: true, risk: true, brand, decoded: uni, reason: 'brand-sub', message: 'Домен «' + uni + '» содержит название ' + brand + ' (' + dom + ')' };
    }
  }
  if (hasPuny) return { ok: true, risk: true, reason: 'punycode', decoded: uni, message: 'Домен «' + uni + '» закодирован через Punycode — проверьте адрес перед вводом данных' };
  return { ok: true, risk: false };
}

// ---------------- Забыть сайт ----------------
async function forgetSite(hostRaw) {
  const host = String(hostRaw || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '').replace(/\.$/, '');
  if (!host || !host.includes('.')) return { ok: false, error: 'Укажите домен, например example.com' };
  const matchHost = (h) => { const x = String(h || '').toLowerCase().replace(/^www\./, ''); return x === host || x.endsWith('.' + host); };
  const matchUrl = (u) => { try { return matchHost(new URL(String(u)).hostname); } catch { return false; } };
  let removedCookies = 0;
  try {
    const ses = session.defaultSession;
    const all = await ses.cookies.get({});
    for (const c of all) {
      const d = String(c.domain || '').toLowerCase().replace(/^\./, '').replace(/^www\./, '');
      if (d === host || d.endsWith('.' + host)) {
        const url = 'http' + (c.secure ? 's' : '') + '://' + String(c.domain || '').replace(/^\./, '') + (c.path || '/');
        try { await ses.cookies.remove(url, c.name); removedCookies++; } catch {}
      }
    }
    try { await ses.clearStorageData({ origins: ['http://' + host, 'https://' + host, 'http://www.' + host, 'https://www.' + host], storages: ['localstorage', 'indexdb', 'cookies', 'websql', 'serviceworkers', 'cachestorage'] }); } catch {}
  } catch {}
  let removedHistory = 0;
  try {
    const store = ctx.store; const before = store.history.length;
    store.history = store.history.filter((h) => !matchHost(h.host) && !matchUrl(h.url));
    removedHistory = before - store.history.length;
    if (removedHistory) store._write('history.json', store.history);
  } catch {}
  try {
    const st = ctx.store.settings; if (st) {
      if (st.v10 && st.v10.privacy && st.v10.privacy.permissions) { for (const o of Object.keys(st.v10.privacy.permissions)) { if (matchHost(o)) delete st.v10.privacy.permissions[o]; } }
      if (st.v10 && st.v10.privacy && Array.isArray(st.v10.privacy.permLog)) st.v10.privacy.permLog = st.v10.privacy.permLog.filter((x) => !matchHost(x.origin));
      if (st.zoomPerSite) { for (const h of Object.keys(st.zoomPerSite)) { if (matchHost(h)) delete st.zoomPerSite[h]; } }
      if (st.v11 && Array.isArray(st.v11.siteRules)) st.v11.siteRules = st.v11.siteRules.filter((r) => !matchHost(String(r.pattern || '').replace(/^\*\./, '')));
      if (st.v11 && st.v11.highlights) { for (const u of Object.keys(st.v11.highlights)) { if (matchUrl(u)) delete st.v11.highlights[u]; } }
      if (st.privacy && typeof st.privacy.aiPageAccess === 'object') { for (const h of Object.keys(st.privacy.aiPageAccess)) { if (matchHost(h)) delete st.privacy.aiPageAccess[h]; } }
      ctx.store.updateSettings({});
      try { ctx.broadcast('settings:changed', ctx.store.settings); } catch {}
    }
  } catch {}
  return { ok: true, host, removedHistory, removedCookies };
}

// ---------------- Регистрация ----------------
function register(c) {
  ctx = c;

  ipcMain.on('qsdec:get-v12flags', (e, url) => {
    try {
      const pr = (v12().privacy || {});
      const out = { autofill: pr.autofill === true, autofillData: pr.autofillData || {}, vaultUnlocked: false, vaultAutofill: [] };
      try {
        const enabled = !!(ctx.store && ctx.store.settings && ctx.store.settings.passwords && ctx.store.settings.passwords.enabled === true);
        const ex = require('./extras');
        if (enabled && ex && typeof ex.getVault === 'function') {
          const v = ex.getVault();
          const st = v.status();
          if (st && st.unlocked) { out.vaultUnlocked = true; out.vaultAutofill = v.match(url); }
        }
      } catch {}
      e.returnValue = out;
    } catch { e.returnValue = {}; }
  });

  ipcMain.handle('v12:hashPin', (_e, { pin } = {}) => crypto.createHash('sha256').update('qsdec-site-block:' + String(pin || '')).digest('hex'));

  ipcMain.handle('v12:phishingCheck', (_e, { host } = {}) => { try { return phishingCheck(host); } catch (err) { return { ok: false, risk: false, error: String((err && err.message) || err) }; } });

  ipcMain.handle('v12:forgetSite', async (_e, { host } = {}) => { try { return await forgetSite(host); } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });

  // ---- TOTP ----
  ipcMain.handle('v12:totpList', () => {
    try {
      const list = totpLoad(); const rem = totpRemaining();
      return list.map((x) => ({ id: x.id, name: x.name, issuer: x.issuer || '', code: totpCode(x.secret) || '------', remaining: rem, period: 30 }));
    } catch { return []; }
  });
  ipcMain.handle('v12:totpAdd', (_e, { name, secret } = {}) => {
    try {
      const n = String(name || '').trim().slice(0, 80); if (!n) return { ok: false, error: 'Введите название' };
      const key = b32decode(secret); if (!key || key.length < 10) return { ok: false, error: 'Некорректный секрет: нужен Base32 (A–Z, 2–7), минимум 16 символов' };
      const list = totpLoad();
      if (list.length >= 100) return { ok: false, error: 'Слишком много записей' };
      list.push({ id: crypto.randomBytes(5).toString('hex'), name: n, secret: String(secret || '').toUpperCase().replace(/\s+/g, '') });
      const sr = totpSave(list); return Object.assign({ ok: true }, sr || {});
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v12:totpDelete', (_e, { id } = {}) => { try { const sr = totpSave(totpLoad().filter((x) => x.id !== id)); return Object.assign({ ok: true }, sr || {}); } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });

  // ---- Ленты (подкасты / RSS) ----
  ipcMain.handle('v12:fetchFeed', async (_e, { url } = {}) => {
    try {
      const raw = await fetchText(url, 20000);
      const feedTitle = decodeXml(stripTags(((raw.match(/<channel[^>]*>[\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/i) || raw.match(/<feed[^>]*>[\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ''))).trim().slice(0, 180);
      const items = []; const re = /<(item|entry)\b[\s\S]*?<\/\1>/gi; let m;
      while ((m = re.exec(raw)) && items.length < 60) {
        const blk = m[0];
        const title = decodeXml(stripTags(((blk.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ''))).trim().slice(0, 220) || 'Без названия';
        let link = decodeXml((((blk.match(/<link[^>]*rel\s*=\s*"alternate"[^>]*href\s*=\s*"([^"]+)"/i) || blk.match(/<link[^>]*href\s*=\s*"([^"]+)"/i) || [])[1]) || ((blk.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '')).trim());
        let audio = decodeXml((((blk.match(/<enclosure[^>]*url\s*=\s*"([^"]+)"/i) || blk.match(/<link[^>]*rel\s*=\s*"enclosure"[^>]*href\s*=\s*"([^"]+)"/i) || [])[1]) || '')).trim();
        const descRaw = (blk.match(/<(?:description|summary|content:encoded)[^>]*>([\s\S]*?)<\/(?:description|summary|content:encoded)>/i) || [])[1] || '';
        const desc = decodeXml(stripTags(descRaw)).slice(0, 420);
        const dateRaw = (blk.match(/<(?:pubDate|published|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i) || [])[1] || '';
        const dt = dateRaw ? new Date(dateRaw.trim()) : null; const date = dt && !isNaN(dt.getTime()) ? dt.toLocaleDateString() : '';
        items.push({ title, link: /^https?:\/\//i.test(link) ? link : '', audio: /^https?:\/\//i.test(audio) ? audio : '', description: desc, date });
      }
      return { ok: true, title: feedTitle || 'Лента', items };
    } catch (err) { return { ok: false, error: String((err && err.message) || err), items: [] }; }
  });

  // ---- Цена на странице ----
  ipcMain.handle('v12:fetchPrice', async (_e, { url } = {}) => {
    try {
      const raw = await fetchText(url, 20000);
      let currency = '';
      const cm = raw.match(/"priceCurrency"\s*:\s*"([A-Za-z]{3})"/i) || raw.match(/property\s*=\s*"(?:og|product):price:currency"\s+content\s*=\s*"([A-Za-z]{3})"/i) || raw.match(/itemprop\s*=\s*"priceCurrency"\s+content\s*=\s*"([A-Za-z]{3})"/i);
      if (cm) currency = cm[1].toUpperCase();
      if (!currency) { if (/₽|руб\.?/i.test(raw)) currency = 'RUB'; else if (/\$/.test(raw)) currency = 'USD'; else if (/€/.test(raw)) currency = 'EUR'; }
      const pats = [
        /itemprop\s*=\s*"price"\s*[^>]*content\s*=\s*"([^"]+)"/i, /content\s*=\s*"([^"]+)"\s*[^>]*itemprop\s*=\s*"price"/i,
        /property\s*=\s*"(?:og|product):price:amount"\s*[^>]*content\s*=\s*"([^"]+)"/i, /content\s*=\s*"([^"]+)"\s*[^>]*property\s*=\s*"(?:og|product):price:amount"/i,
        /"price"\s*:\s*"?([\d\s]+(?:[.,]\d{1,2})?)"?/i, /data-price\s*=\s*"([\d\s]+(?:[.,]\d{1,2})?)"/i,
      ];
      for (const re of pats) { const m = raw.match(re); if (!m) continue; const num = Number(String(m[1]).replace(/\s/g, '').replace(',', '.').replace(/[^\d.]/g, '')); if (Number.isFinite(num) && num > 0 && num < 1e12) return { ok: true, price: num, currency: currency || 'RUB' }; }
      return { ok: false, error: 'Цена на странице не найдена (возможно, магазин подгружает её скриптом)' };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });

  // ---- ICS ----
  ipcMain.handle('v12:fetchIcs', async (_e, { url } = {}) => {
    try {
      let raw = await fetchText(url, 20000);
      raw = raw.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').replace(/\r/g, '\n');
      const events = []; const re = /BEGIN:VEVENT([\s\S]*?)END:VEVENT/g; let m;
      const unesc = (s) => decodeXml(String(s || '').replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\')).trim();
      const parseDT = (val) => {
        const v = String(val || '').trim(); const m2 = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
        if (!m2) return null;
        const d = { date: m2[1] + '-' + m2[2] + '-' + m2[3], time: m2[4] ? m2[4] + ':' + m2[5] : '' };
        if (m2[7] === 'Z' && m2[4]) { const dt = new Date(Date.UTC(+m2[1], +m2[2] - 1, +m2[3], +m2[4], +m2[5], +(m2[6] || 0))); return { date: dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0'), time: String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0') }; }
        return d;
      };
      while ((m = re.exec(raw)) && events.length < 400) {
        const blk = m[1]; const get = (name) => { const r = blk.match(new RegExp('^' + name + '[^:]*:(.*)$', 'm')); return r ? r[1] : ''; };
        const dt = parseDT(get('DTSTART')); if (!dt) continue;
        const title = unesc(get('SUMMARY')) || 'Событие';
        const uid = unesc(get('UID')) || (dt.date + title);
        events.push({ id: 'ics_' + crypto.createHash('md5').update(uid + dt.date + dt.time).digest('hex').slice(0, 10), title: title.slice(0, 200), date: dt.date, time: dt.time, location: unesc(get('LOCATION')).slice(0, 160), note: unesc(get('DESCRIPTION')).slice(0, 300) });
      }
      return { ok: true, events };
    } catch (err) { return { ok: false, error: String((err && err.message) || err), events: [] }; }
  });

  // ---- EPUB ----
  // S-04: отклоняем symlink/junction в любой компоненте пути (защита от подмены файла книги).
  function hasReparseComponent(absPath) {
    try {
      let cur = path.parse(absPath).root;
      const rest = absPath.slice(cur.length).split(/[\\/]+/).filter(Boolean);
      for (const part of rest) {
        cur = path.join(cur, part);
        const st = fs.lstatSync(cur);
        if (st.isSymbolicLink()) return true;
      }
      return false;
    } catch { return true; }
  }
  function parseEpubFile(fp) {
    const st = fs.statSync(fp); if (st.size > 80 * 1024 * 1024) throw new Error('Файл EPUB больше 80 МБ');
    const book = parseEpub(fs.readFileSync(fp));
    return { ok: true, title: book.title, author: book.author, path: fp, chapters: book.chapters };
  }
  ipcMain.handle('v12:epubPick', async (e) => {
    try {
      const win = BrowserWindow.fromWebContents(e.sender);
      const r = await dialog.showOpenDialog(win, { title: 'Выберите книгу EPUB', properties: ['openFile'], filters: [{ name: 'EPUB', extensions: ['epub'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      const picked = safeFs.validatePathString(r.filePaths[0], { requireAbsolute: true });
      if (!picked.ok) return { ok: false, error: picked.error };
      if (path.extname(picked.value).toLowerCase() !== '.epub') return { ok: false, error: 'Допустимы только файлы EPUB' };
      if (hasReparseComponent(picked.value)) return { ok: false, error: 'Символические ссылки и junction запрещены' };
      const real = fs.realpathSync.native(picked.value);
      const stPicked = fs.lstatSync(real);
      if (!stPicked.isFile() || stPicked.isSymbolicLink()) return { ok: false, error: 'Недопустимый файл книги' };
      const res = parseEpubFile(real);
      issuedEpubs.add(real);
      const id = crypto.createHash('md5').update(real).digest('hex').slice(0, 10);
      return { ok: true, meta: { id, title: res.title, author: res.author, path: real, addedAt: Date.now() }, chapters: res.chapters };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  ipcMain.handle('v12:epubOpen', async (e, { path: fp } = {}) => {
    try {
      const pv = safeFs.validatePathString(fp, { requireAbsolute: true });
      if (!pv.ok) return { ok: false, error: pv.error };
      if (path.extname(pv.value).toLowerCase() !== '.epub') return { ok: false, error: 'Допустимы только файлы EPUB' };
      if (hasReparseComponent(pv.value)) return { ok: false, error: 'Символические ссылки и junction запрещены' };
      const real = fs.realpathSync.native(pv.value);
      const st = fs.lstatSync(real);
      if (!st.isFile() || st.isSymbolicLink()) return { ok: false, error: 'Недопустимый файл книги' };
      if (!issuedEpubs.has(real)) {
        const parent = e && e.sender ? BrowserWindow.fromWebContents(e.sender) : null;
        const opts = {
          type: 'question', title: 'Открытие книги EPUB', message: 'Разрешить доступ к файлу книги?',
          detail: real, buttons: ['Открыть', 'Отмена'], defaultId: 1, cancelId: 1, noLink: true,
        };
        let r; try { r = parent ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts); } catch { r = { response: 1 }; }
        if (!r || r.response !== 0) return { ok: false, canceled: true, error: 'Доступ к файлу книги не подтверждён' };
        issuedEpubs.add(real);
      }
      return parseEpubFile(real);
    } catch { return { ok: false, error: 'Файл книги не найден (возможно, перемещён)' }; }
  });
}

module.exports = { register, _test: { readZipEntries, parseEpub, ZIP_LIMITS, totpLoad, totpSave, totpFile, _resetTotpMemory: () => { totpMemory = []; } } };
