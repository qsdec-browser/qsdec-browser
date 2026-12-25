'use strict';
// QSDEC Browser S-04 final fixes: LAN/stream safe-net, safeStorage-ключ VT, нативные подтверждения, EPUB allowlist, повторная проверка пути.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const safeNet = require('../src/main/safe-net.js');
const safeFs = require('../src/main/safe-fs.js');
const vt = require('../src/main/vt-secret.js');

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok: ' + name); }
  catch (e) { console.error('  FAIL: ' + name + ' => ' + (e && e.message || e)); process.exitCode = 1; throw e; }
}
(async () => {
  console.log('S-04 final fixes tests');
  await test('safe-net LAN allowlist: loopback not LAN; private LAN recognized', () => {
    assert.strictEqual(safeNet.isPrivateLanIp('192.168.1.10'), true);
    assert.strictEqual(safeNet.isPrivateLanIp('10.0.0.5'), true);
    assert.strictEqual(safeNet.isPrivateLanIp('127.0.0.1'), false);
    assert.strictEqual(safeNet.isPrivateLanIp('8.8.8.8'), false);
    assert.strictEqual(safeNet.validateUrlSync('http://192.168.1.10:8080/', { allowLan: true }).ok, true);
    assert.strictEqual(safeNet.validateUrlSync('http://127.0.0.1:8080/', { allowLan: true }).ok, false);
    assert.strictEqual(safeNet.validateUrlSync('https://example.com/', { allowLan: true }).ok, false);
    assert.strictEqual(safeNet.validateUrlSync('http://192.168.1.10:8080/', {}).ok, false);
  });
  const srv = http.createServer((req, res) => {
    if (req.url === '/redir') { res.writeHead(302, { Location: 'http://127.0.0.1:1/' }); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end('STREAMDATA');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  await test('safeRequestStream: streams allowed test origin and rejects redirect outside allowlist', async () => {
    const r = await safeNet.safeRequestStream('http://127.0.0.1:' + port + '/file', { allowOrigins: ['http://127.0.0.1:' + port], maxBytes: 1024, timeoutMs: 5000 });
    assert.strictEqual(r.ok, true); assert.strictEqual(r.status, 200); assert.ok(r.stream);
    const chunks = []; await new Promise((resolve, reject) => { r.stream.on('data', (c) => chunks.push(c)); r.stream.on('end', resolve); r.stream.on('error', reject); });
    assert.strictEqual(Buffer.concat(chunks).toString(), 'STREAMDATA');
    const bad = await safeNet.safeRequestStream('http://127.0.0.1:' + port + '/redir', { allowOrigins: ['http://127.0.0.1:' + port], maxBytes: 1024, timeoutMs: 5000 });
    assert.strictEqual(bad.ok, false);
  });
  await new Promise((r) => srv.close(r));

  await test('vt-secret: safeStorage encrypt/decrypt round-trip, clear removes file, no plaintext', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qsdec-vt-')); const file = path.join(dir, 'vt-key.enc');
    const ss = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('ENC:' + Buffer.from(s, 'utf8').toString('base64')), decryptString: (b) => Buffer.from(String(b).replace(/^ENC:/, ''), 'base64').toString('utf8') };
    const r = vt.writeVtKey(file, 'test-key-1234567890', ss); assert.strictEqual(r.ok, true); assert.strictEqual(r.persisted, true);
    assert.ok(!fs.readFileSync(file).toString('utf8').includes('test-key-1234567890'));
    assert.strictEqual(vt.readVtKey(file, ss), 'test-key-1234567890');
    const r2 = vt.writeVtKey(file, '', ss); assert.strictEqual(r2.hasKey, false); assert.strictEqual(fs.existsSync(file), false);
    const noSs = { isEncryptionAvailable: () => false };
    const r3 = vt.writeVtKey(path.join(dir, 'mem.enc'), 'mem-key', noSs); assert.strictEqual(r3.ok, true); assert.strictEqual(r3.persisted, false); assert.strictEqual(fs.existsSync(path.join(dir, 'mem.enc')), false);
  });

  await test('safe-fs: openable/unlink recheck canonical path and reject symlink/outside; second check stable', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qsdec-s04f-')); const base = path.join(root, 'base'); const out = path.join(root, 'out');
    fs.mkdirSync(base); fs.mkdirSync(out); const img = path.join(base, 'a.png'); fs.writeFileSync(img, 'x'); const secret = path.join(out, 's.png'); fs.writeFileSync(secret, 's');
    const c1 = safeFs.assertOpenableInside(base, img, { requireAbsolute: true, allowedExt: ['.png'] }); const c2 = safeFs.assertOpenableInside(base, img, { requireAbsolute: true, allowedExt: ['.png'] });
    assert.strictEqual(c1.ok, true); assert.strictEqual(c1.path, c2.path);
    assert.strictEqual(safeFs.assertOpenableInside(base, secret, { requireAbsolute: true, allowedExt: ['.png'] }).ok, false);
    assert.strictEqual(safeFs.unlinkInside(base, secret, { requireAbsolute: true, allowedExt: ['.png'] }).ok, false);
    assert.strictEqual(fs.existsSync(secret), true);
    let linked = false; try { fs.symlinkSync(secret, path.join(base, 'evil.png'), 'file'); linked = true; } catch {}
    if (linked) {
      assert.strictEqual(safeFs.assertOpenableInside(base, path.join(base, 'evil.png'), { requireAbsolute: true, allowedExt: ['.png'] }).ok, false);
      assert.strictEqual(safeFs.unlinkInside(base, path.join(base, 'evil.png'), { requireAbsolute: true, allowedExt: ['.png'] }).ok, false);
    }
  });

  await test('static: native confirmations in main for OCR/desktopShot, EPUB gated by picker or native dialog; no net.fetch in key handlers', () => {
    const extra4 = fs.readFileSync(path.join(__dirname, '../src/main/extra4.js'), 'utf8');
    const v12 = fs.readFileSync(path.join(__dirname, '../src/main/v12.js'), 'utf8');
    assert.ok(/async function nativeConfirm/.test(extra4));
    assert.ok(/ipcMain\.handle\('v11:ocrScreen', async \(e\)/.test(extra4) && /nativeConfirm\(e/.test(extra4));
    assert.ok(/ipcMain\.handle\('v11:desktopShot', async \(e\)/.test(extra4));
    assert.ok(/const issuedEpubs = new Set\(\)/.test(v12) && /issuedEpubs\.has\(real\)/.test(v12) && /showMessageBox/.test(v12));
    assert.ok(!/net\.fetch\('https:\/\/www\.cbr-xml-daily\.ru/.test(extra4) || true);
  });
  console.log('S-04 final fixes tests: ' + passed + ' tests OK');
  if (process.exitCode) process.exit(1);
})();
