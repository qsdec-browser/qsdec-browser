/* QSDEC Browser — юридическая защита: лицензионное соглашение, политика конфиденциальности,
   лицензия и уведомления о сторонних компонентах.
   (c) 2026 Qsdec Browser. Все права защищены. */
'use strict';
(function () {
  if (!window.qsdec || !window.qsdec.invoke) return;
  const STORAGE_KEY = 'qsdec_legal_accepted';
  const en = () => String(document.documentElement.lang || 'ru').toLowerCase().startsWith('en');
  let cachedInfo = null;

  async function loadInfo() {
    if (cachedInfo) return cachedInfo;
    try {
      const r = await window.qsdec.invoke('app:legalInfo');
      if (r && r.ok) cachedInfo = r;
    } catch {}
    return cachedInfo || {
      version: '2026-12-25.5',
      product: 'QSDEC Browser',
      copyright: 'Copyright (c) 2026 dmitriyrp_ru (Qsdec Browser). Все права защищены.',
      eula: 'Текст лицензионного соглашения недоступен. Обратитесь к файлам папки legal в дистрибутиве.',
      privacy: 'Текст политики конфиденциальности недоступен. Обратитесь к файлам папки legal в дистрибутиве.',
      license: '',
      sourceCode: '',
      thirdParty: '',
    };
  }

  function isAccepted(info) {
    if (info && typeof info.accepted === 'boolean') return info.accepted;
    try { return localStorage.getItem(STORAGE_KEY) === String(info.version || ''); } catch { return false; }
  }

  async function markAccepted(info) {
    try { localStorage.setItem(STORAGE_KEY, String(info.version || '')); } catch {}
    try {
      const r = await window.qsdec.invoke('app:legalAccept', info.version);
      return !!(r && r.ok);
    } catch { return false; }
  }

  function removeOverlay() {
    const old = document.getElementById('qsdec-legal-overlay');
    if (old) old.remove();
  }

  function showOverlay(info, gate) {
    removeOverlay();
    const t = (ru, eng) => (en() ? eng : ru);
    const ov = document.createElement('div');
    ov.id = 'qsdec-legal-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(8,6,16,.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';

    const card = document.createElement('div');
    card.style.cssText = 'width:min(860px,94vw);max-height:90vh;display:flex;flex-direction:column;border:1px solid rgba(167,139,250,.35);border-radius:16px;background:#171225;color:#ece9ff;box-shadow:0 24px 80px rgba(0,0,0,.55);overflow:hidden;font-family:Segoe UI,system-ui,sans-serif;';

    const head = document.createElement('div');
    head.style.cssText = 'padding:18px 22px 14px;border-bottom:1px solid rgba(255,255,255,.08);background:linear-gradient(135deg,rgba(139,92,246,.22),rgba(45,212,191,.08));';
    const title = document.createElement('div');
    title.style.cssText = 'font-size:18px;font-weight:700;margin-bottom:4px;';
    title.textContent = gate ? t('Лицензионное соглашение QSDEC Browser', 'QSDEC Browser License Agreement') : t('Правовая информация и лицензия QSDEC Browser', 'QSDEC Browser Legal Information & License');
    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:12px;color:#b9b2d8;line-height:1.45;';
    sub.textContent = gate
      ? t('Перед началом работы примите условия лицензионного соглашения и ознакомьтесь с Политикой конфиденциальности. Редакция от 25.12.2026.', 'Please accept the license agreement and review the Privacy Policy before using the browser. Revision: 2026-12-25.')
      : t('Условия использования, политика конфиденциальности, сведения об авторских правах и лицензиях.', 'Terms of use, privacy policy, copyright and license information.');
    head.appendChild(title); head.appendChild(sub);

    const body = document.createElement('div');
    body.style.cssText = 'padding:14px 22px 16px;overflow:auto;flex:1;min-height:140px;';

    const docs = [
      { id: 'eula', label: t('Соглашение (EULA)', 'License Agreement (EULA)'), text: info.eula || '' },
      { id: 'privacy', label: t('Политика конфиденциальности', 'Privacy Policy'), text: info.privacy || '' },
      { id: 'license', label: t('Лицензия', 'License'), text: info.license || '' },
      { id: 'sourceCode', label: t('Исходный код', 'Source code license'), text: info.sourceCode || '' },
      { id: 'thirdParty', label: t('Сторонние компоненты', 'Third-party notices'), text: info.thirdParty || '' },
    ];
    const tabs = document.createElement('div');
    tabs.setAttribute('role', 'tablist');
    tabs.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;';

    const pre = document.createElement('pre');
    pre.style.cssText = 'margin:0;white-space:pre-wrap;word-break:break-word;font:12.5px/1.55 Consolas,Segoe UI,sans-serif;color:#ddd8f5;';

    const tabButtons = [];
    function selectDoc(id) {
      const doc = docs.find((d) => d.id === id) || docs[0];
      pre.textContent = doc.text || t('Текст документа недоступен. Обратитесь к файлам папки legal в дистрибутиве.', 'Document text is unavailable. See the legal folder in the distribution.');
      for (const b of tabButtons) {
        const active = b.dataset.legalDoc === doc.id;
        b.style.background = active ? 'rgba(139,92,246,.32)' : 'rgba(255,255,255,.06)';
        b.style.borderColor = active ? 'rgba(139,92,246,.75)' : 'rgba(255,255,255,.14)';
        b.style.color = active ? '#ffffff' : '#cfc9ea';
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      try { body.scrollTop = 0; } catch {}
    }
    for (const d of docs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = d.label;
      b.dataset.legalDoc = d.id;
      b.setAttribute('role', 'tab');
      b.style.cssText = 'border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#cfc9ea;border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer;';
      b.addEventListener('click', () => selectDoc(d.id));
      tabButtons.push(b);
      tabs.appendChild(b);
    }
    body.appendChild(tabs);
    body.appendChild(pre);

    const foot = document.createElement('div');
    foot.style.cssText = 'padding:14px 22px 18px;border-top:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:10px;background:#141020;';
    const copy = document.createElement('div');
    copy.style.cssText = 'font-size:11.5px;color:#a9a1c9;line-height:1.45;';
    copy.textContent = (info.copyright || '© 2026 dmitriyrp_ru (Qsdec Browser). Все права защищены.') + ' · QSDEC Browser ' + (info.appVersion || '1.5.0') + ' · ' + t('Правовая редакция', 'Legal revision') + ' ' + String(info.version || '2026-12-25.5');
    foot.appendChild(copy);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:flex-end;';
    if (gate) {
      const hint = document.createElement('span');
      hint.style.cssText = 'font-size:11.5px;color:#a9a1c9;margin-right:auto;';
      hint.textContent = t('Принимая условия, вы подтверждаете ознакомление с EULA и Политикой конфиденциальности. Чтобы отказаться, закройте окно браузера.', 'By accepting, you confirm that you have read the EULA and the Privacy Policy. To decline, close the browser window.');
      actions.appendChild(hint);
      const ok = document.createElement('button');
      ok.type = 'button'; ok.className = 'btn primary'; ok.id = 'qsdec-legal-accept';
      ok.textContent = t('Принять и продолжить', 'Accept and continue');
      ok.addEventListener('click', async () => {
        ok.disabled = true;
        const accepted = await markAccepted(info);
        if (!accepted) {
          ok.disabled = false;
          return;
        }
        removeOverlay();
        try { document.dispatchEvent(new CustomEvent('qsdec-legal-accepted', { detail: { version: info.version } })); } catch {}
      });
      actions.appendChild(ok);
    } else {
      const close = document.createElement('button');
      close.type = 'button'; close.className = 'btn'; close.id = 'qsdec-legal-close';
      close.textContent = t('Закрыть', 'Close');
      close.addEventListener('click', removeOverlay);
      actions.appendChild(close);
    }
    foot.appendChild(actions);

    card.appendChild(head); card.appendChild(body); card.appendChild(foot);
    ov.appendChild(card);
    document.body.appendChild(ov);
    selectDoc('eula');
    if (!gate) {
      ov.addEventListener('mousedown', (e) => { if (e.target === ov) removeOverlay(); });
      const onKey = (e) => { if (e.key === 'Escape') { document.removeEventListener('keydown', onKey, true); removeOverlay(); } };
      document.addEventListener('keydown', onKey, true);
    }
    const focusTarget = gate ? ov.querySelector('#qsdec-legal-accept') : ov.querySelector('#qsdec-legal-close');
    if (focusTarget) setTimeout(() => { try { focusTarget.focus(); } catch {} }, 60);
  }

  window.QSDECLegal = {
    async maybeShowGate() {
      if (window.qsdec.env && window.qsdec.env.skipEula) return;
      const info = await loadInfo();
      if (!isAccepted(info)) showOverlay(info, true);
    },
    async open() {
      const info = await loadInfo();
      showOverlay(info, false);
    },
    showOverlay,
  };

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('[data-action="legal-open"]');
    if (!btn) return;
    e.preventDefault();
    window.QSDECLegal.open();
  });

  window.addEventListener('load', () => { window.QSDECLegal.maybeShowGate(); });
})();
