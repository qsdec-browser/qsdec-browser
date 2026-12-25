'use strict';
// QSDEC Browser S-04: тесты строгих IPC-схем, безопасных путей и SSRF-защиты.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const policy = require('../src/shared/ipc-policy.js');
const safeFs = require('../src/main/safe-fs.js');
const safeNet = require('../src/main/safe-net.js');

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push({ name, ok: true }); console.log('  ok: ' + name); }
  catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); console.error('  FAIL: ' + name + ' => ' + (e && e.message || e)); throw e; }
}
async function testAsync(name, fn) {
  try { await fn(); passed++; results.push({ name, ok: true }); console.log('  ok: ' + name); }
  catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); console.error('  FAIL: ' + name + ' => ' + (e && e.message || e)); throw e; }
}
const okPolicy = (ch, args) => assert.strictEqual(policy.validateInternalInvokeArgs(ch, args).ok, true, ch + ' should pass: ' + JSON.stringify(args));
const badPolicy = (ch, args) => assert.strictEqual(policy.validateInternalInvokeArgs(ch, args).ok, false, ch + ' should reject: ' + JSON.stringify(args));
const WIN_VALID = 'C:\\Users\\Tester\\AppData\\Roaming\\QSDEC Browser\\screenshots\\shot.png';

