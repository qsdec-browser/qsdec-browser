'use strict';
// Загрузка списков фильтров в assets/filters (используется при сборке).
// Запуск: node scripts/fetch-filters.js
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'assets', 'filters');
const UA = { 'user-agent': 'Mozilla/5.0 QSDECBrowser/0.1' };

const SOURCES = [
  { key: 'easylist', title: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt' },
  { key: 'easyprivacy', title: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt' },
  {
    key: 'ruadlist',
    title: 'RU AdList',
    url: 'https://raw.githubusercontent.com/easylist/ruadlist/master/advblock.txt',
    includeBase: 'https://raw.githubusercontent.com/easylist/ruadlist/master/',
  },
  { key: 'cookiemonster', title: 'EasyList Cookie', url: 'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt' },
];

async function fetchText(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(90000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await res.text();
}

async function resolveIncludes(text, base, seen, depth) {
  if (depth > 3) return text;
  const lines = text.split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const m = line.match(/^%include\s+(.+?)%\s*$/);
    if (!m) {
      out.push(line);
      continue;
    }
    const rel = m[1].trim();
    if (seen.has(rel)) continue;
    seen.add(rel);
    try {
      const sub = await fetchText(new URL(rel, base).href);
      out.push(await resolveIncludes(sub, base, seen, depth + 1));
    } catch (e) {
      console.warn('  ! include failed:', rel, e.message);
    }
  }
  return out.join('\n');
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const meta = { builtAt: Date.now(), lists: [] };
  for (const src of SOURCES) {
    try {
      let text = await fetchText(src.url);
      const rawLen = text.length;
      if (src.includeBase) text = await resolveIncludes(text, src.includeBase, new Set(), 0);
      text = text.replace(/\r\n/g, '\n');
      fs.writeFileSync(path.join(OUT_DIR, src.key + '.txt'), text, 'utf8');
      meta.lists.push({
        key: src.key,
        title: src.title,
        url: src.url,
        ok: true,
        bytes: Buffer.byteLength(text),
        lines: text.split('\n').length,
      });
      console.log('OK  ', src.key, rawLen, '->', text.length, 'chars');
    } catch (e) {
      meta.lists.push({ key: src.key, title: src.title, url: src.url, ok: false, error: e.message });
      console.error('FAIL', src.key, e.message);
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  if (!meta.lists.some((l) => l.ok)) process.exit(1);
})();
