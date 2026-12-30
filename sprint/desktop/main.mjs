// The window around Sprint. The server runs inside the application; the student only sees a window.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, Menu, session, shell } from 'electron';

const mac = process.platform === 'darwin';
// Kept apart from the student's data, so that neither disturbs the other
app.setPath('userData', join(app.getPath('appData'), 'Sprint Window'));
if (!app.requestSingleInstanceLock()) app.quit();

let window = null;
let server = null;
let origin = '';
let quitting = false;

const free = (port) =>
  new Promise((done) => {
    const probe = createServer();
    probe.once('error', () => done(0));
    probe.listen(port, '127.0.0.1', () => {
      const { port: got } = probe.address();
      probe.close(() => done(got));
    });
  });

async function startServer() {
  // The same address every time when possible: what the window remembers is tied to it
  const port = (await free(5637)) || (await free(0));
  origin = `http://127.0.0.1:${port}`;
  const dir = app.isPackaged ? join(process.resourcesPath, 'app-server') : join(import.meta.dirname, '../build');
  mkdirSync(app.getPath('logs'), { recursive: true });
  const log = createWriteStream(join(app.getPath('logs'), 'sprint.log'), { flags: 'a' });
  server = spawn(process.execPath, [join(dir, 'server.mjs')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', SPRINT_PORT: String(port) }, windowsHide: true });
  server.stdout.pipe(log, { end: false });
  server.stderr.pipe(log, { end: false });
  server.on('exit', (code) => {
    server = null;
    if (quitting) return;
    // "Quitter Sprint" in the menu of the page stops the server
    if (code !== 0) dialog.showErrorBox('Sprint s’est arrêté', `Ferme puis rouvre Sprint. Si cela recommence, envoie ce fichier : ${join(app.getPath('logs'), 'sprint.log')}`);
    app.quit();
  });
  for (let i = 0; i < 150; i++) {
    if (await fetch(`${origin}/api/status`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Le moteur de Sprint ne répond pas.');
}

const LOADING = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:18px;font:16px system-ui;background:#fcf5e7;color:#143f43}
i{width:34px;height:34px;border-radius:50%;border:4px solid #d8c9ad;border-top-color:#9b4829;animation:t .8s linear infinite}
@keyframes t{to{transform:rotate(360deg)}}</style><i></i><div>Ouverture de Sprint…</div>`;

const external = (url) => {
  if (/^(https:|mailto:)/.test(url)) void shell.openExternal(url);
};

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 760,
    minHeight: 560,
    title: 'Sprint',
    backgroundColor: '#fcf5e7',
    autoHideMenuBar: true,
    icon: mac ? undefined : join(import.meta.dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // Anything that is not Sprint opens in the student's own browser
  window.webContents.setWindowOpenHandler(({ url }) => (external(url), { action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault(), external(url);
  });
  window.on('closed', () => (window = null));
  void window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(LOADING)}`);
}

const show = () => window?.loadURL(origin);

function menu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac ? [{ label: 'Sprint', submenu: [{ role: 'about', label: 'À propos de Sprint' }, { type: 'separator' }, { role: 'hide', label: 'Masquer Sprint' }, { type: 'separator' }, { role: 'quit', label: 'Quitter Sprint' }] }] : []),
      { label: 'Édition', submenu: [{ role: 'undo', label: 'Annuler' }, { role: 'redo', label: 'Rétablir' }, { type: 'separator' }, { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' }, { role: 'selectAll', label: 'Tout sélectionner' }] },
      { label: 'Affichage', submenu: [{ role: 'reload', label: 'Actualiser' }, { type: 'separator' }, { role: 'resetZoom', label: 'Taille normale' }, { role: 'zoomIn', label: 'Agrandir' }, { role: 'zoomOut', label: 'Réduire' }, { role: 'togglefullscreen', label: 'Plein écran' }] },
      { label: 'Fenêtre', submenu: [{ role: 'minimize', label: 'Réduire' }, { role: 'close', label: 'Fermer la fenêtre' }] },
    ])
  );
}

app.on('second-instance', () => {
  if (!window) createWindow(), show();
  if (window.isMinimized()) window.restore();
  window.focus();
});
// On a Mac, closing the window leaves the application running: chapters keep being written
app.on('window-all-closed', () => !mac && app.quit());
app.on('activate', () => {
  if (!window && origin) createWindow(), show();
});
app.on('before-quit', () => {
  quitting = true;
  server?.kill();
});

// No top-level await: Electron does not become ready while this file is still being loaded
void app.whenReady().then(async () => {
  menu();
  // Only Sprint may use the microphone (dictation) and write to the clipboard (diagnostic)
  const allowed = ['media', 'clipboard-sanitized-write', 'fullscreen'];
  session.defaultSession.setPermissionRequestHandler((contents, permission, done) => done(allowed.includes(permission) && contents.getURL().startsWith(origin)));
  createWindow();
  try {
    await startServer();
    await show();
  } catch (error) {
    dialog.showErrorBox('Sprint ne démarre pas', error.message);
    app.quit();
  }
});
