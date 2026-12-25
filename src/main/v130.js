'use strict';
// QSDEC Browser 1.3.0 — main-process: проверка загрузок через VirusTotal API v3
const { ipcMain, net } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const safeFs = require('./safe-fs');
const safeNet = require('./safe-net');

let ctx = null;
const VT_API = 'https://www.virustotal.com/api/v3';
const VT_DIRECT_LIMIT = 32 * 1024 * 1024;      // 32 МБ — обычная загрузка
const VT_LARGE_LIMIT = 650 * 1024 * 1024;      // 650 МБ — через upload_url
const UA = 'QSDECBrowser/1.3.0';

async function doFetch(url, opts) {
  const o = Object.assign({}, opts || {});
  const r = await safeNet.safeRequest(String(url || ''), {
    method: o.method || 'GET', headers: o.headers || {}, body: o.body,
    requireHttps: true, maxBytes: 2 * 1024 * 1024, timeoutMs: Number(o.timeoutMs) || 30000, maxRedirects: 2,
  });
  if (!r.ok && r.status === undefined) throw new Error(r.error || 'Ошибка сети');
  return {
    ok: !!r.ok, status: r.status || 0,
    text: async () => (r.body ? r.text() : ''),
    json: async () => { try { return JSON.parse(r.body ? r.text() : '{}'); } catch { return null; } },
  };
}
function safeJson(text) { try { return JSON.parse(text); } catch { return null; } }
function errText(json, res) {
  const m = json && json.error && json.error.message;
  if (res && res.status === 429) return 'Превышен лимит запросов VirusTotal (бесплатный API: 4 запроса в минуту). Повторите позже.';
  return m || ('VirusTotal HTTP ' + (res ? res.status : '?'));
}
async function vtGet(key, url) {
  const res = await doFetch(url, { headers: { 'x-apikey': key, accept: 'application/json', 'User-Agent': UA } });
  const text = await res.text();
  return { status: res.status, ok: res.ok, json: safeJson(text), text };
}
async function vtFileReport(key, sha256) {
  const r = await vtGet(key, VT_API + '/files/' + encodeURIComponent(sha256));
  if (r.status === 404) return { found: false };
  if (!r.ok) return { found: false, error: errText(r.json, r) };
  const attrs = (r.json && r.json.data && r.json.data.attributes) || {};
  return {
    found: true,
    stats: attrs.last_analysis_stats || {},
    name: attrs.meaningful_name || attrs.name || '',
    lastAnalysisDate: attrs.last_analysis_date || 0,
    permalink: 'https://www.virustotal.com/gui/file/' + sha256,
  };
}
async function vtUpload(key, filePath, buf, size) {
  let uploadUrl = VT_API + '/files';
  if (size > VT_DIRECT_LIMIT) {
    if (size > VT_LARGE_LIMIT) return { ok: false, error: 'Файл больше 650 МБ — превышен максимальный лимит VirusTotal (650 МБ).' };
    const u = await vtGet(key, VT_API + '/files/upload_url');
    if (!u.ok || !u.json || !u.json.data) return { ok: false, error: 'Не удалось получить ссылку для загрузки файла больше 32 МБ: ' + errText(u.json, u) + '. Стандартная загрузка VirusTotal — до 32 МБ; большие файлы доступны в зависимости от тарифа API-ключа.' };
    try {
      const uu = new URL(String(u.json.data));
      if (uu.protocol !== 'https:' || !(uu.hostname === 'virustotal.com' || uu.hostname.endsWith('.virustotal.com'))) {
        return { ok: false, error: 'VirusTotal вернул недоверенный адрес загрузки' };
      }
      uploadUrl = uu.toString();
    } catch { return { ok: false, error: 'VirusTotal вернул некорректный адрес загрузки' }; }
  }
  const boundary = '----QSDECVt' + crypto.randomBytes(10).toString('hex');
  const fname = (path.basename(filePath).replace(/["\r\n]/g, '_') || 'file.bin').slice(0, 140);
  const head = Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="' + fname + '"\r\nContent-Type: application/octet-stream\r\n\r\n', 'utf8');
  const tail = Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8');
  const body = Buffer.concat([head, buf, tail]);
  const res = await doFetch(uploadUrl, { method: 'POST', headers: { 'x-apikey': key, accept: 'application/json', 'content-type': 'multipart/form-data; boundary=' + boundary, 'User-Agent': UA }, body });
  const text = await res.text(); const json = safeJson(text);
  if (!res.ok) return { ok: false, error: errText(json, res) };
  const id = json && json.data && json.data.id;
  if (!id) return { ok: false, error: 'VirusTotal не вернул идентификатор проверки' };
  return { ok: true, analysisId: id };
}
async function hashFile(fp, size) {
  if (size <= 48 * 1024 * 1024) { const buf = fs.readFileSync(fp); return { sha256: crypto.createHash('sha256').update(buf).digest('hex'), buf }; }
  const sha256 = await new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256'); const st = fs.createReadStream(fp);
    st.on('data', (d) => h.update(d)); st.on('error', reject); st.on('end', () => resolve(h.digest('hex')));
  });
  return { sha256, buf: null };
}
function register(c) {
  ctx = c;
  ipcMain.handle('downloads:virusTotal', async (_e, { path: filePath, uploadConsent } = {}) => {
    try {
      const rawPath = String(filePath || '').trim();
      if (!rawPath) return { ok: false, error: 'Файл не найден на диске' };
      const pv = safeFs.validatePathString(rawPath, { requireAbsolute: true });
      if (!pv.ok) return { ok: false, error: pv.error };
      let real;
      try { real = fs.realpathSync.native(rawPath); } catch { return { ok: false, error: 'Файл не найден на диске' }; }
      const downloads = Array.isArray(ctx && ctx.store && ctx.store.downloads) ? ctx.store.downloads : [];
      let linked = false;
      for (const d of downloads) {
        if (!d || !d.path) continue;
        try { if (fs.realpathSync.native(String(d.path)).toLowerCase() === real.toLowerCase()) { linked = true; break; } } catch {}
      }
      if (!linked) return { ok: false, error: 'Файл не связан с загрузкой браузера' };
      const st0 = fs.lstatSync(real);
      if (!st0.isFile() || st0.isSymbolicLink()) return { ok: false, error: 'Недопустимый файл' };
      const fp = real;
      const cfg = ((ctx && ctx.store && ctx.store.settings && ctx.store.settings.v10 && ctx.store.settings.v10.downloads) || {});
      if (cfg.vtEnabled !== true) return { ok: false, error: 'Проверка VirusTotal выключена в Настройки → Загрузки' };
      const key = String((ctx.store.getVtApiKey && ctx.store.getVtApiKey()) || cfg.vtApiKey || '').trim();
      if (!key) return { ok: false, error: 'Укажите API-ключ VirusTotal в Настройки → Загрузки' };
      let stat = null; try { stat = fs.statSync(fp); } catch {}
      if (!fp || !stat || !stat.isFile()) return { ok: false, error: 'Файл не найден на диске' };
      const size = stat.size;
      const hashed = await hashFile(fp, size);
      const sha256 = hashed.sha256;
      // 1) Сначала ищем файл в базе VirusTotal по SHA-256 (работает для файлов любого размера, ничего не отправляет).
      const known = await vtFileReport(key, sha256);
      if (known.error && !known.found) return { ok: false, error: known.error };
      if (known.found) return { ok: true, found: true, uploaded: false, sha256, size, stats: known.stats || {}, name: known.name, lastAnalysisDate: known.lastAnalysisDate, permalink: known.permalink };
      // 2) Файл неизвестен — загружаем на анализ в пределах лимитов VirusTotal.
      if (size > VT_LARGE_LIMIT) return { ok: false, error: 'Файл больше 650 МБ — превышен максимальный лимит VirusTotal (650 МБ). Файл неизвестен VirusTotal, загрузка невозможна.' };
      if (uploadConsent !== true) return { ok: false, needConsent: true, found: false, error: 'Требуется подтверждение отправки файла в VirusTotal' };
      if (!hashed.buf) {
        try { hashed.buf = fs.readFileSync(fp); } catch (e) { return { ok: false, error: 'Не удалось прочитать файл для загрузки: ' + String((e && e.message) || e) }; }
      }
      const up = await vtUpload(key, fp, hashed.buf, size);
      if (!up.ok) return { ok: false, error: up.error };
      // 3) Ждём завершения анализа (до ~20 секунд); если не успел — вернём pending.
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 1800));
        const a = await vtGet(key, VT_API + '/analyses/' + encodeURIComponent(up.analysisId));
        if (a.ok && a.json && a.json.data && a.json.data.attributes && a.json.data.attributes.status === 'completed') {
          const rep = await vtFileReport(key, sha256);
          if (rep.found) return { ok: true, found: true, uploaded: true, sha256, size, stats: rep.stats || {}, name: rep.name, lastAnalysisDate: rep.lastAnalysisDate, permalink: rep.permalink };
        }
      }
      return { ok: true, found: false, uploaded: true, pending: true, sha256, size, permalink: 'https://www.virustotal.com/gui/file/' + sha256 };
    } catch (err) {
      return { ok: false, error: 'Ошибка проверки VirusTotal: ' + String((err && err.message) || err) };
    }
  });
}
module.exports = { register };
