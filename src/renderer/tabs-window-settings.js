'use strict';
/* QSDEC Browser 1.5.0 — раздел настроек «Вкладки и окно» (вынесено из pages.js). */
(function () {
  function A() { return window.PA; }
  function esc(s) { return A().esc(s == null ? '' : s); }
  function Lp(ru, en) { const a = A(); return a.state && a.state.lang === 'en' ? en : ru; }
  function sw(path, checked) { return '<label class="switch"><input type="checkbox" data-set="' + esc(path) + '"' + (checked ? ' checked' : '') + '><span class="track"></span></label>'; }
  function setRow(label, control, hint) { return '<div class="set-row"><div class="set-label"><div class="t">' + esc(label) + '</div>' + (hint ? '<div class="set-hint">' + esc(hint) + '</div>' : '') + '</div><div class="set-control">' + control + '</div></div>'; }
  function html(s) {
      const v14t = (s.v14 && s.v14.tabs) || {};
      return `<div class="sect"><h2 class="sect-title">${esc(Lp('Вкладки и окно', 'Tabs & window'))}</h2>
        <div class="sect-card">
          ${setRow(Lp('Вертикальные вкладки в боковой панели', 'Vertical tabs in sidebar'), sw('v14.tabs.verticalTabs', !!v14t.verticalTabs), Lp('Показывает список вкладок с поиском в боковой панели (по умолчанию выключено).', 'Shows the tab list with search in the sidebar (off by default).'))}
          ${setRow(Lp('Улучшенное сравнение страниц', 'Enhanced page compare'), sw('v14.tabs.compareAdvanced', !!v14t.compareAdvanced), Lp('Добавляет в меню вкладок «Открыть 2 страницы рядом»: ввод адресов, синхронная прокрутка и сравнение текста (по умолчанию выключено).', 'Adds “Open 2 pages side by side” to the tab menu: address inputs, synced scrolling and text diff (off by default).'))}
          ${setRow(Lp('Выгрузка неактивных вкладок', 'Unload inactive tabs'), sw('v14.tabs.manualHibernate', !!v14t.manualHibernate), Lp('Добавляет в меню вкладок пункт «Выгрузить неактивные вкладки» для освобождения памяти (по умолчанию выключено).', 'Adds “Unload inactive tabs” to the tab menu to free RAM (off by default).'))}
        </div></div>`;
    
  }
  window.QSDECTabsSettings = { html };
})();
