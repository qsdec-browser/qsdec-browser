/* QSDEC Browser 1.1.0 — инструменты, ИИ, медиа, автоматизация */
'use strict';
(function () {
  const A = () => window.PA;
  const L = (ru, en) => ((window.PA && PA.state && PA.state.lang === 'en') ? en : ru);
  const esc = (s) => PA.esc(s == null ? '' : s);
  const svg = (n, s) => PA.svg(n, s || 16);
  const S = () => ((window.PA && PA.state && PA.state.settings) || {});
  const V = () => (S().v11 || {});
  const inv = (c, ...a) => PA.invoke(c, ...a);
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const V11 = window.V11 || (window.V11 = {});
  const modal = (h, o) => V11.modal(h, o);
  const head = (t) => V11.head(t);
  const toast = (m, k) => V11.toast(m, k);
  const save = (p) => V11.save(p);
  const activeTab = () => { try { return PA.activeWebTab(); } catch { return null; } };
  const hostOf = (u) => { try { return PA.hostOf(u); } catch { return ''; } };
  const ni = (u) => PA.normalizeInput(u) || u;

  async function saveNote(title, body, url) {
    const host = url ? hostOf(url) : null;
    const note = { id: PA.uid(), title: title || L('Заметка', 'Note'), body: body || '', host, url: url || null, createdAt: Date.now(), updatedAt: Date.now() };
    const r = await PA.noteSaveNow(note);
    if (r) { toast(L('Сохранено в заметки', 'Saved to notes'), 'ok'); try { PA.refreshInternalRoute('notes'); } catch {} }
    return r;
  }
  window.V11SaveNote = saveNote;

  // ============ Внешний вид ============
  V11.act_wp_upload = function () {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.style.display = 'none'; document.body.appendChild(inp);
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0]; try { inp.remove(); } catch {}
      if (!f) return;
      if (f.size > 3 * 1024 * 1024) { toast(L('Файл больше 3 МБ', 'File exceeds 3 MB'), 'error'); return; }
      const rd = new FileReader();
      rd.onload = async () => { await save({ ui: { sidebarBg: String(rd.result || '') } }); toast(L('Фон боковой панели установлен', 'Sidebar background set'), 'ok'); try { PA.rerenderSettings(); } catch {} };
      rd.readAsDataURL(f);
    });
    inp.click();
  };
  V11.act_wp_clear = async function () { await save({ ui: { sidebarBg: '' } }); try { PA.rerenderSettings(); } catch {} toast(L('Фон убран', 'Background removed')); };
  V11.act_theme_reset = async function () { await save({ ui: { theme: { accent: '', accent2: '' } } }); try { PA.applyTheme(); } catch {} V11.applyUi(); try { PA.rerenderSettings(); } catch {} toast(L('Цвета сброшены к теме', 'Theme colors reset'), 'ok'); };

  // ============ Инструменты: центр ============
  const TOOLS = [
    ['clip', L('История буфера обмена', 'Clipboard history'), 'notes'],
    ['cookies', L('Менеджер cookies', 'Cookie manager'), 'shield'],
    ['ocr', L('OCR скриншота экрана', 'Screen OCR'), 'eye'],
    ['gallery', L('Галерея скриншотов', 'Screenshot gallery'), 'camera'],
    ['fullshot', L('Снимок всей страницы', 'Full-page screenshot'), 'camera'],
    ['videoframe', L('Кадр из видео', 'Video frame'), 'play'],
    ['audio', L('Извлечь аудио из медиа', 'Extract audio'), 'audio'],
    ['pip', L('Мини-плеер (PiP)', 'Picture-in-Picture'), 'play'],
    ['calendar', L('Календарь-архив', 'Calendar archive'), 'clock'],
    ['pdf', L('Аннотации к PDF', 'PDF annotations'), 'notes'],
    ['versions', L('Версии заметок', 'Note versions'), 'history'],
    ['macros', L('Запись макросов', 'Macro recorder'), 'bolt'],
    ['eyedrop', L('Пипетка', 'Eyedropper'), 'eye'],
    ['ruler', L('Линейка', 'Ruler'), 'sliders'],
    ['docchat', L('ИИ: чат с документом', 'AI: chat with document'), 'ai'],
    ['hihist', L('ИИ: поиск по истории', 'AI: history search'), 'search'],
    ['daysum', L('ИИ: сводка дня', 'AI: day summary'), 'ai'],
    ['textedit', L('ИИ: редактор текста', 'AI: text editor'), 'edit'],
    ['tabsai', L('ИИ: по открытым вкладкам', 'AI: across open tabs'), 'tabs'],
    ['transcribe', L('Транскрипция видео/аудио', 'Transcription'), 'audio'],
    ['containers', L('Контейнеры сайтов', 'Site containers'), 'shield'],
    ['cookies', L('Менеджер cookies', 'Cookie manager'), 'shield'],
    ['tasks', L('Диспетчер задач', 'Task manager'), 'sliders'],
    ['stats', L('Статистика блокировок', 'Blocking statistics'), 'shield'],
    ['watch', L('Слежение за страницами', 'Page watch'), 'clock'],
    ['schedules', L('Задачи по расписанию', 'Scheduled tasks'), 'clock'],
    ['rules', L('Правила для сайтов', 'Site rules'), 'sliders'],
    ['quickcmd', L('Быстрые команды', 'Quick commands'), 'bolt'],
    ['cert', L('Сертификат сайта', 'Site certificate'), 'lock'],
    ['profiles', L('Расписание профилей', 'Profile schedule'), 'private'],
    ['readlater', L('Отложенное чтение', 'Read later'), 'clock'],
    ['rss', L('RSS-лента', 'RSS reader'), 'globe'],
  ];
  V11.openToolsHub = function () {
    const seen = new Set(); const items = TOOLS.filter((t) => { if (seen.has(t[0])) return false; seen.add(t[0]); return true; });
    const grid = items.map(([id, label, ic]) => '<button class="v11-tool-btn" data-v11-tool="' + id + '">' + svg(ic, 18) + '<span>' + esc(label) + '</span></button>').join('');
    const m = modal(head(L('Инструменты QSDEC', 'QSDEC tools')) + '<div class="v11-tools-grid">' + grid + '</div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    qa('[data-v11-tool]', m.card).forEach((b) => b.addEventListener('click', () => { const id = b.dataset.v11Tool; m.close(); try { const fn = V11['tool_' + id]; if (fn) fn(); else toast(L('Инструмент недоступен', 'Tool unavailable'), 'error'); } catch (e) { console.error(e); toast(String(e.message || e), 'error'); } }));
  };
  V11.act_hub = () => V11.openToolsHub();

  // ============ Буфер обмена ============
  V11.act_clip = function () {
    const draw = async (query) => {
      const list = await inv('clipHistory:list', { query: query || '' });
      const rows = (Array.isArray(list) ? list : []).map((x, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-text">' + esc(String(x.text || '').slice(0, 400)) + '</div><div class="v11-row-sub">' + esc(new Date(x.ts).toLocaleString()) + '</div></div><button class="btn small-btn" data-v11-clip-copy="' + i + '">' + esc(L('Копировать', 'Copy')) + '</button><button class="btn small-btn danger" data-v11-clip-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('');
      const box = q('#v11-clip-list'); if (box) box.innerHTML = rows || '<div class="small muted">' + esc(L('История буфера пуста', 'Clipboard history is empty')) + '</div>';
      qa('#v11-clip-list [data-v11-clip-copy]').forEach((b) => b.addEventListener('click', async () => { const idx = Number(b.dataset.v11ClipCopy); const r = await inv('clipHistory:copy', { index: idx }); if (r && r.ok) toast(L('Скопировано', 'Copied'), 'ok'); }));
      qa('#v11-clip-list [data-v11-clip-del]').forEach((b) => b.addEventListener('click', async () => { await inv('clipHistory:delete', { index: Number(b.dataset.v11ClipDel) }); draw(q('#v11-clip-q') ? q('#v11-clip-q').value : ''); }));
    };
    const m = modal(head(L('История буфера обмена', 'Clipboard history')) + '<div class="modal-text"><input class="input" id="v11-clip-q" placeholder="' + esc(L('Поиск…', 'Search…')) + '"></div><div class="v11-list" id="v11-clip-list"></div><div class="modal-actions"><button class="btn danger" data-v11-clip-clear>' + esc(L('Очистить всё', 'Clear all')) + '</button><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    draw('');
    const inp = q('#v11-clip-q', m.card); inp.addEventListener('input', () => { clearTimeout(inp._t); inp._t = setTimeout(() => draw(inp.value), 200); });
    q('[data-v11-clip-clear]', m.card).addEventListener('click', async () => { await inv('clipHistory:clear'); draw(''); });
  };

  // ============ Cookies ============
  function act_cookies() {
    let lastQ = '';
    const draw = async (query) => {
      lastQ = query || '';
      const r = await inv('cookies:list', { query: lastQ });
      const rows = (r && r.cookies || []).map((c, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(c.name) + ' <span class="small muted">' + esc(c.domain + (c.path || '')) + '</span></div><div class="v11-row-sub">' + esc(String(c.value || '').slice(0, 90)) + (c.secure ? ' · Secure' : '') + (c.httpOnly ? ' · HttpOnly' : '') + '</div></div><button class="btn small-btn danger" data-v11-ck-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('');
      const box = q('#v11-ck-list'); if (box) box.innerHTML = rows || '<div class="small muted">' + esc(L('Cookies не найдены', 'No cookies')); 
      q('.v11-ck-total') && (q('.v11-ck-total').textContent = L('Всего cookies: ', 'Total cookies: ') + ((r && r.total) || 0));
      qa('#v11-ck-list [data-v11-ck-del]').forEach((b) => b.addEventListener('click', async () => { const c = (r.cookies || [])[Number(b.dataset.v11CkDel)]; if (!c) return; await inv('cookies:delete', { cookie: c }); draw(lastQ); toast(L('Cookie удалён', 'Cookie removed'), 'ok'); }));
    };
    const tab = activeTab(); const curHost = tab ? hostOf(tab.url) : '';
    const m = modal(head(L('Менеджер cookies', 'Cookie manager')) + '<div class="modal-text"><input class="input" id="v11-ck-q" placeholder="' + esc(L('Фильтр по домену или имени…', 'Filter by domain or name…')) + '"></div><div class="v11-ck-bar small muted"><span class="v11-ck-total"></span>' + (curHost ? ' <button class="btn small-btn" data-v11-ck-host>' + esc(L('Очистить cookies текущего сайта (', 'Clear current site cookies (') + curHost + ')') + '</button>' : '') + '</div><div class="v11-list" id="v11-ck-list"></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    draw('');
    const inp = q('#v11-ck-q', m.card); inp.addEventListener('input', () => { clearTimeout(inp._t); inp._t = setTimeout(() => draw(inp.value), 250); });
    const hb = q('[data-v11-ck-host]', m.card); if (hb) hb.addEventListener('click', async () => { const r = await inv('cookies:clearHost', { host: curHost }); toast(L('Удалено cookies: ', 'Cookies removed: ') + ((r && r.removed) || 0), 'ok'); draw(lastQ); });
  }
  V11.act_cookies = act_cookies; V11.tool_cookies = act_cookies;

  // ============ OCR ============
  V11.tool_ocr = async function () {
    const ok = await PA.confirmModal({ title: L('Распознать текст с экрана?', 'Recognize screen text?'), text: L('Будет сделан снимок экрана и выполнен OCR. Продолжить?', 'A screenshot of the screen will be captured and processed with OCR. Continue?'), okLabel: L('Продолжить', 'Continue') });
    if (!ok) return;
    toast(L('Распознаю экран…', 'Recognizing screen…'));
    const r = await inv('v11:ocrScreen');
    if (!r || !r.ok) { toast((r && r.error) || L('OCR недоступен', 'OCR unavailable'), 'error', 6000); return; }
    const m = modal(head(L('OCR экрана', 'Screen OCR')) + '<textarea class="textarea" id="v11-ocr-text" rows="12">' + esc(r.text || '') + '</textarea><div class="small muted" style="margin-top:6px">' + esc(L('Скриншот сохранён: ', 'Screenshot saved: ') + (r.file || '')) + '</div><div class="modal-actions"><button class="btn" data-v11-ocr-copy>' + esc(L('Копировать текст', 'Copy text')) + '</button><button class="btn primary" data-v11-ocr-note>' + esc(L('В заметки', 'Save to notes')) + '</button><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    q('[data-v11-ocr-copy]', m.card).addEventListener('click', async () => { await PA.copyText(q('#v11-ocr-text').value); toast(L('Текст скопирован', 'Text copied'), 'ok'); });
    q('[data-v11-ocr-note]', m.card).addEventListener('click', async () => { await saveNote(L('OCR экрана', 'Screen OCR'), q('#v11-ocr-text').value, ''); m.close(); });
  };

  // ============ Скриншоты ============
  V11.tool_fullshot = async function () {
    const tab = activeTab(); if (!tab || tab.wcId == null) { toast(L('Откройте веб-страницу', 'Open a web page')); return; }
    toast(L('Делаю снимок всей страницы…', 'Capturing full page…'));
    const r = await inv('media:fullScreenshot', { wcId: tab.wcId });
    if (r && r.ok) { toast(L('Снимок сохранён: ', 'Screenshot saved: ') + r.path, 'ok', 6000); V11.tool_gallery(); } else toast((r && r.error) || L('Не удалось сделать снимок', 'Capture failed'), 'error');
  };
  V11.tool_gallery = async function () {
    const list = await inv('v11:screenshots:list');
    const arr = Array.isArray(list) ? list : [];
    const thumbs = await Promise.all(arr.slice(0, 36).map(async (f) => { let u = ''; try { u = await inv('v11:fileDataUrl', { path: f.path }); } catch {} return '<div class="v11-shot"><div class="v11-shot-img">' + (u ? '<img src="' + u + '" alt="">' : svg('camera', 22)) + '</div><div class="v11-shot-name">' + esc(f.name) + '</div><div class="v11-shot-acts"><button class="btn tiny" data-v11-shot-open="' + esc(f.path) + '">' + esc(L('Открыть', 'Open')) + '</button><button class="btn tiny danger" data-v11-shot-del="' + esc(f.path) + '">' + esc(L('Удалить', 'Delete')) + '</button></div></div>'; }));
    const m = modal(head(L('Галерея скриншотов', 'Screenshot gallery')) + '<div class="v11-gallery">' + (thumbs.join('') || '<div class="small muted">' + esc(L('Скриншотов пока нет', 'No screenshots yet')) + '</div>') + '</div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    qa('[data-v11-shot-open]', m.card).forEach((b) => b.addEventListener('click', () => { inv('v11:openPath', { path: b.dataset.v11ShotOpen }); }));
    qa('[data-v11-shot-del]', m.card).forEach((b) => b.addEventListener('click', async () => { await inv('v11:screenshots:delete', { path: b.dataset.v11ShotDel }); m.close(); V11.tool_gallery(); }));
  };
  V11.tool_videoframe = async function () {
    const tab = activeTab(); if (!tab || !tab.webview) { toast(L('Откройте страницу с видео', 'Open a page with video')); return; }
    let rect = null;
    try { rect = await tab.webview.executeJavaScript('(()=>{const v=document.querySelector("video"); if(!v) return null; const r=v.getBoundingClientRect(); if(r.width<40||r.height<40) return null; return {x:Math.max(0,Math.round(r.left)),y:Math.max(0,Math.round(r.top)),width:Math.round(Math.min(r.width, window.innerWidth-r.left)),height:Math.round(Math.min(r.height, window.innerHeight-r.top))};})()', true); } catch {}
    if (!rect) { toast(L('На странице нет видимого видео', 'No visible video on the page')); return; }
    try {
      const img = await tab.webview.capturePage({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      if (!img || img.isEmpty()) throw new Error(L('Пустой кадр', 'Empty frame'));
      const dataUrl = img.toDataURL();
      const r = await inv('v11:saveImage', { dataUrl, prefix: 'frame' });
      if (r && r.ok) { toast(L('Кадр сохранён: ', 'Frame saved: ') + r.path, 'ok', 6000); V11.tool_gallery(); } else toast((r && r.error) || L('Ошибка сохранения', 'Save failed'), 'error');
    } catch (e) { toast(L('Не удалось захватить кадр: ', 'Frame capture failed: ') + String(e.message || e), 'error'); }
  };
  function mediaUrls(tab) {
    return tab.webview.executeJavaScript('(()=>{const out=[];const seen=new Set();const add=(u)=>{if(!u)return;try{const abs=new URL(u,location.href).href;if(!/^https?:/i.test(abs)||seen.has(abs))return;seen.add(abs);out.push(abs);}catch{}};document.querySelectorAll("video,audio").forEach((m)=>{if(m.currentSrc)add(m.currentSrc);if(m.src)add(m.src);m.querySelectorAll("source[src]").forEach((s)=>add(s.src));});document.querySelectorAll("a[href]").forEach((a)=>{const h=(a.href||"").toLowerCase().split("?")[0].split("#")[0];if(/\.(mp4|webm|mkv|mp3|m4a|wav|ogg|flac)$/.test(h))add(a.href);});return out.slice(0,30);})()', true).catch(() => []);
  }
  V11.tool_audio = async function () {
    const tab = activeTab(); if (!tab || !tab.webview) { toast(L('Откройте страницу с видео или аудио', 'Open a page with video or audio')); return; }
    const urls = await mediaUrls(tab);
    if (!urls || !urls.length) { toast(L('Медиа на странице не найдено', 'No media found on the page')); return; }
    const rows = urls.map((u, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-sub" style="word-break:break-all">' + esc(u) + '</div></div><button class="btn small-btn" data-v11-au="' + i + '">' + esc(L('Извлечь звук', 'Extract audio')) + '</button><button class="btn small-btn" data-v11-au-tr="' + i + '">' + esc(L('Распознать', 'Transcribe')) + '</button></div>').join('');
    const m = modal(head(L('Медиа на странице: звук и транскрипция', 'Page media: audio & transcription')) + '<div class="v11-list">' + rows + '</div><div class="set-hint">' + esc(L('Для MP4/WebM нужен ffmpeg (путь в настройках → Инструменты), для распознавания — whisper-cli и модель. Прямые mp4/mp3 скачиваются без конвертации.', 'MP4/WebM need ffmpeg (path in Settings → Tools); transcription needs whisper-cli and a model. Direct mp4/mp3 are saved as is.')) + '</div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const run = async (url, transcribe) => {
      toast(transcribe ? L('Извлекаю звук и распознаю…', 'Extracting audio and transcribing…') : L('Извлекаю звук…', 'Extracting audio…'), 'info', 6000);
      const r = await inv('v11:extractAudio', { url });
      if (!r || !r.ok) { toast((r && r.error) || L('Не удалось извлечь звук', 'Audio extraction failed'), 'error', 7000); return; }
      if (!transcribe) { toast(L('Аудио сохранено: ', 'Audio saved: ') + r.path, 'ok', 6000); return; }
      const tr = await inv('v11:transcribePath', { path: r.path });
      if (!tr || !tr.ok) { toast((tr && tr.error) || L('Ошибка транскрипции', 'Transcription failed'), 'error', 7000); return; }
      const mm = modal(head(L('Транскрипция', 'Transcription')) + '<textarea class="textarea" id="v11-tr-text" rows="14">' + esc(tr.text || '') + '</textarea><div class="modal-actions"><button class="btn" data-v11-tr-copy>' + esc(L('Копировать', 'Copy')) + '</button><button class="btn primary" data-v11-tr-note>' + esc(L('В заметки', 'Save to notes')) + '</button><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
      if (mm) { q('[data-v11-tr-copy]', mm.card).addEventListener('click', async () => { await PA.copyText(q('#v11-tr-text').value); toast(L('Скопировано', 'Copied'), 'ok'); }); q('[data-v11-tr-note]', mm.card).addEventListener('click', async () => { await saveNote(L('Транскрипция', 'Transcription'), q('#v11-tr-text').value, tab.url); mm.close(); }); }
    };
    qa('[data-v11-au]', m.card).forEach((b) => b.addEventListener('click', () => run(urls[Number(b.dataset.v11Au)], false)));
    qa('[data-v11-au-tr]', m.card).forEach((b) => b.addEventListener('click', () => run(urls[Number(b.dataset.v11AuTr)], true)));
  };
  V11.tool_pip = async function () {
    const tab = activeTab(); if (!tab || !tab.webview) { toast(L('Откройте страницу с видео', 'Open a page with video')); return; }
    try {
      const res = await tab.webview.executeJavaScript('(async()=>{const v=document.querySelector("video"); if(!v) return "no"; try{ if(document.pictureInPictureElement){ await document.exitPictureInPicture(); return "off"; } await v.requestPictureInPicture(); return "on"; }catch(e){ return "err:"+e.message; }})()', true);
      if (res === 'no') toast(L('Видео на странице не найдено', 'No video found')); else if (res === 'on') toast(L('Мини-плеер включён', 'Picture-in-Picture on'), 'ok'); else if (res === 'off') toast(L('Мини-плеер выключен', 'Picture-in-Picture off')); else toast(L('PiP недоступен: ', 'PiP unavailable: ') + String(res).slice(0, 120), 'error');
    } catch (e) { toast(L('PiP недоступен', 'PiP unavailable'), 'error'); }
  };

  // ============ Календарь-архив ============
  V11.openCalendar = async function () {
    const all = await inv('history:list', { limit: 20000 });
    const hist = Array.isArray(all) ? all : [];
    const byDay = new Map();
    for (const h of hist) { const d = new Date(h.visitedAt); const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); if (!byDay.has(key)) byDay.set(key, []); byDay.get(key).push(h); }
    let cur = new Date(); cur.setDate(1);
    const m = modal(head(L('Календарь-архив истории', 'History calendar archive')) + '<div id="v11-cal-body"></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const paint = () => {
      const y = cur.getFullYear(); const mo = cur.getMonth();
      const first = new Date(y, mo, 1); const startDow = (first.getDay() + 6) % 7; const days = new Date(y, mo + 1, 0).getDate();
      const title = first.toLocaleDateString(PA.state.lang === 'en' ? 'en-GB' : 'ru-RU', { month: 'long', year: 'numeric' });
      let cells = ''; for (let i = 0; i < startDow; i++) cells += '<div class="v11-cal-cell empty"></div>';
      for (let d = 1; d <= days; d++) { const key = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'); const n = (byDay.get(key) || []).length; cells += '<button class="v11-cal-cell' + (n ? ' has' : '') + '" data-v11-cal-day="' + key + '"><span>' + d + '</span>' + (n ? '<i>' + n + '</i>' : '') + '</button>'; }
      const body = q('#v11-cal-body', m.card);
      body.innerHTML = '<div class="v11-cal-nav"><button class="btn small-btn" data-v11-cal-prev>‹</button><b>' + esc(title) + '</b><button class="btn small-btn" data-v11-cal-next>›</button></div><div class="v11-cal-grid">' + cells + '</div><div id="v11-cal-list" class="v11-list"></div>';
      q('[data-v11-cal-prev]', body).addEventListener('click', () => { cur.setMonth(cur.getMonth() - 1); paint(); });
      q('[data-v11-cal-next]', body).addEventListener('click', () => { cur.setMonth(cur.getMonth() + 1); paint(); });
      qa('[data-v11-cal-day]', body).forEach((b) => b.addEventListener('click', () => {
        const list = (byDay.get(b.dataset.v11CalDay) || []).slice().sort((a, c2) => c2.visitedAt - a.visitedAt);
        q('#v11-cal-list', body).innerHTML = list.length ? list.map((h) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(h.title || h.url) + '</div><div class="v11-row-sub">' + esc(new Date(h.visitedAt).toLocaleTimeString() + ' · ' + h.url) + '</div></div><button class="btn small-btn" data-v11-cal-open="' + esc(h.url) + '">' + esc(L('Открыть', 'Open')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('За этот день записей нет', 'No entries for this day')) + '</div>';
        qa('#v11-cal-list [data-v11-cal-open]', body).forEach((x) => x.addEventListener('click', () => { m.close(); PA.navigateActiveTab(x.dataset.v11CalOpen); }));
      }));
    };
    paint();
  };
  V11.tool_calendar = () => V11.openCalendar();

  // ============ PDF-аннотации ============
  V11.tool_pdf = function () {
    const KEY = 'qsdec_pdf_notes';
    const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
    const write = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} };
    const tab = activeTab();
    const paint = (m) => {
      const list = read();
      q('#v11-pdf-list', m.card).innerHTML = list.length ? list.map((x) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc((x.url || '').slice(0, 120)) + ' · ' + esc(L('стр. ', 'p. ') + x.page) + '</div><div class="v11-row-sub">' + esc(x.quote || '') + (x.text ? ' — ' + esc(x.text) : '') + '</div></div><button class="btn small-btn" data-v11-pdf-open="' + esc(x.id) + '">' + esc(L('Открыть', 'Open')) + '</button><button class="btn small-btn danger" data-v11-pdf-del="' + esc(x.id) + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Аннотаций пока нет', 'No annotations yet')) + '</div>';
      qa('[data-v11-pdf-del]', m.card).forEach((b) => b.addEventListener('click', () => { write(read().filter((x) => x.id !== b.dataset.v11PdfDel)); paint(m); }));
      qa('[data-v11-pdf-open]', m.card).forEach((b) => b.addEventListener('click', () => { const x = read().find((y) => y.id === b.dataset.v11PdfOpen); if (x && x.url) { m.close(); PA.navigateActiveTab(x.url); } }));
    };
    const m = modal(head(L('Аннотации к PDF', 'PDF annotations')) + '<div class="v11-form"><input class="input" id="v11-pdf-url" placeholder="URL или путь к PDF" value="' + esc(tab ? tab.url : '') + '"><div style="display:flex;gap:8px"><input class="input" id="v11-pdf-page" style="width:110px" placeholder="' + esc(L('Страница', 'Page')) + '" value="1"><input class="input" id="v11-pdf-quote" style="flex:1" placeholder="' + esc(L('Цитата (необязательно)', 'Quote (optional)')) + '"></div><textarea class="textarea" id="v11-pdf-text" rows="3" placeholder="' + esc(L('Комментарий к аннотации…', 'Annotation comment…')) + '"></textarea><button class="btn primary" id="v11-pdf-add">' + esc(L('Добавить аннотацию', 'Add annotation')) + '</button></div><div class="v11-list" id="v11-pdf-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    q('#v11-pdf-add', m.card).addEventListener('click', () => {
      const url = q('#v11-pdf-url', m.card).value.trim(); const page = q('#v11-pdf-page', m.card).value.trim(); const quote = q('#v11-pdf-quote', m.card).value.trim(); const text = q('#v11-pdf-text', m.card).value.trim();
      if (!url && !text) { toast(L('Укажите PDF или комментарий', 'Specify a PDF or a comment')); return; }
      const list = read(); list.unshift({ id: PA.uid(), url, page: page || '1', quote, text, ts: Date.now() }); write(list);
      q('#v11-pdf-quote', m.card).value = ''; q('#v11-pdf-text', m.card).value = ''; paint(m); toast(L('Аннотация добавлена', 'Annotation added'), 'ok');
    });
  };

  // ============ Версии заметок ============
  V11.openNoteVersions = function () {
    const notes = PA.state.notes || [];
    const sel = '<select class="select" id="v11-nv-sel">' + notes.map((n) => '<option value="' + esc(n.id) + '">' + esc(n.title || (n.body || '').trim().split('\n')[0].slice(0, 50) || L('Без названия', 'Untitled')) + '</option>').join('') + '</select>';
    const m = modal(head(L('Версии заметок', 'Note versions')) + '<div class="v11-form">' + (notes.length ? sel : '<div class="small muted">' + esc(L('Заметок нет', 'No notes')) + '</div>') + '</div><div class="v11-list" id="v11-nv-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const paint = () => {
      const id = q('#v11-nv-sel', m.card) ? q('#v11-nv-sel', m.card).value : '';
      const list = V11.getNoteVersions ? V11.getNoteVersions(id) : [];
      q('#v11-nv-list', m.card).innerHTML = list.length ? list.map((v, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(new Date(v.ts).toLocaleString()) + '</div><div class="v11-row-sub">' + esc(String(v.body || '').replace(/\s+/g, ' ').slice(0, 180)) + '</div></div><button class="btn small-btn" data-v11-nv-restore="' + i + '">' + esc(L('Восстановить', 'Restore')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Версий пока нет — они сохраняются по мере редактирования.', 'No versions yet — they are saved while you edit.')) + '</div>';
      qa('[data-v11-nv-restore]', m.card).forEach((b) => b.addEventListener('click', async () => {
        const v = list[Number(b.dataset.v11NvRestore)]; const note = (PA.state.notes || []).find((n) => n.id === id); if (!v || !note) return;
        const ok = await PA.confirmModal({ title: L('Восстановить версию?', 'Restore version?'), text: L('Текущий текст заметки будет заменён.', 'Current note text will be replaced.'), okLabel: L('Восстановить', 'Restore') });
        if (!ok) return;
        note.title = v.title || note.title; note.body = v.body || ''; note.updatedAt = Date.now();
        await PA.noteSaveNow(note); try { PA.refreshInternalRoute('notes'); } catch {} toast(L('Версия восстановлена', 'Version restored'), 'ok'); m.close();
      }));
    };
    if (notes.length) { const s = q('#v11-nv-sel', m.card); s.addEventListener('change', paint); paint(); } else q('#v11-nv-list', m.card).innerHTML = '';
  };
  V11.tool_versions = () => V11.openNoteVersions();
  V11.act_versions = () => V11.openNoteVersions();

  // ============ Макросы ============
  V11.macro = { active: false, steps: [], tabId: null };
  function macroRead() { try { const a = JSON.parse(localStorage.getItem('qsdec_macros') || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
  function macroWrite(l) { try { localStorage.setItem('qsdec_macros', JSON.stringify(l)); } catch {} }
  async function macroSetDataset(on) {
    for (const tab of (PA.state.tabs || [])) { if (tab && tab.webview) { try { await tab.webview.executeJavaScript('document.documentElement.dataset.qsdecMacro=' + JSON.stringify(on ? '1' : '0'), true); } catch {} } }
  }
  V11.tool_macros = function () {
    const paint = (m) => {
      const list = macroRead();
      q('#v11-mac-list', m.card).innerHTML = list.length ? list.map((x, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(x.name) + '</div><div class="v11-row-sub">' + esc(L('шагов: ', 'steps: ') + (x.steps || []).length) + '</div></div><button class="btn small-btn" data-v11-mac-run="' + i + '">' + esc(L('Запустить', 'Run')) + '</button><button class="btn small-btn danger" data-v11-mac-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Макросов пока нет', 'No macros yet')) + '</div>';
      q('#v11-mac-status', m.card).textContent = V11.macro.active ? L('Идёт запись… шагов: ', 'Recording… steps: ') + V11.macro.steps.length : L('Запись остановлена.', 'Recording stopped.');
      qa('[data-v11-mac-del]', m.card).forEach((b) => b.addEventListener('click', () => { const l = macroRead(); l.splice(Number(b.dataset.v11MacDel), 1); macroWrite(l); paint(m); }));
      qa('[data-v11-mac-run]', m.card).forEach((b) => b.addEventListener('click', () => { const mac = macroRead()[Number(b.dataset.v11MacRun)]; if (mac) playMacro(mac); }));
    };
    const playMacro = async (mac) => {
      const tab = activeTab(); if (!tab || !tab.webview) { toast(L('Откройте страницу для запуска макроса', 'Open a page to run the macro')); return; }
      toast(L('Запуск макроса: ', 'Running macro: ') + mac.name, 'info');
      for (const s of mac.steps || []) {
        try {
          if (s.type === 'nav') { tab.webview.loadURL(s.url); await new Promise((r) => setTimeout(r, 3000)); continue; }
          if (s.type === 'wait') { await new Promise((r) => setTimeout(r, Math.min(10000, Number(s.ms) || 500))); continue; }
          if (s.type === 'click') { await tab.webview.executeJavaScript('(()=>{const e=document.querySelector(' + JSON.stringify(s.selector) + ');if(e){e.scrollIntoView({block:"center"});e.click();return true}return false})()', true); }
          else if (s.type === 'input' || s.type === 'select') { await tab.webview.executeJavaScript('(()=>{const e=document.querySelector(' + JSON.stringify(s.selector) + ');if(!e)return false;const v=' + JSON.stringify(String(s.value || '')) + ';const proto=e.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;try{const d=Object.getOwnPropertyDescriptor(proto,"value");if(d&&d.set)d.set.call(e,v);else e.value=v}catch{e.value=v}e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return true})()', true); }
          await new Promise((r) => setTimeout(r, 450));
        } catch {}
      }
      toast(L('Макрос выполнен', 'Macro finished'), 'ok');
    };
    const m = modal(head(L('Запись макросов', 'Macro recorder')) + '<div class="set-hint">' + esc(L('Начните запись, выполните действия на веб-странице (клики, ввод) и остановите запись. Затем сохраните макрос и запускайте его.', 'Start recording, perform actions on a web page (clicks, typing) and stop. Then save the macro and replay it.')) + '</div><div class="v11-form"><div id="v11-mac-status" class="small muted"></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="v11-mac-start">' + esc(L('Начать запись', 'Start recording')) + '</button><button class="btn" id="v11-mac-stop">' + esc(L('Остановить и сохранить', 'Stop and save')) + '</button></div></div><div class="v11-list" id="v11-mac-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    const tick = setInterval(() => { try { if (m.card.isConnected) { const el = q('#v11-mac-status', m.card); if (el) el.textContent = V11.macro.active ? L('Идёт запись… шагов: ', 'Recording… steps: ') + V11.macro.steps.length : L('Запись остановлена.', 'Recording stopped.'); } else clearInterval(tick); } catch { clearInterval(tick); } }, 500);
    q('#v11-mac-start', m.card).addEventListener('click', async () => {
      const tab = activeTab(); if (!tab || !tab.webview) { toast(L('Откройте веб-страницу', 'Open a web page')); return; }
      V11.macro = { active: true, steps: [{ type: 'nav', url: tab.url }], tabId: tab.id };
      await macroSetDataset(true); toast(L('Запись макроса начата', 'Macro recording started'), 'ok'); paint(m);
    });
    q('#v11-mac-stop', m.card).addEventListener('click', async () => {
      if (!V11.macro.active) { toast(L('Запись не идёт', 'Not recording')); return; }
      V11.macro.active = false; await macroSetDataset(false);
      const steps = V11.macro.steps.slice(); if (steps.length <= 1) { toast(L('Не записано ни одного действия', 'No actions recorded')); paint(m); return; }
      const r = await PA.promptModal({ title: L('Название макроса', 'Macro name'), okLabel: L('Сохранить', 'Save'), fields: [{ name: 'name', label: L('Название', 'Name'), value: 'Макрос ' + new Date().toLocaleTimeString() }] });
      if (r && String(r.name || '').trim()) { const l = macroRead(); l.unshift({ id: PA.uid(), name: String(r.name).trim().slice(0, 80), steps }); macroWrite(l); toast(L('Макрос сохранён', 'Macro saved'), 'ok'); }
      paint(m);
    });
  };

  // ============ Пипетка и линейка ============
  function overlay(html) { const ov = document.createElement('div'); ov.className = 'v11-tool-overlay'; ov.innerHTML = html; document.body.appendChild(ov); return ov; }
  V11.tool_eyedrop = async function () {
    const ok = await PA.confirmModal({ title: L('Сделать снимок экрана?', 'Capture the screen?'), text: L('Для пипетки потребуется снимок экрана. Продолжить?', 'The eyedropper needs a screen capture. Continue?'), okLabel: L('Продолжить', 'Continue') });
    if (!ok) return;
    toast(L('Делаю снимок экрана для пипетки…', 'Capturing screen for eyedropper…'));
    const r = await inv('v11:desktopShot');
    if (!r || !r.ok || !r.dataUrl) { toast((r && r.error) || L('Не удалось захватить экран', 'Screen capture failed'), 'error'); return; }
    const ov = overlay('<div class="v11-tool-bar"><b>' + esc(L('Пипетка', 'Eyedropper')) + '</b><span id="v11-ed-info">' + esc(L('Нажмите на нужный цвет', 'Click the color you need')) + '</span><button class="btn small-btn" data-ed-close>' + esc(L('Закрыть', 'Close')) + '</button></div><div class="v11-ed-stage"><img id="v11-ed-img" src="' + r.dataUrl + '" alt=""></div>');
    const img = q('#v11-ed-img', ov); const info = q('#v11-ed-info', ov); const cv = document.createElement('canvas'); const ctx = cv.getContext('2d', { willReadFrequently: true });
    const close = () => ov.remove(); q('[data-ed-close]', ov).addEventListener('click', close);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    img.addEventListener('load', () => { cv.width = img.naturalWidth; cv.height = img.naturalHeight; try { ctx.drawImage(img, 0, 0); } catch {} });
    img.addEventListener('click', (e) => {
      try {
        const rect = img.getBoundingClientRect(); const sx = cv.width / rect.width; const sy = cv.height / rect.height;
        const x = Math.max(0, Math.min(cv.width - 1, Math.round((e.clientX - rect.left) * sx))); const y = Math.max(0, Math.min(cv.height - 1, Math.round((e.clientY - rect.top) * sy)));
        const d = ctx.getImageData(x, y, 1, 1).data; const hex = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
        PA.copyText(hex); info.innerHTML = '<span class="v11-swatch" style="background:' + hex + '"></span> ' + hex.toUpperCase() + ' · rgb(' + d[0] + ', ' + d[1] + ', ' + d[2] + ') — ' + esc(L('скопировано', 'copied'));
      } catch (err) { toast(L('Не удалось определить цвет', 'Could not pick the color'), 'error'); }
    });
  };
  V11.tool_ruler = function () {
    const ov = overlay('<div class="v11-tool-bar"><b>' + esc(L('Линейка', 'Ruler')) + '</b><span id="v11-rl-info">' + esc(L('Зажмите и проведите линию для измерения', 'Drag to measure')) + '</span><button class="btn small-btn" data-rl-close>' + esc(L('Закрыть', 'Close')) + '</button></div><canvas id="v11-rl-canvas"></canvas>');
    const cv = q('#v11-rl-canvas', ov); const ctx = cv.getContext('2d'); const info = q('#v11-rl-info', ov);
    let start = null; let cur = null;
    const size = () => { cv.width = ov.clientWidth; cv.height = ov.clientHeight; draw(); };
    const draw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (!start || !cur) return;
      ctx.strokeStyle = '#8b5cf6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(cur.x, cur.y); ctx.stroke();
      ctx.fillStyle = '#8b5cf6'; for (const p of [start, cur]) { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); }
    };
    const infoLine = () => { if (!start || !cur) return; const dx = cur.x - start.x; const dy = cur.y - start.y; const px = Math.sqrt(dx * dx + dy * dy); const cm = px / 96 * 2.54; const inch = px / 96; info.textContent = Math.round(px) + ' px · ' + cm.toFixed(2) + ' см · ' + inch.toFixed(2) + ' in'; };
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', size); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey, true); window.addEventListener('resize', size);
    q('[data-rl-close]', ov).addEventListener('click', close);
    ov.addEventListener('mousedown', (e) => { if (e.target.closest('.v11-tool-bar')) return; const r = cv.getBoundingClientRect(); start = { x: e.clientX - r.left, y: e.clientY - r.top }; cur = start; draw(); e.preventDefault(); });
    ov.addEventListener('mousemove', (e) => { if (!start || !(e.buttons & 1)) return; const r = cv.getBoundingClientRect(); cur = { x: e.clientX - r.left, y: e.clientY - r.top }; draw(); infoLine(); });
    window.addEventListener('mouseup', () => { if (start && cur) infoLine(); });
    setTimeout(size, 30);
  };

  // ============ ИИ-инструменты ============
  async function ai(prompt) {
    const r = await PA.aiComplete(prompt);
    if (!r || !r.ok) return { ok: false, error: (r && r.error) || L('Ошибка локального ИИ', 'Local AI error') };
    return { ok: true, text: String(r.content || '').trim() };
  }
  V11.tool_docchat = async function () {
    const tab = activeTab();
    const m = modal(head(L('ИИ: чат с документом', 'AI: chat with document')) + '<div class="set-hint">' + esc(L('Вставьте текст документа или возьмите текст активной вкладки. Вопросы обрабатываются локальной моделью Ollama.', 'Paste document text or grab the active tab text. Questions are processed by local Ollama.')) + '</div><div class="v11-form"><textarea class="textarea" id="v11-doc-text" rows="7" placeholder="' + esc(L('Текст документа…', 'Document text…')) + '"></textarea><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="v11-doc-grab"' + (tab && tab.webview ? '' : ' disabled') + '>' + esc(L('Взять текст вкладки', 'Grab tab text')) + '</button></div><input class="input" id="v11-doc-q" placeholder="' + esc(L('Ваш вопрос по документу…', 'Your question about the document…')) + '"><button class="btn primary" id="v11-doc-ask">' + esc(L('Спросить ИИ', 'Ask AI')) + '</button><div class="v11-ai-answer small" id="v11-doc-ans"></div></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const grab = q('#v11-doc-grab', m.card);
    if (grab) grab.addEventListener('click', async () => { try { const t = await tab.webview.executeJavaScript('(document.body && document.body.innerText || "").replace(/\\s+/g," ").trim().slice(0,60000)', true); q('#v11-doc-text', m.card).value = t || ''; toast(L('Текст вкладки загружен', 'Tab text loaded'), 'ok'); } catch { toast(L('Не удалось получить текст', 'Failed to get text'), 'error'); } });
    q('#v11-doc-ask', m.card).addEventListener('click', async () => {
      const doc = q('#v11-doc-text', m.card).value.trim(); const question = q('#v11-doc-q', m.card).value.trim(); const ans = q('#v11-doc-ans', m.card);
      if (!doc || !question) { toast(L('Нужны текст документа и вопрос', 'Document text and a question are required')); return; }
      ans.textContent = L('Думаю…', 'Thinking…'); ans.classList.add('loading');
      const r = await ai((L('Ответь на вопрос по документу. Если ответа нет в документе — скажи об этом.\n\nДокумент:\n', 'Answer the question using the document. If the answer is not in it — say so.\n\nDocument:\n') + doc.slice(0, 14000) + '\n\n' + L('Вопрос: ', 'Question: ') + question).slice(0, 24000));
      ans.classList.remove('loading'); ans.textContent = r.ok ? r.text : r.error;
    });
  };
  V11.tool_hihist = async function () {
    const m = modal(head(L('ИИ: поиск по истории', 'AI: history search')) + '<div class="v11-form"><input class="input" id="v11-hh-q" placeholder="' + esc(L('Что вы искали или о чём была страница?', 'What were you looking for?')) + '"><button class="btn primary" id="v11-hh-go">' + esc(L('Искать', 'Search')) + '</button><div class="v11-list" id="v11-hh-res"></div></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    q('#v11-hh-go', m.card).addEventListener('click', async () => {
      const query = q('#v11-hh-q', m.card).value.trim(); if (!query) return;
      const box = q('#v11-hh-res', m.card); box.innerHTML = '<div class="small muted">' + esc(L('Ищу…', 'Searching…')) + '</div>';
      const list = await inv('history:list', { limit: 500 }); const arr = Array.isArray(list) ? list : [];
      const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      let hits = arr.filter((h) => words.some((w) => ((h.title || '') + ' ' + (h.url || '')).toLowerCase().includes(w)));
      let aiNote = '';
      if (!hits.length && words.length) {
        const r = await ai(L('Из списка посещённых страниц выбери до 8 наиболее подходящих под запрос пользователя. Выведи только URL и заголовки списком.\n\nЗапрос: ', 'From the visited pages list pick up to 8 most relevant to the user query. Output only URL and title list.\n\nQuery: ') + query + '\n\n' + arr.slice(0, 160).map((h) => '- ' + (h.title || '') + ' | ' + h.url).join('\n'));
        if (r.ok) {
          aiNote = r.text;
          const urls = Array.from(r.text.matchAll(/https?:\/\/[^\s)]+/g)).map((x) => x[0].replace(/[.,;]+$/, ''));
          hits = urls.map((u) => arr.find((h) => h.url === u) || { url: u, title: u });
        }
      }
      box.innerHTML = (hits.length ? hits.slice(0, 20).map((h) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(h.title || h.url) + '</div><div class="v11-row-sub">' + esc(new Date(h.visitedAt).toLocaleString() + ' · ' + h.url) + '</div></div><button class="btn small-btn" data-v11-hh-open="' + esc(h.url) + '">' + esc(L('Открыть', 'Open')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Совпадений не найдено', 'No matches')) + '</div>')
        + (aiNote ? '<div class="v11-ai-answer small">' + esc(aiNote) + '</div>' : '');
      qa('[data-v11-hh-open]', box).forEach((b) => b.addEventListener('click', () => { m.close(); PA.navigateActiveTab(b.dataset.v11HhOpen); }));
    });
  };
  V11.tool_daysum = async function () {
    const m = modal(head(L('ИИ: сводка дня', 'AI: day summary')) + '<div class="set-hint">' + esc(L('Собирает сегодняшнюю историю и заметки и делает краткую сводку локальной моделью Ollama.', 'Collects today history and notes and summarizes them with local Ollama.')) + '</div><div id="v11-ds-out" class="v11-ai-answer"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const out = q('#v11-ds-out', m.card); out.textContent = L('Собираю данные…', 'Collecting data…');
    const list = await inv('history:list', { limit: 1000 }); const arr = Array.isArray(list) ? list : [];
    const start = new Date(); start.setHours(0, 0, 0, 0); const today = arr.filter((h) => h.visitedAt >= start.getTime());
    const notes = (PA.state.notes || []).filter((n) => (n.updatedAt || 0) >= start.getTime());
    const dl = (PA.state.downloads || []).filter((d) => (d.startedAt || d.createdAt || 0) >= start.getTime());
    if (!today.length && !notes.length) { out.textContent = L('Сегодня пока нет истории и заметок.', 'No history or notes today yet.'); return; }
    const prompt = L('Составь краткую сводку дня пользователя: главные темы, что сделано, что осталось. Данные:\n', 'Make a short summary of the user day: main topics, what was done. Data:\n')
      + L('Посещённые страницы:\n', 'Visited pages:\n') + today.slice(0, 80).map((h) => new Date(h.visitedAt).toLocaleTimeString() + ' ' + (h.title || '') + ' | ' + h.url).join('\n')
      + (notes.length ? '\n\n' + L('Заметки:\n', 'Notes:\n') + notes.slice(0, 20).map((n) => (n.title || '') + ': ' + (n.body || '').slice(0, 300)).join('\n') : '')
      + (dl.length ? '\n\n' + L('Загрузки: ', 'Downloads: ') + dl.length : '');
    out.textContent = L('Думаю…', 'Thinking…');
    const r = await ai(prompt.slice(0, 24000));
    const stat = L('Страниц сегодня: ', 'Pages today: ') + today.length + ' · ' + L('заметок: ', 'notes: ') + notes.length + ' · ' + L('загрузок: ', 'downloads: ') + dl.length;
    out.textContent = r.ok ? r.text : r.error;
    const st = document.createElement('div'); st.className = 'small muted'; st.style.marginTop = '8px'; st.textContent = stat; out.appendChild(st);
  };
  V11.tool_textedit = function () {
    const m = modal(head(L('ИИ: редактор текста', 'AI: text editor')) + '<div class="v11-form"><textarea class="textarea" id="v11-te-in" rows="7" placeholder="' + esc(L('Вставьте текст…', 'Paste text…')) + '"></textarea><div style="display:flex;gap:8px;flex-wrap:wrap"><select class="select" id="v11-te-mode" style="width:auto"><option value="fix">' + esc(L('Исправить ошибки', 'Fix mistakes')) + '</option><option value="short">' + esc(L('Сократить', 'Shorten')) + '</option><option value="rewrite">' + esc(L('Переписать', 'Rewrite')) + '</option><option value="en">' + esc(L('Перевести на английский', 'Translate to English')) + '</option><option value="ru">' + esc(L('Перевести на русский', 'Translate to Russian')) + '</option></select><button class="btn primary" id="v11-te-go">' + esc(L('Обработать', 'Process')) + '</button></div><textarea class="textarea" id="v11-te-out" rows="7" placeholder="' + esc(L('Результат…', 'Result…')) + '"></textarea><div style="display:flex;gap:8px"><button class="btn" id="v11-te-copy">' + esc(L('Копировать', 'Copy')) + '</button><button class="btn" id="v11-te-use">' + esc(L('Заменить исходный', 'Replace source')) + '</button></div></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const modes = { fix: L('Исправь орфографические, пунктуационные и грамматические ошибки. Сохрани смысл и стиль. Выведи только исправленный текст.', 'Fix spelling, punctuation and grammar. Keep meaning and style. Output only the corrected text.'), short: L('Сократи текст, сохранив главное. Выведи только результат.', 'Shorten the text keeping the key points. Output only the result.'), rewrite: L('Перепиши текст более ясно и живо. Выведи только результат.', 'Rewrite more clearly and lively. Output only the result.'), en: L('Переведи текст на английский. Выведи только перевод.', 'Translate the text to English. Output only the translation.'), ru: L('Переведи текст на русский. Выведи только перевод.', 'Translate the text to Russian. Output only the translation.') };
    q('#v11-te-go', m.card).addEventListener('click', async () => {
      const text = q('#v11-te-in', m.card).value.trim(); if (!text) { toast(L('Вставьте текст', 'Paste some text')); return; }
      const out = q('#v11-te-out', m.card); out.value = L('Думаю…', 'Thinking…');
      const r = await ai((modes[q('#v11-te-mode', m.card).value] || modes.fix) + '\n\n' + text.slice(0, 12000));
      out.value = r.ok ? r.text : r.error;
    });
    q('#v11-te-copy', m.card).addEventListener('click', async () => { await PA.copyText(q('#v11-te-out', m.card).value); toast(L('Скопировано', 'Copied'), 'ok'); });
    q('#v11-te-use', m.card).addEventListener('click', () => { q('#v11-te-in', m.card).value = q('#v11-te-out', m.card).value; });
  };
  V11.tool_tabsai = async function () {
    const tabs = (PA.state.tabs || []).filter((t) => t && !t.isInternal && t.webview && /^https?:/i.test(t.url || '')).slice(0, 8);
    if (!tabs.length) { toast(L('Нет открытых веб-страниц', 'No open web pages')); return; }
    toast(L('Читаю открытые вкладки…', 'Reading open tabs…'), 'info');
    const parts = [];
    for (const t of tabs) { let txt = ''; try { txt = String(await t.webview.executeJavaScript('(document.body && document.body.innerText || "").replace(/\\s+/g," ").trim().slice(0,2500)', true) || ''); } catch {} parts.push(L('Вкладка: ', 'Tab: ') + (t.title || '') + '\nURL: ' + t.url + '\n' + txt); }
    const m = modal(head(L('ИИ: по открытым вкладкам', 'AI: across open tabs')) + '<div id="v11-tai-out" class="v11-ai-answer"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const out = q('#v11-tai-out', m.card); out.textContent = L('Думаю…', 'Thinking…');
    const r = await ai(L('Проанализируй открытые вкладки: кратко опиши каждую и выдели, как они связаны и что главное.\n\n', 'Analyze the open tabs: briefly describe each and highlight how they relate and key points.\n\n') + parts.join('\n\n---\n\n').slice(0, 20000));
    out.textContent = r.ok ? r.text : r.error;
  };
  V11.tool_transcribe = function () {
    const m = modal(head(L('Транскрипция видео и аудио', 'Video & audio transcription')) + '<div class="set-hint">' + esc(L('Нужны whisper-cli и модель (.bin). Пути задаются в Настройки → Инструменты. Файл обрабатывается локально.', 'Requires whisper-cli and a model (.bin). Paths are set in Settings → Tools. Processing is local.')) + '</div><div class="v11-form"><button class="btn primary" id="v11-tr-pick">' + esc(L('Выбрать файл и распознать…', 'Choose file and transcribe…')) + '</button><textarea class="textarea" id="v11-tr-res" rows="12" placeholder="' + esc(L('Результат появится здесь…', 'Result appears here…')) + '"></textarea><div style="display:flex;gap:8px"><button class="btn" id="v11-tr-copy">' + esc(L('Копировать', 'Copy')) + '</button><button class="btn" id="v11-tr-note">' + esc(L('В заметки', 'Save to notes')) + '</button></div></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    q('#v11-tr-pick', m.card).addEventListener('click', async () => {
      const box = q('#v11-tr-res', m.card); box.value = L('Распознаю… это может занять время', 'Transcribing… this may take a while');
      const r = await inv('v11:transcribePick');
      if (r && r.canceled) { box.value = ''; return; }
      if (r && r.ok) { box.value = r.text || ''; toast(L('Транскрипция готова', 'Transcription ready'), 'ok'); } else { box.value = ''; toast((r && r.error) || L('Ошибка транскрипции', 'Transcription failed'), 'error', 7000); }
    });
    q('#v11-tr-copy', m.card).addEventListener('click', async () => { await PA.copyText(q('#v11-tr-res', m.card).value); toast(L('Скопировано', 'Copied'), 'ok'); });
    q('#v11-tr-note', m.card).addEventListener('click', async () => { await saveNote(L('Транскрипция', 'Transcription'), q('#v11-tr-res', m.card).value, ''); });
  };

  // ============ Проверка утечек паролей ============
  V11.act_pwned = async function () {
    try {
      const st = await inv('vault:status');
      if (!st || !st.unlocked) { toast(L('Сначала откройте раздел «Пароли» и разблокируйте хранилище', 'Open Passwords and unlock the vault first'), 'error', 6000); return; }
      const list = await inv('vault:list');
      const arr = Array.isArray(list) ? list : [];
      if (!arr.length) { toast(L('Хранилище паролей пусто', 'Password vault is empty')); return; }
      toast(L('Проверяю пароли по HIBP…', 'Checking passwords via HIBP…'), 'info');
      const r = await inv('v11:pwnedCheck', { passwords: arr.map((e) => e.password || '') });
      if (!r || !r.ok) { toast((r && r.error) || L('Проверка недоступна (нет сети)', 'Check unavailable (network)'), 'error', 7000); return; }
      const counts = r.results || [];
      const rows = arr.map((e, i) => {
        const c = Number(counts[i]) || 0; const weak = String(e.password || '').length < 8;
        return { e, c, weak };
      }).sort((a, b) => b.c - a.c || (b.weak ? 1 : 0) - (a.weak ? 1 : 0));
      const html = rows.map(({ e, c, weak }) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(e.title || e.url || '—') + '</div><div class="v11-row-sub">' + esc(e.username || '') + ' · ' + esc(e.url || '') + '</div></div><span class="chip ' + (c > 0 ? 'v11-bad' : 'v11-ok') + '">' + (c > 0 ? L('в утечках: ', 'leaked: ') + c : L('не найден', 'not found')) + '</span>' + (weak ? '<span class="chip v11-warn">' + esc(L('короткий', 'short')) + '</span>' : '') + '</div>').join('');
      modal(head(L('Проверка утечек паролей', 'Password leak check')) + '<div class="set-hint">' + esc(L('Пароли не покидают устройство: в HIBP отправляются только первые 5 символов SHA-1 (k-anonymity). Результат: сколько раз пароль встречался в утечках.', 'Passwords never leave the device: only first 5 SHA-1 chars go to HIBP (k-anonymity). Shows how many breaches contain the password.')) + '</div><div class="v11-list">' + html + '</div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    } catch (e) { toast(L('Не удалось проверить пароли', 'Password check failed'), 'error'); }
  };

  // ============ Контейнеры ============
  V11.act_containers = function () {
    const paint = (m) => {
      const list = V().containers || [];
      q('#v11-cont-list', m.card).innerHTML = list.length ? list.map((c) => '<div class="v11-row"><span class="v11-dot" style="background:' + esc(c.color) + '"></span><div class="v11-row-main"><div class="v11-row-title">' + esc(c.name) + '</div><div class="v11-row-sub">' + esc(L('изолированное хранилище cookies', 'isolated cookie storage')) + '</div></div><button class="btn small-btn" data-v11-cont-open="' + esc(c.id) + '">' + esc(L('Открыть сайт…', 'Open site…')) + '</button><button class="btn small-btn danger" data-v11-cont-del="' + esc(c.id) + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Контейнеров пока нет. Создайте, например, «Работа» и «Личное».', 'No containers yet. Create e.g. Work and Personal.')) + '</div>';
      qa('[data-v11-cont-del]', m.card).forEach((b) => b.addEventListener('click', async () => { await save({ containers: (V().containers || []).filter((c) => c.id !== b.dataset.v11ContDel) }); paint(m); }));
      qa('[data-v11-cont-open]', m.card).forEach((b) => b.addEventListener('click', async () => {
        const c = (V().containers || []).find((x) => x.id === b.dataset.v11ContOpen); if (!c) return;
        const tab = activeTab();
        const r = await PA.promptModal({ title: c.name, okLabel: L('Открыть', 'Open'), fields: [{ name: 'url', label: 'URL', value: (tab && !tab.isInternal ? tab.url : '') || '' }] });
        if (r && String(r.url || '').trim()) { m.close(); try { PA.createTab({ url: ni(String(r.url).trim()), partition: 'persist:qsdec-c-' + c.id, activate: true }); toast(L('Открыто в контейнере: ', 'Opened in container: ') + c.name, 'ok'); } catch (e) { toast(String(e.message || e), 'error'); } }
      }));
    };
    const m = modal(head(L('Контейнеры сайтов', 'Site containers')) + '<div class="set-hint">' + esc(L('Каждый контейнер — отдельное постоянное хранилище cookies и данных сайтов. Вкладку можно открыть в контейнере из её контекстного меню.', 'Each container is a separate persistent cookie/site data store. Open a tab in a container from its context menu.')) + '</div><div class="v11-form"><div style="display:flex;gap:8px"><input class="input" id="v11-cont-name" placeholder="' + esc(L('Название контейнера', 'Container name')) + '" style="flex:1"><input type="color" id="v11-cont-color" class="color-input" value="#8b5cf6"><button class="btn primary" id="v11-cont-add">' + esc(L('Создать', 'Create')) + '</button></div></div><div class="v11-list" id="v11-cont-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    q('#v11-cont-add', m.card).addEventListener('click', async () => {
      const name = q('#v11-cont-name', m.card).value.trim(); if (!name) { toast(L('Введите название', 'Enter a name')); return; }
      const list = (V().containers || []).slice(); list.push({ id: Date.now().toString(36), name: name.slice(0, 60), color: q('#v11-cont-color', m.card).value || '#8b5cf6' });
      await save({ containers: list }); q('#v11-cont-name', m.card).value = ''; paint(m); toast(L('Контейнер создан', 'Container created'), 'ok');
    });
  };
  V11.tool_containers = () => V11.act_containers();

  // ============ Задачи, таймеры, профили, правила, команды, слежение ============
  V11.act_autoclear_now = async function () { const r = await inv('v11:autoClearNow'); toast(L('Автоочистка выполнена', 'Auto-clear finished'), 'ok'); try { PA.refreshAllInternalPages(); } catch {} };
  V11.act_pin_set = async function () {
    const r = await PA.promptModal({ title: L('PIN для профиля', 'Profile PIN'), okLabel: L('Установить', 'Set'), fields: [{ name: 'pin', label: L('PIN (минимум 4 символа)', 'PIN (min 4 chars)'), value: '' }, { name: 'pin2', label: L('Повторите PIN', 'Repeat PIN'), value: '' }] });
    if (!r || !r.pin) return; if (r.pin !== r.pin2) { toast(L('PIN не совпадает', 'PIN mismatch'), 'error'); return; }
    const res = await inv('v11:setPin', { pin: String(r.pin) }); if (res && res.ok) { toast(L('Пароль на профиль установлен', 'Profile password set'), 'ok'); try { PA.rerenderSettings(); } catch {} } else toast((res && res.error) || L('Ошибка', 'Error'), 'error');
  };
  V11.act_pin_clear = async function () { const ok = await PA.confirmModal({ title: L('Снять пароль с профиля?', 'Remove profile password?'), okLabel: L('Снять', 'Remove'), danger: true }); if (!ok) return; await inv('v11:setPin', { pin: '' }); toast(L('Пароль снят', 'Password removed'), 'ok'); try { PA.rerenderSettings(); } catch {} };
  V11.act_lock_now = () => { if (V11.lockNow) V11.lockNow(); };

  V11.act_cert = async function () {
    const tab = activeTab(); const host = tab ? hostOf(tab.url) : ''; if (!host) { toast(L('Откройте сайт по HTTPS', 'Open an HTTPS site')); return; }
    const r = await inv('sys:certInfo', { host });
    if (!r || !r.ok) { toast((r && r.error) || L('Не удалось получить сертификат', 'Certificate unavailable'), 'error'); return; }
    const sub = r.subject || {}; const iss = r.issuer || {};
    const row = (k, v) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-sub">' + esc(k) + '</div><div class="v11-row-title" style="word-break:break-all">' + esc(v || '—') + '</div></div></div>';
    modal(head(L('Сертификат сайта', 'Site certificate')) + '<div class="v11-list">' + row('Домен', host) + row('CN', sub.CN || '') + row('Организация', sub.O || '') + row('Выдан кем', iss.CN || iss.O || '') + row('Действует с', r.valid_from || '') + row('Действует до', r.valid_to || '') + row('SAN', r.subjectaltname || '') + row('SHA-256', r.fingerprint256 || '') + row('Серийный номер', r.serialNumber || '') + '</div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
  };
  V11.tool_cert = () => V11.act_cert();

  V11.tool_tasks = async function () {
    const tabs = (PA.state.tabs || []).filter((t) => t && !t.isInternal && t.webview && t.wcId != null);
    toast(L('Собираю метрики вкладок…', 'Collecting tab metrics…'));
    const rows = await Promise.all(tabs.map(async (t) => {
      let m = null; try { const r = await inv('tab:metrics', { wcId: t.wcId }); if (r && r.ok) m = r; } catch {}
      return { t, cpu: m ? Number(m.cpu) || 0 : 0, ram: m ? Number(m.memoryMB) || 0 : 0 };
    }));
    rows.sort((a, b) => b.ram - a.ram || b.cpu - a.cpu);
    const total = rows.reduce((s, x) => s + x.ram, 0);
    const html = rows.map(({ t, cpu, ram }) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(t.title || hostOf(t.url)) + (t.id === PA.state.activeId ? ' <span class="chip">' + esc(L('активная', 'active')) + '</span>' : '') + '</div><div class="v11-row-sub">' + esc((t.url || '').slice(0, 120)) + '</div></div><span class="v11-metric">CPU ' + cpu + '%</span><span class="v11-metric">' + ram + ' МБ</span><button class="btn small-btn" data-v11-tm-suspend="' + esc(t.id) + '">' + esc(L('Усыпить', 'Suspend')) + '</button><button class="btn small-btn danger" data-v11-tm-close="' + esc(t.id) + '">' + esc(L('Закрыть', 'Close')) + '</button></div>').join('');
    const m = modal(head(L('Диспетчер задач', 'Task manager')) + '<div class="small muted" style="margin-bottom:6px">' + esc(L('Вкладок: ', 'Tabs: ') + rows.length + ' · ' + L('память: ', 'memory: ') + total + ' МБ') + '</div><div class="v11-list">' + (html || '<div class="small muted">' + esc(L('Открытых веб-вкладок нет', 'No open web tabs')) + '</div>') + '</div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    qa('[data-v11-tm-suspend]', m.card).forEach((b) => b.addEventListener('click', () => { const t = tabs.find((x) => x.id === b.dataset.v11TmSuspend); if (t) { PA.suspendTab(t); toast(L('Вкладка усыплена', 'Tab suspended'), 'ok'); b.disabled = true; } }));
    qa('[data-v11-tm-close]', m.card).forEach((b) => b.addEventListener('click', () => { PA.closeTab(b.dataset.v11TmClose); m.close(); V11.tool_tasks(); }));
  };
  V11.act_tasks = () => V11.tool_tasks();

  V11.act_stats = function () {
    const log = (Array.isArray(PA.state._abLog) ? PA.state._abLog : ((S().v10 && S().v10.adblock && S().v10.adblock.log) || [])).slice(-1500);
    const map = new Map(); let total = 0;
    for (const x of log) { if (!x) continue; const h = x.host || '—'; map.set(h, (map.get(h) || 0) + 1); total++; }
    const tabs = (PA.state.tabs || []).filter((t) => t && t.blocked).map((t) => ({ title: t.title || hostOf(t.url), n: t.blocked }));
    const top = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 25);
    const max = top.length ? top[0][1] : 1;
    const bars = top.map(([h, n]) => '<div class="v11-stat-row"><span class="v11-stat-host">' + esc(h) + '</span><span class="v11-stat-bar"><i style="width:' + Math.round(n / max * 100) + '%"></i></span><b>' + n + '</b></div>').join('');
    modal(head(L('Статистика блокировок', 'Blocking statistics')) + '<div class="set-hint">' + esc(L('Всего заблокировано запросов в журнале: ', 'Total blocked requests in log: ') + total) + '</div>' + (tabs.length ? '<div class="small muted" style="margin-bottom:6px">' + esc(L('Сейчас на вкладках: ', 'Currently on tabs: ') + tabs.map((x) => x.title + ' — ' + x.n).join(' · ')) + '</div>' : '') + '<div class="v11-list">' + (bars || '<div class="small muted">' + esc(L('Статистика появится после просмотра сайтов', 'Stats appear after browsing')) + '</div>') + '</div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
  };
  V11.tool_stats = () => V11.act_stats();

  // Быстрые команды
  V11.act_quickcmd = function () {
    const paint = (m) => {
      const list = ((V().automation || {}).quickCommands) || [];
      q('#v11-qc-list', m.card).innerHTML = list.length ? list.map((c, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title"><code>' + esc(c.trigger) + '</code> → ' + esc(c.template) + '</div></div><button class="btn small-btn danger" data-v11-qc-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Команд пока нет', 'No commands yet')) + '</div>';
      qa('[data-v11-qc-del]', m.card).forEach((b) => b.addEventListener('click', async () => { const l = list.slice(); l.splice(Number(b.dataset.v11QcDel), 1); await save({ automation: { quickCommands: l } }); paint(m); }));
    };
    const m = modal(head(L('Быстрые команды', 'Quick commands')) + '<div class="set-hint">' + esc(L('Команда срабатывает в омнибоксе: «yt кот» → шаблон с %s. Примеры: yt https://www.youtube.com/results?search_query=%s, wb https://www.wildberries.ru/catalog/0/search.aspx?search=%s, gh https://github.com/search?q=%s', 'Type the trigger in the omnibox: “yt cat” → template with %s. Examples: yt https://www.youtube.com/results?search_query=%s, gh https://github.com/search?q=%s')) + '</div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v11-qc-trig" placeholder="' + esc(L('Команда (yt)', 'Trigger (yt)')) + '" style="width:120px"><input class="input" id="v11-qc-tpl" placeholder="https://…?q=%s" style="flex:1;min-width:200px"><button class="btn primary" id="v11-qc-add">' + esc(L('Добавить', 'Add')) + '</button></div></div><div class="v11-list" id="v11-qc-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    q('#v11-qc-add', m.card).addEventListener('click', async () => {
      const trig = q('#v11-qc-trig', m.card).value.trim().toLowerCase(); const tpl = q('#v11-qc-tpl', m.card).value.trim();
      if (!trig || !tpl) { toast(L('Заполните команду и шаблон', 'Fill trigger and template')); return; }
      if (!/^https?:\/\//i.test(tpl)) { toast(L('Шаблон должен начинаться с http(s)://', 'Template must start with http(s)://'), 'error'); return; }
      const list = (((V().automation || {}).quickCommands) || []).filter((c) => c.trigger !== trig); list.push({ trigger: trig, template: tpl });
      await save({ automation: { quickCommands: list } }); q('#v11-qc-trig', m.card).value = ''; q('#v11-qc-tpl', m.card).value = ''; paint(m); toast(L('Команда добавлена', 'Command added'), 'ok');
    });
  };
  V11.tool_quickcmd = () => V11.act_quickcmd();

  // Правила для сайтов
  V11.act_rules = function () {
    const paint = (m) => {
      const list = V().siteRules || [];
      q('#v11-rule-list', m.card).innerHTML = list.length ? list.map((r, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(r.pattern) + '</div><div class="v11-row-sub">' + [r.dark ? L('тёмная тема', 'dark') : '', r.banner ? '' : L('баннеры не скрывать', 'banners off'), r.popups ? '' : L('попапы блокировать', 'popups blocked'), r.speed !== 1 ? 'скорость ' + r.speed + '×' : ''].filter(Boolean).join(' · ') + '</div></div><button class="btn small-btn danger" data-v11-rule-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Правил пока нет', 'No rules yet')) + '</div>';
      qa('[data-v11-rule-del]', m.card).forEach((b) => b.addEventListener('click', async () => { const l = list.slice(); l.splice(Number(b.dataset.v11RuleDel), 1); await save({ siteRules: l }); paint(m); }));
    };
    const m = modal(head(L('Правила для сайтов', 'Site rules')) + '<div class="set-hint">' + esc(L('Домен или *.example.com. Правила применяются к новым загрузкам страниц этих сайтов.', 'Domain or *.example.com. Rules apply to new page loads on these sites.')) + '</div><div class="v11-form"><input class="input" id="v11-rule-pat" placeholder="example.com или *.example.com"><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><label class="chk-inline"><input type="checkbox" id="v11-rule-dark"> ' + esc(L('Тёмная тема', 'Dark mode')) + '</label><label class="chk-inline"><input type="checkbox" id="v11-rule-banners" checked> ' + esc(L('Скрывать cookie-баннеры', 'Hide cookie banners')) + '</label><label class="chk-inline"><input type="checkbox" id="v11-rule-popups"> ' + esc(L('Разрешить попапы', 'Allow popups')) + '</label><label class="chk-inline">' + esc(L('Скорость видео:', 'Video speed:')) + ' <select class="select" id="v11-rule-speed" style="width:auto"><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label></div><button class="btn primary" id="v11-rule-add">' + esc(L('Добавить правило', 'Add rule')) + '</button></div><div class="v11-list" id="v11-rule-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    q('#v11-rule-add', m.card).addEventListener('click', async () => {
      const pat = q('#v11-rule-pat', m.card).value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); if (!pat) { toast(L('Укажите домен', 'Enter a domain')); return; }
      const rule = { pattern: pat, dark: q('#v11-rule-dark', m.card).checked, banner: q('#v11-rule-banners', m.card).checked, popups: q('#v11-rule-popups', m.card).checked, speed: Number(q('#v11-rule-speed', m.card).value) || 1 };
      const list = (V().siteRules || []).filter((r) => r.pattern !== pat); list.push(rule); await save({ siteRules: list });
      q('#v11-rule-pat', m.card).value = ''; paint(m); toast(L('Правило сохранено', 'Rule saved'), 'ok');
    });
  };
  V11.tool_rules = () => V11.act_rules();

  // Расписание задач
  V11.act_schedules = function () {
    const paint = (m) => {
      const list = ((V().automation || {}).schedules) || [];
      q('#v11-sch-list', m.card).innerHTML = list.length ? list.map((s, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(s.time) + ' · ' + esc({ 'open-url': L('Открыть сайт', 'Open URL'), 'clear-history': L('Очистить историю', 'Clear history'), 'clear-cache': L('Очистить кэш', 'Clear cache') }[s.action] || s.action) + (s.arg ? ' — ' + esc(s.arg.slice(0, 60)) : '') + '</div><div class="v11-row-sub">' + esc(s.enabled ? L('включено', 'enabled') : L('выключено', 'disabled')) + '</div></div><button class="btn small-btn" data-v11-sch-tog="' + i + '">' + esc(s.enabled ? L('Выкл', 'Off') : L('Вкл', 'On')) + '</button><button class="btn small-btn danger" data-v11-sch-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Задач пока нет', 'No tasks yet')) + '</div>';
      qa('[data-v11-sch-del]', m.card).forEach((b) => b.addEventListener('click', async () => { const l = list.slice(); l.splice(Number(b.dataset.v11SchDel), 1); await save({ automation: { schedules: l } }); paint(m); }));
      qa('[data-v11-sch-tog]', m.card).forEach((b) => b.addEventListener('click', async () => { const l = list.slice(); const i = Number(b.dataset.v11SchTog); l[i] = Object.assign({}, l[i], { enabled: !l[i].enabled }); await save({ automation: { schedules: l } }); paint(m); }));
    };
    const m = modal(head(L('Задачи по расписанию', 'Scheduled tasks')) + '<div class="set-hint">' + esc(L('Выполняется раз в сутки в указанное время, пока браузер запущен.', 'Runs once a day at the specified time while the browser is running.')) + '</div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" type="time" id="v11-sch-time" style="width:130px"><select class="select" id="v11-sch-act" style="width:auto"><option value="open-url">' + esc(L('Открыть сайт', 'Open URL')) + '</option><option value="clear-history">' + esc(L('Очистить историю', 'Clear history')) + '</option><option value="clear-cache">' + esc(L('Очистить кэш', 'Clear cache')) + '</option></select><input class="input" id="v11-sch-arg" placeholder="https://…" style="flex:1;min-width:180px"><button class="btn primary" id="v11-sch-add">' + esc(L('Добавить', 'Add')) + '</button></div></div><div class="v11-list" id="v11-sch-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    q('#v11-sch-add', m.card).addEventListener('click', async () => {
      const time = q('#v11-sch-time', m.card).value || '09:00'; const action = q('#v11-sch-act', m.card).value; const arg = q('#v11-sch-arg', m.card).value.trim();
      if (action === 'open-url' && !/^https?:\/\//i.test(arg)) { toast(L('Укажите http(s)-адрес', 'Enter an http(s) URL'), 'error'); return; }
      const list = (((V().automation || {}).schedules) || []).slice(); list.push({ id: PA.uid(), time, action, arg, enabled: true, lastRun: '' });
      await save({ automation: { schedules: list } }); q('#v11-sch-arg', m.card).value = ''; paint(m); toast(L('Задача добавлена', 'Task added'), 'ok');
    });
  };
  V11.tool_schedules = () => V11.act_schedules();

  // Слежение за страницами
  V11.act_watch = function () {
    const paint = (m) => {
      const list = ((V().automation || {}).watches) || [];
      q('#v11-w-list', m.card).innerHTML = list.length ? list.map((w, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(w.title || w.url) + '</div><div class="v11-row-sub">' + esc(w.url) + (w.lastCheck ? ' · ' + esc(L('проверено: ', 'checked: ') + new Date(w.lastCheck).toLocaleString()) : '') + (w.changedAt ? ' · ' + esc(L('изменилась: ', 'changed: ') + new Date(w.changedAt).toLocaleString()) : '') + '</div></div><button class="btn small-btn" data-v11-w-check="' + i + '">' + esc(L('Проверить', 'Check')) + '</button><button class="btn small-btn danger" data-v11-w-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Страниц под наблюдением нет', 'No watched pages')) + '</div>';
      qa('[data-v11-w-del]', m.card).forEach((b) => b.addEventListener('click', async () => { const l = list.slice(); l.splice(Number(b.dataset.v11WDel), 1); await save({ automation: { watches: l } }); paint(m); }));
      qa('[data-v11-w-check]', m.card).forEach((b) => b.addEventListener('click', async () => {
        const l = list.slice(); const i = Number(b.dataset.v11WCheck); const w = l[i]; if (!w) return;
        b.disabled = true; const r = await inv('v11:watchCheck', { url: w.url }); b.disabled = false;
        if (!r || !r.ok) { toast((r && r.error) || L('Ошибка проверки', 'Check failed'), 'error'); return; }
        if (!w.hash) { w.hash = r.hash; toast(L('Слежение начато', 'Watching started'), 'ok'); }
        else if (w.hash !== r.hash) { w.hash = r.hash; w.changedAt = Date.now(); toast(L('Страница изменилась!', 'Page changed!'), 'ok', 6000); }
        else toast(L('Изменений нет', 'No changes'));
        w.lastCheck = Date.now(); await save({ automation: { watches: l } }); paint(m);
      }));
    };
    const m = modal(head(L('Слежение за страницами', 'Page watch')) + '<div class="set-hint">' + esc(L('Браузер периодически проверяет страницу (раз в ~5 минут) и сообщает об изменениях. Для точных сравнений учитывается видимый текст.', 'Browser checks pages periodically (~5 min) and notifies on changes based on visible text.')) + '</div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v11-w-url" placeholder="https://…" style="flex:1;min-width:200px"><input class="input" id="v11-w-title" placeholder="' + esc(L('Название (необязательно)', 'Title (optional)')) + '" style="width:200px"><button class="btn primary" id="v11-w-add">' + esc(L('Добавить', 'Add')) + '</button></div></div><div class="v11-list" id="v11-w-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    q('#v11-w-add', m.card).addEventListener('click', async () => {
      const url = q('#v11-w-url', m.card).value.trim(); if (!/^https?:\/\//i.test(url)) { toast(L('Укажите http(s)-адрес', 'Enter an http(s) URL'), 'error'); return; }
      const list = (((V().automation || {}).watches) || []).slice(); if (list.some((w) => w.url === url)) { toast(L('Уже отслеживается', 'Already watched')); return; }
      list.push({ id: PA.uid(), url, title: q('#v11-w-title', m.card).value.trim().slice(0, 200), hash: '', lastCheck: 0, changedAt: 0, enabled: true });
      await save({ automation: { watches: list } }); q('#v11-w-url', m.card).value = ''; q('#v11-w-title', m.card).value = ''; paint(m); toast(L('Добавлено в слежение', 'Added to watch list'), 'ok');
    });
  };
  V11.tool_watch = () => V11.act_watch();

  // Расписание профилей
  V11.act_profiles = async function () {
    let profiles = [];
    try { profiles = await inv('profiles:list'); } catch {}
    const arr = Array.isArray(profiles) ? profiles : [];
    const paint = (m) => {
      const list = ((V().profiles || {}).schedule) || [];
      q('#v11-pr-list', m.card).innerHTML = list.length ? list.map((s, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(s.from + '–' + s.to + ' · ' + (s.name || s.profileDir)) + '</div></div><button class="btn small-btn danger" data-v11-pr-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Расписаний нет', 'No schedules')) + '</div>';
      qa('[data-v11-pr-del]', m.card).forEach((b) => b.addEventListener('click', async () => { const l = list.slice(); l.splice(Number(b.dataset.v11PrDel), 1); await save({ profiles: { schedule: l } }); paint(m); }));
    };
    const opts = arr.map((p) => '<option value="' + esc(p.dir) + '">' + esc(p.name) + '</option>').join('');
    const m = modal(head(L('Расписание профилей', 'Profile schedule')) + '<div class="set-hint">' + esc(L('В указанное время браузер предложит переключиться на выбранный профиль (перезапуск). Профили: ', 'At the specified time the browser offers to switch to the chosen profile (restart). Profiles: ') + esc(arr.map((p) => p.name).join(', ') || '—')) + '</div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input class="input" type="time" id="v11-pr-from" value="09:00" style="width:120px">—<input class="input" type="time" id="v11-pr-to" value="18:00" style="width:120px"><select class="select" id="v11-pr-prof" style="flex:1;min-width:160px">' + (opts || '<option value="">' + esc(L('нет профилей', 'no profiles')) + '</option>') + '</select><button class="btn primary" id="v11-pr-add">' + esc(L('Добавить', 'Add')) + '</button></div></div><div class="v11-list" id="v11-pr-list"></div><div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    paint(m);
    q('#v11-pr-add', m.card).addEventListener('click', async () => {
      const from = q('#v11-pr-from', m.card).value; const to = q('#v11-pr-to', m.card).value; const dir = q('#v11-pr-prof', m.card).value;
      if (!dir) { toast(L('Нет доступных профилей', 'No profiles available'), 'error'); return; }
      const p = arr.find((x) => x.dir === dir);
      const list = (((V().profiles || {}).schedule) || []).slice(); list.push({ from, to, profileDir: dir, name: p ? p.name : dir });
      await save({ profiles: { schedule: list } }); paint(m); toast(L('Расписание добавлено', 'Schedule added'), 'ok');
    });
  };
  V11.tool_profiles = () => V11.act_profiles();

  // Импорт / экспорт / правила
  V11.act_import_chrome = async function () { const r = await inv('import:chrome'); if (r && r.ok) { toast(L('Импортировано закладок: ', 'Bookmarks imported: ') + r.added, 'ok'); try { const b = await inv('app:bootstrap'); PA.state.bookmarks = b.bookmarks || []; PA.afterBookmarksChanged(); } catch {} } else if (r && !r.canceled) toast((r && r.error) || L('Импорт не удался', 'Import failed'), 'error'); };
  V11.act_import_firefox = async function () { const r = await inv('import:firefox'); if (r && r.ok) { toast(L('Импортировано закладок: ', 'Bookmarks imported: ') + r.added, 'ok'); try { const b = await inv('app:bootstrap'); PA.state.bookmarks = b.bookmarks || []; PA.afterBookmarksChanged(); } catch {} } else if (r && !r.canceled) toast((r && r.error) || L('Импорт не удался', 'Import failed'), 'error'); };
  V11.act_export_zip = async function () { const r = await inv('profile:exportZip'); if (r && r.ok) toast(L('Профиль экспортирован: ', 'Profile exported: ') + r.path, 'ok', 7000); else if (r && !r.canceled) toast((r && r.error) || L('Экспорт не удался', 'Export failed'), 'error'); };
  V11.act_rules_export = async function () {
    const v = V(); const data = { version: 1, siteRules: v.siteRules || [], automation: v.automation || {}, searchRules: v.search || {} };
    const r = await inv('app:saveTextFile', { defaultName: 'qsdec-rules.json', content: JSON.stringify(data, null, 2), filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r && r.ok) toast(L('Правила экспортированы: ', 'Rules exported: ') + r.path, 'ok', 6000);
  };
  V11.act_rules_import = function () {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.style.display = 'none'; document.body.appendChild(inp);
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0]; try { inp.remove(); } catch {} if (!f) return;
      const rd = new FileReader();
      rd.onload = async () => {
        try {
          const j = JSON.parse(String(rd.result || '{}'));
          const patch = {};
          if (Array.isArray(j.siteRules)) patch.siteRules = j.siteRules;
          if (j.automation && typeof j.automation === 'object') patch.automation = j.automation;
          await save(patch); toast(L('Правила импортированы', 'Rules imported'), 'ok'); try { PA.rerenderSettings(); } catch {}
        } catch { toast(L('Некорректный файл правил', 'Invalid rules file'), 'error'); }
      };
      rd.readAsText(f);
    });
    inp.click();
  };

  // Что нового
  V11.openWhatsNew11 = function () {
    const rows = [
      [L("Новые возможности: перевод страниц", "New: page translation"), L("Добавлена кнопка перевода на панели инструментов и раздел «Продуктивность → Перевод страниц». Доступны 8 языков перевода, автоперевод для выбранного сайта, возврат оригинала повторным нажатием и кэш переводов. В приватных окнах перевод отключён, чтобы не отправлять текст страницы во внешний сервис.", "Added a toolbar translate button and Productivity → Page translation with 8 target languages, per-site auto-translate, toggle back to original and translation cache. Disabled in private windows so page text is not sent to an external service.")],
      [L("Новые возможности: отложенные вкладки", "New: snoozed tabs"), L("В контекстном меню вкладки появился пункт «Отложить вкладку»: на 15/30 минут, 1/3 часа или до завтра 9:00. Вкладка закрывается и не занимает память, а в назначенный срок открывается снова с уведомлением; список отложенных доступен в разделе «Продуктивность → Отложенные вкладки».", "Added Snooze tab to the tab context menu (15/30 min, 1/3 hours, tomorrow 9:00). The tab closes to save memory and reopens on schedule with a notification; manage the list in Productivity → Snoozed tabs.")],
      [L("Новые возможности: сессии и группы вкладок", "New: sessions and tab groups"), L("Раздел «Продуктивность → Сессии и группы»: сохранение текущих вкладок с закреплением и группами, открытие сессии одной кнопкой, удаление и список групп с количеством вкладок и переходом к группе.", "Productivity → Sessions & groups: save current tabs with pinned state and groups, reopen a session in one click, delete sessions and view tab groups with tab counts.")],
      [L("Новые возможности: фокус-блокировка сайтов", "New: focus site blocker"), L("Раздел «Фокус-блокировка сайтов»: список отвлекающих доменов, таймер на 15/30/45/60/90/120 минут, блокировка доменов и поддоменов, экран блокировки вместо сайта и возможность завершить сессию досрочно.", "Focus site blocker: a list of distracting domains, timer for 15/30/45/60/90/120 minutes, blocking of domains and subdomains, a block screen instead of the site and early session termination.")],
      [L("Новые возможности: правила для сайтов", "New: site rules"), L("Раздел «Правила для сайтов»: для домена задаются масштаб страницы (50–200%), тёмная или светлая тема, собственный CSS, блокировка рекламы и разрешения (камера, микрофон, уведомления, геолокация). Правила сохраняются и применяются при открытии сайта.", "Site rules: per-domain zoom (50–200%), dark or light theme, custom CSS, ad blocking and permissions (camera, microphone, notifications, geolocation). Rules are saved and applied when the site opens.")],
      [L("Новые возможности: монитор ресурсов вкладок", "New: tab resource monitor"), L("Раздел «Монитор ресурсов»: память и CPU по каждой вкладке, общая память браузера, сортировка по нагрузке и кнопки «Открыть», «Усыпить», «Закрыть». Опрос выполняется только пока окно монитора открыто.", "Tab resource monitor: RAM and CPU per tab, total browser memory, sorting by load and Open / Sleep / Close actions. Polling runs only while the monitor window is open.")],
      [L("Новые возможности: пароли и автозаполнение", "New: passwords and autofill"), L("Ленивая панель «Пароли и автозаполнение»: включение менеджера, создание и разблокировка локального шифрованного хранилища, добавление записей, подстановка логина и пароля в форму активной страницы, безопасное копирование с очисткой буфера через 30 секунд.", "Lazy Passwords & autofill panel: enable the manager, create and unlock the local encrypted vault, add entries, fill login and password into the active page form, and securely copy with clipboard cleanup after 30 seconds.")],
      [L("Новые возможности: скриншот с разметкой", "New: annotated screenshot"), L("Редактор скриншотов: кисть, стрелка, рамка, чёрный прямоугольник, мозаика для скрытия личных данных, текст, обрезка, отмена, копирование и сохранение в PNG.", "Screenshot editor: brush, arrow, rectangle, black bar, mosaic for masking personal data, text, crop, undo, copy and save as PNG.")],
      [L("Новые возможности: синхронизация устройств", "New: device sync"), L("Раздел «Синхронизация устройств»: экспорт и импорт шифрованного файла профиля (AES-256-GCM), LocalSync с Android по Wi-Fi (проверка связи, отправка и загрузка) и быстрый переход к настройкам WebDAV.", "Device sync: encrypted profile file export/import (AES-256-GCM), LocalSync with Android over Wi-Fi (test, push, pull) and a shortcut to WebDAV settings.")],
      [L("Ленивая загрузка и производительность", "Lazy loading and performance"), L("Новый модуль продуктивности v17.js не загружается при старте: стили подключаются при первом открытии, фоновые таймеры и правила — только при наличии сохранённых данных, монитор опрашивает вкладки только при открытом окне. Новых IPC-каналов не добавлено. Сохранены ленивая загрузка QR-генератора, адаптивный memory saver, пауза таймеров в скрытом окне и очистка памяти.", "The new productivity module v17.js is not loaded at startup: styles load on first open, background timers and rules only when saved data exists, and the monitor polls only while open. No new IPC channels were added. Lazy QR loading, adaptive memory saver, hidden-window timer pause and memory cleanup are preserved.")],
      [L("Исправлено: меню и подменю", "Fixed: menus and submenus"), L("Исправлены подменю в меню ⋮ («QSDEC-инструменты», «Продуктивность», «Рабочие пространства» и другие): у правого края окна они открываются слева и больше не перекрывают родительское меню; добавлена задержка наведения, корректные клики по родителю и пунктам, поддержка вложенных подменю, прокрутка длинных списков, подсветка активного пункта и очистка состояния при закрытии.", "Fixed submenus in the ⋮ menu (QSDEC tools, Productivity, Workspaces and others): near the right edge they open to the left without overlapping the parent menu; added hover delay, correct parent/item clicks, nested submenus, scrolling for long lists, active highlighting and state cleanup on close.")],
      [L("Исправлено: интерфейс, установщик и системные детали", "Fixed: UI, installer and system details"), L("Исправлены имя процесса и иконка в Диспетчере задач — Qsdec Browser; калькулятор открывается поверх стартовой страницы; виджет погоды компактный, прогноз раскрывается при наведении; клик по активной кнопке раздела сворачивает боковую панель; устранены белый текст на белом фоне и ошибки выбора режима в установщике.", "Fixed process name and icon in Task Manager — Qsdec Browser; calculator opens above the start page; compact weather widget with forecast on hover; clicking the active sidebar section button collapses the panel; fixed white-on-white text and installer mode selection errors.")],
      [L("Сборки для macOS и Linux", "macOS and Linux builds"), L("Подготовлены сборки 1.5.0: macOS ZIP с QSDEC Browser.app для x64 и arm64 (иконка 256/512/1024, POSIX-симлинки и права, исправленный ElectronAsarIntegrity), Linux .tar.gz и .deb для x64 и arm64 (права запуска, chrome-sandbox 4755, .desktop, иконка, postinst). macOS-сборки не подписаны и не нотаризованы; .dmg, AppImage и RPM не создавались. Инструкции — в README-macOS-Linux.txt.", "Prepared 1.5.0 builds: macOS ZIP with QSDEC Browser.app for x64 and arm64 (256/512/1024 icon, POSIX symlinks and permissions, fixed ElectronAsarIntegrity), Linux .tar.gz and .deb for x64 and arm64 (executable bits, chrome-sandbox 4755, .desktop, icon, postinst). macOS builds are unsigned and not notarized; no .dmg, AppImage or RPM. See README-macOS-Linux.txt.")],
      [L("Кроссплатформенная адаптация", "Cross-platform adaptation"), L("main/preload/renderer адаптированы под Windows, Linux и macOS: иконки, title bar, горячие клавиши, жизненный цикл macOS, пути импорта закладок, корректное отключение Windows-only Defender/OCR. pack.js учитывает целевую платформу; добавлены icon.icns и упаковочные скрипты для macOS и Linux.", "main/preload/renderer adapted for Windows, Linux and macOS: icons, title bar, hotkeys, macOS lifecycle, bookmark import paths, Windows-only Defender/OCR guards. pack.js is target-aware; added icon.icns and macOS/Linux packaging scripts.")],
      [L("Правовые документы и лицензирование", "Legal documents and licensing"), L("Актуальные редакции EULA (8), Политики конфиденциальности (6), Лицензии (6), SOURCE-CODE-LICENSE (2) и THIRD-PARTY-NOTICES (8) от 25.12.2026, версия 2026-12-25.5; автор dmitriyrp_ru, контакт qsdec.ru@gmail.com; личное некоммерческое использование бесплатно, коммерческое — по письменному разрешению (тема «Коммерческая лицензия»); распространение без разрешения запрещено; автоматические сетевые запросы включаются только с согласия; данные пользователя хранятся на устройстве.", "Updated EULA (8), Privacy Policy (6), License (6), SOURCE-CODE-LICENSE (2) and THIRD-PARTY-NOTICES (8) dated 25.12.2026, version 2026-12-25.5; author dmitriyrp_ru, contact qsdec.ru@gmail.com; personal non-commercial use is free, commercial use requires written permission; redistribution without permission is prohibited; automatic network requests require consent; user data stays on device.")],
      [L("Оформление, раскладка и инструменты 1.5.0", "Appearance, layout and tools in 1.5.0"), L("Свои цвета акцента, фона, панелей и границ; отдельные фоны основного окна и боковой панели с редактором кадрирования; плотность, шрифт, скругления, тени и анимации; раскладка стартовой страницы и панели инструментов; обновления по кнопке; компактная погода и калькулятор; VirusTotal для загрузок с лимитами; редактор боковой панели.", "Custom accent, background, panel and border colors; separate main window and sidebar backgrounds with crop editor; density, font, corner radius, shadows and animations; start page and toolbar layout; update by button; compact weather and calculator; VirusTotal for downloads with limits; sidebar editor.")],
      [L("Безопасность, вкладки, заметки и ИИ", "Security, tabs, notes and AI"), L("Усиленное хранилище паролей (мастер-пароль, смена, сокращённое время жизни расшифрованных данных), отчёт по сайту, скриншот со скрытием ПДн, изолированные профили сайтов, тёмная тема сайтов и правила «когда → тогда»; Split View, менеджер вкладок, снимки сессий, PWA-окна; Markdown-заметки с [[ссылками]], PDF-заметки, веб-клиппер; Лаборатория страницы, сниппеты ввода, очередь загрузок, PiP; ИИ-агент по вкладкам, голосовые команды, умные подборки; заголовок Sec-GPC, диагностика и резервные копии.", "Hardened password vault (master password, change, shorter decrypted lifetime), site privacy report, PII-masked screenshot, isolated site profiles, dark site theme and when → then rules; Split View, tab manager, session snapshots, PWA windows; Markdown notes with [[links]], PDF notes, web clipper; Page Lab, text snippets, download queue, PiP; AI tabs agent, voice commands, smart history collections; Sec-GPC header, diagnostics and backups.")],
      [L("Важно", "Important"), L("Сборки macOS не подписаны и не нотаризованы — при первом запуске может понадобиться «Открыть» через контекстное меню или команда xattr. Пакеты для macOS и Linux собраны на Windows и проверены структурно; запуск на реальных macOS/Linux не выполнялся. Предыдущие два релиза отозваны и удалены из-за критических ошибок; используйте QSDEC Browser 1.5.0.", "macOS builds are unsigned and not notarized — first launch may require Open from the context menu or the xattr command. macOS and Linux packages were built on Windows and verified structurally; they were not run on real macOS/Linux. The two previous releases were withdrawn and deleted due to critical issues; use QSDEC Browser 1.5.0.")],
    ];
    const html = rows.map(([h, t]) => '<div class="wn-row"><div class="wn-h">' + esc(h) + '</div><div class="wn-t">' + esc(t) + '</div></div>').join('');
    modal(head(L('Что нового в QSDEC Browser 1.5.0', "What's new in QSDEC Browser 1.5.0")) + '<div class="wn-sub">' + esc(L('Обновление 1.5.0: 9 новых возможностей продуктивности, ленивая загрузка, исправление меню и подменю, сборки для macOS и Linux, правовые документы, безопасность, новые вкладки, заметки, ИИ-инструменты и установщик.', '1.5.0 update: 9 new productivity features, lazy loading, menu/submenu fixes, macOS and Linux builds, legal documents, security, new tabs, notes, AI tools and installer.')) + '</div><div class="dup-list wn-list">' + html + '</div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Отлично', 'Great')) + '</button></div>');
    try { if ((V().whatsNewSeen) !== '1.5.0') save({ whatsNewSeen: '1.5.0' }); } catch {}
  };
})();
