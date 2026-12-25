'use strict';
// QSDEC Browser S-04: безопасное хранение ключа VirusTotal через Electron safeStorage.
const fs = require('fs');

function storageAvailable(ss) {
  return !!(ss && typeof ss.isEncryptionAvailable === 'function' && ss.isEncryptionAvailable() &&
    typeof ss.encryptString === 'function' && typeof ss.decryptString === 'function');
}

function readVtKey(file, ss) {
  if (!file || !fs.existsSync(file)) return '';
  if (!storageAvailable(ss)) return '';
  try { return String(ss.decryptString(fs.readFileSync(file)) || '').trim(); } catch { return ''; }
}

function writeVtKey(file, key, ss) {
  const k = String(key == null ? '' : key).trim().slice(0, 200);
  if (!k) {
    try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch {}
    return { ok: true, hasKey: false, persisted: false };
  }
  if (!storageAvailable(ss)) {
    return { ok: true, hasKey: true, persisted: false, warning: 'safeStorage недоступен — ключ действует только до перезапуска и не сохраняется на диск' };
  }
  try {
    fs.writeFileSync(file, ss.encryptString(k), { mode: 0o600 });
    try { fs.chmodSync(file, 0o600); } catch {}
    return { ok: true, hasKey: true, persisted: true };
  } catch {
    return { ok: false, hasKey: false, persisted: false, error: 'Не удалось безопасно сохранить ключ VirusTotal' };
  }
}

module.exports = { storageAvailable, readVtKey, writeVtKey };
