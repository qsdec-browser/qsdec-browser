/* QSDEC Browser 1.2.0 — медиа: подкасты и радио, медиатека, история цен, EPUB-читалка */
'use strict';
(function () {
  const L = (ru, en) => ((window.PA && PA.state && PA.state.lang === 'en') ? en : ru);
  const esc = (s) => PA.esc(s == null ? '' : s);
  const S = () => ((window.PA && PA.state && PA.state.settings) || {});
  const V12S = () => (S().v12 || {});
  const inv = (c, ...a) => PA.invoke(c, ...a);
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  const V11 = window.V11 || {};
  const V12 = window.V12 || (window.V12 = {});
  const modal = (h, o) => V11.modal(h, o);
  const head = (t) => V11.head(t);
  const toast = (m, k, t) => { try { PA.toast(m, k || 'info', t || 4000); } catch {} };
  const save = (patch) => PA.saveSettings({ v12: patch });
  const hostOf = (u) => { try { return PA.hostOf(u); } catch { return ''; } };
  const fmtNum = (n) => Number(n || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 });

  // ================= Аудиоплеер =================
  V12.nowPlaying = { label: '', playing: false };
  function audioEl() {
    if (!V12._audio) {
      const a = new Audio(); a.preload = 'none';
      a.addEventListener('play', () => { V12.nowPlaying.playing = true; refreshMediaUI(); });
      a.addEventListener('pause', () => { V12.nowPlaying.playing = false; refreshMediaUI(); });
      a.addEventListener('ended', () => { V12.nowPlaying = { label: '', playing: false }; refreshMediaUI(); });
      V12._audio = a;
    }
    return V12._audio;
  }
  function refreshMediaUI() {
    try {
      qa('.v12-now-label').forEach((el) => { const np = V12.nowPlaying || {}; el.textContent = np.label ? (np.label + (np.playing ? '' : ' (' + L('пауза', 'paused') + ')')) : L('Ничего не воспроизводится', 'Nothing playing'); });
      qa('.v12-playpause').forEach((b) => { b.textContent = (V12.nowPlaying && V12.nowPlaying.playing) ? '⏸' : '▶'; });
    } catch {}
  }
  function playAudio(url, label) {
    const a = audioEl();
    try {
      a.pause(); a.src = url; V12.nowPlaying = { label: label || url, playing: true };
      const p = a.play();
      if (p && p.catch) p.catch((e) => { V12.nowPlaying.playing = false; refreshMediaUI(); toast(L('Не удалось воспроизвести: ', 'Playback failed: ') + String((e && e.message) || e), 'error', 6000); });
      refreshMediaUI();
    } catch (e) { toast(String((e && e.message) || e), 'error'); }
  }
  function toggleAudio() {
    const a = audioEl(); if (!a.src) return;
    try { if (a.paused) { a.play().catch(() => {}); V12.nowPlaying.playing = true; } else { a.pause(); V12.nowPlaying.playing = false; } } catch {}
    refreshMediaUI();
  }
  setInterval(refreshMediaUI, 1200);

  // ================= Подкасты и радио =================
  async function loadEpisodes(feed) {
    const box = q('#v12-pod-eps'); if (!box) return;
    if (!V12._feedCache) V12._feedCache = {};
    let c = V12._feedCache[feed.id];
    if (!c || Date.now() - c.ts > 900000) {
      box.innerHTML = '<div class="small muted">' + esc(L('Загружаю ленту…', 'Loading feed…')) + '</div>';
      const r = await inv('v12:fetchFeed', { url: feed.url });
      c = { ts: Date.now(), items: (r && r.items) || [], error: (r && !r.ok) ? (r.error || L('Ошибка загрузки', 'Load error')) : '' };
      V12._feedCache[feed.id] = c;
    }
    const box2 = q('#v12-pod-eps'); if (!box2) return;
    const curFeed = V12._podFeed || (((((V12S().media || {}).podcasts || {}).feeds || [])[0] || {}).id);
    if (curFeed !== feed.id) return;
    if (c.error && !c.items.length) { box2.innerHTML = '<div class="small muted">' + esc(L('Не удалось загрузить ленту: ', 'Feed error: ') + c.error) + '</div>'; return; }
    if (!c.items.length) { box2.innerHTML = '<div class="small muted">' + esc(L('В ленте нет эпизодов', 'No episodes in the feed')) + '</div>'; return; }
    box2.innerHTML = c.items.map((it, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(it.title) + '</div><div class="v11-row-sub">' + esc([it.date, it.description].filter(Boolean).join(' · ').slice(0, 280)) + '</div></div>' + (it.link ? '<button class="btn small-btn" data-v12-pod-open="' + i + '">' + esc(L('Страница', 'Page')) + '</button>' : '') + (it.audio ? '<button class="btn small-btn" data-v12-pod-play="' + i + '">▶</button>' : '') + '</div>').join('');
    qa('[data-v12-pod-play]', box2).forEach((b) => b.addEventListener('click', () => { const it = c.items[Number(b.dataset.v12PodPlay)]; if (it && it.audio) playAudio(it.audio, it.title); }));
    qa('[data-v12-pod-open]', box2).forEach((b) => b.addEventListener('click', () => { const it = c.items[Number(b.dataset.v12PodOpen)]; if (it && it.link) { try { PA.openUrlNewTab(it.link, { activate: true }); } catch {} } }));
  }
  V12.openPodcastsRadio = function () {
    const md = V12S().media || {}; const podOn = (md.podcasts || {}).enabled !== false; const radOn = (md.radio || {}).enabled !== false;
    if (!podOn && !radOn) { toast(L('Подкасты и радио выключены в настройках (Инструменты)', 'Podcasts & radio are disabled in Settings (Tools)')); return; }
    const m = modal(head(L('Подкасты и радио', 'Podcasts & radio')) + '<div class="v12-tabs"><button class="btn small-btn" data-v12-mtab="podcasts">' + esc(L('Подкасты', 'Podcasts')) + '</button><button class="btn small-btn" data-v12-mtab="radio">' + esc(L('Радио', 'Radio')) + '</button></div><div class="v12-player"><span class="v12-now-label"></span><button class="btn small-btn v12-playpause">▶</button></div><div id="v12-mpr-body"></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    let tab = V12._podTab || (podOn ? 'podcasts' : 'radio'); if (tab === 'podcasts' && !podOn) tab = 'radio'; if (tab === 'radio' && !radOn) tab = 'podcasts';
    const body = () => q('#v12-mpr-body', m.card);
    const paint = () => {
      qa('[data-v12-mtab]', m.card).forEach((b) => { b.classList.toggle('active', b.dataset.v12Mtab === tab); b.disabled = b.dataset.v12Mtab === 'podcasts' ? !podOn : !radOn; });
      const el = body(); if (!el) return;
      if (tab === 'podcasts') {
        const feeds = ((V12S().media || {}).podcasts || {}).feeds || [];
        el.innerHTML = '<div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v12-pod-name" placeholder="' + esc(L('Название подкаста', 'Podcast name')) + '" style="width:180px"><input class="input" id="v12-pod-url" placeholder="https://…/feed.xml (RSS)" style="flex:1;min-width:220px"><button class="btn primary" id="v12-pod-add">' + esc(L('Добавить ленту', 'Add feed')) + '</button></div></div>'
          + (feeds.length ? '<div style="display:flex;gap:8px;align-items:center;margin-top:8px"><select class="select" id="v12-pod-sel" style="flex:1">' + feeds.map((f) => '<option value="' + esc(f.id) + '"' + (f.id === V12._podFeed ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('') + '</select><button class="btn small-btn danger" id="v12-pod-del">' + esc(L('Удалить ленту', 'Delete feed')) + '</button></div><div class="v11-list" id="v12-pod-eps"></div>' : '<div class="small muted" style="margin-top:8px">' + esc(L('Добавьте RSS-ленту подкаста. Эпизоды с аудио можно слушать прямо здесь.', 'Add a podcast RSS feed. Episodes with audio play right here.')) + '</div>');
        bindPod(el, feeds);
      } else {
        el.innerHTML = '<div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v12-rad-name" placeholder="' + esc(L('Название станции', 'Station name')) + '" style="width:180px"><input class="input" id="v12-rad-url" placeholder="https://…/stream.mp3" style="flex:1;min-width:220px"><button class="btn primary" id="v12-rad-add">' + esc(L('Добавить', 'Add')) + '</button></div></div><div class="v11-list" id="v12-rad-list"></div>';
        bindRadio(el);
      }
      refreshMediaUI();
    };
    const saveFeeds = (list) => save({ media: { podcasts: { feeds: list } } });
    function bindPod(el, feeds) {
      q('#v12-pod-add', el).addEventListener('click', async () => {
        const name = q('#v12-pod-name', el).value.trim(); const url = q('#v12-pod-url', el).value.trim();
        if (!/^https?:\/\//i.test(url)) { toast(L('Укажите http(s)-ссылку на RSS', 'Enter an http(s) RSS URL'), 'error'); return; }
        const list = (((V12S().media || {}).podcasts || {}).feeds || []).slice();
        const item = { id: 'f' + Date.now().toString(36), name: (name || url).slice(0, 100), url: url.slice(0, 1200) }; list.push(item);
        await saveFeeds(list); V12._podFeed = item.id; V12._podTab = 'podcasts'; paint(); toast(L('Лента добавлена', 'Feed added'), 'ok');
      });
      const sel = q('#v12-pod-sel', el);
      if (sel) {
        sel.addEventListener('change', () => { V12._podFeed = sel.value; paint(); });
        const del = q('#v12-pod-del', el);
        if (del) del.addEventListener('click', async () => {
          const cur = V12._podFeed || (feeds[0] && feeds[0].id); const list = (((V12S().media || {}).podcasts || {}).feeds || []).filter((f) => f.id !== cur);
          await saveFeeds(list); if (V12._feedCache) delete V12._feedCache[cur]; V12._podFeed = list[0] ? list[0].id : null; paint();
        });
        const feed = feeds.find((f) => f.id === (V12._podFeed || (feeds[0] && feeds[0].id))) || feeds[0];
        if (feed) { if (!V12._podFeed) V12._podFeed = feed.id; loadEpisodes(feed); }
      }
    }
    function bindRadio(el) {
      const paintList = () => {
        const sts = ((V12S().media || {}).radio || {}).stations || []; const listEl = q('#v12-rad-list', el); if (!listEl) return;
        listEl.innerHTML = sts.length ? sts.map((s, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(s.name) + '</div><div class="v11-row-sub">' + esc(s.url) + '</div></div><button class="btn small-btn" data-v12-rad-play="' + i + '">▶</button><button class="btn small-btn danger" data-v12-rad-del="' + i + '">×</button></div>').join('') : '<div class="small muted">' + esc(L('Станций пока нет', 'No stations yet')) + '</div>';
        qa('[data-v12-rad-play]', listEl).forEach((b) => b.addEventListener('click', () => { const s = sts[Number(b.dataset.v12RadPlay)]; if (s) playAudio(s.url, s.name); }));
        qa('[data-v12-rad-del]', listEl).forEach((b) => b.addEventListener('click', async () => { const l2 = (((V12S().media || {}).radio || {}).stations || []).slice(); l2.splice(Number(b.dataset.v12RadDel), 1); await save({ media: { radio: { stations: l2 } } }); paintList(); }));
      };
      paintList();
      q('#v12-rad-add', el).addEventListener('click', async () => {
        const name = q('#v12-rad-name', el).value.trim(); const url = q('#v12-rad-url', el).value.trim();
        if (!/^https?:\/\//i.test(url)) { toast(L('Укажите http(s)-ссылку на поток', 'Enter an http(s) stream URL'), 'error'); return; }
        const sts = (((V12S().media || {}).radio || {}).stations || []).slice(); sts.push({ id: 's' + Date.now().toString(36), name: (name || url).slice(0, 100), url: url.slice(0, 1200) });
        await save({ media: { radio: { stations: sts } } }); q('#v12-rad-name', el).value = ''; q('#v12-rad-url', el).value = ''; paintList(); toast(L('Станция добавлена', 'Station added'), 'ok');
      });
    }
    qa('[data-v12-mtab]', m.card).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.v12Mtab; V12._podTab = tab; paint(); }));
    q('.v12-playpause', m.card).addEventListener('click', toggleAudio);
    paint();
  };

  // ================= Медиатека =================
  V12.openLibrary = function () {
    const md = V12S().media || {};
    if ((md.library || {}).enabled === false) { toast(L('Медиатека выключена в настройках (Инструменты)', 'Media library is disabled in Settings (Tools)')); return; }
    const m = modal(head(L('Медиатека', 'Media library')) + '<div class="set-hint">' + esc(L('Сохранённые аудио- и видеоссылки (mp3, m4a, mp4, webm…). «Играть всё» запускает очередь по порядку.', 'Saved audio and video links. “Play all” starts the queue in order.')) + '</div><div class="v12-lib-player"><video id="v12-lib-video" controls playsinline></video><div class="small muted" id="v12-lib-now"></div></div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v12-lib-title" placeholder="' + esc(L('Название', 'Title')) + '" style="width:160px"><input class="input" id="v12-lib-url" placeholder="https://…/file.mp3" style="flex:1;min-width:200px"><select class="select" id="v12-lib-type" style="width:auto"><option value="audio">' + esc(L('Аудио', 'Audio')) + '</option><option value="video">' + esc(L('Видео', 'Video')) + '</option></select><button class="btn primary" id="v12-lib-add">' + esc(L('Добавить', 'Add')) + '</button></div><div style="display:flex;gap:8px"><button class="btn" id="v12-lib-playall">▶ ' + esc(L('Играть всё', 'Play all')) + '</button><button class="btn" id="v12-lib-stop">■ ' + esc(L('Стоп', 'Stop')) + '</button></div><div class="v11-list" id="v12-lib-list"></div></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const video = q('#v12-lib-video', m.card); const nowEl = q('#v12-lib-now', m.card);
    let queue = []; let qIdx = -1;
    const items = () => ((V12S().media || {}).library || {}).items || [];
    const playAt = (idx) => {
      const list = items(); const it = list[idx]; if (!it) { queue = []; qIdx = -1; nowEl.textContent = ''; return; }
      qIdx = idx; video.src = it.url;
      try { const p = video.play(); if (p && p.catch) p.catch((e) => toast(L('Не удалось воспроизвести: ', 'Playback failed: ') + String((e && e.message) || e), 'error', 5000)); } catch {}
      nowEl.textContent = L('Сейчас: ', 'Now: ') + it.title;
    };
    video.addEventListener('ended', () => { if (queue.length && qIdx >= 0 && qIdx < queue.length - 1) { qIdx++; playAt(queue[qIdx]); } });
    const paintList = () => {
      const list = items(); const el = q('#v12-lib-list', m.card); if (!el) return;
      el.innerHTML = list.length ? list.map((it, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(it.title) + ' <span class="chip">' + esc(it.type === 'video' ? L('видео', 'video') : L('аудио', 'audio')) + '</span></div><div class="v11-row-sub">' + esc(it.url) + '</div></div><button class="btn small-btn" data-v12-lib-play="' + i + '">▶</button><button class="btn small-btn danger" data-v12-lib-del="' + i + '">×</button></div>').join('') : '<div class="small muted">' + esc(L('Медиатека пуста', 'Library is empty')) + '</div>';
      qa('[data-v12-lib-play]', el).forEach((b) => b.addEventListener('click', () => { queue = [Number(b.dataset.v12LibPlay)]; qIdx = 0; playAt(queue[0]); }));
      qa('[data-v12-lib-del]', el).forEach((b) => b.addEventListener('click', async () => { const l = items().slice(); l.splice(Number(b.dataset.v12LibDel), 1); await save({ media: { library: { items: l } } }); queue = []; qIdx = -1; paintList(); }));
    };
    paintList();
    q('#v12-lib-add', m.card).addEventListener('click', async () => {
      const title = q('#v12-lib-title', m.card).value.trim(); const url = q('#v12-lib-url', m.card).value.trim(); const type = q('#v12-lib-type', m.card).value === 'video' ? 'video' : 'audio';
      if (!/^https?:\/\//i.test(url)) { toast(L('Укажите http(s)-ссылку', 'Enter an http(s) URL'), 'error'); return; }
      const l = items().slice(); l.push({ id: 'l' + Date.now().toString(36), title: (title || url).slice(0, 160), url: url.slice(0, 1200), type, addedAt: Date.now() });
      await save({ media: { library: { items: l } } }); q('#v12-lib-title', m.card).value = ''; q('#v12-lib-url', m.card).value = ''; paintList(); toast(L('Добавлено в медиатеку', 'Added to library'), 'ok');
    });
    q('#v12-lib-playall', m.card).addEventListener('click', () => { const list = items(); if (!list.length) { toast(L('Медиатека пуста', 'Library is empty')); return; } queue = list.map((_, i) => i); qIdx = 0; playAt(0); });
    q('#v12-lib-stop', m.card).addEventListener('click', () => { try { video.pause(); video.removeAttribute('src'); video.load(); } catch {} queue = []; qIdx = -1; nowEl.textContent = ''; });
  };

  // ================= История цен и список желаний =================
  V12.openWishlist = function () {
    const md = V12S().media || {};
    if ((md.wishlist || {}).enabled === false) { toast(L('История цен выключена в настройках (Инструменты)', 'Price history is disabled in Settings (Tools)')); return; }
    const m = modal(head(L('История цен и список желаний', 'Price history & wishlist')) + '<div class="set-hint">' + esc(L('Добавьте товар с ценой. «Проверить цену» пытается прочитать цену со страницы (meta/JSON-LD) и сохраняет историю изменений.', 'Add a product with price. “Check price” tries to read the price from the page (meta/JSON-LD) and keeps history.')) + '</div><div class="v11-form"><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="v12-wl-title" placeholder="' + esc(L('Название товара', 'Product title')) + '" style="flex:1;min-width:150px"><input class="input" id="v12-wl-url" placeholder="https://…" style="flex:1;min-width:180px"><input class="input" id="v12-wl-price" type="number" step="0.01" min="0" placeholder="' + esc(L('Цена', 'Price')) + '" style="width:110px"><input class="input" id="v12-wl-cur" placeholder="RUB" value="RUB" style="width:70px"><button class="btn primary" id="v12-wl-add">' + esc(L('Добавить', 'Add')) + '</button></div><div class="small muted" id="v12-wl-msg"></div></div><div class="v11-list" id="v12-wl-list"></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const items = () => ((V12S().media || {}).wishlist || {}).items || [];
    const fmt = (n) => Number(n || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    const paintList = () => {
      const list = items(); const el = q('#v12-wl-list', m.card); if (!el) return;
      el.innerHTML = list.length ? list.map((it, i) => {
        const h = it.history || []; const first = h.length ? h[0].price : it.price; const last = it.price; const diff = first && last ? ((last - first) / first * 100) : 0;
        const histTxt = h.length ? h.slice(-4).map((x) => fmt(x.price)).join(' → ') : fmt(it.price);
        return '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(it.title) + '</div><div class="v11-row-sub">' + esc(it.url || '') + '</div><div class="small" style="margin-top:4px"><b>' + esc(fmt(it.price) + ' ' + it.currency) + '</b>' + (h.length > 1 ? ' <span class="' + (diff < 0 ? 'v11-ok' : diff > 0 ? 'v11-bad' : 'muted') + '">(' + (diff > 0 ? '+' : '') + diff.toFixed(1) + '%)</span>' : '') + ' · ' + esc(L('история: ', 'history: ') + histTxt) + '</div></div>' + (it.url ? '<button class="btn small-btn" data-v12-wl-open="' + i + '">' + esc(L('Открыть', 'Open')) + '</button>' : '') + '<button class="btn small-btn" data-v12-wl-check="' + i + '">' + esc(L('Проверить цену', 'Check price')) + '</button><button class="btn small-btn" data-v12-wl-edit="' + i + '">✎</button><button class="btn small-btn danger" data-v12-wl-del="' + i + '">×</button></div>';
      }).join('') : '<div class="small muted">' + esc(L('Список желаний пуст', 'Wishlist is empty')) + '</div>';
      const saveItems = (list2) => save({ media: { wishlist: { items: list2 } } });
      qa('[data-v12-wl-open]', el).forEach((b) => b.addEventListener('click', () => { const it = items()[Number(b.dataset.v12WlOpen)]; if (it && it.url) { try { PA.openUrlNewTab(it.url, { activate: true }); } catch {} } }));
      qa('[data-v12-wl-del]', el).forEach((b) => b.addEventListener('click', async () => { const l = items().slice(); l.splice(Number(b.dataset.v12WlDel), 1); await saveItems(l); paintList(); }));
      qa('[data-v12-wl-edit]', el).forEach((b) => b.addEventListener('click', async () => {
        const l = items().slice(); const it = l[Number(b.dataset.v12WlEdit)]; if (!it) return;
        const r = await PA.promptModal({ title: L('Изменить цену', 'Edit price'), okLabel: L('Сохранить', 'Save'), fields: [{ name: 'price', label: L('Цена', 'Price'), value: String(it.price || '') }] });
        if (!r) return; const pr = Number(String(r.price || '').replace(',', '.')); if (!Number.isFinite(pr) || pr <= 0) { toast(L('Некорректная цена', 'Invalid price'), 'error'); return; }
        it.history = (it.history || []).slice(); it.history.push({ ts: Date.now(), price: pr }); if (it.history.length > 80) it.history = it.history.slice(-80); it.price = pr;
        await saveItems(l); paintList(); toast(L('Цена обновлена', 'Price updated'), 'ok');
      }));
      qa('[data-v12-wl-check]', el).forEach((b) => b.addEventListener('click', async () => {
        const l = items().slice(); const it = l[Number(b.dataset.v12WlCheck)]; if (!it || !it.url) return;
        const msg = q('#v12-wl-msg', m.card); msg.textContent = L('Проверяю цену на странице…', 'Checking price on the page…'); b.disabled = true;
        const r = await inv('v12:fetchPrice', { url: it.url }); b.disabled = false;
        if (r && r.ok) {
          const old = Number(it.price) || 0; const pr = Math.round(Number(r.price) * 100) / 100;
          it.history = (it.history || []).slice(); it.history.push({ ts: Date.now(), price: pr }); if (it.history.length > 80) it.history = it.history.slice(-80);
          it.price = pr; if (r.currency) it.currency = String(r.currency).slice(0, 8);
          await saveItems(l); const d = old ? ((pr - old) / old * 100) : 0;
          msg.textContent = L('Цена обновлена: ', 'Price updated: ') + fmt(pr) + ' ' + it.currency + (old ? ' (' + (d > 0 ? '+' : '') + d.toFixed(1) + '%)' : '');
          toast(L('Цена обновлена', 'Price updated'), 'ok'); paintList();
        } else { msg.textContent = (r && r.error) || L('Не удалось получить цену', 'Could not fetch price'); toast(msg.textContent, 'error', 5000); }
      }));
    };
    paintList();
    q('#v12-wl-add', m.card).addEventListener('click', async () => {
      const title = q('#v12-wl-title', m.card).value.trim(); const url = q('#v12-wl-url', m.card).value.trim();
      const price = Number(q('#v12-wl-price', m.card).value); const currency = (q('#v12-wl-cur', m.card).value.trim() || 'RUB').toUpperCase().slice(0, 8);
      if (!title && !url) { toast(L('Укажите название или ссылку', 'Enter title or URL'), 'error'); return; }
      if (url && !/^https?:\/\//i.test(url)) { toast(L('Ссылка должна начинаться с http(s)://', 'URL must start with http(s)://'), 'error'); return; }
      const l = items().slice(); const pr = (Number.isFinite(price) && price > 0) ? Math.round(price * 100) / 100 : 0;
      l.push({ id: 'w' + Date.now().toString(36), title: (title || url).slice(0, 200), url: url.slice(0, 1200), price: pr, currency, history: pr ? [{ ts: Date.now(), price: pr }] : [], note: '' });
      await save({ media: { wishlist: { items: l } } }); q('#v12-wl-title', m.card).value = ''; q('#v12-wl-url', m.card).value = ''; q('#v12-wl-price', m.card).value = ''; paintList(); toast(L('Товар добавлен', 'Product added'), 'ok');
    });
  };

  // ================= EPUB-читалка =================
  V12.openEpubLibrary = function () {
    const md = V12S().media || {};
    if ((md.books || {}).enabled === false) { toast(L('EPUB-читалка выключена в настройках (Инструменты)', 'EPUB reader is disabled in Settings (Tools)')); return; }
    const m = modal(head(L('Библиотека EPUB', 'EPUB library')) + '<div class="set-hint">' + esc(L('Добавьте книги EPUB с компьютера. Читалка поддерживает оглавление, размер шрифта, темы и озвучку. Текст извлекается из глав (изображения не показываются).', 'Add EPUB books from your computer. Reader supports chapters, font size, themes and read-aloud. Text is extracted from chapters (images are not shown).')) + '</div><div class="v11-form"><div><button class="btn primary" id="v12-epub-add">' + esc(L('Добавить EPUB…', 'Add EPUB…')) + '</button></div><div class="v11-list" id="v12-epub-list"></div></div><div class="modal-actions"><button class="btn primary" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const books = () => ((V12S().media || {}).books || {}).books || [];
    const paintList = () => {
      const list = books(); const el = q('#v12-epub-list', m.card); if (!el) return;
      el.innerHTML = list.length ? list.map((b, i) => '<div class="v11-row"><div class="v11-row-main"><div class="v11-row-title">' + esc(b.title) + '</div><div class="v11-row-sub">' + esc(b.author || '') + ' · ' + esc(b.path) + '</div></div><button class="btn small-btn primary" data-v12-epub-open="' + i + '">' + esc(L('Читать', 'Read')) + '</button><button class="btn small-btn danger" data-v12-epub-del="' + i + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="small muted">' + esc(L('Библиотека пуста', 'Library is empty')) + '</div>';
      qa('[data-v12-epub-del]', el).forEach((b) => b.addEventListener('click', async () => { const l = books().slice(); l.splice(Number(b.dataset.v12EpubDel), 1); await save({ media: { books: { books: l } } }); paintList(); }));
      qa('[data-v12-epub-open]', el).forEach((b) => b.addEventListener('click', async () => {
        const book = books()[Number(b.dataset.v12EpubOpen)]; if (!book) return;
        const r = await inv('v12:epubOpen', { path: book.path });
        if (r && r.ok) { m.close(); V12.openEpubReader(book, r.chapters || []); } else toast((r && r.error) || L('Не удалось открыть книгу', 'Failed to open book'), 'error', 6000);
      }));
    };
    paintList();
    q('#v12-epub-add', m.card).addEventListener('click', async () => {
      const r = await inv('v12:epubPick'); if (!r || r.canceled) return;
      if (!r.ok || !r.meta) { toast((r && r.error) || L('Не удалось прочитать EPUB', 'Failed to read EPUB'), 'error', 6000); return; }
      const list = books().slice(); if (!list.some((b) => b.path === r.meta.path)) { list.push(r.meta); await save({ media: { books: { books: list } } }); toast(L('Книга добавлена: ', 'Book added: ') + r.meta.title, 'ok'); } else toast(L('Книга уже в библиотеке', 'Book is already in library'));
      paintList();
    });
  };
  V12.openEpubReader = function (book, chapters) {
    if (!Array.isArray(chapters) || !chapters.length) { toast(L('В книге нет текста', 'The book has no text'), 'error'); return; }
    const progAll = ((V12S().media || {}).books || {}).progress || {}; const prog = Object.assign({ chapter: 0, fontSize: 18, theme: 'dark' }, progAll[book.id] || {});
    const bmAll = ((V12S().media || {}).books || {}).bookmarks || {}; let bookmarks = Array.isArray(bmAll[book.id]) ? bmAll[book.id].slice() : []; let searchQ = ''; let searchRes = [];
    let idx = Math.max(0, Math.min(chapters.length - 1, Number(prog.chapter) || 0)); let fontSize = Math.max(14, Math.min(34, Number(prog.fontSize) || 18)); let theme = ['dark', 'sepia', 'light'].includes(prog.theme) ? prog.theme : 'dark'; let speaking = false;
    const ov = document.createElement('div'); ov.className = 'v12-epub-overlay'; ov.id = 'v12-epub-reader'; document.body.appendChild(ov);
    const saveProg = () => { try { const cur = ((V12S().media || {}).books || {}).progress || {}; const next = Object.assign({}, cur); next[book.id] = { chapter: idx, fontSize, theme }; save({ media: { books: { progress: next } } }); } catch {} };
    const speakText = () => {
      try {
        if (!('speechSynthesis' in window)) { toast(L('Озвучка недоступна', 'Speech synthesis unavailable'), 'error'); return; }
        const tmp = document.createElement('div'); tmp.innerHTML = chapters[idx].html || ''; const text = tmp.textContent || '';
        window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text.slice(0, 30000)); u.lang = PA.state.lang === 'en' ? 'en-US' : 'ru-RU';
        u.onend = () => { speaking = false; try { paint(); } catch {} }; window.speechSynthesis.speak(u); speaking = true;
      } catch (e) { toast(String((e && e.message) || e), 'error'); }
    };
    const fontCss = () => { try { const vf = ((PA.state.settings.v14 || {}).fonts) || {}; if (!vf.applyEpub) return ''; const st = window.QSDECFonts && QSDECFonts.state ? QSDECFonts.state() : null; if (st && st.ui) return 'font-family:"QSDECUiFont", Georgia, serif !important;'; } catch {} return ''; };
    const paint = () => {
      const ch = chapters[idx]; const labels = { dark: L('Тёмная', 'Dark'), sepia: L('Сепия', 'Sepia'), light: L('Светлая', 'Light') };
      ov.innerHTML = '<div class="v12-epub-card"><div class="v12-epub-head"><div class="v12-epub-title">' + esc(book.title || L('Книга', 'Book')) + ' <span class="small muted">' + esc(book.author || '') + '</span></div><button class="btn small-btn" data-v12epub="close">' + esc(L('Закрыть', 'Close')) + '</button></div><div class="v12-epub-controls"><button class="btn small-btn" data-v12epub="prev"' + (idx <= 0 ? ' disabled' : '') + '>‹</button><select class="select" data-v12epub="ch" style="flex:1;min-width:120px">' + chapters.map((c, i) => '<option value="' + i + '"' + (i === idx ? ' selected' : '') + '>' + esc((i + 1) + '. ' + (c.title || '')) + '</option>').join('') + '</select><button class="btn small-btn" data-v12epub="next"' + (idx >= chapters.length - 1 ? ' disabled' : '') + '>›</button><button class="btn small-btn" data-v12epub="minus">A−</button><span class="small muted">' + fontSize + 'px · ' + (idx + 1) + '/' + chapters.length + ' (' + Math.round(((idx + 1) / chapters.length) * 100) + '%)</span><button class="btn small-btn" data-v12epub="plus">A+</button><button class="btn small-btn" data-v12epub="theme">' + esc(labels[theme]) + '</button><button class="btn small-btn" data-v12epub="speak">' + (speaking ? L('Стоп', 'Stop') : L('Читать вслух', 'Read aloud')) + '</button><button class="btn small-btn" data-v12epub="bm">' + (bookmarks.some((b) => b.chapter === idx) ? L('Убрать закладку', 'Remove bookmark') : L('Закладка', 'Bookmark')) + '</button><input class="input" data-v12epub="q" value="' + esc(searchQ) + '" placeholder="' + esc(L('Поиск по книге…', 'Search in book…')) + '" style="max-width:170px"><button class="btn small-btn" data-v12epub="find">' + esc(L('Найти', 'Find')) + '</button></div>' + (bookmarks.length ? '<div class="small muted" style="padding:4px 12px;display:flex;gap:6px;flex-wrap:wrap">' + esc(L('Закладки: ', 'Bookmarks: ')) + bookmarks.map((b, k) => '<button class="btn tiny" data-v12epub-bm="' + k + '">' + esc((b.chapter + 1) + '. ' + (b.title || '')) + '</button>').join('') + '</div>' : '') + (searchRes.length ? '<div class="small muted" style="padding:4px 12px;display:flex;gap:6px;flex-wrap:wrap">' + searchRes.slice(0, 20).map((r, k) => '<button class="btn tiny" data-v12epub-sr="' + k + '">' + esc(r.title + ': …' + r.snippet + '…') + '</button>').join('') + '</div>' : '') + '<div class="v12-epub-content theme-' + theme + '" style="font-size:' + fontSize + 'px;' + fontCss() + '">' + (ch.html || '<p>' + esc(ch.title || '') + '</p>') + '</div></div>';
      const bind = (act, fn) => { const b = q('[data-v12epub="' + act + '"]', ov); if (b) b.addEventListener('click', fn); };
      bind('close', () => { try { window.speechSynthesis.cancel(); } catch {} try { document.removeEventListener('keydown', onKey); } catch {} ov.remove(); });
      bind('prev', () => { idx = Math.max(0, idx - 1); try { window.speechSynthesis.cancel(); } catch {} speaking = false; saveProg(); paint(); });
      bind('next', () => { idx = Math.min(chapters.length - 1, idx + 1); try { window.speechSynthesis.cancel(); } catch {} speaking = false; saveProg(); paint(); });
      bind('minus', () => { fontSize = Math.max(14, fontSize - 1); saveProg(); paint(); });
      bind('plus', () => { fontSize = Math.min(34, fontSize + 1); saveProg(); paint(); });
      bind('theme', () => { theme = theme === 'dark' ? 'sepia' : theme === 'sepia' ? 'light' : 'dark'; saveProg(); paint(); });
      bind('bm', () => { const at = bookmarks.findIndex((b) => b.chapter === idx); if (at >= 0) bookmarks.splice(at, 1); else bookmarks.push({ chapter: idx, title: String(chapters[idx].title || ('Глава ' + (idx + 1))).slice(0, 120) }); bookmarks = bookmarks.slice(-100); try { const cur = ((V12S().media || {}).books || {}).bookmarks || {}; const next = Object.assign({}, cur); next[book.id] = bookmarks; save({ media: { books: { bookmarks: next } } }); } catch {} paint(); });
      bind('find', () => { const inp = q('[data-v12epub="q"]', ov); searchQ = inp ? String(inp.value || '').trim() : ''; searchRes = []; if (searchQ.length >= 2) { const low = searchQ.toLowerCase(); const tmp = document.createElement('div'); for (let ci = 0; ci < chapters.length && searchRes.length < 40; ci++) { tmp.innerHTML = chapters[ci].html || ''; const txt = tmp.textContent || ''; const pos = txt.toLowerCase().indexOf(low); if (pos >= 0) searchRes.push({ chapter: ci, title: chapters[ci].title || ('Глава ' + (ci + 1)), snippet: txt.slice(Math.max(0, pos - 25), pos + searchQ.length + 25).replace(/\\s+/g, ' ') }); } } paint(); });
      qa('[data-v12epub-bm]', ov).forEach((b) => b.addEventListener('click', () => { const bm = bookmarks[Number(b.dataset.v12epubBm)]; if (!bm) return; idx = Math.max(0, Math.min(chapters.length - 1, bm.chapter)); try { window.speechSynthesis.cancel(); } catch {} speaking = false; saveProg(); paint(); }));
      qa('[data-v12epub-sr]', ov).forEach((b) => b.addEventListener('click', () => { const r = searchRes[Number(b.dataset.v12epubSr)]; if (!r) return; idx = Math.max(0, Math.min(chapters.length - 1, r.chapter)); try { window.speechSynthesis.cancel(); } catch {} speaking = false; saveProg(); paint(); }));
      bind('speak', () => { if (speaking) { try { window.speechSynthesis.cancel(); } catch {} speaking = false; paint(); } else speakText(); });
      const sel = q('[data-v12epub="ch"]', ov); if (sel) sel.addEventListener('change', () => { idx = Number(sel.value) || 0; try { window.speechSynthesis.cancel(); } catch {} speaking = false; saveProg(); paint(); });
    };
    const onKey = (e) => {
      try {
        if (e.key === 'ArrowLeft') { idx = Math.max(0, idx - 1); try { window.speechSynthesis.cancel(); } catch {} speaking = false; saveProg(); paint(); }
        else if (e.key === 'ArrowRight') { idx = Math.min(chapters.length - 1, idx + 1); try { window.speechSynthesis.cancel(); } catch {} speaking = false; saveProg(); paint(); }
        else if (e.key === 'Escape') { try { window.speechSynthesis.cancel(); } catch {} document.removeEventListener('keydown', onKey); ov.remove(); }
      } catch {}
    };
    document.addEventListener('keydown', onKey);
    paint();
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) { try { window.speechSynthesis.cancel(); } catch {} try { document.removeEventListener('keydown', onKey); } catch {} ov.remove(); } });
  };
  V12.openEpubFile = async function (fp) {
    try {
      const r = await inv('v12:epubOpen', { path: String(fp || '') });
      if (!r || !r.ok) { toast((r && r.error) || L('Не удалось открыть книгу', 'Failed to open book'), 'error', 6000); return; }
      let h = 7; const s = String(fp || ''); for (let i = 0; i < s.length; i++) h = ((h * 31 + s.charCodeAt(i)) >>> 0);
      const meta = { id: 'ep_' + h.toString(36), title: r.title || L('Книга', 'Book'), author: r.author || '', path: s };
      V12.openEpubReader(meta, r.chapters || []);
    } catch (e) { toast(String((e && e.message) || e), 'error'); }
  };
})();
