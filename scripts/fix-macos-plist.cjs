'use strict';
// Исправление macOS .app, собранного на Windows: корректный ключ ElectronAsarIntegrity и иконка.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function sha256File(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try { let n; while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); }
  finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function replaceDictBlock(xml, key) {
  const ki = xml.indexOf(key);
  if (ki < 0) return xml;
  const ds = xml.indexOf('<dict>', ki + key.length);
  if (ds < 0) return xml;
  let depth = 0, i = ds;
  while (i < xml.length) {
    if (xml.startsWith('<dict>', i)) { depth++; i += 6; }
    else if (xml.startsWith('</dict>', i)) { depth--; i += 7; if (depth === 0) break; }
    else i++;
  }
  return { ki, end: i };
}

function fixMacApp(appDir) {
  const contents = path.join(appDir, 'Contents');
  const resDir = path.join(contents, 'Resources');
  const asar = path.join(resDir, 'app.asar');
  const plistPath = path.join(contents, 'Info.plist');
  if (!fs.existsSync(plistPath)) throw new Error('Info.plist not found: ' + plistPath);
  if (!fs.existsSync(asar)) throw new Error('app.asar not found: ' + asar);
  const hash = sha256File(asar);
  const iconSrc = path.resolve(__dirname, '..', 'assets', 'icon.icns');
  const iconDst = path.join(resDir, 'electron.icns');
  if (fs.existsSync(iconSrc) && (!fs.existsSync(iconDst) || sha256File(iconSrc) !== sha256File(iconDst))) fs.copyFileSync(iconSrc, iconDst);
  let xml = fs.readFileSync(plistPath, 'utf8');
  xml = xml.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)QSDECBrowser(<\/string>)/, '$1QSDEC Browser$2');
  const found = replaceDictBlock(xml, '<key>ElectronAsarIntegrity</key>');
  const block = '<key>ElectronAsarIntegrity</key>\n    <dict>\n      <key>Resources/app.asar</key>\n      <dict>\n        <key>algorithm</key>\n        <string>SHA256</string>\n        <key>hash</key>\n        <string>' + hash + '</string>\n      </dict>\n    </dict>';
  if (found && found.ki !== undefined) xml = xml.slice(0, found.ki) + block + xml.slice(found.end);
  else {
    // Если ключа нет — добавляем перед закрывающим </dict> plist.
    const close = xml.lastIndexOf('</dict>');
    if (close > 0) xml = xml.slice(0, close) + '  ' + block + '\n  ' + xml.slice(close);
  }
  fs.writeFileSync(plistPath, xml);
  return { appDir, asarHash: hash, iconBytes: fs.existsSync(iconDst) ? fs.statSync(iconDst).size : 0 };
}

if (require.main === module) {
  try {
    const appDir = process.argv[2];
    if (!appDir) throw new Error('usage: node fix-macos-plist.cjs <path/to/QSDEC Browser.app>');
    const r = fixMacApp(appDir);
    console.log('MAC_PLIST_FIXED', JSON.stringify(r));
  } catch (e) { console.error('MAC_PLIST_FIX_FAILED', e && e.stack || e); process.exit(1); }
}
module.exports = { fixMacApp, sha256File };
