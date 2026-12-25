'use strict';
/* QSDEC Browser 1.3 — интерфейс новых функций: поисковики, приватность, профиль, Ollama, обновления, WebDAV, быстрый переход */
(function () {
  const A = () => window.PA;
  const esc = (s) => (window.PA && PA.esc ? PA.esc(s == null ? '' : s) : String(s == null ? '' : s));
  const L = (ru, en) => { try { return (window.PA && PA.state && PA.state.lang === 'en') ? en : ru; } catch { return ru; } };
  const inv = (ch, ...a) => window.PA.invoke(ch, ...a);
  const svg = (n, s) => (window.PA && PA.svg ? PA.svg(n, s || 16) : '');
  const toast = (m, k, t) => { try { PA.toast(m, k || 'info', t || 3500); } catch {} };
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  function modal(title, body, opts) {
    if (window.V11 && V11.modal) return V11.modal(V11.head(title) + body + '<div class="modal-actions"><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', opts || {});
    return null;
  }
  function switchBox(id, checked) { return '<label class="switch"><input type="checkbox" id="' + esc(id) + '"' + (checked ? ' checked' : '') + '><span class="track"></span></label>'; }
  function row(label, control, hint) {
    return '<div class="set-row"><div class="set-label"><div class="t">' + esc(label) + '</div>' + (hint ? '<div class="set-hint">' + esc(hint) + '</div>' : '') + '</div><div class="set-control">' + control + '</div></div>';
  }
  function validateTpl(tpl) { if (window.QSDECSearchEnginesUi) return window.QSDECSearchEnginesUi.validateTpl(tpl); return { ok: false, error: 'UI module not loaded' }; }
  function uniqueId(prefix) { if (window.QSDECSearchEnginesUi) return window.QSDECSearchEnginesUi.uniqueId(prefix); return (prefix || 'v13') + Date.now().toString(36); }
  function engineRow(e) { if (window.QSDECSearchEnginesUi) return window.QSDECSearchEnginesUi.engineRow(e); return ''; }
  function mountEngineManager(content) { if (window.QSDECSearchEnginesUi) return window.QSDECSearchEnginesUi.mountEngineManager(content); }

  // ======================================================================
  // 2. Приватность: fingerprinting + разрешения
  // ======================================================================
  const PERM_LABELS = {
    media: 'Камера / микрофон', camera: 'Камера', microphone: 'Микрофон', geolocation: 'Геолокация',
    notifications: 'Уведомления', 'clipboard-read': 'Буфер обмена', 'clipboard-sanitized-write': 'Запись в буфер',
    midiSysex: 'MIDI', pointerLock: 'Захват курсора', fullscreen: 'Полный экран', openExternal: 'Внешние приложения',
  };
  function permLabel(p) { return PERM_LABELS[p] || p; }
  function mountPrivacy(content) {
    const s = PA.state.settings || {};
    const fp = ((s.v10 && s.v10.privacy && s.v10.privacy.fpProfile) || ((s.privacy && s.privacy.antiFingerprint) ? 'standard' : 'off'));
    const ex = ((s.v13 && s.v13.privacy && s.v13.privacy.fpExceptions) || []);
    const card = document.createElement('div'); card.className = 'sect-card v13-privacy-card'; card.id = 'v13-privacy-card';
    card.innerHTML = '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Защита от fingerprinting', 'Fingerprinting protection')) + '</div><div class="set-hint">' + esc(L('Шум для canvas, WebGL и аудио-отпечатков. «Строгий» также подменяет часть параметров браузера. Для отдельных сайтов можно сделать исключение.', 'Noise for canvas, WebGL and audio fingerprints. “Strict” also spoofs some browser parameters. Per-site exceptions supported.')) + '</div></div><div class="set-control"><select class="select" id="v13-fp-profile"><option value="off"' + (fp === 'off' ? ' selected' : '') + '>' + esc(L('Выкл', 'Off')) + '</option><option value="standard"' + (fp === 'standard' ? ' selected' : '') + '>' + esc(L('Стандартный', 'Standard')) + '</option><option value="strict"' + (fp === 'strict' ? ' selected' : '') + '>' + esc(L('Строгий', 'Strict')) + '</option></select></div></div>'
      + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Исключения fingerprinting', 'Fingerprinting exceptions')) + '</div><div class="set-hint">' + esc(L('По одному домену в строке: например bank.ru или maps.example.com.', 'One domain per line: e.g. bank.ru or maps.example.com.')) + '</div></div><div class="set-control"><textarea class="input v13-textarea" id="v13-fp-exceptions" rows="4" placeholder="bank.ru&#10;maps.example.com">' + esc(ex.join('\n')) + '</textarea></div></div>'
      + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Разрешения сайтов', 'Site permissions')) + '</div><div class="set-hint">' + esc(L('Камера, микрофон, геолокация, уведомления и другие запросы. Новые запросы по умолчанию блокируются, пока вы не разрешите их здесь.', 'Camera, microphone, geolocation, notifications and other requests. New requests are blocked until allowed here.')) + '</div></div><div class="set-control"><button class="btn" type="button" id="v13-perm-clear">' + esc(L('Сбросить все', 'Reset all')) + '</button><button class="btn" type="button" id="v13-perm-log-clear">' + esc(L('Очистить журнал', 'Clear log')) + '</button></div></div>'
      + '<div class="v13-eng-add"><input class="input" id="v13-perm-origin" placeholder="https://example.com" maxlength="200"><select class="select" id="v13-perm-kind"><option value="media">Камера / микрофон</option><option value="geolocation">Геолокация</option><option value="notifications">Уведомления</option></select><button class="btn" type="button" id="v13-perm-allow">Разрешить</button><button class="btn" type="button" id="v13-perm-deny">Запретить</button></div>'
      + '<div id="v13-perm-list" class="v13-perm-list"></div>';
    content.appendChild(card);
    const listEl = card.querySelector('#v13-perm-list');
    const paintPerms = () => {
      const pr = (PA.state.settings.v10 && PA.state.settings.v10.privacy) || {}; const map = pr.permissions || {}; const log = Array.isArray(pr.permLog) ? pr.permLog : [];
      const origins = new Map();
      for (const origin of Object.keys(map)) origins.set(origin, { perms: new Set(Object.keys(map[origin] || {})) });
      for (const e of log) { if (!e || !e.origin) continue; if (!origins.has(e.origin)) origins.set(e.origin, { perms: new Set() }); origins.get(e.origin).perms.add(e.permission); }
      if (!origins.size) { listEl.innerHTML = '<div class="set-hint">' + esc(L('Запросов разрешений пока не было.', 'No permission requests yet.')) + '</div>'; return; }
      listEl.innerHTML = Array.from(origins.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([origin, info]) => {
        const perms = Array.from(info.perms).map((p) => {
          const state = (map[origin] && typeof map[origin][p] === 'boolean') ? map[origin][p] : null;
          return '<div class="v13-perm-row"><span class="v13-perm-name">' + esc(permLabel(p)) + '</span><span class="chip">' + esc(state === true ? L('разрешено', 'allowed') : state === false ? L('запрещено', 'blocked') : L('не задано', 'ask/blocked')) + '</span><button class="btn small-btn" data-v13-perm="' + esc(origin) + '" data-perm="' + esc(p) + '" data-allow="1">' + esc(L('Разрешить', 'Allow')) + '</button><button class="btn small-btn" data-v13-perm="' + esc(origin) + '" data-perm="' + esc(p) + '" data-allow="0">' + esc(L('Запретить', 'Block')) + '</button></div>';
        }).join('');
        return '<div class="v13-perm-origin"><div class="v13-perm-origin-name">' + esc(origin) + '</div>' + perms + '</div>';
      }).join('');
    };
    paintPerms();
    card.querySelector('#v13-fp-profile').addEventListener('change', async (e) => {
      const v = e.target.value;
      try { await PA.saveSettings({ v10: { privacy: { fpProfile: v } }, privacy: { antiFingerprint: v !== 'off' } }); toast(L('Режим fingerprinting сохранён', 'Fingerprinting mode saved'), 'ok'); } catch (er) { toast(String(er), 'error'); }
    });
    card.querySelector('#v13-fp-exceptions').addEventListener('change', async (e) => {
      const lines = String(e.target.value || '').split(/[\n,;]+/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\*\./, '')).filter(Boolean).slice(0, 200);
      try { await PA.saveSettings({ v13: { privacy: { fpExceptions: lines } } }); toast(L('Исключения сохранены', 'Exceptions saved'), 'ok'); } catch (er) { toast(String(er), 'error'); }
    });
    listEl.addEventListener('click', async (e) => {
      const b = e.target.closest && e.target.closest('[data-v13-perm]'); if (!b) return;
      try {
        const updated = await inv('perm:set', { origin: b.dataset.v13Perm, permission: b.dataset.perm, allowed: b.dataset.allow === '1' });
        if (updated && PA.applySettings) PA.applySettings(updated, { external: false });
        paintPerms();
      } catch (er) { toast(String(er), 'error'); }
    });
    card.querySelector('#v13-perm-clear').addEventListener('click', async () => {
      if (!confirm(L('Сбросить все разрешения сайтов?', 'Reset all site permissions?'))) return;
      try { const updated = await inv('perm:clear', {}); if (updated && PA.applySettings) PA.applySettings(updated, { external: false }); paintPerms(); toast(L('Разрешения сброшены', 'Permissions reset'), 'ok'); } catch (er) { toast(String(er), 'error'); }
    });
    card.querySelector('#v13-perm-log-clear').addEventListener('click', async () => {
      try { const updated = await inv('perm:log:clear'); if (updated && PA.applySettings) PA.applySettings(updated, { external: false }); paintPerms(); } catch (er) { toast(String(er), 'error'); }
    });
    const addPerm = async (allowed) => {
      const inp = card.querySelector('#v13-perm-origin'); const raw = (inp.value || '').trim();
      let origin = ''; try { origin = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw).origin.toLowerCase(); } catch {}
      if (!origin) { toast(L('Введите корректный адрес сайта', 'Enter a valid site address'), 'error'); inp.focus(); return; }
      try {
        const updated = await inv('perm:set', { origin, permission: card.querySelector('#v13-perm-kind').value, allowed: allowed === true });
        if (updated && PA.applySettings) PA.applySettings(updated, { external: false });
        inp.value = ''; paintPerms(); toast(allowed ? L('Разрешено', 'Allowed') : L('Запрещено', 'Blocked'), 'ok');
      } catch (er) { toast(String(er), 'error'); }
    };
    card.querySelector('#v13-perm-allow').addEventListener('click', () => addPerm(true));
    card.querySelector('#v13-perm-deny').addEventListener('click', () => addPerm(false));
  }

  // ======================================================================
  // 3. Закладки: проверка битых ссылок
  // ======================================================================
  async function reloadBootstrap() {
    try {
      const b = await inv('app:bootstrap');
      if (!b) return;
      if (PA.state) { PA.state.settings = b.settings; PA.state.bookmarks = b.bookmarks; PA.state.notes = b.notes; }
      if (PA.applySettings) PA.applySettings(b.settings, { external: false });
      if (PA.afterBookmarksChanged) PA.afterBookmarksChanged();
      if (PA.refreshInternalRoute) PA.refreshInternalRoute('settings');
    } catch {}
  }
  let linkUnsub = null;
  async function openLinkCheck() {
    const m = modal(L('Проверка битых ссылок', 'Broken links check'), '<div class="v13-lc-status" id="v13-lc-status">' + esc(L('Проверяю закладки…', 'Checking bookmarks…')) + '</div><div class="v13-lc-list" id="v13-lc-list"></div><div class="modal-actions"><button class="btn danger" id="v13-lc-remove" disabled>' + esc(L('Удалить битые', 'Remove broken')) + '</button><button class="btn" data-close>' + esc(L('Закрыть', 'Close')) + '</button></div>', { cls: 'v11-wide' });
    if (!m) return;
    const status = q('#v13-lc-status', m.card); const listBox = q('#v13-lc-list', m.card); const removeBtn = q('#v13-lc-remove', m.card);
    if (linkUnsub) { try { linkUnsub(); } catch {} linkUnsub = null; }
    linkUnsub = window.qsdec.on('v13:link-check-progress', (p) => { try { status.textContent = L('Проверено ', 'Checked ') + p.done + ' / ' + p.total; } catch {} });
    let results = [];
    try {
      const r = await inv('v13:bookmarksCheck', {});
      results = (r && r.results) || [];
    } catch (e) { status.textContent = String((e && e.message) || e); return; }
    if (linkUnsub) { try { linkUnsub(); } catch {} linkUnsub = null; }
    const bad = results.filter((x) => x.state !== 'ok' && x.state !== 'skipped');
    const broken = results.filter((x) => x.state === 'broken');
    status.textContent = L('Проверено: ', 'Checked: ') + results.length + ' · ' + L('проблемных: ', 'issues: ') + bad.length + ' · ' + L('битых: ', 'broken: ') + broken.length;
    const bmap = new Map((PA.state.bookmarks || []).map((b) => [String(b.id), b]));
    const sorted = results.slice().sort((a, b) => (a.state === 'ok' ? 1 : 0) - (b.state === 'ok' ? 1 : 0));
    listBox.innerHTML = sorted.map((x) => {
      const b = bmap.get(String(x.id)) || {};
      const cls = x.state === 'ok' ? 'ok' : x.state === 'auth' || x.state === 'timeout' || x.state === 'unavailable' ? 'warn' : 'bad';
      return '<div class="v13-lc-row v13-lc-' + cls + '" data-id="' + esc(x.id) + '"><div class="v13-lc-main"><div class="v13-lc-title">' + esc(b.title || x.url) + '</div><div class="v13-lc-url">' + esc(x.url) + '</div></div><span class="chip">' + esc(x.label || x.state) + '</span></div>';
    }).join('');
    removeBtn.disabled = !broken.length;
    removeBtn.onclick = async () => {
      if (!broken.length) return;
      if (!confirm(L('Удалить все битые ссылки?', 'Remove all broken links?'))) return;
      for (const x of broken) { try { await inv('bookmarks:delete', { id: x.id }); } catch {} }
      await reloadBootstrap();
      m.close(); toast(L('Битые ссылки удалены', 'Broken links removed'), 'ok');
    };
  }
  function injectBookmarkButton() {
    const root = q('#internal-pages'); if (!root) return;
    const dedupe = root.querySelector('#bm-dedupe'); if (!dedupe) return;
    const actions = dedupe.parentElement; if (!actions || actions.querySelector('#v13-link-check')) return;
    const btn = document.createElement('button'); btn.className = 'btn'; btn.id = 'v13-link-check'; btn.type = 'button'; btn.textContent = L('Проверить ссылки', 'Check links'); btn.addEventListener('click', openLinkCheck);
    const add = actions.querySelector('#bm-add'); actions.insertBefore(btn, add || null);
  }

  // ======================================================================
  // 4. Профиль, обновления, WebDAV
  // ======================================================================
  let updateInfo = null;
  let updateBusy = false;
  function setUpdateStatus(text) { const el = q('#v13-update-status'); if (el) el.textContent = text; }
  async function autoUpdate(info) {
    const cur = info || updateInfo;
    if (!cur || !cur.available || updateBusy) return false;
    const autoOn = !(PA.state.settings.v13 && PA.state.settings.v13.updates && PA.state.settings.v13.updates.autoInstall === false);
    if (!autoOn) { setUpdateStatus(L('Доступна версия ', 'Available version ') + cur.latest + L(' · автоустановка по кнопке отключена', ' · button auto-install disabled')); return false; }
    updateBusy = true;
    try {
      setUpdateStatus(L('Скачивание обновления ', 'Downloading update ') + (cur.latest || '') + '…');
      toast(L('Скачивание обновления…', 'Downloading update…'), 'info', 4000);
      const dl = await inv('v13:updates:download');
      if (!dl || !dl.ok) { setUpdateStatus((dl && dl.error) || L('Ошибка загрузки обновления', 'Update download failed')); toast((dl && dl.error) || L('Ошибка загрузки обновления', 'Update download failed'), 'error', 6000); return false; }
      setUpdateStatus(L('Распаковка и установка обновления…', 'Extracting and installing update…'));
      const inst = await inv('v13:updates:install');
      if (!inst || !inst.ok) { setUpdateStatus((inst && inst.error) || L('Ошибка установки обновления', 'Update installation failed')); toast((inst && inst.error) || L('Ошибка установки обновления', 'Update installation failed'), 'error', 6000); return false; }
      setUpdateStatus(L('Обновление установлено. Браузер перезапускается…', 'Update installed. Restarting browser…'));
      toast(L('Обновление устанавливается, браузер скоро перезапустится', 'Update is installing; the browser will restart soon'), 'ok', 5000);
      return true;
    } finally { updateBusy = false; }
  }
  async function runUpdateNow() {
    if (updateBusy) return;
    updateBusy = true;
    try {
      setUpdateStatus(L('Проверяю обновления…', 'Checking for updates…'));
      const r = await inv('v13:updates:check');
      if (!r || !r.ok) { setUpdateStatus((r && r.error) || L('Ошибка проверки обновлений', 'Update check failed')); toast((r && r.error) || L('Ошибка проверки обновлений', 'Update check failed'), 'error', 6000); return; }
      updateInfo = r;
      if (!r.available) { setUpdateStatus(L('Установлена последняя версия ', 'You have the latest version ') + r.current); toast(L('Установлена последняя версия', 'You have the latest version'), 'ok'); return; }
      setUpdateStatus(L('Доступна версия ', 'Available version ') + r.latest + L(' · начинаю обновление…', ' · starting update…'));
      updateBusy = false;
      await autoUpdate(r);
    } finally { updateBusy = false; }
  }
  function showUpdateBanner(info) {
    if (!info || !info.available) return; updateInfo = info;
    let ban = q('#v13-update-banner');
    if (!ban) { ban = document.createElement('div'); ban.id = 'v13-update-banner'; ban.className = 'v13-update-banner'; document.body.appendChild(ban); }
    ban.innerHTML = '<span>' + esc(L('Доступна новая версия ', 'New version available ')) + '<b>' + esc(info.latest || '') + '</b></span><button class="btn small-btn primary" type="button" data-v13-upd="auto">' + esc(L('Обновить', 'Update')) + '</button><button class="btn small-btn" type="button" data-v13-upd="later">' + esc(L('Позже', 'Later')) + '</button>';
    ban.querySelector('[data-v13-upd="later"]').addEventListener('click', () => ban.remove());
    ban.querySelector('[data-v13-upd="auto"]').addEventListener('click', () => { autoUpdate(info); });
    ban.classList.remove('hidden');
  }
  function mountData(content) {
    const s = PA.state.settings || {};
    const card = document.createElement('div'); card.className = 'sect-card v13-data-card'; card.id = 'v13-data-card';
    card.innerHTML = '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Зашифрованный профиль', 'Encrypted profile')) + '</div><div class="set-hint">' + esc(L('Экспорт и импорт закладок, заметок, истории, настроек и цитат в один файл .qsdecenc с шифрованием AES-256-GCM.', 'Export and import bookmarks, notes, history, settings and citations into one .qsdecenc file with AES-256-GCM.')) + '</div></div></div>'
      + '<div class="v13-form-grid"><input class="input" id="v13-profile-pass" type="password" placeholder="' + esc(L('Пароль шифрования', 'Encryption password')) + '" autocomplete="new-password"><div class="v13-checks"><label><input type="checkbox" value="settings" checked> ' + esc(L('Настройки', 'Settings')) + '</label><label><input type="checkbox" value="bookmarks" checked> ' + esc(L('Закладки', 'Bookmarks')) + '</label><label><input type="checkbox" value="notes" checked> ' + esc(L('Заметки', 'Notes')) + '</label><label><input type="checkbox" value="history" checked> ' + esc(L('История', 'History')) + '</label><label><input type="checkbox" value="citations" checked> ' + esc(L('Цитаты', 'Citations')) + '</label></div></div>'
      + '<div class="v13-actions"><button class="btn primary" type="button" id="v13-profile-export">' + esc(L('Экспортировать…', 'Export…')) + '</button><select class="select" id="v13-profile-mode"><option value="merge">' + esc(L('Импорт: объединить', 'Import: merge')) + '</option><option value="replace">' + esc(L('Импорт: заменить', 'Import: replace')) + '</option></select><button class="btn" type="button" id="v13-profile-import">' + esc(L('Импортировать…', 'Import…')) + '</button></div>'
      + '<div class="set-hint">' + esc(L('После импорта автоматически создаётся резервная копия текущего профиля. Пароли, cookies и 2FA-секреты в экспорт не включаются.', 'A backup of the current profile is created before import. Passwords, cookies and 2FA secrets are not included.')) + '</div>';
    content.appendChild(card);
    card.querySelector('#v13-profile-export').addEventListener('click', async () => {
      const pass = card.querySelector('#v13-profile-pass').value; if (pass.length < 4) { toast(L('Пароль должен быть не короче 4 символов', 'Password must be at least 4 characters'), 'error'); return; }
      const sections = qa('.v13-checks input:checked', card).map((x) => x.value); if (!sections.length) { toast(L('Выберите хотя бы один раздел', 'Select at least one section'), 'error'); return; }
      const r = await inv('v13:profileExport', { password: pass, sections }); if (r && r.canceled) return; if (r && r.ok) toast(L('Профиль экспортирован: ', 'Profile exported: ') + r.path, 'ok', 6000); else toast((r && r.error) || L('Ошибка экспорта', 'Export failed'), 'error', 6000);
    });
    card.querySelector('#v13-profile-import').addEventListener('click', async () => {
      const pass = card.querySelector('#v13-profile-pass').value; if (pass.length < 4) { toast(L('Введите пароль от файла профиля', 'Enter the profile file password'), 'error'); return; }
      const mode = card.querySelector('#v13-profile-mode').value;
      if (mode === 'replace' && !confirm(L('Заменить текущий профиль данными из файла?', 'Replace current profile with file data?'))) return;
      const r = await inv('v13:profileImport', { password: pass, mode }); if (r && r.canceled) return;
      if (r && r.ok) { await reloadBootstrap(); toast(L('Профиль импортирован', 'Profile imported'), 'ok', 5000); } else toast((r && r.error) || L('Ошибка импорта', 'Import failed'), 'error', 6000);
    });

    const updCard = document.createElement('div'); updCard.className = 'sect-card v13-updates-card'; updCard.id = 'v13-updates-card';
    const vi = (s.v13 && s.v13.updates) || {};
    updCard.innerHTML = '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Автообновление по кнопке', 'Button auto-update')) + '</div><div class="set-hint">' + esc(L('Автоматическая проверка обновлений выполняется только после включения настройки «Автообновление» в разделе «Данные». Без согласия пользователя сетевые запросы обновлений не выполняются. По кнопке «Обновить» браузер скачивает, распаковывает, устанавливает обновление и перезапускается.', 'Updates are checked in the background every 5 minutes and only notify. Nothing is downloaded without clicking “Update”. The button downloads, extracts, installs and restarts the browser.')) + '</div></div><div class="set-control">' + switchBox('v13-auto-install', vi.autoInstall !== false) + '</div></div>'
      + '<div class="v13-update-status" id="v13-update-status">' + esc(L('Проверка обновлений выполняется по кнопке «Обновить» или после включения настройки «Автообновление» в разделе «Данные». Нажмите «Обновить», чтобы скачать и установить новую версию.', 'Updates are checked every 5 minutes. Press “Update” to download and install a new version.')) + '</div>'
      + '<div class="v13-actions"><button class="btn primary" type="button" id="v13-upd-check">' + esc(L('Обновить', 'Update')) + '</button></div>';
    content.appendChild(updCard);
    updCard.querySelector('#v13-auto-install').addEventListener('change', async (e) => { try { await PA.saveSettings({ v13: { updates: { autoInstall: e.target.checked } } }); toast(e.target.checked ? L('Автоустановка по кнопке включена', 'Button auto-update enabled') : L('Автоустановка по кнопке выключена', 'Button auto-update disabled'), 'ok'); } catch (er) { toast(String(er), 'error'); } });
    updCard.querySelector('#v13-upd-check').addEventListener('click', () => runUpdateNow());

    const syncCard = document.createElement('div'); syncCard.className = 'sect-card v13-sync-card'; syncCard.id = 'v13-sync-card';
    const sy = (s.v13 && s.v13.sync) || {};
    syncCard.innerHTML = '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Синхронизация WebDAV', 'WebDAV sync')) + '</div><div class="set-hint">' + esc(L('Закладки, заметки и настройки шифруются на устройстве (AES-256-GCM) и сохраняются в WebDAV. Пароль WebDAV и фраза шифрования хранятся через системное хранилище.', 'Bookmarks, notes and settings are encrypted on-device (AES-256-GCM) and stored in WebDAV. Password and passphrase are kept in the OS secret store.')) + '</div></div><div class="set-control">' + switchBox('v13-sync-enabled', sy.enabled === true) + '</div></div>'
      + '<div class="v13-form-grid"><input class="input" id="v13-sync-url" placeholder="https://cloud.example.com/remote.php/dav/files/user" value="' + esc(sy.url || '') + '"><input class="input" id="v13-sync-user" placeholder="' + esc(L('Логин WebDAV', 'WebDAV username')) + '" value="' + esc(sy.username || '') + '"><input class="input" id="v13-sync-pass" type="password" placeholder="' + esc(L('Пароль WebDAV (пусто — оставить текущий)', 'WebDAV password (empty = keep current)')) + '" autocomplete="new-password"><input class="input" id="v13-sync-phrase" type="password" placeholder="' + esc(L('Пароль шифрования (минимум 6 символов)', 'Encryption passphrase (min 6 chars)')) + '" autocomplete="new-password"><input class="input" id="v13-sync-dir" placeholder="QSDECSync" value="' + esc(sy.remoteDir || 'QSDECSync') + '"><label class="v13-inline"><input type="checkbox" id="v13-sync-auto"' + (sy.auto === true ? ' checked' : '') + '> ' + esc(L('Автосинхронизация', 'Auto sync')) + '</label><input class="input" id="v13-sync-min" type="number" min="5" max="1440" value="' + esc(String(sy.intervalMin || 15)) + '"><span class="set-hint">' + esc(L('Интервал, мин', 'Interval, min')) + '</span></div>'
      + '<div class="v13-actions"><button class="btn primary" type="button" id="v13-sync-save">' + esc(L('Сохранить', 'Save')) + '</button><button class="btn" type="button" id="v13-sync-test">' + esc(L('Проверить связь', 'Test connection')) + '</button><button class="btn" type="button" id="v13-sync-now">' + esc(L('Синхронизировать', 'Sync now')) + '</button></div>'
      + '<div class="set-hint" id="v13-sync-status">' + esc(sy.lastSync ? L('Последняя синхронизация: ', 'Last sync: ') + new Date(sy.lastSync).toLocaleString() : L('Синхронизация ещё не выполнялась.', 'Not synced yet.')) + '</div>';
    content.appendChild(syncCard);
    const syncStatus = syncCard.querySelector('#v13-sync-status');
    const getCfg = () => ({
      enabled: syncCard.querySelector('#v13-sync-enabled').checked,
      url: syncCard.querySelector('#v13-sync-url').value.trim(),
      username: syncCard.querySelector('#v13-sync-user').value.trim(),
      password: syncCard.querySelector('#v13-sync-pass').value,
      passphrase: syncCard.querySelector('#v13-sync-phrase').value,
      remoteDir: syncCard.querySelector('#v13-sync-dir').value.trim() || 'QSDECSync',
      auto: syncCard.querySelector('#v13-sync-auto').checked,
      intervalMin: Number(syncCard.querySelector('#v13-sync-min').value) || 15,
    });
    const saveSync = async () => {
      const c = getCfg();
      if (c.enabled && !c.url) { toast(L('Укажите WebDAV URL', 'Enter WebDAV URL'), 'error'); return false; }
      if (c.enabled && c.passphrase && c.passphrase.length < 8) { toast(L('Пароль шифрования — минимум 8 символов, используйте разные регистры/цифры/символы', 'Encryption passphrase must be at least 8 characters; mix cases/digits/symbols'), 'error'); return false; }
      const r = await inv('v13:sync:saveConfig', { enabled: c.enabled, url: c.url, username: c.username, remoteDir: c.remoteDir, auto: c.auto, intervalMin: c.intervalMin });
      if (!r || !r.ok) { toast((r && r.error) || L('Ошибка сохранения', 'Save failed'), 'error'); return false; }
      if (c.password || c.passphrase) {
        const sr = await inv('v13:sync:saveSecret', { password: c.password || undefined, passphrase: c.passphrase || undefined });
        if (!sr || !sr.ok) { toast((sr && sr.error) || L('Ошибка сохранения секрета', 'Secret save failed'), 'error'); return false; }
        syncCard.querySelector('#v13-sync-pass').value = ''; syncCard.querySelector('#v13-sync-phrase').value = '';
      }
      await reloadBootstrap();
      return true;
    };
    syncCard.querySelector('#v13-sync-save').addEventListener('click', async () => { if (await saveSync()) toast(L('Настройки синхронизации сохранены', 'Sync settings saved'), 'ok'); });
    syncCard.querySelector('#v13-sync-test').addEventListener('click', async () => { if (!(await saveSync())) return; syncStatus.textContent = L('Проверяю WebDAV…', 'Testing WebDAV…'); const r = await inv('v13:sync:test'); syncStatus.textContent = (r && r.ok) ? L('Связь с WebDAV установлена', 'WebDAV connection OK') : ((r && r.error) || L('Ошибка WebDAV', 'WebDAV error')); });
    syncCard.querySelector('#v13-sync-now').addEventListener('click', async () => { if (!(await saveSync())) return; syncStatus.textContent = L('Синхронизация…', 'Syncing…'); const r = await inv('v13:sync:now'); if (r && r.ok) { syncStatus.textContent = L('Синхронизировано: закладок ', 'Synced: bookmarks ') + r.bookmarks + ', ' + L('заметок ', 'notes ') + r.notes; toast(L('Синхронизация завершена', 'Sync complete'), 'ok'); } else syncStatus.textContent = (r && r.error) || L('Ошибка синхронизации', 'Sync failed'); });
  }

  // ======================================================================
  // 5. Ollama manager
  // ======================================================================
  async function refreshOllama(card) {
    const status = q('#v13-ollama-status', card); const list = q('#v13-ollama-list', card);
    status.textContent = L('Проверяю Ollama…', 'Checking Ollama…'); list.innerHTML = '';
    const r = await inv('v13:ollama:list');
    if (!r || !r.ok) { status.textContent = (r && r.error) || L('Ollama недоступен', 'Ollama unavailable'); list.innerHTML = '<div class="set-hint">' + esc(L('Убедитесь, что Ollama запущена и адрес в настройках верный.', 'Make sure Ollama is running and the endpoint is correct.')) + '</div>'; return; }
    status.textContent = L('Ollama ', 'Ollama ') + (r.version || '') + ' · ' + L('моделей: ', 'models: ') + r.models.length + ' · ' + r.endpoint;
    const cur = (PA.state.settings.localai && PA.state.settings.localai.model) || '';
    list.innerHTML = r.models.length ? r.models.map((m) => '<div class="v13-ollama-row"><div class="v13-ollama-main"><div class="v13-ollama-name">' + esc(m.name) + '</div><div class="v13-ollama-sub">' + (PA.fmtBytes ? PA.fmtBytes(m.size) : m.size) + (m.modifiedAt ? ' · ' + esc(String(m.modifiedAt).slice(0, 19).replace('T', ' ')) : '') + '</div></div>' + (cur === m.name ? '<span class="chip">' + esc(L('выбрана', 'selected')) + '</span>' : '<button class="btn small-btn" type="button" data-v13-ollama-pick="' + esc(m.name) + '">' + esc(L('Выбрать', 'Select')) + '</button>') + '<button class="btn small-btn danger" type="button" data-v13-ollama-del="' + esc(m.name) + '">' + esc(L('Удалить', 'Delete')) + '</button></div>').join('') : '<div class="set-hint">' + esc(L('Моделей пока нет. Скачайте модель ниже.', 'No models yet. Pull one below.')) + '</div>';
  }
  function mountOllama(content) {
    const card = document.createElement('div'); card.className = 'sect-card v13-ollama-card'; card.id = 'v13-ollama-manager';
    card.innerHTML = '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Менеджер моделей Ollama', 'Ollama model manager')) + '</div><div class="set-hint">' + esc(L('Проверка доступности, скачивание, выбор и удаление локальных моделей. Данные не отправляются в облако.', 'Check availability, pull, select and delete local models. Nothing is sent to the cloud.')) + '</div></div><div class="set-control"><button class="btn" type="button" id="v13-ollama-check">' + esc(L('Проверить доступность', 'Check availability')) + '</button></div></div>'
      + '<div class="set-hint" id="v13-ollama-status">' + esc(L('Нажмите «Проверить доступность».', 'Press “Check availability”.')) + '</div>'
      + '<div class="v13-ollama-list" id="v13-ollama-list"></div>'
      + '<div class="v13-eng-add"><input class="input" id="v13-ollama-pull-name" placeholder="qwen2.5:7b" maxlength="120"><button class="btn primary" type="button" id="v13-ollama-pull">' + esc(L('Скачать модель', 'Pull model')) + '</button></div>'
      + '<div class="v13-progress"><div class="v13-progress-bar" id="v13-ollama-progress-bar"></div></div><div class="set-hint" id="v13-ollama-progress">' + esc(L('Прогресс загрузки появится здесь.', 'Download progress will appear here.')) + '</div>';
    content.appendChild(card);
    card.querySelector('#v13-ollama-check').addEventListener('click', () => refreshOllama(card));
    card.querySelector('#v13-ollama-pull').addEventListener('click', async () => {
      const inp = card.querySelector('#v13-ollama-pull-name'); const name = (inp.value || '').trim(); if (!name) { toast(L('Введите название модели', 'Enter model name'), 'error'); inp.focus(); return; }
      const btn = card.querySelector('#v13-ollama-pull'); btn.disabled = true; card.querySelector('#v13-ollama-progress').textContent = L('Скачивание ', 'Pulling ') + name + '…';
      const r = await inv('v13:ollama:pull', { model: name });
      btn.disabled = false;
      if (r && r.ok) { toast(L('Модель скачана', 'Model pulled'), 'ok'); inp.value = ''; refreshOllama(card); } else { card.querySelector('#v13-ollama-progress').textContent = (r && r.error) || L('Ошибка загрузки', 'Pull failed'); }
    });
    card.querySelector('#v13-ollama-list').addEventListener('click', async (e) => {
      const pick = e.target.closest && e.target.closest('[data-v13-ollama-pick]');
      if (pick) { const name = pick.dataset.v13OllamaPick; try { await PA.saveSettings({ localai: { model: name } }); const inp = q('#localai-model'); if (inp) inp.value = name; toast(L('Модель выбрана: ', 'Selected model: ') + name, 'ok'); refreshOllama(card); } catch (er) { toast(String(er), 'error'); } return; }
      const del = e.target.closest && e.target.closest('[data-v13-ollama-del]');
      if (del) { const name = del.dataset.v13OllamaDel; if (!confirm(L('Удалить модель ', 'Delete model ') + name + '?')) return; const r = await inv('v13:ollama:delete', { model: name }); if (r && r.ok) { toast(L('Модель удалена', 'Model deleted'), 'ok'); refreshOllama(card); } else toast((r && r.error) || L('Ошибка удаления', 'Delete failed'), 'error'); }
    });
    refreshOllama(card).catch(() => {});
  }
  function updateOllamaProgress(p) {
    try {
      const bar = q('#v13-ollama-progress-bar'); const txt = q('#v13-ollama-progress');
      const pct = p.total ? Math.min(100, Math.round((p.completed / p.total) * 100)) : (p.percent || 0);
      if (bar) bar.style.width = pct + '%';
      if (txt) txt.textContent = (p.status || L('Загрузка', 'Pulling')) + (p.total ? ' · ' + pct + '%' : '');
    } catch {}
  }

  // ======================================================================
  // 6. Быстрый переход к найденному слову
  // ======================================================================
  let jumpCleanup = null;
  function clearJumpBar() { if (window.QSDECJumpBar) return window.QSDECJumpBar.clearJumpBar(); }
  function showJumpBar(tab, qtext) { if (window.QSDECJumpBar) return window.QSDECJumpBar.showJumpBar(tab, qtext); }
  function jumpToWord(tabId, query) { if (window.QSDECJumpBar) return window.QSDECJumpBar.jumpToWord(tabId, query); }

  // ======================================================================
  // 7. ИИ-команды из контекстного меню
  // ======================================================================
  async function onAiCommand(payload) {
    const action = payload && payload.action; if (!action) return;
    const s = PA.state.settings || {}; let model = (s.localai && s.localai.model) || '';
    if (!model) {
      try { const st = await inv('v13:ollama:list'); if (st && st.ok && st.models.length) { model = st.models[0].name; await PA.saveSettings({ localai: { model } }); } } catch {}
    }
    if (!model) { toast(L('Сначала выберите модель Ollama в настройках → Инструменты.', 'Select an Ollama model in Settings → Tools first.'), 'error', 6000); return; }
    let text = String((payload && payload.text) || '').trim();
    if (action === 'summarize') {
      const tab = PA.activeWebTab ? PA.activeWebTab() : ((PA.state.tabs || []).find((x) => x.id === PA.state.activeId));
      if (tab && tab.webview) { try { text = String(await tab.webview.executeJavaScript('(document.body && document.body.innerText || "").slice(0, 16000)', true) || ''); } catch {} }
      text = text.slice(0, 16000);
    } else text = text.slice(0, 8000);
    if (!text) { toast(L('Нет текста для обработки', 'No text to process'), 'error'); return; }
    const title = action === 'explain' ? L('Объяснить выделенное', 'Explain selection') : L('Сводка по странице', 'Page summary');
    const m = modal('QSDEC AI · ' + title, '<div class="v13-ai-loading" id="v13-ai-body">' + esc(L('Думаю…', 'Thinking…')) + '</div>', { cls: 'v11-wide' });
    if (!m) return;
    const sys = action === 'explain'
      ? L('Ты помощник в браузере. Кратко и понятно объясни выделенный фрагмент. Не придумывай факты, если данных недостаточно.', 'You are a browser assistant. Briefly and clearly explain the selected fragment. Do not invent facts.')
      : L('Ты помощник в браузере. Сделай краткую структурированную сводку страницы: главная мысль, ключевые пункты, выводы. Не придумывай факты.', 'You are a browser assistant. Summarize the page: main idea, key points, conclusions. Do not invent facts.');
    let r;
    try { r = await inv('localai:chat', { model, messages: [{ role: 'system', content: sys }, { role: 'user', content: text }] }); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    const body = m.card.querySelector('#v13-ai-body'); if (!body) return;
    if (!r || !r.ok) { body.textContent = (r && r.error) || L('Ошибка Ollama', 'Ollama error'); return; }
    const out = String(r.content || '').trim();
    body.innerHTML = '<div class="v13-ai-result" id="v13-ai-result"></div><div class="v13-actions"><button class="btn" type="button" id="v13-ai-copy">' + esc(L('Копировать', 'Copy')) + '</button></div>';
    body.querySelector('#v13-ai-result').textContent = out;
    body.querySelector('#v13-ai-copy').addEventListener('click', async () => { try { await inv('app:copyText', out); toast(L('Скопировано', 'Copied'), 'ok'); } catch {} });
  }

  // ======================================================================
  // Оформление и раскладка главного окна
  // ======================================================================
  const APP_DEFAULTS = {
    accent: '', accent2: '', bg: '', surface: '', text: '', border: '',
    mainBg: { mode: 'theme', color: '#0f0d1a', c1: '#0f0d1a', c2: '#1e1b4b', image: '', dim: 0, opacity: 100, blur: 0, pos: 'center', fit: 'cover', crop: null },
    sideBg: { mode: 'theme', color: '#171428', c1: '#171428', c2: '#1e1b4b', image: '', dim: 0, opacity: 100, blur: 0, crop: null },
    density: 'normal', radius: 0, shadows: true, animations: true, fontFamily: '', tabStyle: 'rounded',
  };
  const LAYOUT_DEFAULTS = {
    toolbarLeft: ['btn-back', 'btn-forward', 'btn-reload', 'btn-home'],
    toolbarRight: ['btn-photo-search', 'btn-adblock', 'btn-downloads', 'btn-private', 'btn-sidebar', 'btn-menu'],
    hidden: [], addressMax: 0, addressAlign: 'left',
  };
  const HOME_DEFAULTS = {
    order: ['clock', 'greeting', 'search', 'widgets', 'links'], hidden: [], align: 'center',
    topOffset: 0, blockGap: 10, searchWidth: 660, weatherCorner: 'tr', footerCorner: 'br',
  };
  const HOME_LABELS = {
    clock: ['Часы', 'Clock'], greeting: ['Приветствие', 'Greeting'], search: ['Строка поиска', 'Search bar'],
    widgets: ['Виджеты NSV', 'NSV widgets'], links: ['Быстрые ссылки', 'Quick links'],
  };
  const CORNER_OPTS = [['tr', 'Сверху справа', 'Top right'], ['tl', 'Сверху слева', 'Top left'], ['br', 'Снизу справа', 'Bottom right'], ['bl', 'Снизу слева', 'Bottom left'], ['hidden', 'Скрыть', 'Hidden']];
  const TB_LABELS = {
    'btn-back': 'Назад', 'btn-forward': 'Вперёд', 'btn-reload': 'Обновить', 'btn-home': 'Домой',
    'btn-photo-search': 'Поиск по фото', 'btn-adblock': 'Блокировщик', 'btn-downloads': 'Загрузки',
    'btn-private': 'Приватное окно', 'btn-sidebar': 'Боковая панель', 'btn-menu': 'Меню',
  };
  function v13Appearance() {
    const a = ((PA.state.settings && PA.state.settings.v13 && PA.state.settings.v13.appearance) || {});
    return Object.assign({}, APP_DEFAULTS, a, {
      mainBg: Object.assign({}, APP_DEFAULTS.mainBg, a.mainBg || {}),
      sideBg: Object.assign({}, APP_DEFAULTS.sideBg, a.sideBg || {}),
    });
  }
  function v13Layout() {
    const l = ((PA.state.settings && PA.state.settings.v13 && PA.state.settings.v13.layout) || {});
    return {
      toolbarLeft: Array.isArray(l.toolbarLeft) && l.toolbarLeft.length ? l.toolbarLeft.slice() : LAYOUT_DEFAULTS.toolbarLeft.slice(),
      toolbarRight: Array.isArray(l.toolbarRight) && l.toolbarRight.length ? l.toolbarRight.slice() : LAYOUT_DEFAULTS.toolbarRight.slice(),
      hidden: Array.isArray(l.hidden) ? l.hidden.slice() : [],
      addressMax: Number(l.addressMax) || 0,
      addressAlign: ['left', 'center', 'right'].includes(l.addressAlign) ? l.addressAlign : 'left',
    };
  }
  function v13HomeLayout() {
    const h = ((PA.state.settings && PA.state.settings.v13 && PA.state.settings.v13.homeLayout) || {});
    const known = HOME_DEFAULTS.order;
    const order = (Array.isArray(h.order) ? h.order.filter((x) => known.includes(x)) : []).filter((x, i, a) => a.indexOf(x) === i);
    for (const id of known) if (!order.includes(id)) order.push(id);
    const hidden = Array.isArray(h.hidden) ? h.hidden.filter((x) => known.includes(x)) : [];
    const corners = ['tr', 'tl', 'br', 'bl', 'hidden'];
    return {
      order, hidden,
      align: ['left', 'center', 'right'].includes(h.align) ? h.align : 'center',
      topOffset: Math.max(0, Math.min(200, Number(h.topOffset) || 0)),
      blockGap: Math.max(0, Math.min(48, Number(h.blockGap) || 0)),
      searchWidth: Math.max(320, Math.min(900, Number(h.searchWidth) || 660)),
      weatherCorner: corners.includes(h.weatherCorner) ? h.weatherCorner : 'tr',
      footerCorner: corners.includes(h.footerCorner) ? h.footerCorner : 'br',
    };
  }
  function applyLayout() {
    try {
      const lay = v13Layout();
      const tb = document.getElementById('toolbar');
      if (tb) {
        const groups = Array.from(tb.children).filter((el) => el && el.classList && el.classList.contains('tb-group'));
        if (groups.length >= 2) {
          (lay.toolbarLeft || []).forEach((id) => { if (/^btn-[a-z-]+$/.test(id)) { const b = document.getElementById(id); if (b) groups[0].appendChild(b); } });
          (lay.toolbarRight || []).forEach((id) => { if (/^btn-[a-z-]+$/.test(id)) { const b = document.getElementById(id); if (b) groups[1].appendChild(b); } });
        }
      }
      let st = document.getElementById('v13-layout-style');
      if (!st) { st = document.createElement('style'); st.id = 'v13-layout-style'; document.head.appendChild(st); }
      const rules = [];
      (lay.hidden || []).forEach((id) => { if (/^btn-[a-z-]+$/.test(id)) rules.push('#toolbar #' + id + '{display:none!important;}'); });
      const max = Number(lay.addressMax) || 0;
      const align = lay.addressAlign || 'left';
      const maxW = max > 0 ? Math.min(1600, Math.max(320, max)) : (align === 'center' ? 720 : 0);
      if (maxW > 0) rules.push('#toolbar #address-wrap{max-width:' + maxW + 'px;}');
      rules.push('#toolbar > .tb-group:first-child{order:1;}');
      rules.push('#toolbar > .tb-group:last-child{order:3;}');
      rules.push('#toolbar #address-wrap{order:2;}');
      if (align === 'center') rules.push('#toolbar #address-wrap{margin-left:auto;margin-right:auto;}');
      else if (align === 'right') rules.push('#toolbar #address-wrap{margin-left:auto;margin-right:0;}');
      else rules.push('#toolbar #address-wrap{margin-left:0;margin-right:0;}');
      st.textContent = rules.join('\n');
    } catch (e) { console.error('v13 applyLayout', e); }
  }
  function applyHomeLayout(rootEl) {
    try {
      const hl = v13HomeLayout();
      let roots = [];
      if (rootEl) {
        const el = (rootEl.classList && rootEl.classList.contains('nt-page')) ? rootEl : (rootEl.querySelector ? rootEl.querySelector('.nt-page') : null);
        if (el) roots = [el];
      } else {
        roots = Array.from(document.querySelectorAll('.nt-page'));
      }
      roots.forEach((root) => {
        root.dataset.homeLayout = '1';
        root.dataset.homeAlign = hl.align;
        root.dataset.homeWeather = hl.weatherCorner;
        root.dataset.homeFooter = hl.footerCorner;
        root.style.setProperty('--nt-top-offset', hl.topOffset + 'px');
        root.style.setProperty('--nt-gap', hl.blockGap + 'px');
        root.style.setProperty('--nt-search-w', hl.searchWidth + 'px');
        const inner = root.querySelector('.nt-inner');
        if (inner) {
          hl.order.forEach((id) => {
            const el = root.querySelector('[data-nt-block="' + id + '"]');
            if (!el) return;
            el.style.display = hl.hidden.includes(id) ? 'none' : '';
            inner.appendChild(el);
          });
        }
      });
    } catch (e) { console.error('v13 applyHomeLayout', e); }
  }
  function cropRatioValue(key, isSide) {
    const r = key === 'window' ? (window.innerWidth / Math.max(1, window.innerHeight)) : key === 'panel' ? (Math.max(220, Math.min(520, (PA.state.settings.sidebar && Number(PA.state.settings.sidebar.width)) || 280)) / Math.max(360, window.innerHeight || 720)) : 0;
    if (r > 0) return Math.max(0.25, Math.min(4, r));
    if (key === '16:9') return 16 / 9;
    if (key === '16:10') return 16 / 10;
    if (key === '4:3') return 4 / 3;
    if (key === '1:1') return 1;
    if (key === '9:16') return 9 / 16;
    return isSide ? 0.4 : (window.innerWidth / Math.max(1, window.innerHeight));
  }
  function openBgCropEditor(imageData, existingCrop, isSide, onApply) {
    const root = document.getElementById('modal-root') || document.body;
    if (!root) return;
    const prev = root.querySelector('.v13-crop-overlay'); if (prev) prev.remove();
    const defaultRatio = isSide ? 'panel' : 'window';
    const ratioOpts = [['window', L('Окно (текущие пропорции)', 'Window (current ratio)')], ['16:9', '16:9'], ['16:10', '16:10'], ['4:3', '4:3'], ['1:1', '1:1'], ['9:16', '9:16'], ['panel', L('Боковая панель', 'Sidebar panel')]];
    let ratioKey = (existingCrop && ['window', 'panel', '16:9', '16:10', '4:3', '1:1', '9:16'].includes(existingCrop.ratio)) ? existingCrop.ratio : defaultRatio;
    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop v13-crop-overlay';
    overlay.innerHTML = '<div class="modal-card v13-crop-modal" role="dialog" aria-modal="true">'
      + '<div class="pa-head"><span class="modal-title">' + esc(isSide ? L('Кадрирование фона боковой панели', 'Sidebar background crop') : L('Кадрирование фона окна', 'Window background crop')) + '</span><button class="icon-btn small" type="button" data-crop-cancel title="' + esc(L('Закрыть', 'Close')) + '">✕</button></div>'
      + '<div class="v13-crop-body">'
      + '<div class="v13-crop-hint">' + esc(L('Перетаскивайте фото мышью, приближайте колесом или ползунком. Яркая область — то, что попадёт в фон; затемнённые края будут скрыты.', 'Drag the photo, zoom with the wheel or slider. The bright area is what will appear in the background; dimmed edges are hidden.')) + '</div>'
      + '<div class="v13-crop-stage" id="v13-crop-stage"><img alt="" draggable="false"></div>'
      + '<div class="v13-crop-controls">'
      + '<label>' + esc(L('Пропорции кадра', 'Frame ratio')) + ' <select class="select" id="v13-crop-ratio">' + ratioOpts.map(([v, l]) => '<option value="' + v + '"' + (ratioKey === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></label>'
      + '<label>' + esc(L('Приближение', 'Zoom')) + ' <input type="range" id="v13-crop-zoom" min="100" max="400" step="5" value="100"><span class="v13-crop-zoom-val" id="v13-crop-zoom-val">100%</span></label>'
      + '<button class="btn small-btn" type="button" id="v13-crop-center">' + esc(L('По центру', 'Center')) + '</button>'
      + '<button class="btn small-btn" type="button" id="v13-crop-reset">' + esc(L('Сбросить кадр', 'Reset frame')) + '</button>'
      + '</div>'
      + '<div class="modal-actions"><button class="btn" type="button" data-crop-cancel>' + esc(L('Отмена', 'Cancel')) + '</button><button class="btn primary" type="button" id="v13-crop-apply">' + esc(L('Сохранить кадр', 'Save frame')) + '</button></div>'
      + '</div></div>';
    root.appendChild(overlay);
    const stage = overlay.querySelector('#v13-crop-stage');
    const imgEl = stage.querySelector('img');
    const frame = document.createElement('div'); frame.className = 'v13-crop-frame';
    frame.innerHTML = '<span class="v13-crop-frame-label">' + esc(L('Видимая область фона', 'Visible background area')) + '</span>';
    stage.appendChild(frame);
    const ratioSel = overlay.querySelector('#v13-crop-ratio');
    const zoomRange = overlay.querySelector('#v13-crop-zoom');
    const zoomVal = overlay.querySelector('#v13-crop-zoom-val');
    const zoomBtn = overlay.querySelector('#v13-crop-zoom');
    const srcImg = new Image();
    let W = 0, H = 0, frameW = 0, frameH = 0, frameX = 0, frameY = 0, coverScale = 1, zoom = 1, offX = 0, offY = 0;
    let dragging = false, dragStartX = 0, dragStartY = 0, offStartX = 0, offStartY = 0;
    const clampOff = () => {
      const rw = W * coverScale * zoom, rh = H * coverScale * zoom;
      const mx = Math.max(0, (rw - frameW) / 2), my = Math.max(0, (rh - frameH) / 2);
      offX = Math.max(-mx, Math.min(mx, offX)); offY = Math.max(-my, Math.min(my, offY));
    };
    const render = () => {
      if (!W || !H || !frameW) return;
      clampOff();
      const scale = coverScale * zoom;
      const rw = W * scale, rh = H * scale;
      const left = frameX + frameW / 2 + offX - rw / 2;
      const top = frameY + frameH / 2 + offY - rh / 2;
      imgEl.style.width = rw + 'px'; imgEl.style.height = rh + 'px';
      imgEl.style.transform = 'translate(' + left + 'px,' + top + 'px)';
      frame.style.left = frameX + 'px'; frame.style.top = frameY + 'px';
      frame.style.width = frameW + 'px'; frame.style.height = frameH + 'px';
      zoomRange.value = String(Math.round(zoom * 100));
      zoomVal.textContent = Math.round(zoom * 100) + '%';
    };
    const layout = (resetView) => {
      const sw = stage.clientWidth || 720, sh = stage.clientHeight || 380;
      const ratio = cropRatioValue(ratioKey, isSide);
      const maxW = sw * 0.9, maxH = sh * 0.82;
      if (maxW / maxH > ratio) { frameH = maxH; frameW = frameH * ratio; } else { frameW = maxW; frameH = frameW / ratio; }
      frameX = Math.max(4, (sw - frameW) / 2); frameY = Math.max(4, (sh - frameH) / 2);
      if (!W || !H) return;
      coverScale = Math.max(frameW / W, frameH / H);
      if (resetView) { zoom = 1; offX = 0; offY = 0; }
      render();
    };
    const restoreCrop = () => {
      if (!existingCrop || !W || !H) { layout(true); return; }
      const sw = stage.clientWidth || 720, sh = stage.clientHeight || 380;
      ratioKey = (existingCrop.ratio && ['window', 'panel', '16:9', '16:10', '4:3', '1:1', '9:16'].includes(existingCrop.ratio)) ? existingCrop.ratio : defaultRatio;
      if (ratioSel) ratioSel.value = ratioKey;
      const ratio = cropRatioValue(ratioKey, isSide);
      const maxW = sw * 0.9, maxH = sh * 0.82;
      if (maxW / maxH > ratio) { frameH = maxH; frameW = frameH * ratio; } else { frameW = maxW; frameH = frameW / ratio; }
      frameX = Math.max(4, (sw - frameW) / 2); frameY = Math.max(4, (sh - frameH) / 2);
      coverScale = Math.max(frameW / W, frameH / H);
      const cw = Math.max(0.02, Math.min(1, Number(existingCrop.w) || 1));
      const ch = Math.max(0.02, Math.min(1, Number(existingCrop.h) || 1));
      const cx = (Math.max(0, Math.min(1, Number(existingCrop.x) || 0)) + cw / 2) * W;
      const cy = (Math.max(0, Math.min(1, Number(existingCrop.y) || 0)) + ch / 2) * H;
      const desiredScale = frameW / Math.max(1, cw * W);
      zoom = Math.max(1, Math.min(4, desiredScale / coverScale));
      const scale = coverScale * zoom;
      offX = ((W / 2) - cx) * scale;
      offY = ((H / 2) - cy) * scale;
      render();
    };
    const close = () => { window.removeEventListener('resize', onResize); overlay.remove(); };
    const onResize = () => { layout(false); };
    window.addEventListener('resize', onResize);
    overlay.addEventListener('click', (e) => { if (e.target === overlay || (e.target.closest && e.target.closest('[data-crop-cancel]'))) close(); });
    stage.addEventListener('pointerdown', (e) => {
      dragging = true; dragStartX = e.clientX; dragStartY = e.clientY; offStartX = offX; offStartY = offY;
      try { stage.setPointerCapture(e.pointerId); } catch {}
    });
    stage.addEventListener('pointermove', (e) => {
      if (!dragging) return; offX = offStartX + (e.clientX - dragStartX); offY = offStartY + (e.clientY - dragStartY); render();
    });
    const endDrag = () => { dragging = false; };
    stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const old = zoom; const next = Math.max(1, Math.min(4, zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      if (next !== old) { const k = next / old; offX *= k; offY *= k; zoom = next; render(); }
    }, { passive: false });
    const setZoomFromSlider = () => {
      const next = Math.max(1, Math.min(4, (Number(zoomRange.value) || 100) / 100));
      if (next !== zoom) { const k = next / zoom; offX *= k; offY *= k; zoom = next; render(); }
    };
    zoomRange.addEventListener('input', setZoomFromSlider);
    zoomBtn.addEventListener('change', setZoomFromSlider);
    ratioSel.addEventListener('change', () => { ratioKey = ratioSel.value; layout(true); });
    overlay.querySelector('#v13-crop-center').addEventListener('click', () => { offX = 0; offY = 0; render(); });
    overlay.querySelector('#v13-crop-reset').addEventListener('click', () => { zoom = 1; offX = 0; offY = 0; ratioKey = defaultRatio; ratioSel.value = ratioKey; layout(true); });
    overlay.querySelector('#v13-crop-apply').addEventListener('click', () => {
      if (!W || !H) { close(); return; }
      clampOff();
      const scale = coverScale * zoom;
      const imgLeft = frameX + frameW / 2 + offX - (W * scale) / 2;
      const imgTop = frameY + frameH / 2 + offY - (H * scale) / 2;
      let x = (frameX - imgLeft) / (W * scale), y = (frameY - imgTop) / (H * scale);
      let w = frameW / (W * scale), h = frameH / (H * scale);
      x = Math.max(0, Math.min(1 - 0.02, x)); y = Math.max(0, Math.min(1 - 0.02, y));
      w = Math.max(0.02, Math.min(1 - x, w)); h = Math.max(0.02, Math.min(1 - y, h));
      const result = {
        x: +x.toFixed(5), y: +y.toFixed(5), w: +w.toFixed(5), h: +h.toFixed(5),
        ratio: ratioKey, imgW: W, imgH: H,
      };
      close();
      try { if (typeof onApply === 'function') onApply(result); } catch (e) { console.error('v13 crop apply', e); }
    });
    srcImg.onload = () => {
      W = srcImg.naturalWidth || 1; H = srcImg.naturalHeight || 1;
      imgEl.src = imageData;
      requestAnimationFrame(() => {
        if (existingCrop && (existingCrop.x != null || existingCrop.imgW)) restoreCrop();
        else layout(true);
      });
    };
    srcImg.onerror = () => { toast(L('Не удалось открыть изображение', 'Failed to open image'), 'error'); close(); };
    srcImg.src = imageData;
  }
  function toHexInput(v, fb) { return /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fb; }
  function mountAppearance(content) {
    try { content.querySelectorAll('.v12-sect').forEach((el) => { if (el.querySelector('.v12-w-list')) el.remove(); }); } catch {}
    const s = PA.state.settings || {};
    const ap = v13Appearance();
    const layout = v13Layout();
    const home = v13HomeLayout();
    const preset = (PA.THEME_PRESETS && PA.THEME_PRESETS[(s.theme && s.theme.mode) || 'dark']) || { accent: '#8b5cf6', accent2: '#22d3ee', bg: '#0f0d1a', surface: '#171428', text: '#ece9ff', border: '#37324f' };
    const colVal = (k, fb) => toHexInput(ap[k] || '', fb);
    const rerender = () => { try { if (PA.rerenderSettings) PA.rerenderSettings(); } catch {} };
    const refreshStart = () => { try { const at = PA.activeTab && PA.activeTab(); if (at && at.isInternal && at.route === 'newtab') PA.refreshInternalRoute('newtab'); } catch {} };
    const saveApp = async (patch) => { try { await PA.saveSettings({ v13: { appearance: patch } }); try { if (PA.applyTheme) PA.applyTheme(); } catch {} } catch (e) { toast(String((e && e.message) || e), 'error'); } };
    const saveBg = async (which, patch) => { const cur = v13Appearance(); const next = Object.assign({}, cur[which] || {}, patch); await saveApp({ [which]: next }); };
    const headRow = (title, hint, control) => '<div class="set-row"><div class="set-label"><div class="t">' + esc(title) + '</div>' + (hint ? '<div class="set-hint">' + esc(hint) + '</div>' : '') + '</div><div class="set-control">' + (control || '') + '</div></div>';
    const colorControl = (attr, val) => '<label class="v13-app-color-control"><input class="v13-color" type="color" ' + attr + ' value="' + val + '"><span class="v13-app-color-hex">' + val + '</span></label>';
    const rangeControl = (attr, val, min, max, step, unit) => '<div class="v13-app-range-box"><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" ' + attr + ' data-unit="' + unit + '"><span class="v13-app-range-val">' + val + unit + '</span></div>';
    const bindSortable = (box, saveFn) => {
      let dragEl = null;
      box.addEventListener('dragstart', (e) => {
        const r = e.target.closest && e.target.closest('.v13-layout-row'); if (!r) return;
        if (e.target.closest && e.target.closest('input,button,select')) { e.preventDefault(); return; }
        dragEl = r; r.classList.add('dragging'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.dataset.v13TbId || r.dataset.v13HomeId || ''); } catch {}
      });
      box.addEventListener('dragend', () => { box.querySelectorAll('.v13-layout-row.dragging').forEach((r) => r.classList.remove('dragging')); box.querySelectorAll('.v13-layout-row.drag-over').forEach((r) => r.classList.remove('drag-over')); dragEl = null; });
      box.addEventListener('dragover', (e) => {
        if (!dragEl) return;
        const r = e.target.closest && e.target.closest('.v13-layout-row'); if (!r || r === dragEl) return;
        if (!r.closest || !r.closest('.v13-layout-list')) return;
        e.preventDefault();
        box.querySelectorAll('.v13-layout-row.drag-over').forEach((x) => { if (x !== r) x.classList.remove('drag-over'); });
        r.classList.add('drag-over');
        const rect = r.getBoundingClientRect();
        r.parentElement.insertBefore(dragEl, e.clientY < rect.top + rect.height / 2 ? r : r.nextSibling);
      });
      box.addEventListener('dragleave', (e) => { const r = e.target.closest && e.target.closest('.v13-layout-row'); if (r) r.classList.remove('drag-over'); });
      box.addEventListener('drop', (e) => { if (!dragEl) return; e.preventDefault(); dragEl = null; saveFn(); });
    };

    // --- цвета интерфейса ---
    const colorsCard = document.createElement('div'); colorsCard.className = 'sect-card v13-appearance-card'; colorsCard.id = 'v13-appearance-card';
    const colorDefs = [
      ['accent', L('Акцент', 'Accent'), L('Основной цвет кнопок, ссылок и активных элементов.', 'Primary color of buttons, links and active controls.'), preset.accent],
      ['accent2', L('Второй акцент', 'Secondary accent'), L('Дополнительный цвет градиентов и оформления.', 'Secondary color for gradients and accents.'), preset.accent2 || preset.accent],
      ['bg', L('Фон', 'Background'), L('Основной фон интерфейса.', 'Main interface background.'), preset.bg],
      ['surface', L('Панели', 'Panels'), L('Фон боковой панели, карточек и всплывающих окон.', 'Background of sidebar, cards and popups.'), preset.surface],
      ['text', L('Текст', 'Text'), L('Основной цвет текста.', 'Primary text color.'), preset.text],
      ['border', L('Границы', 'Borders'), L('Цвет разделителей и рамок.', 'Color of dividers and borders.'), toHexInput(preset.border, '#37324f')],
    ];
    colorsCard.innerHTML = headRow(L('Цвета интерфейса', 'Interface colors'), L('Свои акценты, фон, панели, текст и границы. Изменения применяются сразу, без перезапуска. Пустые значения используют цвета выбранной темы.', 'Custom accents, background, panels, text and borders. Changes apply instantly. Empty values use the selected theme.'), '<button class="btn" type="button" id="v13-app-reset-colors">' + esc(L('Сбросить цвета', 'Reset colors')) + '</button>')
      + colorDefs.map(([k, label, hint, fb]) => row(label, colorControl('data-v13-color="' + k + '"', colVal(k, fb)), hint)).join('');
    content.appendChild(colorsCard);
    colorsCard.querySelectorAll('[data-v13-color]').forEach((inp) => {
      const hex = inp.parentElement && inp.parentElement.querySelector('.v13-app-color-hex');
      inp.addEventListener('input', () => { if (hex) hex.textContent = inp.value; });
      inp.addEventListener('change', () => { if (hex) hex.textContent = inp.value; saveApp({ [inp.dataset.v13Color]: inp.value }); });
    });
    colorsCard.querySelector('#v13-app-reset-colors').addEventListener('click', async () => { await saveApp({ accent: '', accent2: '', bg: '', surface: '', text: '', border: '' }); toast(L('Цвета сброшены к теме', 'Colors reset to theme'), 'ok'); rerender(); });

    // --- фон основного окна / боковой панели ---
    const bgCard = (which, title, hint, bg) => {
      const isMain = which === 'mainBg';
      const card = document.createElement('div'); card.className = 'sect-card v13-appearance-card'; card.id = 'v13-' + (isMain ? 'main' : 'side') + '-bg-card';
      const modeOpts = [['theme', L('Как в теме', 'Theme')], ['solid', L('Сплошной цвет', 'Solid color')], ['gradient', L('Градиент', 'Gradient')], ['image', L('Своя картинка', 'Custom image')]];
      const fileRow = '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Фоновое изображение', 'Background image')) + '</div><div class="set-hint">' + esc(L('PNG, JPEG, WebP, GIF или BMP до 3 МБ. После выбора откроется редактор кадрирования: приближение, перемещение и затемнённые края вне выбранной области.', 'PNG, JPEG, WebP, GIF or BMP up to 3 MB. After choosing, the crop editor opens: zoom, pan and dimmed edges outside the visible area.')) + '</div></div><div class="set-control"><div class="v13-app-file"><div class="v13-app-bg-preview" data-v13-bg-preview></div><button class="btn small-btn" type="button" data-v13-bg-pick>' + esc(bg.image ? L('Изменить кадр', 'Change frame') : L('Выбрать изображение', 'Choose image')) + '</button>' + (bg.image ? '<button class="btn small-btn" type="button" data-v13-bg-remove>' + esc(L('Убрать', 'Remove')) + '</button>' : '') + '<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" data-v13-bg-file="' + which + '"></div></div></div>';
      card.innerHTML = headRow(title, hint, '<button class="btn" type="button" data-v13-bg-reset="' + which + '">' + esc(L('Сбросить', 'Reset')) + '</button>')
        + row(L('Режим', 'Mode'), '<select class="select" data-v13-bg-mode="' + which + '">' + modeOpts.map(([v, l]) => '<option value="' + v + '"' + (bg.mode === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>')
        + row(L('Цвет фона', 'Background color'), colorControl('data-v13-bg-color="' + which + '.color"', toHexInput(bg.color, isMain ? preset.bg : preset.surface)), isMain ? '' : L('Используется при сплошном цвете и как основа под градиентом.', 'Used for solid color and as a base for gradient.'))
        + row(L('Градиент 1', 'Gradient 1'), colorControl('data-v13-bg-color="' + which + '.c1"', toHexInput(bg.c1, isMain ? preset.bg : preset.surface)))
        + row(L('Градиент 2', 'Gradient 2'), colorControl('data-v13-bg-color="' + which + '.c2"', toHexInput(bg.c2, '#1e1b4b')))
        + fileRow
        + row(L('Затемнение', 'Dim'), rangeControl('data-v13-bg-num="' + which + '.dim"', Number(bg.dim) || 0, 0, 90, 5, '%'))
        + row(L('Прозрачность', 'Opacity'), rangeControl('data-v13-bg-num="' + which + '.opacity"', Number.isFinite(Number(bg.opacity)) ? Number(bg.opacity) : 100, 30, 100, 5, '%'))
        + row(L('Размытие', 'Blur'), rangeControl('data-v13-bg-num="' + which + '.blur"', Number(bg.blur) || 0, 0, 20, 1, 'px'));
      content.appendChild(card);
      const preview = card.querySelector('[data-v13-bg-preview]');
      if (preview) {
        if (bg.image) preview.style.backgroundImage = 'url("' + bg.image + '")';
        else if (bg.mode === 'gradient') preview.style.backgroundImage = 'linear-gradient(135deg, ' + toHexInput(bg.c1, isMain ? preset.bg : preset.surface) + ', ' + toHexInput(bg.c2, '#1e1b4b') + ')';
        else preview.style.backgroundColor = toHexInput(bg.color, isMain ? preset.bg : preset.surface);
      }
      const modeEl = card.querySelector('[data-v13-bg-mode]');
      modeEl.addEventListener('change', async () => {
        if (modeEl.value === 'image' && !bg.image) { toast(L('Сначала выберите изображение', 'Choose an image first')); modeEl.value = bg.mode; return; }
        await saveBg(which, { mode: modeEl.value });
      });
      card.querySelectorAll('[data-v13-bg-color]').forEach((inp) => {
        const hex = inp.parentElement && inp.parentElement.querySelector('.v13-app-color-hex');
        inp.addEventListener('input', () => { if (hex) hex.textContent = inp.value; });
        inp.addEventListener('change', () => { const k = inp.dataset.v13BgColor.split('.')[1]; if (hex) hex.textContent = inp.value; saveBg(which, { [k]: inp.value }); });
      });
      card.querySelectorAll('[data-v13-bg-num]').forEach((inp) => {
        const valEl = inp.closest('.v13-app-range-box') && inp.closest('.v13-app-range-box').querySelector('.v13-app-range-val');
        const unit = inp.dataset.unit || '';
        inp.addEventListener('input', () => { if (valEl) valEl.textContent = inp.value + unit; });
        inp.addEventListener('change', () => { if (valEl) valEl.textContent = inp.value + unit; const k = inp.dataset.v13BgNum.split('.')[1]; saveBg(which, { [k]: Number(inp.value) }); });
      });
      const fileEl = card.querySelector('[data-v13-bg-file]');
      const pickBtn = card.querySelector('[data-v13-bg-pick]');
      const openEditor = (image, crop) => openBgCropEditor(image, crop || null, !isMain, async (newCrop) => {
        await saveBg(which, { image, mode: 'image', crop: newCrop });
        toast(L('Кадр фона сохранён', 'Background frame saved'), 'ok');
        rerender();
      });
      if (pickBtn && fileEl) pickBtn.addEventListener('click', () => {
        if (bg.image) openEditor(bg.image, bg.crop || null);
        else { fileEl.value = ''; fileEl.click(); }
      });
      if (fileEl) fileEl.addEventListener('change', () => {
        const f = fileEl.files && fileEl.files[0]; if (!f) return;
        if (f.size > 3 * 1024 * 1024) { toast(L('Картинка больше 3 МБ', 'Image is larger than 3 MB'), 'error'); fileEl.value = ''; return; }
        if (!/^image\//i.test(f.type)) { toast(L('Выберите изображение', 'Choose an image'), 'error'); fileEl.value = ''; return; }
        const fr = new FileReader();
        fr.onload = () => { const data = String(fr.result || ''); if (!/^data:image\//i.test(data)) return; openEditor(data, null); };
        fr.readAsDataURL(f);
      });
      const removeBtn = card.querySelector('[data-v13-bg-remove]');
      if (removeBtn) removeBtn.addEventListener('click', async () => { await saveBg(which, { image: '', crop: null, mode: 'theme' }); toast(L('Изображение убрано', 'Image removed'), 'ok'); rerender(); });
      card.querySelector('[data-v13-bg-reset]').addEventListener('click', async () => { const def = which === 'mainBg' ? APP_DEFAULTS.mainBg : APP_DEFAULTS.sideBg; await saveBg(which, JSON.parse(JSON.stringify(def))); toast(L('Фон сброшен', 'Background reset'), 'ok'); rerender(); });
      return card;
    };
    bgCard('mainBg', L('Фон основного окна', 'Main window background'), L('Сплошной цвет, градиент или своя картинка с затемнением, прозрачностью, размытием и кадрированием. Можно задать отдельно от темы.', 'Solid color, gradient or custom image with dimming, opacity, blur and cropping. Independent of the theme.'), ap.mainBg);
    bgCard('sideBg', L('Фон боковой панели', 'Sidebar background'), L('Отдельный фон для боковой панели: цвет, градиент или картинка с кадрированием под пропорции панели.', 'Separate background for the sidebar: color, gradient or image cropped to the panel proportions.'), ap.sideBg);

    // --- раскладка стартовой страницы ---
    const homeCard = document.createElement('div'); homeCard.className = 'sect-card v13-appearance-card'; homeCard.id = 'v13-home-card';
    const homeRowHtml = (id) => {
      const hidden = home.hidden.includes(id);
      const lb = HOME_LABELS[id] || [id, id];
      return '<div class="v13-layout-row" draggable="true" data-v13-home-id="' + esc(id) + '"><span class="v13-eng-drag" title="' + esc(L('Перетащите', 'Drag')) + '">⋮⋮</span><span class="v13-layout-name">' + esc(L(lb[0], lb[1])) + '</span><label class="v13-inline"><input type="checkbox" data-v13-home-show' + (!hidden ? ' checked' : '') + '> ' + esc(L('Показывать', 'Show')) + '</label><button class="icon-btn small" type="button" data-v13-home-up title="' + esc(L('Выше', 'Up')) + '">↑</button><button class="icon-btn small" type="button" data-v13-home-down title="' + esc(L('Ниже', 'Down')) + '">↓</button></div>';
    };
    const cornerSelect = (attr, val) => '<select class="select" ' + attr + '>' + CORNER_OPTS.map(([v, ru, en]) => '<option value="' + v + '"' + (val === v ? ' selected' : '') + '>' + esc(L(ru, en)) + '</option>').join('') + '</select>';
    homeCard.innerHTML = headRow(L('Раскладка стартовой страницы', 'Start page layout'), L('Меняйте порядок блоков, скрывайте ненужные, выбирайте выравнивание и отступы. Погоду и чип поисковика можно перенести в любой угол. Изменения сразу применяются к открытой стартовой.', 'Reorder blocks, hide unused ones, choose alignment and spacing. Weather and the search engine chip can be moved to any corner. Changes apply to the open start page immediately.'), '<button class="btn" type="button" id="v13-home-reset">' + esc(L('Сбросить стартовую', 'Reset start page')) + '</button>')
      + '<div style="padding:10px 14px 4px"><div class="v13-layout-list" data-v13-home-list>' + home.order.map(homeRowHtml).join('') + '</div></div>'
      + row(L('Выравнивание блоков', 'Block alignment'), '<select class="select" data-v13-home-align><option value="center"' + (home.align === 'center' ? ' selected' : '') + '>' + esc(L('По центру', 'Center')) + '</option><option value="left"' + (home.align === 'left' ? ' selected' : '') + '>' + esc(L('Слева', 'Left')) + '</option><option value="right"' + (home.align === 'right' ? ' selected' : '') + '>' + esc(L('Справа', 'Right')) + '</option></select>')
      + row(L('Отступ сверху', 'Top offset'), rangeControl('data-v13-home-num="topOffset"', home.topOffset, 0, 200, 5, 'px'))
      + row(L('Расстояние между блоками', 'Gap between blocks'), rangeControl('data-v13-home-num="blockGap"', home.blockGap, 0, 48, 1, 'px'))
      + row(L('Ширина строки поиска', 'Search bar width'), rangeControl('data-v13-home-num="searchWidth"', home.searchWidth, 320, 900, 10, 'px'))
      + row(L('Положение погоды', 'Weather position'), cornerSelect('data-v13-home-corner="weatherCorner"', home.weatherCorner), L('Погода на стартовой: выберите угол или скройте её.', 'Start page weather: choose a corner or hide it.'))
      + row(L('Положение чипа поисковика', 'Search engine chip position'), cornerSelect('data-v13-home-corner="footerCorner"', home.footerCorner), L('Кнопка выбора поисковика внизу или в углу стартовой.', 'Search engine picker in a corner of the start page.'));
    content.appendChild(homeCard);
    const collectHome = () => {
      const order = [], hidden = [];
      homeCard.querySelectorAll('[data-v13-home-id]').forEach((r) => { const id = r.dataset.v13HomeId; order.push(id); const c = r.querySelector('[data-v13-home-show]'); if (c && !c.checked) hidden.push(id); });
      const val = (sel) => { const el = homeCard.querySelector(sel); return el ? el.value : ''; };
      const num = (sel) => { const el = homeCard.querySelector(sel); return el ? Number(el.value) || 0 : 0; };
      return {
        order, hidden,
        align: val('[data-v13-home-align]') || 'center',
        topOffset: num('[data-v13-home-num="topOffset"]'),
        blockGap: num('[data-v13-home-num="blockGap"]'),
        searchWidth: num('[data-v13-home-num="searchWidth"]'),
        weatherCorner: val('[data-v13-home-corner="weatherCorner"]') || 'tr',
        footerCorner: val('[data-v13-home-corner="footerCorner"]') || 'br',
      };
    };
    const saveHome = async () => { try { await PA.saveSettings({ v13: { homeLayout: collectHome() } }); applyHomeLayout(); } catch (e) { toast(String((e && e.message) || e), 'error'); } };
    homeCard.querySelectorAll('[data-v13-home-num]').forEach((inp) => {
      const valEl = inp.closest('.v13-app-range-box') && inp.closest('.v13-app-range-box').querySelector('.v13-app-range-val');
      const unit = inp.dataset.unit || '';
      inp.addEventListener('input', () => { if (valEl) valEl.textContent = inp.value + unit; });
      inp.addEventListener('change', () => { if (valEl) valEl.textContent = inp.value + unit; saveHome(); });
    });
    homeCard.addEventListener('change', (e) => { if (e.target.matches('[data-v13-home-show],[data-v13-home-align],[data-v13-home-corner]')) saveHome(); });
    homeCard.addEventListener('click', (e) => {
      const up = e.target.closest && e.target.closest('[data-v13-home-up]'); const down = e.target.closest && e.target.closest('[data-v13-home-down]');
      if (!up && !down) return; const r = e.target.closest('.v13-layout-row'); if (!r) return; const list = r.parentElement;
      if (up && r.previousElementSibling) list.insertBefore(r, r.previousElementSibling);
      if (down && r.nextElementSibling) list.insertBefore(r.nextElementSibling, r);
      saveHome();
    });
    bindSortable(homeCard, saveHome);
    homeCard.querySelector('#v13-home-reset').addEventListener('click', async () => { try { await PA.saveSettings({ v13: { homeLayout: JSON.parse(JSON.stringify(HOME_DEFAULTS)) } }); applyHomeLayout(); rerender(); toast(L('Раскладка стартовой сброшена', 'Start page layout reset'), 'ok'); } catch (e) { toast(String((e && e.message) || e), 'error'); } });

    // --- дополнительные настройки ---
    const extraCard = document.createElement('div'); extraCard.className = 'sect-card v13-appearance-card'; extraCard.id = 'v13-appearance-extra';
    const densityOpts = [['normal', L('Обычная', 'Normal')], ['compact', L('Компактная', 'Compact')], ['spacious', L('Просторная', 'Spacious')]];
    const tabOpts = [['rounded', L('Скруглённые', 'Rounded')], ['square', L('Прямые', 'Square')], ['minimal', L('Минимальные', 'Minimal')]];
    const fontOpts = [['', L('Как в системе', 'System')], ['Segoe UI', 'Segoe UI'], ['Arial', 'Arial'], ['Verdana', 'Verdana'], ['Georgia', 'Georgia'], ['Consolas', 'Consolas']];
    const selectRow = (attr, opts, val) => '<select class="select" ' + attr + '>' + opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
    const boolRow = (attr, checked) => '<label class="switch"><input type="checkbox" ' + attr + (checked ? ' checked' : '') + '><span class="track"></span></label>';
    extraCard.innerHTML = headRow(L('Дополнительное оформление', 'Additional appearance'), L('Плотность, шрифт, скругление, тени, анимации и стиль вкладок. Всё применяется сразу.', 'Density, font, radius, shadows, animations and tab style. Applied immediately.'), '<button class="btn" type="button" id="v13-app-reset-all">' + esc(L('Сбросить оформление', 'Reset appearance')) + '</button>')
      + row(L('Плотность интерфейса', 'Interface density'), selectRow('data-v13-extra="density"', densityOpts, ap.density))
      + row(L('Шрифт интерфейса', 'Interface font'), selectRow('data-v13-extra="fontFamily"', fontOpts, ap.fontFamily))
      + row(L('Скругление углов', 'Corner radius'), rangeControl('data-v13-extra-num="radius"', Number(ap.radius) || 0, 0, 24, 1, 'px'))
      + row(L('Стиль вкладок', 'Tab style'), selectRow('data-v13-extra="tabStyle"', tabOpts, ap.tabStyle))
      + row(L('Тени элементов', 'Element shadows'), boolRow('data-v13-extra-bool="shadows"', ap.shadows !== false), L('Тени карточек, кнопок и модальных окон.', 'Shadows of cards, buttons and modals.'))
      + row(L('Анимации интерфейса', 'Interface animations'), boolRow('data-v13-extra-bool="animations"', ap.animations !== false), L('Отключите, если нужны мгновенные переходы без анимаций.', 'Disable for instant transitions without animation.'));
    content.appendChild(extraCard);
    extraCard.querySelectorAll('[data-v13-extra]').forEach((sel) => sel.addEventListener('change', () => saveApp({ [sel.dataset.v13Extra]: sel.value })));
    extraCard.querySelectorAll('[data-v13-extra-num]').forEach((inp) => {
      const valEl = inp.closest('.v13-app-range-box') && inp.closest('.v13-app-range-box').querySelector('.v13-app-range-val');
      const unit = inp.dataset.unit || '';
      inp.addEventListener('input', () => { if (valEl) valEl.textContent = inp.value + unit; });
      inp.addEventListener('change', () => { if (valEl) valEl.textContent = inp.value + unit; saveApp({ [inp.dataset.v13ExtraNum]: Number(inp.value) }); });
    });
    extraCard.querySelectorAll('[data-v13-extra-bool]').forEach((cb) => cb.addEventListener('change', () => saveApp({ [cb.dataset.v13ExtraBool]: cb.checked })));
    extraCard.querySelector('#v13-app-reset-all').addEventListener('click', async () => { await saveApp(JSON.parse(JSON.stringify(APP_DEFAULTS))); toast(L('Оформление сброшено', 'Appearance reset'), 'ok'); rerender(); });

    // --- раскладка главного окна ---
    const layoutCard = document.createElement('div'); layoutCard.className = 'sect-card v13-appearance-card'; layoutCard.id = 'v13-layout-card';
    const tbRowHtml = (id) => {
      const hidden = (layout.hidden || []).includes(id);
      return '<div class="v13-layout-row" draggable="true" data-v13-tb-id="' + esc(id) + '"><span class="v13-eng-drag" title="' + esc(L('Перетащите', 'Drag')) + '">⋮⋮</span><span class="v13-layout-name">' + esc(TB_LABELS[id] || id) + '</span><label class="v13-inline"><input type="checkbox" data-v13-tb-show' + (!hidden ? ' checked' : '') + '> ' + esc(L('Показывать', 'Show')) + '</label><button class="icon-btn small" type="button" data-v13-tb-up title="' + esc(L('Выше', 'Up')) + '">↑</button><button class="icon-btn small" type="button" data-v13-tb-down title="' + esc(L('Ниже', 'Down')) + '">↓</button></div>';
    };
    layoutCard.innerHTML = headRow(L('Раскладка главного окна', 'Main window layout'), L('Перетаскивайте кнопки панели инструментов за ⋮⋮ между левой и правой группой, скрывайте ненужные и выбирайте положение и ширину адресной строки. Положение и ширина боковой панели — в разделе «Боковая панель».', 'Drag toolbar buttons by ⋮⋮ between left and right groups, hide unused ones and set address bar position and width. Sidebar side/width are in the Sidebar section.'), '<button class="btn" type="button" id="v13-layout-reset">' + esc(L('Сбросить раскладку', 'Reset layout')) + '</button>')
      + '<div class="v13-layout-groups"><div><div class="v13-layout-title">' + esc(L('Левая группа', 'Left group')) + '</div><div class="v13-layout-list" data-v13-tb-group="left">' + (layout.toolbarLeft || []).map(tbRowHtml).join('') + '</div></div>'
      + '<div><div class="v13-layout-title">' + esc(L('Правая группа', 'Right group')) + '</div><div class="v13-layout-list" data-v13-tb-group="right">' + (layout.toolbarRight || []).map(tbRowHtml).join('') + '</div></div></div>'
      + row(L('Положение адресной строки', 'Address bar position'), '<select class="select" data-v13-layout-align><option value="left"' + (layout.addressAlign === 'left' ? ' selected' : '') + '>' + esc(L('Слева', 'Left')) + '</option><option value="center"' + (layout.addressAlign === 'center' ? ' selected' : '') + '>' + esc(L('По центру', 'Center')) + '</option><option value="right"' + (layout.addressAlign === 'right' ? ' selected' : '') + '>' + esc(L('Справа', 'Right')) + '</option></select>', L('Расположение адресной строки относительно групп кнопок.', 'Address bar placement relative to button groups.'))
      + row(L('Максимальная ширина адресной строки, px (0 — авто)', 'Address bar max width, px (0 = auto)'), '<input class="input num" type="number" min="0" max="1600" step="20" id="v13-layout-address-max" value="' + (Number(layout.addressMax) || 0) + '">');
    content.appendChild(layoutCard);
    const collectLayout = () => {
      const out = { toolbarLeft: [], toolbarRight: [], hidden: [], addressMax: Number(layoutCard.querySelector('#v13-layout-address-max').value) || 0, addressAlign: (layoutCard.querySelector('[data-v13-layout-align]') || {}).value || 'left' };
      layoutCard.querySelectorAll('[data-v13-tb-group]').forEach((group) => {
        const key = group.dataset.v13TbGroup === 'left' ? 'toolbarLeft' : 'toolbarRight';
        group.querySelectorAll('.v13-layout-row').forEach((r) => { const id = r.dataset.v13TbId; out[key].push(id); const c = r.querySelector('[data-v13-tb-show]'); if (c && !c.checked && !out.hidden.includes(id)) out.hidden.push(id); });
      });
      return out;
    };
    const saveLayout = async () => { try { await PA.saveSettings({ v13: { layout: collectLayout() } }); applyLayout(); } catch (e) { toast(String((e && e.message) || e), 'error'); } };
    bindSortable(layoutCard, saveLayout);
    layoutCard.addEventListener('click', (e) => {
      const up = e.target.closest && e.target.closest('[data-v13-tb-up]'); const down = e.target.closest && e.target.closest('[data-v13-tb-down]');
      if (!up && !down) return; const r = e.target.closest('.v13-layout-row'); if (!r) return; const list = r.parentElement;
      if (up && r.previousElementSibling) list.insertBefore(r, r.previousElementSibling);
      if (down && r.nextElementSibling) list.insertBefore(r.nextElementSibling, r);
      saveLayout();
    });
    layoutCard.addEventListener('change', (e) => { if (e.target.matches('[data-v13-tb-show]') || e.target.id === 'v13-layout-address-max' || e.target.matches('[data-v13-layout-align]')) saveLayout(); });
    layoutCard.querySelector('#v13-layout-reset').addEventListener('click', async () => { try { await PA.saveSettings({ v13: { layout: JSON.parse(JSON.stringify(LAYOUT_DEFAULTS)) } }); applyLayout(); rerender(); toast(L('Раскладка сброшена', 'Layout reset'), 'ok'); } catch (e) { toast(String((e && e.message) || e), 'error'); } });
  }

  // ======================================================================
  // Настройки / закладки / обновления
  // ======================================================================
  function enhanceSettings(content, sec) {
    try {
      if (!content || content.querySelector('#v13-engine-manager, #v13-privacy-card, #v13-ollama-manager, #v13-data-card, #v13-appearance-card')) return;
      if (sec === 'search') mountEngineManager(content);
      else if (sec === 'privacy') mountPrivacy(content);
      else if (sec === 'data') mountData(content);
      else if (sec === 'tools') mountOllama(content);
      else if (sec === 'appearance') mountAppearance(content);
    } catch (e) { console.error('v13 enhance', e); }
  }
  function init() {
    if (window.__v13init) return; window.__v13init = true;
    PA.v13JumpToWord = jumpToWord;
    try { applyLayout(); } catch {}
    try { applyHomeLayout(); } catch {}
    if (window.PF3) {
      const prev = PF3.enhanceSettings;
      const wrap = function (content, sec, pageEl, tab) { if (prev && !prev._v13wrapped) { try { prev.call(PF3, content, sec, pageEl, tab); } catch {} } try { enhanceSettings(content, sec); } catch (e) { console.error('v13 settings', e); } };
      wrap._v13wrapped = true; PF3.enhanceSettings = wrap;
    }
    if (window.qsdec && typeof window.qsdec.on === 'function') {
      try { window.qsdec.on('v13:update-available', showUpdateBanner); } catch {}
      try { window.qsdec.on('v13:ollama:progress', updateOllamaProgress); } catch {}
      try { window.qsdec.on('v13:update-progress', (p) => { const ban = q('#v13-update-banner'); if (!ban) return; const sp = ban.querySelector('span'); if (sp) sp.textContent = L('Обновление: ', 'Update: ') + (p.percent || 0) + '%'; }); } catch {}
      try { window.qsdec.on('v13:ai-command', onAiCommand); } catch {}
    }
    document.addEventListener('keydown', (e) => {
      if (!e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey) return;
      const tgt = e.target; if (tgt && (tgt.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName || ''))) return;
      let n = 0; if (/^Digit[1-9]$/.test(e.code || '')) n = Number(e.code.slice(5)); else if (/^[1-9]$/.test(e.key || '')) n = Number(e.key);
      if (!n) return;
      const s = (PA.state && PA.state.settings) || {}; if (s.search && s.search.engineHotkeys === false) return;
      const list = PA.allEngines ? PA.allEngines() : []; const eng = list[n - 1]; if (!eng) return;
      e.preventDefault(); PA.saveSettings({ search: { engine: eng.id } }).then(() => { try { if (PA.activeTab && PA.activeTab().isInternal && PA.activeTab().route === 'newtab') PA.refreshInternalRoute('newtab'); } catch {} const name = PA.engineName ? PA.engineName(eng) : eng.name; toast(L('Поисковик: ', 'Search engine: ') + name, 'ok', 1500); }).catch(() => {});
    }, true);
    try {
      const target = document.querySelector('#internal-pages') || document.body;
      const obs = new MutationObserver(() => { clearTimeout(obs._t); obs._t = setTimeout(injectBookmarkButton, 60); });
      obs.observe(target, { childList: true, subtree: true });
      injectBookmarkButton();
    } catch {}
    if (window.PF3 && !PF3.enhanceSettings) { /* PF3 exists usually */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
  window.V13 = { openLinkCheck, jumpToWord, refreshOllama, runUpdateNow, autoUpdate, applyLayout, applyHomeLayout, openBgCropEditor, mountAppearance };
})();
