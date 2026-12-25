'use strict';
const { ipcRenderer, webFrame } = require('electron');

let userActivated = false;
let blockAutoplay = false;
let antiFingerprint = false;
let fpProfile = 'off';
try {
  blockAutoplay = ipcRenderer.sendSync('qsdec:get-autoplay') === true;
} catch {}
try {
  antiFingerprint = ipcRenderer.sendSync('qsdec:get-antifp') === true;
} catch {}
try {
  fpProfile = String(ipcRenderer.sendSync('qsdec:get-fpprofile') || 'off');
} catch {}
try {
  const siteMode = ipcRenderer.sendSync('qsdec:get-fpsite', location.href);
  if (siteMode !== undefined && siteMode !== null) fpProfile = String(siteMode || 'off');
} catch {}
antiFingerprint = fpProfile !== 'off' && fpProfile !== 'disabled';

function applyAntiFingerprint() {
  try { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }); } catch {}
  try { Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 4, configurable: true }); } catch {}
  try { Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8, configurable: true }); } catch {}
  try { Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'Win32', configurable: true }); } catch {}
  try { Object.defineProperty(Navigator.prototype, 'languages', { get: () => ['ru-RU', 'ru', 'en-US', 'en'], configurable: true }); } catch {}
  try { Object.defineProperty(Navigator.prototype, 'plugins', { get: () => [], configurable: true }); } catch {}
  try {
    const gp = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (p) {
      if (p === 37445) return 'Google Inc.';
      if (p === 37446) return 'ANGLE (QSDEC Aurora)';
      return gp.apply(this, arguments);
    };
  } catch {}
  try {
    if (window.WebGL2RenderingContext) {
      const gp2 = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (p) {
        if (p === 37445) return 'Google Inc.';
        if (p === 37446) return 'ANGLE (QSDEC Aurora)';
        return gp2.apply(this, arguments);
      };
    }
  } catch {}
  try {
    const jitterCanvas = (canvas) => {
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx || !canvas.width || !canvas.height) return;
        const x = Math.floor(Math.random() * Math.min(canvas.width, 64));
        const y = Math.floor(Math.random() * Math.min(canvas.height, 64));
        const px = ctx.getImageData(x, y, 1, 1);
        px.data[0] = (px.data[0] + (Math.random() < 0.5 ? 1 : 255)) & 255;
        ctx.putImageData(px, x, y);
      } catch {}
    };
    const cg = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function () { jitterCanvas(this); return cg.apply(this, arguments); };
    const cb = HTMLCanvasElement.prototype.toBlob;
    if (cb) HTMLCanvasElement.prototype.toBlob = function () { jitterCanvas(this); return cb.apply(this, arguments); };
    const gid = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function () {
      const out = gid.apply(this, arguments);
      try { if (out && out.data && out.data.length > 4) out.data[0] = (out.data[0] + (Math.random() < 0.5 ? 1 : 255)) & 255; } catch {}
      return out;
    };
    class JitterAnalyser extends AnalyserNode {
      getFloatFrequencyData(arr) { const r = super.getFloatFrequencyData(arr); try { for (let i = 0; i < arr.length; i += 37) arr[i] += (Math.random() - 0.5) * 1e-5; } catch {} return r; }
      getByteFrequencyData(arr) { const r = super.getByteFrequencyData(arr); try { for (let i = 0; i < arr.length; i += 41) arr[i] = Math.max(0, Math.min(255, arr[i] + (Math.random() < 0.5 ? -1 : 1))); } catch {} return r; }
    }
    try { Object.defineProperty(AnalyserNode.prototype, 'getFloatFrequencyData', { value: JitterAnalyser.prototype.getFloatFrequencyData, configurable: true }); } catch {}
    try { Object.defineProperty(AnalyserNode.prototype, 'getByteFrequencyData', { value: JitterAnalyser.prototype.getByteFrequencyData, configurable: true }); } catch {}
    if (window.AudioBuffer) {
      const gcd = AudioBuffer.prototype.getChannelData;
      const seen = new WeakMap();
      AudioBuffer.prototype.getChannelData = function (ch) {
        const orig = gcd.apply(this, arguments);
        try {
          const key = String(ch) + ':' + orig.length;
          let cached = seen.get(this); if (!cached) { cached = {}; seen.set(this, cached); }
          if (!cached[key]) { const copy = new Float32Array(orig); for (let i = 0; i < copy.length; i += 97) copy[i] += (Math.random() - 0.5) * 1e-7; cached[key] = copy; }
          return cached[key];
        } catch { return orig; }
      };
    }
  } catch {}
}

