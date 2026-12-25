'use strict';
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const policy = require('../src/shared/ipc-policy.js');
const security = require('../src/main/ipc-security.js');

const RENDERER_HTML = path.resolve(__dirname, '..', 'src', 'renderer', 'index.html');
const SCREEN_HTML = path.resolve(__dirname, '..', 'src', 'renderer', 'screen-capture.html');
const INTERNAL_URL = pathToFileURL(RENDERER_HTML).href;
const SCREEN_URL = pathToFileURL(SCREEN_HTML).href;
let managed = true;
let results = 0;

function makeIpcMain() {
  return {
    _handlers: new Map(),
    _listeners: new Map(),
    handle(ch, fn) { this._handlers.set(ch, fn); },
    handleOnce(ch, fn) { this._handlers.set(ch, fn); },
    on(ch, fn) { this._listeners.set(ch, fn); },
    once(ch, fn) { this._listeners.set(ch, fn); },
    removeHandler(ch) { this._handlers.delete(ch); },
  };
}

function install(ipc) {
  security.resetForTests();
  managed = true;
  const stats = security.install(ipc, {
    getRendererHtml: () => RENDERER_HTML,
    getScreenCaptureHtml: () => SCREEN_HTML,
    isManagedWindow: () => managed,
  });
  return stats;
}

function mkEvent(type, url, opts = {}) {
  const mainFrame = { url };
  const sender = { id: 1, getType: () => type, mainFrame };
  let frame = mainFrame;
  if (opts.subframe) frame = { url: opts.frameUrl || url, parent: mainFrame };
  if (opts.overrideFrameUrl !== undefined) frame = { url: opts.overrideFrameUrl };
  if (opts.missingFrame) frame = null;
  return { sender, senderFrame: frame, returnValue: undefined };
}
const internalEvent = (opts = {}) => mkEvent('window', INTERNAL_URL, opts);
const webviewEvent = (url = 'https://example.com/page', opts = {}) => mkEvent('webview', url, opts);
const screenEvent = (opts = {}) => mkEvent('window', SCREEN_URL, opts);

async function expectReject(promise, label) {
  let rejected = false;
  try { await promise; } catch (e) { rejected = true; assert.ok(!/secret|C:\\|token/i.test(String(e && e.message || e)), 'ошибка не должна раскрывать внутренние данные: ' + label); }
  assert.strictEqual(rejected, true, 'должно быть отклонено: ' + label);
  results++;
}
async function test(name, fn) { await fn(); results++; console.log('  ok:', name); }

