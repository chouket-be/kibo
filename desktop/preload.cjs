const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atelierInstaller', {
  getStatus: () => ipcRenderer.invoke('atelier:get-status'),
  pickFolder: () => ipcRenderer.invoke('atelier:pick-folder'),
  prepareWorkspace: (config) => ipcRenderer.invoke('atelier:prepare-workspace', config),
  openWorkspaceFolder: (dir) => ipcRenderer.invoke('atelier:open-folder', dir),
  keepSave: () => ipcRenderer.invoke('atelier:keep-save'),
  launchApp: () => ipcRenderer.invoke('atelier:launch-app'),
  openExam: () => ipcRenderer.invoke('atelier:open-exam'),
  saveCatalogBundle: (jsonText, expectedText) =>
    ipcRenderer.invoke('atelier:save-catalog-bundle', jsonText, expectedText),
  openCapture: () => ipcRenderer.invoke('atelier:open-capture'),
  lmsGetCourses: () => ipcRenderer.invoke('atelier:lms-get-courses'),
  lmsOpen: (url) => ipcRenderer.invoke('atelier:lms-open', url),
  lmsScan: () => ipcRenderer.invoke('atelier:lms-scan'),
  lmsDownload: (payload) => ipcRenderer.invoke('atelier:lms-download', payload),
});