(async () => {
  console.log('S-04 security tests');
  test('v11:openPath policy accepts valid abs path only', () => {
    okPolicy('v11:openPath', [{ path: WIN_VALID }]);
    for (const v of [123, null, {}, [], '', 'relative\\file.png', 'C:\\Users\\..\\Windows\\win.ini', '\\\\server\\share\\x.png', 'C:\\file.png:ads', 'C:\\file.png.', 'C:\\' + 'a'.repeat(2045)]) badPolicy('v11:openPath', [{ path: v }]);
    badPolicy('v11:openPath', [{ path: WIN_VALID, extra: 1 }]);
    badPolicy('v11:openPath', []);
  });
  test('v11:ocrScreen and v11:desktopShot reject any arguments', () => {
    okPolicy('v11:ocrScreen', []); okPolicy('v11:desktopShot', []);
    badPolicy('v11:ocrScreen', [{ evil: 1 }]); badPolicy('v11:desktopShot', [{ evil: 1 }]);
  });
  test('v11:fileDataUrl / screenshots:delete / transcribePath reject bad paths', () => {
    for (const ch of ['v11:fileDataUrl', 'v11:screenshots:delete', 'v11:transcribePath']) {
      okPolicy(ch, [{ path: WIN_VALID }]);
      badPolicy(ch, [{ path: 'C:\\Users\\..\\Windows\\x' }]);
      badPolicy(ch, [{ path: 123 }]);
      badPolicy(ch, [{ path: WIN_VALID, evil: 1 }]);
    }
  });
  test('bookmarks:update nested patch validation', () => {
    okPolicy('bookmarks:update', [{ id: 'b123abc', patch: { title: 'T', url: 'https://example.com/', folder: 'other/work', tags: ['a', 'b'], favicon: null } }]);
    okPolicy('bookmarks:update', [{ id: 'b123abc', patch: { tags: 'one, two' } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: { evil: 1 } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: { id: 'b999', title: 'x' } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: { createdAt: 1 } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: { url: 'javascript:alert(1)' } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: { url: 'file:///C:/Windows/win.ini' } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: { title: 'x'.repeat(600) } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: { tags: { a: 1 } } }]);
    badPolicy('bookmarks:update', [{ id: 'b123abc', patch: {} }]);
    badPolicy('bookmarks:update', [{ id: 123, patch: { title: 'x' } }]);
  });
  test('downloads:virusTotal requires safe path and boolean consent', () => {
    okPolicy('downloads:virusTotal', [{ path: WIN_VALID }]);
    okPolicy('downloads:virusTotal', [{ path: WIN_VALID, uploadConsent: true }]);
    badPolicy('downloads:virusTotal', [{ path: WIN_VALID, uploadConsent: 'yes' }]);
    badPolicy('downloads:virusTotal', [{ path: WIN_VALID, evil: 1 }]);
    badPolicy('downloads:virusTotal', [{ path: '..\\file.exe' }]);
  });
  test('localai:hashFile strict filePath', () => {
    okPolicy('localai:hashFile', [{ filePath: WIN_VALID }]);
    badPolicy('localai:hashFile', [{ filePath: 123 }]);
    badPolicy('localai:hashFile', [{ filePath: 'C:\\Users\\..\\x.exe' }]);
    badPolicy('localai:hashFile', [{ filePath: WIN_VALID, extra: 1 }]);
  });
  test('v12:epubOpen strict path', () => {
    okPolicy('v12:epubOpen', [{ path: 'C:\\Books\\book.epub' }]);
    badPolicy('v12:epubOpen', [{ path: 'C:\\Books\\..\\x.epub' }]);
    badPolicy('v12:epubOpen', [{ path: 'book.epub' }]);
  });

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'qsdec-s04-test-'));
  const base = path.join(tmpRoot, 'allowed');
  const outside = path.join(tmpRoot, 'outside');
  fs.mkdirSync(base, { recursive: true }); fs.mkdirSync(outside, { recursive: true });
  const imgFile = path.join(base, 'shot.png'); fs.writeFileSync(imgFile, Buffer.from('PNGDATA', 'utf8'));
  const txtFile = path.join(base, 'note.txt'); fs.writeFileSync(txtFile, 'hello', 'utf8');
  const outFile = path.join(outside, 'secret.txt'); fs.writeFileSync(outFile, 'secret', 'utf8');
  let junction = null; let junctionSupported = false;
  try { junction = path.join(base, 'junc'); fs.symlinkSync(outside, junction, 'junction'); junctionSupported = true; } catch {}
  let symlinkFile = null; let fileSymlinkSupported = false;
  try { symlinkFile = path.join(base, 'link.txt'); fs.symlinkSync(outFile, symlinkFile, 'file'); fileSymlinkSupported = true; } catch {}

  test('safe-fs valid read inside base and extension check', () => {
    const r = safeFs.readFileInside(base, imgFile, { requireAbsolute: true, allowedExt: ['.png'], maxBytes: 1024 });
    assert.strictEqual(r.ok, true); assert.strictEqual(r.buf.toString(), 'PNGDATA');
    const badExt = safeFs.readFileInside(base, txtFile, { requireAbsolute: true, allowedExt: ['.png'], maxBytes: 1024 });
    assert.strictEqual(badExt.ok, false);
  });
  test('safe-fs rejects traversal, absolute outside, UNC, ADS, relative, missing, long path, oversize', () => {
    assert.strictEqual(safeFs.readFileInside(base, path.join(base, '..', 'outside', 'secret.txt'), { requireAbsolute: true }).ok, false);
    assert.strictEqual(safeFs.readFileInside(base, outFile, { requireAbsolute: true }).ok, false);
    assert.strictEqual(safeFs.readFileInside(base, '\\\\server\\share\\x.png', { requireAbsolute: true }).ok, false);
    assert.strictEqual(safeFs.readFileInside(base, imgFile + ':ads', { requireAbsolute: true }).ok, false);
    assert.strictEqual(safeFs.readFileInside(base, 'shot.png', { requireAbsolute: true }).ok, false);
    assert.strictEqual(safeFs.readFileInside(base, path.join(base, 'missing.png'), { requireAbsolute: true }).ok, false);
    assert.strictEqual(safeFs.readFileInside(base, 'C:\\' + 'a'.repeat(2050), { requireAbsolute: true }).ok, false);
    assert.strictEqual(safeFs.readFileInside(base, imgFile, { requireAbsolute: true, maxBytes: 2 }).ok, false);
  });
  test('safe-fs rejects junction/symlink outside allowed dir', () => {
    if (!junctionSupported && !fileSymlinkSupported) { console.log('  (skip: symlink/junction creation unavailable)'); return; }
    if (junctionSupported) {
      const r = safeFs.readFileInside(base, path.join(junction, 'secret.txt'), { requireAbsolute: true });
      assert.strictEqual(r.ok, false, 'junction escape must be rejected');
    }
    if (fileSymlinkSupported) {
      const r = safeFs.readFileInside(base, symlinkFile, { requireAbsolute: true });
      assert.strictEqual(r.ok, false, 'file symlink must be rejected');
    }
  });
  test('safe-fs unlink only inside dir', () => {
    const copy = path.join(base, 'copy.png'); fs.writeFileSync(copy, 'x');
    assert.strictEqual(safeFs.unlinkInside(base, outFile, { requireAbsolute: true }).ok, false);
    assert.strictEqual(fs.existsSync(outFile), true);
    assert.strictEqual(safeFs.unlinkInside(base, copy, { requireAbsolute: true, allowedExt: ['.png'] }).ok, true);
    assert.strictEqual(fs.existsSync(copy), false);
  });
  test('safe-fs resolveRelativeInside blocks traversal and absolute', () => {
    assert.strictEqual(safeFs.resolveRelativeInside(base, 'a/b.png').ok, true);
    assert.strictEqual(safeFs.resolveRelativeInside(base, '../outside/secret.txt').ok, false);
    assert.strictEqual(safeFs.resolveRelativeInside(base, 'C:\\Windows\\win.ini').ok, false);
  });

  await testAsync('safe-net blocks internal/special URLs and bad schemes', async () => {
    const blocked = ['http://127.0.0.1/', 'http://localhost/', 'http://10.0.0.1/', 'http://172.16.1.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://[fe80::1]/', 'http://[fc00::1]/', 'file:///C:/Windows/win.ini', 'javascript:alert(1)', 'data:text/plain,hello', 'http://user:pass@example.com/'];
    for (const u of blocked) {
      const r = await safeNet.validateUrl(u);
      assert.strictEqual(r.ok, false, 'must block ' + u);
    }
    const okIp = await safeNet.validateUrl('https://8.8.8.8/');
    assert.strictEqual(okIp.ok, true);
    const httpsOnly = await safeNet.validateUrl('http://8.8.8.8/', { requireHttps: true });
    assert.strictEqual(httpsOnly.ok, false);
    const localAllowed = await safeNet.validateUrl('http://127.0.0.1:11434/', { allowLoopback: true, allowLocalHttp: true });
    assert.strictEqual(localAllowed.ok, true);
    const dnsFail = await safeNet.validateUrl('https://qsdec-s04-nonexistent.invalid/');
    assert.strictEqual(dnsFail.ok, false);
  });

  // Контролируемые локальные серверы только для проверки редиректов/тайм-аутов/размера.
  let hitsForbidden = 0;
  const srvForbidden = http.createServer((req, res) => { hitsForbidden++; res.writeHead(200); res.end('TOP SECRET'); });
  await new Promise((r) => srvForbidden.listen(0, '127.0.0.1', r));
  const portB = srvForbidden.address().port;
  let hitsAllowed = 0;
  const srv = http.createServer((req, res) => {
    hitsAllowed++;
    if (req.url === '/ok') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('hello'); return; }
    if (req.url === '/r1') { res.writeHead(302, { Location: '/r2' }); res.end(); return; }
    if (req.url === '/r2') { res.writeHead(302, { Location: '/ok' }); res.end(); return; }
    if (req.url === '/to-forbidden') { res.writeHead(302, { Location: `http://127.0.0.1:${portB}/secret` }); res.end(); return; }
    if (req.url === '/to-creds') { res.writeHead(302, { Location: `http://user:pass@127.0.0.1:${portB}/secret` }); res.end(); return; }
    if (req.url === '/loop') { res.writeHead(302, { Location: '/loop' }); res.end(); return; }
    if (req.url === '/slow') { setTimeout(() => { res.writeHead(200); res.end('late'); }, 500); return; }
    if (req.url === '/big') { res.writeHead(200); res.end('x'.repeat(5000)); return; }
    if (req.url === '/missing') { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200); res.end('ok');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const portA = srv.address().port;
  const originA = `http://127.0.0.1:${portA}`;
  const originOpts = { allowOrigins: [originA] };

  await testAsync('safe-net without test allowlist blocks loopback before request', async () => {
    const before = { a: hitsAllowed, b: hitsForbidden };
    const r = await safeNet.safeRequest(`${originA}/ok`, { timeoutMs: 2000 });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(hitsAllowed, before.a); assert.strictEqual(hitsForbidden, before.b);
  });
  await testAsync('safe-net allowed controlled local origin performs request', async () => {
    const r = await safeNet.safeRequest(`${originA}/ok`, { ...originOpts, maxBytes: 1024 });
    assert.strictEqual(r.ok, true); assert.strictEqual(r.status, 200); assert.strictEqual(r.text(), 'hello');
  });
  await testAsync('safe-net follows multiple redirects on allowed origin', async () => {
    const r = await safeNet.safeRequest(`${originA}/r1`, { ...originOpts, maxBytes: 1024 });
    assert.strictEqual(r.ok, true); assert.strictEqual(r.text(), 'hello'); assert.strictEqual(r.redirects, 2);
  });
  await testAsync('safe-net blocks redirect to non-allowlisted address and target gets no request', async () => {
    const before = hitsForbidden;
    const r = await safeNet.safeRequest(`${originA}/to-forbidden`, { ...originOpts, maxBytes: 1024 });
    assert.strictEqual(r.ok, false); assert.ok(/Перенаправление запрещено/.test(r.error || ''));
    assert.strictEqual(hitsForbidden, before);
  });
  await testAsync('safe-net blocks redirect with credentials', async () => {
    const before = hitsForbidden;
    const r = await safeNet.safeRequest(`${originA}/to-creds`, { ...originOpts, maxBytes: 1024 });
    assert.strictEqual(r.ok, false); assert.strictEqual(hitsForbidden, before);
  });
  await testAsync('safe-net stops excessive redirects', async () => {
    const r = await safeNet.safeRequest(`${originA}/loop`, { ...originOpts, maxRedirects: 2, maxBytes: 1024 });
    assert.strictEqual(r.ok, false); assert.ok(/много перенаправлений/i.test(r.error || ''));
  });
  await testAsync('safe-net enforces timeout', async () => {
    const r = await safeNet.safeRequest(`${originA}/slow`, { ...originOpts, timeoutMs: 80, maxBytes: 1024 });
    assert.strictEqual(r.ok, false); assert.ok(/Тайм-аут/.test(r.error || ''));
  });
  await testAsync('safe-net enforces response size limit', async () => {
    const r = await safeNet.safeRequest(`${originA}/big`, { ...originOpts, maxBytes: 100 });
    assert.strictEqual(r.ok, false); assert.ok(/слишком большой/i.test(r.error || ''));
  });
  await testAsync('safe-net returns non-2xx as error status', async () => {
    const r = await safeNet.safeRequest(`${originA}/missing`, { ...originOpts, maxBytes: 1024 });
    assert.strictEqual(r.ok, false); assert.strictEqual(r.status, 404);
  });

  await new Promise((r) => srv.close(r)); await new Promise((r) => srvForbidden.close(r));
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}

  const out = { testedAt: new Date().toISOString(), passed, failed: results.filter((x) => !x.ok).length, paused: 0, results, notes: ['TLS self-signed certificate and DNS rebinding runtime are not tested here (NOT TESTED).', 'Junction/symlink tests: ' + (junctionSupported ? 'junction created' : 'junction unavailable') + ', ' + (fileSymlinkSupported ? 'file symlink created' : 'file symlink unavailable')] };
  fs.writeFileSync(path.join(__dirname, 's04-security-results.json'), JSON.stringify(out, null, 2), 'utf8');
  console.log(`S-04 security tests: ${passed} tests OK`);
})().catch((e) => { console.error('S04_TESTS_FAILED', e && e.stack || e); process.exit(1); });
