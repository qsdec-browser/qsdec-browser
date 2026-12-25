/* QSDEC Browser — отложенная загрузка тяжёлых модулей (lazy-load).
   v11tools.js и v12media.js подключаются только при первом обращении к их функциям. */
(function () {
  'use strict';
  const DEFS = {
    v11tools: { src: 'v11tools.js', ns: 'V11' },
    v12media: { src: 'v12media.js', ns: 'V12' },
    v17: { src: 'v17.js', ns: 'V17' },
    qrcode: { src: 'vendor/qrcode.js', ready: () => typeof window.qrcode === 'function' },
  };
  const pending = Object.create(null);
  const loaded = Object.create(null);

  function load(name) {
    const def = DEFS[name];
    if (!def) return Promise.reject(new Error('Неизвестный модуль: ' + name));
    if (loaded[name]) return Promise.resolve(def.ready ? true : window[def.ns]);
    if (pending[name]) return pending[name];
    pending[name] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = def.src;
      s.async = true;
      s.dataset.qsdecLazy = name;
      s.onload = () => {
        delete pending[name];
        const value = def.ready ? (def.ready() ? true : null) : window[def.ns];
        if (value) {
          loaded[name] = true;
          resolve(value);
        } else {
          reject(new Error('Модуль ' + name + ' не зарегистрировался'));
        }
      };
      s.onerror = () => {
        delete pending[name];
        reject(new Error('Не удалось загрузить ' + def.src));
      };
      (document.head || document.documentElement).appendChild(s);
    });
    return pending[name];
  }

  function notifyError(err) {
    try { console.error('QSDECLazy', err); } catch {}
    try {
      const msg = 'Не удалось открыть раздел: ' + ((err && err.message) || err);
      if (window.V11 && typeof V11.toast === 'function') V11.toast(msg, 'error');
      else if (window.V12 && typeof V12.toast === 'function') V12.toast(msg, 'error');
      else if (window.PA && typeof PA.toast === 'function') PA.toast(msg, 'error');
    } catch {}
  }

  function call(name, fn, ...args) {
    return load(name).then((mod) => {
      const f = mod && mod[fn];
      if (typeof f !== 'function') throw new Error('В модуле ' + name + ' нет функции ' + fn);
      return f.apply(mod, args);
    }).catch((err) => {
      notifyError(err);
      throw err;
    });
  }

  function run(name, fn, ...args) {
    return call(name, fn, ...args).catch(() => {});
  }

  window.QSDECLazy = {
    load,
    call,
    run,
    isLoaded: (name) => !!loaded[name],
    loadV11Tools: () => load('v11tools'),
    loadV12Media: () => load('v12media'),
    loadV17: () => load('v17'),
    loadQrcode: () => load('qrcode'),
  };
})();
