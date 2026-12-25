'use strict';
/* QSDEC Browser 1.5.0 — режим «Только текст» для веб-страниц (вынесено из extrafeatures.js). */
(function () {
  function PA() { return window.PA; }
  function L(ru, en) { const A = window.PA; return A && A.state && A.state.lang === 'en' ? en : ru; }
  function activeWebTab() { try { const A = window.PA; return A && typeof A.activeWebTab === 'function' ? A.activeWebTab() : null; } catch { return null; } }
  function hostOfUrl(u) { try { const A = window.PA; return A && typeof A.hostOf === 'function' ? A.hostOf(u) : new URL(u).hostname; } catch { return ''; } }
  const TEXTONLY_CSS = (font, lh, prefix) => `${prefix || ''}html, body { background: #fff !important; color: #111 !important; }
    body * { visibility: hidden !important; }
    article, main, [role="main"], .article, .post, .content, #content { visibility: visible !important; }
    article *, main *, [role="main"] * { visibility: visible !important; }
    header, nav, aside, footer, iframe, video, .ad, [class*="advert"], [class*="banner"], [class*="promo"], [class*="popup"] { display: none !important; }
    html, body { max-width: 760px !important; margin: 0 auto !important; font-family: ${font === 'dyslexic' ? 'Verdana, Tahoma, Arial, sans-serif' : font === 'sans' ? 'Segoe UI, Arial, sans-serif' : font === 'qsdecui' ? '"QSDECUiFontWeb", Georgia, "Times New Roman", serif' : 'Georgia, "Times New Roman", serif'} !important; line-height: ${lh} !important; font-size: 19px !important; letter-spacing: ${font === 'dyslexic' ? '0.04em' : 'normal'} !important; }`;
  window.PA._textOnlyCss = TEXTONLY_CSS;
  window.PA.toggleTextOnly = async (hostArg) => {
    const A = PA();
    const tab = activeWebTab();
    const host = hostArg || (tab && tab.url ? hostOfUrl(tab.url) : '');
    if (!host) { A.toast(L('Откройте веб-страницу', 'Open a web page first')); return; }
    const list = Array.isArray(A.state.settings.textOnlySites) ? A.state.settings.textOnlySites.slice() : [];
    const i = list.indexOf(host);
    let on = false;
    if (i >= 0) list.splice(i, 1); else { list.push(host); on = true; }
    await A.saveSettings({ textOnlySites: list });
    if (tab && tab.webview) {
      try {
        if (on) {
          const st = A.state.settings || {};
          const v14f = (st.v14 && st.v14.fonts) || {};
          let css = TEXTONLY_CSS(st.textOnlyFont || 'serif', Number(st.textOnlyLineHeight) || 1.7);
          if (v14f.applyText) {
            try {
              const fs = window.QSDECFonts && QSDECFonts.state ? QSDECFonts.state() : null;
              if (fs && fs.ui) {
                const fr = await A.invoke('fonts:data', { id: fs.ui });
                if (fr && fr.ok && fr.dataUrl && /^data:font\/(ttf|otf|woff2);base64,[A-Za-z0-9+/=]+$/.test(fr.dataUrl)) {
                  const face = '@font-face{font-family:"QSDECUiFontWeb";src:url("' + fr.dataUrl + '");font-display:swap;}';
                  css = TEXTONLY_CSS('qsdecui', Number(st.textOnlyLineHeight) || 1.7, face);
                }
              }
            } catch {}
          }
          await tab.webview.insertCSS(css);
        }
        else await tab.webview.reload();
      } catch {}
    }
    A.toast(on ? L('Режим «Только текст» включён для сайта', 'Text-only mode enabled for this site') : L('Режим «Только текст» выключен', 'Text-only mode disabled'), 'ok');
  };
})();
