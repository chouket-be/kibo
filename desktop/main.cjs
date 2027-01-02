const { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session, shell } = require('electron');
const { lookup } = require('node:dns/promises');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { preprocessCourseFolder } = require('./preprocess.cjs');
const { saveBundle } = require('./bundle-store.cjs');
const { freshFolder, startScreen, afterReset, setAside, profilePath } = require('./saved-setup.cjs');

const { startExamServer } = require('./exam-server.cjs');
const { relayToEngine } = require('./engine-proxy.cjs');
const { keepEngine } = require('./engine-keeper.cjs');
const { studyCopy } = require('./app-dist.cjs');
const { startUpdates, showAbout } = require('./updates.cjs');
const { savePdf } = require('./save-pdf.cjs');
const { installLinuxAppImage, linuxLauncher } = require('./linux-install.cjs');

const currentProfile = app.getPath('userData');
const profile = profilePath(app.getPath('appData'), currentProfile);
if (profile !== currentProfile) {
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
}
// Match the existing NSIS shortcuts and taskbar identity, even after the executable is renamed.
if (process.platform === 'win32') app.setAppUserModelId('be.chouket.kibo');
// GNOME finds the window's icon by this name: a name without a launcher shows a grey gear
if (process.platform === 'linux') app.setDesktopName(`${linuxLauncher().desktopId}.desktop`);

const APP_ICON = path.join(__dirname, 'build', 'icon.png');

/** A link of the app: its window cannot do this itself. */
const RESET_URL = 'tiwi://reset';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};
const SLUG_RE = /^[a-z0-9-]+$/;
const DEFAULT_SERVER_PORT = 47321;
const IS_SMOKE_TEST = process.argv.includes('--smoke-test');

const DESKTOP_I18N = {
  en: {
    captureTitle: 'Tiwi — Moodle / LMS Capture',
    lmsLoginTitle: 'Sign in to your Course Platform (Ephemeral Session)',
    menuReset: 'Restart the setup…',
    resetMsg: 'Restart the setup from the beginning?',
    resetDetail: 'Tiwi goes back to its first screen. Your study folders and files are not erased; the courses the assistant prepared are put aside.',
    resetBtn: 'Restart the setup',
    menuCapture: 'Capture Course Materials (Moodle / LMS)…',
    menuOpenFolder: 'Open Workspace Folder',
    menuReload: 'Reload',
    menuDevTools: 'Toggle Developer Tools',
    menuQuit: 'Quit',
    loading: 'Opening Tiwi…',
    keepMsg: 'Keep your courses from the previous installation?',
    keepBtn: 'Keep them',
    startOverBtn: 'Start over',
    keepDetail: 'Keep them: Tiwi opens with these courses. Start over: the setup begins again. Nothing is erased either way.',
    workspaceUnavailable: 'Tiwi couldn’t create your study folder.',
    workspaceChoose: 'Choose another folder',
    workspaceDetail: 'Choose a location where Tiwi can save your courses, or quit Tiwi.',
    startupFailed: 'Tiwi couldn’t open.',
    startupHelp: 'Quit and reopen Tiwi to try again.',
    engineFailed: 'Your assistant engine has stopped.',
    engineRestart: 'To restart it, quit Tiwi and reopen the app.',
    updateReady: 'ready to install.',
    updateNow: 'Restart now',
    updateNews: 'See what is new',
    updateLater: 'Later',
    updateMove: 'is available. Move Tiwi to your Applications folder to receive updates.',
    menuAbout: 'About Tiwi',
    aboutVersion: 'Installed version:',
    aboutLastCheck: 'Last successful update check:',
    aboutNever: 'none yet',
    aboutManual: 'This installation does not check for updates by itself.',
    aboutFailed: 'The latest check did not succeed. Check your internet connection; Tiwi will try again later.',
    aboutLink: 'Manual download:',
    aboutDownloads: 'Open the download page',
    aboutClose: 'Close',
    menuEdit: 'Edit',
    menuUndo: 'Undo',
    menuRedo: 'Redo',
    menuCut: 'Cut',
    menuCopy: 'Copy',
    menuPaste: 'Paste',
    menuSelectAll: 'Select All',
    pickFolderTitle: 'Choose folder for your Tiwi workspace',
    overwriteTitle: 'Workspace Already Exists',
    overwriteMsg: 'This folder already contains a Tiwi workspace.',
    overwriteDetail: 'Continuing will overwrite src/term.config.ts, src/data/index.ts, starter chapters, and workspace-bundle.json.',
    cancel: 'Cancel',
    overwriteBtn: 'Overwrite Workspace',
    errMissingTemplate: 'Bundled template resources are missing. Rebuild the desktop app.',
    errCancelledOverwrite: 'Cancelled: existing workspace was not modified.',
    errOpenLoginFirst: 'Open the login window first.',
    errLoginClosed: 'Login window is closed. Re-open it and sign in first.',
    errRunWizardFirst: 'Run the Setup Wizard first to create your workspace folder.',
    errNoFilesSelected: 'No files selected.',
  },
  fr: {
    captureTitle: 'Tiwi — Capture Moodle / LMS',
    lmsLoginTitle: 'Connexion à ta plateforme de cours (session temporaire)',
    menuReset: 'Recommencer la configuration…',
    resetMsg: 'Recommencer la configuration depuis le début\u00a0?',
    resetDetail: 'Tiwi revient à son premier écran. Tes dossiers et fichiers d’étude ne sont pas effacés\u00a0; les cours préparés par l’assistant sont mis de côté.',
    resetBtn: 'Recommencer',
    menuCapture: 'Capturer les supports de cours (Moodle / LMS)…',
    menuOpenFolder: 'Ouvrir le dossier d’étude',
    menuReload: 'Recharger',
    menuDevTools: 'Outils de développement',
    menuQuit: 'Quitter',
    loading: 'Ouverture de Tiwi…',
    keepMsg: 'Garder les cours de ta précédente installation ?',
    keepBtn: 'Les garder',
    startOverBtn: 'Recommencer',
    keepDetail: 'Les garder : Tiwi s’ouvre avec ces cours. Recommencer : la configuration repart du début. Dans les deux cas, rien n’est effacé.',
    workspaceUnavailable: 'Tiwi n’a pas pu créer ton dossier d’étude.',
    workspaceChoose: 'Choisir un autre dossier',
    workspaceDetail: 'Choisis un emplacement où Tiwi peut enregistrer tes cours, ou quitte Tiwi.',
    startupFailed: 'Tiwi n’a pas pu s’ouvrir.',
    startupHelp: 'Quitte Tiwi, puis rouvre l’application pour réessayer.',
    engineFailed: 'Le moteur de ton assistant s’est arrêté.',
    engineRestart: 'Pour le redémarrer, quitte Tiwi, puis rouvre l’application.',
    updateReady: 'prêt à être installé.',
    updateNow: 'Redémarrer',
    updateNews: 'Voir les nouveautés',
    updateLater: 'Plus tard',
    updateMove: 'est disponible. Glisse Tiwi dans le dossier Applications pour recevoir les mises à jour.',
    menuAbout: 'À propos de Tiwi',
    aboutVersion: 'Version installée\u00a0:',
    aboutLastCheck: 'Dernière vérification réussie des mises à jour\u00a0:',
    aboutNever: 'aucune pour l’instant',
    aboutManual: 'Cette installation ne vérifie pas les mises à jour toute seule.',
    aboutFailed: 'La dernière vérification n’a pas abouti. Vérifie ta connexion internet\u00a0; Tiwi réessaiera plus tard.',
    aboutLink: 'Téléchargement manuel\u00a0:',
    aboutDownloads: 'Ouvrir la page de téléchargement',
    aboutClose: 'Fermer',
    menuEdit: 'Édition',
    menuUndo: 'Annuler',
    menuRedo: 'Rétablir',
    menuCut: 'Couper',
    menuCopy: 'Copier',
    menuPaste: 'Coller',
    menuSelectAll: 'Tout sélectionner',
    pickFolderTitle: 'Choisir le dossier de ton espace Tiwi',
    overwriteTitle: 'Espace déjà existant',
    overwriteMsg: 'Ce dossier contient déjà un espace Tiwi.',
    overwriteDetail: 'Continuer écrasera src/term.config.ts, src/data/index.ts, les chapitres de départ et workspace-bundle.json.',
    cancel: 'Annuler',
    overwriteBtn: 'Écraser l’espace',
    errMissingTemplate: 'Les ressources du modèle intégré sont absentes. Recompile l’application desktop.',
    errCancelledOverwrite: 'Annulé\u00a0: l’espace existant n’a pas été modifié.',
    errOpenLoginFirst: 'Ouvre d’abord la fenêtre de connexion.',
    errLoginClosed: 'La fenêtre de connexion est fermée. Rouvre-la et connecte-toi d’abord.',
    errRunWizardFirst: 'Lance d’abord la configuration pour créer ton dossier d’étude.',
    errNoFilesSelected: 'Aucun fichier sélectionné.',
  },
};

