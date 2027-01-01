/** Looks for a newer Tiwi, downloads it and proposes to restart. */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { updateSummary } = require('./update-summary.cjs');
const { download, readUpdate, replaceable, swap, unpackedApp } = require('./update-mac.cjs');

const RELEASES = 'https://github.com/chouket-be/tiwi/releases';
const EVERY = 6 * 3600_000;
const NEWS = 'https://tiwi.chouket.be/nouveautes.html';

// A page rather than a file: it stays right whatever the next release names its installers
const DOWNLOADS_PAGE = `${RELEASES}/latest`;

// About shows these: failures stay silent otherwise
let automatic = false;
let failed = false;

const checkFile = (app) => path.join(app.getPath('userData'), 'update-check.json');

function lastCheck(app) {
  try {
    const at = new Date(JSON.parse(fs.readFileSync(checkFile(app), 'utf8')).at);
    return Number.isNaN(at.getTime()) ? null : at;
  } catch {
    return null;
  }
}

/** Runs the question to the release channel, and remembers when it last got an answer. */
async function look(app, question) {
  let found;
  try {
    found = await question();
  } catch (error) {
    failed = true;
    throw error;
  }
  failed = false;
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(checkFile(app), JSON.stringify({ at: new Date().toISOString() }));
  } catch (error) {
    console.error('Could not save the update check:', error.message);
  }
  return found;
}

async function showAbout({ app, dialog, dt, lang, window, openExternal }) {
  const at = lastCheck(app);
  const detail = [
    `${dt('aboutVersion')} ${app.getVersion()}`,
    `${dt('aboutLastCheck')} ${at ? at.toLocaleString(lang, { dateStyle: 'long', timeStyle: 'short' }) : dt('aboutNever')}`,
    !automatic && dt('aboutManual'),
    failed && dt('aboutFailed'),
    `\n${dt('aboutLink')}\n${DOWNLOADS_PAGE}`,
  ].filter(Boolean).join('\n');
  const options = { type: 'info', title: dt('menuAbout'), message: 'Tiwi', detail, buttons: [dt('aboutClose'), dt('aboutDownloads')], defaultId: 0, cancelId: 0 };
  const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options));
  if (response === 1) await openExternal(DOWNLOADS_PAGE);
}

/** Offers the update. Reading what changes first brings the question back. */
function asker(showUpdate, openNews, dt, getDesktopLang, request = fetch) {
  return async (version) => {
    const detail = await updateSummary(version, getDesktopLang(), request);
    const message = `Tiwi ${version} : ${dt('updateReady')}`;
    for (;;) {
      const response = await showUpdate({ message, detail, buttons: [dt('updateNow'), dt('updateNews'), dt('updateLater')] });
      if (response !== 1) return response === 0;
      await openNews(`${NEWS}#v${version}`);
    }
  };
}

function startUpdates({ app, dialog, dt, getDesktopLang, showUpdate, openExternal }) {
  // Run from the sources, there is nothing to replace
  if (!app.isPackaged) return;
  const ask = asker(showUpdate, openExternal, dt, getDesktopLang);
  const check = process.platform === 'darwin' ? mac({ app, dialog, dt, ask }) : others({ app, ask });
  if (!check) return;
  automatic = true;
  const run = () => check().catch((error) => console.error('Update check failed:', error.message));
  run();
  setInterval(run, EVERY).unref();
}

/** Windows and Linux: electron-updater. */
function others({ app, ask }) {
  // On Linux only the AppImage can replace itself
  if (process.platform === 'linux' && !process.env.APPIMAGE) return null;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.on('error', (error) => console.error('Update failed:', error.message));
  autoUpdater.on('update-downloaded', async ({ version }) => {
    if (await ask(version)) autoUpdater.quitAndInstall();
  });
  return async () => {
    const result = await look(app, () => autoUpdater.checkForUpdates());
    // A download cut short is already logged by the 'error' listener
    result?.downloadPromise?.catch(() => {});
  };
}

function mac({ app, dialog, dt, ask }) {
  const keyFile = path.join(__dirname, 'update-key.pub');
  if (!fs.existsSync(keyFile)) return null;
  const publicKey = fs.readFileSync(keyFile);
  const appPath = path.resolve(process.execPath, '../../..');
  let offered = null;
  const fetchOk = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res;
  };
  return async () => {
    const update = await look(app, () => readUpdate({
      get: async (name) => Buffer.from(await (await fetchOk(`${RELEASES}/latest/download/${name}`)).arrayBuffer()),
      publicKey,
      current: app.getVersion(),
      arch: process.arch,
    }));
    if (!update || update.version === offered) return;
    offered = update.version;
    if (!replaceable(appPath)) {
      await dialog.showMessageBox({ type: 'info', message: `Tiwi ${update.version} : ${dt('updateMove')}` });
      return;
    }
    // Beside the application, so that it can be moved into place in one go
    const staging = fs.mkdtempSync(path.join(path.dirname(appPath), '.tiwi-update-'));
    try {
      const zip = path.join(staging, update.name);
      const res = await fetchOk(`${RELEASES}/download/v${update.version}/${update.name}`);
      await download(res.body, update.sha256, zip);
      execFileSync('/usr/bin/ditto', ['-x', '-k', zip, staging]);
      const next = unpackedApp(staging);
      if (!(await ask(update.version))) return;
      swap(appPath, next);
      app.relaunch();
      app.quit();
    } catch (error) {
      offered = null;
      throw error;
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  };
}

module.exports = { startUpdates, showAbout, asker, DOWNLOADS_PAGE };
