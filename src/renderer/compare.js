'use strict';
(function () {
  const qs = new URLSearchParams(location.search);
  const inA = document.getElementById('cmp-in-a'); const inB = document.getElementById('cmp-in-b');
  const wvA = document.getElementById('cmp-wv-a'); const wvB = document.getElementById('cmp-wv-b');
  const syncChk = document.getElementById('cmp-sync-chk');
  const diffOut = document.getElementById('cmp-diff-out');
  let urlA = qs.get('a') || ''; let urlB = qs.get('b') || '';
  inA.value = urlA; inB.value = urlB;
  const normUrl = (s) => { let u = String(s || '').trim(); if (!u) return ''; if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) { if (/^[^\s/]+\.[^\s/]+/.test(u)) u = 'https://' + u; else return ''; } return /^https?:\/\//i.test(u) ? u : ''; };
  const load = (wv, u, input) => { const v = normUrl(u); if (!v) return false; try { wv.loadURL(v); } catch { wv.src = v; } if (input) input.value = v; return true; };
  if (normUrl(urlA)) load(wvA, urlA, inA);
  if (normUrl(urlB)) load(wvB, urlB, inB);
  document.getElementById('cmp-go-a').addEventListener('click', () => { urlA = inA.value; load(wvA, urlA, inA); });
  document.getElementById('cmp-go-b').addEventListener('click', () => { urlB = inB.value; load(wvB, urlB, inB); });
  inA.addEventListener('keydown', (e) => { if (e.key === 'Enter') { urlA = inA.value; load(wvA, urlA, inA); } });
  inB.addEventListener('keydown', (e) => { if (e.key === 'Enter') { urlB = inB.value; load(wvB, urlB, inB); } });
  document.getElementById('cmp-refresh').addEventListener('click', () => { try { wvA.reload(); } catch {} try { wvB.reload(); } catch {} });
  document.getElementById('cmp-open-left').addEventListener('click', () => { const v = normUrl(urlA || inA.value); if (v) { try { wvA.loadURL(v); } catch {} } });
  document.getElementById('cmp-open-right').addEventListener('click', () => { const v = normUrl(urlB || inB.value); if (v) { try { wvB.loadURL(v); } catch {} } });
  document.querySelectorAll('[data-cmp-close]').forEach((b) => b.addEventListener('click', () => { const pane = b.closest('.cmp-pane'); if (pane) pane.style.display = 'none'; }));

  // Синхронная прокрутка (опрос scrollY через executeJavaScript)
  let lastA = 0, lastB = 0, busy = false;
  const getY = async (wv) => { try { const r = await wv.executeJavaScript('window.scrollY || 0', true); return Number(r) || 0; } catch { return null; } };
  const setY = async (wv, y) => { try { await wv.executeJavaScript('window.scrollTo(0, ' + Math.round(Number(y) || 0) + ')', true); } catch {} };
  setInterval(async () => {
    if (!syncChk.checked || busy) return;
    const visible = (el) => !!(el.closest('.cmp-pane') && el.closest('.cmp-pane').style.display !== 'none');
    if (!visible(wvA) || !visible(wvB)) return;
    busy = true;
    try {
      const a = await getY(wvA); const b = await getY(wvB);
      if (a === null || b === null) return;
      const da = Math.abs(a - lastA), db = Math.abs(b - lastB);
      if (da > 8 && db <= 8) { await setY(wvB, a); lastB = a; }
      else if (db > 8 && da <= 8) { await setY(wvA, b); lastA = b; }
      lastA = a; lastB = b;
    } finally { busy = false; }
  }, 450);

  // Сравнение текста: строки, уникальные для левой/правой страницы
  const getText = async (wv) => { try { const t = await wv.executeJavaScript('(document.body && document.body.innerText) || ""', true); return String(t || ''); } catch { return ''; } };
  const linesOf = (t) => String(t || '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s.length >= 3);
  document.getElementById('cmp-diff').addEventListener('click', async () => {
    diffOut.classList.add('on'); diffOut.textContent = 'Читаю текст страниц…';
    const [ta, tb] = await Promise.all([getText(wvA), getText(wvB)]);
    if (!ta && !tb) { diffOut.textContent = 'Не удалось получить текст страниц (подождите загрузки или откройте обе страницы).'; return; }
    const la = linesOf(ta), lb = linesOf(tb);
    const setB = new Set(lb), setA = new Set(la);
    const onlyA = la.filter((x) => !setB.has(x)); const onlyB = lb.filter((x) => !setA.has(x));
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const head = 'Строк: слева ' + la.length + ', справа ' + lb.length + '. Только слева: ' + onlyA.length + ', только справа: ' + onlyB.length + '.';
    diffOut.innerHTML = '<div>' + esc(head) + '</div>' + '<div class="dl">' + onlyA.slice(0, 120).map((x) => '− ' + esc(x)).join('\n') + '</div>' + '<div class="dr">' + onlyB.slice(0, 120).map((x) => '+ ' + esc(x)).join('\n') + '</div>';
  });
})();
