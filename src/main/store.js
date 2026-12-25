'use strict';
const fs = require('fs');
const path = require('path');
let safeStorage = null;
try { ({ safeStorage } = require('electron')); } catch {}
const vtSecret = require('./vt-secret');
const projectMeta = require('../shared/project-meta');

const DEFAULT_UPDATE_FEED = projectMeta.TRUSTED_FEED;
const PROFILE_SCHEMA_VERSION = 2;

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function deepMerge(base, patch) {
  if (patch === undefined) return base;
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  if (base === null || typeof base !== 'object' || Array.isArray(base)) base = {};
  const out = { ...base };
  for (const k of Object.keys(patch)) {
    const bv = base[k];
    const pv = patch[k];
    if (pv && typeof pv === 'object' && !Array.isArray(pv) && bv && typeof bv === 'object' && !Array.isArray(bv)) {
      out[k] = deepMerge(bv, pv);
    } else {
      out[k] = pv;
    }
  }
  return out;
}

function clampInt(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const DEFAULT_HOTKEYS = {
  newTab: { accel: 'Ctrl+T', enabled: true },
  closeTab: { accel: 'Ctrl+W', enabled: true },
  reopenClosed: { accel: 'Ctrl+Shift+T', enabled: true },
  newPrivate: { accel: 'Ctrl+Shift+N', enabled: true },
  focusAddress: { accel: 'Ctrl+L', enabled: true },
  reload: { accel: 'Ctrl+R', enabled: true },
  find: { accel: 'Ctrl+F', enabled: true },
  bookmark: { accel: 'Ctrl+D', enabled: true },
  history: { accel: 'Ctrl+H', enabled: true },
  downloads: { accel: 'Ctrl+J', enabled: true },
  nextTab: { accel: 'Ctrl+Tab', enabled: true },
  prevTab: { accel: 'Ctrl+Shift+Tab', enabled: true },
  tab1: { accel: 'Alt+1', enabled: true },
  tab2: { accel: 'Alt+2', enabled: true },
  tab3: { accel: 'Alt+3', enabled: true },
  tab4: { accel: 'Alt+4', enabled: true },
  tab5: { accel: 'Alt+5', enabled: true },
  tab6: { accel: 'Alt+6', enabled: true },
  tab7: { accel: 'Alt+7', enabled: true },
  tab8: { accel: 'Alt+8', enabled: true },
  tab9: { accel: 'Alt+9', enabled: true },
  zoomIn: { accel: 'Ctrl+=', enabled: true },
  zoomOut: { accel: 'Ctrl+-', enabled: true },
  zoomReset: { accel: 'Ctrl+0', enabled: true },
  fullscreen: { accel: 'F11', enabled: true },
  back: { accel: 'Alt+Left', enabled: true },
  forward: { accel: 'Alt+Right', enabled: true },
  energyToggle: { accel: 'Ctrl+Shift+E', enabled: true },
  a11yPanel: { accel: 'Ctrl+Shift+A', enabled: true },
  panic: { accel: 'Ctrl+Alt+P', enabled: true },
  engineSwitch: { accel: 'Ctrl+Shift+Q', enabled: true },
  screenshot: { accel: 'Ctrl+Shift+S', enabled: true },
  mediaPlay: { accel: 'Ctrl+Shift+Space', enabled: true },
  mediaNext: { accel: 'Ctrl+Shift+Right', enabled: true },
  mediaPrev: { accel: 'Ctrl+Shift+Left', enabled: true },
  quickLink1: { accel: 'Ctrl+Shift+1', enabled: true }, quickLink2: { accel: 'Ctrl+Shift+2', enabled: true },
  quickLink3: { accel: 'Ctrl+Shift+3', enabled: true }, quickLink4: { accel: 'Ctrl+Shift+4', enabled: true },
  quickLink5: { accel: 'Ctrl+Shift+5', enabled: true }, quickLink6: { accel: 'Ctrl+Shift+6', enabled: true },
  quickLink7: { accel: 'Ctrl+Shift+7', enabled: true }, quickLink8: { accel: 'Ctrl+Shift+8', enabled: true },
  quickLink9: { accel: 'Ctrl+Shift+9', enabled: true },
  layout1: { accel: 'Alt+Shift+1', enabled: true },
  layout2: { accel: 'Alt+Shift+2', enabled: true },
  layout3: { accel: 'Alt+Shift+3', enabled: true },
};

function defaultSettings() {
  return {
    firstRunDone: false,
    networkConsentVersion: '1.5.0',
    language: 'system',
    userName: '',
    theme: { mode: 'dark' },
    nsv: { enabled: false, palette: 'aurora', effects: 'full', widgets: true },
    search: { engine: 'duckduckgo', customEngines: [], showEngineName: true, engineOrder: [], engineAliases: {}, engineHotkeys: true },
    startPage: { quickLinksCount: 12, background: 'default', gridColumns: 'auto', customBackground: '', showWeather: false },
    pinnedQuickLinks: [],
    hiddenQuickLinks: [],
    bookmarksBar: true,
    sidebar: { side: 'left', width: 280, section: 'bookmarks', alwaysVisible: false, pinned: [], order: [], sectionState: {}, presets: [] },
    historyRetentionDays: 90,
    downloads: { askWhere: false, openAfter: false, notify: true, folder: '' },
    videoSave: { folder: '' },
    zoomPerSite: {},
    autoplayBlock: false,
    adblock: { enabled: true, autoUpdate: false, exceptions: [], lastUpdate: 0, lists: [], customFilters: '' },
    privacy: { blockThirdPartyCookies: false, sendDNT: false, sendGpc: true, clearOnExit: false, warnHttp: true, antiFingerprint: false, warnSearchSend: false, clearAiOnExit: false, blockTrackers: false,
      clipboardClearSec: 0, clipboardClearOnTab: false, clearOnExitItems: { history: true, cookies: true, cache: true, downloads: false, clipboard: true }, aiPageAccess: {} },
    welcome: { noticeDismissed: false },
    ai: { persistHistory: false },
    ui: { bottomToolbar: false },
    tabLimits: { enabled: false, cpuPct: 70, ramMb: 700 },
    textOnlySites: [],
    textOnlyFont: 'serif',
    textOnlyLineHeight: 1.7,
    sound: { enabled: false, scheme: 'qsdec', volume: 45 },
    energy: { enabled: true, pauseVideoInBackground: true, sleepAfterMin: 10, profile: 'balanced' },
    accessibility: { dyslexia: false, dyslexiaWeb: true, colorBlind: 'off', colorBlindWeb: false, contrast: false, uiScale: 100, keyboardNav: false, panelEnabled: false, ttsUi: false, ttsRate: 1, ttsVoice: '' },
    panic: { closeTabs: true, clearHistory: true, clearCookies: true, clearClipboard: true },
    modules: { securityAudit: false, searchCompare: false, qr: false, citations: false, panic: false },
    workspaces: { enabled: false },
    passwords: { enabled: false },
    media: { miniPlayer: false },
    weather: { city: 'Москва' },
    cloud: { folder: '' },
    extensions: { paths: [] },
    localai: { endpoint: 'http://127.0.0.1:11434', model: '' },
    updates: { auto: false, feedUrl: DEFAULT_UPDATE_FEED },
    backups: { auto: true },
    v10: {
      tabs: { hoverPreview: true, highlightHeavy: true },
      sidebar: { animate: true, search: true, compact: false },
      nsv: { smooth: true, wallpaper: '' },
      weather: { days: 3 },
      omnibox: { historyInSuggest: true, highlight: true },
      privacy: { fpProfile: 'off', permissions: {}, permLog: [] },
      adblock: { counter: true, log: true },
      ai: { memory: true },
      scripts: { hotkeys: {} },
      energy: { autoPower: true, allowlist: [], stats: { suspended: 0, sessions: 0 } },
      bookmarks: { tree: false },
      downloads: { speedLimitKB: 0, defender: true, filter: 'all', vtEnabled: false, hasVtApiKey: false },
      perf: { autoSleepMin: 0, fastStart: false, lowMemory: true, adaptiveMemory: true },
      updates: { backupBefore: true, seenVersion: '' },
      profiles: { encryptOnSync: false },
      passwords: { autoLockMin: 5 },
      accessibility: { readerFont: 18, readerWidth: 760, readerTheme: 'dark', ttsClick: true },
      notes: { lastExport: '' },
      hotkeysV10: false,
    },
    v11: {
      ui: { panelMode: 'full', animations: true, zen: false, theme: { accent: '', accent2: '' }, sidebarBg: '', toolbar: { adblock: true, downloads: true, private: true, photo: true, sidebar: true } },
      search: { unified: true, operators: true, offline: true, converter: true },
      privacy: { stripUtm: true, bannerBlock: true, popupPolicy: 'allow', popupAllow: [], autoClear: { enabled: false, days: 7, lastRun: 0, items: { history: true, downloads: false, cookies: true, cache: true } }, encryptNotes: false, profilePinHash: '' },
      containers: [], notes: { collections: [] },
      ai: { ffmpegPath: '', whisperPath: '', whisperModel: '' },
      media: { speed: 1 }, perf: { dataSaver: false, prefetch: false, memoryLimitMb: 0 },
      profiles: { schedule: [] }, network: { doh: 'off', custom: '' },
      automation: { quickCommands: [], schedules: [], watches: [] }, siteRules: [], highlights: {}, whatsNewSeen: '',
    },
    v12: {
      start: { widgets: [
        { id: 'clock', visible: true }, { id: 'greeting', visible: true }, { id: 'search', visible: true },
        { id: 'widgets', visible: true }, { id: 'links', visible: true }, { id: 'weather', visible: true }, { id: 'footer', visible: true },
      ] },
      tabs: { textSearch: true, autoGroup: false },
      privacy: {
        autofill: false, autofillData: { name: '', phone: '', email: '', address: '', city: '', zip: '' },
        totp: { enabled: false }, phishing: true,
        siteBlock: { enabled: false, pinHash: '', sites: [], from: '', to: '' },
      },
      work: {
        calendar: { enabled: true, events: [], ics: [] },
        kanban: { enabled: true, columns: [{ id: 'todo', title: 'Надо', cards: [] }, { id: 'doing', title: 'В работе', cards: [] }, { id: 'done', title: 'Готово', cards: [] }] },
      },
      media: {
        podcasts: { enabled: true, feeds: [] }, radio: { enabled: true, stations: [] },
        library: { enabled: true, items: [] }, wishlist: { enabled: true, items: [] },
        books: { enabled: true, books: [], progress: {} },
      },
    },
    v13: {
      privacy: { fpExceptions: [] },
      updates: { autoInstall: false, seenVersion: '' },
      sync: { enabled: false, url: '', username: '', remoteDir: 'QSDECSync', intervalMin: 15, auto: false, lastSync: 0 },
      ollama: { lastModel: '' },
      appearance: {
        accent: '', accent2: '', bg: '', surface: '', text: '', border: '',
        mainBg: { mode: 'theme', color: '#0f0d1a', c1: '#0f0d1a', c2: '#1e1b4b', image: '', dim: 0, opacity: 100, blur: 0, pos: 'center', fit: 'cover', crop: null },
        sideBg: { mode: 'theme', color: '#171428', c1: '#171428', c2: '#1e1b4b', image: '', dim: 0, opacity: 100, blur: 0, crop: null },
        density: 'normal', radius: 0, shadows: true, animations: true, fontFamily: '', tabStyle: 'rounded',
      },
      layout: {
        toolbarLeft: ['btn-back', 'btn-forward', 'btn-reload', 'btn-home'],
        toolbarRight: ['btn-photo-search', 'btn-adblock', 'btn-downloads', 'btn-private', 'btn-sidebar', 'btn-menu'],
        hidden: [], addressMax: 0, addressAlign: 'left',
      },
      homeLayout: {
        order: ['clock', 'greeting', 'search', 'widgets', 'links'], hidden: [],
        align: 'center', topOffset: 0, blockGap: 10, searchWidth: 660,
        weatherCorner: 'tr', footerCorner: 'br',
      },
      deviceId: '',
    },
    v14: {
      tabs: { verticalTabs: false, compareAdvanced: false, manualHibernate: false },
      readLater: { items: [] },
      rss: { folders: [], feeds: [], read: [] },
      translate: { bySite: {}, cache: {} },
      fonts: { applyReader: false, applyEpub: false, applyText: false },
      extDisabled: [],
    },
    hotkeys: clone(DEFAULT_HOTKEYS),
  };
}

function migrateProfileSettings(raw) {
  const out = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const from = Number(out.schemaVersion) || 1;
  if (from < 2) {
    if (!out.privacy || typeof out.privacy !== 'object') out.privacy = {};
    if (out.privacy.sendGpc === undefined) out.privacy.sendGpc = true;
    if (out.v10 && typeof out.v10 === 'object') {
      if (!out.v10.perf || typeof out.v10.perf !== 'object') out.v10.perf = {};
      if (out.v10.perf.adaptiveMemory === undefined) out.v10.perf.adaptiveMemory = true;
    }
  }
  out.schemaVersion = PROFILE_SCHEMA_VERSION;
  return out;
}

function sanitizeSettings(s) {
  s.schemaVersion = PROFILE_SCHEMA_VERSION;
  if (!s.privacy || typeof s.privacy !== 'object') s.privacy = {};
  s.privacy.sendGpc = s.privacy.sendGpc !== false;
  if (s.v10 && s.v10.perf && typeof s.v10.perf === 'object') s.v10.perf.adaptiveMemory = s.v10.perf.adaptiveMemory !== false;
  s.startPage.quickLinksCount = clampInt(s.startPage.quickLinksCount, 4, 24, 12);
  if (!['default', 'aurora', 'ocean', 'emerald', 'sunset', 'mono', 'custom'].includes(s.startPage.background)) s.startPage.background = 'default';
  if (typeof s.startPage.customBackground !== 'string' || !/^data:image\/(png|jpeg|webp|gif|bmp);base64,/i.test(s.startPage.customBackground) || s.startPage.customBackground.length > 4200000) s.startPage.customBackground = '';
  if (s.startPage.background === 'custom' && !s.startPage.customBackground) s.startPage.background = 'default';
  if (!['auto', '4', '5', '6'].includes(String(s.startPage.gridColumns))) s.startPage.gridColumns = 'auto';
  s.historyRetentionDays = clampInt(s.historyRetentionDays, 0, 3650, 90);
  s.sidebar.width = clampInt(s.sidebar.width, 220, 520, 280);
  s.sidebar.alwaysVisible = s.sidebar.alwaysVisible === true;
  delete s.sidebar.visible;
  if (!['left', 'right'].includes(s.sidebar.side)) s.sidebar.side = 'left';
  const SB_IDS = ['bookmarks', 'downloads', 'history', 'citations', 'notes', 'ai', 'tools', 'focus', 'recent', 'tabs', 'weather', 'privacy', 'calendar'];
  if (!SB_IDS.includes(s.sidebar.section)) s.sidebar.section = 'bookmarks';
  if (!Array.isArray(s.sidebar.pinned)) s.sidebar.pinned = [];
  s.sidebar.pinned = Array.from(new Set(s.sidebar.pinned.filter((id) => SB_IDS.includes(id)))).slice(0, 8);
  if (!Array.isArray(s.sidebar.order)) s.sidebar.order = [];
  s.sidebar.order = Array.from(new Set(s.sidebar.order.filter((id) => SB_IDS.includes(id)))).slice(0, 20);
  if (!s.sidebar.sectionState || typeof s.sidebar.sectionState !== 'object' || Array.isArray(s.sidebar.sectionState)) s.sidebar.sectionState = {};
  const ssKeys = Object.keys(s.sidebar.sectionState).slice(0, 80);
  const ssOut = {};
  for (const k of ssKeys) {
    const v = s.sidebar.sectionState[k];
    if (!v || typeof v !== 'object') continue;
    const o = {};
    if (typeof v.collapsed === 'boolean') o.collapsed = v.collapsed;
    if (Number.isFinite(Number(v.width))) o.width = clampInt(v.width, 220, 520, 280);
    if (typeof v.query === 'string') o.query = v.query.slice(0, 200);
    if (typeof v.tab === 'string') o.tab = v.tab.slice(0, 60);
    ssOut[String(k).slice(0, 120)] = o;
  }
  s.sidebar.sectionState = ssOut;
  if (!Array.isArray(s.sidebar.presets)) s.sidebar.presets = [];
  s.sidebar.presets = s.sidebar.presets.slice(0, 3).map((p, i) => {
    const o = (p && typeof p === 'object') ? p : {};
    return {
      side: ['left', 'right'].includes(o.side) ? o.side : 'left',
      width: clampInt(o.width, 220, 520, 280),
      pinned: Array.isArray(o.pinned) ? o.pinned.filter((id) => SB_IDS.includes(id)).slice(0, 8) : [],
      order: Array.isArray(o.order) ? o.order.filter((id) => SB_IDS.includes(id)).slice(0, 20) : [],
      name: typeof o.name === 'string' ? o.name.slice(0, 40) : ('Раскладка ' + (i + 1)),
    };
  });
  if (!['light', 'dark', 'custom', 'ocean', 'forest', 'rose'].includes(s.theme.mode)) s.theme.mode = 'dark';
  s.theme = { mode: s.theme.mode };
  const nsvRaw = (s.nsv && typeof s.nsv === 'object') ? s.nsv : {};
  s.nsv = {
    enabled: nsvRaw.enabled === true,
    palette: ['aurora', 'nebula', 'emerald', 'sunset', 'mono'].includes(nsvRaw.palette) ? nsvRaw.palette : 'aurora',
    effects: ['full', 'balanced', 'low'].includes(nsvRaw.effects) ? nsvRaw.effects : 'full',
    widgets: nsvRaw.widgets !== false,
  };
  s.search.showEngineName = s.search.showEngineName !== false;
  if (!Array.isArray(s.adblock.exceptions)) s.adblock.exceptions = [];
  s.adblock.autoUpdate = !!(s.adblock && s.adblock.autoUpdate === true);
  if (!Array.isArray(s.search.customEngines)) s.search.customEngines = [];
  s.search.customEngines = s.search.customEngines
    .filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string' && typeof e.template === 'string')
    .slice(0, 30);
  if (!Array.isArray(s.search.engineOrder)) s.search.engineOrder = [];
  s.search.engineOrder = Array.from(new Set(s.search.engineOrder.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 60)))).slice(0, 60);
  const aliasesIn = (s.search.engineAliases && typeof s.search.engineAliases === 'object' && !Array.isArray(s.search.engineAliases)) ? s.search.engineAliases : {};
  const aliasesOut = {};
  for (const k of Object.keys(aliasesIn).slice(0, 60)) { if (typeof aliasesIn[k] === 'string' && aliasesIn[k].trim()) aliasesOut[String(k).slice(0, 60)] = aliasesIn[k].trim().slice(0, 80); }
  s.search.engineAliases = aliasesOut;
  s.search.engineHotkeys = s.search.engineHotkeys !== false;
  if (!Array.isArray(s.pinnedQuickLinks)) s.pinnedQuickLinks = [];
  s.pinnedQuickLinks = s.pinnedQuickLinks.filter((q) => q && typeof q.url === 'string').slice(0, 40).map((q) => {
    const item = { url: q.url };
    if (typeof q.title === 'string') item.title = q.title.slice(0, 200);
    if (typeof q.icon === 'string' && q.icon.length < 300000 && /^(data:image\/(png|jpeg|webp|gif|bmp);|https?:\/\/)/i.test(q.icon)) item.icon = q.icon;
    return item;
  });
  if (!Array.isArray(s.hiddenQuickLinks)) s.hiddenQuickLinks = [];
  s.hiddenQuickLinks = Array.from(new Set(s.hiddenQuickLinks.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)))).slice(0, 200);
  if (typeof s.zoomPerSite !== 'object' || s.zoomPerSite === null || Array.isArray(s.zoomPerSite)) s.zoomPerSite = {};
  if (typeof s.downloads.folder !== 'string') s.downloads.folder = '';
  const vSaveIn = (s.videoSave && typeof s.videoSave === 'object' && !Array.isArray(s.videoSave)) ? s.videoSave : {};
  s.videoSave = { folder: typeof vSaveIn.folder === 'string' ? vSaveIn.folder.trim().slice(0, 500) : '' };
  if (!['qsdec', 'quiet', 'minimal', 'nsv'].includes(s.sound.scheme)) s.sound.scheme = 'qsdec';
  s.sound.volume = clampInt(s.sound.volume, 0, 100, 45);
  s.sound.enabled = s.sound.enabled === true;
  s.sound.nsv = !!s.nsv.enabled && s.sound.nsv !== false;
  if (![0, 5, 10, 15, 30, 60].includes(Number(s.energy.sleepAfterMin))) s.energy.sleepAfterMin = 10;
  else s.energy.sleepAfterMin = Number(s.energy.sleepAfterMin);
  s.energy.enabled = s.energy.enabled === true;
  s.energy.pauseVideoInBackground = s.energy.pauseVideoInBackground !== false;
  const a = s.accessibility;
  if (!['off', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'].includes(a.colorBlind)) a.colorBlind = 'off';
  a.uiScale = [100, 110, 125].includes(Number(a.uiScale)) ? Number(a.uiScale) : 100;
  for (const k of ['dyslexia', 'dyslexiaWeb', 'colorBlindWeb', 'contrast', 'keyboardNav', 'panelEnabled']) a[k] = a[k] === true;
  for (const k of ['closeTabs', 'clearHistory', 'clearCookies', 'clearClipboard']) s.panic[k] = s.panic[k] !== false;
  s.privacy.antiFingerprint = s.privacy.antiFingerprint === true;
  for (const k of ['securityAudit', 'searchCompare', 'qr', 'citations', 'panic']) s.modules[k] = s.modules[k] === true;
  s.adblock.customFilters = typeof s.adblock.customFilters === 'string' ? s.adblock.customFilters.slice(0, 20000) : '';
  s.workspaces = { enabled: !!(s.workspaces && s.workspaces.enabled === true) };
  s.passwords = { enabled: !!(s.passwords && s.passwords.enabled === true) };
  s.media = { miniPlayer: !!(s.media && s.media.miniPlayer === true) };
  s.weather = { city: s.weather && typeof s.weather.city === 'string' ? s.weather.city.slice(0, 80) : 'Москва' };
  if (!s.weather.city.trim()) s.weather.city = 'Москва';
  s.cloud = { folder: s.cloud && typeof s.cloud.folder === 'string' ? s.cloud.folder : '' };
  const exPaths = Array.isArray(s.extensions && s.extensions.paths) ? s.extensions.paths : [];
  s.extensions = { paths: Array.from(new Set(exPaths.filter((p) => typeof p === 'string' && p.trim()).map((p) => p.trim()))).slice(0, 50) };
  const la = (s.localai && typeof s.localai === 'object') ? s.localai : {};
  s.localai = {
    endpoint: typeof la.endpoint === 'string' && la.endpoint.trim() ? la.endpoint.trim().slice(0, 300) : 'http://127.0.0.1:11434',
    model: typeof la.model === 'string' ? la.model.slice(0, 120) : '',
    allowRemote: la.allowRemote === true,
    binaryPath: typeof la.binaryPath === 'string' ? la.binaryPath.slice(0, 500) : '',
  };
  s.updates = { auto: !!(s.updates && s.updates.auto === true), feedUrl: DEFAULT_UPDATE_FEED, postponedVersion: s.updates && typeof s.updates.postponedVersion === 'string' ? s.updates.postponedVersion.slice(0, 40) : '' };
  s.networkConsentVersion = typeof s.networkConsentVersion === 'string' ? s.networkConsentVersion : '1.5.0';
  s.backups = { auto: !s.backups || s.backups.auto !== false };
  s.privacy.warnSearchSend = s.privacy.warnSearchSend === true;
  s.privacy.clearAiOnExit = s.privacy.clearAiOnExit === true;
  s.privacy.blockTrackers = s.privacy.blockTrackers === true;
  s.welcome = { noticeDismissed: !!(s.welcome && s.welcome.noticeDismissed === true) };
  s.ai = { persistHistory: !!(s.ai && s.ai.persistHistory === true) };
  for (const hk of Object.keys(DEFAULT_HOTKEYS)) {
    if (!s.hotkeys[hk] || typeof s.hotkeys[hk] !== 'object') s.hotkeys[hk] = clone(DEFAULT_HOTKEYS[hk]);
    s.hotkeys[hk].enabled = s.hotkeys[hk].enabled !== false;
    if (typeof s.hotkeys[hk].accel !== 'string') s.hotkeys[hk].accel = DEFAULT_HOTKEYS[hk].accel;
  }
  s.startPage.showWeather = !!(s.startPage && s.startPage.showWeather === true);
  s.ui = { bottomToolbar: !!(s.ui && s.ui.bottomToolbar === true) };
  const lim = (s.tabLimits && typeof s.tabLimits === 'object') ? s.tabLimits : {};
  s.tabLimits = { enabled: lim.enabled === true, cpuPct: clampInt(lim.cpuPct, 10, 100, 70), ramMb: clampInt(lim.ramMb, 100, 8192, 700) };
  s.textOnlySites = Array.isArray(s.textOnlySites) ? Array.from(new Set(s.textOnlySites.filter((h) => typeof h === 'string' && h))).slice(0, 200) : [];
  s.textOnlyFont = ['serif', 'sans', 'dyslexic'].includes(s.textOnlyFont) ? s.textOnlyFont : 'serif';
  s.textOnlyLineHeight = Math.min(2.4, Math.max(1.3, Number(s.textOnlyLineHeight) || 1.7));
  s.privacy.clipboardClearSec = [0, 15, 30, 60].includes(Number(s.privacy.clipboardClearSec)) ? Number(s.privacy.clipboardClearSec) : 0;
  s.privacy.clipboardClearOnTab = s.privacy.clipboardClearOnTab === true;
  const cei = (s.privacy.clearOnExitItems && typeof s.privacy.clearOnExitItems === 'object') ? s.privacy.clearOnExitItems : {};
  s.privacy.clearOnExitItems = { history: cei.history !== false, cookies: cei.cookies !== false, cache: cei.cache !== false, downloads: cei.downloads === true, clipboard: cei.clipboard !== false };
  const apa = (s.privacy.aiPageAccess && typeof s.privacy.aiPageAccess === 'object') ? s.privacy.aiPageAccess : {};
  const apaOut = {};
  for (const k of Object.keys(apa).slice(0, 200)) { if (apa[k] === 'site' || apa[k] === 'always') apaOut[String(k).slice(0, 200)] = apa[k]; }
  s.privacy.aiPageAccess = apaOut;
  if (!['saver', 'balanced', 'performance'].includes(s.energy.profile)) s.energy.profile = 'balanced';
  const accT = s.accessibility;
  accT.ttsUi = accT.ttsUi === true;
  accT.ttsRate = Math.min(2, Math.max(0.5, Number(accT.ttsRate) || 1));
  accT.ttsVoice = typeof accT.ttsVoice === 'string' ? accT.ttsVoice.slice(0, 120) : '';
  // --- QSDEC 1.0.0 settings (isolated in s.v10) ---
  const rv = (s.v10 && typeof s.v10 === 'object' && !Array.isArray(s.v10)) ? s.v10 : {};
  const rvObj = (k) => (rv[k] && typeof rv[k] === 'object' && !Array.isArray(rv[k])) ? rv[k] : {};
  const v10 = {};
  v10.tabs = { hoverPreview: rvObj('tabs').hoverPreview !== false, highlightHeavy: rvObj('tabs').highlightHeavy !== false };
  v10.sidebar = { animate: rvObj('sidebar').animate !== false, search: rvObj('sidebar').search !== false, compact: rvObj('sidebar').compact === true };
  const nsvV = rvObj('nsv');
  v10.nsv = { smooth: nsvV.smooth !== false, wallpaper: (typeof nsvV.wallpaper === 'string' && /^data:image\/(png|jpeg|webp|gif|bmp);base64,/i.test(nsvV.wallpaper) && nsvV.wallpaper.length <= 4200000) ? nsvV.wallpaper : '' };
  v10.weather = { days: clampInt(rvObj('weather').days, 1, 7, 3) };
  v10.omnibox = { historyInSuggest: rvObj('omnibox').historyInSuggest !== false, highlight: rvObj('omnibox').highlight !== false };
  const rvp = rvObj('privacy');
  const permsIn = (rvp.permissions && typeof rvp.permissions === 'object' && !Array.isArray(rvp.permissions)) ? rvp.permissions : {};
  const permsOut = {};
  for (const origin of Object.keys(permsIn).slice(0, 200)) {
    const m = permsIn[origin]; if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
    const o = {};
    for (const p of Object.keys(m).slice(0, 30)) { if (typeof m[p] === 'boolean') o[String(p).slice(0, 40)] = m[p]; }
    if (Object.keys(o).length) permsOut[String(origin).slice(0, 200)] = o;
  }
  const logIn = Array.isArray(rvp.permLog) ? rvp.permLog : [];
  v10.privacy = {
    fpProfile: ['off', 'standard', 'strict'].includes(rvp.fpProfile) ? rvp.fpProfile : ((s.privacy && s.privacy.antiFingerprint) ? 'standard' : 'off'),
    permissions: permsOut,
    permLog: logIn.slice(-100).map((x) => (x && typeof x === 'object') ? ({
      origin: String(x.origin || '').slice(0, 200), permission: String(x.permission || '').slice(0, 40),
      allowed: x.allowed === true, ts: Number(x.ts) || Date.now(),
    }) : null).filter(Boolean),
  };
  const rva = rvObj('adblock');
  const logA = Array.isArray(rva.log) ? rva.log.slice(-150).map((x) => (x && typeof x === 'object') ? ({
    url: String(x.url || '').slice(0, 1200), host: String(x.host || '').slice(0, 200), type: String(x.type || '').slice(0, 40), ts: Number(x.ts) || Date.now(), wcId: Number(x.wcId) || 0,
  }) : null).filter(Boolean) : [];
  v10.adblock = { counter: rva.counter !== false, log: rva.log !== false ? logA : [] };
  v10.ai = { memory: rvObj('ai').memory !== false };
  const hkS = rvObj('scripts').hotkeys; const hkSOut = {};
  if (hkS && typeof hkS === 'object' && !Array.isArray(hkS)) for (const k of Object.keys(hkS).slice(0, 100)) { if (typeof hkS[k] === 'string' && hkS[k].length <= 40) hkSOut[String(k).slice(0, 80)] = hkS[k]; }
  v10.scripts = { hotkeys: hkSOut };
  const rve = rvObj('energy');
  v10.energy = {
    autoPower: rve.autoPower !== false,
    allowlist: Array.isArray(rve.allowlist) ? Array.from(new Set(rve.allowlist.filter((h) => typeof h === 'string' && h.trim()).map((h) => h.trim().toLowerCase().slice(0, 200)))).slice(0, 300) : [],
    stats: { suspended: clampInt(rve.stats && rve.stats.suspended, 0, 1000000, 0), sessions: clampInt(rve.stats && rve.stats.sessions, 0, 1000000, 0) },
  };
  v10.bookmarks = { tree: rvObj('bookmarks').tree === true };
  const rvd = rvObj('downloads');
  v10.downloads = { speedLimitKB: clampInt(rvd.speedLimitKB, 0, 1048576, 0), defender: rvd.defender !== false, filter: ['all', 'active', 'done'].includes(rvd.filter) ? rvd.filter : 'all', vtEnabled: rvd.vtEnabled === true, hasVtApiKey: rvd.hasVtApiKey === true };
  const rvf = rvObj('perf');
  v10.perf = { autoSleepMin: clampInt(rvf.autoSleepMin, 0, 240, 0), fastStart: rvf.fastStart === true, lowMemory: rvf.lowMemory !== false, adaptiveMemory: rvf.adaptiveMemory !== false };
  const rvu = rvObj('updates');
  v10.updates = { backupBefore: rvu.backupBefore !== false, seenVersion: typeof rvu.seenVersion === 'string' ? rvu.seenVersion.slice(0, 40) : '' };
  v10.profiles = { encryptOnSync: rvObj('profiles').encryptOnSync === true };
  v10.passwords = { autoLockMin: clampInt(rvObj('passwords').autoLockMin, 0, 120, 5) };
  const rvAcc = rvObj('accessibility');
  v10.accessibility = {
    readerFont: clampInt(rvAcc.readerFont, 14, 30, 18), readerWidth: clampInt(rvAcc.readerWidth, 520, 1100, 760),
    readerTheme: ['dark', 'sepia', 'light'].includes(rvAcc.readerTheme) ? rvAcc.readerTheme : 'dark',
    ttsClick: rvAcc.ttsClick !== false, readerSpeak: rvAcc.readerSpeak === true,
  };
  v10.notes = { lastExport: typeof rvObj('notes').lastExport === 'string' ? rvObj('notes').lastExport.slice(0, 80) : '' };
  v10.hotkeysV10 = rv.hotkeysV10 === true;
  s.v10 = v10;
  // One-time migration: tab switching on Alt+1..9, quick links on Ctrl+Shift+1..9
  if (!s.v10.hotkeysV10) {
    for (let i = 1; i <= 9; i++) {
      const th = s.hotkeys && s.hotkeys['tab' + i];
      if (th && th.accel === 'Ctrl+' + i) th.accel = 'Alt+' + i;
      const qh = s.hotkeys && s.hotkeys['quickLink' + i];
      if (qh && qh.accel === 'Alt+' + i) qh.accel = 'Ctrl+Shift+' + i;
    }
    s.v10.hotkeysV10 = true;
  }
  // --- QSDEC 1.1.0 settings (isolated in s.v11) ---
  const r11 = (s.v11 && typeof s.v11 === 'object' && !Array.isArray(s.v11)) ? s.v11 : {};
  const o11 = (v, k) => (v && v[k] && typeof v[k] === 'object' && !Array.isArray(v[k])) ? v[k] : {};
  const hexColor = (x) => (typeof x === 'string' && /^#[0-9a-fA-F]{6}$/.test(x)) ? x : '';
  const uiIn = o11(r11, 'ui'); const tbIn = o11(uiIn, 'toolbar'); const thIn = o11(uiIn, 'theme');
  const v11 = {};
  v11.ui = {
    panelMode: uiIn.panelMode === 'compact' ? 'compact' : 'full',
    animations: uiIn.animations !== false,
    zen: uiIn.zen === true,
    theme: { accent: hexColor(thIn.accent), accent2: hexColor(thIn.accent2) },
    sidebarBg: (typeof uiIn.sidebarBg === 'string' && /^data:image\/(png|jpeg|webp|gif|bmp);base64,/i.test(uiIn.sidebarBg) && uiIn.sidebarBg.length <= 4200000) ? uiIn.sidebarBg : '',
    toolbar: { adblock: tbIn.adblock !== false, downloads: tbIn.downloads !== false, private: tbIn.private !== false, photo: tbIn.photo !== false, sidebar: tbIn.sidebar !== false },
  };
  const seIn = o11(r11, 'search');
  v11.search = { unified: seIn.unified !== false, operators: seIn.operators !== false, offline: seIn.offline !== false, converter: seIn.converter !== false };
  const prIn = o11(r11, 'privacy'); const acIn = o11(prIn, 'autoClear'); const acIt = o11(acIn, 'items');
  v11.privacy = {
    stripUtm: prIn.stripUtm !== false, bannerBlock: prIn.bannerBlock !== false,
    popupPolicy: ['allow', 'allowlist', 'blockAll'].includes(prIn.popupPolicy) ? prIn.popupPolicy : 'allow',
    popupAllow: Array.isArray(prIn.popupAllow) ? Array.from(new Set(prIn.popupAllow.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().toLowerCase().slice(0, 200)))).slice(0, 200) : [],
    autoClear: { enabled: acIn.enabled === true, days: clampInt(acIn.days, 1, 365, 7), lastRun: Number(acIn.lastRun) || 0, items: { history: acIt.history !== false, downloads: acIt.downloads === true, cookies: acIt.cookies !== false, cache: acIt.cache !== false } },
    encryptNotes: prIn.encryptNotes === true,
    profilePinHash: (typeof prIn.profilePinHash === 'string' && /^[0-9a-f]{64}$/i.test(prIn.profilePinHash)) ? prIn.profilePinHash : '',
  };
  v11.containers = Array.isArray(r11.containers) ? r11.containers.slice(0, 50).map((x) => (x && typeof x === 'object' && x.id) ? ({ id: String(x.id).slice(0, 40), name: String(x.name || 'Контейнер').slice(0, 60), color: hexColor(x.color) || '#8b5cf6' }) : null).filter(Boolean) : [];
  const noIn = o11(r11, 'notes');
  v11.notes = { collections: Array.isArray(noIn.collections) ? noIn.collections.slice(0, 50).map((x) => (x && typeof x === 'object') ? ({ id: String(x.id || '').slice(0, 40), name: String(x.name || '').slice(0, 80), query: String(x.query || '').slice(0, 200) }) : null).filter((x) => x && x.id && x.name) : [] };
  const aiIn = o11(r11, 'ai');
  v11.ai = { ffmpegPath: String(aiIn.ffmpegPath || '').slice(0, 500), whisperPath: String(aiIn.whisperPath || '').slice(0, 500), whisperModel: String(aiIn.whisperModel || '').slice(0, 500) };
  const meIn = o11(r11, 'media');
  v11.media = { speed: [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].includes(Number(meIn.speed)) ? Number(meIn.speed) : 1 };
  const peIn = o11(r11, 'perf');
  v11.perf = { dataSaver: peIn.dataSaver === true, prefetch: peIn.prefetch === true, memoryLimitMb: clampInt(peIn.memoryLimitMb, 0, 16384, 0) };
  const pfIn = o11(r11, 'profiles');
  v11.profiles = { schedule: Array.isArray(pfIn.schedule) ? pfIn.schedule.slice(0, 20).map((x) => { if (!x || typeof x !== 'object') return null; const from = String(x.from || '').slice(0, 5); const to = String(x.to || '').slice(0, 5); if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(to)) return null; return { from, to, profileDir: String(x.profileDir || '').slice(0, 500), name: String(x.name || '').slice(0, 100) }; }).filter((x) => x && x.profileDir) : [] };
  const neIn = o11(r11, 'network');
  v11.network = { doh: ['off', 'cloudflare', 'quad9', 'adguard', 'google', 'custom'].includes(neIn.doh) ? neIn.doh : 'off', custom: String(neIn.custom || '').slice(0, 300) };
  const auIn = o11(r11, 'automation');
  const cleanUrl = (u) => { const x = String(u || '').trim(); return /^https?:\/\//i.test(x) ? x.slice(0, 1000) : ''; };
  v11.automation = {
    quickCommands: Array.isArray(auIn.quickCommands) ? auIn.quickCommands.slice(0, 50).map((x) => (x && typeof x === 'object' && x.trigger && x.template) ? ({ trigger: String(x.trigger).trim().toLowerCase().slice(0, 30), template: String(x.template).slice(0, 500) }) : null).filter(Boolean) : [],
    schedules: Array.isArray(auIn.schedules) ? auIn.schedules.slice(0, 50).map((x) => { if (!x || typeof x !== 'object') return null; const time = String(x.time || '').slice(0, 5); if (!/^\d{2}:\d{2}$/.test(time)) return null; return { id: String(x.id || '').slice(0, 40) || ('s' + Math.random().toString(36).slice(2, 8)), time, action: ['open-url', 'clear-history', 'clear-cache'].includes(x.action) ? x.action : 'open-url', arg: String(x.arg || '').slice(0, 1000), enabled: x.enabled !== false, lastRun: String(x.lastRun || '').slice(0, 10) }; }).filter(Boolean) : [],
    watches: Array.isArray(auIn.watches) ? auIn.watches.slice(0, 50).map((x) => { const url = x && cleanUrl(x.url); if (!url) return null; return { id: String(x.id || '').slice(0, 40) || ('w' + Math.random().toString(36).slice(2, 8)), url, title: String((x && x.title) || '').slice(0, 200), hash: String((x && x.hash) || '').slice(0, 80), lastCheck: Number(x && x.lastCheck) || 0, changedAt: Number(x && x.changedAt) || 0, enabled: !x || x.enabled !== false }; }).filter(Boolean) : [],
  };
  const srIn = r11.siteRules;
  v11.siteRules = Array.isArray(srIn) ? srIn.slice(0, 100).map((x) => { if (!x || typeof x !== 'object') return null; const pattern = String(x.pattern || '').trim().toLowerCase().slice(0, 200); if (!pattern) return null; return { pattern, banner: x.banner !== false, dark: x.dark === true, popups: x.popups !== false, speed: [0.5, 0.75, 1, 1.25, 1.5, 2].includes(Number(x.speed)) ? Number(x.speed) : 1 }; }).filter(Boolean) : [];
  const hlIn = o11(r11, 'highlights'); const hlOut = {};
  for (const u of Object.keys(hlIn).slice(0, 300)) { const arr = Array.isArray(hlIn[u]) ? hlIn[u].slice(0, 100).map((x) => (x && typeof x === 'object' && x.text) ? ({ id: String(x.id || '').slice(0, 40), text: String(x.text).slice(0, 2000), ts: Number(x.ts) || Date.now() }) : null).filter(Boolean) : []; if (arr.length) hlOut[String(u).slice(0, 1000)] = arr; }
  v11.highlights = hlOut;
  v11.whatsNewSeen = String(r11.whatsNewSeen || '').slice(0, 20);
  s.v11 = v11;
  // --- QSDEC 1.2.0 settings (isolated in s.v12) ---
  const r12 = (s.v12 && typeof s.v12 === 'object' && !Array.isArray(s.v12)) ? s.v12 : {};
  const o12 = (v, k) => (v && v[k] && typeof v[k] === 'object' && !Array.isArray(v[k])) ? v[k] : {};
  const v12 = {};
  const WIDGETS = ['clock', 'greeting', 'search', 'widgets', 'links', 'weather', 'footer'];
  const wIn = o12(r12, 'start').widgets; const wOut = []; const wSeen = new Set();
  if (Array.isArray(wIn)) for (const x of wIn) { const id = x && typeof x === 'object' ? String(x.id || '') : ''; if (!WIDGETS.includes(id) || wSeen.has(id)) continue; wSeen.add(id); wOut.push({ id, visible: x.visible !== false }); }
  for (const id of WIDGETS) if (!wSeen.has(id)) wOut.push({ id, visible: true });
  v12.start = { widgets: wOut.slice(0, 10) };
  const tb12 = o12(r12, 'tabs');
  v12.tabs = { textSearch: tb12.textSearch !== false, autoGroup: tb12.autoGroup === true };
  const p12 = o12(r12, 'privacy'); const ad12 = o12(p12, 'autofillData'); const sb12 = o12(p12, 'siteBlock');
  const cleanSite = (x) => String(x || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '').replace(/\.$/, '').slice(0, 200);
  v12.privacy = {
    autofill: p12.autofill === true,
    autofillData: {
      name: String(ad12.name || '').slice(0, 120), phone: String(ad12.phone || '').slice(0, 40), email: String(ad12.email || '').slice(0, 120),
      address: String(ad12.address || '').slice(0, 220), city: String(ad12.city || '').slice(0, 80), zip: String(ad12.zip || '').slice(0, 20),
    },
    totp: { enabled: o12(p12, 'totp').enabled === true },
    phishing: p12.phishing !== false,
    siteBlock: {
      enabled: sb12.enabled === true,
      pinHash: (typeof sb12.pinHash === 'string' && /^[0-9a-f]{64}$/i.test(sb12.pinHash)) ? sb12.pinHash : '',
      sites: Array.isArray(sb12.sites) ? Array.from(new Set(sb12.sites.map(cleanSite).filter((x) => x && x.includes('.')))).slice(0, 200) : [],
      from: /^\d{2}:\d{2}$/.test(String(sb12.from || '')) ? String(sb12.from) : '',
      to: /^\d{2}:\d{2}$/.test(String(sb12.to || '')) ? String(sb12.to) : '',
    },
  };
  const wk = o12(r12, 'work'); const cal = o12(wk, 'calendar'); const kb = o12(wk, 'kanban');
  const cleanUrl12 = (u) => { const x = String(u || '').trim(); return /^https?:\/\//i.test(x) ? x.slice(0, 1200) : ''; };
  const eventsOut = (Array.isArray(cal.events) ? cal.events : []).slice(0, 800).map((x) => {
    if (!x || typeof x !== 'object') return null; const date = String(x.date || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const time = /^\d{2}:\d{2}$/.test(String(x.time || '')) ? String(x.time) : '';
    return { id: String(x.id || '').slice(0, 40) || ('e' + Math.random().toString(36).slice(2, 8)), title: String(x.title || 'Событие').slice(0, 180), date, time, note: String(x.note || '').slice(0, 600) };
  }).filter(Boolean);
  const icsOut = (Array.isArray(cal.ics) ? cal.ics : []).slice(0, 30).map((x) => { const url = x && cleanUrl12(x.url); if (!url) return null; return { id: String((x && x.id) || '').slice(0, 40) || ('i' + Math.random().toString(36).slice(2, 8)), name: String((x && x.name) || url).slice(0, 80), url }; }).filter(Boolean);
  const defaultCols = [{ id: 'todo', title: 'Надо', cards: [] }, { id: 'doing', title: 'В работе', cards: [] }, { id: 'done', title: 'Готово', cards: [] }];
  let colsOut = (Array.isArray(kb.columns) ? kb.columns : []).slice(0, 6).map((c) => {
    if (!c || typeof c !== 'object') return null; const id = String(c.id || '').slice(0, 40); if (!id) return null;
    const cards = (Array.isArray(c.cards) ? c.cards : []).slice(0, 400).map((k) => (k && typeof k === 'object' && String(k.text || '').trim()) ? ({ id: String(k.id || '').slice(0, 40) || ('k' + Math.random().toString(36).slice(2, 8)), text: String(k.text).slice(0, 500) }) : null).filter(Boolean);
    return { id, title: String(c.title || id).slice(0, 60), cards };
  }).filter(Boolean);
  if (!colsOut.length) colsOut = defaultCols;
  v12.work = { calendar: { enabled: cal.enabled !== false, events: eventsOut, ics: icsOut }, kanban: { enabled: kb.enabled !== false, columns: colsOut } };
  const md = o12(r12, 'media'); const pod = o12(md, 'podcasts'); const rad = o12(md, 'radio'); const lib = o12(md, 'library'); const wl = o12(md, 'wishlist'); const bk = o12(md, 'books');
  const feedsOut = (Array.isArray(pod.feeds) ? pod.feeds : []).slice(0, 60).map((x) => { const url = x && cleanUrl12(x.url); if (!url) return null; return { id: String((x && x.id) || '').slice(0, 40) || ('f' + Math.random().toString(36).slice(2, 8)), name: String((x && x.name) || url).slice(0, 100), url }; }).filter(Boolean);
  const stationsOut = (Array.isArray(rad.stations) ? rad.stations : []).slice(0, 100).map((x) => { const url = x && cleanUrl12(x.url); if (!url) return null; return { id: String((x && x.id) || '').slice(0, 40) || ('s' + Math.random().toString(36).slice(2, 8)), name: String((x && x.name) || url).slice(0, 100), url }; }).filter(Boolean);
  const libOut = (Array.isArray(lib.items) ? lib.items : []).slice(0, 400).map((x) => { const url = x && cleanUrl12(x.url); if (!url) return null; return { id: String((x && x.id) || '').slice(0, 40) || ('l' + Math.random().toString(36).slice(2, 8)), title: String((x && x.title) || url).slice(0, 160), url, type: (x && x.type === 'video') ? 'video' : 'audio', addedAt: Number(x && x.addedAt) || Date.now() }; }).filter(Boolean);
  const wlOut = (Array.isArray(wl.items) ? wl.items : []).slice(0, 300).map((x) => {
    if (!x || typeof x !== 'object') return null; const url = cleanUrl12(x.url); const title = String(x.title || '').trim().slice(0, 200); if (!url && !title) return null;
    const hist = (Array.isArray(x.history) ? x.history : []).slice(-80).map((h) => { const pr = Number(h && h.price); return (Number.isFinite(pr) && pr > 0) ? { ts: Number(h.ts) || Date.now(), price: Math.round(pr * 100) / 100 } : null; }).filter(Boolean);
    const price = Number(x.price); return { id: String(x.id || '').slice(0, 40) || ('w' + Math.random().toString(36).slice(2, 8)), title: title || url, url: url || '', price: (Number.isFinite(price) && price > 0) ? Math.round(price * 100) / 100 : (hist.length ? hist[hist.length - 1].price : 0), currency: String(x.currency || 'RUB').slice(0, 8), note: String(x.note || '').slice(0, 300), history: hist };
  }).filter(Boolean);
  const booksOut = (Array.isArray(bk.books) ? bk.books : []).slice(0, 300).map((x) => (x && typeof x === 'object' && x.path) ? ({ id: String(x.id || '').slice(0, 40) || ('b' + Math.random().toString(36).slice(2, 8)), title: String(x.title || 'Книга').slice(0, 220), author: String(x.author || '').slice(0, 160), path: String(x.path).slice(0, 1000), addedAt: Number(x.addedAt) || Date.now() }) : null).filter(Boolean);
  const progIn = o12(bk, 'progress'); const progOut = {};
  for (const k of Object.keys(progIn).slice(0, 300)) { const p = progIn[k]; if (!p || typeof p !== 'object') continue; progOut[String(k).slice(0, 60)] = { chapter: clampInt(p.chapter, 0, 1000, 0), fontSize: clampInt(p.fontSize, 14, 34, 18), theme: ['dark', 'sepia', 'light'].includes(p.theme) ? p.theme : 'dark' }; }
  v12.media = {
    podcasts: { enabled: pod.enabled !== false, feeds: feedsOut }, radio: { enabled: rad.enabled !== false, stations: stationsOut },
    library: { enabled: lib.enabled !== false, items: libOut }, wishlist: { enabled: wl.enabled !== false, items: wlOut },
    books: { enabled: bk.enabled !== false, books: booksOut, progress: progOut },
  };
  s.v12 = v12;
  // --- QSDEC 1.3.0 settings (isolated in s.v13) ---
  const r13 = (s.v13 && typeof s.v13 === 'object' && !Array.isArray(s.v13)) ? s.v13 : {};
  const o13 = (v, k) => (v && v[k] && typeof v[k] === 'object' && !Array.isArray(v[k])) ? v[k] : {};
  const p13 = o13(r13, 'privacy');
  const fpEx = Array.isArray(p13.fpExceptions) ? p13.fpExceptions.map((x) => String(x || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\*\./, '').slice(0, 200)).filter((x) => x && x.includes('.')) : [];
  const u13 = o13(r13, 'updates');
  const autoInstallMigrated = u13.autoInstallMigrated === true;
  const autoInstall = autoInstallMigrated ? (u13.autoInstall === true) : false;
  const s13 = o13(r13, 'sync');
  const syncUrl = String(s13.url || '').trim();
  const hx13 = (v, fb = '') => (/^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fb);
  const clamp13 = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb; };
  const crop13 = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const f = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb; };
    let x = f(raw.x, 0, 1, 0), y = f(raw.y, 0, 1, 1, 0), w = f(raw.w, 0.02, 1, 1), h = f(raw.h, 0.02, 1, 1);
    if (x + w > 1) w = Math.max(0.02, 1 - x); if (y + h > 1) h = Math.max(0.02, 1 - y);
    const ratioOk = ['auto', 'window', '16:9', '16:10', '4:3', '1:1', '9:16', 'panel'];
    const r = Number(raw.ratioW) > 0 && Number(raw.ratioH) > 0 ? Math.max(0.05, Math.min(20, Number(raw.ratioW) / Number(raw.ratioH))) : 0;
    return {
      x: +x.toFixed(5), y: +y.toFixed(5), w: +w.toFixed(5), h: +h.toFixed(5),
      ratio: ratioOk.includes(raw.ratio) ? raw.ratio : 'auto',
      imgW: clamp13(raw.imgW, 0, 30000, 0), imgH: clamp13(raw.imgH, 0, 30000, 0),
    };
  };
  const bg13 = (raw, isMain) => {
    const o = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    let mode = ['theme', 'solid', 'gradient', 'image'].includes(o.mode) ? o.mode : 'theme';
    const img = typeof o.image === 'string' && o.image.length <= 4200000 && /^data:image\/(png|jpeg|webp|gif|bmp);base64,/i.test(o.image) ? o.image : '';
    if (mode === 'image' && !img) mode = 'theme';
    const out = { mode, color: hx13(o.color, isMain ? '#0f0d1a' : '#171428'), c1: hx13(o.c1, isMain ? '#0f0d1a' : '#171428'), c2: hx13(o.c2, '#1e1b4b'), image: img, dim: clamp13(o.dim, 0, 90, 0), opacity: clamp13(o.opacity, 30, 100, 100), blur: clamp13(o.blur, 0, 20, 0), crop: img ? crop13(o.crop) : null };
    if (isMain) { out.pos = ['center', 'top', 'bottom', 'left', 'right'].includes(o.pos) ? o.pos : 'center'; out.fit = o.fit === 'contain' ? 'contain' : 'cover'; }
    return out;
  };
  const a13raw = o13(r13, 'appearance');
  const appearance13 = {
    accent: hx13(a13raw.accent), accent2: hx13(a13raw.accent2), bg: hx13(a13raw.bg), surface: hx13(a13raw.surface), text: hx13(a13raw.text), border: hx13(a13raw.border),
    mainBg: bg13(a13raw.mainBg, true), sideBg: bg13(a13raw.sideBg, false),
    density: ['compact', 'normal', 'spacious'].includes(a13raw.density) ? a13raw.density : 'normal',
    radius: clamp13(a13raw.radius, 0, 24, 0),
    shadows: a13raw.shadows !== false, animations: a13raw.animations !== false,
    fontFamily: ['', 'Segoe UI', 'Arial', 'Verdana', 'Georgia', 'Consolas'].includes(a13raw.fontFamily) ? a13raw.fontFamily : '',
    tabStyle: ['rounded', 'square', 'minimal'].includes(a13raw.tabStyle) ? a13raw.tabStyle : 'rounded',
  };
  const l13raw = o13(r13, 'layout');
  const tbIds13 = ['btn-back', 'btn-forward', 'btn-reload', 'btn-home', 'btn-photo-search', 'btn-adblock', 'btn-downloads', 'btn-private', 'btn-sidebar', 'btn-menu'];
  const leftDef13 = ['btn-back', 'btn-forward', 'btn-reload', 'btn-home'];
  const rightDef13 = ['btn-photo-search', 'btn-adblock', 'btn-downloads', 'btn-private', 'btn-sidebar', 'btn-menu'];
  const cleanOrder13 = (arr, def) => { const a = Array.isArray(arr) ? arr.filter((x) => tbIds13.includes(x)) : []; const out = Array.from(new Set(a)); for (const x of def) if (!out.includes(x)) out.push(x); return out; };
  const layout13 = {
    toolbarLeft: cleanOrder13(l13raw.toolbarLeft, leftDef13),
    toolbarRight: cleanOrder13(l13raw.toolbarRight, rightDef13),
    hidden: Array.isArray(l13raw.hidden) ? Array.from(new Set(l13raw.hidden.filter((x) => tbIds13.includes(x)))) : [],
    addressMax: clamp13(l13raw.addressMax, 0, 1600, 0),
    addressAlign: ['left', 'center', 'right'].includes(l13raw.addressAlign) ? l13raw.addressAlign : 'left',
  };
  const homeIds13 = ['clock', 'greeting', 'search', 'widgets', 'links'];
  const homeDefOrder = homeIds13.slice();
  const homeRaw13 = (r13.homeLayout && typeof r13.homeLayout === 'object' && !Array.isArray(r13.homeLayout)) ? r13.homeLayout : null;
  let homeOrderSrc = homeRaw13 && Array.isArray(homeRaw13.order) ? homeRaw13.order : null;
  let homeHiddenSrc = homeRaw13 && Array.isArray(homeRaw13.hidden) ? homeRaw13.hidden : [];
  let weatherCornerSrc = homeRaw13 ? homeRaw13.weatherCorner : undefined;
  let footerCornerSrc = homeRaw13 ? homeRaw13.footerCorner : undefined;
  // Однократная миграция старого конструктора стартовой v12, если новых настроек ещё нет.
  if (!homeRaw13 && s.v12 && s.v12.start && Array.isArray(s.v12.start.widgets)) {
    const old = s.v12.start.widgets.filter((w) => w && w.id);
    const oldIds = old.map((w) => w.id);
    const migratedOrder = oldIds.filter((id) => homeIds13.includes(id));
    if (migratedOrder.length) homeOrderSrc = migratedOrder;
    homeHiddenSrc = old.filter((w) => homeIds13.includes(w.id) && w.visible === false).map((w) => w.id);
    const ow = old.find((w) => w.id === 'weather'); if (ow && ow.visible === false) weatherCornerSrc = 'hidden';
    const of = old.find((w) => w.id === 'footer'); if (of && of.visible === false) footerCornerSrc = 'hidden';
  }
  const homeOrderClean = (() => {
    const base = Array.isArray(homeOrderSrc) ? homeOrderSrc.filter((x) => homeIds13.includes(x)) : [];
    const uniq = Array.from(new Set(base));
    for (const id of homeDefOrder) if (!uniq.includes(id)) uniq.push(id);
    return uniq;
  })();
  const cornerOk13 = (v, fb) => ['tr', 'tl', 'br', 'bl', 'hidden'].includes(v) ? v : fb;
  const homeLayout13 = {
    order: homeOrderClean,
    hidden: Array.from(new Set((Array.isArray(homeHiddenSrc) ? homeHiddenSrc : []).filter((x) => homeIds13.includes(x)))),
    align: homeRaw13 && ['left', 'center', 'right'].includes(homeRaw13.align) ? homeRaw13.align : 'center',
    topOffset: homeRaw13 ? clamp13(homeRaw13.topOffset, 0, 200, 0) : 0,
    blockGap: homeRaw13 ? clamp13(homeRaw13.blockGap, 0, 48, 10) : 10,
    searchWidth: homeRaw13 ? clamp13(homeRaw13.searchWidth, 320, 900, 660) : 660,
    weatherCorner: cornerOk13(weatherCornerSrc, 'tr'),
    footerCorner: cornerOk13(footerCornerSrc, 'br'),
  };
  s.v13 = {
    privacy: { fpExceptions: Array.from(new Set(fpEx)).slice(0, 200) },
    updates: { autoInstall, autoInstallMigrated: true, seenVersion: String(u13.seenVersion || '').slice(0, 40) },
    sync: {
      enabled: s13.enabled === true,
      url: /^https?:\/\//i.test(syncUrl) ? syncUrl.slice(0, 1000) : '',
      username: String(s13.username || '').slice(0, 200),
      remoteDir: String(s13.remoteDir || 'QSDECSync').replace(/^\/+|\/+$/g, '').slice(0, 200) || 'QSDECSync',
      intervalMin: clampInt(s13.intervalMin, 5, 1440, 15),
      auto: s13.auto === true,
      lastSync: Number(s13.lastSync) || 0,
    },
    ollama: { lastModel: String(o13(r13, 'ollama').lastModel || '').slice(0, 120) },
    appearance: appearance13,
    layout: layout13,
    homeLayout: homeLayout13,
    deviceId: /^[a-z0-9]{8,40}$/i.test(String(r13.deviceId || '')) ? String(r13.deviceId) : '',
  };
  return s;
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stripTags(s) {
  return decodeEntities(String(s || '').replace(/<[^>]*>/g, '')).trim();
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeBookmarkFolder(folder) {
  const raw = String(folder == null ? 'other' : folder).trim().replace(/\\/g, '/');
  if (!raw || raw === 'other') return 'other';
  if (raw === 'bar') return 'bar';
  const parts = raw.split('/').map((p) => p.trim()).filter(Boolean).slice(0, 6);
  if (!parts.length) return 'other';
  if (parts[0] === 'bar') return 'bar';
  const rest = parts[0] === 'other' ? parts.slice(1) : parts;
  if (!rest.length) return 'other';
  return 'other/' + rest.map((p) => p.slice(0, 60)).join('/');
}

function normTags(tags) {
  let arr = [];
  if (Array.isArray(tags)) arr = tags;
  else if (typeof tags === 'string') arr = tags.split(/[,;]/);
  const out = [];
  for (const raw of arr) {
    const tg = String(raw == null ? '' : raw).trim().replace(/^#/, '').toLowerCase().slice(0, 24);
    if (tg && !out.includes(tg)) out.push(tg);
    if (out.length >= 12) break;
  }
  return out;
}

function parseBookmarksHtml(html) {
  const items = [];
  const tokenRe = /<DL[^>]*>|<\/DL>|<H3[^>]*>([\s\S]*?)<\/H3>|<A\s+[^>]*?HREF\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/A>/gi;
  const stack = [];
  let pendingName = null;
  let m;
  while ((m = tokenRe.exec(String(html || ''))) !== null) {
    const tok = m[0];
    if (/^<DL/i.test(tok)) {
      stack.push(pendingName);
      pendingName = null;
    } else if (/^<\/DL/i.test(tok)) {
      stack.pop();
    } else if (/^<H3/i.test(tok)) {
      pendingName = stripTags(m[1]);
    } else if (/^<A/i.test(tok)) {
      let url = decodeEntities(m[2]).trim();
      if (!url || /^(javascript|place|data|chrome|edge|about):/i.test(url)) continue;
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(url)) continue;
      const title = stripTags(m[3]) || url;
      const inBar = stack.some((n) => n && /(bookmarks bar|bookmarks toolbar|панель закладок|панель инструментов|bookmarks_bar)/i.test(n));
      items.push({ url, title, folder: inBar ? 'bar' : 'other' });
    }
  }
  return items;
}

function buildBookmarksHtml(bookmarks) {
  const row = (b) =>
    `        <DT><A HREF="${escapeHtml(b.url)}" ADD_DATE="${Math.floor((b.createdAt || Date.now()) / 1000)}">${escapeHtml(b.title || b.url)}</A>`;
  const bar = bookmarks.filter((b) => b.folder === 'bar').map(row).join('\n');
  const other = bookmarks.filter((b) => b.folder !== 'bar').map(row).join('\n');
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3>Bookmarks bar</H3>
    <DL><p>
${bar}
    </DL><p>
    <DT><H3>Other bookmarks</H3>
    <DL><p>
${other}
    </DL><p>
</DL><p>
`;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this._timers = {};
    this._vtSecretFile = this._file('vt-key.enc');
    this._vtMemoryKey = '';
    const savedSettings = migrateProfileSettings(this._read('settings.json', {}));
    const prevConsentVersion = savedSettings && savedSettings.networkConsentVersion;
    const rawSettings = deepMerge(defaultSettings(), savedSettings);
    const legacyVtKey = rawSettings && rawSettings.v10 && rawSettings.v10.downloads && typeof rawSettings.v10.downloads.vtApiKey === 'string' ? rawSettings.v10.downloads.vtApiKey.trim().slice(0, 200) : '';
    this.settings = sanitizeSettings(rawSettings);
    if (prevConsentVersion !== '1.5.0') {
      this.settings.updates.auto = false;
      this.settings.startPage.showWeather = false;
      this.settings.adblock.autoUpdate = false;
      if (this.settings.v13 && this.settings.v13.updates) this.settings.v13.updates.autoInstall = false;
      this.settings.networkConsentVersion = '1.5.0';
      try { this._write('settings.json', this.settings); } catch {}
    }
    if (!savedSettings.perfDefaultsVersion) {
      const eold = savedSettings.energy || {};
      if (eold.enabled !== true && (eold.sleepAfterMin === undefined || eold.sleepAfterMin === 30)) {
        this.settings.energy.enabled = true;
        this.settings.energy.sleepAfterMin = 10;
        this.settings.energy.profile = 'balanced';
      }
      this.settings.perfDefaultsVersion = '1';
      try { this._write('settings.json', this.settings); } catch {}
    }
    this._initVtSecret(legacyVtKey);
    this.bookmarks = this._read('bookmarks.json', []);
    if (!Array.isArray(this.bookmarks)) this.bookmarks = [];
    this.history = this._read('history.json', []);
    if (!Array.isArray(this.history)) this.history = [];
    this.notes = this._readNotes();
    this.citations = this._read('citations.json', []);
    if (!Array.isArray(this.citations)) this.citations = [];
    this.downloads = this._read('downloads.json', []);
    if (!Array.isArray(this.downloads)) this.downloads = [];
    for (const d of this.downloads) {
      if (d.state === 'progressing' || d.state === 'paused') {
        d.state = 'interrupted';
      }
    }
    const sess = this._read('session.json', null);
    this.session = sess && typeof sess === 'object' ? sess : { tabs: [], activeIndex: 0, closed: [], groups: [] };
    this.pruneHistory();
  }

  _initVtSecret(legacyKey) {
    const dl = this.settings && this.settings.v10 && this.settings.v10.downloads;
    if (!dl) return;
    if (legacyKey) {
      const res = vtSecret.writeVtKey(this._vtSecretFile, legacyKey, safeStorage);
      if (res.ok && res.persisted) {
        dl.hasVtApiKey = true;
      } else if (res.ok) {
        this._vtMemoryKey = legacyKey;
        dl.hasVtApiKey = true;
      } else {
        dl.hasVtApiKey = false;
      }
      try { this._write('settings.json', this.settings); } catch {}
    } else if (fs.existsSync(this._vtSecretFile)) {
      dl.hasVtApiKey = !!vtSecret.readVtKey(this._vtSecretFile, safeStorage);
    } else {
      dl.hasVtApiKey = !!this._vtMemoryKey;
    }
  }

  getVtApiKey() {
    if (this._vtMemoryKey) return this._vtMemoryKey;
    return vtSecret.readVtKey(this._vtSecretFile, safeStorage);
  }

  setVtApiKey(raw) {
    const key = String(raw == null ? '' : raw).trim().slice(0, 200);
    const dl = this.settings && this.settings.v10 && this.settings.v10.downloads;
    if (!key) {
      this._vtMemoryKey = '';
      try { if (fs.existsSync(this._vtSecretFile)) fs.unlinkSync(this._vtSecretFile); } catch {}
      if (dl) dl.hasVtApiKey = false;
      try { this._write('settings.json', this.settings); } catch {}
      return { ok: true, hasKey: false, persisted: false };
    }
    const res = vtSecret.writeVtKey(this._vtSecretFile, key, safeStorage);
    if (res.ok && res.persisted) {
      this._vtMemoryKey = '';
      if (dl) dl.hasVtApiKey = true;
      try { this._write('settings.json', this.settings); } catch {}
      return res;
    }
    if (res.ok) {
      this._vtMemoryKey = key;
      if (dl) dl.hasVtApiKey = true;
      try { this._write('settings.json', this.settings); } catch {}
      return res;
    }
    return res;
  }

  _file(name) {
    return path.join(this.dir, name);
  }

  _read(name, def) {
    try {
      return JSON.parse(fs.readFileSync(this._file(name), 'utf8'));
    } catch {
      return clone(def);
    }
  }

  _write(name, value) {
    const file = this._file(name);
    const tmp = file + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(value), 'utf8');
      fs.renameSync(tmp, file);
    } catch {
      try {
        fs.writeFileSync(file, JSON.stringify(value), 'utf8');
      } catch (e) {
        console.error('store write failed', name, e);
      }
    }
  }

  _scheduleSettingsWrite() {
    if (!this._timers.settingsWrite) {
      this._write('settings.json', this.settings);
      this._timers.settingsWrite = setTimeout(() => { this._timers.settingsWrite = null; this._write('settings.json', this.settings); }, 250);
    }
  }

  _later(name, ms = 400) {
    clearTimeout(this._timers[name]);
    this._timers[name] = setTimeout(() => {
      this._timers[name] = null;
      this.flush(name);
    }, ms);
  }

  _notesEncOn() { return !!(this.settings && this.settings.v11 && this.settings.v11.privacy && this.settings.v11.privacy.encryptNotes); }
  _readNotes() {
    try {
      if (this._notesEncOn() && safeStorage && safeStorage.isEncryptionAvailable() && fs.existsSync(this._file('notes.enc'))) {
        const enc = fs.readFileSync(this._file('notes.enc'));
        const arr = JSON.parse(safeStorage.decryptString(enc));
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) { console.error('notes decrypt failed', e); }
    const plain = this._read('notes.json', []);
    return Array.isArray(plain) ? plain : [];
  }
  _saveNotesNow() {
    if (this._notesEncOn() && safeStorage && safeStorage.isEncryptionAvailable()) {
      try {
        fs.writeFileSync(this._file('notes.enc'), safeStorage.encryptString(JSON.stringify(this.notes)));
        try { fs.unlinkSync(this._file('notes.json')); } catch {}
        return;
      } catch (e) { console.error('notes encrypt failed', e); }
    }
    this._write('notes.json', this.notes);
    try { fs.unlinkSync(this._file('notes.enc')); } catch {}
  }

  flush(name) {
    if (name === 'settings') { try { clearTimeout(this._timers.settingsWrite); this._timers.settingsWrite = null; } catch {} this._write('settings.json', this.settings); }
    else if (name === 'history') this._write('history.json', this.history);
    else if (name === 'session') this._write('session.json', this.session);
    else if (name === 'downloads') this._write('downloads.json', this.downloads);
    else if (name === 'all') {
      this._write('settings.json', this.settings);
      this._write('bookmarks.json', this.bookmarks);
      this._write('history.json', this.history);
      this._saveNotesNow();
      this._write('downloads.json', this.downloads);
      this._write('citations.json', this.citations);
      this._write('session.json', this.session);
    }
  }

  // ---------- settings ----------
  getSettings() {
    return this.settings;
  }

  updateSettings(patch) {
    const p = patch && typeof patch === 'object' ? clone(patch) : {};
    let vtKeyChange;
    if (p.v10 && p.v10.downloads && typeof p.v10.downloads === 'object' && Object.prototype.hasOwnProperty.call(p.v10.downloads, 'vtApiKey')) {
      vtKeyChange = p.v10.downloads.vtApiKey;
      delete p.v10.downloads.vtApiKey;
      if (!Object.keys(p.v10.downloads).length) delete p.v10.downloads;
    }
    if (vtKeyChange !== undefined) this.setVtApiKey(vtKeyChange);
    const prevEnc = this._notesEncOn();
    this.settings = sanitizeSettings(deepMerge(this.settings, p));
    if (this.settings.v10 && this.settings.v10.downloads) this.settings.v10.downloads.hasVtApiKey = !!this.getVtApiKey();
    if (this._notesEncOn() !== prevEnc) { try { this._saveNotesNow(); } catch {} }
    this._scheduleSettingsWrite();
    return this.settings;
  }

  // ---------- bookmarks ----------
  _newId(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  getBookmarks() {
    return this.bookmarks;
  }

  addBookmark({ url, title, folder = 'other', favicon = null, tags = [] }) {
    if (!url) return null;
    const b = {
      id: this._newId('b'),
      url: String(url),
      title: String(title || url),
      folder: normalizeBookmarkFolder(folder),
      tags: normTags(tags),
      favicon: favicon || null,
      createdAt: Date.now(),
    };
    this.bookmarks.push(b);
    this._write('bookmarks.json', this.bookmarks);
    return b;
  }

  updateBookmark(id, patch) {
    const b = this.bookmarks.find((x) => x.id === id);
    if (!b) return null;
    if (typeof patch.title === 'string') b.title = patch.title;
    if (typeof patch.url === 'string' && patch.url) b.url = patch.url;
    if (patch.folder !== undefined) b.folder = normalizeBookmarkFolder(patch.folder);
    if (patch.tags !== undefined) b.tags = normTags(patch.tags);
    if ('favicon' in patch) b.favicon = patch.favicon || null;
    this._write('bookmarks.json', this.bookmarks);
    return b;
  }

  // ---- версии структуры закладок ----
  listBookmarkSnapshots() {
    const list = this._read('bookmarks-snapshots.json', []);
    return Array.isArray(list) ? list.map((x) => ({ id: x.id, ts: x.ts, reason: x.reason, count: Array.isArray(x.list) ? x.list.length : 0 })) : [];
  }

  snapshotBookmarks(reason) {
    const list = this._read('bookmarks-snapshots.json', []);
    const arr = Array.isArray(list) ? list : [];
    arr.unshift({ id: this._newId('bs'), ts: Date.now(), reason: String(reason || 'manual').slice(0, 80), list: clone(this.bookmarks) });
    this._write('bookmarks-snapshots.json', arr.slice(0, 20));
    return arr.length;
  }

  restoreBookmarkSnapshot(id) {
    const arr = this._read('bookmarks-snapshots.json', []);
    const snap = Array.isArray(arr) ? arr.find((x) => x.id === id) : null;
    if (!snap) return { ok: false, error: 'Снимок не найден' };
    this.snapshotBookmarks('before-restore');
    this.bookmarks = Array.isArray(snap.list) ? snap.list : [];
    this._write('bookmarks.json', this.bookmarks);
    return { ok: true, list: this.bookmarks };
  }

  // ---- дубли: точный URL и «корень домена + заголовок» ----
  duplicateBookmarkGroups() {
    const normTitle = (t) => String(t || '').toLowerCase().replace(/[^a-zа-яё0-9]+/gi, ' ').trim();
    const rootDomain = (u) => {
      try { const h = new URL(u).hostname.toLowerCase().replace(/^www\./, ''); const p = h.split('.'); return p.length > 2 ? p.slice(-2).join('.') : h; } catch { return ''; }
    };
    const toItem = (b) => ({ id: b.id, title: b.title || b.url, url: b.url, folder: b.folder || 'other', tags: b.tags || [], createdAt: b.createdAt || 0 });
    const exactMap = new Map(); const similarMap = new Map();
    for (const b of this.bookmarks) {
      const key = (b.folder || 'other') + '|' + String(b.url || '');
      if (!exactMap.has(key)) exactMap.set(key, []);
      exactMap.get(key).push(b);
    }
    const exact = [];
    const exactIds = new Set();
    for (const [key, arr] of exactMap) {
      if (arr.length > 1) { exact.push({ key, items: arr.map(toItem) }); arr.forEach((b) => exactIds.add(b.id)); }
    }
    for (const b of this.bookmarks) {
      if (exactIds.has(b.id)) continue;
      const dom = rootDomain(b.url); const tt = normTitle(b.title);
      if (!dom || !tt) continue;
      const key = dom + '|' + tt;
      if (!similarMap.has(key)) similarMap.set(key, []);
      similarMap.get(key).push(b);
    }
    const similar = [];
    for (const [key, arr] of similarMap) {
      if (arr.length > 1) similar.push({ key, items: arr.map(toItem) });
    }
    return { exact, similar };
  }

  mergeBookmarks(ids) {
    const idSet = new Set(Array.isArray(ids) ? ids : []);
    const items = this.bookmarks.filter((b) => idSet.has(b.id));
    if (items.length < 2) return { removed: 0, keptId: null, list: this.bookmarks };
    this.snapshotBookmarks('merge');
    const keep = items.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
    const tags = [];
    for (const it of items) for (const tg of normTags(it.tags)) if (!tags.includes(tg) && tags.length < 12) tags.push(tg);
    keep.tags = tags;
    this.bookmarks = this.bookmarks.filter((b) => b.id === keep.id || !idSet.has(b.id));
    this._write('bookmarks.json', this.bookmarks);
    return { removed: items.length - 1, keptId: keep.id, list: this.bookmarks };
  }

  dedupeBookmarks() {
    const seen = new Map();
    const kept = [];
    let removed = 0;
    for (const b of this.bookmarks) {
      const key = (b.folder || 'other') + '|' + b.url;
      const prev = seen.get(key);
      if (!prev) { seen.set(key, b); kept.push(b); continue; }
      removed++;
      if ((b.createdAt || 0) > (prev.createdAt || 0)) {
        const i = kept.indexOf(prev);
        if (i >= 0) kept[i] = b;
        seen.set(key, b);
      }
    }
    if (removed) { this.bookmarks = kept; this._write('bookmarks.json', this.bookmarks); }
    return { removed, list: this.bookmarks };
  }

  removeBookmark(id) {
    const i = this.bookmarks.findIndex((x) => x.id === id);
    if (i >= 0) {
      this.bookmarks.splice(i, 1);
      this._write('bookmarks.json', this.bookmarks);
    }
  }

  removeBookmarkByUrl(url) {
    const before = this.bookmarks.length;
    this.bookmarks = this.bookmarks.filter((x) => x.url !== url);
    if (this.bookmarks.length !== before) this._write('bookmarks.json', this.bookmarks);
  }

  importBookmarksHtml(html) {
    const parsed = parseBookmarksHtml(html);
    if (parsed.length) this.snapshotBookmarks('import');
    let added = 0;
    const seen = new Set(this.bookmarks.map((b) => b.folder + '|' + b.url));
    for (const it of parsed) {
      const key = it.folder + '|' + it.url;
      if (seen.has(key)) continue;
      seen.add(key);
      this.bookmarks.push({
        id: this._newId('b'),
        url: it.url,
        title: it.title,
        folder: it.folder,
        favicon: null,
        createdAt: Date.now(),
      });
      added++;
    }
    if (added) this._write('bookmarks.json', this.bookmarks);
    return { added, total: parsed.length, list: this.bookmarks };
  }

  exportBookmarksHtml() {
    return buildBookmarksHtml(this.bookmarks);
  }

  // ---------- history ----------
  pruneHistory() {
    const days = Number(this.settings.historyRetentionDays) || 0;
    let changed = false;
    if (days > 0) {
      const cutoff = Date.now() - days * 86400000;
      const before = this.history.length;
      this.history = this.history.filter((h) => h.visitedAt >= cutoff);
      changed = this.history.length !== before;
    }
    const deduped = [];
    for (const h of this.history) {
      const last = deduped[deduped.length - 1];
      if (last && h && last.url === h.url && Math.abs((h.visitedAt || 0) - (last.visitedAt || 0)) <= 10 * 60 * 1000) {
        if ((h.visitedAt || 0) >= (last.visitedAt || 0)) deduped[deduped.length - 1] = h;
        changed = true;
      } else {
        deduped.push(h);
      }
    }
    if (deduped.length !== this.history.length) { this.history = deduped; changed = true; }
    const max = Math.max(100, Number(this.settings.historyMaxEntries) || 2500);
    if (this.history.length > max) { this.history = this.history.slice(-max); changed = true; }
    return changed;
  }

  addHistory({ url, title, favicon = null }) {
    if (!url || !/^https?:\/\//i.test(url)) return null;
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch {
      return null;
    }
    const entry = {
      id: this._newId('h'),
      url,
      title: String(title || host),
      host,
      favicon: favicon || null,
      visitedAt: Date.now(),
    };
    const last = this.history[this.history.length - 1];
    if (last && last.url === url && Date.now() - (last.visitedAt || 0) <= 120000) {
      last.visitedAt = Date.now();
      if (entry.title) last.title = entry.title;
      if (entry.favicon) last.favicon = entry.favicon;
      this._later('history', 500);
      return last.id;
    }
    this.history.push(entry);
    this.pruneHistory();
    this._later('history', 500);
    return entry.id;
  }

  setHistoryTitle(id, title) {
    const h = this.history.find((x) => x.id === id);
    if (h && title) {
      h.title = String(title);
      this._later('history', 600);
    }
  }

  historyList({ query = '', limit = 500, host = '' } = {}) {
    const q = String(query || '').trim().toLowerCase();
    const hst = String(host || '').trim().toLowerCase();
    let list = this.history;
    if (hst) list = list.filter((h) => String(h.host || '').toLowerCase() === hst);
    if (q) list = list.filter((h) => (h.title || '').toLowerCase().includes(q) || h.url.toLowerCase().includes(q));
    return list.slice().sort((a, b) => b.visitedAt - a.visitedAt).slice(0, limit);
  }

  historyHosts(limit = 40) {
    const map = new Map();
    for (const h of this.history) {
      const host = h.host || '';
      if (!host) continue;
      const rec = map.get(host) || { host, count: 0, last: 0 };
      rec.count++;
      if ((h.visitedAt || 0) > rec.last) rec.last = h.visitedAt || 0;
      map.set(host, rec);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || b.last - a.last).slice(0, limit);
  }

  clearHistoryOlder(days) {
    const n = Number(days);
    if (!Number.isFinite(n) || n <= 0) return { removed: 0 };
    const cutoff = Date.now() - n * 86400000;
    const before = this.history.length;
    this.history = this.history.filter((h) => (h.visitedAt || 0) >= cutoff);
    const removed = before - this.history.length;
    if (removed) this._write('history.json', this.history);
    return { removed };
  }

  cleanupHistoryPreset(kind) {
    const now = Date.now();
    if (kind === 'older30') return this.clearHistoryOlder(30);
    if (kind === 'keep7top20') {
      const counts = new Map();
      for (const h of this.history) counts.set(h.host, (counts.get(h.host) || 0) + 1);
      const top = new Set(Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20).map((x) => x[0]));
      const cutoff = now - 7 * 86400000;
      const before = this.history.length;
      this.history = this.history.filter((h) => (h.visitedAt || 0) >= cutoff || top.has(h.host));
      const removed = before - this.history.length;
      if (removed) this._write('history.json', this.history);
      return { removed };
    }
    return { removed: 0 };
  }

  deleteHistory(id) {
    this.history = this.history.filter((h) => h.id !== id);
    this._later('history', 100);
  }

  clearHistory() {
    this.history = [];
    this._write('history.json', this.history);
  }

  topSites(limit = 200) {
    const map = new Map();
    for (const h of this.history) {
      const key = h.url.split('#')[0];
      let rec = map.get(key);
      if (!rec) {
        rec = { url: key, title: h.title || h.host, host: h.host, count: 0, last: 0 };
        map.set(key, rec);
      }
      rec.count++;
      if (h.visitedAt >= rec.last) {
        rec.last = h.visitedAt;
        rec.title = h.title || rec.title;
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count || b.last - a.last)
      .slice(0, limit)
      .map(({ url, title, host, count }) => ({ url, title, host, count }));
  }

  historySuggest(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return { history: [], bookmarks: [] };
    const history = this.history
      .slice()
      .sort((a, b) => b.visitedAt - a.visitedAt)
      .filter((h) => (h.title || '').toLowerCase().includes(q) || h.url.toLowerCase().includes(q))
      .slice(0, 6)
      .map((h) => ({ url: h.url, title: h.title, host: h.host, type: 'history' }));
    const bookmarks = this.bookmarks
      .filter((b) => (b.title || '').toLowerCase().includes(q) || b.url.toLowerCase().includes(q))
      .slice(0, 4)
      .map((b) => ({ url: b.url, title: b.title, type: 'bookmark' }));
    return { history, bookmarks };
  }

  // ---------- notes ----------
  getNotes() {
    return this.notes;
  }

  saveNote(note) {
    if (!note || !note.id) return null;
    const existing = this.notes.find((n) => n.id === note.id);
    const now = Date.now();
    const saved = {
      id: String(note.id),
      title: String(note.title || ''),
      body: String(note.body || ''),
      host: note.host ? String(note.host) : null,
      url: note.url ? String(note.url) : null,
      createdAt: existing ? existing.createdAt : note.createdAt || now,
      updatedAt: now,
    };
    if (existing) Object.assign(existing, saved);
    else this.notes.push(saved);
    this._saveNotesNow();
    return saved;
  }

  deleteNote(id) {
    const before = this.notes.length;
    this.notes = this.notes.filter((n) => n.id !== id);
    if (this.notes.length !== before) this._saveNotesNow();
  }

  // ---------- citations ----------
  getCitations() {
    return this.citations;
  }

  addCitation({ quote, url, title, author, year }) {
    const c = {
      id: this._newId('c'),
      quote: String(quote || '').trim(),
      url: String(url || '').trim(),
      title: String(title || '').trim(),
      author: String(author || '').trim(),
      year: String(year || '').trim(),
      createdAt: Date.now(),
    };
    if (!c.quote) return null;
    this.citations.unshift(c);
    if (this.citations.length > 500) this.citations.length = 500;
    this._write('citations.json', this.citations);
    return c;
  }

  deleteCitation(id) {
    this.citations = this.citations.filter((c) => c.id !== id);
    this._write('citations.json', this.citations);
    return this.citations;
  }

  // ---------- downloads ----------
  addDownload(entry) {
    this.downloads.unshift(entry);
    if (this.downloads.length > 200) this.downloads.length = 200;
    this._write('downloads.json', this.downloads);
  }

  updateDownload(id, patch) {
    const d = this.downloads.find((x) => x.id === id);
    if (d) {
      Object.assign(d, patch);
      this._later('downloads', 600);
      clearTimeout(this._timers.downloadsHard);
      this._timers.downloadsHard = setTimeout(() => this._write('downloads.json', this.downloads), 600);
    }
  }

  removeDownload(id) {
    this.downloads = this.downloads.filter((d) => d.id !== id);
    this._write('downloads.json', this.downloads);
  }

  clearDownloads() {
    this.downloads = this.downloads.filter((d) => d.state === 'progressing' || d.state === 'paused');
    this._write('downloads.json', this.downloads);
  }

  // ---------- session ----------
  saveSession(session) {
    this.session = session;
    this._later('session', 300);
  }

  getSession() {
    return this.session;
  }

  // ---------- workspaces ----------
  getWorkspaces() {
    const list = this._read('workspaces.json', []);
    return Array.isArray(list) ? list : [];
  }

  saveWorkspace(ws) {
    const list = this.getWorkspaces();
    const item = {
      id: (ws && ws.id) || this._newId('w'),
      name: String((ws && ws.name) || 'Пространство').slice(0, 80),
      tabs: Array.isArray(ws && ws.tabs) ? ws.tabs.slice(0, 50) : [],
      netProfile: ['shared', 'isolated', 'clean'].includes(ws && ws.netProfile) ? ws.netProfile : 'shared',
      groups: Array.isArray(ws && ws.groups) ? ws.groups.slice(0, 50) : [],
      createdAt: (ws && ws.createdAt) || Date.now(),
    };
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    if (list.length > 30) list.length = 30;
    this._write('workspaces.json', list);
    return item;
  }

  deleteWorkspace(id) {
    const list = this.getWorkspaces().filter((x) => x.id !== id);
    this._write('workspaces.json', list);
    return list;
  }

  // ---------- profile / cloud / backups ----------
  getProfileData() {
    return {
      app: 'qsdec-browser', schema: 1, exportedAt: Date.now(),
      settings: this.settings, bookmarks: this.bookmarks, history: this.history,
      notes: this.notes, citations: this.citations,
    };
  }

  importProfileData(data) {
    if (!data || typeof data !== 'object') throw new Error('Некорректный файл профиля');
    if (data.settings && typeof data.settings === 'object') {
      this.settings = sanitizeSettings(deepMerge(defaultSettings(), migrateProfileSettings(data.settings)));
      this._write('settings.json', this.settings);
    }
    const pairs = [['bookmarks', 'bookmarks.json'], ['history', 'history.json'], ['notes', 'notes.json'], ['citations', 'citations.json']];
    for (const [key, file] of pairs) {
      if (Array.isArray(data[key])) {
        this[key] = data[key];
        this._write(file, this[key]);
      }
    }
    this.pruneHistory();
    return { settings: this.settings, bookmarks: this.bookmarks, notes: this.notes, citations: this.citations };
  }

  backupNow(keep = 10) {
    try {
      const dir = path.join(this.dir, 'backups');
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = path.join(dir, `backup-${stamp}.json`);
      fs.writeFileSync(file, JSON.stringify(this.getProfileData()), 'utf8');
      const files = fs.readdirSync(dir).filter((f) => f.startsWith('backup-') && f.endsWith('.json')).sort();
      while (files.length > keep) {
        const old = files.shift();
        try { fs.unlinkSync(path.join(dir, old)); } catch {}
      }
      return { ok: true, file, count: files.length };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  async backupNowAsync(keep = 10) {
    try {
      const dir = path.join(this.dir, 'backups');
      await fs.promises.mkdir(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = path.join(dir, `backup-${stamp}.json`);
      await fs.promises.writeFile(file, JSON.stringify(this.getProfileData()), 'utf8');
      const files = (await fs.promises.readdir(dir)).filter((f) => f.startsWith('backup-') && f.endsWith('.json')).sort();
      const removed = [];
      while (files.length > keep) removed.push(files.shift());
      for (const old of removed) { try { await fs.promises.unlink(path.join(dir, old)); } catch {} }
      return { ok: true, file, count: files.length };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  async listBackupsAsync() {
    try {
      const dir = path.join(this.dir, 'backups');
      const names = (await fs.promises.readdir(dir)).filter((f) => f.startsWith('backup-') && f.endsWith('.json')).sort().reverse();
      const out = [];
      for (const name of names) { try { const st = await fs.promises.stat(path.join(dir, name)); out.push({ name, size: st.size, mtime: st.mtimeMs }); } catch {} }
      return out;
    } catch { return []; }
  }

  async restoreBackupAsync(name) {
    try {
      const dir = path.join(this.dir, 'backups');
      const safe = path.basename(String(name || ''));
      const file = path.join(dir, safe);
      if (!safe.startsWith('backup-') || !fs.existsSync(file)) return { ok: false, error: 'Копия не найдена' };
      this.importProfileData(JSON.parse(await fs.promises.readFile(file, 'utf8')));
      return { ok: true };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  listBackups() {
    try {
      const dir = path.join(this.dir, 'backups');
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir).filter((f) => f.startsWith('backup-') && f.endsWith('.json')).sort().reverse().map((name) => {
        const st = fs.statSync(path.join(dir, name));
        return { name, size: st.size, mtime: st.mtimeMs };
      });
    } catch { return []; }
  }

  restoreBackup(name) {
    try {
      const dir = path.join(this.dir, 'backups');
      const safe = path.basename(String(name || ''));
      const file = path.join(dir, safe);
      if (!safe.startsWith('backup-') || !fs.existsSync(file)) return { ok: false, error: 'Копия не найдена' };
      this.importProfileData(JSON.parse(fs.readFileSync(file, 'utf8')));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  // ---------- пользовательские скрипты 2.0 / плагины ----------
  getUserScripts() { const l = this._read('user-scripts.json', []); return Array.isArray(l) ? l : []; }

  saveUserScript(script) {
    const list = this.getUserScripts();
    const s = script && typeof script === 'object' ? script : {};
    const item = {
      id: String(s.id || this._newId('us')),
      name: String(s.name || 'Скрипт').slice(0, 100),
      match: String(s.match || '').slice(0, 400),
      code: String(s.code || '').slice(0, 200000),
      updateUrl: String(s.updateUrl || '').slice(0, 800),
      version: String(s.version || '1.0').slice(0, 40),
      hotkey: String(s.hotkey || '').slice(0, 40),
      enabled: s.enabled !== false,
      updatedAt: Date.now(),
    };
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    if (list.length > 100) list.length = 100;
    this._write('user-scripts.json', list);
    return item;
  }

  deleteUserScript(id) { const list = this.getUserScripts().filter((x) => x.id !== id); this._write('user-scripts.json', list); return list; }

  getPlugins() { const l = this._read('plugins.json', []); return Array.isArray(l) ? l : []; }

  savePlugin(plugin) {
    const list = this.getPlugins();
    const p = plugin && typeof plugin === 'object' ? plugin : {};
    const item = { id: String(p.id || this._newId('pl')), name: String(p.name || 'Плагин').slice(0, 80), code: String(p.code || '').slice(0, 200000), enabled: p.enabled !== false, updatedAt: Date.now() };
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    if (list.length > 50) list.length = 50;
    this._write('plugins.json', list);
    return item;
  }

  deletePlugin(id) { const list = this.getPlugins().filter((x) => x.id !== id); this._write('plugins.json', list); return list; }
}

module.exports = {
  Store,
  DEFAULT_HOTKEYS,
  defaultSettings,
  parseBookmarksHtml,
  buildBookmarksHtml,
  deepMerge,
  migrateProfileSettings,
  PROFILE_SCHEMA_VERSION,
};
