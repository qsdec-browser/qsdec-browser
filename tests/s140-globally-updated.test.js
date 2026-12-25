'use strict';
// QSDEC Browser 1.5.0 GLOBALLY UPDATED — unit-тесты SEC-01..SEC-10 и новых функций (безопасные синтетические данные).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const guards = require('../src/shared/security-guards.js');
const lsCrypto = require('../src/shared/localsync-crypto.js');
const syncPolicy = require('../src/shared/sync-policy.js');
const fontGuard = require('../src/shared/fonts-guard.js');
const extGuard = require('../src/main/extensions-guard.js');
const policy = require('../src/shared/ipc-policy.js');
const v12 = require('../src/main/v12.js');

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }
function eq(a, b, msg) { assert.strictEqual(a, b, msg); n++; }

// --- SEC-10: allowlist URL ---
for (const u of ['https://example.com/a', 'http://localhost:8080/x']) { const v = guards.checkTabUrl(u); ok(v.ok && v.kind === 'web', u); }
for (const u of ['file:///C:/Windows/win.ini', 'data:text/html,<b>x', 'javascript:alert(1)', 'blob:https://x/y', 'about:blank', 'ms-msdt:/id', 'chrome://settings']) {
  ok(!guards.checkTabUrl(u).ok, 'reject ' + u);
}
ok(guards.checkTabUrl('qsdec://settings').ok && guards.checkTabUrl('qsdec://settings').kind === 'internal', 'qsdec settings');
ok(!guards.checkTabUrl('qsdec://evil').ok, 'qsdec unknown');
ok(guards.checkTabUrl('//example.com').kind === 'web', 'protocol-relative');
ok(guards.checkTabUrl('mailto:a@b.c').kind === 'external', 'mailto external');
ok(!guards.isAllowedExternalUrl('file:///c:/x'), 'external allowlist');
ok(guards.isAllowedExternalUrl('https://example.com'), 'external https');

// --- SEC-06: опасные загрузки ---
for (const p of ['C:\\dl\\setup.exe', 'C:\\dl\\A.PDF.EXE', 'C:\\dl\\x.bat', 'C:\\dl\\s.lnk', 'C:\\dl\\a.js', 'C:\\dl\\f.exe. ', 'C:\\dl\\v.ps1', 'C:\\dl\\m.msi', 'C:\\dl\\c.cmd', 'C:\\dl\\a.zip.scr']) ok(guards.isDangerousDownloadPath(p), p);
for (const p of ['C:\\dl\\book.epub', 'C:\\dl\\doc.pdf', 'C:\\dl\\note.txt', 'C:\\dl\\image.png', 'C:\\dl\\noext']) ok(!guards.isDangerousDownloadPath(p), p);
ok(guards.isEpubPath('C:\\dl\\BOOK.EPUB'), 'epub path');

// --- SEC-08: custom DoH ---
ok(guards.validateCustomDohUrl('https://dns.google/dns-query').ok, 'google doh');
for (const u of ['http://dns.google/dns-query', 'https://localhost/dns-query', 'https://127.0.0.1/dns-query', 'https://10.0.0.5/dns', 'https://192.168.1.1/dns', 'https://169.254.169.254/dns', 'javascript:alert(1)', 'https://user:pass@dns.google/dns-query', 'https://dns.google/', 'https://[::1]/dns']) {
  ok(!guards.validateCustomDohUrl(u).ok, 'reject doh ' + u);
}
ok(guards.splitCustomDohServers('https://dns.google/dns-query https://cloudflare-dns.com/dns-query').ok, 'split doh');
ok(!guards.splitCustomDohServers('https://dns.google/dns-query http://x/y').ok, 'split rejects http');

// --- SEC-09: sync whitelist / passphrase ---
const filtered = syncPolicy.filterSyncSettings({ theme: { mode: 'light' }, ui: { bottomToolbar: true }, downloads: { openAfter: true }, privacy: { x: 1 }, v11: { network: { doh: 'custom' } }, extensions: { paths: ['x'] }, localai: {}, updates: {}, cloud: {}, hotkeys: {}, language: 'ru' });
ok(!('downloads' in filtered) && !('privacy' in filtered) && !('v11' in filtered) && !('extensions' in filtered) && !('localai' in filtered) && !('updates' in filtered) && !('cloud' in filtered) && !('hotkeys' in filtered), 'whitelist excludes sensitive');
ok(filtered.theme && filtered.ui && filtered.language === 'ru' && filtered.nsv === undefined, 'whitelist keeps safe');
ok(!('downloads.openAfter' in filtered), 'openAfter excluded');
ok(syncPolicy.diffSettings({ theme: { mode: 'dark' } }, { theme: { mode: 'light' } }).includes('theme'), 'diff');
const rp = syncPolicy.validateRemotePayload({ bookmarks: [{ url: 'javascript:1' }, { url: 'https://ok.ru', title: 't' }], notes: [{ title: 't', body: 'b' }], settings: { theme: { mode: 'dark' }, downloads: { openAfter: true } } });
eq(rp.bookmarks.length, 1, 'remote bad bookmark dropped'); eq(rp.notes.length, 1, 'remote note'); ok(!('downloads' in rp.settings), 'remote settings whitelist');
ok(syncPolicy.scorePassphrase('123456').weak, 'weak pass'); ok(!syncPolicy.scorePassphrase('Tr0ub4dor&3xyz').weak, 'strong pass'); ok(!syncPolicy.isAcceptablePassphrase('short'), 'short rejected'); ok(syncPolicy.isAcceptablePassphrase('QSDEC-2026!strong'), 'acceptable');

