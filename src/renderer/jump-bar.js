'use strict';
/* QSDEC Browser 1.5.0 — быстрый переход по словам на странице (вынесено из v13.js). */
(function () {
  const esc = (s) => (window.PA && PA.esc ? PA.esc(s == null ? '' : s) : String(s == null ? '' : s));
  const L = (ru, en) => { try { return (window.PA && PA.state && PA.state.lang === 'en') ? en : ru; } catch { return ru; } };
  const toast = (m, k, t) => { try { PA.toast(m, k || 'info', t || 3500); } catch {} };
  const q = (s, r) => (r || document).querySelector(s);
  let jumpCleanup = null;
  function clearJumpBar() {
    if (jumpCleanup) { try { jumpCleanup(); } catch {} jumpCleanup = null; }
    const old = q('#v13-jump-bar'); if (old) old.remove();
  }
  function showJumpBar(tab, qtext) {
    clearJumpBar();
    const host = q('#viewport') || document.body;
    const bar = document.createElement('div'); bar.id = 'v13-jump-bar'; bar.className = 'v13-jump-bar';
    bar.innerHTML = '<span class="v13-jump-text">' + esc(qtext) + '</span><span class="v13-jump-count" id="v13-jump-count">…</span><button class="icon-btn small" type="button" data-v13-jump="prev" title="' + esc(L('Предыдущее', 'Previous')) + '">' + (PA.svg ? PA.svg('chevUp', 14) : '↑') + '</button><button class="icon-btn small" type="button" data-v13-jump="next" title="' + esc(L('Следующее', 'Next')) + '">' + (PA.svg ? PA.svg('chevDown', 14) : '↓') + '</button><button class="icon-btn small" type="button" data-v13-jump="close" title="' + esc(L('Закрыть', 'Close')) + '">' + (PA.svg ? PA.svg('close', 14) : '×') + '</button>';
    host.appendChild(bar);
    const count = bar.querySelector('#v13-jump-count');
    const callFind = (findNext, forward) => { try { tab.webview.findInPage(qtext, { forward: forward !== false, findNext: !!findNext }); } catch {} };
    const onFound = (e) => { try { const r = e.result || {}; if (r.matches != null) count.textContent = (r.activeMatchOrdinal || 0) + '/' + (r.matches || 0); } catch {} };
    try { tab.webview.addEventListener('found-in-page', onFound); } catch {}
    callFind(false, true);
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    const close = () => { try { tab.webview.stopFindInPage && tab.webview.stopFindInPage('clearSelection'); } catch {} try { tab.webview.removeEventListener('found-in-page', onFound); } catch {} document.removeEventListener('keydown', onKey, true); const b = q('#v13-jump-bar'); if (b) b.remove(); jumpCleanup = null; };
    jumpCleanup = close;
    bar.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-v13-jump]'); if (!b) return; const a = b.dataset.v13Jump; if (a === 'close') close(); else callFind(true, a === 'next'); });
    document.addEventListener('keydown', onKey, true);
  }
  function jumpToWord(tabId, query) {
    const qtext = String(query || '').trim(); if (!qtext) return;
    try { if (PA.selectTab) PA.selectTab(tabId); } catch {}
    setTimeout(() => {
      const tab = (PA.state.tabs || []).find((x) => x.id === tabId);
      if (!tab || !tab.webview) { toast(L('Не удалось открыть вкладку для поиска', 'Could not open tab for search'), 'error'); return; }
      showJumpBar(tab, qtext);
    }, 260);
  }
  window.QSDECJumpBar = { clearJumpBar, showJumpBar, jumpToWord };
})();