function applyStrictFingerprint() {
  try {
    const chromeVer = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '131';
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + chromeVer + '.0.0.0 Safari/537.36';
    Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ua, configurable: true });
    Object.defineProperty(Navigator.prototype, 'appVersion', { get: () => ua.replace('Mozilla/', ''), configurable: true });
    Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Google Inc.', configurable: true });
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 0, configurable: true });
    try { Object.defineProperty(Screen.prototype, 'width', { get: () => 1920, configurable: true }); } catch {}
    try { Object.defineProperty(Screen.prototype, 'height', { get: () => 1080, configurable: true }); } catch {}
    try { Object.defineProperty(Screen.prototype, 'colorDepth', { get: () => 24, configurable: true }); } catch {}
  } catch {}
  try {
    const gp = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (p) {
      if (p === 37445) return 'Google Inc.';
      if (p === 37446) return 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Direct3D11 vs_5_0 ps_5_0, D3D11)';
      if (p === 7936 || p === 7938) return 'WebKit WebGL';
      return gp.apply(this, arguments);
    };
  } catch {}
}

if (antiFingerprint) {
  try { applyAntiFingerprint(); } catch {}
  if (fpProfile === 'strict') { try { applyStrictFingerprint(); } catch {} }
  try {
    const code = `(function(){ try { window.__qsdecAntiFp = true; } catch(e) {} try { Object.defineProperty(Navigator.prototype, 'webdriver', { get: function(){ return false; }, configurable: true }); } catch(e) {} try { Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: function(){ return 4; }, configurable: true }); } catch(e) {} try { Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: function(){ return 8; }, configurable: true }); } catch(e) {} try { Object.defineProperty(Navigator.prototype, 'platform', { get: function(){ return 'Win32'; }, configurable: true }); } catch(e) {} try { Object.defineProperty(Navigator.prototype, 'languages', { get: function(){ return ['ru-RU','ru','en-US','en']; }, configurable: true }); } catch(e) {} try { Object.defineProperty(Navigator.prototype, 'plugins', { get: function(){ return []; }, configurable: true }); } catch(e) {} try { var gp = WebGLRenderingContext.prototype.getParameter; WebGLRenderingContext.prototype.getParameter = function(p){ if(p===37445) return 'Google Inc.'; if(p===37446) return 'ANGLE (QSDEC Aurora)'; return gp.apply(this, arguments); }; } catch(e) {} try { if (window.WebGL2RenderingContext) { var gp2 = WebGL2RenderingContext.prototype.getParameter; WebGL2RenderingContext.prototype.getParameter = function(p){ if(p===37445) return 'Google Inc.'; if(p===37446) return 'ANGLE (QSDEC Aurora)'; return gp2.apply(this, arguments); }; } } catch(e) {} })();`;
    webFrame.executeJavaScript(code, true).catch(() => {});
    const extraCode = `(function(){ try { var cg=HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL=function(){ try{var c=this.getContext('2d'); if(c&&this.width>0&&this.height>0){var x=Math.floor(Math.random()*Math.min(this.width,64)),y=Math.floor(Math.random()*Math.min(this.height,64));var d=c.getImageData(x,y,1,1); d.data[0]=(d.data[0]+(Math.random()<0.5?1:255))&255; c.putImageData(d,x,y);}}catch(e){} return cg.apply(this,arguments); }; } catch(e) {} try { var gid=CanvasRenderingContext2D.prototype.getImageData; CanvasRenderingContext2D.prototype.getImageData=function(){var d=gid.apply(this,arguments); try{if(d&&d.data&&d.data.length>4) d.data[0]=(d.data[0]+(Math.random()<0.5?1:255))&255;}catch(e){} return d; }; } catch(e) {} try { var gf=AnalyserNode.prototype.getFloatFrequencyData; AnalyserNode.prototype.getFloatFrequencyData=function(a){var r=gf.apply(this,arguments); try{for(var i=0;i<a.length;i+=37) a[i]+=(Math.random()-0.5)*1e-5;}catch(e){} return r; }; } catch(e) {} try { if (window.AudioBuffer) { var gcd=AudioBuffer.prototype.getChannelData; AudioBuffer.prototype.getChannelData=function(){var d=gcd.apply(this,arguments); try{var out=new Float32Array(d); for(var i=0;i<out.length;i+=97) out[i]+=(Math.random()-0.5)*1e-7; return out;}catch(e){return d;} }; } } catch(e) {} })();`;
    webFrame.executeJavaScript(extraCode, true).catch(() => {});
  } catch {}
}

