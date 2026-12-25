'use strict';
// Упаковка Linux-сборки QSDEC Browser в .tar.gz и .deb с корректными POSIX-правами.
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const { once } = require('events');

const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const version = pkg.version;

function walkApp(baseDir) {
  const out = [];
  function rec(dir, rel) {
    const st = fs.lstatSync(dir);
    out.push({ rel: rel ? rel + '/' : '', kind: 'dir', mtime: st.mtime });
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      const r = rel ? rel + '/' + ent.name : ent.name;
      const ls = fs.lstatSync(abs);
      if (ls.isSymbolicLink()) out.push({ abs, rel: r, kind: 'symlink', target: fs.readlinkSync(abs).replace(/\\/g, '/'), mtime: ls.mtime });
      else if (ls.isDirectory()) rec(abs, r);
      else if (ls.isFile()) out.push({ abs, rel: r, kind: 'file', size: ls.size, mtime: ls.mtime });
    }
  }
  rec(baseDir, '');
  return out;
}

function fileMode(rel) {
  const base = path.basename(rel);
  if (base === 'chrome-sandbox') return 0o4755;
  if (base === 'QSDECBrowser' || base === 'chrome_crashpad_handler') return 0o755;
  return 0o644;
}

function tarHeader(e) {
  const buf = Buffer.alloc(512);
  let name = e.name.replace(/\\/g, '/');
  let prefix = '';
  if (Buffer.byteLength(name) > 100) {
    let cut = -1;
    for (let i = name.indexOf('/', 1); i !== -1; i = name.indexOf('/', i + 1)) {
      const pre = name.slice(0, i), suf = name.slice(i + 1);
      if (Buffer.byteLength(pre) <= 155 && Buffer.byteLength(suf) <= 100) cut = i;
    }
    if (cut > 0) { prefix = name.slice(0, cut); name = name.slice(cut + 1); }
    else { name = name.slice(-100); }
  }
  const writeStr = (off, len, val) => {
    const b = Buffer.from(String(val), 'utf8');
    if (b.length > len) throw new Error('tar field too long: ' + val);
    b.copy(buf, off);
  };
  const octal = (n, len) => (Math.max(0, Math.floor(Number(n) || 0)).toString(8).padStart(len - 1, '0') + '\0');
  writeStr(0, 100, name);
  buf.write(octal(e.mode || 0o644, 8), 100, 8, 'ascii');
  buf.write(octal(e.uid || 0, 8), 108, 8, 'ascii');
  buf.write(octal(e.gid || 0, 8), 116, 8, 'ascii');
  buf.write(octal(e.size || 0, 12), 124, 12, 'ascii');
  buf.write(octal(e.mtime instanceof Date ? Math.floor(e.mtime.getTime() / 1000) : (e.mtime || 0), 12), 136, 12, 'ascii');
  buf.fill(0x20, 148, 156);
  buf[156] = e.type === 'dir' ? 0x35 : e.type === 'symlink' ? 0x32 : 0x30;
  if (e.type === 'symlink') writeStr(157, 100, e.linkname || '');
  writeStr(257, 6, 'ustar\0');
  writeStr(263, 2, '00');
  writeStr(265, 32, 'root');
  writeStr(297, 32, 'root');
  buf.write('0000000\0', 329, 8, 'ascii');
  buf.write('0000000\0', 337, 8, 'ascii');
  if (prefix) writeStr(345, 155, prefix);
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += buf[i];
  buf.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return buf;
}

async function writeTarGz(outPath, entries) {
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  const out = fs.createWriteStream(outPath);
  const gz = zlib.createGzip({ level: 9 });
  gz.pipe(out);
  const finished = new Promise((resolve, reject) => { out.on('close', resolve); out.on('error', reject); gz.on('error', reject); });
  const write = async (buf) => { if (buf.length && !gz.write(buf)) await once(gz, 'drain'); };
  for (const e of entries) {
    const size = e.type === 'file' ? (e.buffer ? e.buffer.length : (e.size || 0)) : 0;
    const type = e.type || 'file';
    const hdr = tarHeader({ name: e.name, mode: e.mode || (type === 'dir' ? 0o755 : type === 'symlink' ? 0o777 : 0o644), uid: e.uid || 0, gid: e.gid || 0, size, mtime: e.mtime || new Date(), type, linkname: e.linkname });
    await write(hdr);
    if (type === 'file') {
      if (e.buffer) await write(e.buffer);
      else {
        const rs = fs.createReadStream(e.abs);
        for await (const chunk of rs) await write(chunk);
      }
    }
    const pad = (512 - (size % 512)) % 512;
    if (pad) await write(Buffer.alloc(pad));
  }
  await write(Buffer.alloc(1024));
  gz.end();
  await finished;
  return fs.statSync(outPath).size;
}

