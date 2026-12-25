'use strict';
/* QSDEC Browser 1.5.0 — UI менеджера расширений (вынесено из pages.js). */
(function () {
  const PA = () => window.PA;
  function Lp(ru, en) { const A = PA(); return A.state && A.state.lang === 'en' ? en : ru; }
  function loadExtensionsList(el) {
    const box = el.querySelector('#ext-list'); if (!box) return;
    const A = PA();
    const paint = () => A.invoke('extensions:list').then((r) => {
      const loaded = (r && r.loaded) || []; const disabled = (r && r.disabled) || [];
      if (!loaded.length && !disabled.length) { box.innerHTML = '<div class="set-hint" style="padding:0 16px 10px">' + A.esc(Lp('Расширения не загружены.', 'No extensions loaded.')) + '</div>'; return; }
      let html = '';
      html += loaded.map((e) => '<div class="ext-row"><div class="ext-meta"><div class="ext-name">' + A.esc(e.name || e.id) + '</div><div class="ext-sub">' + A.esc((e.version || '') + ' · ' + (e.path || '')) + ((e.permissions && e.permissions.length) ? ' · ' + A.esc(Lp('Права: ', 'Permissions: ') + e.permissions.join(', ')) : '') + '</div></div><button class="btn small-btn" data-ext-toggle data-id="' + A.esc(e.id) + '" data-path="' + A.esc(e.path || '') + '" data-enable="0">' + A.esc(Lp('Выключить', 'Disable')) + '</button><button class="btn small-btn danger" data-action="ext-remove" data-id="' + A.esc(e.id) + '">' + A.esc(Lp('Удалить', 'Remove')) + '</button></div>').join('');
      html += disabled.map((p) => '<div class="ext-row"><div class="ext-meta"><div class="ext-name">' + A.esc(p) + '</div><div class="ext-sub">' + A.esc(Lp('Выключено', 'Disabled')) + '</div></div><button class="btn small-btn" data-ext-toggle data-path="' + A.esc(p) + '" data-enable="1">' + A.esc(Lp('Включить', 'Enable')) + '</button></div>').join('');
      box.innerHTML = html;
      box.querySelectorAll('[data-ext-toggle]').forEach((btn) => btn.addEventListener('click', async () => {
        btn.disabled = true;
        const r2 = await A.invoke('extensions:toggle', { id: btn.dataset.id || '', path: btn.dataset.path || '', enable: btn.dataset.enable === '1' });
        if (r2 && r2.ok) A.toast(Lp('Готово', 'Done'), 'ok'); else A.toast((r2 && (r2.error || r2.path)) || Lp('Не удалось', 'Failed'), 'error');
        paint();
      }));
    }).catch(() => { box.innerHTML = '<div class="set-hint" style="padding:0 16px 10px">' + A.esc(Lp('Не удалось получить список расширений.', 'Failed to load extensions.')) + '</div>'; });
    paint();
  }

  window.QSDECExtUi = { loadExtensionsList };
})();
