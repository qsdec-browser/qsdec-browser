'use strict';
// Упаковка macOS .app в ZIP на Windows с сохранением POSIX-симлинков и прав (store, без сжатия).
const fs = require('fs');
const path = require('path');
const { fixMacApp } = require('./fix-macos-plist.cjs');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crcUpdate(crc, buf) {
  let c = crc;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return c >>> 0;
}
function crcFile(file) {
  let c = 0xFFFFFFFF;
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try { let n; while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) c = crcUpdate(c, buf.subarray(0, n)); }
  finally { fs.closeSync(fd); }
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function dosDateTime(d) {
  const dt = d instanceof Date && !isNaN(d) ? d : new Date();
  const year = Math.max(1980, dt.getFullYear());
  const time = ((dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1)) & 0xffff;
  const date = (((year - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate()) & 0xffff;
  return { time, date };
}
function isMachO(file) {
  try {
    const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(4); const n = fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd);
    if (n < 4) return false;
    const hex = b.toString('hex');
    return ['cffaedfe', 'cefaedfe', 'cafebabe', 'bebafeca', 'feedface', 'feedfacf'].includes(hex);
  } catch { return false; }
}
function walk(rootDir, prefix) {
  const out = [];
  function rec(dir, rel) {
    const st = fs.lstatSync(dir);
    out.push({ abs: dir, name: prefix + (rel ? '/' + rel : '') + '/', kind: 'dir', mode: 0o040755, mtime: st.mtime });
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      const r = rel ? rel + '/' + ent.name : ent.name;
      const ls = fs.lstatSync(abs);
      if (ls.isSymbolicLink()) {
        out.push({ abs, name: prefix + '/' + r, kind: 'symlink', target: fs.readlinkSync(abs).replace(/\\/g, '/'), mode: 0o120777, mtime: ls.mtime });
      } else if (ls.isDirectory()) {
        rec(abs, r);
      } else if (ls.isFile()) {
        const mode = isMachO(abs) ? 0o100755 : 0o100644;
        out.push({ abs, name: prefix + '/' + r, kind: 'file', mode, size: ls.size, crc: crcFile(abs), mtime: ls.mtime });
      }
    }
  }
  rec(rootDir, '');
  return out;
}
function writeFileData(fd, file) {
  const ffd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  let total = 0;
  try { let n; while ((n = fs.readSync(ffd, buf, 0, buf.length, null)) > 0) total += fs.writeSync(fd, buf, 0, n); }
  finally { fs.closeSync(ffd); }
  return total;
}

function packageMac(appDir, zipPath) {
  const absApp = path.resolve(appDir);
  if (!fs.existsSync(path.join(absApp, 'Contents', 'Info.plist'))) throw new Error('Not a macOS app bundle: ' + absApp);
  const fixed = fixMacApp(absApp);
  const rootName = path.basename(absApp);
  const entries = walk(absApp, rootName);
  fs.mkdirSync(path.dirname(path.resolve(zipPath)), { recursive: true });
  const fd = fs.openSync(zipPath, 'w');
  const central = [];
  let offset = 0;
  const write = (buf) => { fs.writeSync(fd, buf, 0, buf.length); offset += buf.length; };
  let symlinks = 0;
  try {
    for (const e of entries) {
      const nameBuf = Buffer.from(e.name, 'utf8');
      const { time, date } = dosDateTime(e.mtime);
      let size = 0, crc = 0, targetBuf = null;
      if (e.kind === 'file') { size = e.size; crc = e.crc; }
      else if (e.kind === 'symlink') { targetBuf = Buffer.from(e.target, 'utf8'); size = targetBuf.length; crc = (crcUpdate(0xFFFFFFFF, targetBuf) ^ 0xFFFFFFFF) >>> 0; symlinks++; }
      const localOffset = offset;
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
      lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(size, 18); lh.writeUInt32LE(size, 22);
      lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
      write(lh); write(nameBuf);
      if (e.kind === 'file') offset += writeFileData(fd, e.abs);
      else if (e.kind === 'symlink') write(targetBuf);
      const external = ((e.mode & 0xffff) << 16) >>> 0;
      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE((3 << 8) | 20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
      ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(size, 20); ch.writeUInt32LE(size, 24);
      ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36);
      ch.writeUInt32LE(external, 38); ch.writeUInt32LE(localOffset, 42);
      central.push(Buffer.concat([ch, nameBuf]));
    }
    const cdOffset = offset;
    let cdSize = 0;
    for (const c of central) { write(c); cdSize += c.length; }
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdSize, 12); eocd.writeUInt32LE(cdOffset, 16); eocd.writeUInt16LE(0, 20);
    write(eocd);
  } finally { fs.closeSync(fd); }
  return { zipPath, entries: entries.length, symlinks, size: fs.statSync(zipPath).size, asarHash: fixed.asarHash };
}

if (require.main === module) {
  try {
    const appDir = process.argv[2], zipPath = process.argv[3];
    if (!appDir || !zipPath) throw new Error('usage: node package-macos.cjs <QSDEC Browser.app> <out.zip>');
    const r = packageMac(appDir, zipPath);
    console.log('MAC_ZIP_DONE', JSON.stringify(r));
  } catch (e) { console.error('MAC_ZIP_FAILED', e && e.stack || e); process.exit(1); }
}
module.exports = { packageMac };