function markActive() {
  userActivated = true;
}
window.addEventListener('pointerdown', markActive, true);
window.addEventListener('keydown', markActive, true);
window.addEventListener('touchstart', markActive, true);

if (blockAutoplay) {
  try {
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (!userActivated && this.isConnected && !this.muted) {
        return Promise.reject(new DOMException('Autoplay is blocked by QSDEC Browser', 'NotAllowedError'));
      }
      return origPlay.apply(this, args);
    };
    document.addEventListener(
      'play',
      (e) => {
        const el = e.target;
        if (!userActivated && el && typeof el.muted === 'boolean' && !el.muted) {
          try {
            el.pause();
          } catch {}
        }
      },
      true
    );
  } catch {}
}

window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey) {
      e.preventDefault();
      ipcRenderer.sendToHost('qsdec-ctrl-wheel', e.deltaY);
    }
  },
  { passive: false, capture: true }
);

window.addEventListener(
  'auxclick',
  (e) => {
    if (e.button === 1) {
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (a && a.href) {
        e.preventDefault();
        ipcRenderer.sendToHost('qsdec-open-url', { url: a.href, background: true });
      }
    }
  },
  true
);

window.addEventListener(
  'click',
  (e) => {
    const aBlank = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (aBlank && aBlank.target && String(aBlank.target).toLowerCase() === '_blank' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (aBlank.href) ipcRenderer.sendToHost('qsdec-open-url', { url: aBlank.href, background: false });
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (a && a.href) {
      e.preventDefault();
      ipcRenderer.sendToHost('qsdec-open-url', { url: a.href, background: true });
    }
  },
  true
);

window.addEventListener('message', (e) => {
  try {
    const d = e && e.data;
    if (!d || d.source !== 'qsdec-inspector') return;
    if (d.type === 'block-element') ipcRenderer.sendToHost('qsdec-block-element', { selector: String(d.selector || ''), host: String(d.host || '') });
  } catch {}
});

// ---------- QSDEC 1.1: выделение, подсветка, баннеры, скорость видео, макросы ----------
(function () {
  let FLAGS = {}; let HLS = [];
  try { FLAGS = ipcRenderer.sendSync('qsdec:get-v11flags', location.href) || {}; } catch {}
  try { const x = ipcRenderer.sendSync('qsdec:get-v11hl', location.href); HLS = Array.isArray(x) ? x : []; } catch {}
  function injectCss(id, css) {
    try { if (document.getElementById(id)) return; const st = document.createElement('style'); st.id = id; st.textContent = css; (document.head || document.documentElement).appendChild(st); } catch {}
  }
  try {
    window.open = function (url) {
      try {
        if (url) { const u = new URL(String(url), location.href); if (u.protocol === 'http:' || u.protocol === 'https:') ipcRenderer.sendToHost('qsdec-open-url', { url: u.href, background: true }); }
      } catch {}
      return null;
    };
  } catch {}
  if (FLAGS.darkMode) injectCss('qsdec-v11-dark', 'html{filter:invert(1) hue-rotate(180deg)!important;background:#111!important}img,video,picture,canvas,svg,iframe{filter:invert(1) hue-rotate(180deg)!important}');
  if (FLAGS.bannerBlock) {
    injectCss('qsdec-v11-banners', '[id*="cookie-banner" i],[class*="cookie-banner" i],[class*="cookie-consent" i],[id*="cookie-consent" i],[class*="cookie-notice" i],[id*="cookie-notice" i],#onetrust-banner-sdk,.cc-window,[class*="gdpr" i][class*="banner" i],[aria-label*="cookie" i]{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important}');
    try {
      const kill = () => { try { document.querySelectorAll('[id*="cookie-banner" i],[class*="cookie-banner" i],[class*="cookie-consent" i],#onetrust-banner-sdk,.cc-window').forEach((e) => { if (e && e.offsetHeight > 20 && e.offsetHeight < window.innerHeight * 0.6) e.style.setProperty('display', 'none', 'important'); }); } catch {} };
      const obs = new MutationObserver(() => { clearTimeout(obs._t); obs._t = setTimeout(kill, 350); });
      const start = () => { kill(); try { obs.observe(document.documentElement, { childList: true, subtree: true }); } catch {} setTimeout(() => { try { obs.disconnect(); } catch {} }, 12000); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
    } catch {}
  }
  if (FLAGS.dataSaver) {
    injectCss('qsdec-v11-saver', 'img{content-visibility:auto}');
    const opt = () => { try { document.querySelectorAll('img').forEach((im) => { if (!im.loading) im.setAttribute('loading', 'lazy'); }); document.querySelectorAll('video').forEach((v) => { if (!v.hasAttribute('preload')) v.setAttribute('preload', 'none'); }); } catch {} };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', opt, { once: true }); else opt();
  }
  const speed = Number(FLAGS.videoSpeed) || 0;
  if (speed > 0) {
    const apply = () => { try { document.querySelectorAll('video,audio').forEach((m) => { if (Math.abs((m.playbackRate || 1) - speed) > 0.01) { try { m.playbackRate = speed; } catch {} } if (Math.abs((m.defaultPlaybackRate || 1) - speed) > 0.01) { try { m.defaultPlaybackRate = speed; } catch {} } }); } catch {} };
    setInterval(apply, 2000);
    document.addEventListener('play', (e) => { try { if (e.target && typeof e.target.playbackRate === 'number') e.target.playbackRate = speed; } catch {} }, true);
  }
  function escHtml(s) { return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function applyHighlights() {
    if (!HLS.length) return;
    try {
      const seen = new Set();
      const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let n; while ((n = walker.nextNode())) {
        const p = n.parentElement; if (!p) continue;
        if (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|MARK)$/i.test(p.tagName)) continue;
        if (p.closest && p.closest('.qsdec-v11-selbar')) continue;
        const t = n.nodeValue || '';
        if (!t.trim()) continue;
        if (HLS.some((h) => h && h.text && h.text.length >= 2 && !seen.has(h.id) && t.includes(h.text))) nodes.push(n);
      }
      for (const node of nodes) {
        if (!node.isConnected) continue;
        let parent = node.parentNode; if (!parent) continue;
        let text = node.nodeValue || ''; let frag = document.createDocumentFragment(); let changed = false;
        while (text.length) {
          let best = null;
          for (const h of HLS) { if (!h || !h.text || h.text.length < 2) continue; const ix = text.indexOf(h.text); if (ix >= 0 && (!best || ix < best.ix || (ix === best.ix && h.text.length > best.h.text.length))) best = { ix, h }; }
          if (!best) break;
          if (best.ix > 0) frag.appendChild(document.createTextNode(text.slice(0, best.ix)));
          const mk = document.createElement('mark'); mk.className = 'qsdec-v11-hl'; mk.textContent = best.h.text;
          mk.style.cssText = 'background:rgba(250,204,21,.42);color:inherit;border-radius:2px;padding:0 1px;cursor:pointer';
          mk.title = 'QSDEC: выделение';
          frag.appendChild(mk); changed = true; text = text.slice(best.ix + best.h.text.length);
        }
        if (!changed) continue;
        if (text) frag.appendChild(document.createTextNode(text));
        try { parent.replaceChild(frag, node); } catch {}
      }
    } catch {}
  }
  if (FLAGS.__dummy) {}
  if (HLS.length) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(applyHighlights, 50), { once: true }); else setTimeout(applyHighlights, 50); }
  // --- Плавающая панель выделения ---
  let bar = null; let selText = '';
  function removeBar() { try { if (bar) bar.remove(); } catch {} bar = null; }
  function showBar(rect) {
    removeBar();
    try {
      bar = document.createElement('div'); bar.className = 'qsdec-v11-selbar'; bar.id = 'qsdec-v11-selbar';
      bar.style.cssText = 'position:fixed;z-index:2147483647;display:flex;gap:6px;padding:6px 7px;border-radius:10px;background:#0f1226f2;border:1px solid #8b5cf6aa;box-shadow:0 8px 24px rgba(0,0,0,.45);font:12px Segoe UI,Arial,sans-serif;color:#e8f6ff;align-items:center';
      bar.innerHTML = '<button data-v11sel="hl" style="all:unset;cursor:pointer;padding:4px 8px;border-radius:7px;background:#8b5cf6;color:#fff">Выделить</button>'
        + '<button data-v11sel="note" style="all:unset;cursor:pointer;padding:4px 8px;border-radius:7px;background:#1f2547;color:#e8f6ff">В заметки</button>'
        + '<button data-v11sel="copy" style="all:unset;cursor:pointer;padding:4px 8px;border-radius:7px;background:#1f2547;color:#e8f6ff">Копировать</button>';
      (document.body || document.documentElement).appendChild(bar);
      const br = bar.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - br.width - 8, Math.round(rect.left + rect.width / 2 - br.width / 2)));
      let top = Math.round(rect.bottom + 8); if (top + br.height > window.innerHeight - 8) top = Math.max(8, Math.round(rect.top - br.height - 8));
      bar.style.left = left + 'px'; bar.style.top = top + 'px';
      bar.addEventListener('mousedown', (e) => {
        const b = e.target && e.target.closest ? e.target.closest('[data-v11sel]') : null;
        e.preventDefault(); e.stopPropagation();
        if (!b) return;
        const act = b.dataset.v11sel; const text = selText;
        try { ipcRenderer.sendToHost('qsdec-v11-sel', { action: act, text, url: location.href, title: document.title || '' }); } catch {}
        if (act === 'note' || act === 'copy') removeBar();
      }, true);
    } catch {}
  }
  function checkSelection() {
    try {
      const sel = window.getSelection ? window.getSelection() : null;
      const text = sel ? String(sel).trim() : '';
      if (!text || text.length < 2 || text.length > 5000) { removeBar(); return; }
      let rect = null; try { const r = sel.getRangeAt(0).getBoundingClientRect(); if (r && (r.width || r.height)) rect = r; } catch {}
      if (!rect) return;
      selText = text; showBar(rect);
    } catch {}
  }
  document.addEventListener('mouseup', (e) => { if (bar && bar.contains(e.target)) return; setTimeout(checkSelection, 30); }, true);
  document.addEventListener('keyup', (e) => { if (e.shiftKey || e.key === 'Shift' || e.ctrlKey) setTimeout(checkSelection, 30); }, true);
  document.addEventListener('mousedown', (e) => { if (bar && !bar.contains(e.target)) removeBar(); }, true);
  document.addEventListener('scroll', () => removeBar(), true);

  // --- Запись макросов ---
  function cssSel(el) {
    try {
      if (!el || el.nodeType !== 1) return '';
      if (el.id) return '#' + CSS.escape(el.id);
      const parts = []; let e = el;
      for (let i = 0; i < 5 && e && e.nodeType === 1; i++) {
        let idx = 1; let sib = e;
        while ((sib = sib.previousElementSibling)) { if (sib.tagName === e.tagName) idx++; }
        parts.unshift(e.tagName.toLowerCase() + ':nth-of-type(' + idx + ')');
        e = e.parentElement;
      }
      return parts.join(' > ');
    } catch { return ''; }
  }
  document.addEventListener('click', (e) => {
    try {
      if (document.documentElement.dataset.qsdecMacro !== '1') return;
      if (bar && bar.contains(e.target)) return;
      const sel = cssSel(e.target); if (sel) ipcRenderer.sendToHost('qsdec-v11-macro', { type: 'click', selector: sel, text: String((e.target.innerText || '').trim()).slice(0, 60) });
    } catch {}
  }, true);
  document.addEventListener('change', (e) => {
    try {
      if (document.documentElement.dataset.qsdecMacro !== '1') return;
      const el = e.target; if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'file') return;
      const sel = cssSel(el); if (!sel) return;
      ipcRenderer.sendToHost('qsdec-v11-macro', { type: el.tagName === 'SELECT' ? 'select' : 'input', selector: sel, value: String(el.value || '') });
    } catch {}
  }, true);
})();

