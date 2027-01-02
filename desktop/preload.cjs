const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atelierInstaller', {
  lang: process.argv.find((arg) => arg.startsWith('--tiwi-lang='))?.slice('--tiwi-lang='.length),
  openWorkspaceFolder: (dir) => ipcRenderer.invoke('atelier:open-folder', dir),
  openCapture: () => ipcRenderer.invoke('atelier:open-capture'),
  lmsGetCourses: () => ipcRenderer.invoke('atelier:lms-get-courses'),
  lmsOpen: (url) => ipcRenderer.invoke('atelier:lms-open', url),
  onLmsClosed: (fn) => { ipcRenderer.on('atelier:lms-closed', (_event, id) => fn(id)); },
  lmsScan: () => ipcRenderer.invoke('atelier:lms-scan'),
  lmsDownload: (payload) => ipcRenderer.invoke('atelier:lms-download', payload),
});
