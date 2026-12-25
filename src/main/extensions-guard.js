'use strict';
// QSDEC Browser 1.5.0 — SEC-02: проверка каталога распакованного расширения.
const fs = require('fs');
const path = require('path');

function isSymlink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch { return true; }
}

function validateExtensionDir(dir) {
  try {
    if (typeof dir !== 'string' || !dir.trim() || dir.length > 2048) return { ok: false, error: 'Некорректный путь расширения' };
    if (/[\x00-\x1f\x7f]/.test(dir)) return { ok: false, error: 'Некорректный путь расширения' };
    const abs = path.resolve(dir);
    if (!fs.existsSync(abs)) return { ok: false, error: 'Папка расширения не найдена' };
    if (isSymlink(abs)) return { ok: false, error: 'Символические ссылки и junction запрещены' };
    const stDir = fs.statSync(abs);
    if (!stDir.isDirectory()) return { ok: false, error: 'Путь не является папкой' };
    let real = '';
    try { real = fs.realpathSync.native(abs); } catch { return { ok: false, error: 'Папка расширения недоступна' }; }
    if (path.resolve(real).toLowerCase() !== path.resolve(abs).toLowerCase()) {
      return { ok: false, error: 'Путь содержит символические ссылки или junction' };
    }
    const manifestPath = path.join(real, 'manifest.json');
    if (!fs.existsSync(manifestPath)) return { ok: false, path: real, error: 'В папке нет manifest.json' };
    if (isSymlink(manifestPath)) return { ok: false, error: 'manifest.json не может быть ссылкой' };
    const st = fs.lstatSync(manifestPath);
    if (!st.isFile()) return { ok: false, error: 'manifest.json не является обычным файлом' };
    if (st.size <= 0 || st.size > 1024 * 1024) return { ok: false, error: 'manifest.json имеет недопустимый размер' };
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { return { ok: false, error: 'manifest.json повреждён' }; }
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return { ok: false, error: 'manifest.json некорректен' };
    if (![2, 3].includes(Number(manifest.manifest_version))) return { ok: false, error: 'Поддерживаются только manifest_version 2 или 3' };
    if (typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 200) return { ok: false, error: 'manifest.json: некорректное имя расширения' };
    if (typeof manifest.version !== 'string' || manifest.version.length > 40) return { ok: false, error: 'manifest.json: некорректная версия расширения' };
    return { ok: true, abs: real, manifest: { name: manifest.name, version: manifest.version, manifest_version: Number(manifest.manifest_version), permissions: Array.isArray(manifest.permissions) ? manifest.permissions.slice(0, 50) : [] } };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

module.exports = { validateExtensionDir };