// ---------- QSDEC 1.2: автозаполнение форм (по желанию пользователя) ----------
(function () {
  let F = {}; try { F = ipcRenderer.sendSync('qsdec:get-v12flags', location.href) || {}; } catch {}
  if (!F.autofill || !F.autofillData) return;
  const D = F.autofillData || {};
  const hasAny = ['name', 'phone', 'email', 'address', 'city', 'zip'].some((k) => String(D[k] || '').trim());
  if (!hasAny) return;
  function classify(el) {
    try {
      if (!el || !el.tagName) return '';
      const tag = el.tagName; if (tag !== 'INPUT' && tag !== 'TEXTAREA') return '';
      const type = (el.type || '').toLowerCase();
      if (tag === 'INPUT' && ['password', 'hidden', 'submit', 'button', 'checkbox', 'radio', 'file', 'image', 'range', 'color', 'date', 'time', 'month', 'week', 'number'].includes(type)) return '';
      if (el.disabled || el.readOnly) return '';
      const ac = String(el.getAttribute('autocomplete') || '').toLowerCase(); if (ac === 'off') return '';
      const hay = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + ac).toLowerCase();
      if (ac === 'email' || type === 'email' || /e-?mail|почт/.test(hay)) return 'email';
      if (type === 'tel' || /phone|tel|телефон|моб/.test(hay)) return 'phone';
      if (ac === 'name' || ac === 'given-name' || ac === 'family-name' || /\bfio\b|фио|first.?name|last.?name|given-name|family-name|имя|фамили|отчеств/.test(hay)) return 'name';
      if (/\bzip\b|postal|индекс|почтов/.test(hay)) return 'zip';
      if (/город|\bcity\b|address-level2|насел/.test(hay)) return 'city';
      if (/адрес|address|street|улиц|проспект|переулок/.test(hay)) return 'address';
      return '';
    } catch { return ''; }
  }
  function setVal(el, val) {
    try {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) desc.set.call(el, val); else el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } catch { try { el.value = val; } catch {} }
  }
  function matchingFields() {
    const out = [];
    try { document.querySelectorAll('input,textarea').forEach((el) => { const k = classify(el); if (k && String(D[k] || '').trim()) out.push({ el, key: k }); }); } catch {}
    return out;
  }
  let pill = null; let pillBusy = false;
  function removePill() { try { if (pill) pill.remove(); } catch {} pill = null; }
  function ensurePill() {
    if (pill && pill.isConnected) return;
    const fields = matchingFields(); if (!fields.length) { removePill(); return; }
    try {
      pill = document.createElement('button'); pill.type = 'button'; pill.className = 'qsdec-v12-autofill'; pill.id = 'qsdec-v12-autofill';
      pill.textContent = 'Заполнить форму';
      pill.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483646;padding:8px 12px;border-radius:10px;border:1px solid #22d3ee88;background:#0f1226f0;color:#e8f6ff;font:12px Segoe UI,Arial,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.4)';
      pill.addEventListener('mousedown', (e) => e.preventDefault());
      pill.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation(); if (pillBusy) return; pillBusy = true;
        let n = 0; for (const f of matchingFields()) { const val = String(D[f.key] || '').trim(); if (!val) continue; setVal(f.el, val); n++; }
        pillBusy = false; pill.textContent = n ? 'Заполнено: ' + n : 'Нет полей для заполнения';
        setTimeout(() => { if (pill && pill.isConnected) pill.textContent = 'Заполнить форму'; }, 2200);
      }, true);
      (document.body || document.documentElement).appendChild(pill);
    } catch {}
  }
  const schedule = () => { setTimeout(ensurePill, 700); setTimeout(ensurePill, 2500); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule, { once: true }); else schedule();
  try {
    const obs = new MutationObserver(() => { clearTimeout(obs._t); obs._t = setTimeout(ensurePill, 700); });
    const start = () => { try { obs.observe(document.body || document.documentElement, { childList: true, subtree: true }); } catch {} setTimeout(() => { try { obs.disconnect(); } catch {} ensurePill(); }, 9000); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
  } catch {}
  window.addEventListener('pagehide', removePill);
})();

