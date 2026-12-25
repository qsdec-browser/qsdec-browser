'use strict';
/* QSDEC Browser — v16: Лаборатория страницы, Сниппеты ввода. */
(function () {
  const PA = () => window.PA;
  const inv = (ch, arg) => (window.qsdec && typeof window.qsdec.invoke === 'function' ? window.qsdec.invoke(ch, arg) : Promise.resolve({ ok: false }));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const L = (ru, en) => { try { return (PA().state && PA().state.lang === 'en') ? en : ru; } catch { return ru; } };
  const toast = (m, k) => { try { PA().toast(m, k || 'info'); } catch {} };
  const storeGet = (k, d) => { try { const v = localStorage.getItem('v16.' + k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const storeSet = (k, v) => { try { localStorage.setItem('v16.' + k, JSON.stringify(v)); } catch {} };
  function modal(title, html) {
    const root = document.getElementById('modal-root') || document.body;
    const wrap = document.createElement('div'); wrap.className = 'modal-backdrop v15-modal v16-modal';
    wrap.innerHTML = `<div class="modal-card"><div class="pa-head"><span class="modal-title">${esc(title)}</span><button class="icon-btn small" data-v16-close>✕</button></div><div class="v15-body">${html}</div></div>`;
    root.appendChild(wrap);
    const close = () => { try { wrap.remove(); } catch {} };
    wrap.querySelector('[data-v16-close]').addEventListener('click', close);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    return { el: wrap, body: wrap.querySelector('.v15-body'), close };
  }
  const activeWeb = () => { try { return PA().activeWebTab && PA().activeWebTab(); } catch { return null; } };
  const wcIdOf = (t) => { try { return t.wcId || (t.webview && t.webview.getWebContentsId()); } catch { return null; } };
  const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
  const fmtBytes = (n) => { n = Number(n) || 0; if (n >= 1048576) return (n / 1048576).toFixed(2) + ' МБ'; if (n >= 1024) return (n / 1024).toFixed(1) + ' КБ'; return n + ' Б'; };

  // ===================== Лаборатория страницы =====================
  function pageRules() { return storeGet('pageRules', {}); }
  function ruleFor(host) { return (pageRules()[host] || {}); }
  function setRule(host, patch) { const all = pageRules(); all[host] = Object.assign({ noImages: false, noMedia: false, noAnim: false, blockedDomains: [] }, all[host] || {}, patch); storeSet('pageRules', all); return all[host]; }
  function cssForRule(r) {
    let css = '';
    if (r.noImages) css += 'img,picture,svg,[style*="background-image"]{display:none!important}';
    if (r.noMedia) css += 'video,audio,iframe,object,embed{display:none!important}';
    if (r.noAnim) css += '*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}';
    for (const d of (r.blockedDomains || [])) {
      const safe = String(d).replace(/["\\]/g, '');
      css += `img[src*="${safe}"],script[src*="${safe}"],iframe[src*="${safe}"],link[href*="${safe}"],source[src*="${safe}"],video[src*="${safe}"]{display:none!important}`;
    }
    return css;
  }
  async function applyPageRules(t) {
    if (!t || !t.webview || t.suspended) return;
    const host = hostOf(t.url); if (!host) return;
    const r = ruleFor(host);
    const css = cssForRule(r || {});
    if (t._v16LabCssId) { try { await t.webview.removeInsertedCSS(t._v16LabCssId); } catch {} t._v16LabCssId = null; }
    if (css) { try { t._v16LabCssId = await t.webview.insertCSS(css); } catch {} }
  }
  async function collectPageData(t) {
    const wv = t.webview;
    const raw = await wv.executeJavaScript(`JSON.stringify((() => {
      try {
        const nav = (performance.getEntriesByType('navigation') || [])[0] || {};
        const resources = (performance.getEntriesByType('resource') || []).map((e) => ({ url: e.name, type: e.initiatorType || 'other', size: Math.max(0, Number(e.transferSize) || Number(e.encodedBodySize) || Number(e.decodedBodySize) || 0), duration: Math.round(Number(e.duration) || 0) }));
        const paints = {}; (performance.getEntriesByType('paint') || []).forEach((p) => { paints[p.name] = Math.round(p.startTime); });
        const lcp = (performance.getEntriesByType('largest-contentful-paint') || []).slice(-1)[0];
        const pm = performance.memory || {};
        return { url: location.href, title: document.title, resources, dom: document.getElementsByTagName('*').length, heapMb: pm.usedJSHeapSize ? Math.round(pm.usedJSHeapSize / 104857.6) / 10 : null, loadMs: Math.round(Number(nav.loadEventEnd || nav.duration) || 0), domContentMs: Math.round(Number(nav.domContentLoadedEventEnd) || 0), lcpMs: lcp ? Math.round(lcp.startTime) : null, paints };
      } catch (e) { return { error: String(e && e.message || e), resources: [] }; }
    })())`, true);
    return JSON.parse(raw || '{}');
  }
  function renderLab(m, data) {
    const t = activeWeb(); const host = hostOf(t && t.url) || '';
    const r = ruleFor(host);
    const res = Array.isArray(data.resources) ? data.resources : [];
    let total = 0; const byType = {}; const byDomain = {};
    for (const x of res) {
      total += x.size;
      const ty = x.type || 'other'; byType[ty] = byType[ty] || { count: 0, size: 0, dur: 0 }; byType[ty].count++; byType[ty].size += x.size; byType[ty].dur += x.duration;
      let d = '—'; try { d = new URL(x.url).hostname || '—'; } catch {}
      byDomain[d] = byDomain[d] || { count: 0, size: 0 }; byDomain[d].count++; byDomain[d].size += x.size;
    }
    const topRes = res.slice().sort((a, b) => (b.size || b.duration) - (a.size || a.duration)).slice(0, 20);
    const domains = Object.entries(byDomain).sort((a, b) => b[1].size - a[1].size || b[1].count - a[1].count).slice(0, 20);
    const typeNames = { script: 'Скрипты', stylesheet: 'Стили', css: 'Стили', img: 'Картинки', image: 'Картинки', font: 'Шрифты', xmlhttprequest: 'XHR/fetch', fetch: 'XHR/fetch', media: 'Медиа', video: 'Видео', audio: 'Аудио', other: 'Прочее' };
    const typeRows = Object.entries(byType).sort((a, b) => b[1].size - a[1].size).map(([k, v]) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(typeNames[k] || k)}</div><div class="v15-item-sub">${v.count} запр. · ${fmtBytes(v.size)} · ${Math.round(v.dur)} мс</div></div></div>`).join('');
    const domainRows = domains.map(([d, v]) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(d)}</div><div class="v15-item-sub">${v.count} запр. · ${fmtBytes(v.size)}</div></div><button class="btn small-btn" data-v16-block="${esc(d)}">${((r.blockedDomains || []).includes(d)) ? 'Разблокировать' : 'Блокировать'}</button></div>`).join('');
    const resRows = topRes.map((x) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(x.url.split('/').pop() || x.url).slice(0, 100)}</div><div class="v15-item-sub">${esc(x.type)} · ${fmtBytes(x.size)} · ${x.duration} мс · ${esc(hostOf(x.url))}</div></div></div>`).join('');
    const toggle = (id, label, on) => `<label style="display:inline-flex;align-items:center;gap:5px;margin-right:12px"><input type="checkbox" data-v16-rule="${id}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
    m.body.innerHTML = `<div class="v15-row"><button class="btn primary" id="v16-lab-refresh">${esc(L('Обновить', 'Refresh'))}</button><button class="btn" id="v16-lab-save">${esc(L('Сохранить отчёт в заметки', 'Save report to notes'))}</button><span class="small muted">${esc(host)}</span></div>
      <div class="v15-row"><span class="chip">DOM: ${Number(data.dom) || 0}</span><span class="chip">JS heap: ${data.heapMb == null ? '—' : data.heapMb + ' МБ'}</span><span class="chip">Запросов: ${res.length}</span><span class="chip">Вес: ${fmtBytes(total)}</span><span class="chip">Загрузка: ${Number(data.loadMs) || 0} мс</span>${data.lcpMs ? `<span class="chip">LCP: ${data.lcpMs} мс</span>` : ''}</div>
      <div class="small muted">${esc(data.title || '')} — ${esc(data.url || '')}</div>
      <div class="v15-row" style="margin-top:8px"><b>${esc(L('Правила для этого сайта:', 'Rules for this site:'))}</b>${toggle('noImages', L('Скрыть картинки', 'Hide images'), r.noImages)}${toggle('noMedia', L('Скрыть медиа/iframe', 'Hide media/iframe'), r.noMedia)}${toggle('noAnim', L('Отключить анимации', 'Disable animations'), r.noAnim)}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px"><div><b>${esc(L('Типы ресурсов', 'Resource types'))}</b><div class="v15-list">${typeRows || '<div class="small muted">Нет данных</div>'}</div></div><div><b>${esc(L('Домены', 'Domains'))}</b><div class="v15-list">${domainRows || '<div class="small muted">Нет данных</div>'}</div></div></div>
      <b style="display:block;margin-top:10px">${esc(L('Самые тяжёлые ресурсы', 'Heaviest resources'))}</b><div class="v15-list">${resRows || '<div class="small muted">Нет данных</div>'}</div>`;
    q('#v16-lab-refresh', m.el).addEventListener('click', () => openPageLab(true));
    q('#v16-lab-save', m.el).addEventListener('click', () => {
      const md = `## Лаборатория страницы: ${host}\n\n- URL: ${data.url || ''}\n- DOM: ${data.dom || 0}\n- JS heap: ${data.heapMb == null ? '—' : data.heapMb + ' МБ'}\n- Запросов: ${res.length}\n- Вес: ${fmtBytes(total)}\n- Загрузка: ${data.loadMs || 0} мс\n\n### Типы ресурсов\n${Object.entries(byType).map(([k, v]) => `- ${typeNames[k] || k}: ${v.count} / ${fmtBytes(v.size)}`).join('\n')}\n\n### Топ ресурсов\n${topRes.map((x) => `- ${x.type} ${fmtBytes(x.size)} — ${x.url}`).join('\n')}`;
      try { const arr = JSON.parse(localStorage.getItem('v15.mdNotes') || '[]'); arr.unshift({ id: 'n' + Date.now().toString(36), title: 'Лаборатория: ' + host, md, updatedAt: Date.now() }); localStorage.setItem('v15.mdNotes', JSON.stringify(arr)); toast(L('Отчёт сохранён в Markdown-заметки', 'Report saved to notes'), 'ok'); } catch {}
    });
    qa('[data-v16-rule]', m.el).forEach((cb) => cb.addEventListener('change', () => { setRule(host, { [cb.dataset.v16Rule]: cb.checked }); applyPageRules(t); }));
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-v16-block]'); if (!b) return; const d = b.dataset.v16Block; const cur = (ruleFor(host).blockedDomains || []).slice(); const i = cur.indexOf(d); if (i >= 0) cur.splice(i, 1); else cur.push(d); setRule(host, { blockedDomains: cur }); applyPageRules(t); openPageLab(true); });
  }
  async function openPageLab(silentRefresh) {
    const t = activeWeb(); if (!t || !t.webview || t.isInternal) { toast(L('Откройте обычный сайт', 'Open a regular website first')); return; }
    if (silentRefresh) { try { const old = q('.v16-modal'); if (old) old.remove(); } catch {} }
    const m = modal(L('Лаборатория страницы', 'Page Lab'), `<div class="small muted">${esc(L('Собираю данные о ресурсах страницы…', 'Collecting page resource data…'))}</div>`);
    try { const data = await collectPageData(t); renderLab(m, data); applyPageRules(t); } catch (e) { m.body.innerHTML = `<div class="small muted">Ошибка: ${esc(e.message || e)}</div>`; }
  }

  // ===================== Сниппеты ввода =====================
  function snippets() { return storeGet('snippets', []); }
  function saveSnippets(arr) { storeSet('snippets', arr); updateAgents(true); }
  function exceptions() { return storeGet('snippetExceptions', []); }
  function buildSnippetAgent(snips, ex) {
    return `(function(){try{const SNIPS=${JSON.stringify(snips || [])};const EX=${JSON.stringify(ex || [])};const host=location.hostname||'';if(EX.some(function(d){return d&&(host===d||host.endsWith('.'+d));}))return 'skip';window.__v16Snips=SNIPS;if(window.__v16Agent)return 'ok';window.__v16Agent=true;
    function exps(s){let t=String(s.text||'');t=t.replace(/\\{\\{date\\}\\}/gi,new Date().toLocaleDateString('ru-RU')).replace(/\\{\\{time\\}\\}/gi,new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})).replace(/\\{\\{site\\}\\}/gi,location.hostname).replace(/\\{\\{random\\}\\}/gi,String(Math.floor(100000+Math.random()*900000)));return t;}
    document.addEventListener('keydown',async function(e){if(e.key!==' '&&e.key!=='Tab'&&e.key!=='Enter')return;const el=e.target;if(!el||!(el.tagName==='INPUT'||el.tagName==='TEXTAREA')||el.disabled||el.readOnly)return;if(el.type==='password')return;const pos=el.selectionStart;if(pos==null)return;const before=String(el.value||'').slice(0,pos);const m=before.match(/(?:^|\\s)([:;][\\w-]{1,32})$/);if(!m)return;const snip=(window.__v16Snips||[]).find(function(x){return x.enabled!==false&&x.trigger===m[1];});if(!snip)return;e.preventDefault();e.stopPropagation();let exp=exps(snip);if(/\\{\\{clip\\}\\}/i.test(exp)){try{const clip=await navigator.clipboard.readText();exp=exp.replace(/\\{\\{clip\\}\\}/gi,clip);}catch(err){exp=exp.replace(/\\{\\{clip\\}\\}/gi,'');}}const val=String(el.value||'');const start=pos-m[1].length;const prefix=val.slice(0,start);const suffix=val.slice(pos);const sp=e.key===' '?' ':'';const next=prefix+exp+sp+suffix;try{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value');if(d&&d.set)d.set.call(el,next);else el.value=next;}catch(err){el.value=next;}const caret=(prefix+exp+sp).length;try{el.setSelectionRange(caret,caret);}catch(err){}el.dispatchEvent(new Event('input',{bubbles:true}));},true);return 'ok';}catch(e){return 'err:'+e.message;}})()`;
  }
  let snippetVer = '';
  function snippetVersion() { return JSON.stringify(snippets()) + '|' + JSON.stringify(exceptions()); }
  async function injectAgent(t, force) {
    if (!t || !t.webview || t.isInternal || t.suspended) return;
    const wv = t.webview;
    try { if (!t._v16AgentBound) { t._v16AgentBound = true; wv.addEventListener('dom-ready', () => { injectAgent(t, true); applyPageRules(t); }); } } catch {}
    const ver = snippetVersion();
    if (!force && t._v16AgentUrl === t.url && t._v16AgentVer === ver) return;
    t._v16AgentUrl = t.url; t._v16AgentVer = ver;
    try { await wv.executeJavaScript(buildSnippetAgent(snippets(), exceptions()), true); } catch {}
  }
  function updateAgents(force) { for (const t of (PA().state && PA().state.tabs) || []) injectAgent(t, force); }
  function expandOmnibox(e) {
    if (!/^Tab$|^ $|^Enter$/.test(e.key)) return;
    const el = e.target && e.target.id === 'address-input' ? e.target : null; if (!el) return;
    const pos = el.selectionStart; if (pos == null) return;
    const before = String(el.value || '').slice(0, pos); const mm = before.match(/(?:^|\s)([:;][\w-]{1,32})$/); if (!mm) return;
    const snip = snippets().find((x) => x.enabled !== false && x.trigger === mm[1]); if (!snip) return;
    e.preventDefault(); e.stopPropagation();
    let exp = String(snip.text || '').replace(/\{\{date\}\}/gi, new Date().toLocaleDateString('ru-RU')).replace(/\{\{time\}\}/gi, new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })).replace(/\{\{site\}\}/gi, '').replace(/\{\{random\}\}/gi, String(Math.floor(100000 + Math.random() * 900000))).replace(/\{\{clip\}\}/gi, '');
    const val = String(el.value || ''); const prefix = val.slice(0, pos - mm[1].length), suffix = val.slice(pos); const sp = e.key === ' ' ? ' ' : ''; const next = prefix + exp + sp + suffix;
    el.value = next; const caret = (prefix + exp + sp).length; try { el.setSelectionRange(caret, caret); } catch {} el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function openSnippets() {
    const m = modal(L('Сниппеты ввода', 'Text snippets'), `<div class="small muted">${esc(L('Пишите триггер вида :mail или ;date и нажмите пробел/Tab/Enter в поле сайта или адресной строке. Переменные: {{date}}, {{time}}, {{site}}, {{random}}, {{clip}}.', 'Type a trigger like :mail or ;date then press Space/Tab/Enter in a site field or the address bar. Variables: {{date}}, {{time}}, {{site}}, {{random}}, {{clip}}.'))}</div>
      <div class="v15-row"><input class="input" id="v16-sn-trig" placeholder=":mail" style="width:110px"><input class="input" id="v16-sn-cat" placeholder="${esc(L('Категория', 'Category'))}" style="width:130px"><input class="input" id="v16-sn-id" type="hidden"><button class="btn primary" id="v16-sn-save">${esc(L('Сохранить сниппет', 'Save snippet'))}</button><button class="btn" id="v16-sn-clear">${esc(L('Очистить форму', 'Clear'))}</button></div>
      <textarea class="input v15-ta" id="v16-sn-text" placeholder="${esc(L('Текст сниппета', 'Snippet text'))}" style="min-height:90px"></textarea>
      <div class="v15-row"><button class="btn" id="v16-sn-export">${esc(L('Экспорт JSON', 'Export JSON'))}</button><button class="btn" id="v16-sn-import-btn">${esc(L('Импорт JSON', 'Import JSON'))}</button><input type="file" id="v16-sn-import" accept=".json,application/json" style="display:none"></div>
      <div id="v16-sn-list" class="v15-list"></div>
      <b style="display:block;margin-top:10px">${esc(L('Исключения (домены, где не срабатывать):', 'Exceptions (domains where disabled):'))}</b><textarea class="input" id="v16-sn-ex" style="width:100%;min-height:60px">${esc(exceptions().join('\n'))}</textarea><div class="v15-row"><button class="btn" id="v16-sn-ex-save">${esc(L('Сохранить исключения', 'Save exceptions'))}</button></div>`);
    const paint = () => { const arr = snippets(); q('#v16-sn-list', m.el).innerHTML = arr.map((s) => `<div class="v15-item"><div class="v15-item-main"><div class="v15-item-title">${esc(s.trigger)} ${s.category ? '· ' + esc(s.category) : ''}</div><div class="v15-item-sub">${esc(String(s.text || '').slice(0, 120))}</div></div><button class="btn small-btn" data-v16-sn-edit="${esc(s.id)}">✎</button><button class="btn small-btn danger" data-v16-sn-del="${esc(s.id)}">✕</button></div>`).join('') || `<div class="small muted">${esc(L('Сниппетов пока нет', 'No snippets yet'))}</div>`; };
    paint();
    q('#v16-sn-save', m.el).addEventListener('click', () => { const trig = q('#v16-sn-trig', m.el).value.trim(); const text = q('#v16-sn-text', m.el).value; if (!/^[:;][A-Za-zА-Яа-яЁё][\w-]{0,31}$/.test(trig)) { toast(L('Триггер должен начинаться с : или ;', 'Trigger must start with : or ;'), 'error'); return; } const arr = snippets(); const id = q('#v16-sn-id', m.el).value; const item = { id: id || ('s' + Date.now().toString(36)), trigger: trig, text, category: q('#v16-sn-cat', m.el).value.trim(), enabled: true }; if (id) { const i = arr.findIndex((x) => x.id === id); if (i >= 0) arr[i] = item; else arr.push(item); } else arr.push(item); saveSnippets(arr); q('#v16-sn-id', m.el).value = ''; q('#v16-sn-trig', m.el).value = ''; q('#v16-sn-text', m.el).value = ''; paint(); toast(L('Сниппет сохранён', 'Snippet saved'), 'ok'); });
    q('#v16-sn-clear', m.el).addEventListener('click', () => { q('#v16-sn-id', m.el).value = ''; q('#v16-sn-trig', m.el).value = ''; q('#v16-sn-text', m.el).value = ''; q('#v16-sn-cat', m.el).value = ''; });
    q('#v16-sn-list', m.el).addEventListener('click', (e) => { const ed = e.target.closest('[data-v16-sn-edit]'), del = e.target.closest('[data-v16-sn-del]'); if (ed) { const s = snippets().find((x) => x.id === ed.dataset.v16SnEdit); if (s) { q('#v16-sn-id', m.el).value = s.id; q('#v16-sn-trig', m.el).value = s.trigger; q('#v16-sn-cat', m.el).value = s.category || ''; q('#v16-sn-text', m.el).value = s.text || ''; } } if (del) { saveSnippets(snippets().filter((x) => x.id !== del.dataset.v16SnDel)); paint(); } });
    q('#v16-sn-ex-save', m.el).addEventListener('click', () => { storeSet('snippetExceptions', q('#v16-sn-ex', m.el).value.split(/\r?\n/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean)); updateAgents(true); toast(L('Исключения сохранены', 'Exceptions saved'), 'ok'); });
    q('#v16-sn-export', m.el).addEventListener('click', async () => { try { await inv('app:saveTextFile', { defaultName: 'qsdec-snippets.json', content: JSON.stringify({ snippets: snippets(), exceptions: exceptions() }, null, 2), filters: [{ name: 'JSON', extensions: ['json'] }] }); } catch {} });
    const imp = q('#v16-sn-import', m.el); q('#v16-sn-import-btn', m.el).addEventListener('click', () => imp.click());
    imp.addEventListener('change', () => { const f = imp.files && imp.files[0]; if (!f) return; const fr = new FileReader(); fr.onload = () => { try { const o = JSON.parse(String(fr.result || '{}')); if (Array.isArray(o.snippets)) saveSnippets(o.snippets.map((x, i) => ({ id: x.id || ('s' + Date.now().toString(36) + i), trigger: String(x.trigger || ''), text: String(x.text || ''), category: String(x.category || ''), enabled: x.enabled !== false })).filter((x) => /^[:;]/.test(x.trigger))); if (Array.isArray(o.exceptions)) { storeSet('snippetExceptions', o.exceptions); q('#v16-sn-ex', m.el).value = o.exceptions.join('\n'); } paint(); toast(L('Сниппеты импортированы', 'Snippets imported'), 'ok'); } catch { toast(L('Некорректный JSON', 'Invalid JSON'), 'error'); } }; fr.readAsText(f); });
    let addrBound = false;
  }

  // ===================== Меню и фоновое обслуживание =====================
  function hookMenu() {
    if (!window.V11 || typeof window.V11.extendMenu !== 'function' || window.V11.extendMenu._v16wrapped) return false;
    const prev = window.V11.extendMenu;
    window.V11.extendMenu = function (toolItems) { try { prev.call(window.V11, toolItems); } catch {} try { toolItems.push({ sep: true }); toolItems.push({ label: L('Лаборатория страницы', 'Page Lab'), icon: 'bolt', action: openPageLab }); toolItems.push({ label: L('Сниппеты ввода', 'Text snippets'), icon: 'notes', action: openSnippets }); } catch {} };
    window.V11.extendMenu._v16wrapped = true;
    return true;
  }
  let addrBound = false;
  function initRuntime() {
    if (!addrBound) { addrBound = true; document.addEventListener('keydown', (e) => { if (e.target && e.target.id === 'address-input') expandOmnibox(e); }, true); }
    setInterval(() => {
      if (document.hidden || !window.PA || !PA().state) return;
      const t = activeWeb(); if (t) { applyPageRules(t); injectAgent(t, false); }
    }, 2500);
  }
  window.V16 = { openPageLab, openSnippets, snippets, saveSnippets, expandOmnibox };
  let tries = 0;
  const timer = setInterval(() => {
    try { if (window.PA && PA().state && window.V11) { clearInterval(timer); hookMenu(); initRuntime(); } } catch {}
    if (++tries > 500) clearInterval(timer);
  }, 100);
})();