function getDesktopLang() {
  try {
    const saved = readSavedConfig();
    if (saved && (saved.lang === 'fr' || saved.lang === 'en')) return saved.lang;
  } catch {
    // ignore config read failures
  }
  try {
    const loc = app.getLocale && app.getLocale();
    if (loc && loc.startsWith('fr')) return 'fr';
  } catch {
    // ignore locale lookup failures
  }
  return 'en';
}

function dt(key) {
  const lang = getDesktopLang();
  return DESKTOP_I18N[lang][key] || DESKTOP_I18N.en[key] || key;
}

let mainWindow = null;
let captureWindow = null;
let lmsWindow = null;
let lmsInitialOrigin = null;
let staticServer = null;
let serverPort = null;
let servedRoot = null;
let quitting = false;
const allowedSessionDirs = new Set();

const CAPTURE_URL = pathToFileURL(path.join(__dirname, 'capture.html')).href;

const MAX_LMS_FILES = 100;
const MAX_LMS_FILE_BYTES = 50 * 1024 * 1024;
const MAX_CATALOG_BUNDLE_BYTES = 5 * 1024 * 1024;
const MAX_JSON_DEPTH = 25;
const UNSAFE_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function openExternalIfSafe(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      shell.openExternal(parsed.href);
    }
  } catch {
    // Ignore malformed URLs
  }
}

function assertSafeJsonObject(value, depth = 0) {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('Catalog bundle exceeds maximum nesting depth.');
  }
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertSafeJsonObject(value[i], depth + 1);
    }
    return;
  }
  for (const key of Object.keys(value)) {
    if (UNSAFE_JSON_KEYS.has(key)) {
      throw new Error(`Unsafe key "${key}" is not allowed in catalog bundle.`);
    }
    assertSafeJsonObject(value[key], depth + 1);
  }
}

function isPrivateOrLocalHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::' || h === '0.0.0.0') {
    return true;
  }
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
    return isPrivateOrLocalHost(ipv4);
  }
  if (h.startsWith('::ffff:')) {
    return isPrivateOrLocalHost(h.slice('::ffff:'.length));
  }
  // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (/^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)) {
    return true;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function isBlockedLmsUrl(rawUrl, allowedOrigin) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return true;
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    return true;
  }
  if (
    allowedOrigin &&
    parsed.origin === allowedOrigin &&
    (parsed.protocol === 'https:' || parsed.protocol === 'http:')
  ) {
    return false;
  }
  return parsed.protocol !== 'https:';
}

async function fetchFollowingSafeRedirects(lmsSession, initialUrl, allowedOrigin, maxHops = 5) {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxHops; hop++) {
    if (isBlockedLmsUrl(currentUrl, allowedOrigin)) {
      throw new Error('BLOCKED_URL');
    }
    const res = await lmsSession.fetch(currentUrl, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (res.body && typeof res.body.cancel === 'function') {
        await res.body.cancel().catch(() => {});
      }
      if (!location || hop === maxHops) {
        throw new Error('TOO_MANY_REDIRECTS');
      }
      currentUrl = new URL(location, currentUrl).href;
      continue;
    }
    return { res, finalUrl: currentUrl };
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

function isCaptureSender(event) {
  try {
    return new URL(event.senderFrame?.url || '').href === CAPTURE_URL;
  } catch {
    return false;
  }
}

function isAppSender(event) {
  if (!serverPort) return false;
  try {
    const parsed = new URL(event.senderFrame?.url || '');
    return parsed.protocol === 'http:' && parsed.origin === `http://127.0.0.1:${serverPort}`;
  } catch {
    return false;
  }
}

function assertSender(event, predicate) {
  if (!predicate(event)) {
    throw new Error('Unauthorized IPC sender.');
  }
}

async function readResponseBounded(res, maxBytes) {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      if (res.body && typeof res.body.cancel === 'function') {
        await res.body.cancel().catch(() => {});
      }
      throw new Error('FILE_TOO_LARGE');
    }
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error('FILE_TOO_LARGE');
    }
    return Buffer.from(ab);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('FILE_TOO_LARGE');
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore if reader already released or errored
    }
  }
  return Buffer.concat(chunks, total);
}

function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function readSavedConfig() {
  try {
    const raw = fs.readFileSync(configPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSavedConfig(data) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(data, null, 2), 'utf8');
}

function getResourcePath(name) {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, name);
  }
  return path.join(__dirname, 'resources', name);
}

/** Courses were set up with the assistant on this computer: the engine runs beside Tiwi. */
function hasEngineData() {
  return fs.existsSync(path.join(app.getPath('userData'), 'exam', 'settings.json'));
}

/** The engine's setup was finished: there are courses to show. */
function isPrepared() {
  try {
    return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'exam', 'settings.json'), 'utf8')).step === 'done';
  } catch {
    return false;
  }
}

function resolveAppDistDir() {
  const saved = readSavedConfig();
  // A copy of the app built in the study folder is older than the engine: it would not know it
  if (!hasEngineData() && saved.workspacePath && typeof saved.workspacePath === 'string') {
    const copy = studyCopy(saved.workspacePath, getResourcePath('template'));
    if (copy) return copy;
  }
  return getResourcePath('app-dist');
}

function startStaticServer(rootDir, options = {}) {
  const ephemeral = Boolean(options.ephemeral);
  return new Promise((resolve, reject) => {
    if (staticServer && servedRoot === rootDir && serverPort && !ephemeral) {
      resolve(`http://127.0.0.1:${serverPort}/`);
      return;
    }

    const closeOld = () =>
      new Promise((done) => {
        if (!staticServer) return done();
        staticServer.close(() => done());
        staticServer = null;
        serverPort = null;
      });

    closeOld().then(() => {
      const safeRoot = path.resolve(rootDir);
      const server = http.createServer((req, res) => {
        const expectedHost = serverPort ? `127.0.0.1:${serverPort}` : null;
        if (!expectedHost || req.headers.host !== expectedHost) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        let reqUrl;
        let pathname;
        try {
          reqUrl = new URL(req.url || '/', `http://${expectedHost}`);
          pathname = decodeURIComponent(reqUrl.pathname);
        } catch {
          res.writeHead(400);
          res.end('Bad Request');
          return;
        }
        if (pathname === '/') pathname = '/index.html';

        if (reqUrl.pathname.startsWith('/api/')) {
          // The smoke window must use its isolated server, never start the student's engine.
          const target = options.smokeServer
            ? { state: 'ready', origin: options.smokeServer.origin }
            : { state: engine.wanted(), origin: engine.origin() };
          relayToEngine(req, res, target, `http://${expectedHost}`);
          return;
        }

        // Serve the study folder's bundle live, so a preview needs no build
        if (pathname === '/workspace-bundle.json') {
          const saved = options.smokeServer ? {} : readSavedConfig();
          const bundlePath = saved.workspacePath ? path.join(saved.workspacePath, 'workspace-bundle.json') : null;
          if (bundlePath && fs.existsSync(bundlePath)) {
            fs.readFile(bundlePath, (err, content) => {
              if (err) {
                res.writeHead(404);
                res.end('Not Found');
                return;
              }
              res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'no-store',
              });
              res.end(content);
            });
            return;
          }
          res.writeHead(404);
          res.end('Not Found');
          return;
        }

        const target = path.resolve(safeRoot, `.${pathname}`);
        if (target !== safeRoot && !target.startsWith(safeRoot + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        let filePath = target;
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(safeRoot, 'index.html');
        }

        let realRoot;
        let realFile;
        try {
          realRoot = fs.realpathSync(safeRoot);
          realFile = fs.realpathSync(filePath);
        } catch {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        if (!realFile.startsWith(realRoot + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        fs.readFile(realFile, (err, content) => {
          if (err) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          const ext = path.extname(realFile).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'no-cache',
          });
          res.end(content);
        });
      });

      const saved = readSavedConfig();
      const preferredPort = ephemeral
        ? 0
        : Number.isInteger(saved.serverPort) && saved.serverPort > 0 && saved.serverPort < 65536
          ? saved.serverPort
          : DEFAULT_SERVER_PORT;

      let triedFallback = false;
      const onError = (err) => {
        if (!ephemeral && !triedFallback && err && err.code === 'EADDRINUSE') {
          triedFallback = true;
          server.listen(0, '127.0.0.1');
          return;
        }
        reject(err);
      };

      server.on('error', onError);
      server.listen(preferredPort, '127.0.0.1', () => {
        server.off('error', onError);
        const addr = server.address();
        staticServer = server;
        servedRoot = safeRoot;
        serverPort = addr.port;
        if (!ephemeral && saved.serverPort !== serverPort) {
          writeSavedConfig({ ...saved, serverPort });
        }
        resolve(`http://127.0.0.1:${serverPort}/`);
      });
    });
  });
}

