'use strict';
/* QSDEC Browser 1.5.0 — информация о сайте, сводка страницы, перевод выделенного, экспорт знаний, карта вкладок, AI-лист (вынесено из extrafeatures.js). */
(function () {
  const PA = () => window.PA;
  const PF = window.PF = window.PF || {};
  const L = (ru, en) => { const A = PA(); return A && A.state && A.state.lang === 'en' ? en : ru; };
  const esc = (s) => PA().esc(s);
  const svg = (n, s) => PA().svg(n, s);
  const toast = (m, k, t) => { try { PA().toast(m, k || 'info', t || 3500); } catch {} };
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  function activeWebTab() { const A = PA(); return A.activeWebTab ? A.activeWebTab() : null; }
  function modalRoot() { return document.getElementById('modal-root'); }
  function hostOfUrl(u) { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } }
  PF.openSiteInfo = async () => {
    const A = PA();
    const tab = activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    const host = hostOfUrl(tab.url);
    const wcId = tab.wcId || (tab.webview.getWebContentsId && tab.webview.getWebContentsId());
    const info = await A.invoke('privacy:siteinfo', { wcId, host });
    let lsKeys = [];
    try { lsKeys = await tab.webview.executeJavaScript('(() => { try { return Object.keys(localStorage).slice(0, 40); } catch(e) { return []; } })()', true) || []; } catch {}
    const cookies = (info && info.cookies) || [];
    const trackers = (info && info.trackers) || [];
    const lsKeys2 = Array.isArray(lsKeys) ? lsKeys : [];
    let originNow = ''; try { originNow = new URL(tab.url).origin.toLowerCase(); } catch {}
    const v10priv = (A.state.settings.v10 && A.state.settings.v10.privacy) || {};
    const permsMap = (v10priv.permissions && v10priv.permissions[originNow]) || {};
    const permKeys = Object.keys(permsMap);
    const fpNow = v10priv.fpProfile || 'off';
    const root = modalRoot(); if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card dup-modal si-card">
      <div class="pa-head"><span class="modal-title">${esc(L('Что знает обо мне этот сайт', 'What this site knows about me'))} — ${esc(host)}</span><button class="icon-btn small" data-si="close">${svg('close', 16)}</button></div>
      <div class="si-sect">${esc(L('Разрешения сайта', 'Site permissions'))} (${permKeys.length})</div>
      <div class="si-list">${permKeys.length ? permKeys.map((p) => `<span class="chip">${esc(p + ': ' + (permsMap[p] ? L('разрешено', 'allowed') : L('запрещено', 'denied')))}</span>`).join('') : `<span class="small muted">${esc(L('Решений нет — действует политика по умолчанию', 'No decisions — default policy applies'))}</span>`}</div>
      <div class="si-sect">${esc(L('Профиль фингерпринтинга', 'Fingerprint profile'))}: ${esc(fpNow === 'off' ? L('выключен', 'off') : fpNow === 'strict' ? L('строгий', 'strict') : L('стандартный', 'standard'))}</div>
      <div class="si-sect">${esc(L('Трекеры и сторонние домены', 'Trackers and third-party domains'))} (${trackers.length})</div>
      <div class="si-list">${trackers.length ? trackers.slice(0, 40).map((d) => `<span class="chip">${esc(String(d))}</span>`).join('') : `<span class="small muted">${esc(L('Не обнаружено', 'None detected'))}</span>`}</div>
      <div class="si-sect">${esc(L('Куки', 'Cookies'))} (${cookies.length})</div>
      <div class="si-list">${cookies.length ? cookies.slice(0, 40).map((c) => `<span class="chip">${esc(String(c.domain) + ' · ' + String(c.name))}</span>`).join('') : `<span class="small muted">${esc(L('Нет', 'None'))}</span>`}</div>
      <div class="si-sect">${esc(L('Локальное хранилище', 'Local storage'))} (${lsKeys2.length})</div>
      <div class="si-list">${lsKeys2.length ? lsKeys2.slice(0, 30).map((k) => `<span class="chip">${esc(String(k))}</span>`).join('') : `<span class="small muted">${esc(L('Нет', 'None'))}</span>`}</div>
      <div class="modal-actions"><button class="btn danger" data-si="block">${esc(L('Заблокировать всё от этих доменов', 'Block everything from these domains'))}</button><button class="btn danger" data-si="clear">${esc(L('Удалить данные этого сайта', 'Delete this site data'))}</button><button class="btn" data-si="close2">${esc(L('Закрыть', 'Close'))}</button></div>
    </div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-si="close"]').addEventListener('click', close);
    root.querySelector('[data-si="close2"]').addEventListener('click', close);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    root.querySelector('[data-si="block"]').addEventListener('click', async () => {
      if (!trackers.length) { A.toast(L('Нет сторонних доменов для блокировки', 'No third-party domains to block')); return; }
      const cur = (A.state.settings.adblock && A.state.settings.adblock.customFilters) || '';
      const lines = cur.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      let added = 0;
      for (const d of trackers) { const rule = '||' + String(d).replace(/^www\./, '') + '^'; if (!lines.includes(rule)) { lines.push(rule); added++; } }
      await A.saveSettings({ adblock: { customFilters: lines.join('\n') } });
      A.toast(L('Заблокировано правил: ', 'Blocking rules added: ') + added, 'ok');
    });
    root.querySelector('[data-si="clear"]').addEventListener('click', async () => {
      const ok = await A.confirmModal({ title: L('Удалить данные сайта ' + host + '?', 'Delete data for ' + host + '?'), text: L('Будут удалены куки и локальные хранилища этого сайта.', 'Cookies and local storages of this site will be removed.'), okLabel: L('Удалить', 'Delete'), danger: true });
      if (!ok) return;
      const r = await A.invoke('privacy:clearSite', { host, wcId });
      A.toast((r && r.ok) ? (L('Удалено куки: ', 'Cookies removed: ') + (r.removed || 0)) : ((r && r.error) || L('Ошибка', 'Error')), (r && r.ok) ? 'ok' : 'error');
      if (r && r.ok && tab.webview) { try { tab.webview.reload(); } catch {} }
      close();
    });
  };

  PF.openPageSummary = async () => {
    const A = PA();
    const tab = activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    if (typeof A.ensureAiPageAccess === 'function' && !(await A.ensureAiPageAccess(tab.url || ''))) return;
    let d = null;
    try {
      d = await tab.webview.executeJavaScript(`(() => {
        const hs = Array.from(document.querySelectorAll('h1,h2,h3')).slice(0, 20).map((h, i) => { if (!h.id) h.id = 'qsdec-h-' + i; return { id: h.id, text: (h.innerText || '').trim().slice(0, 120) }; }).filter((x) => x.text);
        const pick = document.querySelector('article') || document.querySelector('main') || document.body;
        return { title: (document.title || '').trim(), url: location.href, text: ((pick && pick.innerText) || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 9000), headings: hs };
      })()`, true);
    } catch {}
    if (!d) { A.toast(L('Не удалось прочитать страницу', 'Could not read the page'), 'error'); return; }
    const root = modalRoot();
    if (root) root.innerHTML = `<div class="modal-backdrop"><div class="modal-card sum-card"><div class="pa-head"><span class="modal-title">${esc(L('Кратко о странице', 'Page summary'))}</span><button class="icon-btn small" data-sum="close">${svg('close', 16)}</button></div><div class="sum-body small muted">${esc(L('ИИ готовит выжимку…', 'AI is preparing the summary…'))}</div></div></div>`;
    const close = () => { if (root) root.innerHTML = ''; };
    if (root) { root.querySelector('[data-sum="close"]').addEventListener('click', close); root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); }); }
    const toc = (d.headings || []).map((h) => '- [' + h.text + '](#' + h.id + ')').join('\n');
    const prompt = L('Кратко перескажи страницу (5–8 пунктов), затем оглавление. Используй эти заголовки и якоря:\n', 'Summarize the page briefly (5–8 bullet points), then a table of contents. Use these headings and anchors:\n') + (toc || '(no headings)') + '\n\n' + L('Заголовок: ', 'Title: ') + (d.title || '') + '\n' + L('Текст:\n', 'Text:\n') + d.text;
    const r = await PF.aiComplete(prompt);
    if (!root) return;
    const body = root.querySelector('.sum-body'); if (!body) return;
    if (!r || !r.ok) { body.innerHTML = `<div class="sum-err">${esc((r && r.error) || L('Ошибка ИИ', 'AI error'))}</div>`; return; }
    const tocHtml = (d.headings || []).length ? `<div class="sum-toc">${(d.headings || []).map((h) => `<button class="btn small-btn" data-anchor="${esc(h.id)}">${esc(h.text)}</button>`).join('')}</div>` : '';
    body.innerHTML = `${tocHtml}<div class="sum-text">${esc(r.content || '')}</div>`;
    body.querySelectorAll('[data-anchor]').forEach((b) => b.addEventListener('click', async () => {
      try { await tab.webview.executeJavaScript(`(() => { const el = document.getElementById(${JSON.stringify(b.dataset.anchor)}); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); })()`, true); } catch {}
    }));
  };

  PF.localTranslateSelection = async () => {
    const A = PA();
    const tab = activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    let sel = '';
    try { sel = String(await tab.webview.executeJavaScript('String(window.getSelection ? window.getSelection().toString() : "")', true) || '').trim(); } catch {}
    if (!sel) { A.toast(L('Выделите текст на странице', 'Select some text on the page')); return; }
    const root = modalRoot();
    if (root) root.innerHTML = `<div class="modal-backdrop"><div class="modal-card sum-card"><div class="pa-head"><span class="modal-title">${esc(L('Перевод выделенного (локальная модель)', 'Selection translation (local model)'))}</span><button class="icon-btn small" data-tr="close">${svg('close', 16)}</button></div><div class="sum-text small muted" data-tr="src">${esc(sel.slice(0, 2000))}</div><div class="sum-body" data-tr="out">${esc(L('Перевод…', 'Translating…'))}</div></div></div>`;
    const close = () => { if (root) root.innerHTML = ''; };
    if (root) { root.querySelector('[data-tr="close"]').addEventListener('click', close); root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); }); }
    const r = await PF.aiComplete(L('Переведи следующий текст на русский язык, если он не на русском; если на русском — переведи на английский. Выведи только перевод без пояснений:\n\n', 'Translate the following text into English if it is not English; if English, translate to Russian. Output only the translation:\n\n') + sel.slice(0, 4000));
    if (!root) return;
    const out = root.querySelector('[data-tr="out"]'); if (!out) return;
    out.innerHTML = (r && r.ok) ? `<div class="sum-text">${esc(r.content || '')}</div>` : `<div class="sum-err">${esc((r && r.error) || L('Ошибка ИИ', 'AI error'))}</div>`;
  };

  PF.openKnowledgeExport = () => {
    const A = PA();
    const root = modalRoot(); if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card sum-card"><div class="pa-head"><span class="modal-title">${esc(L('Экспорт знаний', 'Knowledge export'))}</span><button class="icon-btn small" data-ke="close">${svg('close', 16)}</button></div>
      <div class="set-hint">${esc(L('Подборка закладок, заметок и ИИ-диалогов по теме в один документ (Markdown или EPUB) с оглавлением. Пустое поле — всё сразу.', 'Bookmarks, notes and AI chats on the topic into one document (Markdown or EPUB) with a table of contents. Empty field — everything.'))}</div>
      <input class="input" data-ke="q" placeholder="${esc(L('Тема или слово для фильтра', 'Topic or keyword filter'))}">
      <div class="modal-actions"><button class="btn primary" data-ke="md">${esc(L('Markdown', 'Markdown'))}</button><button class="btn" data-ke="epub">${esc(L('EPUB', 'EPUB'))}</button><button class="btn" data-ke="close2">${esc(L('Закрыть', 'Close'))}</button></div></div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-ke="close"]').addEventListener('click', close);
    root.querySelector('[data-ke="close2"]').addEventListener('click', close);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    const collect = (q) => {
      const qq = String(q || '').trim().toLowerCase();
      const hit = (...parts) => !qq || parts.join(' ').toLowerCase().includes(qq);
      const bms = (A.state.bookmarks || []).filter((b) => hit(b.title || '', b.url || '', (b.tags || []).join(' ')));
      const nts = (A.state.notes || []).filter((n) => hit(n.title || '', n.body || '', n.host || ''));
      const msgs = (window.PF.getAiMessages ? window.PF.getAiMessages() : []).filter((m) => hit(m.content || ''));
      const sections = [];
      if (bms.length) sections.push({ heading: L('Закладки', 'Bookmarks'), content: bms.map((b) => '- ' + (b.title || b.url) + ' — ' + b.url + ((b.tags || []).length ? '  [' + (b.tags || []).join(', ') + ']' : '')).join('\n') });
      if (nts.length) sections.push({ heading: L('Заметки', 'Notes'), content: nts.map((n) => '## ' + (n.title || L('Без названия', 'Untitled')) + '\n\n' + (n.body || '')).join('\n\n') });
      if (msgs.length) sections.push({ heading: L('ИИ-диалоги', 'AI chats'), content: msgs.map((m) => (m.role === 'user' ? '**Вы:** ' : '**ИИ:** ') + (m.content || '')).join('\n\n') });
      return sections;
    };
    const exportMd = async () => {
      const sections = collect(root.querySelector('[data-ke="q"]').value);
      if (!sections.length) { A.toast(L('Ничего не найдено по фильтру', 'Nothing found for the filter')); return; }
      const title = L('База знаний QSDEC', 'QSDEC Knowledge');
      let md = '# ' + title + '\n\n## ' + L('Оглавление', 'Contents') + '\n';
      sections.forEach((s, i) => { md += '- [' + s.heading + '](#s' + i + ')\n'; });
      sections.forEach((s, i) => { md += '\n\n<a id="s' + i + '"></a>\n## ' + s.heading + '\n\n' + s.content; });
      const r = await A.invoke('app:saveTextFile', { defaultName: 'qsdec-knowledge.md', content: md, filters: [{ name: 'Markdown', extensions: ['md'] }] });
      if (r && r.ok) { A.toast(L('Markdown сохранён', 'Markdown saved'), 'ok'); close(); }
      else if (r && !r.canceled) A.toast((r && r.error) || '—', 'error');
    };
    const exportEpub = async () => {
      const sections = collect(root.querySelector('[data-ke="q"]').value);
      if (!sections.length) { A.toast(L('Ничего не найдено по фильтру', 'Nothing found for the filter')); return; }
      const r = await A.invoke('export:epubMulti', { title: L('База знаний QSDEC', 'QSDEC Knowledge'), sections });
      if (r && r.ok) { A.toast(L('EPUB сохранён: ', 'EPUB saved: ') + r.path, 'ok'); close(); }
      else if (r && !r.canceled) A.toast((r && r.error) || '—', 'error');
    };
    root.querySelector('[data-ke="md"]').addEventListener('click', exportMd);
    root.querySelector('[data-ke="epub"]').addEventListener('click', exportEpub);
  };

  PF.openTabMap = async () => {
    const A = PA();
    const root = modalRoot(); if (!root) return;
    const tabs = (A.state.tabs || []).slice();
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card tm-card"><div class="pa-head"><span class="modal-title">${esc(L('Карта вкладок', 'Tab map'))}</span><button class="icon-btn small" data-tm="close">${svg('close', 16)}</button></div><input class="input" data-tm="q" placeholder="${esc(L('Поиск по названию или домену…', 'Search by title or domain…'))}"><div class="tm-grid" data-tm="grid"></div></div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-tm="close"]').addEventListener('click', close);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) close(); });
    const grid = root.querySelector('[data-tm="grid"]');
    const thumbs = new Map();
    for (const t of tabs) {
      let img = '';
      try { if (t.webview && t.webview.capturePage) { const ni = await t.webview.capturePage(); img = ni && ni.toDataURL ? ni.toDataURL() : ''; } } catch {}
      thumbs.set(t.id, img);
    }
    const paint = () => {
      const q = (root.querySelector('[data-tm="q"]').value || '').trim().toLowerCase();
      const list = tabs.filter((t) => !q || (t.title || '').toLowerCase().includes(q) || String(t.url || '').toLowerCase().includes(q));
      grid.innerHTML = list.map((t) => `<button class="tm-item${t.id === A.state.activeId ? ' active' : ''}" data-id="${esc(t.id)}">${thumbs.get(t.id) ? `<img src="${thumbs.get(t.id)}" alt="">` : `<span class="tm-ph">${esc(hostOfUrl(t.url) || 'qsdec')}</span>`}<span class="tm-title">${esc(t.title || t.url || '—')}</span><span class="tm-url">${esc(hostOfUrl(t.url) || t.url || '')}</span></button>`).join('') || `<div class="empty">${esc(L('Нет вкладок', 'No tabs'))}</div>`;
      grid.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => { close(); if (A.selectTab) A.selectTab(b.dataset.id); }));
    };
    root.querySelector('[data-tm="q"]').addEventListener('input', paint);
    paint();
  };

  PF.openAiSheet = () => {
    const A = PA();
    let sheet = document.getElementById('ai-bottom-sheet');
    if (sheet) { sheet.remove(); return; }
    sheet = document.createElement('div');
    sheet.id = 'ai-bottom-sheet';
    sheet.className = 'ai-sheet';
    sheet.innerHTML = `<div class="ai-sheet-head"><span class="ai-sheet-title">${esc(L('Спросите ИИ о странице', 'Ask AI about the page'))}</span><span class="ai-sheet-model"></span><button class="icon-btn small" data-sh="close">${svg('close', 15)}</button></div>
      <div class="ai-sheet-ctx">${[['url', 'URL'], ['title', L('Заголовок', 'Title')], ['selection', L('Выделенный текст', 'Selected text')]].map(([k, l]) => `<label><input type="checkbox" data-sh-ctx="${k}" checked disabled> ${esc(l)}</label>`).join('')}<span class="ai-sheet-plaque" data-sh-plaque></span></div>
      <div class="ai-sheet-answers" data-sh-quick><button class="ai-chip" data-sh-q="sum">${esc(L('Кратко о странице', 'Summarize'))}</button><button class="ai-chip" data-sh-q="points">${esc(L('Ключевые мысли', 'Key points'))}</button><button class="ai-chip" data-sh-q="simple">${esc(L('Объясни проще', 'Explain simply'))}</button></div>
      <div class="ai-sheet-out" data-sh-out></div>
      <div class="ai-sheet-input"><input class="input" data-sh-input placeholder="${esc(L('Свой ответ или вопрос…', 'Your own answer or question…'))}"><button class="btn primary" data-sh-send>${esc(L('Спросить', 'Ask'))}</button><button class="btn small-btn" data-sh-mini title="${esc(L('Свернуть в мини-плеер', 'Collapse to mini-player'))}">${svg('compress', 14)}</button></div>`;
    document.body.appendChild(sheet);
    const ctx = { url: '', title: '', selection: '', useUrl: true, useTitle: true, useSelection: false };
    const updatePlaque = () => {
      const parts = [];
      if (ctx.useUrl && ctx.url) parts.push('URL: ' + ctx.url);
      if (ctx.useTitle && ctx.title) parts.push(L('Заголовок', 'Title') + ': ' + ctx.title);
      if (ctx.useSelection && ctx.selection) parts.push(L('Выделено', 'Selected') + ': ' + ctx.selection.slice(0, 80));
      const el = sheet.querySelector('[data-sh-plaque]');
      if (el) el.textContent = parts.length ? L('Отправляется: ', 'Sending: ') + parts.join(' · ') : L('Без контекста страницы', 'No page context');
    };
    (async () => {
      const tab = activeWebTab();
      if (tab && tab.webview) {
        ctx.url = tab.url || ''; ctx.title = tab.title || '';
        try { const sel = String(await tab.webview.executeJavaScript('String(window.getSelection ? window.getSelection().toString() : "")', true) || '').trim(); ctx.selection = sel.slice(0, 2000); if (sel) ctx.useSelection = true; } catch {}
      }
      sheet.querySelectorAll('[data-sh-ctx]').forEach((cb) => {
        const k = cb.dataset.shCtx;
        cb.disabled = k === 'selection' && !ctx.selection;
        cb.checked = k === 'selection' ? ctx.useSelection : true;
        cb.addEventListener('change', () => { ctx['use' + k.charAt(0).toUpperCase() + k.slice(1)] = cb.checked; updatePlaque(); });
      });
      try {
        const st = await A.invoke('localai:status');
        const models = (st && st.ok && st.models) ? st.models.map((m) => m.name) : [];
        const cur = (A.state.settings.localai && A.state.settings.localai.model) || '';
        const ms = sheet.querySelector('.ai-sheet-model');
        ms.innerHTML = models.length ? `<select class="select" data-sh-model>${models.map((m) => `<option value="${esc(m)}"${m === cur ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select>` : `<span class="small muted">${esc(L('модель не выбрана', 'no model'))}</span>`;
        const sel = sheet.querySelector('[data-sh-model]');
        if (sel) sel.addEventListener('change', async () => { await A.saveSettings({ localai: { model: sel.value } }); });
      } catch {}
      updatePlaque();
    })();
    const out = sheet.querySelector('[data-sh-out]');
    const ask = async (text) => {
      const q = String(text || '').trim();
      if (!q) return;
      if (window.PA && typeof window.PA.ensureAiPageAccess === 'function' && (ctx.url || ctx.title)) {
        const ok = await window.PA.ensureAiPageAccess(ctx.url || '');
        if (!ok) return;
      }
      out.innerHTML = `<div class="small muted">${esc(L('Думаю…', 'Thinking…'))}</div>`;
      if (PF.setAiPageContext) PF.setAiPageContext(ctx);
      if (PF.sendAiQuestion) {
        await PF.sendAiQuestion(q, 'mini');
        const msgs = PF.getAiMessages ? PF.getAiMessages() : [];
        const last = msgs.length ? msgs[msgs.length - 1] : null;
        out.innerHTML = last ? `<div class="ai-msg ai-msg-bot"><div class="ai-msg-body">${esc(last.content || '')}</div></div>` : '';
      }
    };
    sheet.querySelector('[data-sh="close"]').addEventListener('click', () => sheet.remove());
    sheet.querySelector('[data-sh-mini]').addEventListener('click', () => { sheet.remove(); if (PF.toggleAiMini) PF.toggleAiMini(true); });
    sheet.querySelector('[data-sh-send]').addEventListener('click', () => { const inp = sheet.querySelector('[data-sh-input]'); const v = inp.value; inp.value = ''; ask(v); });
    sheet.querySelector('[data-sh-input]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = e.currentTarget.value; e.currentTarget.value = ''; ask(v); } });
    sheet.querySelectorAll('[data-sh-q]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.shQ;
      ask(k === 'sum' ? L('Кратко перескажи эту страницу и выдели главное.', 'Briefly summarize this page and highlight the key points.') : k === 'points' ? L('Выдели ключевые мысли и факты со страницы.', 'List the key points and facts from this page.') : L('Объясни содержание страницы простыми словами.', 'Explain the page content in simple terms.'));
    }));
  };
})();
