const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');

const desktop = path.join(__dirname, '..');

test('an unreachable Moodle address never shows or leaves behind a blank login window', async (t) => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-capture-'));
  const handlers = new Map();
  const load = Promise.withResolvers();
  let login;
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {} });
    constructor({ show = true }) {
      super();
      login = this;
      this.visible = show;
    }
    loadURL() { return load.promise; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  const electron = {
    app: Object.assign(new EventEmitter(), {
      getPath: () => profile, getLocale: () => 'fr', setDesktopName() {}, setAppUserModelId() {},
      whenReady: () => new Promise(() => {}),
    }),
    BrowserWindow,
    ipcMain: { on() {}, handle: (name, handler) => handlers.set(name, handler) },
    session: { fromPartition: () => ({ clearStorageData: async () => {}, clearCache: async () => {} }) },
  };
  const main = require.resolve('../main.cjs');
  t.after(() => {
    delete require.cache[main];
    fs.rmSync(profile, { recursive: true, force: true });
  });
  const original = Module._load;
  const restore = t.mock.method(Module, '_load', function (file, ...args) {
    return file === 'electron' ? electron : original.call(this, file, ...args);
  });
  try { require(main); } finally { restore.mock.restore(); }

  const capture = { senderFrame: { url: pathToFileURL(path.join(desktop, 'capture.html')).href } };
  const result = handlers.get('atelier:lms-open')(capture, 'https://moodle.example.invalid/').catch((error) => error);
  const wasVisibleDuringLoad = login.visible;
  load.reject(new Error('ERR_NAME_NOT_RESOLVED'));
  const outcome = await result;
  assert.equal(wasVisibleDuringLoad, false);
  assert.equal(login.destroyed, true);
  assert.deepEqual(outcome, { ok: false, reason: 'unreachable' });
});

function capturePage({ lmsOpen = async () => ({ ok: true, id: 7 }), lmsScan }) {
  class Element {
    constructor(id) { this.id = id; this.hidden = id === 'links-wrap' || id === 'error-box'; }
    dataset = {};
    addEventListener(_type, click) { this.click = click; }
    append() {}
    appendChild() {}
    scrollIntoView() {}
    querySelector() { return this.message ??= {}; }
  }
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const document = { documentElement: {}, getElementById: element, createElement: element, querySelectorAll: () => [] };
  element('lms-url').value = 'https://moodle.example.invalid';
  element('scan-btn').disabled = true;
  let closed;
  const atelierInstaller = { lang: 'fr', lmsOpen, lmsScan, onLmsClosed: (fn) => { closed = fn; } };
  vm.runInNewContext(fs.readFileSync(path.join(desktop, 'capture.js'), 'utf8'), { document, window: { atelierInstaller } });
  return { element, closeLogin: () => closed?.(7) };
}

const scanResult = { title: 'Cours', links: [{ url: 'https://moodle.example.invalid/lire.pdf', label: 'Lire' }] };

test('closing the Moodle login clears the old links and discards a pending scan', async () => {
  const next = Promise.withResolvers();
  let scans = 0;
  const page = capturePage({ lmsScan: () => ++scans === 1 ? scanResult : next.promise });
  const scan = page.element('scan-btn');
  const links = page.element('links-wrap');
  await page.element('open-login-btn').click();
  await scan.click();
  assert.equal(links.hidden, false);
  const pending = scan.click();
  page.closeLogin();
  next.resolve(scanResult);
  await pending;
  assert.equal(scan.disabled, true);
  assert.equal(links.hidden, true);
  assert.match(page.element('scan-meta').textContent, /fermée/);
});

test('a French capture shows a recovery hint rather than the technical Electron error', async () => {
  const page = capturePage({ lmsOpen: async () => { throw new Error("Error invoking remote method: ERR_NAME_NOT_RESOLVED"); } });
  await page.element('open-login-btn').click();
  const error = page.element('error-box');
  assert.equal(error.hidden, false);
  assert.match(error.message.textContent, /Vérifie l’adresse/);
  assert.doesNotMatch(error.message.textContent, /remote method|ERR_NAME/);
});
