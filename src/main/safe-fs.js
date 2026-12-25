'use strict';
// QSDEC Browser S-04: безопасная работа с файлами и путями внутри разрешённых каталогов.
const fs = require('fs');
const path = require('path');

const MAX_PATH = 2048;
const CTRL_RE = /[\x00-\x1f\x7f]/;
const ANY_IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];

function validatePathString(input, opts = {}) {
  if (typeof input !== 'string') return { ok: false, error: 'Путь должен быть строкой' };
  if (!input.length) return { ok: false, error: 'Пустой путь' };
  if (input.length > MAX_PATH) return { ok: false, error: 'Слишком длинный путь' };
  if (CTRL_RE.test(input)) return { ok: false, error: 'Управляющие символы в пути недопустимы' };
  if (/^[\\/]{2}/.test(input)) return { ok: false, error: 'UNC и сетевые пути запрещены' };
  if (/[\\/]\.{1,2}(?:[\\/]|$)/.test(input.replace(/^[A-Za-z]:/, ''))) return { ok: false, error: 'Сегменты .. и . в пути запрещены' };
  // ADS: двоеточие допустимо только в префиксе диска C:\ или C:/
  const colon = input.indexOf(':');
  if (colon !== -1 && !(colon === 1 && /^[A-Za-z]:[\\/]/.test(input))) return { ok: false, error: 'Альтернативные потоки данных (ADS) запрещены' };
  if (opts.requireAbsolute && !/^[A-Za-z]:[\\/]/.test(input)) return { ok: false, error: 'Требуется абсолютный путь' };
  if (/[ .]$/.test(input)) return { ok: false, error: 'Путь не должен заканчиваться точкой или пробелом' };
  return { ok: true, value: input };
}

function isInside(baseReal, target) {
  const rel = path.relative(baseReal, target);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function checkNoReparseComponents(baseReal, target) {
  if (!isInside(baseReal, target)) return { ok: false, error: 'Путь вне разрешённой папки' };
  const rel = path.relative(baseReal, target);
  let cur = baseReal;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    cur = path.join(cur, part);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { return { ok: false, error: 'Файл не найден' }; }
    if (st.isSymbolicLink()) return { ok: false, error: 'Символические ссылки и junction запрещены' };
  }
  return { ok: true };
}

function resolveInside(baseDir, input, opts = {}) {
  const v = validatePathString(input, opts);
  if (!v.ok) return v;
  let baseReal;
  try {
    fs.mkdirSync(path.resolve(baseDir), { recursive: true });
    baseReal = fs.realpathSync.native(path.resolve(baseDir));
  } catch (e) { return { ok: false, error: 'Разрешённый каталог недоступен' }; }
  let target = path.isAbsolute(v.value) ? path.resolve(v.value) : path.resolve(baseReal, v.value);
  if (!isInside(baseReal, target)) return { ok: false, error: 'Путь вне разрешённой папки' };
  let real = null;
  try { real = fs.realpathSync.native(target); } catch (e) {
    if (opts.mustExist) return { ok: false, error: 'Файл не найден' };
    return { ok: false, error: 'Файл не найден' };
  }
  if (!isInside(baseReal, real)) return { ok: false, error: 'Канонический путь вне разрешённой папки' };
  const chain = checkNoReparseComponents(baseReal, real);
  if (!chain.ok) return chain;
  return { ok: true, baseReal, target: real, relative: path.relative(baseReal, real) };
}

function checkExt(target, allowedExt) {
  if (!Array.isArray(allowedExt) || !allowedExt.length) return { ok: true };
  const ext = path.extname(target).toLowerCase();
  if (!allowedExt.map((x) => String(x).toLowerCase()).includes(ext)) return { ok: false, error: 'Недопустимый тип файла' };
  return { ok: true };
}

function readFileInside(baseDir, input, opts = {}) {
  const c = resolveInside(baseDir, input, { requireAbsolute: opts.requireAbsolute === true, mustExist: true });
  if (!c.ok) return c;
  const ex = checkExt(c.target, opts.allowedExt);
  if (!ex.ok) return ex;
  let fd = null;
  try {
    fd = fs.openSync(c.target, 'r');
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return { ok: false, error: 'Ожидается обычный файл' };
    const maxBytes = Number(opts.maxBytes) || 12 * 1024 * 1024;
    if (st.size > maxBytes) return { ok: false, error: 'Файл слишком большой' };
    // Повторная проверка после открытия: путь не должен был превратиться в ссылку наружу.
    const after = fs.realpathSync.native(c.target);
    if (!isInside(c.baseReal, after)) return { ok: false, error: 'Путь вне разрешённой папки' };
    const chain = checkNoReparseComponents(c.baseReal, after);
    if (!chain.ok) return chain;
    const buf = fs.readFileSync(fd);
    return { ok: true, buf, path: c.target, size: st.size };
  } catch (e) {
    return { ok: false, error: 'Не удалось прочитать файл' };
  } finally { if (fd !== null) { try { fs.closeSync(fd); } catch {} } }
}

