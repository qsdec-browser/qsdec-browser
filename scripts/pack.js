'use strict';
const path = require('path');
const fs = require('fs');
const { packager } = require('@electron/packager');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const platform = require('../src/main/platform');

function arg(name, def) {
  const p = process.argv.find((a) => String(a).startsWith('--' + name + '='));
  return p ? String(p).slice(name.length + 3) : def;
}

(async () => {
  const root = path.join(__dirname, '..');
  const pkg = require(path.join(root, 'package.json'));
  const target = arg('platform', process.env.QSDEC_PLATFORM || process.platform);
  const arch = arg('arch', process.env.QSDEC_ARCH || 'x64');
  const out = arg('out', process.env.QSDEC_PACK_OUT || path.join(root, 'dist'));
  const electronZipDir = arg('electron-zip-dir', process.env.QSDEC_ELECTRON_ZIP_DIR || '');
  const legalFiles = ['LICENSE.txt', 'EULA.txt', 'PRIVACY.txt', 'SOURCE-CODE-LICENSE.txt', 'THIRD-PARTY-NOTICES.txt'];
  let icon;
  if (target === 'win32') icon = path.join(root, 'assets', 'icon.ico');
  else if (target === 'darwin') icon = fs.existsSync(path.join(root, 'assets', 'icon.icns')) ? path.join(root, 'assets', 'icon.icns') : undefined;
  else icon = path.join(root, 'assets', 'icon.png');
  const opts = {
    dir: root, out, name: 'QSDEC Browser', executableName: 'QSDECBrowser',
    platform: target, arch, appVersion: pkg.version,
    appCopyright: 'Copyright (C) 2026 dmitriyrp_ru (Qsdec Browser). All rights reserved.',
    ...(icon ? { icon } : {}), overwrite: true, asar: true, prune: true,
    ...(electronZipDir ? { electronZipDir } : {}),
    extraResource: [path.join(root, 'legal')],
    ignore: [/^\/dist($|\/)/, /^\/scripts($|\/)/, /^\/android($|\/)/, /^\/legal($|\/)/, /^\/\.git($|\/)/, /^\/\.github($|\/)/, /^\/.*\.md$/, /^\/LICENSE$/, /^\/\.gitignore$/, /^\/\.gitattributes$/, /^\/package-lock\.json$/, /^\/test-output($|\/)/, /^\/release($|\/)/, /^\/publish-/, /^\/.*\.log$/],
    ...(target === 'win32' ? { win32metadata: { CompanyName: 'Qsdec Browser', FileDescription: 'Qsdec Browser', ProductName: 'Qsdec Browser', InternalName: 'QSDECBrowser', OriginalFilename: 'QSDECBrowser.exe', ShortcutName: 'Qsdec Browser', LegalCopyright: 'Copyright (C) 2026 dmitriyrp_ru (Qsdec Browser). All rights reserved.' } } : {}),
    ...(target === 'darwin' ? { appBundleId: 'com.qsdec.browser', appCategoryType: 'public.app-category.productivity' } : {}),
  };
  const appPaths = await packager(opts);
  for (const p of appPaths) {
    const dir = Array.isArray(p) ? p[0] : p;
    const exe = platform.bundleExecutable(dir, target);
    console.log('OUT', dir, 'PLATFORM', target, 'ARCH', arch);
    if (fs.existsSync(exe)) console.log('EXE', exe, fs.statSync(exe).size); else console.log('EXE MISSING', exe);
    for (const f of legalFiles) { try { fs.copyFileSync(path.join(root, 'legal', f), path.join(dir, f)); } catch (e) { console.warn('LEGAL COPY FAILED', f, e && e.message); } }
    try {
      await flipFuses(exe, {
        version: FuseVersion.V1,
        [FuseV1Options.RunAsNode]: false,
        [FuseV1Options.EnableCookieEncryption]: true,
        [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
        [FuseV1Options.EnableNodeCliInspectArguments]: false,
        [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
        [FuseV1Options.OnlyLoadAppFromAsar]: true,
      });
      console.log('FUSES applied');
    } catch (e) { console.warn('FUSES apply failed', e && e.message); }
  }
})().catch((e) => { console.error('PACK FAILED', e); process.exit(1); });
