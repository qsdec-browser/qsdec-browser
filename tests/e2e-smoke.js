'use strict';
// QSDEC Browser E2E smoke: первый запуск, принятие EULA, вкладки, настройки через CDP.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const electron = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qsdec-e2e-'));
const port = 9400 + Math.floor(Math.random() * 300);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
function check(name, ok, detail) { checks.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' => ' + JSON.stringify(detail))); }

(async () => {
  const child = spawn(electron, [root, '--qsdec-profile=' + profile, '--user-data-dir=' + profile, '--remote-debugging-port=' + port], {
    cwd: root, env: { ...process.env, QSDEC_DEV: '1' }, stdio: 'ignore', windowsHide: false,
  });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(500);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((x) => x.type === 'page' && /index\.html/i.test(String(x.url || '')));
    } catch {}
  }
  if (!target) throw new Error('renderer target not found');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } });
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)); return r.result && r.result.value; };
  const waitFor = async (expression, timeoutMs = 15000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      try { if (await ev(expression)) return true; } catch {}
      await sleep(250);
    }
    return false;
  };
  const gate = await waitFor("!!document.querySelector('#qsdec-legal-overlay') && !!document.querySelector('#qsdec-legal-accept')", 20000);
  if (!gate) {
    const dbg = await ev("(async()=>{let li=null;try{li=await window.qsdec.invoke('app:legalInfo');}catch(e){li={error:String(e)}} return JSON.stringify({ready:document.readyState,hasQsdec:!!window.qsdec,skip:(window.qsdec.env&&window.qsdec.env.skipEula),hasLegal:!!window.QSDECLegal,legalInfo:li?{ok:li.ok,version:li.version,accepted:li.accepted,error:li.error}:null,body:(document.body&&document.body.innerText||'').slice(0,180)})})()");
    console.log('DEBUG ' + dbg);
  }
  check('first-run legal gate appears', gate);
  if (!gate) throw new Error('legal gate did not appear');
  await ev("document.querySelector('#qsdec-legal-accept').click(); true");
  const gateClosed = await waitFor("!document.querySelector('#qsdec-legal-overlay')", 10000);
  check('legal gate closes after accept', gateClosed);
  check('legal accept persisted', fs.existsSync(path.join(profile, 'legal-accepted.json')));
  check('tabs UI mounted', await ev("!!document.querySelector('#tabs') && !!document.querySelector('#newtab-btn')"));
  const boot = await ev("window.qsdec.invoke('app:legalInfo').then(r => JSON.stringify(r))");
  let legal = {}; try { legal = JSON.parse(boot); } catch {}
  check('legal version is 2026-12-25.5', legal.version === '2026-12-25.5', legal.version);
  const r = await ev("window.qsdec.invoke('settings:set', { weather: { city: 'E2E City' } }).then(() => window.qsdec.invoke('app:bootstrap')).then(b => JSON.stringify(b.settings && b.settings.weather))");
  let w = {}; try { w = JSON.parse(r); } catch {}
  check('settings persist in runtime', w && w.city === 'E2E City', w);
  const diag = await ev("window.qsdec.invoke('diagnostics:get').then(r => JSON.stringify(r)).catch(e => JSON.stringify({error:String(e)}))");
  let d = {}; try { d = JSON.parse(diag); } catch {}
  check('local diagnostics available', !!(d && d.app && d.app.version && Array.isArray(d.logs)), d && d.error);
  try { ws.close(); } catch {}
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill('SIGTERM'); } catch {}
  await sleep(600);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  const failed = checks.filter((c) => !c.ok).length;
  console.log('E2E_CHECKS=' + checks.length + ' FAILED=' + failed);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('E2E FAILED: ' + ((e && e.message) || e)); process.exit(1); });