function appTarEntries(appDir, prefix, asDeb) {
  const items = walkApp(appDir);
  const entries = [];
  const rootName = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  entries.push({ name: rootName + '/', type: 'dir', mode: 0o755, uid: 0, gid: 0, mtime: new Date() });
  let totalBytes = 0;
  for (const it of items) {
    if (!it.rel) continue;
    const name = prefix + it.rel;
    if (it.kind === 'dir') entries.push({ name: name.replace(/\/?$/, '/'), type: 'dir', mode: 0o755, uid: 0, gid: 0, mtime: it.mtime });
    else if (it.kind === 'symlink') entries.push({ name, type: 'symlink', linkname: it.target, mode: 0o777, uid: 0, gid: 0, mtime: it.mtime });
    else { totalBytes += it.size; entries.push({ name, type: 'file', abs: it.abs, size: it.size, mode: fileMode(it.rel), uid: 0, gid: 0, mtime: it.mtime }); }
  }
  return { entries, totalBytes };
}

function arMember(name, data) {
  const h = Buffer.alloc(60, 0x20);
  h.write(name, 0, 16, 'ascii');
  h.write(String(Math.floor(Date.now() / 1000)).padEnd(12, ' '), 16, 12, 'ascii');
  h.write('0'.padEnd(6, ' '), 28, 6, 'ascii');
  h.write('0'.padEnd(6, ' '), 34, 6, 'ascii');
  h.write('100644'.padEnd(8, ' '), 40, 8, 'ascii');
  h.write(String(data.length).padEnd(10, ' '), 48, 10, 'ascii');
  h.write('`\n', 58, 2, 'ascii');
  const parts = [h, data];
  if (data.length % 2) parts.push(Buffer.from('\n'));
  return Buffer.concat(parts);
}

