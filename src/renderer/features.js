/* QSDEC Browser — модули 0.2.0: читалка, перевод, скриншоты, медиа, пароли, новые разделы сайдбара */
'use strict';
(function () {
  const PA = () => window.PA;
  const L = (ru, en) => (window.PA && window.PA.state && window.PA.state.lang === 'en' ? en : ru);
  if (window.QSDECI18n) {
    Object.assign(window.QSDECI18n.ru, {
      titlePasswords: 'Пароли',
      hkEngineSwitch: 'Сменить поисковик', hkScreenshot: 'Скриншот страницы',
      hkMediaPlay: 'Медиа: плей/пауза', hkMediaNext: 'Медиа: следующий', hkMediaPrev: 'Медиа: предыдущий',
      hkQuickLinkN: 'Быстрая ссылка',
    });
    Object.assign(window.QSDECI18n.en, {
      titlePasswords: 'Passwords',
      hkEngineSwitch: 'Switch search engine', hkScreenshot: 'Page screenshot',
      hkMediaPlay: 'Media: play/pause', hkMediaNext: 'Media: next', hkMediaPrev: 'Media: previous',
      hkQuickLinkN: 'Quick link',
    });
  }
  const PF = {};

  PF.openReaderMode = async () => {
    const A = PA(); const tab = A.activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    let data = null;
    try {
      data = await tab.webview.executeJavaScript("(() => { const c = document.body.cloneNode(true); c.querySelectorAll('script,style,nav,header,footer,aside,iframe,noscript,svg,video,audio,form').forEach((e) => e.remove()); const root = c.querySelector('article') || c.querySelector('main') || c; const text = (root.innerText || c.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 50000); return { title: document.title || location.hostname, text }; })()", true);
    } catch {}
    if (!data || !data.text) { A.toast(L('Не удалось выделить текст статьи', 'Could not extract the article')); return; }
    const url = tab.url; const host = A.hostOf(url);
    const rc = () => Object.assign({ readerFont: 18, readerWidth: 760, readerTheme: 'dark', ttsClick: true }, (A.state.settings.v10 && A.state.settings.v10.accessibility) || {});
    const applyReaderCfg = () => {
      const c = rc();
      ov.style.setProperty('--reader-font', Number(c.readerFont) + 'px');
      ov.style.setProperty('--reader-w', Number(c.readerWidth) + 'px');
      ov.dataset.readerTheme = c.readerTheme || 'dark';
      const thBtn = ov.querySelector('[data-r="theme"]'); if (thBtn) thBtn.textContent = L('Тема: ', 'Theme: ') + ({ dark: L('тёмная', 'dark'), sepia: L('сепия', 'sepia'), light: L('светлая', 'light') }[c.readerTheme] || 'dark');
    };
    const ov = document.createElement('div'); ov.id = 'reader-overlay'; ov.className = 'reader-overlay';
    ov.innerHTML = `<div class="reader-card"><div class="reader-head"><div><div class="reader-title">${A.esc(data.title)}</div><div class="small muted">${A.esc(url)}</div></div><div class="reader-actions"><button class="btn small-btn" data-r="fs-">A−</button><button class="btn small-btn" data-r="fs+">A+</button><button class="btn small-btn" data-r="width">↔</button><button class="btn small-btn" data-r="theme">${A.esc(L('Тема', 'Theme'))}</button><button class="btn" data-r="speak">${A.esc(L('Читать вслух', 'Read aloud'))}</button><button class="btn" data-r="focus">${A.esc(L('Фокус', 'Focus'))}</button><button class="btn" data-r="notes">${A.esc(L('В заметки', 'Save to notes'))}</button><button class="btn" data-r="pdf">PDF</button><button class="btn" data-r="close">${A.esc(L('Закрыть', 'Close'))}</button></div></div><div class="reader-text">${data.text.split(/\n{2,}/).map((p) => `<p>${A.esc(p)}</p>`).join('')}</div></div>`;
    document.body.appendChild(ov);
    applyReaderCfg();
    const paras = Array.from(ov.querySelectorAll('.reader-text p'));
    let readerSpeaking = false;
    const setSpeakLabel = (txt) => { const sb = ov.querySelector('[data-r="speak"]'); if (sb) sb.textContent = txt; };
    const stopSpeak = () => {
      try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch {}
      readerSpeaking = false; paras.forEach((p) => p.classList.remove('reading'));
      setSpeakLabel(L('Читать вслух', 'Read aloud'));
    };
    const speakFrom = (idx) => {
      if (!('speechSynthesis' in window)) { A.toast(L('Озвучка недоступна', 'Speech synthesis unavailable'), 'error'); return; }
      stopSpeak();
      const start = Math.max(0, Math.min(paras.length - 1, idx || 0));
      const text = paras.slice(start).map((p) => p.textContent || '').join(' ').replace(/\s+/g, ' ').trim().slice(0, 12000);
      if (!text) return;
      try {
        const c = rc(); const acc = A.state.settings.accessibility || {};
        const u = new SpeechSynthesisUtterance(text);
        u.lang = A.state.lang === 'en' ? 'en-US' : 'ru-RU';
        u.rate = Math.min(2, Math.max(0.5, Number(acc.ttsRate) || 1));
        if (acc.ttsVoice) { try { const vv = (window.speechSynthesis.getVoices() || []).find((v) => v.name === acc.ttsVoice); if (vv) u.voice = vv; } catch {} }
        u.onend = () => stopSpeak(); u.onerror = () => stopSpeak();
        readerSpeaking = true; setSpeakLabel(L('Остановить', 'Stop'));
        if (paras[start]) { paras[start].classList.add('reading'); try { paras[start].scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch {} }
        window.speechSynthesis.speak(u);
      } catch { readerSpeaking = false; }
    };
    const close = () => { stopSpeak(); ov.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', async (e) => {
      if (e.target === ov) { close(); return; }
      const b = e.target.closest('[data-r]');
      if (!b) {
        const pEl = e.target.closest('.reader-text p');
        if (pEl && rc().ttsClick !== false) speakFrom(paras.indexOf(pEl));
        return;
      }
      if (b.dataset.r === 'close') { close(); return; }
      if (b.dataset.r === 'fs-' || b.dataset.r === 'fs+' || b.dataset.r === 'width' || b.dataset.r === 'theme') {
        const c = rc(); let patch = null;
        if (b.dataset.r === 'fs-') patch = { readerFont: Math.max(14, Number(c.readerFont) - 2) };
        else if (b.dataset.r === 'fs+') patch = { readerFont: Math.min(30, Number(c.readerFont) + 2) };
        else if (b.dataset.r === 'width') { const ws = [640, 760, 900, 1040]; const ni = (ws.indexOf(Number(c.readerWidth)) + 1) % ws.length; patch = { readerWidth: ws[ni] }; }
        else { const ths = ['dark', 'sepia', 'light']; const ni = (ths.indexOf(c.readerTheme) + 1) % ths.length; patch = { readerTheme: ths[ni] }; }
        try { await A.saveSettings({ v10: { accessibility: patch } }); } catch {}
        applyReaderCfg(); return;
      }
      if (b.dataset.r === 'speak') {
        if (readerSpeaking) { stopSpeak(); return; }
        speakFrom(0);
        return;
      }
      if (b.dataset.r === 'focus') {
        const on = ov.classList.toggle('reader-focus');
        b.textContent = on ? L('Обычный вид', 'Normal view') : L('Фокус', 'Focus');
        return;
      }
      if (b.dataset.r === 'notes') {
        const note = { id: A.uid(), title: data.title || host, body: data.text, host, url, createdAt: Date.now(), updatedAt: Date.now() };
        const saved = await A.noteSaveNow(note);
        if (saved) { A.toast(L('Статья сохранена в заметки', 'Saved to notes'), 'ok'); A.refreshInternalRoute('notes'); A.refreshSidebar(); }
        else A.toast(L('Ошибка сохранения', 'Save failed'), 'error');
        return;
      }
      if (b.dataset.r === 'pdf') {
        b.disabled = true;
        const r = await A.invoke('reader:pdf', { title: data.title, url, text: data.text });
        b.disabled = false;
        if (r && r.ok) A.toast(L('PDF сохранён: ', 'PDF saved: ') + r.path, 'ok');
        else if (!r || !r.canceled) A.toast(L('Не удалось сохранить PDF', 'PDF export failed'), 'error');
      }
    });
  };

  PF.translatePage = async () => {
    const A = PA(); const tab = A.activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    const target = A.state.lang === 'en' ? 'en' : 'ru';
    try {
      const ex = await tab.webview.executeJavaScript("(() => { if (window.__qsdecTrDone) return { done: true }; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const arr = []; let n, total = 0; while ((n = w.nextNode()) && arr.length < 160) { const p = n.parentElement; if (!p) continue; if (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|SVG)$/.test(p.tagName)) continue; const raw = n.nodeValue || ''; const text = raw.trim(); if (text.length < 2) continue; if (total + text.length > 15000) break; const lead = (raw.match(/^\\s*/) || [''])[0]; const trail = (raw.match(/\\s*$/) || [''])[0]; arr.push({ node: n, lead, trail, text }); total += text.length; } window.__qsdecTrNodes = arr; return { done: false, texts: arr.map((x) => x.text) }; })()", true);
      if (ex.done) { A.toast(L('Страница уже переведена', 'Page already translated')); return; }
      if (!ex.texts.length) { A.toast(L('На странице нет текста', 'No text found')); return; }
      A.toast(L('Перевод страницы…', 'Translating…'));
      const tr = await A.invoke('translate:texts', { texts: ex.texts, target });
      const applied = await tab.webview.executeJavaScript(`(() => { const arr = window.__qsdecTrNodes || []; const vals = ${JSON.stringify(tr)}; let c = 0; arr.forEach((it, i) => { if (it.node && it.node.isConnected && typeof vals[i] === 'string') { it.node.nodeValue = it.lead + vals[i] + it.trail; c++; } }); window.__qsdecTrDone = true; return c; })()`, true);
      A.toast(L('Переведено фрагментов: ', 'Translated fragments: ') + applied, 'ok');
    } catch (e) { A.toast(L('Ошибка перевода', 'Translation failed'), 'error'); }
  };

  const OFFLINE_KEY = 'qsdec_offline_pages';
  const SCRIPTS_KEY = 'qsdec_user_scripts';
  function readLocalList(key) { try { const a = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
  function writeLocalList(key, list) { try { localStorage.setItem(key, JSON.stringify(list)); } catch {} }
  function openResultPanel(title, bodyHtml) {
    const A = PA();
    const ov = document.createElement('div'); ov.className = 'reader-overlay';
    ov.innerHTML = `<div class="reader-card"><div class="reader-head"><div class="reader-title">${A.esc(title)}</div><div class="reader-actions"><button class="btn" data-rp="close">${A.esc(L('Закрыть', 'Close'))}</button></div></div><div class="reader-text">${bodyHtml}</div></div>`;
    document.body.appendChild(ov);
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-rp="close"]')) close(); });
    return { ov, close };
  }
  async function selectedText(tab) {
    try {
      return String(await tab.webview.executeJavaScript("(() => { const a = document.activeElement; let s = window.getSelection ? String(window.getSelection()) : ''; if (!s.trim() && a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) s = String(a.value || '').substring(a.selectionStart || 0, a.selectionEnd || 0); return s.trim(); })()", true) || '').trim();
    } catch { return ''; }
  }
  async function extractCurrent(tab) {
    try {
      return await tab.webview.executeJavaScript("(() => { const c = document.body.cloneNode(true); c.querySelectorAll('script,style,nav,header,footer,aside,iframe,noscript,svg,video,audio,form').forEach((e) => e.remove()); const root = c.querySelector('article') || c.querySelector('main') || c; const text = (root.innerText || c.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 80000); return { title: document.title || location.hostname, text }; })()", true);
    } catch { return null; }
  }
  function showReaderArticle(p) {
    const A = PA();
    const body = String(p.text || '').split(/\n{2,}/).map((x) => `<p>${A.esc(x)}</p>`).join('');
    openResultPanel(p.title || 'Статья', `<div class="small muted" style="margin-bottom:12px;word-break:break-all">${A.esc(p.url || '')}</div>${body}`);
  }

  PF.translateSelection = async () => {
    const A = PA(); const tab = A.activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    const sel = await selectedText(tab);
    if (!sel) { A.toast(L('Выделите текст на странице', 'Select text on the page')); return; }
    const target = /[А-Яа-яЁё]/.test(sel) ? 'en' : 'ru';
    try {
      const tr = await A.invoke('translate:texts', { texts: [sel], target });
      const out = (tr && tr[0]) || '';
      openResultPanel(L('Перевод', 'Translation'), `<p>${A.esc(out)}</p><p class="small muted">${A.esc(sel)}</p>`);
    } catch (e) { A.toast(L('Ошибка перевода', 'Translation failed'), 'error'); }
  };

  PF.dictionaryLookup = async () => {
    const A = PA(); const tab = A.activeWebTab();
    let word = tab && tab.webview ? await selectedText(tab) : '';
    if (!word) {
      const r = await A.promptModal({ title: L('Словарь', 'Dictionary'), okLabel: L('Перевести', 'Translate'), fields: [{ name: 'word', label: L('Слово или фраза', 'Word or phrase'), value: '' }] });
      if (!r || !String(r.word || '').trim()) return;
      word = String(r.word).trim();
    }
    const target = /[А-Яа-яЁё]/.test(word) ? 'en' : 'ru';
    try {
      const tr = await A.invoke('translate:texts', { texts: [word], target });
      const out = (tr && tr[0]) || '';
      openResultPanel(L('Словарь', 'Dictionary'), `<p><b>${A.esc(word)}</b> — ${A.esc(out)}</p>`);
    } catch (e) { A.toast(L('Ошибка перевода', 'Translation failed'), 'error'); }
  };

  PF.speakPage = async () => {
    const A = PA(); const tab = A.activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    let text = '';
    try { text = String(await tab.webview.executeJavaScript("(document.body && document.body.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 12000)", true) || ''); } catch {}
    if (!text) { A.toast(L('На странице нет текста', 'No text found')); return; }
    if (!('speechSynthesis' in window)) { A.toast(L('Синтез речи недоступен', 'Speech synthesis is unavailable'), 'error'); return; }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = A.state.lang === 'en' ? 'en-US' : 'ru-RU';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
      A.toast(L('Озвучиваю страницу…', 'Reading aloud…'), 'ok');
    } catch { A.toast(L('Не удалось запустить озвучку', 'Speech failed'), 'error'); }
  };

  PF.startVoiceSearch = async () => {
    const A = PA();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { A.toast(L('Голосовой поиск недоступен в этой системе', 'Voice search is unavailable on this system'), 'error'); return; }
    try {
      const rec = new SR();
      rec.lang = A.state.lang === 'en' ? 'en-US' : 'ru-RU';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const q = String(e.results && e.results[0] && e.results[0][0] ? e.results[0][0].transcript : '').trim();
        if (!q) return;
        const eng = String((A.state.settings.search && A.state.settings.search.engine) || 'yandex').toLowerCase();
        const base = eng === 'google' ? 'https://www.google.com/search?q=' : eng === 'bing' ? 'https://www.bing.com/search?q=' : eng === 'duckduckgo' ? 'https://duckduckgo.com/?q=' : 'https://ya.ru/search/?text=';
        A.openUrlNewTab(base + encodeURIComponent(q));
      };
      rec.onerror = () => A.toast(L('Не удалось распознать речь', 'Speech recognition failed'), 'error');
      rec.start();
      A.toast(L('Слушаю…', 'Listening…'));
    } catch { A.toast(L('Голосовой поиск недоступен', 'Voice search is unavailable'), 'error'); }
  };

  PF.saveCurrentOffline = async () => {
    const A = PA(); const tab = A.activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    const data = await extractCurrent(tab);
    if (!data || !data.text) { A.toast(L('Не удалось выделить текст статьи', 'Could not extract the article')); return; }
    const list = readLocalList(OFFLINE_KEY);
    list.unshift({ id: A.uid(), title: data.title || 'Статья', url: tab.url, text: data.text, time: Date.now() });
    writeLocalList(OFFLINE_KEY, list.slice(0, 50));
    A.toast(L('Страница сохранена офлайн', 'Saved offline'), 'ok');
  };

  PF.openOfflinePages = () => {
    const A = PA();
    const list = readLocalList(OFFLINE_KEY);
    const body = list.length ? list.map((p) => `<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid rgba(128,128,128,.18)"><div style="min-width:0"><b>${A.esc(p.title || 'Статья')}</b><div class="small muted" style="word-break:break-all">${A.esc(p.url || '')}</div></div><div style="display:flex;gap:6px;flex:none"><button class="btn small-btn" data-off-open="${A.esc(p.id)}">${A.esc(L('Открыть', 'Open'))}</button><button class="btn small-btn" data-off-del="${A.esc(p.id)}">${A.esc(L('Удалить', 'Delete'))}</button></div></div>`).join('') : `<p class="small muted">${A.esc(L('Офлайн-страниц пока нет. Откройте сайт и выберите «Сохранить страницу офлайн».', 'No offline pages yet.'))}</p>`;
    const panel = openResultPanel(L('Офлайн-страницы', 'Offline pages'), body);
    panel.ov.addEventListener('click', (e) => {
      const op = e.target.closest('[data-off-open]');
      if (op) { const p = list.find((x) => x.id === op.dataset.offOpen); if (p) { panel.close(); showReaderArticle(p); } return; }
      const del = e.target.closest('[data-off-del]');
      if (del) {
        writeLocalList(OFFLINE_KEY, list.filter((x) => x.id !== del.dataset.offDel));
        panel.close(); PF.openOfflinePages();
      }
    });
  };

  PF.openScriptsManager = () => {
    const A = PA();
    const list = readLocalList(SCRIPTS_KEY);
    const rows = list.length ? list.map((s) => `<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid rgba(128,128,128,.18)"><div style="min-width:0"><b>${A.esc(s.name || 'Скрипт')}</b><div class="small muted" style="word-break:break-all">${A.esc(s.pattern || 'Все сайты')}</div></div><button class="btn small-btn" data-sc-del="${A.esc(s.id)}">${A.esc(L('Удалить', 'Delete'))}</button></div>`).join('') : `<p class="small muted">${A.esc(L('Скриптов пока нет.', 'No scripts yet.'))}</p>`;
    const body = `<p class="small muted">${A.esc(L('Скрипты выполняются на страницах, адрес которых подходит под шаблон (домен или регулярное выражение).', 'Scripts run on pages whose URL matches the pattern (domain or regular expression).'))}</p><div style="margin-bottom:10px"><button class="btn primary" data-sc-add>${A.esc(L('Добавить скрипт', 'Add script'))}</button></div>${rows}`;
    const panel = openResultPanel(L('Пользовательские скрипты', 'User scripts'), body);
    panel.ov.addEventListener('click', async (e) => {
      if (e.target.closest('[data-sc-add]')) {
        const r = await A.promptModal({ title: L('Новый скрипт', 'New script'), okLabel: L('Добавить', 'Add'), fields: [
          { name: 'name', label: L('Название', 'Name'), value: '' },
          { name: 'pattern', label: L('Шаблон (домен или regex)', 'Pattern (domain or regex)'), value: '' },
          { name: 'code', label: L('JavaScript-код', 'JavaScript code'), type: 'textarea', value: '' },
        ] });
        if (r && String(r.code || '').trim()) {
          const cur = readLocalList(SCRIPTS_KEY);
          cur.push({ id: A.uid(), name: String(r.name || 'Скрипт'), pattern: String(r.pattern || '').trim(), code: String(r.code) });
          writeLocalList(SCRIPTS_KEY, cur);
          panel.close(); PF.openScriptsManager();
        }
        return;
      }
      const del = e.target.closest('[data-sc-del]');
      if (del) {
        writeLocalList(SCRIPTS_KEY, list.filter((x) => x.id !== del.dataset.scDel));
        panel.close(); PF.openScriptsManager();
      }
    });
  };

  PF.openScreenshotEditor = async () => {
    const A = PA(); const tab = A.activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    A.toast(L('Делаю скриншот…', 'Capturing…'));
    const cap = await A.invoke('screenshot:capture', { wcId: tab.wcId });
    if (!cap || !cap.ok || !cap.dataUrl) { A.toast((cap && cap.error) || L('Ошибка скриншота', 'Screenshot failed'), 'error'); return; }
    const img = new Image(); img.src = cap.dataUrl; await img.decode().catch(() => {});
    const ov = document.createElement('div'); ov.id = 'shot-overlay'; ov.className = 'shot-overlay';
    ov.innerHTML = `<div class="shot-card"><div class="shot-toolbar"><button class="btn small-btn active" data-s="brush">${A.esc(L('Кисть', 'Brush'))}</button><button class="btn small-btn" data-s="crop">${A.esc(L('Обрезать', 'Crop'))}</button><input type="color" id="shot-color" value="#ff3b30" title="${A.esc(L('Цвет', 'Color'))}"><input type="range" id="shot-size" min="2" max="24" value="4" title="${A.esc(L('Размер', 'Size'))}"><button class="btn small-btn" data-s="undo">${A.esc(L('Отменить', 'Undo'))}</button><span style="flex:1"></span><button class="btn" data-s="copy">${A.esc(L('Копировать', 'Copy'))}</button><button class="btn primary" data-s="save">${A.esc(L('Сохранить', 'Save'))}</button><button class="btn" data-s="close">${A.esc(L('Закрыть', 'Close'))}</button></div><div class="shot-stage"><canvas id="shot-canvas"></canvas></div></div>`;
    document.body.appendChild(ov);
    const canvas = ov.querySelector('#shot-canvas'); const ctx = canvas.getContext('2d');
    let tool = 'brush', drawing = false, history = [], cropStart = null, before = null, cropRect = null;
    const init = () => { canvas.width = img.naturalWidth || img.width; canvas.height = img.naturalHeight || img.height; ctx.drawImage(img, 0, 0); history = []; };
    init();
    const push = () => { try { history.push(canvas.toDataURL('image/png')); if (history.length > 10) history.shift(); } catch {} };
    const undo = () => { const snap = history.pop(); if (!snap) return; const im = new Image(); im.onload = () => { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(im, 0, 0); }; im.src = snap; };
    const pt = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const p = pt(e); try { canvas.setPointerCapture(e.pointerId); } catch {}
      if (tool === 'brush') { push(); drawing = true; const size = Number(ov.querySelector('#shot-size').value) || 4; ctx.strokeStyle = ctx.fillStyle = ov.querySelector('#shot-color').value; ctx.lineWidth = size; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.1, p.y); ctx.stroke(); canvas._last = p; }
      else { cropStart = p; cropRect = null; before = ctx.getImageData(0, 0, canvas.width, canvas.height); }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing && !cropStart) return; const p = pt(e);
      if (tool === 'brush' && drawing) { ctx.beginPath(); ctx.moveTo(canvas._last.x, canvas._last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); canvas._last = p; }
      else if (tool === 'crop' && cropStart && before) {
        ctx.putImageData(before, 0, 0);
        const x = Math.min(cropStart.x, p.x), y = Math.min(cropStart.y, p.y), w = Math.abs(p.x - cropStart.x), h = Math.abs(p.y - cropStart.y);
        cropRect = { x, y, w, h }; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
      }
    });
    const endDrag = () => {
      if (tool === 'brush') { drawing = false; return; }
      if (cropStart) {
        cropStart = null; const c = cropRect; cropRect = null;
        if (before) ctx.putImageData(before, 0, 0);
        if (c && c.w > 10 && c.h > 10) {
          const tmp = document.createElement('canvas'); tmp.width = Math.round(c.w); tmp.height = Math.round(c.h);
          tmp.getContext('2d').drawImage(canvas, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
          canvas.width = tmp.width; canvas.height = tmp.height; ctx.drawImage(tmp, 0, 0); push();
        }
        before = null;
      }
    };
    canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-s]'); if (!b) return; const act = b.dataset.s;
      if (act === 'brush' || act === 'crop') { tool = act; ov.querySelectorAll('[data-s="brush"],[data-s="crop"]').forEach((x) => x.classList.toggle('active', x === b)); }
      else if (act === 'undo') undo();
      else if (act === 'close') close();
      else if (act === 'copy') { const ok = await A.invoke('screenshot:copy', { dataUrl: canvas.toDataURL('image/png') }); A.toast(ok ? L('Скопировано', 'Copied') : L('Ошибка', 'Error'), ok ? 'ok' : 'error'); }
      else if (act === 'save') {
        const r = await A.invoke('screenshot:save', { dataUrl: canvas.toDataURL('image/png'), name: 'qsdec-shot-' + Date.now() + '.png' });
        if (r && r.ok) A.toast(L('Сохранено: ', 'Saved: ') + r.path, 'ok');
        else if (!r || !r.canceled) A.toast(L('Ошибка сохранения', 'Save failed'), 'error');
      }
    });
  };

  let mediaWcId = null;
  PF.tickMedia = async () => {
    const A = PA(); const bar = document.getElementById('mini-player'); if (!bar) return;
    const on = !!(A.state.settings && A.state.settings.media && A.state.settings.media.miniPlayer);
    if (!on) { bar.classList.add('hidden'); return; }
    const tabs = A.state.tabs || []; const tab = tabs.find((t) => t.webview && t.id === A.state.activeId) || tabs.find((t) => t.webview && t.audible) || null;
    if (!tab || !tab.webview) { bar.classList.add('hidden'); return; }
    let info = null;
    try {
      info = await tab.webview.executeJavaScript("(() => { const ms = navigator.mediaSession && navigator.mediaSession.metadata; const medias = Array.from(document.querySelectorAll('video,audio')).filter((m) => m.currentSrc || m.src); const m = medias.find((x) => !x.paused) || medias[medias.length - 1]; if (!m) return null; const playing = medias.some((x) => !x.paused); return { playing, title: (ms && ms.title) || m.title || document.title || '', artist: (ms && ms.artist) || '', artwork: (ms && ms.artwork && ms.artwork[0] && ms.artwork[0].src) || '' }; })()", true);
    } catch {}
    if (!info) { bar.classList.add('hidden'); return; }
    mediaWcId = tab.wcId; bar.classList.remove('hidden');
    bar.querySelector('.mp-title').textContent = info.title || tab.title || L('Медиа', 'Media');
    bar.querySelector('.mp-artist').textContent = info.artist || '';
    const cover = bar.querySelector('.mp-cover');
    if (info.artwork && /^https?:/i.test(info.artwork)) { cover.style.backgroundImage = `url("${info.artwork.replace(/"/g, '')}")`; cover.textContent = ''; } else { cover.style.backgroundImage = ''; cover.textContent = '♪'; }
    const tg = bar.querySelector('#mp-toggle'); if (tg) tg.innerHTML = A.svg(info.playing ? 'pause' : 'play', 16);
  };
  PF.mediaControl = async (action) => {
    const A = PA(); let wcId = mediaWcId;
    if (!wcId) { const t = A.activeWebTab(); if (t) wcId = t.wcId; }
    if (!wcId) return;
    await A.invoke('media:control', { wcId, action });
    setTimeout(() => PF.tickMedia(), 300);
  };

  const WMO = { 0: ['Ясно', 'Clear'], 1: ['Малооблачно', 'Mainly clear'], 2: ['Переменная облачность', 'Partly cloudy'], 3: ['Пасмурно', 'Overcast'], 45: ['Туман', 'Fog'], 48: ['Туман', 'Fog'], 51: ['Морось', 'Drizzle'], 53: ['Морось', 'Drizzle'], 55: ['Морось', 'Drizzle'], 61: ['Дождь', 'Rain'], 63: ['Дождь', 'Rain'], 65: ['Ливень', 'Heavy rain'], 71: ['Снег', 'Snow'], 73: ['Снег', 'Snow'], 75: ['Снегопад', 'Snow'], 80: ['Ливень', 'Showers'], 81: ['Ливень', 'Showers'], 82: ['Ливень', 'Showers'], 95: ['Гроза', 'Thunderstorm'], 96: ['Гроза', 'Thunderstorm'], 99: ['Гроза', 'Thunderstorm'] };

  const aiChat = {
    messages: [],
    chats: [],
    chatId: null,
    loading: false,
    pageContext: null,
    miniOpen: false,
    expanded: false,
    focusView: null,
  };

  let aiSaveTimer = null;
  const AI_CHATS_KEY = 'qsdec_ai_chats_v1';
  function aiPersistOn() {
    const A = PA();
    return !!(A && A.state && A.state.settings && A.state.settings.ai && A.state.settings.ai.persistHistory);
  }
  function aiChatsSaveLocal() { try { localStorage.setItem(AI_CHATS_KEY, JSON.stringify({ chats: aiChat.chats.slice(0, 20), current: aiChat.chatId || '' })); } catch {} }
  function aiChatsLoadLocal() { try { const j = JSON.parse(localStorage.getItem(AI_CHATS_KEY) || '{}'); return { chats: Array.isArray(j.chats) ? j.chats : [], current: j.current || '' }; } catch { return { chats: [], current: '' }; } }
  function aiStartChat(switchView) {
    const id = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const chat = { id, title: '', messages: [], updatedAt: Date.now() };
    aiChat.chats.unshift(chat);
    while (aiChat.chats.length > 20) aiChat.chats.pop();
    aiChat.chatId = id; aiChat.messages = chat.messages; aiChat.pageContext = null;
    aiChatsSaveLocal();
    if (switchView !== false) refreshAiViews();
    return chat;
  }
  function aiSwitchChat(id) {
    const chat = aiChat.chats.find((c) => c.id === id); if (!chat) return;
    aiChat.chatId = id; aiChat.messages = chat.messages; aiChat.pageContext = null;
    aiChatsSaveLocal(); refreshAiViews();
  }
  async function aiSaveChatsMain() { if (!aiPersistOn()) return; try { await PA().invoke('ai:chats:save', { chats: aiChat.chats.slice(0, 20) }); } catch {} }
  async function aiDeleteChat(id) {
    const i = aiChat.chats.findIndex((c) => c.id === id); if (i < 0) return;
    aiChat.chats.splice(i, 1);
    if (aiChat.chatId === id) { if (aiChat.chats.length) { aiChat.chatId = aiChat.chats[0].id; aiChat.messages = aiChat.chats[0].messages; } else aiStartChat(false); }
    aiChatsSaveLocal(); await aiSaveChatsMain(); refreshAiViews();
  }
  function aiMemorySummary() {
    const A = PA(); const st = A && A.state && A.state.settings; if (!st) return '';
    const v10 = st.v10 || {};
    if (v10.ai && v10.ai.memory === false) return '';
    const parts = [];
    const name = String(st.userName || '').trim(); if (name) parts.push('Имя пользователя: ' + name);
    parts.push('Язык: ' + (A.state.lang === 'en' ? 'English' : 'Русский'));
    parts.push('Тема: ' + ((st.theme && st.theme.mode) || 'dark'));
    try { const eng = A.engineName(A.getEngine()); if (eng) parts.push('Поисковик: ' + eng); } catch {}
    if (st.nsv && st.nsv.enabled) parts.push('Режим QSDEC NSV включён');
    if (st.energy && st.energy.enabled) parts.push('Энергосбережение включено (' + (st.energy.profile || 'balanced') + ')');
    if (st.adblock && st.adblock.enabled) parts.push('Блокировщик рекламы включён');
    return 'Настройки пользователя (помни о них): ' + parts.join('; ') + '.';
  }
  function persistAiChat() {
    const A = PA();
    const cur = aiChat.chats.find((c) => c.id === aiChat.chatId);
    if (cur) {
      cur.messages = aiChat.messages;
      cur.updatedAt = Date.now();
      if (!cur.title) { const u = aiChat.messages.find((m) => m.role === 'user'); if (u) cur.title = String(u.content || '').slice(0, 60); }
    }
    aiChatsSaveLocal();
    if (!aiPersistOn()) return;
    clearTimeout(aiSaveTimer);
    aiSaveTimer = setTimeout(() => {
      try {
        A.invoke('ai:history:save', { messages: aiChat.messages.filter((m) => !m.error).slice(-100) }).catch(() => {});
        A.invoke('ai:chats:save', { chats: aiChat.chats.slice(0, 20) }).catch(() => {});
      } catch {}
    }, 300);
  }
  PF.loadAiHistory = async () => {
    try {
      const A = PA();
      let loaded = [];
      if (aiPersistOn()) { try { const r = await A.invoke('ai:chats:load'); if (r && r.ok && Array.isArray(r.chats)) loaded = r.chats; } catch {} }
      if (!loaded.length) loaded = aiChatsLoadLocal().chats;
      aiChat.chats = (Array.isArray(loaded) ? loaded : []).filter((c) => c && Array.isArray(c.messages)).slice(0, 20).map((c) => ({
        id: String(c.id || ('c_' + Math.random().toString(36).slice(2, 8))), title: String(c.title || '').slice(0, 120),
        messages: c.messages.slice(-100), updatedAt: Number(c.updatedAt) || Date.now(),
      }));
      if (aiChat.chats.length) { aiChat.chatId = aiChat.chats[0].id; aiChat.messages = aiChat.chats[0].messages; } else aiStartChat(false);
      if (aiPersistOn() && !aiChat.messages.length) {
        const r = await A.invoke('ai:history:load');
        if (r && r.ok && Array.isArray(r.messages) && r.messages.length) {
          const cur = aiChat.chats.find((c) => c.id === aiChat.chatId);
          if (cur) cur.messages = r.messages.slice(-100);
          aiChat.messages = aiChat.chats.find((c) => c.id === aiChat.chatId).messages;
        }
      }
      refreshAiViews();
    } catch {}
  };
  PF.clearAiHistory = async () => {
    if (Array.isArray(aiChat.messages)) aiChat.messages.length = 0;
    persistAiChat();
    try { await PA().invoke('ai:history:clear'); } catch {}
    refreshAiViews();
  };
  PF.aiComplete = async (prompt, opts = {}) => {
    const A = PA();
    const model = (A.state.settings.localai && A.state.settings.localai.model) || '';
    if (!model) return { ok: false, error: L('Не выбрана модель ИИ. Укажите её в настройках → Инструменты.', 'No AI model selected. Choose one in Settings → Tools.') };
    try {
      const mem = aiMemorySummary();
      const sys = (opts.system || 'Ты — локальный ИИ-помощник внутри QSDEC Browser. Отвечай кратко и по делу.') + (mem ? ' ' + mem : '');
      const r = await A.invoke('localai:chat', { messages: [
        { role: 'system', content: sys },
        { role: 'user', content: String(prompt || '') },
      ] });
      return r || { ok: false, error: '—' };
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  };
  PF.continueNote = async (note) => {
    const A = PA();
    const body = String((note && note.body) || '').trim();
    if (!body) { A.toast(L('Сначала напишите пару слов — ИИ продолжит мысль.', 'Write a few words first — AI will continue your thought.')); return null; }
    const prompt = L('Продолжи текст заметки в том же стиле и на том же языке. Дай только продолжение без пояснений.\n\nЗаметка:\n', 'Continue the note in the same style and language. Output only the continuation without explanations.\n\nNote:\n') + body.slice(-2500);
    const r = await PF.aiComplete(prompt);
    if (!r || !r.ok) { A.toast((r && r.error) || L('Ошибка ИИ', 'AI error'), 'error'); return null; }
    return String(r.content || '').trim();
  };
  PF.suggestTags = async (b) => {
    const A = PA();
    let text = '';
    try { const r = await A.invoke('localai:pageText', { url: b.url }); if (r && r.ok) text = (r.title ? r.title + '\n' : '') + (r.text || ''); } catch {}
    const prompt = L('Предложи 3–6 коротких тегов (одно-два слова, нижний регистр, через запятую) для этой страницы. Выведи только теги.\n', 'Suggest 3–6 short lowercase tags (comma separated) for this page. Output tags only.\n') + 'URL: ' + b.url + '\n' + text.slice(0, 3000);
    const r = await PF.aiComplete(prompt);
    if (!r || !r.ok) { A.toast((r && r.error) || L('Ошибка ИИ', 'AI error'), 'error'); return null; }
    return String(r.content || '').split(/[,\n]/).map((s) => s.trim().replace(/^[-#•\d.\s]+/, '').toLowerCase()).filter((s) => s && s.length <= 24).slice(0, 6);
  };
  window.addEventListener('beforeunload', () => {
    try {
      const A = PA();
      const st = A && A.state && A.state.settings;
      if (st && st.privacy && st.privacy.clearAiOnExit) { aiChat.messages = []; A.invoke('ai:history:clear').catch(() => {}); }
    } catch {}
  });

  function aiModelName() {
    const A = PA();
    const s = A && A.state && A.state.settings && A.state.settings.localai;
    return (s && s.model) ? String(s.model) : 'Ollama';
  }

  function aiQuickPrompts() {
    return [
      { label: L('Кратко о странице', 'Summarize page'), prompt: L('Кратко перескажи эту страницу и выдели главное.', 'Briefly summarize this page and highlight the key points.') },
      { label: L('Ключевые мысли', 'Key points'), prompt: L('Выдели ключевые мысли и факты со страницы.', 'List the key points and facts from this page.') },
      { label: L('Объясни проще', 'Explain simply'), prompt: L('Объясни содержание страницы простыми словами.', 'Explain the page content in simple terms.') },
    ];
  }

  function aiMessageHtml(m, i) {
    const A = PA();
    const isUser = m.role === 'user';
    const settingsAction = !isUser && m.error && m.action === 'ai-settings';
    const actionAttr = settingsAction ? ' data-ai-settings="1" role="button" tabindex="0"' : '';
    const srcHtml = (!isUser && Array.isArray(m.sources) && m.sources.length)
      ? `<div class="ai-msg-sources">${m.sources.map((s) => `<button class="ai-src" type="button" data-ai-open="${A.esc(s.url || '')}">${A.svg('external', 12)} <span>${A.esc(s.title || s.url || '')}</span></button>`).join('')}</div>` : '';
    return `<div class="ai-msg ${isUser ? 'ai-msg-user' : 'ai-msg-bot'}${m.error ? ' ai-msg-error' : ''}${settingsAction ? ' ai-msg-action' : ''}"${actionAttr}>
      <div class="ai-msg-top"><span class="ai-msg-role">${A.esc(isUser ? L('Вы', 'You') : L('QSDEC ИИ', 'QSDEC AI'))}</span>${!isUser && !m.error ? `<button class="ai-copy" type="button" data-ai-copy="${i}">${A.esc(L('Копировать', 'Copy'))}</button>` : ''}</div>
      <div class="ai-msg-body">${A.esc(m.content)}${settingsAction ? `<div class="ai-error-link">${A.esc(L('Открыть настройки и выбрать модель ИИ →', 'Open settings and choose an AI model →'))}</div>` : ''}</div>${srcHtml}
    </div>`;
  }

  function aiViewHtml(view) {
    const A = PA();
    const isMini = view === 'mini';
    const msgs = aiChat.messages;
    const quick = aiQuickPrompts();
    const body = (msgs.length
      ? msgs.map(aiMessageHtml).join('')
      : `<div class="ai-empty">${A.esc(L('Спросите локальный ИИ о странице или о чём угодно. Ответы приходят только с вашего компьютера.', 'Ask the local AI about the page or anything else. Answers stay on your computer.'))}</div>`)
      + (aiChat.loading ? `<div class="ai-msg ai-msg-bot ai-typing"><span></span><span></span><span></span></div>` : '');
    const btnExpand = isMini
      ? `<button class="icon-btn small" type="button" data-ai-expand title="${A.esc(aiChat.expanded ? L('Свернуть чат', 'Restore chat') : L('Развернуть на весь сайт', 'Expand to fill page'))}">${A.svg(aiChat.expanded ? 'compress' : 'expand', 15)}</button>`
      : '';
    const btnClose = isMini
      ? `<button class="icon-btn small" type="button" data-ai-close title="${A.esc(L('Скрыть мини-чат', 'Hide mini chat'))}">${A.svg('close', 15)}</button>`
      : '';
    const launchBtn = !isMini
      ? `<button class="ai-player-launch${aiChat.miniOpen ? ' active' : ''}" type="button" data-ai-mini>${A.svg(aiChat.miniOpen ? 'compress' : 'columns', 15)}<span>${A.esc(aiChat.miniOpen ? L('Скрыть мини-чат', 'Hide mini chat') : L('Открыть мини-чат', 'Open mini chat'))}</span></button>`
      : '';
    const chatOpts = aiChat.chats.map((c) => `<option value="${A.esc(c.id)}"${c.id === aiChat.chatId ? ' selected' : ''}>${A.esc(c.title || L('Новый чат', 'New chat'))}</option>`).join('');
    return `<div class="ai-head">
        <div class="ai-title"><span class="ai-dot"></span><span>${A.esc(L('ИИ-чат', 'AI chat'))}</span><span class="ai-model">${A.esc(aiModelName())}</span></div>
        <div class="ai-head-actions">${aiChat.chats.length ? `<select class="ai-chat-sel" data-ai-chat-sel title="${A.esc(L('Чаты', 'Chats'))}">${chatOpts}</select>` : ''}${btnExpand}<button class="icon-btn small" type="button" data-ai-new title="${A.esc(L('Новый чат', 'New chat'))}">${A.svg('plus', 15)}</button>${btnClose}</div>
      </div>
      ${launchBtn}
      <div class="ai-messages" data-ai-messages>${body}</div>
      <div class="ai-quick">${quick.map((q, i) => `<button class="ai-chip" type="button" data-ai-prompt="${i}">${A.esc(q.label)}</button>`).join('')}</div>
      <div class="ai-composer" data-ai-form>
        <textarea class="ai-input" data-ai-input rows="2" placeholder="${A.esc(L('Спросите ИИ…', 'Ask AI…'))}"></textarea>
        <button class="btn small-btn ai-mic" type="button" data-ai-mic title="${A.esc(L('Голосовой ввод', 'Voice input'))}">${A.svg('audio', 15)}</button>
        ${aiChat.loading ? `<button class="btn small-btn ai-stop" type="button" data-ai-stop title="${A.esc(L('Остановить ответ', 'Stop response'))}">${A.esc(L('Стоп', 'Stop'))}</button>` : ''}<button class="btn primary ai-send" type="button" data-ai-send ${aiChat.loading ? 'disabled' : ''}>${A.svg('forward', 15)}</button>
      </div>
      <div class="ai-foot">
        <button class="btn small-btn ai-ask-page${aiChat.pageContext ? ' active' : ''}" type="button" data-ai-ask-page>${A.svg('eye', 14)} ${A.esc(L('Спросить про страницу', 'Ask about page'))}</button>
        <span class="ai-hint">${A.esc(L('Enter — отправить', 'Enter to send'))}</span>
      </div>
      ${aiChat.pageContext ? `<div class="ai-page-plaque">
        <div class="ai-plaque-title">${A.esc(L('К отправке приложено:', 'Sent with your question:'))}</div>
        <label class="ai-plaque-row"><input type="checkbox" data-ai-ctx="url" ${aiChat.pageContext.useUrl ? 'checked' : ''}> <span>URL: ${A.esc(aiChat.pageContext.url || '—')}</span></label>
        <label class="ai-plaque-row"><input type="checkbox" data-ai-ctx="title" ${aiChat.pageContext.useTitle ? 'checked' : ''}> <span>${A.esc(L('Заголовок', 'Title'))}: ${A.esc(aiChat.pageContext.title || '—')}</span></label>
        <label class="ai-plaque-row"><input type="checkbox" data-ai-ctx="selection" ${aiChat.pageContext.useSelection && aiChat.pageContext.selection ? 'checked' : ''} ${aiChat.pageContext.selection ? '' : 'disabled'}> <span>${A.esc(L('Выделенный текст', 'Selected text'))}: ${A.esc((aiChat.pageContext.selection || L('нет', 'none')).slice(0, 140))}</span></label>
        <button class="btn tiny" type="button" data-ai-ctx-clear>${A.esc(L('Убрать', 'Remove'))}</button>
      </div>` : ''}`;
  }

  function renderAiViewRoot(el, view) {
    if (!el) return;
    const oldInput = el.querySelector('[data-ai-input]');
    const draft = oldInput ? oldInput.value : '';
    el.dataset.aiView = view;
    el.innerHTML = aiViewHtml(view);
    bindAiView(el, view);
    const inp = el.querySelector('[data-ai-input]');
    if (inp) {
      if (draft) inp.value = draft;
      if (aiChat.focusView === view) { aiChat.focusView = null; try { inp.focus(); } catch {} }
    }
    const msgs = el.querySelector('[data-ai-messages]');
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }

  function ensureAiMiniEl() {
    let el = document.getElementById('ai-mini-chat');
    if (!el) {
      el = document.createElement('section');
      el.id = 'ai-mini-chat';
      el.className = 'ai-chat ai-mini-chat';
      el.dataset.aiView = 'mini';
      (document.getElementById('viewport') || document.body).appendChild(el);
    }
    el.classList.toggle('expanded', aiChat.expanded);
    return el;
  }

  function refreshAiViews() {
    const sbRoot = document.querySelector('#sidebar-body [data-ai-view="sidebar"]');
    if (sbRoot) renderAiViewRoot(sbRoot, 'sidebar');
    const oldMini = document.getElementById('ai-mini-chat');
    if (aiChat.miniOpen) {
      const el = ensureAiMiniEl();
      renderAiViewRoot(el, 'mini');
    } else if (oldMini) oldMini.remove();
  }

  function openAiModelSettings() {
    const A = PA();
    const tab = A.state.tabs.find((x) => x.isInternal && x.route === 'settings');
    if (tab) { tab.pageState.section = 'tools'; A.openInternal('settings'); }
    else { A.state.lastSettingsSection = 'tools'; A.openInternal('settings'); }
    const focusModel = () => {
      const inp = document.getElementById('localai-model') || document.querySelector('input[data-set="localai.model"]');
      if (!inp) return false;
      try { inp.scrollIntoView({ block: 'center' }); inp.focus(); if (inp.select) inp.select(); } catch {}
      return true;
    };
    setTimeout(focusModel, 250);
    setTimeout(focusModel, 700);
  }

  function bindAiView(root, view) {
    if (!root) return;
    const A = PA();
    const input = root.querySelector('[data-ai-input]');
    const submit = () => {
      if (!input || aiChat.loading) return;
      const q = input.value.trim();
      if (!q) return;
      input.value = '';
      sendAiQuestion(q, view);
    };
    const sendBtn = root.querySelector('[data-ai-send]');
    if (sendBtn) sendBtn.addEventListener('click', submit);
    const stopBtn = root.querySelector('[data-ai-stop]');
    if (stopBtn) stopBtn.addEventListener('click', () => { if (activeAiStream) { try { activeAiStream.finish(true); } catch {} } });
    const micBtn = root.querySelector('[data-ai-mic]');
    if (micBtn) micBtn.addEventListener('click', () => startAiMic(input, (txt) => { if (input) { input.value = txt; try { input.focus(); } catch {} } }));
    if (input) input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
    });
    root.querySelectorAll('[data-ai-prompt]').forEach((b) => b.addEventListener('click', () => {
      const item = aiQuickPrompts()[Number(b.dataset.aiPrompt)];
      if (item && !aiChat.loading) sendAiQuestion(item.prompt, view);
    }));
    root.querySelectorAll('[data-ai-copy]').forEach((b) => b.addEventListener('click', async () => {
      const m = aiChat.messages[Number(b.dataset.aiCopy)];
      if (!m) return;
      try { await A.copyText(m.content); A.toast(L('Скопировано', 'Copied'), 'ok'); } catch {}
    }));
    root.querySelectorAll('[data-ai-settings]').forEach((el) => {
      const open = (e) => { e.preventDefault(); e.stopPropagation(); openAiModelSettings(); };
      el.addEventListener('click', open);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
    });
    const askPageBtn = root.querySelector('[data-ai-ask-page]');
    if (askPageBtn) askPageBtn.addEventListener('click', async () => {
      const tab = A.activeWebTab && A.activeWebTab();
      if (!tab || !tab.webview) { A.toast(L('Откройте страницу', 'Open a page first')); return; }
      if (window.PA && typeof window.PA.ensureAiPageAccess === 'function') {
        const allowed = await window.PA.ensureAiPageAccess(tab.url || '');
        if (!allowed) return;
      }
      let selection = '';
      try { selection = String(await tab.webview.executeJavaScript('String(window.getSelection ? window.getSelection().toString() : "")', true) || '').slice(0, 2000); } catch {}
      aiChat.pageContext = { url: tab.url || '', title: tab.title || '', selection, useUrl: true, useTitle: true, useSelection: !!selection };
      refreshAiViews();
    });
    root.querySelectorAll('[data-ai-ctx]').forEach((cb) => cb.addEventListener('change', () => {
      if (!aiChat.pageContext) return;
      const key = 'use' + cb.dataset.aiCtx.charAt(0).toUpperCase() + cb.dataset.aiCtx.slice(1);
      aiChat.pageContext[key] = !!cb.checked;
    }));
    const ctxClear = root.querySelector('[data-ai-ctx-clear]');
    if (ctxClear) ctxClear.addEventListener('click', () => { aiChat.pageContext = null; refreshAiViews(); });
    const expand = root.querySelector('[data-ai-expand]');
    if (expand) expand.addEventListener('click', () => { aiChat.expanded = !aiChat.expanded; refreshAiViews(); });
    const close = root.querySelector('[data-ai-close]');
    if (close) close.addEventListener('click', () => { PF.toggleAiMini(false); });
    const mini = root.querySelector('[data-ai-mini]');
    if (mini) mini.addEventListener('click', () => { PF.toggleAiMini(); });
    const newBtn = root.querySelector('[data-ai-new]');
    if (newBtn) newBtn.addEventListener('click', () => {
      if (aiChat.loading) return;
      aiStartChat();
    });
    const chatSel = root.querySelector('[data-ai-chat-sel]');
    if (chatSel) chatSel.addEventListener('change', () => { if (!aiChat.loading) aiSwitchChat(chatSel.value); });
    root.querySelectorAll('[data-ai-open]').forEach((b) => b.addEventListener('click', () => {
      const u = decodeURIComponent(b.dataset.aiOpen || ''); if (/^https?:\/\//i.test(u)) A.openUrlNewTab(u);
    }));
  }

  let activeAiStream = null;
  async function sendAiQuestion(question, sourceView) {
    const A = PA();
    const text = String(question || '').trim();
    if (!text || aiChat.loading) return;
    aiChat.messages.push({ role: 'user', content: text });
    if (aiChat.messages.length > 40) aiChat.messages = aiChat.messages.slice(-40);
    aiChat.loading = true;
    aiChat.focusView = sourceView || null;
    refreshAiViews();
    let pageText = ''; let pageTitle = ''; let pageUrl = '';
    const pctx = aiChat.pageContext;
    if (pctx) {
      if (pctx.useUrl) pageUrl = pctx.url || '';
      if (pctx.useTitle) pageTitle = pctx.title || '';
      if (pctx.useSelection && pctx.selection) pageText = pctx.selection;
    }
    const mem = aiMemorySummary();
    const sys = 'Ты — локальный ИИ-агент внутри QSDEC Browser. Отвечай кратко и по делу на языке пользователя. Не выдумывай факты.'
      + (mem ? ' ' + mem : '')
      + (pageTitle ? ' Страница: ' + pageTitle + '.' : '') + (pageUrl ? ' URL: ' + pageUrl + '.' : '') + (pageText ? ' Выделенный текст: ' + pageText : '');
    const sources = [];
    if (pageUrl && /^https?:\/\//i.test(pageUrl)) sources.push({ title: pageTitle || pageUrl, url: pageUrl });
    const history = aiChat.messages.filter((m) => !m.error).slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
    const messages = [{ role: 'system', content: sys }, ...history];
    let r = null;
    try {
      if (window.qsdec && typeof window.qsdec.on === 'function') {
        const sid = 'ais_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        r = await new Promise(async (resolve) => {
          let assistantMsg = null; let finished = false; let off = null;
          const finish = (obj) => {
            if (finished) return; finished = true; clearTimeout(timer);
            if (off) { try { off(); } catch {} off = null; }
            if (activeAiStream && activeAiStream.id === sid) activeAiStream = null;
            resolve(obj);
          };
          const timer = setTimeout(() => finish({ ok: false, error: L('Таймаут ответа ИИ', 'AI response timeout') }), 130000);
          off = window.qsdec.on('localai:stream', (ev) => {
            if (!ev || ev.id !== sid || finished) return;
            if (ev.delta) {
              if (!assistantMsg) { assistantMsg = { role: 'assistant', content: '', sources: null }; aiChat.messages.push(assistantMsg); }
              assistantMsg.content += ev.delta; refreshAiViews();
            }
            if (ev.error && !assistantMsg) { finish({ ok: false, error: ev.error }); return; }
            if (ev.done) finish({ ok: true, streamed: true, aborted: !!ev.aborted, content: assistantMsg ? assistantMsg.content : '' });
          });
          activeAiStream = { id: sid, finish: (sendAbort) => { if (sendAbort) { try { A.invoke('localai:abort', { id: sid }).catch(() => {}); } catch {} } finish({ ok: true, streamed: true, aborted: true, content: assistantMsg ? assistantMsg.content : '' }); } };
          const start = await A.invoke('localai:chatStream', { id: sid, messages });
          if (!start || !start.ok) { if (off) { try { off(); } catch {} off = null; } finished = true; clearTimeout(timer); if (activeAiStream && activeAiStream.id === sid) activeAiStream = null; resolve({ ok: false, error: (start && start.error) || 'stream failed', fallback: true }); }
        });
        if (r && r.fallback) r = await A.invoke('localai:chat', { messages });
      } else {
        r = await A.invoke('localai:chat', { messages });
      }
    } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
    if (!r || !r.ok) {
      const errMsg = (r && r.error) || L('Ошибка локального ИИ', 'Local AI error');
      const needsModel = /Не выбрана модель|модель не найдена|model.*not found/i.test(String(errMsg));
      aiChat.messages.push({ role: 'assistant', content: L('Не удалось получить ответ: ', 'Could not get an answer: ') + errMsg, error: true, action: needsModel ? 'ai-settings' : null });
      A.toast(errMsg, 'error');
    } else {
      const srcs = sources.slice();
      if (Array.isArray(r.sources)) for (const s of r.sources) { if (s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url) && !srcs.some((x) => x.url === s.url)) srcs.push({ title: String(s.title || s.url).slice(0, 160), url: s.url }); }
      const lastMsg = aiChat.messages[aiChat.messages.length - 1];
      if (r && r.streamed && lastMsg && lastMsg.role === 'assistant' && !lastMsg.error) {
        if (!lastMsg.content) lastMsg.content = '—';
        lastMsg.sources = srcs.length ? srcs.slice(0, 6) : null;
        if (r.aborted) lastMsg.content += ' ' + L('(остановлено)', '(stopped)');
      } else {
        aiChat.messages.push({ role: 'assistant', content: r.content || '—', sources: srcs.length ? srcs.slice(0, 6) : null });
      }
    }
    if (aiChat.messages.length > 100) { const cut = aiChat.messages.slice(-100); aiChat.messages.length = 0; for (const m of cut) aiChat.messages.push(m); }
    aiChat.loading = false;
    aiChat.focusView = sourceView || 'mini';
    refreshAiViews();
    persistAiChat();
  }

  PF.openAiMiniChat = (opts = {}) => {
    aiChat.miniOpen = true;
    if (opts.expanded !== undefined) aiChat.expanded = !!opts.expanded;
    if (opts.focus !== false) aiChat.focusView = 'mini';
    refreshAiViews();
  };

  PF.toggleAiMini = (force) => {
    if (typeof force === 'boolean') aiChat.miniOpen = force;
    else aiChat.miniOpen = !aiChat.miniOpen;
    if (aiChat.miniOpen) aiChat.focusView = 'mini';
    else aiChat.expanded = false;
    refreshAiViews();
  };

  PF.askLocalAI = async () => { PF.openAiMiniChat({ focus: true }); };

  PF.openCalculator = () => {
    const A = PA();
    const prev = document.getElementById('calc-modal');
    if (prev) { prev.remove(); return; }
    const ov = document.createElement('div');
    ov.id = 'calc-modal'; ov.className = 'modal-backdrop';
    ov.innerHTML = `<div class="modal-card calc-card" role="dialog" aria-label="Calculator">
      <div class="calc-head"><span class="calc-title">${A.esc(L('Калькулятор', 'Calculator'))}</span><button class="icon-btn small" data-calc="close">${A.svg('close', 16)}</button></div>
      <div class="calc-display"><div class="calc-expr" data-calc="expr"></div><div class="calc-result" data-calc="result">0</div></div>
      <div class="calc-grid">${[['C', 'op'], ['(', 'op'], [')', 'op'], ['⌫', 'op'], ['7', ''], ['8', ''], ['9', ''], ['÷', 'op'], ['4', ''], ['5', ''], ['6', ''], ['×', 'op'], ['1', ''], ['2', ''], ['3', ''], ['−', 'op'], ['0', ''], ['.', ''], ['=', 'eq'], ['+', 'op']].map(([k, cls]) => `<button type="button" class="calc-key${cls ? ' ' + cls : ''}" data-k="${A.esc(k)}">${A.esc(k)}</button>`).join('')}</div>
    </div>`;
    const host = document.getElementById('modal-root') || document.body;
    host.appendChild(ov);
    let expr = '';
    const exprEl = ov.querySelector('[data-calc="expr"]');
    const resEl = ov.querySelector('[data-calc="result"]');
    const pretty = (s) => s.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
    const evaluate = (src) => {
      const s = String(src || '').replace(/,/g, '.').replace(/\s+/g, '');
      let i = 0;
      const peek = () => s[i];
      const parseNum = () => {
        const st = i;
        while (i < s.length && /[0-9.]/.test(s[i])) i++;
        if (st === i) throw new Error('bad');
        const v = Number(s.slice(st, i));
        if (!Number.isFinite(v)) throw new Error('bad');
        return v;
      };
      const parseFactor = () => {
        if (peek() === '-') { i++; return -parseFactor(); }
        if (peek() === '+') { i++; return parseFactor(); }
        if (peek() === '(') { i++; const v = parseExpr(); if (peek() !== ')') throw new Error('bad'); i++; return v; }
        return parseNum();
      };
      const parseTerm = () => {
        let v = parseFactor();
        while (peek() === '*' || peek() === '/') { const op = s[i++]; const r = parseFactor(); v = op === '*' ? v * r : v / r; }
        return v;
      };
      const parseExpr = () => {
        let v = parseTerm();
        while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = parseTerm(); v = op === '+' ? v + r : v - r; }
        return v;
      };
      const v = parseExpr();
      if (i < s.length) throw new Error('bad');
      if (!Number.isFinite(v)) throw new Error('bad');
      return v;
    };
    const paint = () => {
      exprEl.textContent = pretty(expr);
      if (!expr) resEl.textContent = '0';
    };
    const press = (k) => {
      if (k === 'C') { expr = ''; resEl.textContent = '0'; paint(); return; }
      if (k === '⌫') { expr = expr.slice(0, -1); paint(); return; }
      if (k === '=') {
        if (!expr) return;
        try {
          const v = evaluate(expr);
          expr = String(Math.round(v * 1e12) / 1e12);
          resEl.textContent = expr;
          paint();
        } catch {
          resEl.textContent = L('Ошибка', 'Error');
        }
        return;
      }
      const map = { '×': '*', '÷': '/', '−': '-' };
      expr += map[k] || k;
      paint();
    };
    ov.querySelectorAll('.calc-key').forEach((b) => b.addEventListener('click', () => press(b.dataset.k)));
    const close = () => { try { ov.remove(); } catch {} };
    ov.querySelector('[data-calc="close"]').addEventListener('click', close);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  };

  PF.downloadPageMedia = async () => {
    const A = PA();
    const tab = A.activeWebTab();
    if (!tab || !tab.webview) { A.toast(L('Откройте страницу с медиа', 'Open a page with media')); return; }
    let items = [];
    try {
      items = await tab.webview.executeJavaScript('(() => { const out=[]; const seen=new Set(); const add=(u,kind)=>{ if(!u) return; try { const abs=new URL(u, location.href).href; if(!/^https?:/i.test(abs) || seen.has(abs)) return; seen.add(abs); out.push({ url: abs, kind: kind || "media" }); } catch {} }; document.querySelectorAll("video, audio").forEach((m) => { if (m.currentSrc) add(m.currentSrc, m.tagName.toLowerCase()); if (m.src) add(m.src, m.tagName.toLowerCase()); m.querySelectorAll("source[src]").forEach((s) => add(s.src, m.tagName.toLowerCase())); }); document.querySelectorAll("a[href]").forEach((a) => { const h=a.href||""; const low=h.toLowerCase().split("?")[0].split("#")[0]; if ([".mp4",".webm",".mkv",".mp3",".m4a",".wav",".ogg",".flac"].some((ext)=>low.endsWith(ext))) add(h, "link"); }); return out.slice(0, 40); })()', true) || [];
    } catch {}
    if (!items.length) { A.toast(L('Прямых медиафайлов на странице не найдено', 'No direct media files found on the page')); return; }
    const root = document.getElementById('modal-root') || document.body;
    const ov = document.createElement('div'); ov.className = 'modal-backdrop';
    ov.innerHTML = `<div class="modal-card media-list-card"><div class="localai-head"><div class="modal-title">${A.esc(L('Медиа на странице', 'Media on page'))}</div><button class="icon-btn small" data-media-close>${A.svg('close', 16)}</button></div><div class="media-list">${items.map((it, i) => `<div class="media-row"><div class="media-url">${A.esc(it.url)}</div><button class="btn small-btn" data-media-dl="${i}">${A.esc(L('Скачать', 'Download'))}</button></div>`).join('')}</div><div class="set-hint" style="padding:8px 2px 0">${A.esc(L('Прямые mp4/webm/mp3 и ссылки на файлы. Потоковое видео (HLS/DRM) не поддерживается.', 'Direct mp4/webm/mp3 and file links. Streaming video (HLS/DRM) is not supported.'))}</div></div>`;
    root.appendChild(ov);
    const close = () => { try { ov.remove(); } catch {} };
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    ov.querySelector('[data-media-close]').addEventListener('click', close);
    ov.querySelectorAll('[data-media-dl]').forEach((b) => b.addEventListener('click', async () => {
      const it = items[Number(b.dataset.mediaDl)]; if (!it) return;
      const r = await A.invoke('media:download', { url: it.url });
      if (r && r.ok) { A.toast(L('Загрузка начата', 'Download started'), 'ok'); b.disabled = true; b.textContent = L('Загружается', 'Downloading'); }
      else A.toast((r && r.error) || L('Ошибка загрузки', 'Download error'), 'error');
    }));
  };

  const NSV_FOCUS_TOTAL = 25 * 60;
  const nsvFocus = { running: false, remaining: NSV_FOCUS_TOTAL, endAt: 0, timer: null };
  function fmtFocus(sec) { sec = Math.max(0, Math.ceil(Number(sec) || 0)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
  function nsvFocusRemaining() { return nsvFocus.running ? Math.max(0, Math.ceil((nsvFocus.endAt - Date.now()) / 1000)) : nsvFocus.remaining; }
  function paintNsvFocus() {
    const remain = nsvFocusRemaining();
    const pct = Math.max(0, Math.min(100, (1 - remain / NSV_FOCUS_TOTAL) * 100));
    for (const panel of document.querySelectorAll('.nsv-focus')) {
      const timeEl = panel.querySelector('.nsv-focus-time'); if (timeEl) timeEl.textContent = fmtFocus(remain);
      const fill = panel.querySelector('.nsv-focus-fill'); if (fill) fill.style.width = pct.toFixed(2) + '%';
      const ring = panel.querySelector('.nsv-focus-ring'); if (ring) ring.style.setProperty('--fp', pct.toFixed(2) + '%');
      const toggle = panel.querySelector('[data-nsv-focus="toggle"]'); if (toggle) toggle.textContent = nsvFocus.running ? L('Пауза', 'Pause') : (remain <= 0 ? L('Ещё раз', 'Again') : (pct > 0 ? L('Продолжить', 'Resume') : L('Начать фокус', 'Start focus')));
      const stateEl = panel.querySelector('.nsv-focus-state'); if (stateEl) stateEl.textContent = remain <= 0 ? L('Сессия завершена — можно отдохнуть', 'Session complete — time to rest') : nsvFocus.running ? L('Фокус идёт · оставайтесь в потоке', 'Focus in progress · stay in flow') : (pct > 0 ? L('Сессия на паузе', 'Session paused') : L('25 минут глубокой работы', '25 minutes of deep work'));
      const ringLabel = panel.querySelector('.nsv-focus-ring-label'); if (ringLabel) ringLabel.textContent = remain <= 0 ? L('готово', 'done') : nsvFocus.running ? L('в потоке', 'in flow') : pct > 0 ? L('на паузе', 'paused') : L('минут фокуса', 'minutes of focus');
      panel.classList.toggle('is-running', nsvFocus.running);
      panel.classList.toggle('is-done', remain <= 0);
    }
  }
  function ensureNsvFocusTicker() {
    if (nsvFocus.timer) return;
    nsvFocus.timer = setInterval(() => {
      if (nsvFocus.running) {
        nsvFocus.remaining = Math.max(0, Math.ceil((nsvFocus.endAt - Date.now()) / 1000));
        if (nsvFocus.remaining <= 0) {
          nsvFocus.running = false; nsvFocus.remaining = 0;
          try {
            const A = PA();
            if (A && A.toast) A.toast(L('Aurora Focus: сессия завершена ✦', 'Aurora Focus: session complete ✦'), 'ok');
            if (A && A.playSound) A.playSound('focus-done');
          } catch {}
        }
      }
      paintNsvFocus();
    }, 500);
  }

  PF.sidebar = {
    ai(body) {
      body.innerHTML = `<div class="ai-chat" data-ai-view="sidebar"></div>`;
      const root = body.querySelector('[data-ai-view="sidebar"]');
      renderAiViewRoot(root, 'sidebar');
    },
    focus(body) {
      const A = PA();
      body.innerHTML = `<div class="nsv-focus nsv-focus-sb">
        <div class="nsv-focus-kicker"><span class="nsv-exp-dot"></span>${A.esc(L('ЭКСПЕРИМЕНТ · AURORA FOCUS', 'EXPERIMENT · AURORA FOCUS'))}</div>
        <div class="nsv-focus-ring" aria-hidden="true"><div class="nsv-focus-ring-inner"><div class="nsv-focus-time">25:00</div><div class="nsv-focus-ring-label">${A.esc(L('минут фокуса', 'minutes of focus'))}</div></div></div>
        <div class="nsv-focus-state">${A.esc(L('25 минут глубокой работы', '25 minutes of deep work'))}</div>
        <div class="nsv-focus-bar"><div class="nsv-focus-fill"></div></div>
        <div class="nsv-focus-actions">
          <button class="nsv-btn nsv-btn-ghost" type="button" data-nsv-focus="reset">${A.esc(L('Сброс', 'Reset'))}</button>
          <button class="nsv-btn nsv-btn-primary" type="button" data-nsv-focus="toggle">${A.esc(L('Начать фокус', 'Start focus'))}</button>
        </div>
        <div class="nsv-focus-note">${A.esc(L('Таймер продолжает идти, даже если свернуть панель.', 'The timer keeps running when the panel is hidden.'))}</div>
      </div>`;
      ensureNsvFocusTicker();
      const toggle = body.querySelector('[data-nsv-focus="toggle"]');
      if (toggle) toggle.addEventListener('click', () => {
        const remain = nsvFocusRemaining();
        if (nsvFocus.running) {
          nsvFocus.remaining = remain; nsvFocus.running = false;
          try { A.playSound('click'); } catch {}
        } else {
          if (remain <= 0) nsvFocus.remaining = NSV_FOCUS_TOTAL;
          nsvFocus.endAt = Date.now() + nsvFocus.remaining * 1000;
          nsvFocus.running = true;
          try { A.playSound('focus-start'); } catch {}
        }
        paintNsvFocus();
      });
      const reset = body.querySelector('[data-nsv-focus="reset"]');
      if (reset) reset.addEventListener('click', () => { nsvFocus.running = false; nsvFocus.remaining = NSV_FOCUS_TOTAL; nsvFocus.endAt = 0; paintNsvFocus(); });
      paintNsvFocus();
    },
    downloads(body) {
      const A = PA(); const list = (A.state.downloads || []).slice(0, 20);
      if (!list.length) { body.innerHTML = `<div class="sb-empty">${A.esc(L('Загрузок нет', 'No downloads'))}</div>`; return; }
      body.innerHTML = list.map((d) => `<div class="sb-item" data-open="1"><span class="sb-item-icon">${A.svg(d.state === 'completed' ? 'check' : 'download', 16)}</span><div class="sb-item-text"><div class="sb-item-title">${A.esc(d.filename || d.url)}</div><div class="sb-item-sub">${A.esc(A.hostOf(d.url))} · ${A.esc(A.fmtBytes(d.receivedBytes || 0))}</div></div></div>`).join('') + `<button class="sb-link" id="sb-dl-all">${A.esc(L('Все загрузки', 'All downloads'))}</button>`;
      body.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => A.openInternal('downloads')));
      const b = body.querySelector('#sb-dl-all'); if (b) b.addEventListener('click', () => A.openInternal('downloads'));
    },
    citations(body) {
      const A = PA(); const list = (A.state.citations || []).slice(0, 30);
      if (!list.length) { body.innerHTML = `<div class="sb-empty">${A.esc(L('Цитат пока нет', 'No citations yet'))}</div>`; return; }
      body.innerHTML = list.map((c, i) => `<div class="sb-item" data-i="${i}"><span class="sb-item-icon">${A.svg('quote', 15)}</span><div class="sb-item-text"><div class="sb-item-title">«${A.esc(c.quote.slice(0, 80))}»</div><div class="sb-item-sub">${A.esc(c.author || c.title || A.hostOf(c.url) || '')}</div></div></div>`).join('') + `<button class="sb-link" id="sb-cit-all">${A.esc(L('Все цитаты', 'All citations'))}</button>`;
      body.querySelectorAll('.sb-item').forEach((el) => el.addEventListener('click', async () => { const c = list[Number(el.dataset.i)]; if (!c) return; await A.copyText(c.quote); A.toast(L('Цитата скопирована', 'Quote copied'), 'ok'); }));
      const b = body.querySelector('#sb-cit-all'); if (b) b.addEventListener('click', () => A.openInternal('citations'));
    },
    tools(body) {
      const A = PA(); const s = A.state.settings; const items = [];
      items.push(['calc', L('Калькулятор', 'Calculator'), () => PF.openCalculator()]);
      items.push(['notes', L('Режим чтения', 'Reader mode'), () => PF.openReaderMode()]);
      items.push(['translate', L('Перевести страницу', 'Translate page'), () => PF.translatePage()]);
      items.push(['camera', L('Скриншот страницы', 'Screenshot'), () => PF.openScreenshotEditor()]);
      items.push(['camera', L('Запись экрана', 'Screen recording'), () => PF.toggleRecording()]);
      items.push(['download', L('Скачать медиа', 'Download media'), () => PF.downloadPageMedia()]);
      if (s.passwords && s.passwords.enabled) items.push(['key', L('Пароли', 'Passwords'), () => A.openInternal('passwords')]);
      if (s.modules && s.modules.securityAudit) items.push(['shield', L('Отчёт о безопасности', 'Security audit'), () => A.openSecurityAudit()]);
      if (s.modules && s.modules.searchCompare) items.push(['columns', L('Сравнить поисковики', 'Compare engines'), () => A.openInternal('search-compare')]);
      if (s.modules && s.modules.qr) items.push(['qr', L('QR-код вкладки', 'Tab QR'), () => A.showQrModal()]);
      if (s.modules && s.modules.citations) items.push(['quote', L('Цитаты', 'Citations'), () => A.openInternal('citations')]);
      if (s.modules && s.modules.panic) items.push(['warn', 'QSDEC Panic', () => A.runPanic()]);
      items.push(['energy', L('Энергосбережение', 'Energy saver'), async () => { const cur = !!(s.energy && s.energy.enabled); await A.saveSettings({ energy: { enabled: !cur } }); A.toast(cur ? L('Энергосбережение выключено', 'Energy saver off') : L('Энергосбережение включено', 'Energy saver on')); }]);
      body.innerHTML = items.map(([ic, label], i) => `<button class="sb-tool" data-t="${i}">${A.svg(ic, 16)}<span>${A.esc(label)}</span></button>`).join('') + `<button class="sb-link" id="sb-tools-set">${A.esc(L('Настроить инструменты', 'Configure tools'))}</button>`;
      body.querySelectorAll('.sb-tool').forEach((b) => b.addEventListener('click', () => { const it = items[Number(b.dataset.t)]; if (it) it[2](); }));
      const st = body.querySelector('#sb-tools-set'); if (st) st.addEventListener('click', () => { const t = A.state.tabs.find((x) => x.isInternal && x.route === 'settings'); if (t) { t.pageState.section = 'tools'; A.openInternal('settings'); } else { A.state.lastSettingsSection = 'tools'; A.openInternal('settings'); } });
    },
    weather(body) {
      const A = PA(); const city = (A.state.settings.weather && A.state.settings.weather.city) || 'Москва';
      body.innerHTML = `<div class="sb-weather"><div class="sb-wsearch"><input class="input" id="sb-w-city" value="${A.esc(city)}" placeholder="${A.esc(L('Город', 'City'))}"><button class="btn small-btn" id="sb-w-go">${A.esc(L('ОК', 'OK'))}</button></div><div id="sb-w-res" class="sb-empty">…</div></div>`;
      const inp = body.querySelector('#sb-w-city'); const res = body.querySelector('#sb-w-res'); const go = body.querySelector('#sb-w-go');
      const load = async (c) => {
        res.className = 'sb-empty'; res.textContent = '…';
        const r = await A.invoke('weather:get', { city: c });
        if (!r || !r.ok) { res.className = 'sb-empty'; res.textContent = (r && r.error) || '—'; return; }
        const cur = r.current || {}; const desc = (WMO[cur.weather_code] || ['', ''])[A.state.lang === 'en' ? 1 : 0];
        res.className = '';
        res.innerHTML = `<div class="sb-wtemp">${Math.round(Number(cur.temperature_2m) || 0)}°C</div><div class="sb-wcity">${A.esc(r.city)}</div><div class="sb-wdesc">${A.esc(desc)}</div><div class="sb-wmeta">${A.esc(L('Ощущается', 'Feels like') + ' ' + Math.round(Number(cur.apparent_temperature) || 0) + '° · ' + L('ветер', 'wind') + ' ' + (cur.wind_speed_10m || 0) + ' ' + L('км/ч', 'km/h'))}</div>`;
      };
      go.addEventListener('click', async () => { const c = (inp.value || '').trim() || 'Москва'; await A.saveSettings({ weather: { city: c } }); load(c); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
      load(city);
    },
  };

  const PW_SETS = { lower: 'abcdefghijkmnopqrstuvwxyz', upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits: '23456789', symbols: '!@#$%^&*()-_=+[]{};:,.?' };
  const PW_WORDS = ['река', 'лес', 'гора', 'ветер', 'снег', 'дождь', 'море', 'остров', 'сад', 'дом', 'кот', 'сова', 'лиса', 'волк', 'медведь', 'тигр', 'орёл', 'сокол', 'корабль', 'парус', 'маяк', 'звезда', 'луна', 'солнце', 'облако', 'гроза', 'зима', 'весна', 'лето', 'осень', 'мост', 'дорога', 'тропа', 'камень', 'кристалл', 'ключ', 'замок', 'книга', 'перо', 'карта', 'город', 'башня', 'окно', 'дверь', 'огонь', 'искра', 'свет', 'тень', 'тишина', 'эхо', 'ритм', 'волна', 'берег', 'песок', 'рассвет', 'закат', 'небо', 'планета', 'комета', 'север', 'юг', 'запад', 'восток', 'компас', 'якорь', 'штурвал'];
  function pwRandInt(n) { try { const a = new Uint32Array(1); (window.crypto || window.msCrypto).getRandomValues(a); return a[0] % Math.max(1, n); } catch { return Math.floor(Math.random() * Math.max(1, n)); } }
  function pwShuffle(s) { const a = String(s).split(''); for (let i = a.length - 1; i > 0; i--) { const j = pwRandInt(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a.join(''); }
  function pwGenerate(len, opts) {
    const o = opts || {};
    const sets = [];
    if (o.lower) sets.push(PW_SETS.lower); if (o.upper) sets.push(PW_SETS.upper); if (o.digits) sets.push(PW_SETS.digits); if (o.symbols) sets.push(PW_SETS.symbols);
    const chars = sets.join(''); if (!chars) return '';
    const n = Math.max(8, Math.min(128, Number(len) || 16));
    let out = '';
    for (const set of sets) if (out.length < n) out += set[pwRandInt(set.length)];
    while (out.length < n) out += chars[pwRandInt(chars.length)];
    return pwShuffle(out);
  }
  function pwPronounceable(len) {
    const cons = 'bcdfghjklmnprstvwz', vow = 'aeiouy';
    const n = Math.max(8, Math.min(64, Number(len) || 14));
    let out = '';
    while (out.length < n) {
      out += cons[pwRandInt(cons.length)];
      if (out.length < n) out += vow[pwRandInt(vow.length)];
      if (out.length % 5 === 4 && out.length < n - 1) out += (pwRandInt(10));
    }
    return out.slice(0, n);
  }
  function pwPassphrase(words, sep, digits) {
    const count = Math.max(3, Math.min(8, Number(words) || 4));
    const sepS = sep === undefined || sep === '' ? '-' : String(sep).slice(0, 3);
    const out = [];
    for (let i = 0; i < count; i++) out.push(PW_WORDS[pwRandInt(PW_WORDS.length)]);
    let s = out.join(sepS);
    if (digits !== false) s += sepS + (10 + pwRandInt(90));
    return s;
  }
  function pwStrength(p) {
    const s = String(p || '');
    if (!s) return { score: 0, label: L('пусто', 'empty') };
    let sc = 0;
    if (s.length >= 8) sc++; if (s.length >= 12) sc++; if (s.length >= 16) sc++;
    if (/[a-z]/.test(s) && /[A-Z]/.test(s)) sc++; if (/\d/.test(s)) sc++; if (/[^A-Za-z0-9]/.test(s)) sc++;
    if (/^(.)\1+$/.test(s) || /^(123|abc|qwerty|password|пароль)/i.test(s)) sc = Math.min(sc, 1);
    sc = Math.max(0, Math.min(4, Math.round(sc * 4 / 6)));
    const labels = [L('очень слабый', 'very weak'), L('слабый', 'weak'), L('средний', 'medium'), L('хороший', 'good'), L('надёжный', 'strong')];
    return { score: sc, label: labels[sc] };
  }
  function pwMasterIssue(p) {
    const s = String(p == null ? '' : p);
    if (s.length < 10) return L('Пароль должен быть не короче 10 символов', 'Password must be at least 10 characters');
    if (s.length > 256) return L('Пароль слишком длинный', 'Password is too long');
    let classes = 0;
    if (/[a-zа-яё]/.test(s)) classes++; if (/[A-ZА-ЯЁ]/.test(s)) classes++; if (/\d/.test(s)) classes++; if (/[^A-Za-zА-Яа-яЁё0-9]/.test(s)) classes++;
    if (classes < 3) return L('Используйте минимум 3 типа символов: строчные, заглавные, цифры, символы', 'Use at least 3 character types: lowercase, uppercase, digits, symbols');
    if (/^(.)\1+$/.test(s) || /^(123|abc|qwerty|password|пароль)/i.test(s)) return L('Пароль слишком простой', 'Password is too simple');
    return '';
  }
  async function pwCopySecure(A, text, msg) {
    const s = String(text || ''); if (!s) return false;
    try { const ok = await A.invoke('app:copySecret', { text: s, clearAfterMs: 30000 }); if (ok) A.toast(msg || L('Скопировано. Через 30 секунд буфер будет очищен', 'Copied. Clipboard will be cleared in 30 seconds'), 'ok'); return !!ok; } catch { return false; }
  }
  function pwModal(title, bodyHtml, onReady) {
    const A = PA(); const wrap = document.createElement('div'); wrap.className = 'modal-backdrop';
    wrap.innerHTML = '<div class="modal-card" style="max-width:540px;width:92vw"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px"><h3 class="modal-title">' + A.esc(title) + '</h3><button class="icon-btn" data-close>✕</button></div><div>' + bodyHtml + '</div></div>';
    const close = () => { try { wrap.remove(); } catch {} };
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    (document.getElementById('modal-root') || document.body).appendChild(wrap);
    if (onReady) onReady(wrap, close);
    return { el: wrap, close };
  }
  const PW_INPUT_STYLE = 'width:100%;box-sizing:border-box;margin:4px 0 10px;padding:7px 9px;border-radius:8px;border:1px solid #ffffff33;background:#ffffff0d;color:#e8f6ff;font:13px Segoe UI,Arial,sans-serif;';
  function pwField(label, id, value, type, ph) { const A = PA(); return '<label style="display:block;font-size:12px;color:#9fb3d1">' + A.esc(label) + '</label><input id="' + id + '" type="' + (type || 'text') + '" value="' + A.esc(value || '') + '" placeholder="' + A.esc(ph || '') + '" style="' + PW_INPUT_STYLE + '" autocomplete="off">'; }
  function pwParseCsv(text) {
    const rows = []; let cur = '', row = [], q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === ';') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur.length || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim()));
  }
  let pwExternalRedraw = null; let pwIdleBound = false; let pwIdleTimer = null;
  function pwArmIdle(A) {
    try { clearTimeout(pwIdleTimer); const cfg = ((A.state.settings.v10 || {}).passwords || {}); const mins = Number(cfg.autoLockMin); if (!(mins > 0)) return; const arm = () => { clearTimeout(pwIdleTimer); pwIdleTimer = setTimeout(async () => { try { await A.invoke('vault:lock'); A.toast(L('Хранилище заблокировано по бездействию', 'Vault auto-locked')); } catch {} try { if (pwExternalRedraw) pwExternalRedraw(); } catch {} }, mins * 60000); }; if (!pwIdleBound) { const reset = () => { try { arm(); } catch {} }; document.addEventListener('pointerdown', reset, true); document.addEventListener('keydown', reset, true); pwIdleBound = true; } arm(); } catch {}
  }
  function pwEntryModal(entry, done) {
    const A = PA(); const e = entry || {};
    const html = pwField(L('Название', 'Title'), 'pwe-title', e.title || '', 'text', 'Например, GitHub') +
      pwField(L('URL сайта', 'Site URL'), 'pwe-url', e.url || '', 'text', 'https://example.com') +
      pwField(L('Логин / e-mail', 'Login / email'), 'pwe-user', e.username || '', 'text', '') +
      pwField(L('Пароль', 'Password'), 'pwe-pass', e.password || '', 'password', '') +
      pwField(L('Заметка', 'Note'), 'pwe-note', e.note || '', 'text', '') +
      pwField(L('Теги (через запятую)', 'Tags (comma separated)'), 'pwe-tags', Array.isArray(e.tags) ? e.tags.join(', ') : '', 'text', '') +
      pwField(L('TOTP-секрет (base32, необязательно)', 'TOTP secret (base32, optional)'), 'pwe-totp', e.totpSecret || '', 'text', '') +
      '<div class="small muted" style="margin-bottom:10px">' + A.esc(L('Пароль и TOTP-секрет шифруются в vault и не хранятся в localStorage.', 'Password and TOTP secret are encrypted in the vault and are not stored in localStorage.')) + '</div>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-close>' + A.esc(L('Отмена', 'Cancel')) + '</button><button class="btn primary" id="pwe-save">' + A.esc(L('Сохранить', 'Save')) + '</button></div>';
    pwModal(entry ? L('Изменить запись', 'Edit entry') : L('Новая запись', 'New entry'), html, (wrap, close) => {
      wrap.querySelector('#pwe-save').addEventListener('click', async () => {
        const q = (id) => wrap.querySelector('#' + id);
        const payload = { title: q('pwe-title').value, url: q('pwe-url').value.trim(), username: q('pwe-user').value, password: q('pwe-pass').value, note: q('pwe-note').value, tags: q('pwe-tags').value, totpSecret: q('pwe-totp').value.trim() };
        if (e.id) payload.id = e.id;
        if (!payload.password && !e.id) { A.toast(L('Введите пароль', 'Enter a password'), 'error'); return; }
        if (payload.url && !/^https?:\/\//i.test(payload.url) && payload.url.includes('.')) payload.url = 'https://' + payload.url;
        let r; try { r = await A.invoke('vault:save', payload); } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
        payload.password = ''; payload.totpSecret = '';
        if (r && r.ok) { close(); A.toast(L('Запись сохранена', 'Entry saved'), 'ok'); if (done) done(); }
        else A.toast((r && r.error) || L('Не удалось сохранить', 'Save failed'), 'error');
      });
    });
  }
  function pwGeneratorModal() {
    const A = PA();
    const html = '<label style="display:block;font-size:12px;color:#9fb3d1">' + A.esc(L('Режим', 'Mode')) + '</label><select id="pwg-mode" class="select" style="' + PW_INPUT_STYLE + '"><option value="random">' + A.esc(L('Случайный', 'Random')) + '</option><option value="pronounceable">' + A.esc(L('Произносимый', 'Pronounceable')) + '</option><option value="passphrase">' + A.esc(L('Passphrase из слов', 'Word passphrase')) + '</option></select>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><div style="flex:1;min-width:130px"><label style="display:block;font-size:12px;color:#9fb3d1">' + A.esc(L('Длина', 'Length')) + '</label><input id="pwg-len" type="number" min="8" max="64" value="16" class="input" style="' + PW_INPUT_STYLE + '"></div><div style="flex:1;min-width:130px"><label style="display:block;font-size:12px;color:#9fb3d1">' + A.esc(L('Слов (passphrase)', 'Words (passphrase)')) + '</label><input id="pwg-words" type="number" min="3" max="8" value="4" class="input" style="' + PW_INPUT_STYLE + '"></div></div>' +
      '<div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:10px"><label><input id="pwg-lower" type="checkbox" checked> a-z</label><label><input id="pwg-upper" type="checkbox" checked> A-Z</label><label><input id="pwg-digits" type="checkbox" checked> 0-9</label><label><input id="pwg-symbols" type="checkbox" checked> !@#</label></div>' +
      '<input id="pwg-out" type="text" readonly style="' + PW_INPUT_STYLE + 'font-family:Consolas,monospace">' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="pwg-gen">' + A.esc(L('Сгенерировать', 'Generate')) + '</button><button class="btn primary" id="pwg-copy">' + A.esc(L('Копировать на 30 с', 'Copy for 30s')) + '</button><button class="btn" data-close>' + A.esc(L('Закрыть', 'Close')) + '</button></div>';
    pwModal(L('Генератор паролей', 'Password generator'), html, (wrap) => {
      const q = (id) => wrap.querySelector('#' + id);
      const gen = () => {
        const mode = q('pwg-mode').value; let out = '';
        if (mode === 'pronounceable') out = pwPronounceable(q('pwg-len').value);
        else if (mode === 'passphrase') out = pwPassphrase(q('pwg-words').value, '-', true);
        else out = pwGenerate(q('pwg-len').value, { lower: q('pwg-lower').checked, upper: q('pwg-upper').checked, digits: q('pwg-digits').checked, symbols: q('pwg-symbols').checked });
        q('pwg-out').value = out || '';
      };
      q('pwg-gen').addEventListener('click', gen);
      q('pwg-mode').addEventListener('change', gen);
      q('pwg-copy').addEventListener('click', async () => { if (!q('pwg-out').value) gen(); await pwCopySecure(A, q('pwg-out').value, L('Пароль скопирован. Буфер очистится через 30 секунд', 'Password copied. Clipboard will be cleared in 30 seconds')); });
      gen();
    });
  }
  function pwChangeMasterModal(done) {
    const A = PA();
    const html = pwField(L('Текущий master-пароль', 'Current master password'), 'pwc-old', '', 'password', '') + pwField(L('Новый master-пароль', 'New master password'), 'pwc-new', '', 'password', 'от 10 символов') + pwField(L('Повторите новый пароль', 'Repeat new password'), 'pwc-new2', '', 'password', '') + '<div class="small muted" style="margin-bottom:10px">' + A.esc(L('Минимум 10 символов и 3 типа символов. Vault будет перешифрован.', 'At least 10 characters and 3 character types. The vault will be re-encrypted.')) + '</div><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-close>' + A.esc(L('Отмена', 'Cancel')) + '</button><button class="btn primary" id="pwc-save">' + A.esc(L('Сменить', 'Change')) + '</button></div>';
    pwModal(L('Смена master-пароля', 'Change master password'), html, (wrap, close) => {
      wrap.querySelector('#pwc-save').addEventListener('click', async () => {
        const q = (id) => wrap.querySelector('#' + id);
        const oldP = q('pwc-old').value, newP = q('pwc-new').value, new2 = q('pwc-new2').value;
        const issue = pwMasterIssue(newP); if (issue) { A.toast(issue, 'error'); return; }
        if (newP !== new2) { A.toast(L('Новые пароли не совпадают', 'New passwords do not match'), 'error'); return; }
        let r; try { r = await A.invoke('vault:changePassword', { oldPassword: oldP, newPassword: newP }); } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
        q('pwc-old').value = ''; q('pwc-new').value = ''; q('pwc-new2').value = '';
        if (r && r.ok) { close(); A.toast(L('Master-пароль изменён', 'Master password changed'), 'ok'); if (done) done(); }
        else A.toast((r && r.error) || L('Не удалось сменить пароль', 'Failed to change password'), 'error');
      });
    });
  }
  function pwAuditModal() {
    const A = PA();
    (async () => {
      let r; try { r = await A.invoke('vault:audit'); } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
      if (!r || !r.ok) { A.toast((r && r.error) || L('Не удалось выполнить проверку', 'Audit failed'), 'error'); return; }
      const rowHtml = (e, extra) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid #ffffff14"><span>' + A.esc(e.title || e.url || e.username || 'Запись') + ' <span class="small muted">' + A.esc(e.username || '') + '</span></span><span class="small muted">' + A.esc(extra || '') + '</span></div>';
      const weak = (r.weak || []).map((x) => rowHtml(x, x.label || '')).join('') || '<div class="small muted">' + A.esc(L('Слабых паролей нет', 'No weak passwords')) + '</div>';
      const reused = (r.reused || []).map((x) => rowHtml(x, L('повтор', 'reused'))).join('') || '<div class="small muted">' + A.esc(L('Повторяющихся паролей нет', 'No reused passwords')) + '</div>';
      pwModal(L('Проверка паролей', 'Password audit'), '<div class="si-sect">' + A.esc(L('Слабые пароли', 'Weak passwords')) + ' (' + (r.weak || []).length + ')</div>' + weak + '<div class="si-sect" style="margin-top:12px">' + A.esc(L('Повторяющиеся пароли', 'Reused passwords')) + ' (' + (r.reused || []).length + ')</div>' + reused + '<div style="margin-top:12px;text-align:right"><button class="btn primary" data-close>' + A.esc(L('Закрыть', 'Close')) + '</button></div>');
    })();
  }
  function renderPasswords(el, tab) {
    const A = PA();
    async function draw() {
      try {
        const enabled = !!(A.state.settings.passwords && A.state.settings.passwords.enabled);
        if (!enabled) { mount(`<div class="page-head"><h1 class="page-title">${A.esc(L('Пароли', 'Passwords'))}</h1></div><div class="empty">${A.esc(L('Включите менеджер паролей в Настройки → QSDEC-инструменты.', 'Enable the password manager in Settings → QSDEC tools.'))}</div>`); return; }
        const st = (await A.invoke('vault:status')) || {};
        if (!st.exists) {
          const root = mount(`<div class="page-head"><h1 class="page-title">${A.esc(L('Создание хранилища паролей', 'Create password vault'))}</h1></div><div class="sect-card" style="padding:16px;max-width:480px"><div class="small muted" style="margin-bottom:10px">${A.esc(L('Минимум 10 символов и 3 типа символов: строчные, заглавные, цифры, символы.', 'At least 10 characters and 3 character types: lowercase, uppercase, digits, symbols.'))}</div><input id="pw-new1" class="input" type="password" placeholder="${A.esc(L('Master-пароль', 'Master password'))}" style="${PW_INPUT_STYLE}"><input id="pw-new2" class="input" type="password" placeholder="${A.esc(L('Повторите пароль', 'Repeat password'))}" style="${PW_INPUT_STYLE}"><button class="btn primary" id="pw-create">${A.esc(L('Создать хранилище', 'Create vault'))}</button></div>`);
          root.querySelector('#pw-create').addEventListener('click', async () => {
            const p1 = root.querySelector('#pw-new1').value, p2 = root.querySelector('#pw-new2').value;
            const issue = pwMasterIssue(p1); if (issue) { A.toast(issue, 'error'); return; }
            if (p1 !== p2) { A.toast(L('Пароли не совпадают', 'Passwords do not match'), 'error'); return; }
            const r = await A.invoke('vault:setup', { password: p1 });
            if (r && r.ok) { A.toast(L('Хранилище создано', 'Vault created'), 'ok'); draw(); } else A.toast((r && r.error) || L('Ошибка', 'Error'), 'error');
          });
          return;
        }
        if (!st.unlocked) {
          const root = mount(`<div class="page-head"><h1 class="page-title">${A.esc(L('Пароли', 'Passwords'))}</h1></div><div class="sect-card" style="padding:16px;max-width:460px"><div class="small muted" style="margin-bottom:8px">${A.esc(L('Хранилище заблокировано', 'Vault is locked'))}</div><input id="pw-unlock-in" class="input" type="password" placeholder="${A.esc(L('Master-пароль', 'Master password'))}" style="${PW_INPUT_STYLE}"><button class="btn primary" id="pw-unlock">${A.esc(L('Разблокировать', 'Unlock'))}</button></div>`);
          const unlock = async () => { const r = await A.invoke('vault:unlock', { password: root.querySelector('#pw-unlock-in').value }); if (r && r.ok) { root.querySelector('#pw-unlock-in').value = ''; draw(); } else A.toast((r && r.error) || L('Неверный пароль', 'Wrong password'), 'error'); };
          root.querySelector('#pw-unlock').addEventListener('click', unlock);
          root.querySelector('#pw-unlock-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') unlock(); });
          return;
        }
        const list = (await A.invoke('vault:list')) || [];
        const rows = list.map((e) => `<div class="row" data-id="${A.esc(e.id)}"><span class="row-icon">${A.svg('key', 16)}</span><div class="row-main"><div class="row-title">${A.esc(e.title || e.url || 'Запись')}${e.hasTotp ? ' <span class="small muted">TOTP</span>' : ''}</div><div class="small muted">${A.esc(e.username || '')}${e.url ? ' · ' + A.esc(e.url) : ''}${Array.isArray(e.tags) && e.tags.length ? ' · ' + A.esc(e.tags.join(', ')) : ''}</div></div><button class="btn small" data-pw="login">${A.esc(L('Логин', 'Login'))}</button><button class="btn small" data-pw="pass">${A.esc(L('Пароль', 'Password'))}</button><button class="btn small" data-pw="edit">${A.esc(L('Изменить', 'Edit'))}</button><button class="btn small" data-pw="del">${A.esc(L('Удалить', 'Delete'))}</button></div>`).join('');
        const root = mount(`<div class="page-head"><h1 class="page-title">${A.esc(L('Пароли', 'Passwords'))}</h1><div class="page-actions"><button class="btn primary" id="pw-add">${A.esc(L('Добавить', 'Add'))}</button><button class="btn" id="pw-gen">${A.esc(L('Генератор', 'Generator'))}</button><button class="btn" id="pw-audit">${A.esc(L('Проверка', 'Audit'))}</button><button class="btn" id="pw-import">${A.esc(L('Импорт CSV / Chrome', 'Import CSV / Chrome'))}</button><button class="btn" id="pw-change">${A.esc(L('Сменить master-пароль', 'Change master password'))}</button><button class="btn" id="pw-lock">${A.esc(L('Заблокировать', 'Lock'))}</button></div></div><div class="sect-card" style="padding:10px">${rows || `<div class="empty">${A.esc(L('Записей пока нет', 'No entries yet'))}</div>`}</div>`);
        root.querySelector('#pw-add').addEventListener('click', () => pwEntryModal(null, draw));
        root.querySelector('#pw-gen').addEventListener('click', pwGeneratorModal);
        root.querySelector('#pw-audit').addEventListener('click', pwAuditModal);
        root.querySelector('#pw-change').addEventListener('click', () => pwChangeMasterModal(draw));
        root.querySelector('#pw-lock').addEventListener('click', async () => { await A.invoke('vault:lock'); draw(); });
        root.querySelector('#pw-import').addEventListener('click', () => {
          const input = document.createElement('input'); input.type = 'file'; input.accept = '.csv,text/csv,text/plain';
          input.addEventListener('change', () => {
            const f = input.files && input.files[0]; if (!f) return; const reader = new FileReader();
            reader.onload = async () => {
              try {
                const rows2 = pwParseCsv(String(reader.result || '')); if (rows2.length < 1) { A.toast(L('Пустой CSV', 'Empty CSV'), 'error'); return; }
                const norm = (x) => String(x || '').trim().toLowerCase();
                const headRow = rows2[0].map(norm);
                const findCol = (names) => headRow.findIndex((h) => names.some((n) => h === n || h.includes(n)));
                let idx = { title: findCol(['title', 'name', 'название', 'заголовок']), url: findCol(['url', 'website', 'сайт', 'адрес', 'web']), username: findCol(['username', 'login', 'логин', 'user', 'email', 'почта']), password: findCol(['password', 'пароль']), note: findCol(['note', 'notes', 'заметка', 'комментарий']) };
                let body = rows2.slice(1);
                if (idx.password < 0) { idx = { title: 0, url: 1, username: 2, password: 3, note: 4 }; body = rows2; }
                const items = [];
                for (const r of body) { const pw = String(r[idx.password] || ''); if (!pw) continue; items.push({ title: String(r[idx.title] || '').slice(0, 120) || 'Импорт', url: String(r[idx.url] || '').slice(0, 400), username: String(r[idx.username] || '').slice(0, 200), password: pw, note: idx.note >= 0 ? String(r[idx.note] || '').slice(0, 1000) : '', tags: [] }); }
                let saved = 0, failed = 0;
                for (const item of items) { try { const res = await A.invoke('vault:save', item); if (res && res.ok) saved++; else failed++; } catch { failed++; } item.password = ''; }
                A.toast(L('Импортировано паролей: ', 'Passwords imported: ') + saved + (failed ? ' · ' + L('пропущено: ', 'skipped: ') + failed : ''), saved ? 'ok' : 'error', 5000);
                draw();
              } catch (err) { A.toast(L('Не удалось разобрать CSV', 'Failed to parse CSV'), 'error'); }
            };
            reader.readAsText(f);
          });
          input.click();
        });
        root.querySelectorAll('.row').forEach((row) => {
          const e = list.find((x) => x.id === row.dataset.id); if (!e) return;
          row.querySelector('[data-pw="login"]').addEventListener('click', async () => { await A.copyText(e.username || ''); A.toast(L('Логин скопирован', 'Login copied'), 'ok'); });
          row.querySelector('[data-pw="pass"]').addEventListener('click', async () => {
            try { const r = await A.invoke('vault:getSecret', { id: e.id }); if (r && r.ok && r.password) { await pwCopySecure(A, r.password, L('Пароль скопирован. Буфер очистится через 30 секунд', 'Password copied. Clipboard will be cleared in 30 seconds')); r.password = ''; } else A.toast((r && r.error) || L('Не удалось получить пароль', 'Failed to get password'), 'error'); } catch { A.toast(L('Ошибка', 'Error'), 'error'); }
          });
          row.querySelector('[data-pw="edit"]').addEventListener('click', async () => {
            try { const r = await A.invoke('vault:getEntry', { id: e.id }); if (r && r.ok && r.entry) { const entry = r.entry; pwEntryModal(entry, draw); entry.password = ''; entry.totpSecret = ''; } else A.toast((r && r.error) || L('Не удалось открыть запись', 'Failed to open entry'), 'error'); } catch { A.toast(L('Ошибка', 'Error'), 'error'); }
          });
          row.querySelector('[data-pw="del"]').addEventListener('click', async () => { const r = await A.invoke('vault:delete', { id: e.id }); if (r && r.ok) { A.toast(L('Удалено', 'Deleted'), 'ok'); draw(); } });
        });
      } catch (err) { try { A.toast(String((err && err.message) || err), 'error'); } catch {} }
    }
    pwExternalRedraw = draw; draw(); pwArmIdle(A);
  }

  PF.showProfileQr = async () => {
    const A = PA();
    const r = await A.invoke('profile:code');
    if (!r || !r.code) { A.toast(L('Не удалось сформировать код', 'Failed to build code'), 'error'); return; }
    if (r.code.length > 2200) { A.toast(L('Профиль слишком большой для QR — используйте файл или облако', 'Profile is too large for QR — use file or cloud'), 'error'); return; }
    if (typeof window.qrcode !== 'function' && window.QSDECLazy) { try { await QSDECLazy.load('qrcode'); } catch {} }
    let svgMarkup = '';
    try { const qr = window.qrcode(0, 'L'); qr.addData(r.code); qr.make(); svgMarkup = qr.createSvgTag({ cellSize: 5, margin: 2 }); } catch { A.toast(L('Ошибка QR', 'QR error'), 'error'); return; }
    const root = document.getElementById('modal-root'); if (!root) return;
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-card qr-card"><h3 class="modal-title">${A.esc(L('QR-код профиля', 'Profile QR code'))}</h3><div class="qr-wrap"><div class="qr-box">${svgMarkup}</div><div class="small muted" style="text-align:center">${A.esc(L('Отсканируйте на Android-версии для переноса профиля.', 'Scan in the Android app to transfer the profile.'))}</div></div><div class="modal-actions"><button class="btn" data-qr="close">${A.esc(L('Закрыть', 'Close'))}</button></div></div></div>`;
    const close = () => { document.removeEventListener('keydown', onKey, true); A.closeModal ? A.closeModal() : (root.innerHTML = ''); };
    const done = () => { document.removeEventListener('keydown', onKey, true); root.innerHTML = ''; };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(); } };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('[data-qr="close"]').addEventListener('click', done);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-backdrop')) done(); });
  };

  PF.importProfileCode = async () => {
    const A = PA();
    const res = await A.promptModal({ title: L('Импорт профиля из кода', 'Import profile from code'), okLabel: t('ok'), fields: [{ name: 'code', label: L('Код профиля', 'Profile code'), type: 'textarea', value: '' }] });
    if (!res || !String(res.code || '').trim()) return;
    const r = await A.invoke('profile:importCode', { code: String(res.code).trim() });
    if (r && r.ok) { A.toast(L('Профиль импортирован', 'Profile imported'), 'ok'); A.refreshAllInternalPages(); }
    else A.toast((r && r.error) || L('Ошибка импорта', 'Import failed'), 'error');
  };

  PF.toggleRecording = async () => {
    const A = PA();
    const existing = document.getElementById('record-overlay');
    if (existing && PF._recStop) { PF._recStop(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      A.toast(L('Запись экрана недоступна на этой платформе', 'Screen recording is unavailable on this platform'), 'error');
      return;
    }
    let stream;
    try {
      // audio: true запрашивает системный звук (Windows loopback); без него запись получается немой.
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    } catch (err) {
      if (err && err.name === 'NotAllowedError') return;
      A.toast((err && err.message) || L('Не удалось начать запись', 'Failed to start recording'), 'error');
      return;
    }
    const hasAudio = stream.getAudioTracks().length > 0;
    if (!hasAudio) {
      A.toast(L('Системный звук не захвачен — запись будет без звука. Проверьте устройства вывода Windows.', 'System audio was not captured — recording will be silent. Check Windows playback devices.'), 'error', 7000);
    }
    let rec;
    let chosenMime = '';
    try {
      const prefer = hasAudio
        ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        : ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      chosenMime = prefer.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      rec = new MediaRecorder(stream, chosenMime ? { mimeType: chosenMime } : undefined);
      if (rec.mimeType) chosenMime = rec.mimeType;
    } catch (err) {
      try { stream.getTracks().forEach((t) => t.stop()); } catch {}
      A.toast(L('MediaRecorder недоступен', 'MediaRecorder unavailable'), 'error');
      return;
    }
    const chunks = [];
    let timer = 0;
    let stopped = false;
    const ov = document.createElement('div');
    ov.id = 'record-overlay';
    ov.className = 'record-overlay';
    ov.innerHTML = `<span class="rec-dot"></span><span class="rec-label">${A.esc(L('Запись экрана', 'Screen recording'))}${hasAudio ? ' · ' + A.esc(L('звук', 'audio')) : ''}</span><span class="rec-time">00:00</span><button class="btn small-btn" data-rec-stop>${A.esc(L('Остановить', 'Stop'))}</button>`;
    document.body.appendChild(ov);
    const t0 = Date.now();
    timer = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      const el = ov.querySelector('.rec-time');
      if (el) el.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }, 1000);
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      try { if (rec.state !== 'inactive') rec.stop(); else { stream.getTracks().forEach((t) => t.stop()); ov.remove(); PF._recStop = null; } } catch { try { stream.getTracks().forEach((t) => t.stop()); } catch {}; ov.remove(); PF._recStop = null; }
    };
    PF._recStop = stop;
    const cleanup = () => { clearInterval(timer); try { stream.getTracks().forEach((t) => t.stop()); } catch {}; if (ov.parentNode) ov.remove(); PF._recStop = null; };
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onerror = () => { cleanup(); A.toast(L('Ошибка записи экрана', 'Screen recording error'), 'error'); };
    rec.onstop = async () => {
      cleanup();
      try {
        const finalMime = rec.mimeType || chosenMime || 'video/webm';
        const blob = new Blob(chunks, { type: finalMime });
        if (!blob.size) { A.toast(L('Пустая запись', 'Empty recording'), 'error'); return; }
        const buf = await blob.arrayBuffer();
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const baseName = 'qsdec-recording-' + stamp;
        const saveOnce = async () => A.invoke('recording:save', { data: buf, name: baseName, mime: finalMime });
        let r = await saveOnce();
        if (r && !r.ok && r.code && String(r.code).startsWith('VIDEO_DIR_')) {
          const askText = String(r.error || L('Папка для сохранения видео недоступна.', 'Video save folder is unavailable.')) + '\n\n' + L('Выбрать другую папку для сохранения видео?', 'Choose another folder for saving videos?');
          const choose = typeof A.confirmModal === 'function'
            ? await A.confirmModal({ title: L('Папка для видео недоступна', 'Video folder unavailable'), text: askText, okLabel: L('Выбрать папку…', 'Choose folder…'), danger: false })
            : window.confirm(askText);
          if (choose) {
            const ch = await A.invoke('video:chooseSaveFolder');
            if (ch && ch.ok) {
              if (ch.settings) A.applySettings(ch.settings, { external: false });
              r = await saveOnce();
            } else if (ch && !ch.canceled) {
              A.toast((ch && ch.error) || L('Не удалось выбрать папку', 'Failed to choose folder'), 'error', 7000);
              return;
            } else return;
          } else return;
        }
        if (r && r.ok) A.toast(L('Запись сохранена', 'Recording saved') + ' (' + String(r.ext || '').replace(/^\./, '') + '): ' + r.path, 'ok', 8000);
        else A.toast((r && r.error) || L('Не удалось сохранить запись', 'Failed to save recording'), 'error', 7000);
      } catch (err) {
        A.toast((err && err.message) || L('Не удалось сохранить запись', 'Failed to save recording'), 'error');
      }
    };
    ov.querySelector('[data-rec-stop]').addEventListener('click', stop);
    stream.getVideoTracks().forEach((track) => track.addEventListener('ended', stop));
    try { rec.start(1000); } catch { cleanup(); A.toast(L('Не удалось начать запись', 'Failed to start recording'), 'error'); }
  };

  let aiMicRec = null;
  function startAiMic(inputEl, onResult) {
    const A = PA();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { A.toast(L('Распознавание речи недоступно в этой сборке', 'Speech recognition is not available in this build'), 'error'); return; }
    try {
      if (aiMicRec) { try { aiMicRec.stop(); } catch {} aiMicRec = null; return; }
      const rec = new SR();
      rec.lang = (document.documentElement.lang || 'ru-RU').toLowerCase().startsWith('en') ? 'en-US' : 'ru-RU';
      rec.interimResults = false; rec.maxAlternatives = 1; rec.continuous = false;
      rec.onresult = (ev) => { let txt = ''; for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript; txt = txt.trim(); if (txt) onResult(txt); };
      rec.onerror = () => { A.toast(L('Не удалось распознать речь', 'Speech recognition failed'), 'error'); aiMicRec = null; };
      rec.onend = () => { aiMicRec = null; };
      aiMicRec = rec; rec.start();
      A.toast(L('Говорите…', 'Speak…'));
    } catch { A.toast(L('Не удалось запустить микрофон', 'Could not start microphone'), 'error'); }
  }
  PF.sendAiQuestion = (q, view) => sendAiQuestion(q, view);
  PF.setAiPageContext = (ctx) => { aiChat.pageContext = ctx; refreshAiViews(); };
  PF.getAiMessages = () => aiChat.messages.slice();

  window.PF = PF;
  window.Pages = window.Pages || {};
  window.Pages.renderPasswords = renderPasswords;
})();
