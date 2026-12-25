'use strict';
const path = require('path');
const { fileURLToPath } = require('url');

function resolveCaptureOrigin(rawUrl, internalHtmlPath) {
  try {
    const raw = String(rawUrl || '').trim();
    if (!raw) return null;
    const u = new URL(raw);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      if (!u.hostname) return null;
      return { origin: u.origin, label: u.hostname + (u.port ? ':' + u.port : ''), internal: false };
    }
    if (u.protocol === 'file:') {
      const clean = new URL(u.href);
      clean.search = '';
      clean.hash = '';
      const p = path.resolve(fileURLToPath(clean));
      const expected = path.resolve(String(internalHtmlPath || ''));
      const same = process.platform === 'win32' ? p.toLowerCase() === expected.toLowerCase() : p === expected;
      if (expected && same) return { origin: 'qsdec-internal', label: 'QSDEC Browser (внутренняя страница)', internal: true };
    }
  } catch {}
  return null;
}

function sanitizeSources(sources) {
  const out = [];
  if (!Array.isArray(sources)) return out;
  const seen = new Set();
  for (const s of sources) {
    if (!s || typeof s.id !== 'string' || !/^(screen|window):[^\s]{1,400}$/.test(s.id)) continue;
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    let thumbnail = '';
    try {
      if (s.thumbnail && typeof s.thumbnail.toDataURL === 'function') thumbnail = s.thumbnail.toDataURL();
    } catch {}
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(thumbnail)) thumbnail = '';
    const kind = s.id.startsWith('screen:') ? 'screen' : 'window';
    const name = String(s.name || (kind === 'screen' ? 'Экран' : 'Окно')).replace(/\s+/g, ' ').trim().slice(0, 200) || (kind === 'screen' ? 'Экран' : 'Окно');
    out.push({ id: s.id, name, kind, thumbnail });
    if (out.length >= 64) break;
  }
  return out.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'screen' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function pickSourceById(sources, id) {
  if (!Array.isArray(sources) || typeof id !== 'string' || !/^(screen|window):[^\s]{1,400}$/.test(id)) return null;
  return sources.find((s) => s && s.id === id) || null;
}

module.exports = { resolveCaptureOrigin, sanitizeSources, pickSourceById };