// ---------- QSDEC 1.5.0: автозаполнение паролей из vault + сохранение после входа ----------
(function () {
  const isInput = (el) => el && el.tagName === 'INPUT';
  function typeOf(el) { return String((el && el.type) || '').toLowerCase(); }
  function isPasswordInput(el) { return isInput(el) && typeOf(el) === 'password'; }
  function isLoginInput(el) { if (!isInput(el)) return false; const t = typeOf(el); if (!(t === 'email' || t === 'text' || t === 'tel')) return false; if (String(el.getAttribute('autocomplete') || '').toLowerCase() === 'off') return false; return true; }
  function closestForm(el) { try { return (el && el.form) || (el && el.closest && el.closest('form')) || document; } catch { return document; } }
  function findPasswordFor(user) { if (!user) return null; const form = closestForm(user); let pws = []; try { pws = Array.from(form.querySelectorAll('input[type=password]')); } catch {} if (!pws.length) { try { pws = Array.from(document.querySelectorAll('input[type=password]')); } catch {} } return pws.find((x) => !x.disabled && !x.readOnly) || pws[0] || null; }
  function findUserFor(pw) { if (!pw) return null; const form = closestForm(pw); let ins = []; try { ins = Array.from(form.querySelectorAll('input')).filter((x) => isLoginInput(x) && !x.disabled && !x.readOnly); } catch {} const hint = ins.find((x) => /user|login|email|mail|логин|почт/i.test(((x.name || '') + ' ' + (x.id || '') + ' ' + (x.getAttribute('autocomplete') || '') + ' ' + (x.placeholder || '')))); if (hint) return hint; try { const before = ins.filter((x) => x.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING); if (before.length) return before[before.length - 1]; } catch {} return ins[0] || null; }
  function setVal(el, val) { try { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const desc = Object.getOwnPropertyDescriptor(proto, 'value'); if (desc && desc.set) desc.set.call(el, val); else el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } catch { try { el.value = val; } catch {} } }
  let popup = null, popupField = null, popupPw = null, popupUser = null;
  function removePopup() { try { if (popup) popup.remove(); } catch {} popup = null; popupField = null; popupPw = null; popupUser = null; }
  function styleBox(el) { el.style.cssText = 'position:fixed;z-index:2147483647;background:#0f1226f5;color:#e8f6ff;border:1px solid #22d3ee88;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.45);font:12px Segoe UI,Arial,sans-serif;padding:6px;min-width:210px;max-width:320px;'; }
  function showPopup(field, entries, pw, user) {
    removePopup(); if (!entries || !entries.length) return;
    popupField = field; popupPw = pw; popupUser = user;
    const box = document.createElement('div'); box.className = 'qsdec-vault-popup'; styleBox(box);
    const rect = field.getBoundingClientRect ? field.getBoundingClientRect() : { left: 20, bottom: 48 };
    box.style.left = Math.max(8, Math.min(Math.max(8, window.innerWidth - 332), rect.left)) + 'px';
    box.style.top = Math.max(8, Math.min(Math.max(8, window.innerHeight - 220), rect.bottom + 6)) + 'px';
    const head = document.createElement('div'); head.textContent = 'Пароли QSDEC Browser'; head.style.cssText = 'padding:4px 8px;color:#9fb3d1;font-size:11px;'; box.appendChild(head);
    entries.slice(0, 8).forEach(function (e) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'qsdec-vault-entry';
      b.textContent = (e.title || e.username || e.url || 'Запись') + (e.username ? ' — ' + e.username : '');
      b.style.cssText = 'display:block;width:100%;text-align:left;background:transparent;border:0;color:#e8f6ff;padding:7px 8px;border-radius:7px;cursor:pointer;font:12px Segoe UI,Arial,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      b.addEventListener('mouseenter', function () { b.style.background = '#22d3ee22'; });
      b.addEventListener('mouseleave', function () { b.style.background = 'transparent'; });
      b.addEventListener('mousedown', function (ev) { ev.preventDefault(); ev.stopPropagation(); fillEntry(e); }, true);
      box.appendChild(b);
    });
    (document.body || document.documentElement).appendChild(box); popup = box;
  }
  function fillEntry(e) {
    try {
      let r = {}; try { r = ipcRenderer.sendSync('qsdec:vault-secret', { id: e.id, url: location.href }) || {}; } catch {}
      if (!r || !r.ok || !r.password) { removePopup(); return; }
      const pw = popupPw || findPasswordFor(popupUser || popupField); const user = popupUser || findUserFor(pw);
      if (user && (r.username || e.username)) setVal(user, String(r.username || e.username));
      if (pw) setVal(pw, String(r.password));
      if (r.totp) { const form = closestForm(pw); let otp = null; try { otp = Array.from(form.querySelectorAll('input')).find(function (x) { const h = ((x.name || '') + ' ' + (x.id || '') + ' ' + (x.getAttribute('autocomplete') || '') + ' ' + (x.placeholder || '')).toLowerCase(); return /otp|2fa|totp|one.?time|verification|код|смс/.test(h) && !isPasswordInput(x); }); } catch {} if (otp) setVal(otp, String(r.totp)); }
      try { r.password = ''; r.totp = ''; } catch {}
      removePopup();
    } catch {}
  }
  document.addEventListener('focusin', function (ev) {
    try {
      const t = ev.target; if (!isInput(t)) return; const typ = typeOf(t);
      if (!(typ === 'password' || typ === 'email' || typ === 'text' || typ === 'tel')) return;
      const pw = typ === 'password' ? t : findPasswordFor(t);
      if (!pw) return;
      let F = {}; try { F = ipcRenderer.sendSync('qsdec:get-v12flags', location.href) || {}; } catch {}
      if (!F.vaultUnlocked) { removePopup(); return; }
      const list = Array.isArray(F.vaultAutofill) ? F.vaultAutofill : [];
      if (!list.length) { removePopup(); return; }
      showPopup(t, list, pw, findUserFor(pw));
    } catch {}
  }, true);
  document.addEventListener('mousedown', function (ev) { try { if (popup && !popup.contains(ev.target)) removePopup(); } catch {} }, true);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') removePopup(); }, true);
  window.addEventListener('pagehide', removePopup);
  let saveBanner = null, saveData = null;
  function removeSaveBanner() { try { if (saveBanner) saveBanner.remove(); } catch {} saveBanner = null; if (saveData) { try { saveData.password = ''; } catch {} saveData = null; } }
  function showSaveBanner(data) {
    removeSaveBanner(); saveData = data;
    const box = document.createElement('div'); box.className = 'qsdec-vault-save'; styleBox(box); box.style.right = '14px'; box.style.bottom = '14px'; box.style.left = 'auto'; box.style.top = 'auto'; box.style.padding = '10px 12px';
    const txt = document.createElement('div'); txt.textContent = 'Сохранить пароль в QSDEC Browser?'; txt.style.marginBottom = '8px'; box.appendChild(txt);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;';
    const yes = document.createElement('button'); yes.type = 'button'; yes.textContent = 'Сохранить'; yes.style.cssText = 'background:#22d3ee;border:0;color:#06121a;font-weight:600;padding:6px 10px;border-radius:7px;cursor:pointer;';
    const no = document.createElement('button'); no.type = 'button'; no.textContent = 'Не сейчас'; no.style.cssText = 'background:#ffffff1a;border:1px solid #ffffff33;color:#e8f6ff;padding:6px 10px;border-radius:7px;cursor:pointer;';
    yes.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      try {
        const r = ipcRenderer.sendSync('qsdec:vault-save', data) || {};
        if (r.ok) { txt.textContent = r.updated ? 'Пароль обновлён' : 'Пароль сохранён'; yes.style.display = 'none'; no.textContent = 'Готово'; setTimeout(removeSaveBanner, 1500); }
        else { txt.textContent = r.locked ? 'Хранилище заблокировано' : 'Не удалось сохранить'; yes.style.display = 'none'; no.textContent = 'Закрыть'; }
      } catch { removeSaveBanner(); }
    }, true);
    no.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); removeSaveBanner(); }, true);
    row.appendChild(yes); row.appendChild(no); box.appendChild(row);
    (document.body || document.documentElement).appendChild(box); saveBanner = box;
    setTimeout(function () { if (saveBanner === box) removeSaveBanner(); }, 30000);
  }
  document.addEventListener('submit', function (ev) {
    try {
      const form = ev.target; if (!form || !form.querySelector) return;
      const pw = form.querySelector('input[type=password]'); if (!pw || !String(pw.value || '')) return;
      const user = findUserFor(pw);
      let F = {}; try { F = ipcRenderer.sendSync('qsdec:get-v12flags', location.href) || {}; } catch { F = {}; }
      if (!F.vaultUnlocked) return;
      showSaveBanner({ url: location.href, username: user ? String(user.value || '') : '', password: String(pw.value || ''), title: String(document.title || '') });
    } catch {}
  }, true);
})();
