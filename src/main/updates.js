'use strict';
// QSDEC Browser 1.5.0 — безопасная система обновлений.
// Источник фиксирован: GitHub Releases официального репозитория проекта (src/shared/project-meta.js).
// Renderer не передаёт URL, SHA-256 или путь установки — всё берётся из доверенного состояния main-процесса.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { app, net } = require('electron');
const policy = require('./update-policy');
const safeNet = require('./safe-net');
const platformInfo = require('./platform');

const UA = 'QSDECBrowser/1.5.0';
let ctx = null;
const state = {
  lastCheck: 0,
  last: null,
  downloaded: null,
  busy: false,
  installing: false,
};

function broadcast(channel, payload) {
  try { if (ctx && typeof ctx.broadcast === 'function') ctx.broadcast(channel, payload); } catch {}
}

function profileStore() {
  try { return ctx && ctx.store; } catch { return null; }
}

function updateDir() {
  return path.resolve(app.getPath('temp'), 'qsdec-update');
}

function isInside(parent, child) {
  const p = path.resolve(parent);
  const c = path.resolve(child);
  return c === p || c.startsWith(p + path.sep);
}

function configure(context) {
  if (context) ctx = context;
}

function platformOk() {
  return policy.isCompatiblePlatform(process.platform, process.arch);
}

async function checkUpdates() {
  try {
    if (!platformOk()) return { ok: false, error: 'Обновления поддерживаются для Windows x64, Linux x64/arm64 и macOS x64/arm64' };
    const res = await safeNet.safeRequest(policy.TRUSTED_FEED, {
      headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      requireHttps: true, maxBytes: 2 * 1024 * 1024, timeoutMs: 20000, maxRedirects: 3,
    });
    const finalUrl = String(res.url || policy.TRUSTED_FEED);
    let finalHost = '';
    try { finalHost = new URL(finalUrl).hostname.toLowerCase(); } catch {}
    if (!finalHost || (finalHost !== 'api.github.com' && finalHost !== 'github.com')) {
      return { ok: false, error: 'Недоверенный адрес манифеста обновлений' };
    }
    if (!res.ok) return { ok: false, error: res.status ? ('HTTP ' + res.status) : (res.error || 'Не удалось проверить обновления') };
    let j = null;
    try { j = JSON.parse(res.text()); } catch { return { ok: false, error: 'Повреждённый манифест обновлений' }; }
    if (!j || typeof j !== 'object') return { ok: false, error: 'Повреждённый манифест обновлений' };
    const latest = policy.normalizeVersion(j.tag_name || j.version);
    if (!latest) return { ok: false, error: 'В манифесте указана некорректная версия' };
    const current = app.getVersion();
    const available = policy.compareVersions(latest, current) > 0;
    let asset = null;
    let assetError = '';
    if (available) {
      const picked = policy.selectReleaseAsset(j.assets, latest, process.platform, process.arch);
      if (!picked.ok) { assetError = picked.error; return { ok: false, error: picked.error }; }
      asset = picked.asset;
    }
    const pageUrl = policy.isTrustedReleasePage(j.html_url)
      ? String(j.html_url)
      : (policy.TRUSTED_RELEASES_PAGE + '/tag/v' + latest);
    const pub = {
      ok: true,
      current,
      latest,
      available,
      notes: policy.sanitizeNote(j.body || j.notes || ''),
      sha256: asset ? asset.sha256 : '',
      assetName: asset ? asset.name : '',
      size: asset ? asset.size : 0,
      pageUrl,
      url: pageUrl,
      feed: policy.TRUSTED_FEED,
      ...(assetError ? { assetError } : {}),
    };
    state.lastCheck = Date.now();
    state.last = { ...pub, asset };
    if (state.downloaded && state.downloaded.version !== latest) state.downloaded = null;
    try {
      const st = profileStore();
      if (st && typeof st.updateSettings === 'function') st.updateSettings({ updates: { latestVersion: latest, lastCheck: state.lastCheck } });
    } catch {}
    return pub;
  } catch (err) {
    return { ok: false, error: 'Не удалось проверить обновления: ' + String((err && err.message) || err) };
  }
}