// --- SEC-03: LocalSync pairing + HMAC ---
const key = lsCrypto.derivePairingKey('PAIR-42-code', 'http://192.168.1.5:8080');
const key2 = lsCrypto.derivePairingKey('PAIR-42-code', 'http://192.168.1.5:8080');
ok(key.equals(key2), 'key deterministic');
const body = Buffer.from('{"a":1}');
const ts = lsCrypto.nowSec(), nonce = lsCrypto.newNonce();
const sig = lsCrypto.signRequest(key, 'POST', '/profile', ts, nonce, body);
ok(lsCrypto.verifySignature(key, 'POST', '/profile', ts, nonce, body, sig), 'verify ok');
ok(!lsCrypto.verifySignature(key, 'POST', '/profile', ts, nonce, Buffer.from('{"a":2}'), sig), 'tampered body fails');
ok(!lsCrypto.verifySignature(key, 'GET', '/profile', ts, nonce, body, sig), 'method bound');
ok(lsCrypto.isFreshTimestamp(ts), 'fresh ts'); ok(!lsCrypto.isFreshTimestamp(ts - 1000), 'stale ts');
const hdr = lsCrypto.buildHeaders(key, 'GET', '/ping', Buffer.alloc(0), 'PAIR-42-code');
ok(hdr[lsCrypto.HEADER_CODE] === 'PAIR-42-code' && /^[0-9a-f]{64}$/.test(hdr[lsCrypto.HEADER_SIG]), 'headers built');
ok(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(lsCrypto.fingerprint(key)), 'fingerprint format');

