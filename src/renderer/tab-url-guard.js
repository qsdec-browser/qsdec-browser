'use strict';
/* QSDEC Browser 1.5.0 — SEC-10: allowlist URL вкладок (вынесено из app.js). */
(function () {
  // SEC-10: единый allowlist URL для вкладок (http/https; qsdec:// — только известные маршруты;
  // mailto/tel/magnet — только через проверенный внешний обработчик).
  const TAB_ROUTES = new Set(['newtab', 'settings', 'history', 'bookmarks', 'downloads', 'notes', 'security', 'citations', 'search-compare', 'passwords']);
  function safeTabVerdict(raw) {
    let s = String(raw || '').trim();
    if (!s || s.length > 2048 || /[\x00-\x1f\x7f]/.test(s)) return null;
    if (s.startsWith('//')) s = 'https:' + s;
    if (/^qsdec:\/\//i.test(s)) {
      const m = s.match(/^qsdec:\/\/([a-z-]+)(\/[A-Za-z0-9_\-./?=&%]*)?$/i);
      const r = m && m[1].toLowerCase();
      return r && TAB_ROUTES.has(r) ? { kind: 'internal', route: r, url: 'qsdec://' + r } : null;
    }
    const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (m) {
      const scheme = m[1].toLowerCase();
      if (scheme === 'http' || scheme === 'https') {
        if (/\s/.test(s)) return null;
        try { const u = new URL(s); if (!u.hostname || (u.protocol !== 'http:' && u.protocol !== 'https:')) return null; return { kind: 'web', url: s }; } catch { return null; }
      }
      if (scheme === 'mailto' || scheme === 'tel' || scheme === 'magnet') return /\s/.test(s) ? null : { kind: 'external', url: s };
      return null;
    }
    return null;
  }
  window.QSDECTabGuard = { TAB_ROUTES, safeTabVerdict };
})();
