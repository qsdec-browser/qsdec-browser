'use strict';
// Регрессионные проверки S-03: renderer-вызовы не должны противоречить IPC-политике.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const policy = require('../src/shared/ipc-policy.js');
const NOARGS = new Set(require('../src/shared/ipc-noargs.json'));

const rendererDir = path.resolve(__dirname, '..', 'src', 'renderer');
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(js|html)$/i.test(e.name)) out.push(p);
  }
  return out;
}

let count = 0;
function check(name, fn) { fn(); count++; console.log('  ok:', name); }

console.log('S-03 renderer IPC usage regression tests');

check('updates:download policy allows no args and blocks spoofed args', () => {
  assert.deepStrictEqual(policy.validateInternalInvokeArgs('updates:download', []), { ok: true });
  const bad = policy.validateInternalInvokeArgs('updates:download', [{ url: 'https://example.com/evil.exe', sha256: '0'.repeat(64) }]);
  assert.strictEqual(bad.ok, false, 'аргументы updates:download должны отклоняться политикой');
});

check('legacy update banner invokes updates:download without arguments', () => {
  const file = path.join(rendererDir, 'extrafeatures.js');
  const src = fs.readFileSync(file, 'utf8');
  assert.ok(/A\.invoke\(\s*['"]updates:download['"]\s*\)/.test(src), 'должен быть вызов updates:download без аргументов');
  assert.ok(!/\.invoke\(\s*['"]updates:download['"]\s*,/.test(src), 'нельзя передавать аргументы в updates:download');
});

check('citations:add accepts year and still rejects unknown fields', () => {
  const ok = policy.validateInternalInvokeArgs('citations:add', [{
    quote: 'Цитата', author: 'Автор', year: '2026', title: 'Источник', url: 'https://example.com/',
  }]);
  assert.deepStrictEqual(ok, { ok: true });
  const bad = policy.validateInternalInvokeArgs('citations:add', [{ quote: 'q', evil: 'x' }]);
  assert.strictEqual(bad.ok, false);
});

check('citations UI passes year to citations:add', () => {
  // После модуляризации вызов перенесён в pages-citations-compare.js — ищем по всем renderer-файлам.
  let m = null;
  for (const file of walk(rendererDir)) {
    const src = fs.readFileSync(file, 'utf8');
    const found = src.match(/invoke\(\s*['"]citations:add['"]\s*,\s*\{[^}]*\}/s);
    if (found) { m = found; break; }
  }
  assert.ok(m, 'вызов citations:add должен присутствовать');
  assert.ok(/\byear\s*:/.test(m[0]), 'вызов citations:add должен передавать year');
});

check('all renderer calls to restricted no-arg channels pass no arguments', () => {
  const policySrc = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'shared', 'ipc-policy.js'), 'utf8');
  const line = (policySrc.match(/channel === 'bookmarks:import'[^\n]*/) || [''])[0];
  const restricted = new Set([...line.matchAll(/channel === '([^']+)'/g)].map((x) => x[1]));
  assert.ok(restricted.has('updates:download') && restricted.has('citations:add') === false);
  const problems = [];
  for (const file of walk(rendererDir)) {
    const src = fs.readFileSync(file, 'utf8');
    const re = /\.invoke\(\s*['"]([^'"]+)['"]\s*,\s*([^)]*)\)/gs;
    let m;
    while ((m = re.exec(src))) {
      const ch = m[1];
      const args = (m[2] || '').trim();
      if (args && (NOARGS.has(ch) || restricted.has(ch))) {
        problems.push(`${path.relative(rendererDir, file)}:${src.slice(0, m.index).split(/\r?\n/).length} ${ch}`);
      }
    }
  }
  assert.deepStrictEqual(problems, [], 'вызовы с аргументами в каналы без аргументов: ' + problems.join('; '));
});

console.log(`S-03 renderer IPC usage tests: ${count} tests OK`);