function unlinkInside(baseDir, input, opts = {}) {
  const c = resolveInside(baseDir, input, { requireAbsolute: opts.requireAbsolute === true, mustExist: true });
  if (!c.ok) return c;
  const ex = checkExt(c.target, opts.allowedExt);
  if (!ex.ok) return ex;
  try {
    const st = fs.lstatSync(c.target);
    if (!st.isFile()) return { ok: false, error: 'Ожидается обычный файл' };
    if (st.isSymbolicLink()) return { ok: false, error: 'Символические ссылки запрещены' };
    // Проверяем канонический путь и всю цепочку компонентов ещё раз непосредственно перед удалением.
    const real = fs.realpathSync.native(c.target);
    if (real !== c.target || !isInside(c.baseReal, real)) return { ok: false, error: 'Путь вне разрешённой папки' };
    const chain = checkNoReparseComponents(c.baseReal, real);
    if (!chain.ok) return chain;
    const st2 = fs.lstatSync(real);
    if (!st2.isFile() || st2.isSymbolicLink()) return { ok: false, error: 'Ожидается обычный файл' };
    const real2 = fs.realpathSync.native(real);
    if (real2 !== real) return { ok: false, error: 'Путь изменён во время проверки' };
    fs.unlinkSync(real);
    return { ok: true };
  } catch (e) { return { ok: false, error: 'Не удалось удалить файл' }; }
}

function assertOpenableInside(baseDir, input, opts = {}) {
  const c = resolveInside(baseDir, input, { requireAbsolute: opts.requireAbsolute !== false, mustExist: true });
  if (!c.ok) return c;
  const ex = checkExt(c.target, opts.allowedExt || ANY_IMAGE_EXT);
  if (!ex.ok) return ex;
  try {
    const st = fs.lstatSync(c.target);
    if (!st.isFile() || st.isSymbolicLink()) return { ok: false, error: 'Ожидается обычный файл' };
    const chain = checkNoReparseComponents(c.baseReal, c.target);
    if (!chain.ok) return chain;
    const real = fs.realpathSync.native(c.target);
    if (real !== c.target || !isInside(c.baseReal, real)) return { ok: false, error: 'Путь вне разрешённой папки' };
    const ex2 = checkExt(real, opts.allowedExt || ANY_IMAGE_EXT);
    if (!ex2.ok) return ex2;
    return { ok: true, path: real, baseReal: c.baseReal };
  } catch { return { ok: false, error: 'Файл не найден' }; }
}

// Безопасный путь внутри указанного корня для распаковки/относительных ссылок (например, .qsdec-pack).
function resolveRelativeInside(rootDir, rel) {
  const v = validatePathString(String(rel == null ? '' : rel), { requireAbsolute: false });
  if (!v.ok) return v;
  if (path.isAbsolute(v.value)) return { ok: false, error: 'Абсолютные пути запрещены' };
  const base = path.resolve(rootDir);
  let baseReal;
  try { fs.mkdirSync(base, { recursive: true }); baseReal = fs.realpathSync.native(base); } catch { return { ok: false, error: 'Каталог недоступен' }; }
  const target = path.resolve(baseReal, v.value);
  if (!isInside(baseReal, target)) return { ok: false, error: 'Путь вне разрешённой папки' };
  // Проверяем существующие родительские компоненты на symlink/junction.
  const relParts = path.relative(baseReal, path.dirname(target)).split(path.sep).filter(Boolean);
  let cur = baseReal;
  for (const part of relParts) {
    cur = path.join(cur, part);
    if (fs.existsSync(cur) && fs.lstatSync(cur).isSymbolicLink()) return { ok: false, error: 'Символические ссылки запрещены' };
  }
  return { ok: true, baseReal, target };
}

module.exports = {
  MAX_PATH, validatePathString, resolveInside, readFileInside, unlinkInside, assertOpenableInside, resolveRelativeInside, isInside,
};