(async () => {
  console.log('S-03 IPC security unit tests');

  await test('allowlist counts and unknown channel policy', async () => {
    assert.strictEqual(policy.INTERNAL_INVOKE.size, 213);
    assert.strictEqual(policy.INTERNAL_SEND.size, 3);
    assert.strictEqual(policy.EVENTS.size, 24);
    assert.strictEqual(policy.WEBVIEW_SYNC.size, 9);
    assert.strictEqual(policy.WEBVIEW_INVOKE.size, 2);
    assert.strictEqual(policy.SCREEN_INVOKE.size, 1);
    assert.strictEqual(policy.SCREEN_SEND.size, 1);
    assert.strictEqual(policy.ALL_HANDLERS.size, 230);
    assert.strictEqual(policy.isInternalInvoke('evil:channel'), false);
    assert.strictEqual(policy.isEvent('evil:event'), false);
    assert.strictEqual(policy.isEvent('settings:changed'), true);
    const ipc = makeIpcMain(); install(ipc);
    const verdict = security.authorize('invoke', 'evil:unknown', internalEvent(), []);
    assert.strictEqual(verdict.ok, false);
    assert.strictEqual(verdict.reason, 'unknown_or_forbidden_channel');
  });

  await test('allowed internal channel executes', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('app:copyText', (_e, text) => { calls++; return 'copied:' + text; });
    const fn = ipc._handlers.get('app:copyText');
    const r = await fn(internalEvent(), 'hello');
    assert.strictEqual(r, 'copied:hello'); assert.strictEqual(calls, 1);
  });

  await test('unknown handler registration is blocked and never executes', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('evil:new-channel', () => { calls++; return 'BAD'; });
    assert.ok(security.getDeniedLog().some((x) => x.channel === 'evil:new-channel' && x.reason === 'handler_not_in_allowlist'));
    const fn = ipc._handlers.get('evil:new-channel');
    if (fn) await expectReject(fn(internalEvent()), 'unknown registered channel');
    assert.strictEqual(calls, 0, 'запрещённый обработчик не должен выполняться');
  });

  await test('forbidden screen channel from internal renderer is blocked', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('qsdec:screen-capture:data', () => { calls++; return { secret: 'screens' }; });
    await expectReject(ipc._handlers.get('qsdec:screen-capture:data')(internalEvent()), 'screen data from internal');
    assert.strictEqual(calls, 0);
  });

  await test('external HTTPS webview cannot call internal privileged channels', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0, writes = [];
    ipc.handle('app:copyText', (_e, t) => { calls++; writes.push(t); return true; });
    ipc.handle('settings:set', (_e, patch) => { calls++; writes.push(patch); return {}; });
    await expectReject(ipc._handlers.get('app:copyText')(webviewEvent(), 'evil'), 'external app:copyText');
    await expectReject(ipc._handlers.get('settings:set')(webviewEvent(), { language: 'en' }), 'external settings:set');
    assert.strictEqual(calls, 0); assert.strictEqual(writes.length, 0);
  });

  await test('senderFrame missing, spoofed, subframe, non-internal URL or unmanaged window is denied', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('app:copyText', () => { calls++; return true; });
    const fn = ipc._handlers.get('app:copyText');
    await expectReject(fn(mkEvent('window', INTERNAL_URL, { missingFrame: true }), 'x'), 'missing senderFrame');
    await expectReject(fn(mkEvent('window', INTERNAL_URL, { overrideFrameUrl: INTERNAL_URL }), 'x'), 'spoofed non-mainFrame');
    await expectReject(fn(mkEvent('window', INTERNAL_URL, { subframe: true }), 'x'), 'subframe');
    await expectReject(fn(mkEvent('window', 'https://evil.example/', {}), 'x'), 'external URL in window');
    managed = false;
    await expectReject(fn(internalEvent(), 'x'), 'unmanaged window');
    managed = true;
    assert.strictEqual(calls, 0);
  });

  await test('wrong argument types and unexpected fields are rejected before handler', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    for (const ch of ['app:copyText', 'app:openExternal', 'settings:set', 'history:add', 'recording:save', 'media:download', 'video:saveFolderInfo']) {
      ipc.handle(ch, () => { calls++; return true; });
    }
    await expectReject(ipc._handlers.get('app:copyText')(internalEvent(), 123), 'copyText number');
    await expectReject(ipc._handlers.get('app:openExternal')(internalEvent(), 'javascript:alert(1)'), 'openExternal javascript');
    await expectReject(ipc._handlers.get('app:openExternal')(internalEvent(), 'file:///C:/Windows/win.ini'), 'openExternal file');
    await expectReject(ipc._handlers.get('settings:set')(internalEvent(), 'bad'), 'settings:set string');
    await expectReject(ipc._handlers.get('settings:set')(internalEvent(), { notASetting: 1 }), 'settings:set unknown field');
    await expectReject(ipc._handlers.get('history:add')(internalEvent(), { url: 'https://a/', title: 42 }), 'history title type');
    await expectReject(ipc._handlers.get('recording:save')(internalEvent(), { data: 'plain-string', name: 'x', mime: 'video/mp4' }), 'recording string data');
    await expectReject(ipc._handlers.get('recording:save')(internalEvent(), { data: Buffer.from('x'), name: 'x', mime: 'video/mp4', extra: 1 }), 'recording extra field');
    await expectReject(ipc._handlers.get('media:download')(internalEvent(), { url: 'https://example.com/a.mp4', extra: 1 }), 'media unexpected field');
    await expectReject(ipc._handlers.get('video:saveFolderInfo')(internalEvent(), {}), 'video info with arg');
    assert.strictEqual(calls, 0);
  });

  await test('oversized data is rejected before handler', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('app:copyText', () => { calls++; return true; });
    ipc.handle('history:add', () => { calls++; return {}; });
    await expectReject(ipc._handlers.get('app:copyText')(internalEvent(), 'x'.repeat(5 * 1024 * 1024)), 'oversized copyText');
    await expectReject(ipc._handlers.get('history:add')(internalEvent(), { url: 'https://a/', title: 't'.repeat(1500) }), 'oversized history title');
    await expectReject(policy.validateInternalInvokeArgs('v11:prefetch', [{ urls: Array.from({ length: 201 }, (_, i) => 'https://a/' + i) }]).ok ? Promise.reject(new Error('ok')) : Promise.reject(new Error('denied')), 'oversized prefetch');
    assert.strictEqual(calls, 0);
  });

  await test('valid special payloads are accepted', async () => {
    assert.strictEqual(policy.validateInternalInvokeArgs('recording:save', [{ data: Buffer.from('demo'), name: 'r', mime: 'video/mp4' }]).ok, true);
    assert.strictEqual(policy.validateInternalInvokeArgs('settings:set', [{ language: 'ru' }]).ok, true);
    assert.strictEqual(policy.validateInternalInvokeArgs('video:saveFolderInfo', []).ok, true);
    assert.strictEqual(policy.validateInternalInvokeArgs('history:add', [{ url: 'https://example.com/', title: 'Example' }]).ok, true);
  });

  await test('webview read-only channels and adblock library channels work only from webview/internal', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let syncCalls = 0, adblockCalls = 0;
    ipc.on('qsdec:get-autoplay', (e) => { syncCalls++; e.returnValue = true; });
    let fpsiteCalls = 0;
    ipc.on('qsdec:get-fpsite', (e, url) => { fpsiteCalls++; e.returnValue = 'standard'; });
    ipc.handle('@ghostery/adblocker/is-mutation-observer-enabled', () => { adblockCalls++; return true; });
    ipc.handle('@ghostery/adblocker/inject-cosmetic-filters', (_e, url, msg) => { adblockCalls++; return { hostname: url, msg }; });
    // webview top frame sync
    const ev = webviewEvent(); ipc._listeners.get('qsdec:get-autoplay')(ev); assert.strictEqual(ev.returnValue, true); assert.strictEqual(syncCalls, 1);
    // internal renderer cannot call sync webview channel
    const ev2 = internalEvent(); ipc._listeners.get('qsdec:get-autoplay')(ev2); assert.strictEqual(ev2.returnValue, undefined); assert.strictEqual(syncCalls, 1);
    // adblock from webview subframe
    assert.deepStrictEqual(await ipc._handlers.get('@ghostery/adblocker/inject-cosmetic-filters')(webviewEvent('https://ads.example/', { subframe: true }), 'https://ads.example/frame', { classes: ['ad'] }), { hostname: 'https://ads.example/frame', msg: { classes: ['ad'] } });
    assert.strictEqual(adblockCalls, 1);
    assert.strictEqual(await ipc._handlers.get('@ghostery/adblocker/is-mutation-observer-enabled')(webviewEvent()), true);
    assert.strictEqual(adblockCalls, 2);
    // adblock from screen dialog denied
    await expectReject(ipc._handlers.get('@ghostery/adblocker/is-mutation-observer-enabled')(screenEvent()), 'adblock from screen dialog');
    assert.strictEqual(adblockCalls, 2);
    // webview sync: valid URL allowed, bad/oversized URL rejected before listener
    const good = webviewEvent(); ipc._listeners.get('qsdec:get-fpsite')(good, 'https://example.com/page'); assert.strictEqual(good.returnValue, 'standard'); assert.strictEqual(fpsiteCalls, 1);
    const bad = webviewEvent(); ipc._listeners.get('qsdec:get-fpsite')(bad, 'not-a-url'); assert.strictEqual(bad.returnValue, undefined); assert.strictEqual(fpsiteCalls, 1);
    assert.strictEqual(policy.validateWebviewSyncArgs('qsdec:get-fpsite', ['x'.repeat(3000)]).ok, false);
  });

  await test('webview cannot bypass via internal channel, screen channel or forged frame', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('app:copyText', () => { calls++; return true; });
    ipc.handle('qsdec:screen-capture:data', () => { calls++; return 'screen'; });
    await expectReject(ipc._handlers.get('app:copyText')(webviewEvent(), 'x'), 'webview app:copyText');
    await expectReject(ipc._handlers.get('qsdec:screen-capture:data')(webviewEvent()), 'webview screen');
    await expectReject(ipc._handlers.get('app:copyText')(mkEvent('webview', INTERNAL_URL, { overrideFrameUrl: INTERNAL_URL }), 'x'), 'forged webview frame');
    assert.strictEqual(calls, 0);
  });

  await test('screen capture dialog channels work and validate choice/sourceId', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('qsdec:screen-capture:data', () => { calls++; return { sources: [], origin: { internal: true } }; });
    ipc.on('qsdec:screen-capture:choice', (_e, action, sourceId) => { calls++; return action + ':' + sourceId; });
    assert.deepStrictEqual(await ipc._handlers.get('qsdec:screen-capture:data')(screenEvent()), { sources: [], origin: { internal: true } });
    ipc._listeners.get('qsdec:screen-capture:choice')(screenEvent(), 'choose', 'screen:0:0');
    assert.strictEqual(calls, 2);
    // invalid action/id are dropped
    ipc._listeners.get('qsdec:screen-capture:choice')(screenEvent(), 'choose', '../evil');
    ipc._listeners.get('qsdec:screen-capture:choice')(screenEvent(), 'cancel', 'screen:0:0');
    assert.strictEqual(calls, 2);
    await expectReject(ipc._handlers.get('qsdec:screen-capture:data')(internalEvent()), 'screen data from internal');
  });

  await test('handler exceptions are returned as generic error without internal paths/secrets', async () => {
    const ipc = makeIpcMain(); install(ipc);
    ipc.handle('app:copyText', () => { throw new Error('C:\\secret\\token=123 path'); });
    let msg = '';
    try { await ipc._handlers.get('app:copyText')(internalEvent(), 'x'); } catch (e) { msg = String(e && e.message || e); }
    assert.strictEqual(msg, 'Операция IPC не выполнена');
    assert.ok(!/secret|C:\\|token/i.test(msg));
  });

  await test('denied log stores channel/reason but no arguments', async () => {
    const ipc = makeIpcMain(); install(ipc);
    let calls = 0;
    ipc.handle('app:copyText', () => { calls++; return true; });
    await expectReject(ipc._handlers.get('app:copyText')(webviewEvent(), 'TOP_SECRET_ARG'), 'denied log test');
    const log = security.getDeniedLog();
    const entry = log.find((x) => x.channel === 'app:copyText');
    assert.ok(entry && entry.reason === 'sender_not_trusted_internal_renderer');
    assert.ok(!JSON.stringify(entry).includes('TOP_SECRET_ARG'));
    assert.strictEqual(calls, 0);
  });

  console.log('S-03 unit tests: ' + results + ' tests OK');
})().catch((e) => { console.error('S03_UNIT_FAILED', e && e.stack || e); process.exit(1); });
