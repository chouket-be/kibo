const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atelierInstaller', {
  getStatus: () => ipcRenderer.invoke('atelier:get-status'),
  pickFolder: () => ipcRenderer.invoke('atelier:pick-folder'),
  prepareWorkspace: (config) => ipcRenderer.invoke('atelier:prepare-workspace', config),
  openWorkspaceFolder: (dir) => ipcRenderer.invoke('atelier:open-folder', dir),
  launchApp: () => ipcRenderer.invoke('atelier:launch-app'),
});
