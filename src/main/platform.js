'use strict';
const path = require('path');

const isWindows = () => process.platform === 'win32';
const isMac = () => process.platform === 'darwin';
const isLinux = () => process.platform === 'linux';

function iconPath(root) {
  if (isWindows()) return path.join(root, 'assets', 'icon.ico');
  if (isMac()) {
    try {
      const fs = require('fs');
      const icns = path.join(root, 'assets', 'icon.icns');
      if (fs.existsSync(icns)) return icns;
    } catch {}
  }
  return path.join(root, 'assets', 'icon.png');
}

function pathsEqual(a, b) {
  if (!a || !b) return false;
  const x = path.resolve(String(a));
  const y = path.resolve(String(b));
  return isWindows() ? x.toLowerCase() === y.toLowerCase() : x === y;
}

function normalizeAccelerator(accel) {
  if (!accel || !isMac()) return accel;
  const s = String(accel);
  if (/^Ctrl\+(Shift\+)?Tab$/i.test(s)) return s;
  if (/^F11$/i.test(s)) return 'Ctrl+Command+F';
  return s.replace(/^Ctrl\+/i, 'CommandOrControl+');
}

function bundleExecutable(dir, targetPlatform = process.platform) {
  const plat = targetPlatform || process.platform;
  if (plat === 'win32') return path.join(dir, 'QSDECBrowser.exe');
  if (plat === 'darwin') return path.join(dir, 'QSDEC Browser.app', 'Contents', 'MacOS', 'QSDECBrowser');
  return path.join(dir, 'QSDECBrowser');
}

function supportedUpdatePlatforms() {
  return { win32: ['x64'], darwin: ['x64', 'arm64'], linux: ['x64', 'arm64'] };
}

function isSupportedUpdatePlatform(platform, arch) {
  const map = supportedUpdatePlatforms();
  return !!(map[platform] && map[platform].includes(arch));
}

function updateExtensions(platform) {
  if (platform === 'win32') return /\.exe$/i;
  if (platform === 'darwin') return /\.(dmg|zip)$/i;
  if (platform === 'linux') return /\.(AppImage|tar\.gz)$/i;
  return /$^/;
}

module.exports = { isWindows, isMac, isLinux, iconPath, pathsEqual, normalizeAccelerator, bundleExecutable, supportedUpdatePlatforms, isSupportedUpdatePlatform, updateExtensions };
