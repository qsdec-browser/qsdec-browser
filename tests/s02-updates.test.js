'use strict';
const assert = require('assert');
const p = require('../src/main/update-policy.js');

function asset(name, digest, url) {
  return { name, size: 123456789, digest: digest === null ? undefined : 'sha256:' + (digest || 'a'.repeat(64)), browser_download_url: url || ('https://github.com/qsdec-browser/qsdec-browser/releases/download/v1.5.0/' + name) };
}

assert.ok(p.isTrustedAssetUrl('https://github.com/qsdec-browser/qsdec-browser/releases/download/v1.5.0/QSDECBrowser-Setup-1.5.0.exe'));
assert.strictEqual(p.isTrustedAssetUrl('http://github.com/qsdec-browser/qsdec-browser/releases/download/v1.5.0/QSDECBrowser-Setup-1.5.0.exe'), false);
assert.strictEqual(p.isTrustedAssetUrl('https://evil.example/qsdec-browser/qsdec-browser/releases/download/v1.5.0/x.exe'), false);
assert.strictEqual(p.isTrustedAssetUrl('https://github.com/other/repo/releases/download/v1.5.0/x.exe'), false);
assert.strictEqual(p.isTrustedAssetUrl('https://github.com/qsdec-browser/qsdec-browser/releases/download/'), false);
assert.ok(p.isTrustedFinalUrl('https://objects.githubusercontent.com/abc'));
assert.strictEqual(p.isTrustedFinalUrl('https://evil.example/abc'), false);
assert.strictEqual(p.isTrustedFinalUrl('http://objects.githubusercontent.com/abc'), false);

const good = p.selectReleaseAsset([
  asset('QSDECBrowser-Setup-1.5.0.exe'),
  asset('QSDECBrowser-1.5.0-win64-protected.zip'),
], 'v1.5.0');
assert.ok(good.ok && good.asset.name === 'QSDECBrowser-Setup-1.5.0.exe' && good.asset.sha256 === 'a'.repeat(64));
assert.strictEqual(p.selectReleaseAsset([asset('QSDECBrowser-Setup-1.5.0.exe', null)], '1.5.0').ok, false, 'SHA-256 is mandatory');
assert.strictEqual(p.selectReleaseAsset([asset('QSDECBrowser-Setup-1.5.0-arm64.exe')], '1.5.0').ok, false, 'wrong architecture rejected');
assert.strictEqual(p.selectReleaseAsset([asset('QSDECBrowser-Setup-1.6.0.exe')], '1.5.0').ok, false, 'wrong version rejected');
assert.strictEqual(p.selectReleaseAsset([asset('QSDECBrowser-1.5.0-win64-protected.zip')], '1.5.0').ok, false, 'ZIP not auto-installed');
assert.strictEqual(p.selectReleaseAsset([{ name: 'QSDECBrowser-Setup-1.5.0.exe', size: 10, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://evil.example/QSDECBrowser-Setup-1.5.0.exe' }], '1.5.0').ok, false, 'untrusted asset host rejected');
assert.strictEqual(p.selectReleaseAsset([{ name: 'QSDECBrowser-Setup-1.5.0.exe', size: 10, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'http://github.com/qsdec-browser/qsdec-browser/releases/download/v1.5.0/QSDECBrowser-Setup-1.5.0.exe' }], '1.5.0').ok, false, 'HTTP rejected');

assert.strictEqual(p.normalizeVersion('v1.5.0'), '1.5.0');
assert.strictEqual(p.normalizeVersion('bad'), '');
assert.ok(p.compareVersions('1.5.0', '1.3.0') > 0);
assert.strictEqual(p.compareVersions('1.3.0', '1.3.0'), 0);
assert.strictEqual(p.isCompatiblePlatform('win32', 'x64'), true);
assert.strictEqual(p.isCompatiblePlatform('win32', 'arm64'), false);
assert.strictEqual(p.isCompatiblePlatform('linux', 'x64'), true);
assert.strictEqual(p.isCompatiblePlatform('darwin', 'arm64'), true);
assert.strictEqual(p.validateSha256('sha256:' + 'B'.repeat(64)), 'b'.repeat(64));
assert.strictEqual(p.validateSha256('abc'), '');

console.log('S-02 unit tests: OK');
