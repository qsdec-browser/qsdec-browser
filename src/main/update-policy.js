'use strict';
// QSDEC Browser 1.5.0 — жёсткие правила безопасной системы обновлений (без зависимостей от Electron).
const platformInfo = require('./platform');

const projectMeta = require('../shared/project-meta');
const TRUSTED_REPO = projectMeta.REPO_SLUG;
const TRUSTED_FEED = projectMeta.TRUSTED_FEED;
const TRUSTED_RELEASES_PAGE = projectMeta.TRUSTED_RELEASES_PAGE;
const TRUSTED_DOWNLOAD_PREFIX = projectMeta.TRUSTED_DOWNLOAD_PREFIX;
const TRUSTED_FINAL_HOSTS = new Set(['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']);
const MAX_UPDATE_BYTES = 400 * 1024 * 1024;

function normalizeVersion(v) {
  const s = String(v || '').trim().replace(/^v/i, '');
  return /^\d+\.\d+\.\d+(?:[-.][0-9A-Za-z]+)*$/.test(s) ? s : '';
}

function compareVersions(a, b) {
  const x = String(a || '').replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
  const y = String(b || '').replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(x.length, y.length, 3); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  }
  return 0;
}

function validateSha256(v) {
  const s = String(v || '').trim().toLowerCase().replace(/^sha256:/, '');
  return /^[a-f0-9]{64}$/.test(s) ? s : '';
}

function isCompatiblePlatform(platform, arch) {
  return platformInfo.isSupportedUpdatePlatform(platform, arch);
}

function isTrustedAssetUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (!u.href.startsWith(TRUSTED_DOWNLOAD_PREFIX)) return false;
    const rest = u.href.slice(TRUSTED_DOWNLOAD_PREFIX.length);
    const slash = rest.indexOf('/');
    return slash > 0 && slash < rest.length - 1;
  } catch { return false; }
}

function isTrustedFinalUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    return TRUSTED_FINAL_HOSTS.has(u.hostname.toLowerCase());
  } catch { return false; }
}

function isTrustedReleasePage(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' && u.hostname.toLowerCase() === 'github.com'
      && u.pathname.startsWith('/' + TRUSTED_REPO + '/releases');
  } catch { return false; }
}

function sanitizeNote(v) {
  return String(v || '').replace(/\r\n/g, '\n').slice(0, 4000);
}

// Выбирает только установщик Windows x64 из доверенного релиза GitHub.
// Хеш обязателен и берётся из SHA-256 digest ассета, опубликованного в GitHub API.
function selectReleaseAsset(assets, latestVersion, platform = 'win32', arch = 'x64') {
  const latest = normalizeVersion(latestVersion);
  if (!latest || !Array.isArray(assets)) return { ok: false, error: 'Некорректные данные релиза' };
  if (!platformInfo.isSupportedUpdatePlatform(platform, arch)) return { ok: false, error: 'Платформа не поддерживается для обновлений' };
  const lowerLatest = latest.toLowerCase();
  const ext = platformInfo.updateExtensions(platform);
  const candidates = assets.filter((a) => {
    if (!a || typeof a !== 'object') return false;
    const name = String(a.name || '');
    if (!/^[A-Za-z0-9._ -]{1,140}$/.test(name)) return false;
    if (!ext.test(name)) return false;
    if (!name.toLowerCase().includes(lowerLatest)) return false;
    if (platform === 'win32') {
      if (!/setup|installer/i.test(name)) return false;
      if (/(arm64|aarch64|ia32|x86|linux|darwin|macos|android)/i.test(name)) return false;
    } else if (platform === 'darwin') {
      if (/(win32|windows|linux|android)/i.test(name)) return false;
      if (arch === 'arm64') { if (!/(arm64|aarch64|apple.?silicon)/i.test(name)) return false; }
      else if (!/(x64|x86_64|amd64|intel)/i.test(name) || /(arm64|aarch64)/i.test(name)) return false;
    } else {
      if (/(win32|windows|darwin|macos|android)/i.test(name) || /(^|[-_.])mac([-_.]|$)/i.test(name)) return false;
      if (arch === 'arm64') { if (!/(arm64|aarch64)/i.test(name)) return false; }
      else if (!/(x64|x86_64|amd64)/i.test(name) || /(arm64|aarch64)/i.test(name)) return false;
    }
    if (!isTrustedAssetUrl(a.browser_download_url)) return false;
    return true;
  });
  if (!candidates.length) return { ok: false, error: 'В релизе нет подходящего файла для ' + platform + '/' + arch + ' с версией ' + latest };
  let pick = candidates[0];
  if (platform === 'win32') {
    const exact = candidates.find((a) => new RegExp('^QSDECBrowser-Setup-' + latest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.exe$', 'i').test(String(a.name || '')));
    pick = exact || candidates[0];
  } else if (platform === 'darwin') {
    pick = candidates.find((a) => /\.dmg$/i.test(String(a.name || ''))) || candidates[0];
  } else {
    pick = candidates.find((a) => /\.AppImage$/i.test(String(a.name || ''))) || candidates[0];
  }
  const name = String(pick.name || '');
  const sha256 = validateSha256(typeof pick.digest === 'string' && pick.digest.startsWith('sha256:') ? pick.digest.slice(7) : '');
  if (!sha256) return { ok: false, error: 'В GitHub-релизе отсутствует обязательный SHA-256 для файла обновления' };
  const size = Number(pick.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_UPDATE_BYTES) return { ok: false, error: 'Недопустимый размер файла обновления' };
  return { ok: true, asset: { name, url: String(pick.browser_download_url), sha256, size } };
}

module.exports = {
  TRUSTED_REPO,
  TRUSTED_FEED,
  TRUSTED_RELEASES_PAGE,
  TRUSTED_DOWNLOAD_PREFIX,
  TRUSTED_FINAL_HOSTS,
  MAX_UPDATE_BYTES,
  normalizeVersion,
  compareVersions,
  validateSha256,
  isCompatiblePlatform,
  isTrustedAssetUrl,
  isTrustedFinalUrl,
  isTrustedReleasePage,
  sanitizeNote,
  selectReleaseAsset,
};
