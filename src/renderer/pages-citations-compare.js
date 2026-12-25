'use strict';
/* QSDEC Browser 1.5.0 — внутренние страницы «Сравнение поисковиков» и «Цитаты» (вынесено из pages.js). */
(function () {
  const PA = () => window.PA;
  function Lp(ru, en) { const A = PA(); return A.state && A.state.lang === 'en' ? en : ru; }
  function mount(el, html) { el.innerHTML = ''; const wrap = document.createElement('div'); wrap.innerHTML = html; const root = wrap.firstElementChild || wrap; el.appendChild(root); return root; }
  function renderSearchCompare(el, tab) {
    const A = PA(); const t = A.t; const esc = A.esc; const s = A.state.settings;
    const built = A.BUILTIN_ENGINES;
    const all = [
      ...Object.keys(built).map((id) => ({ id, name: t(built[id].key) })),
      ...(s.search.customEngines || []).map((e) => ({ id: e.id, name: e.name })),
    ];
    const root = mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${esc(t('titleSearchCompare'))}</h1></div>
      <div class="sect-card" style="padding:14px 16px; display:flex; flex-direction:column; gap:12px">
        <div style="display:flex; gap:8px"><input class="input" id="sc-q" style="flex:1; height:34px" placeholder="${esc(t('scQueryPh'))}"><button class="btn primary" id="sc-go">${esc(t('scOpen'))}</button></div>
        <div><div class="small muted" style="margin-bottom:6px">${esc(t('scEngines'))}</div><div style="display:flex; flex-wrap:wrap; gap:8px" id="sc-engines">${all.map((e) => `<label class="chip" style="cursor:pointer; gap:6px"><input type="checkbox" data-sc-eng="${esc(e.id)}" checked> ${esc(e.name)}</label>`).join('')}</div></div>
        <div class="small muted">${esc(t('scHint'))}</div>
      </div></div>`);
    const go = () => {
      const q = root.querySelector('#sc-q').value.trim();
      if (!q) { A.toast(t('scEmpty'), 'info'); return; }
      const ids = Array.from(root.querySelectorAll('[data-sc-eng]:checked')).map((x) => x.dataset.scEng);
      if (!ids.length) { A.toast(t('scEmpty'), 'info'); return; }
      let n = 0;
      for (const id of ids) {
        let tpl = null;
        if (built[id]) tpl = built[id].template;
        else { const ce = (s.search.customEngines || []).find((e) => e.id === id); if (ce) tpl = ce.template; }
        if (!tpl) continue;
        A.openUrlNewTab(tpl.split('%s').join(encodeURIComponent(q)), { activate: false });
        n++;
      }
      A.toast(t('scOpened', { n }), 'ok');
    };
    root.querySelector('#sc-go').addEventListener('click', go);
    const qEl = root.querySelector('#sc-q');
    qEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    qEl.focus();
  }

  // ======================================================================
  // Цитаты
  // ======================================================================
  function citationFormats(c, t) {
    const host = PA().hostOf(c.url) || c.url || '';
    const author = c.author || t('citAuthorUnknown');
    const title = c.title || host || t('citNoTitle');
    const year = c.year || 'б.г.';
    const date = new Date(c.createdAt || Date.now());
    const dd = String(date.getDate()).padStart(2, '0') + '.' + String(date.getMonth() + 1).padStart(2, '0') + '.' + date.getFullYear();
    const q = c.quote ? '«' + c.quote + '» ' : '';
    return {
      gost: `${q}${author}. ${title} [Электронный ресурс]. — ${year}. — URL: ${c.url} (дата обращения: ${dd}).`,
      apa: `${q}${author} (${year}). ${title}. ${host}. ${c.url}`,
      mla: `${q}${author}. "${title}." ${host}, ${year}, ${c.url}.`,
    };
  }

  function renderCitations(el, tab) {
    const A = PA(); const t = A.t; const esc = A.esc;
    const list = A.state.citations || [];
    const card = (c) => {
      return `<div class="sect-card" data-cid="${esc(c.id)}" style="padding:12px 14px; display:flex; flex-direction:column; gap:8px; margin-bottom:10px">
        <div class="cit-quote">«${esc(c.quote)}»</div>
        <div class="small muted">${esc([c.author, c.title, c.year].filter(Boolean).join(' · ') || t('citNoTitle'))}${c.url ? ` · <span style="word-break:break-all">${esc(c.url)}</span>` : ''}</div>
        <div style="display:flex; gap:6px; flex-wrap:wrap">
          <button class="btn small-btn" data-cit-copy="gost">${esc(t('citCopyGost'))}</button>
          <button class="btn small-btn" data-cit-copy="apa">${esc(t('citCopyApa'))}</button>
          <button class="btn small-btn" data-cit-copy="mla">${esc(t('citCopyMla'))}</button>
          ${c.url ? `<button class="btn small-btn" data-cit-open="1">${A.svg('external', 13)} ${esc(t('citOpen'))}</button>` : ''}
          <button class="btn small-btn danger" data-cit-del="1" title="${esc(t('citDelete'))}">${A.svg('trash', 13)}</button>
        </div>
      </div>`;
    };
    const root = mount(el, `<div class="page narrow"><div class="page-head"><h1 class="page-title">${esc(t('titleCitations'))}</h1><div class="page-actions"><button class="btn" id="cit-export-word">Word</button><button class="btn" id="cit-export-pdf">PDF</button><button class="btn primary" id="cit-add">${A.svg('plus', 15)} ${esc(t('citAdd'))}</button></div></div>
      ${list.length ? `<div id="cit-list">${list.map(card).join('')}</div>` : `<div class="empty">${esc(t('citEmpty'))}</div>`}</div>`);
    const openAdd = async () => {
      const res = await A.promptModal({ title: t('citAdd'), okLabel: t('save'), fields: [
        { name: 'quote', label: t('citQuote'), type: 'textarea', value: '' },
        { name: 'author', label: t('citAuthor'), value: '' },
        { name: 'year', label: t('citYear'), value: String(new Date().getFullYear()) },
        { name: 'title', label: t('citSource'), value: '' },
        { name: 'url', label: t('citUrl'), value: '' },
      ]});
      if (!res || !String(res.quote || '').trim()) return;
      const r = await A.invoke('citations:add', { quote: res.quote, author: res.author, year: res.year, title: res.title, url: res.url });
      if (r && r.list) { A.state.citations = r.list; A.toast(t('citAdded'), 'ok'); renderCitations(el, tab); }
    };
    const addBtn = root.querySelector('#cit-add'); if (addBtn) addBtn.addEventListener('click', openAdd);
    const citExport = async (kind) => {
      if (!list.length) { A.toast(Lp('Цитат пока нет', 'No citations yet')); return; }
      const esc2 = A.esc;
      const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc2(t('titleCitations'))}</title><style>body{font-family:Georgia,serif;line-height:1.55;max-width:820px;margin:24px auto;padding:0 18px;color:#222}blockquote{margin:14px 0;padding:10px 14px;border-left:3px solid #8b5cf6;background:#f7f5ff}.meta{color:#666;font-size:12px}</style></head><body><h1>${esc2(t('titleCitations'))}</h1>${list.map((c) => `<blockquote>«${esc2(c.quote)}»</blockquote><div class="meta">${esc2([c.author, c.title, c.year].filter(Boolean).join(' · '))}${c.url ? ' · ' + esc2(c.url) : ''}</div>`).join('')}</body></html>`;
      if (kind === 'pdf') { const r = await A.invoke('notes:exportPdf', { title: 'qsdec-citations', html }); if (r && r.ok) A.toast(Lp('PDF сохранён: ', 'PDF saved: ') + r.path, 'ok'); else if (!r || !r.canceled) A.toast(Lp('Не удалось сохранить PDF', 'PDF export failed'), 'error'); }
      else { const r = await A.invoke('app:saveTextFile', { defaultName: 'qsdec-citations.doc', content: html, filters: [{ name: 'Word', extensions: ['doc'] }] }); if (r && r.ok) A.toast(Lp('Документ Word сохранён: ', 'Word document saved: ') + r.path, 'ok'); }
    };
    const cw = root.querySelector('#cit-export-word'); if (cw) cw.addEventListener('click', () => citExport('word'));
    const cp = root.querySelector('#cit-export-pdf'); if (cp) cp.addEventListener('click', () => citExport('pdf'));
    root.querySelectorAll('[data-cid]').forEach((cardEl) => {
      const c = list.find((x) => x.id === cardEl.dataset.cid); if (!c) return;
      cardEl.querySelectorAll('[data-cit-copy]').forEach((b) => b.addEventListener('click', async () => {
        const f = citationFormats(c, t); const txt = f[b.dataset.citCopy] || '';
        await A.copyText(txt);
        A.toast(t('citCopied'), 'ok');
      }));
      const openB = cardEl.querySelector('[data-cit-open]');
      if (openB) openB.addEventListener('click', () => A.openUrlNewTab(c.url));
      const delB = cardEl.querySelector('[data-cit-del]');
      if (delB) delB.addEventListener('click', async () => {
        const r = await A.invoke('citations:delete', { id: c.id });
        A.state.citations = Array.isArray(r) ? r : (A.state.citations || []).filter((x) => x.id !== c.id);
        A.toast(t('citDeleted'));
        renderCitations(el, tab);
      });
    });
  }
  window.QSDECPagesCitationsCompare = { renderSearchCompare, citationFormats, renderCitations };
})();