// --- SEC-02: extension dir guard ---
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qsdec-ext-test-'));
const good = path.join(tmp, 'good'); fs.mkdirSync(good);
fs.writeFileSync(path.join(good, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Test Ext', version: '1.0' }));
ok(extGuard.validateExtensionDir(good).ok, 'valid extension dir');
const bad1 = path.join(tmp, 'nomani'); fs.mkdirSync(bad1); ok(!extGuard.validateExtensionDir(bad1).ok, 'no manifest');
const bad2 = path.join(tmp, 'oldmanifest'); fs.mkdirSync(bad2); fs.writeFileSync(path.join(bad2, 'manifest.json'), JSON.stringify({ manifest_version: 1, name: 'x', version: '1' })); ok(!extGuard.validateExtensionDir(bad2).ok, 'manifest v1 rejected');
const bad3 = path.join(tmp, 'broken'); fs.mkdirSync(bad3); fs.writeFileSync(path.join(bad3, 'manifest.json'), '{bad'); ok(!extGuard.validateExtensionDir(bad3).ok, 'broken manifest');
const realOutside = path.join(tmp, 'outside'); fs.mkdirSync(realOutside); fs.writeFileSync(path.join(realOutside, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'x', version: '1' }));
let junc = null; try { junc = path.join(tmp, 'link'); fs.symlinkSync(realOutside, junc, 'junction'); } catch {}
if (junc) ok(!extGuard.validateExtensionDir(junc).ok, 'junction rejected');

// --- SEC-01 / SEC-10 статические проверки ---
const root = path.join(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(root, 'src/main/main.js'), 'utf8');
ok(/sandbox:\s*true/.test(mainSrc), 'main sandbox true');
ok(mainSrc.includes("will-attach-webview"), 'will-attach-webview present');
ok(mainSrc.includes('downloads:open-epub'), 'epub download event');
const preloadSrc = fs.readFileSync(path.join(root, 'src/preload/preload.js'), 'utf8');
ok(!/require\(\s*['"]\.\.\//.test(preloadSrc), 'preload sandbox-safe (no local require)');
const indexHtml = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
ok(indexHtml.includes("script-src 'self'") && !indexHtml.includes("'unsafe-eval'"), 'CSP without unsafe-eval');
ok(indexHtml.includes('fonts.js'), 'fonts.js included');
const ef = fs.readFileSync(path.join(root, 'src/renderer/extrafeatures.js'), 'utf8');
ok(!/new Function\s*\(/.test(ef), 'no new Function execution in renderer');
const ch = JSON.parse(fs.readFileSync(path.join(root, 'src/shared/ipc-channels.json'), 'utf8'));
ok(ch.internalInvoke.includes('fonts:state') && ch.events.includes('downloads:open-epub'), 'channels updated');

// --- IPC policy changes ---
ok(!policy.validateInternalInvokeArgs('extensions:add', [{ path: 'C:\\evil' }]).ok, 'extensions:add rejects path');
ok(policy.validateInternalInvokeArgs('extensions:add', []).ok, 'extensions:add no args ok');
ok(policy.validateInternalInvokeArgs('extensions:add', [{ name: 'x' }]).ok === false, 'extensions:add rejects any args');
ok(policy.validateInternalInvokeArgs('v11:setDoh', []).ok, 'setDoh no args');
ok(policy.validateInternalInvokeArgs('v11:setDoh', [{ confirm: true, custom: 'https://dns.google/dns-query' }]).ok, 'setDoh confirm');
ok(!policy.validateInternalInvokeArgs('v11:setDoh', [{ confirm: 'yes' }]).ok, 'setDoh bad confirm');
ok(!policy.validateInternalInvokeArgs('v11:setDoh', [{ evil: 1 }]).ok, 'setDoh extra key');
ok(policy.validateInternalInvokeArgs('localsync:ping', [{ address: '192.168.1.5', code: '123456' }]).ok, 'localsync code');
ok(!policy.validateInternalInvokeArgs('localsync:pull', [{ address: 'x', evil: 1 }]).ok, 'localsync extra key');
ok(policy.validateInternalInvokeArgs('fonts:select', [{ target: 'clock', id: '' }]).ok, 'fonts select');
ok(policy.validateInternalInvokeArgs('fonts:delete', [{ id: 'f_0123456789ab' }]).ok, 'fonts delete');

// --- SEC-04: ZIP limits ---
function makeZip(entries) {
  const parts = [], central = []; let offset = 0;
  for (const [name, data, method] of entries) {
    const nb = Buffer.from(name, 'utf8');
    const comp = method === 8 ? zlib.deflateRawSync(data, { level: 9 }) : data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(0, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nb.length, 26); local.writeUInt16LE(0, 28);
    parts.push(local, nb, comp);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(method, 10);
    cen.writeUInt32LE(0, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nb.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, nb);
    offset += local.length + nb.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, eocd]);
}
const small = makeZip([['mimetype', Buffer.from('application/epub+zip'), 0], ['a.txt', Buffer.from('hello'), 8]]);
const ents = v12._test.readZipEntries(small);
ok(ents['a.txt'] && ents['a.txt'].toString() === 'hello', 'zip small ok');
const huge = makeZip([['bomb.txt', Buffer.alloc(9 * 1024 * 1024, 0), 8]]);
let threw = false; try { v12._test.readZipEntries(huge); } catch (e) { threw = /лимит|коэффициент/i.test(e.message); }
ok(threw, 'zip bomb rejected by limits (in-memory, before allocation)');
const tooMany = []; for (let i = 0; i < 2001; i++) tooMany.push(['f' + i, Buffer.from('x'), 0]);
let threw2 = false; try { v12._test.readZipEntries(makeZip(tooMany)); } catch (e) { threw2 = /много записей/i.test(e.message); }
ok(threw2, 'too many entries rejected');
let threw3 = false; try { v12._test.readZipEntries(Buffer.from('not a zip')); } catch (e) { threw3 = true; }
ok(threw3, 'malformed zip rejected');

// --- SEC-07: TOTP (storage unavailable in plain Node → memory only, no file) ---
v12._test._resetTotpMemory();
const tr = v12._test.totpSave([{ id: '1', name: 'T', issuer: 'I', secret: 'JBSWY3DPEHPK3PXP' }]);
ok(tr && tr.persisted === false && /памяти/i.test(tr.warning || ''), 'totp unavailable → memory only');
ok(v12._test.totpLoad().length === 1 && v12._test.totpLoad()[0].id === '1', 'totp memory list');
v12._test._resetTotpMemory(); ok(v12._test.totpLoad().length === 0, 'totp reset memory');

// --- Fonts guard ---
function fontBuf(sig, pad = 32) { const b = Buffer.alloc(pad); Buffer.from(sig, 'latin1').copy(b, 0); return b; }
ok(fontGuard.validateFontBuffer(fontBuf('wOF2'), '.woff2').ok, 'woff2 ok');
ok(fontGuard.validateFontBuffer(fontBuf('OTTO'), '.otf').ok, 'otf ok');
ok(fontGuard.validateFontBuffer(fontBuf('true'), '.ttf').ok, 'ttf ok');
ok(!fontGuard.validateFontBuffer(fontBuf('wOF2'), '.ttf').ok, 'mismatch rejected');
ok(!fontGuard.validateFontBuffer(fontBuf('<ht'), '.ttf').ok, 'bad magic rejected');
ok(!fontGuard.validateFontBuffer(Buffer.alloc(0), '.ttf').ok, 'empty rejected');
ok(!fontGuard.validateFontBuffer(fontBuf('wOF2'), '.exe').ok, 'bad ext rejected');
ok(fontGuard.sanitizeFontName('../../evil<>Font.woff2') === 'evil Font', 'font name sanitized');

console.log('S-1.5.0 unit tests: ' + n + ' assertions OK');
