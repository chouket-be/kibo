const assert = require('node:assert');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

/** A fresh updates.cjs on a pretended system, whose release channel answers what `channel` says. */
async function launch(t, platform, channel, userData = fs.mkdtempSync(path.join(os.tmpdir(), 'about-'))) {
  const load = Module._load;
  const real = { platform: process.platform, appImage: process.env.APPIMAGE };
  const boxes = [];
  const errors = t.mock.method(console, 'error', () => {});
  t.after(() => {
    Module._load = load;
    Object.defineProperty(process, 'platform', { value: real.platform });
    if (real.appImage === undefined) delete process.env.APPIMAGE;
    else process.env.APPIMAGE = real.appImage;
    fs.rmSync(userData, { recursive: true, force: true });
  });
  Module._load = function (request, ...rest) {
    if (request === 'electron-updater') return { autoUpdater: { on() {}, checkForUpdates: channel } };
    if (request === './update-mac.cjs') return { readUpdate: channel };
    return load.call(this, request, ...rest);
  };
  Object.defineProperty(process, 'platform', { value: platform });
  process.env.APPIMAGE = '/tmp/Tiwi.AppImage';
  delete require.cache[require.resolve('../updates.cjs')];
  const updates = require('../updates.cjs');
  const app = { isPackaged: true, getPath: () => userData, getVersion: () => '2.6.0' };
  const dialog = { showMessageBox: async (box) => (boxes.push(box), { response: 0 }) };
  updates.startUpdates({ app, dialog, dt: (key) => key, openExternal() {} });
  await new Promise((resolve) => setImmediate(resolve));
  const about = async (response = 0) => {
    const opened = [];
    let box;
    await updates.showAbout({
      app, lang: 'fr', dt: (key) => key, openExternal: (url) => opened.push(url),
      dialog: { showMessageBox: async (options) => ((box = options), { response }) },
    });
    return { detail: box.detail, opened };
  };
  return { about, boxes, errors, userData };
}

const offline = async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); };

for (const platform of ['win32', 'linux', 'darwin']) {
  test(`${platform}: offline stays silent and About explains it`, async (t) => {
    const { about, boxes, errors } = await launch(t, platform, offline);
    const { detail } = await about();
    assert.equal(boxes.length, 0);
    assert.equal(errors.mock.callCount(), 1);
    assert.match(detail, /aboutVersion 2\.6\.0/);
    assert.match(detail, /aboutNever/);
    assert.match(detail, /aboutFailed/);
    assert.doesNotMatch(detail, /aboutManual/);
  });

  test(`${platform}: a successful check is dated and survives an offline restart`, async (t) => {
    const online = await launch(t, platform, async () => null);
    const first = (await online.about()).detail;
    assert.doesNotMatch(first, /aboutNever|aboutFailed/);
    const later = await launch(t, platform, offline, online.userData);
    const line = (detail) => detail.split('\n').find((text) => text.startsWith('aboutLastCheck'));
    assert.equal(line((await later.about()).detail), line(first));
  });
}

test('the download page opens only when asked', async (t) => {
  const { about } = await launch(t, 'win32', offline);
  assert.deepEqual((await about(0)).opened, []);
  assert.deepEqual((await about(1)).opened, ['https://github.com/chouket-be/tiwi/releases/latest']);
});
