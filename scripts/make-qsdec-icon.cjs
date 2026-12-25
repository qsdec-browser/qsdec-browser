// Генерация логотипа QSDEC Browser (PNG + ICO) без внешних библиотек.
// Тот же стиль/фон, что у прежней иконки QSDEC: тёмный скруглённый квадрат + диагональный
// фиолетовый→циановый маркер. Традиционный треугольник заменён буквой "Q".
// Запуск: node scripts/make-qsdec-icon.cjs [размер]
//   (без размера — стандартные размеры: icon.png и icon.ico в assets/)
//   с размером N — только preview PNФ(N) в E:\Prism_Browser\tmp\ (для проверки)
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');

const HEX = (s) => {
  const h = s.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const MIX = (c1, c2, t) => [
  c1[0] + (c2[0] - c1[0]) * t,
  c1[1] + (c2[1] - c1[1]) * t,
  c1[2] + (c2[2] - c1[2]) * t,
];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function roundedRectSdf(px, py, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2 - r, hy = (y1 - y0) / 2 - r;
  const dx = Math.abs(px - cx) - hx, dy = Math.abs(py - cy) - hy;
  const ax = Math.max(dx, 0), ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - r;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const qx = ax + dx * t, qy = ay + dy * t;
  return Math.hypot(px - qx, py - qy);
}

// ---------- геометрия знака "Q" (в нормализованных координатах 0..1) ----------
const CX = 0.5, CY = 0.46;           // центр чашки Q (чуть выше центра канвы)
const R_OUTER = 0.265;               // внешний радиус чашки
const R_INNER = 0.172;               // внутренний радиус чашки
const R_MID = (R_OUTER + R_INNER) / 2;
const RING_W = R_OUTER - R_INNER;    // толщина чашки
const TAIL_A = Math.PI / 4;          // 45° — хвостик вниз-вправо
const TAIL_R0 = R_INNER - 0.02;      // хвостик начинается внутри чашки
const TAIL_R1 = R_OUTER + 0.115;     // хвостик выходит за внешний край
const TAIL_W = 0.098;                // ширина хвостика

function markColor(fx, fy, bgCol) {
  // кольцо чашки
  const dcx = fx - CX, dcy = fy - CY;
  const d = Math.hypot(dcx, dcy);
  const inRing = Math.abs(d - R_MID) <= RING_W / 2;
  const cosT = Math.cos(TAIL_A), sinT = Math.sin(TAIL_A);
  const ax = CX + TAIL_R0 * cosT, ay = CY + TAIL_R0 * sinT;
  const bx = CX + TAIL_R1 * cosT, by = CY + TAIL_R1 * sinT;
  const inTail = distToSegment(fx, fy, ax, ay, bx, by) <= TAIL_W / 2;
  if (!inRing && !inTail) return null;
  const k = clamp((fx * 0.55 + fy * 0.45 - 0.15) / 0.7, 0, 1);
  let col = MIX(HEX('#8b5cf6'), HEX('#22d3ee'), k);
  // мягкий блик по верхней левой части знака (плавный, без жёсткой границы)
  const hl = clamp((0.46 - (fx * 0.55 + fy * 0.45)) / 0.16, 0, 1);
  if (hl > 0) col = MIX(col, HEX('#e8f6ff'), 0.24 * hl);
  return col;
}

function render(size, ss) {
  const buf = Buffer.alloc(size * size * 4);
  const n = ss * ss;
  const bg1 = HEX('#2a1d55'), bg2 = HEX('#0d0b18');
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const fx = (x + (sx + 0.5) / ss) / size;
          const fy = (y + (sy + 0.5) / ss) / size;
          const sdf = roundedRectSdf(fx, fy, 0.035, 0.035, 0.965, 0.965, 0.21);
          if (sdf > 0) continue;
          const t = (fx + fy) / 2;
          let col = MIX(bg1, bg2, t);
          if (sdf > -0.012) col = MIX(col, HEX('#ffffff'), 0.10);
          const mark = markColor(fx, fy);
          if (mark) col = mark;
          r += col[0]; g += col[1]; b += col[2]; a += 1;
        }
      }
      const idx = (y * size + x) * 4;
      if (a > 0) {
        const cov = a / n;
        buf[idx] = clamp(Math.round(r / a), 0, 255);
        buf[idx + 1] = clamp(Math.round(g / a), 0, 255);
        buf[idx + 2] = clamp(Math.round(b / a), 0, 255);
        buf[idx + 3] = clamp(Math.round(cov * 255), 0, 255);
      }
    }
  }
  return buf;
}

// ---------- PNG ----------
const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function pngWrite(buf, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;   // бит
  ihdr[9] = 6;   // цвет АрGB
  ihdr[10] = 0;  // компрессия 0
  ihdr[11] = 0;  // фильтр 0
  ihdr[12] = 0;  // интерполяция 0

  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    buf.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  const chunk = (tag, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(tag, 'ascii'), data])), 0);
    return Buffer.concat([len, Buffer.from(tag, 'ascii'), data, crc]);
  };

  const sig = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- ICO ----------
function icoWrite(pngs) {
  const n = pngs.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(n, 4);
  let offset = 6 + 16 * n;
  const entries = [];
  const datas = [];
  for (const [s, pn] of pngs) {
    const entry = Buffer.alloc(16);
    entry[0] = s >= 256 ? 0 : s;
    entry[1] = s >= 256 ? 0 : s;
    entry[2] = 0; entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(pn.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += pn.length;
    entries.push(entry);
    datas.push(pn);
  }
  return Buffer.concat([header, ...entries, ...datas]);
}

const previewSize = Number(process.argv[2]);
let pngs = [];
if (previewSize) {
  // только превью — без записи в assets
  const t0 = Date.now();
  const buf = render(previewSize, previewSize <= 128 ? 4 : 2);
  fs.writeFileSync(path.join(ROOT, '..', 'tmp', `qsdec-logo-${previewSize}.png`), pngWrite(buf, previewSize));
  console.log(`preview written: ${previewSize}px in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
} else {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  for (const s of sizes) {
    const ss = s <= 48 ? 4 : 3;
    const buf = render(s, ss);
    pngs.push([s, pngWrite(buf, s)]);
  }
  const iconPng = pngs.find(([s]) => s === 256)[1];
  fs.writeFileSync(path.join(ASSETS, 'icon.png'), iconPng);
  fs.writeFileSync(path.join(ASSETS, 'icon.ico'), icoWrite(pngs));
  console.log(`icon.png (256) and icon.ico generated in ${ASSETS}`);
}