async function main() {
  const appDir = process.argv[2];
  const arch = process.argv[3] || 'x64';
  const outDir = process.argv[4] || path.join(root, '..', 'release-150');
  if (!appDir) throw new Error('usage: node package-linux.cjs <appDir> <x64|arm64> <outDir>');
  if (!fs.existsSync(appDir)) throw new Error('App dir not found: ' + appDir);
  const debArch = arch === 'arm64' ? 'arm64' : 'amd64';
  fs.mkdirSync(outDir, { recursive: true });
  const readme = 'QSDEC Browser ' + version + ' для Linux (' + arch + ')\n\n'
    + 'Портативная сборка:\n'
    + '  tar -xzf QSDECBrowser-' + version + '-linux-' + arch + '.tar.gz\n'
    + '  cd QSDECBrowser-' + version + '-linux-' + arch + '\n'
    + '  chmod +x QSDECBrowser chrome_crashpad_handler chrome-sandbox 2>/dev/null || true\n'
    + '  ./QSDECBrowser\n\n'
    + 'Если появляется ошибка SUID sandbox:\n'
    + '  sudo chown root:root chrome-sandbox && sudo chmod 4755 chrome-sandbox\n\n'
    + 'Установка .deb (Debian/Ubuntu):\n'
    + '  sudo apt install ./qsdec-browser_' + version + '_' + debArch + '.deb\n'
    + 'Запуск: qsdec-browser или «QSDEC Browser» в меню приложений.\n';

  // 1) Портативный tar.gz
  const tarPath = path.join(outDir, 'QSDECBrowser-' + version + '-linux-' + arch + '.tar.gz');
  const tarPrefix = 'QSDECBrowser-' + version + '-linux-' + arch + '/';
  const portable = appTarEntries(appDir, tarPrefix, false);
  portable.entries.push({ name: tarPrefix + 'README-LINUX.txt', type: 'file', buffer: Buffer.from(readme, 'utf8'), mode: 0o644, uid: 0, gid: 0, mtime: new Date() });
  const tarSize = await writeTarGz(tarPath, portable.entries);
  console.log('LINUX_TAR_DONE', JSON.stringify({ tarPath, size: tarSize }));

  // 2) .deb
  const debPath = path.join(outDir, 'qsdec-browser_' + version + '_' + debArch + '.deb');
  const debData = appTarEntries(appDir, './opt/qsdec-browser/', true);
  const installedKB = Math.ceil((debData.totalBytes + 60000) / 1024);
  debData.entries.push({ name: './usr/bin/qsdec-browser', type: 'file', buffer: Buffer.from('#!/bin/sh\nexec /opt/qsdec-browser/QSDECBrowser "$@"\n', 'utf8'), mode: 0o755, uid: 0, gid: 0, mtime: new Date() });
  const desktop = '[Desktop Entry]\nName=QSDEC Browser\nComment=QSDEC Browser\nExec=/opt/qsdec-browser/QSDECBrowser %U\nIcon=qsdec-browser\nTerminal=false\nType=Application\nCategories=Network;WebBrowser;\nMimeType=text/html;text/xml;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;\nStartupWMClass=QSDECBrowser\n';
  debData.entries.push({ name: './usr/share/applications/qsdec-browser.desktop', type: 'file', buffer: Buffer.from(desktop, 'utf8'), mode: 0o644, uid: 0, gid: 0, mtime: new Date() });
  const iconBuf = fs.readFileSync(path.join(root, 'assets', 'icon.png'));
  debData.entries.push({ name: './usr/share/icons/hicolor/256x256/apps/qsdec-browser.png', type: 'file', buffer: iconBuf, mode: 0o644, uid: 0, gid: 0, mtime: new Date() });
  for (const f of ['EULA.txt', 'LICENSE.txt', 'PRIVACY.txt', 'SOURCE-CODE-LICENSE.txt', 'THIRD-PARTY-NOTICES.txt']) {
    const src = path.join(root, 'legal', f);
    if (fs.existsSync(src)) debData.entries.push({ name: './usr/share/doc/qsdec-browser/' + f, type: 'file', buffer: fs.readFileSync(src), mode: 0o644, uid: 0, gid: 0, mtime: new Date() });
  }
  debData.entries.push({ name: './usr/share/doc/qsdec-browser/README-LINUX.txt', type: 'file', buffer: Buffer.from(readme, 'utf8'), mode: 0o644, uid: 0, gid: 0, mtime: new Date() });

  const control = 'Package: qsdec-browser\n'
    + 'Version: ' + version + '\n'
    + 'Section: web\n'
    + 'Priority: optional\n'
    + 'Architecture: ' + debArch + '\n'
    + 'Maintainer: dmitriyrp_ru\n'
    + 'Installed-Size: ' + installedKB + '\n'
    + 'Depends: libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libxtst6, libgbm1, libasound2 | libasound2t64, libatspi2.0-0 | libatspi2.0-0t64, libsecret-1-0, xdg-utils\n'
    + 'Description: QSDEC Browser - privacy-focused desktop browser\n'
    + ' QSDEC Browser is a desktop browser for Windows, Linux and macOS with\n'
    + ' built-in productivity tools, privacy features and local encrypted data.\n';
  const postinst = '#!/bin/sh\nset -e\n'
    + 'if [ -f /opt/qsdec-browser/chrome-sandbox ]; then\n'
    + '  chown root:root /opt/qsdec-browser/chrome-sandbox 2>/dev/null || true\n'
    + '  chmod 4755 /opt/qsdec-browser/chrome-sandbox 2>/dev/null || true\n'
    + 'fi\n'
    + 'if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database /usr/share/applications >/dev/null 2>&1 || true; fi\n'
    + 'exit 0\n';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qsdec-deb-'));
  try {
    const dataTar = path.join(tmpDir, 'data.tar.gz');
    const ctrlTar = path.join(tmpDir, 'control.tar.gz');
    await writeTarGz(dataTar, debData.entries);
    await writeTarGz(ctrlTar, [
      { name: './control', type: 'file', buffer: Buffer.from(control, 'utf8'), mode: 0o644, uid: 0, gid: 0, mtime: new Date() },
      { name: './postinst', type: 'file', buffer: Buffer.from(postinst, 'utf8'), mode: 0o755, uid: 0, gid: 0, mtime: new Date() },
    ]);
    const deb = Buffer.concat([
      Buffer.from('!<arch>\n'),
      arMember('debian-binary', Buffer.from('2.0\n')),
      arMember('control.tar.gz', fs.readFileSync(ctrlTar)),
      arMember('data.tar.gz', fs.readFileSync(dataTar)),
    ]);
    fs.writeFileSync(debPath, deb);
    console.log('LINUX_DEB_DONE', JSON.stringify({ debPath, size: deb.length, arch: debArch, installedKB }));
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((e) => { console.error('LINUX_PACKAGE_FAILED', e && e.stack || e); process.exit(1); });