async function downloadUpdate() {
  if (state.busy) return { ok: false, error: 'Обновление уже загружается' };
  if (state.installing) return { ok: false, error: 'Обновление уже устанавливается' };
  try {
    if (!platformOk()) return { ok: false, error: 'Обновления поддерживаются для Windows x64, Linux x64/arm64 и macOS x64/arm64' };
    const last = state.last;
    if (!last || !last.available || !last.asset) return { ok: false, error: 'Нет доступного обновления. Сначала выполните проверку обновлений.' };
    const asset = last.asset;
    if (!policy.isTrustedAssetUrl(asset.url)) return { ok: false, error: 'Недоверенный адрес загрузки обновления' };
    const expected = policy.validateSha256(asset.sha256);
    if (!expected) return { ok: false, error: 'В манифесте отсутствует обязательный SHA-256' };
    if (!/^[A-Za-z0-9._ -]{1,140}\.(exe|dmg|zip|AppImage|tar\.gz)$/i.test(asset.name)) return { ok: false, error: 'Недопустимое имя файла обновления' };
    if (!Number.isFinite(asset.size) || asset.size <= 0 || asset.size > policy.MAX_UPDATE_BYTES) return { ok: false, error: 'Недопустимый размер установщика' };
    state.busy = true;
    state.downloaded = null;
    broadcast('v13:update-progress', { stage: 'download', percent: 0 });
    const res = await safeNet.safeRequestStream(asset.url, {
      headers: { 'User-Agent': UA }, requireHttps: true, maxRedirects: 5, timeoutMs: 120000,
    });
    if (!res.ok) return { ok: false, error: res.error || 'Не удалось загрузить обновление' };
    if (!policy.isTrustedFinalUrl(res.url)) { try { res.stream.destroy(); } catch {} return { ok: false, error: 'Перенаправление загрузки на недоверенный адрес отклонено' }; }
    if (res.status < 200 || res.status >= 300) { try { res.stream.destroy(); } catch {} return { ok: false, error: 'HTTP ' + res.status }; }
    const clen = Number(res.headers && res.headers['content-length'] ? res.headers['content-length'] : 0);
    if (Number.isFinite(clen) && clen > policy.MAX_UPDATE_BYTES) { try { res.stream.destroy(); } catch {} return { ok: false, error: 'Установщик обновления слишком большой' }; }
    if (Number.isFinite(clen) && clen > 0 && clen !== asset.size) { try { res.stream.destroy(); } catch {} return { ok: false, error: 'Размер установщика не совпал с манифестом' }; }
    const dir = updateDir();
    fs.mkdirSync(dir, { recursive: true });
    const finalPath = path.join(dir, asset.name);
    if (!isInside(dir, finalPath)) return { ok: false, error: 'Недопустимый путь обновления' };
    const partPath = finalPath + '.part';
    try { fs.rmSync(partPath, { force: true }); } catch {}
    const hash = crypto.createHash('sha256');
    let total = 0;
    const fd = fs.openSync(partPath, 'w');
    try {
      for await (const value of res.stream) {
        const chunk = Buffer.from(value);
        total += chunk.length;
        if (total > policy.MAX_UPDATE_BYTES) throw new Error('Установщик обновления слишком большой');
        hash.update(chunk);
        fs.writeSync(fd, chunk);
      }
    } finally {
      try { fs.closeSync(fd); } catch {}
    }
    if (total !== asset.size) { try { fs.rmSync(partPath, { force: true }); } catch {} return { ok: false, error: 'Размер загруженного установщика не совпал с манифестом' }; }
    const actual = hash.digest('hex');
    if (actual !== expected) { try { fs.rmSync(partPath, { force: true }); } catch {} return { ok: false, error: 'Контрольная сумма обновления не совпала' }; }
    fs.renameSync(partPath, finalPath);
    state.downloaded = { path: finalPath, sha256: actual, size: total, name: asset.name, version: last.latest, verifiedAt: Date.now() };
    broadcast('v13:update-progress', { stage: 'downloaded', percent: 100, name: asset.name });
    return { ok: true, sha256: actual, size: total, name: asset.name };
  } catch (err) {
    try { if (state.downloaded && state.downloaded.path) fs.rmSync(state.downloaded.path + '.part', { force: true }); } catch {}
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    state.busy = false;
  }
}

// Проверка Authenticode фиксированной командой PowerShell без ExecutionPolicy Bypass.
// Путь передаётся через переменную окружения, а не подстановкой в текст команды.
const AUTH_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$f = $env:QSDEC_AUTH_FILE",
  "if (-not $f -or -not (Test-Path -LiteralPath $f)) { Write-Output 'ERROR:no-file'; exit 3 }",
  "$s = Get-AuthenticodeSignature -LiteralPath $f",
  "if ($s.Status -eq 'NotSigned') { Write-Output 'UNSIGNED'; exit 0 }",
  "if ($s.Status -eq 'Valid') { $c = $s.SignerCertificate; Write-Output ('VALID:' + $c.Thumbprint + ':' + $c.Subject); exit 0 }",
  "Write-Output ('INVALID:' + $s.Status); exit 2",
].join('; ');

