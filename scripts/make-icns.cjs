'use strict';
// Сборка assets/icon.icns из готовых PNG-иконок QSDEC Browser (256/512/1024) без внешних библиотек.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const png256 = path.join(root, 'assets', 'icon.png');
const png512 = path.join(root, '..', 'tmp', 'qsdec-logo-512.png');
const png1024 = path.join(root, '..', 'tmp', 'qsdec-logo-1024.png');

function isPng(buf) { return buf && buf.length > 24 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])); }
function pngDims(buf) { return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.write(type, 0, 4, 'ascii');
  head.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([head, data]);
}
const items = [];
for (const [type, file, size] of [['ic08', png256, 256], ['ic09', png512, 512], ['ic10', png1024, 1024]]) {
  if (!fs.existsSync(file)) { console.warn('SKIP missing ' + file); continue; }
  const buf = fs.readFileSync(file);
  if (!isPng(buf)) { console.warn('SKIP not PNG ' + file); continue; }
  const d = pngDims(buf);
  if (d.w !== size || d.h !== size) { console.warn('SKIP wrong size ' + file + ' ' + d.w + 'x' + d.h); continue; }
  items.push(chunk(type, buf));
}
if (!items.length) { console.error('No PNG icons found'); process.exit(1); }
const total = 8 + items.reduce((n, b) => n + b.length, 0);
const header = Buffer.alloc(8);
header.write('icns', 0, 4, 'ascii');
header.writeUInt32BE(total, 4);
const out = path.join(root, 'assets', 'icon.icns');
fs.writeFileSync(out, Buffer.concat([header, ...items]));
console.log('WROTE ' + out + ' size=' + total + ' chunks=' + items.length);
