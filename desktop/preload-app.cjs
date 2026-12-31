const { contextBridge, ipcRenderer } = require('electron');

// Minimal preload exposed to the served web app (never exposes installer or LMS IPC).
contextBridge.exposeInMainWorld('atelierInstaller', {
  saveCatalogBundle: (jsonText, expectedText) =>
    ipcRenderer.invoke('atelier:save-catalog-bundle', jsonText, expectedText),
  readCalendar: (url) => ipcRenderer.invoke('atelier:read-calendar', url),
  savePdf: (name) => ipcRenderer.invoke('atelier:save-pdf', name),
  openCapture: () => ipcRenderer.invoke('atelier:open-capture'),
});
