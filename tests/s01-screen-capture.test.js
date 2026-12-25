'use strict';
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const mod = require('../src/main/screen-capture.js');

const internal = path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
const internalUrl = pathToFileURL(internal).href;

// 1. Origin validation
assert.strictEqual(mod.resolveCaptureOrigin('', internal), null, 'empty URL must be rejected');
assert.strictEqual(mod.resolveCaptureOrigin('data:text/html,hi', internal), null, 'data: must be rejected');
assert.strictEqual(mod.resolveCaptureOrigin('blob:https://example.com/x', internal), null, 'blob: must be rejected');
assert.strictEqual(mod.resolveCaptureOrigin('file:///C:/Windows/win.ini', internal), null, 'other file: must be rejected');
assert.strictEqual(mod.resolveCaptureOrigin('file:///etc/passwd', internal), null, 'other unix file: must be rejected');
const http = mod.resolveCaptureOrigin('https://example.com/path?q=1', internal);
assert.ok(http && http.origin === 'https://example.com' && http.internal === false, 'https origin accepted');
const internalOrigin = mod.resolveCaptureOrigin(internalUrl + '?x=1#y', internal);
assert.ok(internalOrigin && internalOrigin.internal === true, 'internal renderer file accepted');
if (process.platform === 'win32') {
  assert.ok(mod.resolveCaptureOrigin(pathToFileURL(internal).href.replace('file:///', 'file:///').toUpperCase(), internal), 'Windows file path comparison is case-insensitive');
}
assert.strictEqual(mod.resolveCaptureOrigin('javascript:alert(1)', internal), null, 'javascript: rejected');

// 2. Source sanitization
const fakeSources = [
  { id: 'screen:0:0', name: 'Screen 1', thumbnail: { toDataURL: () => 'data:image/png;base64,AAAA' } },
  { id: 'window:123:0', name: 'Window A', thumbnail: { toDataURL: () => 'javascript:alert(1)' } },
  { id: 'window:123:0', name: 'Duplicate', thumbnail: { toDataURL: () => '' } },
  { id: 'evil;rm', name: 'Bad', thumbnail: { toDataURL: () => 'data:image/png;base64,AAAA' } },
  { id: 'screen:1:0', name: '  Screen   2  ', thumbnail: null },
];
const clean = mod.sanitizeSources(fakeSources);
assert.strictEqual(clean.length, 3, 'invalid IDs and duplicates removed');
assert.strictEqual(clean[0].id, 'screen:0:0', 'screens sorted first');
assert.strictEqual(clean[0].thumbnail, 'data:image/png;base64,AAAA', 'valid thumbnail preserved');
const win = clean.find((s) => s.id === 'window:123:0');
assert.ok(win && win.thumbnail === '', 'unsafe thumbnail rejected');
const screen2 = clean.find((s) => s.id === 'screen:1:0');
assert.ok(screen2 && screen2.name === 'Screen 2', 'source name normalized');
assert.strictEqual(mod.sanitizeSources(null).length, 0, 'invalid source list returns empty');

// 3. Choice allowlist
assert.strictEqual(mod.pickSourceById(fakeSources, 'screen:0:0'), fakeSources[0], 'known source returned');
assert.strictEqual(mod.pickSourceById(fakeSources, 'window:123:0'), fakeSources[1], 'known window returned');
assert.strictEqual(mod.pickSourceById(fakeSources, 'screen:999:0'), null, 'unknown source rejected');
assert.strictEqual(mod.pickSourceById(fakeSources, '../screen:0:0'), null, 'malformed id rejected');
assert.strictEqual(mod.pickSourceById(fakeSources, ''), null, 'empty id rejected');

console.log('S-01 unit tests: 18 assertions OK');