function verifyAuthenticode(filePath) {
  if (process.platform !== 'win32') return { status: 'not-applicable' };
  try {
    const r = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', AUTH_SCRIPT], {
      env: Object.assign({}, process.env, { QSDEC_AUTH_FILE: filePath }),
      timeout: 20000,
      windowsHide: true,
      encoding: 'utf8',
    });
    const out = String(r.stdout || '').trim().split(/\r?\n/)[0] || '';
    if (r.status === 0 && out === 'UNSIGNED') return { status: 'unsigned' };
    if (r.status === 0 && out.startsWith('VALID:')) return { status: 'valid', info: out.slice(6).slice(0, 300) };
    return { status: 'invalid', info: (out || String(r.stderr || '').trim()).slice(0, 300) };
  } catch (err) {
    return { status: 'error', info: String((err && err.message) || err).slice(0, 300) };
  }
}

function installUpdate() {
  if (state.installing) return { ok: false, error: 'Установка обновления уже запущена' };
  if (state.busy) return { ok: false, error: 'Дождитесь окончания загрузки обновления' };
  try {
    if (!platformOk()) return { ok: false, error: 'Обновления поддерживаются для Windows x64, Linux x64/arm64 и macOS x64/arm64' };
    const dl = state.downloaded;
    const last = state.last;
    if (!dl || !last || !last.available || !last.asset) return { ok: false, error: 'Нет проверенного загруженного обновления' };
    if (dl.version !== last.latest) return { ok: false, error: 'Версия загруженного обновления не совпадает с манифестом' };
    const f = path.resolve(dl.path);
    const dir = updateDir();
    if (!isInside(dir, f) || path.dirname(f) !== dir) return { ok: false, error: 'Недопустимый путь файла обновления' };
    const extRe = platformInfo.updateExtensions(process.platform);
    if (path.basename(f) !== dl.name || !/^[A-Za-z0-9._ -]{1,140}$/.test(path.basename(f)) || !extRe.test(dl.name)) return { ok: false, error: 'Недопустимое имя файла обновления' };
    let lst = null;
    try { lst = fs.lstatSync(f); } catch { return { ok: false, error: 'Файл обновления не найден' }; }
    if (!lst.isFile() || lst.isSymbolicLink()) return { ok: false, error: 'Файл обновления повреждён' };
    if (lst.size !== dl.size || lst.size !== last.asset.size) return { ok: false, error: 'Размер файла обновления не совпал' };
    const actual = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    if (actual !== dl.sha256 || actual !== policy.validateSha256(last.asset.sha256)) return { ok: false, error: 'Контрольная сумма файла обновления не совпала' };
    const sig = verifyAuthenticode(f);
    if (sig.status === 'invalid' || sig.status === 'error') return { ok: false, error: 'Цифровая подпись установщика недействительна или не проверена' };
    let child = null;
    if (process.platform === 'win32') child = spawn(f, ['/S', '/launch'], { detached: true, stdio: 'ignore', windowsHide: true });
    else if (process.platform === 'darwin') child = spawn('open', [f], { detached: true, stdio: 'ignore' });
    else {
      try { fs.chmodSync(f, 0o755); } catch {}
      child = /\.AppImage$/i.test(f) ? spawn(f, [], { detached: true, stdio: 'ignore' }) : spawn('xdg-open', [f], { detached: true, stdio: 'ignore' });
    }
    if (!child || !child.pid) return { ok: false, error: 'Не удалось запустить файл обновления' };
    try { child.unref(); } catch {}
    state.installing = true;
    broadcast('v13:update-progress', { stage: 'installing', percent: 100 });
    setTimeout(() => {
      try { if (ctx && ctx.store && typeof ctx.store.flush === 'function') ctx.store.flush('all'); } catch {}
      try { app.quit(); } catch {}
    }, 900);
    return { ok: true, installing: true, signature: sig.status, version: last.latest, manual: process.platform !== 'win32' };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

function getState() {
  const pubLast = state.last ? (() => { const { asset, ...rest } = state.last; return rest; })() : null;
  const pubDl = state.downloaded ? { name: state.downloaded.name, version: state.downloaded.version, sha256: state.downloaded.sha256, size: state.downloaded.size, verifiedAt: state.downloaded.verifiedAt } : null;
  return { lastCheck: state.lastCheck, last: pubLast, downloaded: pubDl, busy: state.busy, installing: state.installing };
}

module.exports = { configure, checkUpdates, downloadUpdate, installUpdate: installUpdate, getState, _internal: { verifyAuthenticode } };
