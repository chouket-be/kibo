const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

async function launch(t, locale, response, theme) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-workspace-'));
  if (theme) fs.writeFileSync(path.join(profile, 'config.json'), JSON.stringify({ theme }));
  const documents = path.join(profile, 'Documents');
  const chosen = path.join(profile, 'Study');
  fs.mkdirSync(documents);
  fs.mkdirSync(chosen);
  const mkdir = fs.mkdirSync;
  t.mock.method(fs, 'mkdirSync', (folder, options) => {
    if (folder === path.join(documents, 'Tiwi')) {
      throw Object.assign(new Error(`EACCES: ${folder}`), { code: 'EACCES' });
    }
    return mkdir(folder, options);
  });
  t.mock.method(console, 'error', () => {});

  const messages = [];
  const errors = [];
  const loaded = Promise.withResolvers();
  const openingTheme = Promise.withResolvers();
  const nativeTheme = { themeSource: 'system' };
  const app = Object.assign(new EventEmitter(), {
    getPath: (key) => key === 'documents' ? documents : profile,
    getLocale: () => locale,
    setDesktopName() {},
    setAppUserModelId() {},
    whenReady: () => Promise.resolve(),
    requestSingleInstanceLock: () => true,
    quit() { this.emit('before-quit'); },
  });
  const quit = t.mock.method(app, 'quit');
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {} });
    isDestroyed() { return false; }
    async loadURL(url) {
      if (url.startsWith('data:')) openingTheme.resolve(nativeTheme.themeSource);
      if (url.startsWith('http:')) loaded.resolve(url);
    }
  }
  const electron = {
    app, BrowserWindow, nativeTheme,
    dialog: {
      showErrorBox: (...args) => errors.push(args),
      showMessageBox: async (options) => (messages.push(options), { response }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [chosen] }),
    },
    ipcMain: { on() {}, handle() {} },
    Menu: { buildFromTemplate: (template) => template, setApplicationMenu() {} },
  };
  const load = Module._load;
  const main = require.resolve('../main.cjs');
  t.after(() => {
    app.emit('window-all-closed');
    delete require.cache[main];
    fs.rmSync(profile, { recursive: true, force: true });
  });
  Module._load = function (file, ...args) {
    if (file === 'electron') return electron;
    if (file === './exam-server.cjs') return { startExamServer: async () => ({ stop() {} }) };
    return load.call(this, file, ...args);
  };
  try { require(main); } finally { Module._load = load; }
  await new Promise(setImmediate);
  return { chosen, errors, loaded: loaded.promise, messages, openingTheme: openingTheme.promise, profile, quit };
}

test('a French student can pick a writable folder and reach setup when Documents denies writes', { timeout: 3000 }, async (t) => {
  const { chosen, errors, loaded, messages, profile, quit } = await launch(t, 'fr-FR', 0);
  assert.match(messages[0]?.message ?? '', /dossier d’étude/);
  assert.match(messages[0].buttons[0], /Choisir un autre dossier/);
  assert.match(await loaded, /\?lang=fr#\/start$/);
  const saved = JSON.parse(fs.readFileSync(path.join(profile, 'config.json'), 'utf8'));
  assert.equal(saved.workspacePath, path.join(chosen, 'Tiwi'));
  assert.ok(fs.statSync(saved.workspacePath).isDirectory());
  assert.deepEqual(errors, []);
  assert.equal(quit.mock.callCount(), 0);
});

test('the opening screen honors the app’s saved Night preference before any app page loads', async (t) => {
  const { openingTheme } = await launch(t, 'fr-FR', 0, 'dark');
  assert.equal(await openingTheme, 'dark');
});

test('an English student can quit cleanly after Documents denies writes', async (t) => {
  const { errors, messages, quit } = await launch(t, 'en-US', 1);
  assert.match(messages[0]?.message ?? '', /study folder/);
  assert.equal(messages[0].buttons[1], 'Quit');
  assert.equal(quit.mock.callCount(), 1);
  assert.deepEqual(errors, []);
});
