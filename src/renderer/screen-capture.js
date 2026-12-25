'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  let lang = 'ru';
  let data = null;
  let sources = [];
  let selectedId = null;
  const T = (ru, en) => (lang === 'en' ? en : ru);

  function setText(id, text) { const el = $(id); if (el) el.textContent = text; }

  function selectSource(id) {
    selectedId = id;
    document.querySelectorAll('.sc-source').forEach((btn) => {
      const active = btn.dataset.id === id;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const share = $('sc-share');
    if (share) share.disabled = !id;
  }

  function renderSources() {
    const box = $('sc-sources');
    if (!box) return;
    box.replaceChildren();
    if (!sources.length) {
      const empty = document.createElement('div');
      empty.className = 'sc-empty';
      empty.textContent = T('Нет доступных экранов или окон для захвата.', 'No screens or windows available to share.');
      box.appendChild(empty);
      return;
    }
    for (const s of sources) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sc-source';
      btn.dataset.id = s.id;
      btn.setAttribute('aria-pressed', 'false');
      if (s.thumbnail) {
        const img = document.createElement('img');
        img.className = 'sc-thumb';
        img.alt = '';
        img.draggable = false;
        img.src = s.thumbnail;
        btn.appendChild(img);
      } else {
        const ph = document.createElement('div');
        ph.className = 'sc-thumb-placeholder';
        ph.textContent = s.kind === 'screen' ? T('Экран', 'Screen') : T('Окно', 'Window');
        btn.appendChild(ph);
      }
      const meta = document.createElement('div');
      meta.className = 'sc-meta';
      const kind = document.createElement('span');
      kind.className = 'sc-kind';
      kind.textContent = s.kind === 'screen' ? T('Экран', 'Screen') : T('Окно', 'Window');
      const name = document.createElement('span');
      name.className = 'sc-name';
      name.textContent = s.name;
      meta.appendChild(kind);
      meta.appendChild(name);
      btn.appendChild(meta);
      btn.addEventListener('click', () => selectSource(s.id));
      btn.addEventListener('dblclick', () => { selectSource(s.id); share(); });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSource(s.id); }
      });
      box.appendChild(btn);
    }
  }

  function share() {
    if (!selectedId) return;
    const shareBtn = $('sc-share');
    const cancelBtn = $('sc-cancel');
    if (shareBtn) shareBtn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = true;
    try { window.qsdecScreenCapture.choose(selectedId); } catch {}
  }

  function cancel() {
    try { window.qsdecScreenCapture.cancel(); } catch {}
  }

  function applyLanguage() {
    document.documentElement.lang = lang;
    setText('sc-title', T('Доступ к экрану', 'Screen sharing'));
    setText('sc-subtitle', T('Выберите экран или окно, которым хотите поделиться. Доступ будет предоставлен только после вашего подтверждения.', 'Choose a screen or window to share. Access is granted only after your explicit confirmation.'));
    setText('sc-cancel', T('Отмена', 'Cancel'));
    setText('sc-share', T('Поделиться', 'Share'));
    setText('sc-note', T('Передаётся только выбранный источник. Аудио не передаётся. Разрешение действует на одну передачу и не сохраняется после остановки.', 'Only the selected source is shared. Audio is not shared. Permission applies to this one session and is not remembered after you stop.'));
    const originEl = $('sc-origin');
    if (originEl) {
      const originText = data && data.internal ? T('Внутренняя страница QSDEC Browser', 'QSDEC Browser internal page') : (data && data.origin ? data.origin : '—');
      originEl.textContent = T('Запрос от: ', 'Requested by: ') + originText;
    }
  }

  async function init() {
    try { data = await window.qsdecScreenCapture.getData(); } catch { data = null; }
    if (data && data.lang === 'en') lang = 'en';
    if (!data || !Array.isArray(data.sources)) {
      applyLanguage();
      sources = [];
      renderSources();
      const share = $('sc-share'); if (share) share.disabled = true;
      return;
    }
    sources = data.sources;
    applyLanguage();
    renderSources();
  }

  window.addEventListener('DOMContentLoaded', () => {
    const cancelBtn = $('sc-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', cancel);
    const shareBtn = $('sc-share');
    if (shareBtn) shareBtn.addEventListener('click', share);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); cancel(); }
      else if (e.key === 'Enter' && selectedId) { e.preventDefault(); share(); }
    });
    init();
  });
})();
