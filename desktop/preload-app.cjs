const { contextBridge, ipcRenderer } = require('electron');

// Minimal preload exposed to the served web app (never exposes installer or LMS IPC).
contextBridge.exposeInMainWorld('atelierInstaller', {
  saveCatalogBundle: (jsonText, expectedText) =>
    ipcRenderer.invoke('atelier:save-catalog-bundle', jsonText, expectedText),
  readCalendar: (url) => ipcRenderer.invoke('atelier:read-calendar', url),
  savePdf: (name) => ipcRenderer.invoke('atelier:save-pdf', name),
  openCapture: () => ipcRenderer.invoke('atelier:open-capture'),
});

// The app writes its preferences on <html>. Watch document: the root may not exist yet.
new MutationObserver((changes) => {
  const root = document.documentElement;
  const languageChanged = changes.some((c) => c.target === root && c.attributeName === 'lang');
  if (languageChanged) ipcRenderer.send('tiwi:lang', root.lang);
  if (languageChanged || changes.some((c) => c.target === root && c.attributeName === 'data-cq-theme')) {
    ipcRenderer.send('tiwi:theme', root.getAttribute('data-cq-theme') ?? 'system');
  }
}).observe(document, { subtree: true, attributeFilter: ['lang', 'data-cq-theme'] });

// Keep the restart decision in the isolated preload, not on the web app's bridge.
ipcRenderer.on('tiwi:update', (_, { message, detail, buttons }) => {
  if (document.getElementById('tiwi-update-title')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'tiwi-dialog kb-confirm';
  dialog.setAttribute('aria-labelledby', 'tiwi-update-title');
  const title = document.createElement('h2');
  title.className = 'kb-heading';
  title.id = 'tiwi-update-title';
  title.textContent = message;
  dialog.append(title);
  if (detail) {
    const list = document.createElement('ul');
    for (const point of detail.split('\n')) {
      const item = document.createElement('li');
      item.textContent = point.replace(/^• /, '');
      list.append(item);
    }
    dialog.append(list);
  }
  const actions = document.createElement('div');
  actions.className = 'kb-row kb-confirm-actions';
  const choose = (choice) => {
    dialog.close();
    dialog.remove();
    ipcRenderer.send('tiwi:update-choice', choice);
  };
  for (const choice of [1, 2, 0]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = ['tiwi-btn tiwi-btn-primary', 'kb-link', 'tiwi-btn'][choice];
    button.textContent = buttons[choice];
    button.autofocus = choice === 2;
    button.addEventListener('click', (event) => {
      if (event.isTrusted) choose(choice);
    });
    actions.append(button);
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    choose(2);
  });
  dialog.append(actions);
  document.body.append(dialog);
  dialog.showModal();
});
