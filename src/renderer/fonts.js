/* QSDEC Browser 1.5.0 — пользовательские шрифты и шрифт часов (SEC-требование разд. 14–15). */
(function () {
  'use strict';
  const inv = (c, ...a) => (window.qsdec && window.qsdec.invoke ? window.qsdec.invoke(c, ...a) : Promise.reject(new Error('no ipc')));
  let state = { items: [], ui: '', clock: 'default', builtinClock: ['default', 'mono', 'serif', 'sans', 'rounded'] };
  const cache = {};
  const CLOCK_BUILTINS = {
    default: '',
    mono: '"Cascadia Mono", "Consolas", ui-monospace, monospace',
    serif: 'Georgia, "Times New Roman", serif',
    sans: 'system-ui, "Segoe UI", Arial, sans-serif',
    rounded: '"Segoe UI Variable", "SF Pro Rounded", "Nunito", system-ui, sans-serif',
  };
  function styleEl() {
    let s = document.getElementById('qsdec-custom-fonts');
    if (!s) { s = document.createElement('style'); s.id = 'qsdec-custom-fonts'; (document.head || document.documentElement).appendChild(s); }
    return s;
  }
  function escCss(s) { return String(s || '').replace(/[^a-zA-Z0-9_-]/g, ''); }
  async function fetchFont(id) {
    if (!id || cache[id]) return cache[id] || null;
    try {
      const r = await inv('fonts:data', { id });
      if (r && r.ok && r.dataUrl && /^data:font\/(ttf|otf|woff2);base64,[A-Za-z0-9+/=]+$/.test(r.dataUrl)) { cache[id] = r.dataUrl; return r.dataUrl; }
    } catch {}
    return null;
  }
  let applySeq = 0;
  async function apply() {
    const seq = ++applySeq;
    try {
      let css = '';
      let uiFace = false;
      if (state.ui) {
        const url = await fetchFont(state.ui);
        if (seq !== applySeq) return;
        if (url) { uiFace = true; css += '@font-face{font-family:"QSDECUiFont";src:url("' + url + '");font-display:swap;}\n'; }
      }
      let clockCss = '';
      const ck = state.clock || 'default';
      if (ck && CLOCK_BUILTINS[ck] === undefined) {
        const url = await fetchFont(ck);
        if (seq !== applySeq) return;
        if (url) clockCss = '@font-face{font-family:"QSDECClockFont";src:url("' + url + '");font-display:swap;}\n.nt-time,.nsv-time{font-family:"QSDECClockFont", ui-monospace, monospace !important;}\n';
      } else if (CLOCK_BUILTINS[ck]) {
        clockCss = '.nt-time,.nsv-time{font-family:' + CLOCK_BUILTINS[ck] + ' !important;}\n';
      }
      if (uiFace) css += 'html.qsdec-custom-ui, html.qsdec-custom-ui body, html.qsdec-custom-ui button, html.qsdec-custom-ui input, html.qsdec-custom-ui select, html.qsdec-custom-ui textarea, html.qsdec-custom-ui .btn, html.qsdec-custom-ui .modal-card{font-family:"QSDECUiFont", system-ui, "Segoe UI", sans-serif !important;}\n';
      document.documentElement.classList.toggle('qsdec-custom-ui', !!uiFace);
      styleEl().textContent = css + clockCss;
    } catch {}
  }
  async function load() {
    try { const r = await inv('fonts:state'); if (r && r.ok) { state = normalize(r); await apply(); } } catch {}
    return state;
  }
  function normalize(r) {
    return {
      items: Array.isArray(r.items) ? r.items : [],
      ui: typeof r.ui === 'string' ? r.ui : '',
      clock: typeof r.clock === 'string' ? r.clock : 'default',
      builtinClock: Array.isArray(r.builtinClock) ? r.builtinClock : ['default', 'mono', 'serif', 'sans', 'rounded'],
    };
  }
  async function update(r) { if (r && r.state) { state = normalize(r.state); await apply(); } return state; }
  function clockFamily() {
    const ck = state.clock || 'default';
    if (CLOCK_BUILTINS[ck] !== undefined) return CLOCK_BUILTINS[ck];
    return state.items.some((x) => x.id === ck) ? '"QSDECClockFont", ui-monospace, monospace' : '';
  }
  window.QSDECFonts = { load, apply, update, fetchFont, clockFamily, state: () => state };

  // Делегированный обработчик выбора шрифта (data-font-select="ui|clock").
  document.addEventListener('change', async (e) => {
    const sel = e.target && e.target.closest ? e.target.closest('[data-font-select]') : null;
    if (!sel) return;
    try {
      const target = sel.dataset.fontSelect === 'clock' ? 'clock' : 'ui';
      const r = await inv('fonts:select', { target, id: sel.value || '' });
      if (r && r.ok) await update(r);
      else if (window.PA && window.PA.toast) window.PA.toast((r && r.error) || 'Ошибка выбора шрифта', 'error');
    } catch {}
  });
})();
