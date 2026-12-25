'use strict';
// QSDEC Browser S-04: тесты сетевых вызовов (только контролируемые локальные серверы и фиктивные данные).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const safeNet = require('../src/main/safe-net.js');

const results = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; results.push({ name, ok: true }); console.log('  ok: ' + name); }
  catch (e) { results.push({ name, ok: false, error: String((e && e.stack) || e) }); console.error('  FAIL: ' + name + ' => ' + (e && e.message || e)); }
}

(async () => {
  console.log('S-04 network audit tests');
  let bHits = 0; let bLastHeaders = null; let forbiddenHits = 0; let forbiddenLastHeaders = null;

  const serverB = http.createServer((req, res) => {
    bHits += 1; bLastHeaders = req.headers;
    res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('B');
  });
  const forbidden = http.createServer((req, res) => { forbiddenHits += 1; forbiddenLastHeaders = req.headers; res.writeHead(200); res.end('FORBIDDEN'); });
  await new Promise((r) => serverB.listen(0, '127.0.0.1', r));
  await new Promise((r) => forbidden.listen(0, '127.0.0.1', r));
  const bPort = serverB.address().port;
  const fPort = forbidden.address().port;

  let aPort = 0;
  const serverA = http.createServer((req, res) => {
    const u = req.url;
    if (u === '/final') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('CHAIN'); return; }
    if (u === '/chain1') { res.writeHead(302, { Location: '/chain2' }); res.end(); return; }
    if (u === '/chain2') { res.writeHead(302, { Location: '/final' }); res.end(); return; }
    if (u === '/loop') { res.writeHead(302, { Location: '/loop' }); res.end(); return; }
    if (u === '/redir-forbidden') { res.writeHead(302, { Location: 'http://127.0.0.1:' + fPort + '/forbidden' }); res.end(); return; }
    if (u === '/redir-cross') { res.writeHead(302, { Location: 'http://127.0.0.1:' + bPort + '/from-a' }); res.end(); return; }
    if (u === '/redir-same') { res.writeHead(302, { Location: 'http://127.0.0.1:' + aPort + '/same-echo' }); res.end(); return; }
    if (u === '/same-echo') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(req.headers)); return; }
    if (u === '/slow' || u === '/slow2') { return; }
    if (u === '/big') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('x'.repeat(5000)); return; }
    res.writeHead(404); res.end('no');
  });
  await new Promise((r) => serverA.listen(0, '127.0.0.1', r));
  aPort = serverA.address().port;
  const aOrigin = 'http://127.0.0.1:' + aPort;
  const bOrigin = 'http://127.0.0.1:' + bPort;
  const fOrigin = 'http://127.0.0.1:' + fPort;

  await test('allowed HTTPS endpoint (public literal IP, without making request)', async () => {
    const v = await safeNet.validateUrl('https://1.1.1.1/', { requireHttps: true });
    assert.strictEqual(v.ok, true);
    assert.strictEqual(v.url.startsWith('https://1.1.1.1/'), true);
    assert.strictEqual((await safeNet.validateUrl('https://example.com/', { requireHttps: true })).ok, true);
  });

  await test('forbidden protocols rejected', async () => {
    for (const u of ['ftp://example.com/x', 'file:///C:/Windows/win.ini', 'javascript:alert(1)', 'data:text/plain,x', 'ws://example.com/', 'gopher://example.com/']) {
      assert.strictEqual(safeNet.validateUrlSync(u).ok, false, u);
      assert.strictEqual((await safeNet.validateUrl(u)).ok, false, u);
    }
    assert.strictEqual(safeNet.validateUrlSync('http://example.com/', { requireHttps: true }).ok, false);
  });

  await test('localhost and loopback rejected (IPv4 and IPv6)', async () => {
    for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://[::1]/', 'http://127.0.0.1:8080/x', 'http://[::ffff:127.0.0.1]/']) {
      assert.strictEqual(safeNet.validateUrlSync(u).ok, false, u);
      assert.strictEqual((await safeNet.validateUrl(u)).ok, false, u);
    }
    assert.strictEqual(safeNet.validateUrlSync('http://127.0.0.1/', { allowLan: true }).ok, false);
    assert.strictEqual(safeNet.validateUrlSync('http://localhost/', { allowLan: true }).ok, false);
  });

  await test('private IPv4 ranges blocked by default; allowLan allows only private IPv4, not loopback', async () => {
    for (const u of ['http://10.0.0.1/', 'http://172.16.0.1/', 'http://172.31.255.1/', 'http://192.168.1.1/', 'http://169.254.1.1/', 'http://100.64.0.1/', 'http://[::1]/']) {
      assert.strictEqual(safeNet.validateUrlSync(u).ok, false, u);
    }
    assert.strictEqual(safeNet.validateUrlSync('http://192.168.1.1/', { allowLan: true }).ok, true);
    assert.strictEqual(safeNet.validateUrlSync('http://10.1.2.3/', { allowLan: true }).ok, true);
    assert.strictEqual(safeNet.validateUrlSync('http://172.16.0.1/', { allowLan: true }).ok, true);
    assert.strictEqual(safeNet.validateUrlSync('http://127.0.0.1/', { allowLan: true }).ok, false);
    assert.strictEqual(safeNet.validateUrlSync('http://localhost/', { allowLan: true }).ok, false);
    assert.strictEqual(safeNet.validateUrlSync('https://example.com/', { allowLan: true }).ok, false);
  });

  await test('IPv6 loopback and link-local blocked', async () => {
    for (const ip of ['::1', 'fe80::1', 'fe80::abcd', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', 'ff02::1']) {
      assert.strictEqual(safeNet.isBlockedIp(ip), true, ip);
    }
    assert.strictEqual(safeNet.isBlockedIp('2606:4700:4700::1111'), false);
    assert.strictEqual(safeNet.validateUrlSync('http://[fe80::1]/').ok, false);
    assert.strictEqual((await safeNet.validateUrl('http://[fe80::1]/')).ok, false);
  });

  await test('DNS error rejected', async () => {
    const v = await safeNet.validateUrl('https://qsdec-nonexistent-host-for-s04.invalid/');
    assert.strictEqual(v.ok, false);
    assert.ok(/DNS/i.test(v.error || ''), v.error || 'no error');
  });

  await test('redirect to forbidden address blocked and target receives no request', async () => {
    forbiddenHits = 0;
    const r = await safeNet.safeRequest(aOrigin + '/redir-forbidden', { allowOrigins: [aOrigin], maxBytes: 1024, timeoutMs: 5000, maxRedirects: 3 });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(forbiddenHits, 0, 'forbidden server must not receive request');
  });

  await test('cross-origin redirect strips secret headers; same-origin keeps them', async () => {
    bHits = 0; bLastHeaders = null;
    const secretHeaders = { Authorization: 'Bearer test-secret', Cookie: 'sid=test-cookie', 'x-apikey': 'test-key', 'X-Safe': 'keep-me' };
    const cross = await safeNet.safeRequest(aOrigin + '/redir-cross', { allowOrigins: [aOrigin, bOrigin], headers: secretHeaders, maxBytes: 1024, timeoutMs: 5000, maxRedirects: 3 });
    assert.strictEqual(cross.ok, true, cross.error || '');
    assert.strictEqual(bHits, 1);
    assert.strictEqual(bLastHeaders.authorization, undefined, 'Authorization leaked cross-origin');
    assert.strictEqual(bLastHeaders.cookie, undefined, 'Cookie leaked cross-origin');
    assert.strictEqual(bLastHeaders['x-apikey'], undefined, 'x-apikey leaked cross-origin');
    assert.strictEqual(bLastHeaders['x-safe'], 'keep-me', 'non-secret header should be preserved');
    const same = await safeNet.safeRequest(aOrigin + '/redir-same', { allowOrigins: [aOrigin], headers: secretHeaders, maxBytes: 1024, timeoutMs: 5000, maxRedirects: 3 });
    assert.strictEqual(same.ok, true, same.error || '');
    const sameJson = JSON.parse(same.text());
    assert.strictEqual(sameJson.authorization, 'Bearer test-secret');
    assert.strictEqual(sameJson.cookie, 'sid=test-cookie');
  });

  await test('redirect chain works and is limited', async () => {
    const r = await safeNet.safeRequest(aOrigin + '/chain1', { allowOrigins: [aOrigin], maxBytes: 1024, timeoutMs: 5000, maxRedirects: 5 });
    assert.strictEqual(r.ok, true, r.error || '');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.redirects, 2);
    assert.strictEqual(r.text(), 'CHAIN');
    assert.strictEqual(r.chain.length, 3);
  });

  await test('redirect loop blocked', async () => {
    const r = await safeNet.safeRequest(aOrigin + '/loop', { allowOrigins: [aOrigin], maxBytes: 1024, timeoutMs: 5000, maxRedirects: 3 });
    assert.strictEqual(r.ok, false);
    assert.ok(/перенаправлен/i.test(r.error || ''), r.error || '');
  });

  const pfxPath = path.join(process.env.TEMP || process.env.TMP || '.', 'gigatool', 'qsdec-s04-tls', 'selfsigned.pfx');
  await test('invalid TLS certificate rejected', async () => {
    if (!fs.existsSync(pfxPath)) { console.log('  (NOT TESTED: local self-signed PFX not available at ' + pfxPath + ')'); results.push({ name: 'invalid TLS certificate rejected', ok: true, skipped: true }); return; }
    const tlsSrv = https.createServer({ pfx: fs.readFileSync(pfxPath), passphrase: 'qsdec-test-pass' }, (req, res) => { res.writeHead(200); res.end('TLS'); });
    await new Promise((r) => tlsSrv.listen(0, '127.0.0.1', r));
    const tlsPort = tlsSrv.address().port;
    const origin = 'https://127.0.0.1:' + tlsPort;
    const r = await safeNet.safeRequest(origin + '/', { allowOrigins: [origin], maxBytes: 1024, timeoutMs: 5000 });
    await new Promise((resolve) => tlsSrv.close(resolve));
    assert.strictEqual(r.ok, false);
    assert.ok(/self[- ]signed|certificate|сертификат/i.test(r.error || ''), r.error || '');
  });

  await test('timeout enforced', async () => {
    const t0 = Date.now();
    const r = await safeNet.safeRequest(aOrigin + '/slow', { allowOrigins: [aOrigin], maxBytes: 1024, timeoutMs: 250 });
    const dt = Date.now() - t0;
    assert.strictEqual(r.ok, false);
    assert.ok(/тайм-?аут/i.test(r.error || ''), r.error || '');
    assert.ok(dt < 3000, 'elapsed ' + dt);
  });

  await test('excessive response rejected', async () => {
    const r = await safeNet.safeRequest(aOrigin + '/big', { allowOrigins: [aOrigin], maxBytes: 100, timeoutMs: 5000 });
    assert.strictEqual(r.ok, false);
    assert.ok(/слишком большой/i.test(r.error || ''), r.error || '');
  });

  await test('request cancellation aborts request', async () => {
    const ctrl = new AbortController();
    setTimeout(() => { try { ctrl.abort(); } catch {} }, 80);
    const t0 = Date.now();
    const r = await safeNet.safeRequest(aOrigin + '/slow2', { allowOrigins: [aOrigin], maxBytes: 1024, timeoutMs: 5000, signal: ctrl.signal });
    const dt = Date.now() - t0;
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.canceled, true);
    assert.ok(/отменён/i.test(r.error || ''), r.error || '');
    assert.ok(dt < 3000, 'elapsed ' + dt);
  });

  await test('URL substitution from renderer/settings guarded statically', async () => {
    const root = path.join(__dirname, '../src');
    const files = ['main/adblock.js', 'main/extra4.js', 'main/extras.js', 'main/updates.js', 'main/v13.js', 'main/v130.js'];
    for (const rel of files) {
      const txt = fs.readFileSync(path.join(root, rel), 'utf8');
      assert.ok(!/net\.fetch|\bfetch\s*\(|axios|new WebSocket|EventSource/.test(txt), rel + ' still has raw network client');
      assert.ok(safeNet, 'safe-net');
    }
    const extra4 = fs.readFileSync(path.join(root, 'main/extra4.js'), 'utf8');
    assert.ok(!/rejectUnauthorized\s*:\s*false/.test(extra4), 'TLS verification disabled in extra4');
    assert.ok(/validateUrl\('https:\/\/' \+ hostname/.test(extra4), 'sys:certInfo must validate host');
    assert.ok(/safeRequest\('https:\/\/www\.cbr-xml-daily\.ru/.test(extra4));
    assert.ok(/safeRequest\('https:\/\/api\.pwnedpasswords\.com/.test(extra4));
    const v130 = fs.readFileSync(path.join(root, 'main/v130.js'), 'utf8');
    assert.ok(/endsWith\('\.virustotal\.com'\)/.test(v130), 'VT upload URL must be restricted to virustotal.com');
    const updates = fs.readFileSync(path.join(root, 'main/updates.js'), 'utf8');
    assert.ok(/safeNet\.safeRequestStream/.test(updates) && /safeNet\.safeRequest/.test(updates));
    assert.ok(/isTrustedFinalUrl/.test(updates));
    const v13 = fs.readFileSync(path.join(root, 'main/v13.js'), 'utf8');
    assert.ok(/safeNet\.safeRequest/.test(v13) && /discardBody: true/.test(v13));
    const main = fs.readFileSync(path.join(root, 'main/main.js'), 'utf8');
    assert.ok(/if \(\/\^https\?:\\\/\\\/\/i\.test\(String\(entry\.url\)\)\) session\.defaultSession\.downloadURL/.test(main), 'retry download must validate protocol');
    assert.ok(/if \(\/\^\(https\?:|data:image\\\/\)\/i\.test\(String\(params\.srcURL/.test(main), 'save image must validate protocol');
  });

  await new Promise((r) => serverA.close(r));
  await new Promise((r) => serverB.close(r));
  await new Promise((r) => forbidden.close(r));
  const failed = results.filter((r) => !r.ok);
  const out = { date: new Date().toISOString(), passed, failed: failed.length, total: results.length, results };
  try { fs.writeFileSync(path.join(__dirname, 's04-net-audit-results.json'), JSON.stringify(out, null, 2) + '\n', 'utf8'); } catch {}
  console.log('S-04 network audit tests: ' + passed + '/' + results.length + ' OK' + (failed.length ? ', FAILED ' + failed.length : ''));
  if (failed.length) process.exit(1);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
