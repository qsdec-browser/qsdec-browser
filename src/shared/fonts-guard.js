'use strict';
// QSDEC Browser 1.5.0 — проверка пользовательских шрифтов (TTF/OTF/WOFF2).
const MAX_FONT_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXTS = ['.ttf', '.otf', '.woff2'];

function detectFontFormat(buf) {
  if (!buf || typeof buf.length !== 'number' || buf.length < 12) return null;
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const sig0 = b.slice(0, 4).toString('latin1');
  if (sig0 === 'wOF2') return 'woff2';
  if (sig0 === 'OTTO') return 'otf';
  const u32 = b.readUInt32BE(0);
  if (u32 === 0x00010000 || sig0 === 'true' || sig0 === 'ttcf') return 'ttf';
  return null;
}

function validateFontBuffer(buf, ext) {
  const e = String(ext || '').toLowerCase();
  if (!ALLOWED_EXTS.includes(e)) return { ok: false, error: 'Поддерживаются только TTF, OTF и WOFF2' };
  if (!buf || !buf.length) return { ok: false, error: 'Пустой файл шрифта' };
  if (buf.length > MAX_FONT_BYTES) return { ok: false, error: 'Файл шрифта больше 20 МБ' };
  const format = detectFontFormat(buf);
  if (!format) return { ok: false, error: 'Файл не является корректным шрифтом TTF/OTF/WOFF2' };
  const expected = e === '.ttf' ? 'ttf' : e === '.otf' ? 'otf' : 'woff2';
  if (format !== expected) return { ok: false, error: 'Фактический формат шрифта не совпадает с расширением' };
  return { ok: true, format };
}

function mimeForFormat(format) {
  if (format === 'woff2') return 'font/woff2';
  if (format === 'otf') return 'font/otf';
  return 'font/ttf';
}

function sanitizeFontName(name) {
  let base = String(name || 'Font').replace(/\\/g, '/').split('/').pop();
  base = base.replace(/\.[a-z0-9]+$/i, '').replace(/[<>:"|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').trim();
  return (base || 'Font').slice(0, 60);
}

module.exports = { MAX_FONT_BYTES, ALLOWED_EXTS, detectFontFormat, validateFontBuffer, mimeForFormat, sanitizeFontName };
