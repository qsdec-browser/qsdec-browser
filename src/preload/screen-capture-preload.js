'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qsdecScreenCapture', {
  getData: () => ipcRenderer.invoke('qsdec:screen-capture:data'),
  choose: (sourceId) => ipcRenderer.send('qsdec:screen-capture:choice', 'choose', String(sourceId || '')),
  cancel: () => ipcRenderer.send('qsdec:screen-capture:choice', 'cancel', ''),
});
