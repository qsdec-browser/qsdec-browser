'use strict';
/* QSDEC Browser 1.5.0 — менеджер поисковиков (вынесено из v13.js). */
(function () {
  const esc = (s) => (window.PA && PA.esc ? PA.esc(s == null ? '' : s) : String(s == null ? '' : s));
  const L = (ru, en) => { try { return (window.PA && PA.state && PA.state.lang === 'en') ? en : ru; } catch { return ru; } };
  const svg = (n, s) => (window.PA && PA.svg ? PA.svg(n, s || 16) : '');
  const toast = (m, k, t) => { try { PA.toast(m, k || 'info', t || 3500); } catch {} };
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  function validateTpl(tpl) {
    if (window.PA && PA.validateEngineTemplate) return PA.validateEngineTemplate(tpl);
    const raw = String(tpl || '').trim();
    if (!raw || !/%s/.test(raw) || !/^https?:\/\//i.test(raw)) return { ok: false, error: L('Шаблон должен начинаться с http(s):// и содержать %s', 'Template must start with http(s):// and contain %s') };
    try { new URL(raw.replace(/%s/g, 'test')); return { ok: true }; } catch { return { ok: false, error: L('Некорректный URL-шаблон', 'Invalid URL template') }; }
  }
  function uniqueId(prefix) { return (prefix || 'v13') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // ======================================================================
  // 1. Менеджер поисковиков
  // ======================================================================
  function engineRow(e) {
    const builtin = e.builtin === true;
    return '<div class="v13-eng-row" draggable="true" data-id="' + esc(e.id) + '" data-builtin="' + (builtin ? '1' : '0') + '">'
      + '<span class="v13-eng-drag" title="' + esc(L('Перетащите для изменения порядка', 'Drag to reorder')) + '">⋮⋮</span>'
      + '<input class="input v13-eng-name" value="' + esc(e.name) + '" maxlength="80" aria-label="' + esc(L('Название', 'Name')) + '">'
      + '<input class="input v13-eng-template" value="' + esc(e.template) + '" maxlength="500" ' + (builtin ? 'readonly' : '') + ' aria-label="URL" placeholder="https://…/?q=%s">'
      + (builtin ? '<span class="chip">' + esc(L('встроенный', 'built-in')) + '</span>' : '<button class="icon-btn small" type="button" data-v13-eng-del="' + esc(e.id) + '" title="' + esc(L('Удалить', 'Delete')) + '">' + svg('trash', 15) + '</button>')
      + '</div>';
  }
  function mountEngineManager(content) {
    const s = (PA.state.settings && PA.state.settings.search) || {};
    const list = PA.allEngines ? PA.allEngines() : [];
    const card = document.createElement('div');
    card.className = 'sect-card v13-engine-manager';
    card.id = 'v13-engine-manager';
    card.innerHTML = '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Менеджер поисковиков', 'Search engines manager')) + '</div><div class="set-hint">' + esc(L('Меняйте названия, редактируйте свои поисковики, перетаскивайте строки для порядка. Порядок применяется в настройках и в меню на главной.', 'Rename engines, edit your own, drag rows to reorder. Order applies in settings and on the new tab.')) + '</div></div></div>'
      + '<div class="v13-eng-list" id="v13-eng-list">' + list.map(engineRow).join('') + '</div>'
      + '<div class="v13-eng-add"><input class="input" id="v13-new-eng-name" placeholder="' + esc(L('Название своего поисковика', 'Custom engine name')) + '" maxlength="80"><input class="input" id="v13-new-eng-tpl" placeholder="https://example.com/search?q=%s" maxlength="500"><button class="btn primary" type="button" id="v13-add-eng">' + esc(L('Добавить', 'Add')) + '</button></div>'
      + '<div class="set-row"><div class="set-label"><div class="t">' + esc(L('Горячие клавиши Ctrl+Alt+1…9', 'Hotkeys Ctrl+Alt+1…9')) + '</div><div class="set-hint">' + esc(L('Переключают поисковик по порядку в списке. Не срабатывают при вводе текста в полях.', 'Switch engines by list order. Ignored while typing in fields.')) + '</div></div><div class="set-control">' + switchBox('v13-eng-hotkeys', s.engineHotkeys !== false) + '</div></div>';
    content.appendChild(card);
    try { const oldAdd = content.querySelector('#eng-name'); const oldCard = oldAdd && oldAdd.closest ? oldAdd.closest('.sect-card') : null; if (oldCard) oldCard.style.display = 'none'; } catch {}
    const listEl = card.querySelector('#v13-eng-list');
    const collect = () => {
      const rows = qa('.v13-eng-row', listEl);
      const order = [], aliases = {}, custom = [];
      const storedCustom = (Array.isArray(s.customEngines) ? s.customEngines : []);
      for (const r of rows) {
        const id = r.dataset.id; const builtin = r.dataset.builtin === '1';
        const name = (r.querySelector('.v13-eng-name').value || '').trim();
        if (!name) { toast(L('Название поисковика не может быть пустым', 'Engine name cannot be empty'), 'error'); try { r.querySelector('.v13-eng-name').focus(); } catch {} return null; }
        order.push(id);
        if (builtin) {
          const base = PA.BUILTIN_ENGINES[id]; const def = base ? PA.t(base.key) : '';
          if (name !== def) aliases[id] = name;
        } else {
          const tpl = (r.querySelector('.v13-eng-template').value || '').trim();
          const v = validateTpl(tpl);
          if (!v.ok) { toast(v.error, 'error'); try { r.querySelector('.v13-eng-template').focus(); } catch {} return null; }
          custom.push({ id, name, template: tpl });
        }
      }
      return { order, aliases, custom };
    };
    const save = async () => {
      const got = collect(); if (!got) return false;
      const patch = { engineOrder: got.order, engineAliases: got.aliases, customEngines: got.custom, engineHotkeys: card.querySelector('#v13-eng-hotkeys').checked };
      const cur = PA.state.settings.search && PA.state.settings.search.engine;
      if (cur && !got.order.includes(cur)) patch.engine = 'duckduckgo';
      try { await PA.saveSettings({ search: patch }); toast(L('Поисковики сохранены', 'Search engines saved'), 'ok'); return true; } catch (e) { toast(String((e && e.message) || e), 'error'); return false; }
    };
    const bindRow = (row) => {
      const del = q('[data-v13-eng-del]', row);
      if (del) del.addEventListener('click', () => { row.remove(); save(); });
      qa('input', row).forEach((inp) => inp.addEventListener('change', () => { save(); }));
    };
    qa('.v13-eng-row', listEl).forEach(bindRow);
    card.querySelector('#v13-add-eng').addEventListener('click', () => {
      const n = card.querySelector('#v13-new-eng-name'); const tplEl = card.querySelector('#v13-new-eng-tpl');
      const name = (n.value || '').trim(); const tpl = (tplEl.value || '').trim();
      if (!name) { toast(L('Введите название', 'Enter a name'), 'error'); n.focus(); return; }
      const v = validateTpl(tpl); if (!v.ok) { toast(v.error, 'error'); tplEl.focus(); return; }
      const e = { id: uniqueId('custom_'), name, template: tpl, builtin: false };
      listEl.insertAdjacentHTML('beforeend', engineRow(e)); bindRow(listEl.lastElementChild);
      n.value = ''; tplEl.value = ''; save();
    });
    card.querySelector('#v13-eng-hotkeys').addEventListener('change', save);
    let dragId = null;
    listEl.addEventListener('dragstart', (e) => {
      const r = e.target.closest && e.target.closest('.v13-eng-row'); if (!r) return;
      if (e.target.closest && e.target.closest('input,button')) { e.preventDefault(); return; }
      dragId = r.dataset.id; r.classList.add('dragging'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); } catch {}
    });
    listEl.addEventListener('dragend', () => { qa('.v13-eng-row.dragging', listEl).forEach((r) => r.classList.remove('dragging')); dragId = null; });
    listEl.addEventListener('dragover', (e) => {
      if (!dragId) return; const r = e.target.closest && e.target.closest('.v13-eng-row'); if (!r) return; e.preventDefault();
      const src = q('.v13-eng-row[data-id="' + CSS.escape(dragId) + '"]', listEl); if (!src || src === r) return;
      const rect = r.getBoundingClientRect(); const before = e.clientY < rect.top + rect.height / 2;
      listEl.insertBefore(src, before ? r : r.nextSibling);
    });
    listEl.addEventListener('drop', (e) => { if (!dragId) return; e.preventDefault(); dragId = null; save(); });
  }
  window.QSDECSearchEnginesUi = { validateTpl, uniqueId, engineRow, mountEngineManager };
})();