function slugifyCourseId(input) {
  const slug = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  if (!slug || !SLUG_RE.test(slug)) {
    throw new Error(`Invalid course code/id: "${input}"`);
  }
  return slug;
}

// Downloads can finish while the study desk is still loading or being reloaded.
let pendingUpdate;
function presentUpdate() {
  const contents = mainWindow?.webContents;
  if (pendingUpdate && contents &&
      isAppSender({ senderFrame: contents.mainFrame })) {
    contents.send('tiwi:update', pendingUpdate.offer);
  }
}

function showUpdate(offer) {
  if (pendingUpdate) return Promise.resolve(2);
  return new Promise((resolve) => {
    pendingUpdate = { offer, resolve };
    if (!mainWindow?.webContents.isLoadingMainFrame()) presentUpdate();
  });
}

/** The language chosen inside the app: the menus and the update window follow it. */
ipcMain.on('tiwi:lang', (event, lang) => {
  if (!isAppSender(event) || (lang !== 'fr' && lang !== 'en')) return;
  const saved = readSavedConfig();
  if (saved.lang === lang) return;
  writeSavedConfig({ ...saved, lang });
  buildMenu();
});

ipcMain.on('tiwi:theme', (event, theme) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      !isAppSender(event) || !['light', 'dark', 'system'].includes(theme)) return;
  if (nativeTheme.themeSource === theme) return;
  nativeTheme.themeSource = theme;
  writeSavedConfig({ ...readSavedConfig(), theme });
});

ipcMain.on('tiwi:update-choice', (event, choice) => {
  if (!pendingUpdate || event.sender !== mainWindow?.webContents ||
      event.senderFrame !== event.sender.mainFrame || !isAppSender(event) || ![0, 1, 2].includes(choice)) return;
  pendingUpdate.resolve(choice);
  pendingUpdate = null;
});

function ensureMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 560,
    title: 'Tiwi',
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#063136' : '#FCF5E7',
    webPreferences: {
      preload: path.join(__dirname, 'preload-app.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfSafe(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    // A student may still be using an older build of their workspace.
    if (url === RESET_URL || url === 'kibo://reset') {
      event.preventDefault();
      resetTiwi().catch((error) => dialog.showErrorBox(dt('menuReset'), error.message));
      return;
    }
    let allowed = false;
    try {
      const parsed = new URL(url);
      allowed = Boolean(serverPort) && parsed.protocol === 'http:' && parsed.origin === `http://127.0.0.1:${serverPort}`;
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
      openExternalIfSafe(url);
    }
  });

  // Leaving the setup page ends it
  win.webContents.on('did-navigate-in-page', (_event, url) => {
    if (!readSavedConfig().setupPending || url.includes('#/start')) return;
    writeSavedConfig({ ...readSavedConfig(), setupPending: false });
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  mainWindow = win;
  win.webContents.on('did-finish-load', presentUpdate);
  return win;
}

function examFiles() {
  return path.join(getResourcePath('exam'), 'server.mjs');
}

function startExam(dataDir, logFile, onExit) {
  return startExamServer({ execPath: process.execPath, serverFile: examFiles(), dataDir, logFile, onExit });
}

const engineLog = () => path.join(app.getPath('logs'), 'exam.log');

/** Without its engine Tiwi goes on: it is started again, and the student is told when that stops working. */
const engine = keepEngine({
  start: (onExit) => startExam(path.join(app.getPath('userData'), 'exam'), engineLog(), onExit),
  onGiveUp: (error) => {
    console.error(error.message, engineLog());
    dialog.showErrorBox(dt('engineFailed'), dt('engineRestart'));
  },
});

async function resetTiwi() {
  const options = {
    type: 'question',
    buttons: [dt('cancel'), dt('resetBtn')],
    defaultId: 0,
    cancelId: 0,
    message: dt('resetMsg'),
    detail: dt('resetDetail'),
  };
  // On a Mac the menu stays when every window is closed
  const { response } = await (mainWindow ? dialog.showMessageBox(mainWindow, options) : dialog.showMessageBox(options));
  if (response !== 1) return;
  await engine.stop();
  setAside(path.join(app.getPath('userData'), 'exam'));
  writeSavedConfig(afterReset(readSavedConfig()));
  await openSetup();
}

/** Where the app keeps the courses of a student without an exam to prepare, and Moodle's documents. */
async function ensureWorkspace() {
  const saved = readSavedConfig();
  if (saved.workspacePath && fs.existsSync(saved.workspacePath)) return saved.workspacePath;
  let parent = app.getPath('documents');
  for (;;) {
    const folder = freshFolder(path.join(parent, 'Tiwi'));
    try {
      fs.mkdirSync(folder, { recursive: true });
    } catch (error) {
      console.error(error.message);
      const message = {
        type: 'error',
        message: dt('workspaceUnavailable'),
        detail: dt('workspaceDetail'),
        buttons: [dt('workspaceChoose'), dt('menuQuit')],
        defaultId: 0,
        cancelId: 1,
      };
      const { response } = await (mainWindow ? dialog.showMessageBox(mainWindow, message) : dialog.showMessageBox(message));
      if (response !== 0) {
        app.quit();
        return;
      }
      const picker = { title: dt('pickFolderTitle'), properties: ['openDirectory', 'createDirectory'] };
      const { canceled, filePaths } = await (mainWindow ? dialog.showOpenDialog(mainWindow, picker) : dialog.showOpenDialog(picker));
      if (!canceled) parent = filePaths[0];
      continue;
    }
    writeSavedConfig({ ...readSavedConfig(), workspacePath: folder, saveConfirmed: true });
    return folder;
  }
}

/** A folder left by an older version would open the app without a word: asked once. */
async function askToKeep() {
  const saved = readSavedConfig();
  const { response } = await dialog.showMessageBox({
    type: 'question',
    buttons: [dt('keepBtn'), dt('startOverBtn')],
    defaultId: 0,
    cancelId: 0,
    message: dt('keepMsg'),
    detail: `${dt('keepDetail')}\n\n${saved.workspacePath}`,
  });
  if (response === 0) {
    writeSavedConfig({ ...saved, saveConfirmed: true });
    return loadApp();
  }
  writeSavedConfig(afterReset(saved));
  return openSetup();
}

async function loadApp(page = '') {
  writeSavedConfig({ ...readSavedConfig(), mode: 'app', setupPending: page === '#/start' });
  const distDir = resolveAppDistDir();
  const url = await startStaticServer(distDir);
  // Not waited for: Tiwi opens at once, the courses of the engine follow
  // For everyone: the assistant, the connections and the search of courses live in it
  engine.ensure().catch((error) => console.error(error.message));
  const win = ensureMainWindow();
  await win.loadURL(`${url}?lang=${getDesktopLang()}${page}`);
}

/** The first setup, inside Tiwi. It comes back at the next launch until the student leaves it. */
async function openSetup() {
  if (!await ensureWorkspace()) return;
  if (engine.state() !== 'ready') {
    const loading = `<!doctype html><html lang="${getDesktopLang()}"><meta charset="utf-8"><title>Tiwi</title>
      <style>:root{color-scheme:light dark}body{margin:0;height:100vh;display:grid;place-content:center;font:16px system-ui;background:light-dark(#fcf5e7,#063136);color:light-dark(#143f43,#fff1d9)}</style>
      <body>${dt('loading')}</body></html>`;
    await ensureMainWindow().loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loading)}`);
  }
  // Without its engine Tiwi still opens; loadApp and the window try again
  await engine.ensure().catch((error) => console.error(error.message));
  await loadApp('#/start');
}

function openCaptureWindow() {
  if (captureWindow && !captureWindow.isDestroyed()) {
    captureWindow.focus();
    return;
  }
  captureWindow = new BrowserWindow({
    width: 820,
    height: 760,
    minWidth: 640,
    minHeight: 500,
    title: dt('captureTitle'),
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#063136' : '#FCF5E7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      // The page follows the application's language; its address stays the one the sender checks expect
      additionalArguments: [`--tiwi-lang=${getDesktopLang()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  captureWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  captureWindow.webContents.on('will-navigate', (event, url) => {
    let allowed = false;
    try {
      const parsed = new URL(url);
      allowed = parsed.href === CAPTURE_URL;
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
    }
  });
  captureWindow.loadFile(path.join(__dirname, 'capture.html'));
  captureWindow.on('closed', () => {
    captureWindow = null;
  });
}

function sanitizeFilename(rawName, fallbackExt = '') {
  let clean = String(rawName || 'file')
    .replace(/[\r\n]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  if (!clean) clean = 'download';
  if (fallbackExt && !path.extname(clean)) clean += fallbackExt;
  return clean;
}

function buildMenu() {
  const template = [
    {
      label: 'Tiwi',
      submenu: [
        {
          label: dt('menuAbout'),
          click: () =>
            showAbout({ app, dialog, dt, lang: getDesktopLang(), window: mainWindow, openExternal: openExternalIfSafe })
              .catch((error) => dialog.showErrorBox(dt('menuAbout'), error.message)),
        },
        { type: 'separator' },
        {
          label: dt('menuReset'),
          click: () => resetTiwi().catch((error) => dialog.showErrorBox(dt('menuReset'), error.message)),
        },
        {
          label: dt('menuCapture'),
          click: () => openCaptureWindow(),
        },
        {
          label: dt('menuOpenFolder'),
          click: async () => {
            const folder = await ensureWorkspace();
            if (folder) await shell.openPath(folder);
          },
        },
        { type: 'separator' },
        { label: dt('menuReload'), role: 'reload' },
        { label: dt('menuDevTools'), role: 'toggleDevTools' },
        { type: 'separator' },
        { label: dt('menuQuit'), role: 'quit' },
      ],
    },
    {
      label: dt('menuEdit'),
      submenu: [
        { role: 'undo', label: dt('menuUndo') },
        { role: 'redo', label: dt('menuRedo') },
        { type: 'separator' },
        { role: 'cut', label: dt('menuCut') },
        { role: 'copy', label: dt('menuCopy') },
        { role: 'paste', label: dt('menuPaste') },
        { role: 'selectAll', label: dt('menuSelectAll') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const screen = startScreen(readSavedConfig(), isPrepared());
  const open = screen === 'app' ? loadApp : screen === 'ask' ? askToKeep : openSetup;
  return open().catch((error) => {
    console.error(error.message);
    dialog.showErrorBox(dt('startupFailed'), dt('startupHelp'));
    app.quit();
  });
}

function waitForWindowLoad(win, loadFn, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(arg);
    };
    const timer = setTimeout(() => finish(reject, new Error('Timed out waiting for window load')), timeoutMs);
    win.webContents.once('did-finish-load', () => finish(resolve));
    win.webContents.once('did-fail-load', (_event, code, desc, url) =>
      finish(reject, new Error(`did-fail-load (${code}) ${desc} at ${url}`))
    );
    win.webContents.once('render-process-gone', (_event, details) =>
      finish(reject, new Error(`render-process-gone: ${details.reason}`))
    );
    Promise.resolve()
      .then(loadFn)
      .catch((err) => finish(reject, err));
  });
}

async function runSmokeTest() {
  const required = [
    path.join(getResourcePath('app-dist'), 'index.html'),
    path.join(getResourcePath('template'), 'package.json'),
    path.join(getResourcePath('template'), 'skills', 'tiwi', 'SKILL.md'),
    examFiles(),
  ];
  for (const file of required) {
    if (!fs.existsSync(file)) {
      throw new Error(`Missing bundled resource: ${file}`);
    }
  }

  const canvas = path.join(getResourcePath('exam'), 'node_modules/@napi-rs/canvas');
  execFileSync(process.execPath, ['-e', `require(${JSON.stringify(canvas)}).createCanvas(2, 2)`], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 20_000 });
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-smoke-'));
  try {
    const smokeServer = await startExam(data, path.join(data, 'exam.log'));
    try {
      const url = await startStaticServer(getResourcePath('app-dist'), { ephemeral: true, smokeServer });
      const status = await fetch(new URL('/api/status', url));
      if (!status.ok) throw new Error(`The engine answered HTTP ${status.status}`);
      await smokeTestWindow(url);
    } finally {
      staticServer?.close();
      await smokeServer.stop();
    }
  } finally {
    // Windows holds the folder a moment after the engine has ended
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

async function smokeTestWindow(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Local static server returned HTTP ${res.status}`);
  }
  const html = await res.text();
  if (!html.includes('<div id="root">')) {
    throw new Error('Served index.html missing <div id="root">');
  }

  const appWin = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-app.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  try {
    await waitForWindowLoad(appWin, () => appWin.loadURL(url));
    await new Promise((r) => setTimeout(r, 800));
    const rootLen = await appWin.webContents.executeJavaScript(
      'document.getElementById("root")?.innerHTML.length || 0',
      true
    );
    if (!Number.isFinite(rootLen) || rootLen <= 0) {
      throw new Error('React app did not render content inside #root');
    }
  } finally {
    if (!appWin.isDestroyed()) appWin.destroy();
  }
}

ipcMain.handle('atelier:open-folder', async (event, dir) => {
  assertSender(event, (ev) => isCaptureSender(ev));
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) return false;
  let realDir;
  try {
    realDir = fs.realpathSync(dir);
    if (!fs.statSync(realDir).isDirectory()) return false;
  } catch {
    return false;
  }
  const saved = readSavedConfig();
  const candidates = [...allowedSessionDirs];
  if (saved.workspacePath && typeof saved.workspacePath === 'string') {
    candidates.push(saved.workspacePath);
  }
  const allowed = candidates.some((root) => {
    try {
      const realRoot = fs.realpathSync(root);
      return realDir === realRoot || realDir.startsWith(realRoot + path.sep);
    } catch {
      return false;
    }
  });
  if (!allowed) return false;
  await shell.openPath(realDir);
  return true;
});

ipcMain.handle('atelier:open-capture', (event) => {
  assertSender(event, (ev) => isAppSender(ev));
  openCaptureWindow();
  return true;
});

ipcMain.handle('atelier:save-pdf', (event, name) => {
  assertSender(event, isAppSender);
  const window = BrowserWindow.fromWebContents(event.sender);
  return savePdf({
    contents: event.sender,
    name,
    dir: app.getPath('documents'),
    ask: (defaultPath) => dialog.showSaveDialog(window, { defaultPath, filters: [{ name: 'PDF', extensions: ['pdf'] }] }),
    write: (file, data) => fs.promises.writeFile(file, data),
  });
});

ipcMain.handle('atelier:read-calendar', async (event, url) => {
  assertSender(event, isAppSender);
  // Copied from functions/lib by desktop/scripts/stage-template.mjs.
  const { readCalendar } = await import('./resources/calendar-reader.mjs');
  const addresses = async (name) => (await lookup(name, { all: true })).map((found) => found.address);
  return readCalendar(url, { lookup: addresses });
});

ipcMain.handle('atelier:save-catalog-bundle', (event, jsonText, expectedText) => {
  assertSender(event, (ev) => isAppSender(ev));
  const saved = readSavedConfig();
  if (!saved.workspacePath || typeof jsonText !== 'string') return { ok: false, reason: 'no-workspace' };
  if (Buffer.byteLength(jsonText, 'utf8') > MAX_CATALOG_BUNDLE_BYTES) {
    throw new Error('Catalog bundle exceeds 5 MB limit.');
  }
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || parsed.kind !== 'term-bundle' || !Array.isArray(parsed.courses)) {
    throw new Error('Invalid catalog bundle.');
  }
  assertSafeJsonObject(parsed);
  // Without a string, the app saw no workspace file.
  return saveBundle(saved.workspacePath, jsonText, typeof expectedText === 'string' ? expectedText : null);
});

ipcMain.handle('atelier:lms-get-courses', (event) => {
  assertSender(event, isCaptureSender);
  const saved = readSavedConfig();
  if (!saved.workspacePath) return [];
  const bundlePath = path.join(saved.workspacePath, 'workspace-bundle.json');
  if (!fs.existsSync(bundlePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
    return Array.isArray(parsed.courses)
      ? parsed.courses.map((c) => ({ id: c.id, code: c.code, title: c.title }))
      : [];
  } catch {
    return [];
  }
});

ipcMain.handle('atelier:lms-open', async (event, url) => {
  assertSender(event, isCaptureSender);
  if (typeof url !== 'string') return { ok: false, reason: 'invalid' };
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { ok: false, reason: 'invalid' };
  if (isPrivateOrLocalHost(parsed.hostname)) return { ok: false, reason: 'blocked' };

  lmsInitialOrigin = parsed.origin;
  if (lmsWindow) {
    lmsWindow.hide();
  } else {
    const ephemeralSession = session.fromPartition('lms-capture-ephemeral');
    lmsWindow = new BrowserWindow({
      width: 1080,
      height: 760,
      title: dt('lmsLoginTitle'),
      show: false,
      webPreferences: {
        session: ephemeralSession,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    lmsWindow.webContents.setWindowOpenHandler(({ url: targetUrl, disposition }) => {
      if (disposition === 'foreground-tab' || disposition === 'background-tab' || disposition === 'new-window') {
        openExternalIfSafe(targetUrl);
      }
      return { action: 'deny' };
    });
    const blockUnsafeNav = (navEvent, navUrl) => {
      if (isBlockedLmsUrl(navUrl, lmsInitialOrigin)) navEvent.preventDefault();
    };
    lmsWindow.webContents.on('will-navigate', blockUnsafeNav);
    lmsWindow.webContents.on('will-redirect', blockUnsafeNav);
    const id = lmsWindow.id;
    lmsWindow.on('closed', () => {
      ephemeralSession.clearStorageData().catch(() => {});
      ephemeralSession.clearCache().catch(() => {});
      lmsWindow = null;
      lmsInitialOrigin = null;
      captureWindow?.webContents.send('atelier:lms-closed', id);
    });
  }
  const win = lmsWindow;
  try {
    await win.loadURL(parsed.href);
  } catch {
    if (!win.isDestroyed()) win.destroy();
    return { ok: false, reason: 'unreachable' };
  }
  if (win.isDestroyed()) return { ok: false, reason: 'unreachable' };
  win.show();
  return { ok: true, id: win.id };
});

ipcMain.handle('atelier:lms-scan', async (event) => {
  assertSender(event, isCaptureSender);
  if (!lmsWindow || lmsWindow.isDestroyed()) {
    throw new Error(dt('errOpenLoginFirst'));
  }
  const result = await lmsWindow.webContents.executeJavaScript(`(() => {
    const seen = new Set();
    const links = [];
    const extRe = /\\.(pdf|pptx|ppt|docx|doc|ipynb|md|txt|zip)(\\?|#|$)/i;
    const modRe = /(mod\\/resource\\/view\\.php|pluginfile\\.php)/i;
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.href;
      if (!/^https?:\\/\\//i.test(href) || seen.has(href)) continue;
      if (!extRe.test(href) && !modRe.test(href)) continue;
      seen.add(href);
      const label = (a.innerText || a.title || href.split('/').pop() || 'file').replace(/\\s+/g, ' ').trim().slice(0, 120);
      links.push({ url: href, label: label || href });
      if (links.length >= ${MAX_LMS_FILES}) break;
    }
    const notes = (document.body ? document.body.innerText : '').replace(/\\s+\\n/g, '\\n').trim().slice(0, 4000);
    return { title: document.title || '', url: location.href, links, notes };
  })()`, true);
  return result;
});

ipcMain.handle('atelier:lms-download', async (event, payload) => {
  assertSender(event, isCaptureSender);
  if (!lmsWindow || lmsWindow.isDestroyed()) {
    throw new Error(dt('errLoginClosed'));
  }
  const saved = readSavedConfig();
  if (!saved.workspacePath) {
    throw new Error(dt('errRunWizardFirst'));
  }
  const courseId = slugifyCourseId(payload?.courseId || 'general');
  const items = Array.isArray(payload?.items) ? payload.items.slice(0, MAX_LMS_FILES) : [];
  if (!items.length) throw new Error(dt('errNoFilesSelected'));

  const rawDir = path.join(saved.workspacePath, 'sources', courseId, 'raw');
  const preDir = path.join(saved.workspacePath, 'sources', courseId, 'preprocessed');
  fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(preDir, { recursive: true });

  const lmsSession = lmsWindow.webContents.session;
  const safeRawRoot = path.resolve(rawDir);
  let downloaded = 0;
  const failed = [];

  for (const item of items) {
    const url = String(item?.url || '').trim();
    if (isBlockedLmsUrl(url, lmsInitialOrigin)) {
      failed.push(item?.label || url);
      continue;
    }
    try {
      const isModResource = /mod\/resource\/view\.php/i.test(url);
      let fetchUrl = url;
      if (isModResource) {
        const parsed = new URL(url);
        if (parsed.searchParams.get('redirect') !== '1') {
          parsed.searchParams.set('redirect', '1');
          fetchUrl = parsed.toString();
        }
      }
      if (isBlockedLmsUrl(fetchUrl, lmsInitialOrigin)) {
        failed.push(item.label || url);
        continue;
      }
      let resolvedUrl = fetchUrl;
      let { res, finalUrl } = await fetchFollowingSafeRedirects(lmsSession, fetchUrl, lmsInitialOrigin);
      resolvedUrl = finalUrl;
      if (!res.ok) {
        failed.push(item.label || url);
        continue;
      }
      let contentType = (res.headers.get('content-type') || '').toLowerCase();
      let buf;
      if (isModResource && contentType.includes('text/html')) {
        const htmlBuf = await readResponseBounded(res, MAX_LMS_FILE_BYTES);
        const html = htmlBuf.toString('utf8');
        const match = /https?:\/\/[^"'\s<>]+pluginfile\.php[^"'\s<>]+/i.exec(html);
        const directUrl = match ? match[0].replace(/&amp;/gi, '&') : '';
        if (directUrl) {
          if (isBlockedLmsUrl(directUrl, lmsInitialOrigin)) {
            failed.push(item.label || url);
            continue;
          }
          const next = await fetchFollowingSafeRedirects(lmsSession, directUrl, lmsInitialOrigin);
          res = next.res;
          resolvedUrl = next.finalUrl;
          if (!res.ok) {
            failed.push(item.label || url);
            continue;
          }
          contentType = (res.headers.get('content-type') || '').toLowerCase();
          buf = await readResponseBounded(res, MAX_LMS_FILE_BYTES);
        } else {
          buf = htmlBuf;
        }
      } else {
        buf = await readResponseBounded(res, MAX_LMS_FILE_BYTES);
      }
      const cd = res.headers.get('content-disposition') || '';
      const cdMatch = /filename\*?=(?:UTF-8'')?"?([^";\r\n]+)"?/i.exec(cd);
      const urlPathName = path.basename(new URL(resolvedUrl).pathname) || 'download';
      const rawName = cdMatch ? decodeURIComponent(cdMatch[1]) : urlPathName;
      const fallbackExt = contentType.includes('pdf') ? '.pdf' : contentType.includes('html') ? '.html' : '';
      let fileName = sanitizeFilename(rawName, fallbackExt);
      const ext = path.extname(fileName);
      const stem = ext ? fileName.slice(0, -ext.length) : fileName;
      let suffix = 2;
      while (fs.existsSync(path.resolve(safeRawRoot, fileName))) {
        fileName = `${stem}_${suffix}${ext}`;
        suffix++;
      }
      const dest = path.resolve(safeRawRoot, fileName);
      if (!dest.startsWith(safeRawRoot + path.sep)) {
        failed.push(item.label || url);
        continue;
      }
      fs.writeFileSync(dest, buf);
      downloaded++;
    } catch (err) {
      if (err && err.message === 'FILE_TOO_LARGE') {
        failed.push(`${item.label || url} (over 50 MB)`);
      } else {
        failed.push(item.label || url);
      }
    }
  }

  const processed = await preprocessCourseFolder(rawDir, preDir, {
    pageTitle: String(payload?.pageTitle || ''),
    pageUrl: String(payload?.pageUrl || ''),
    pageNotes: String(payload?.pageNotes || ''),
  });

  return {
    ok: true,
    downloaded,
    failed,
    rawDir,
    preDir,
    indexFile: processed.indexFile,
    aiBundleFile: processed.aiBundleFile,
  };
});

app.whenReady().then(async () => {
  if (IS_SMOKE_TEST) {
    try {
      await runSmokeTest();
      console.log('[smoke-test] PASS');
      app.exit(0);
    } catch (err) {
      console.error(`[smoke-test] FAIL: ${err && err.message ? err.message : String(err)}`);
      app.exit(1);
    }
    return;
  }

  // Two windows would run two engines on the same files
  if (!app.requestSingleInstanceLock()) return app.quit();
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });

  if (process.platform === 'linux' && process.env.APPIMAGE && !IS_SMOKE_TEST) {
    try {
      installLinuxAppImage({ appImagePath: process.env.APPIMAGE, iconSourcePath: APP_ICON, version: app.getVersion() });
    } catch (err) {
      console.error('Linux AppImage install failed:', err && err.message ? err.message : String(err));
    }
  }

  const { theme } = readSavedConfig();
  if (theme === 'light' || theme === 'dark') nativeTheme.themeSource = theme;
  buildMenu();
  await createWindow();
  if (quitting) return;
  startUpdates({ app, dialog, dt, getDesktopLang, showUpdate, openExternal: openExternalIfSafe });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  quitting = true;
  void engine.stop();
});

app.on('window-all-closed', () => {
  if (IS_SMOKE_TEST) return;
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
