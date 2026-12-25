'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const skip = new Set(['node_modules', 'dist', 'release', '.git', 'tmp']);
const files = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.isFile() && e.name.endsWith('.js')) files.push(p);
  }
}
for (const d of ['src', 'scripts', 'tests']) { const p = path.join(root, d); if (fs.existsSync(p)) walk(p); }
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) { failed++; console.error('SYNTAX FAIL: ' + path.relative(root, f)); console.error((r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(0, 4).join('\n')); }
}
for (const jf of ['package.json', 'package-lock.json', 'src/shared/ipc-channels.json', 'src/shared/ipc-noargs.json', 'legal/manifest.json']) {
  try { JSON.parse(fs.readFileSync(path.join(root, jf), 'utf8')); } catch (e) { failed++; console.error('JSON FAIL: ' + jf + ' ' + e.message); }
}
console.log('CHECKED_JS=' + files.length + ' FAILED=' + failed);
process.exit(failed ? 1 : 0);
