/** Looks for a newer Kibo, downloads it and proposes to restart. */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { download, readUpdate, replaceable, swap } = require('./update-mac.cjs');

const LATEST = 'https://github.com/chouket-be/kibo/releases/latest/download';
const EVERY = 6 * 3600_000;
const NEWS = 'https://kibo.chouket.be/nouveautes.html';

/** Offers the update. Reading what changes first brings the question back. */
function asker({ showMessageBox }, openNews, dt) {
  return async (message) => {
    for (;;) {
      const { response } = await showMessageBox({ type: 'info', message, buttons: [dt('updateNow'), dt('updateNews'), dt('updateLater')], defaultId: 0, cancelId: 2 });
      if (response !== 1) return response === 0;
      await openNews(NEWS);
    }
  };
}

function startUpdates({ app, dialog, dt, openExternal }) {
  // Run from the sources, there is nothing to replace
  if (!app.isPackaged) return;
  const ask = asker(dialog, openExternal, dt);
  const check = process.platform === 'darwin' ? mac({ app, dialog, dt, ask }) : others({ dt, ask });
  if (!check) return;
  const run = () => check().catch((error) => console.error('Update check failed:', error.message));
  run();
  setInterval(run, EVERY).unref();
}

/** Windows and Linux: electron-updater. */
function others({ dt, ask }) {
  // On Linux only the AppImage can replace itself
  if (process.platform === 'linux' && !process.env.APPIMAGE) return null;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.on('error', (error) => console.error('Update failed:', error.message));
  autoUpdater.on('update-downloaded', async ({ version }) => {
    if (await ask(`Kibo ${version} : ${dt('updateReady')}`)) autoUpdater.quitAndInstall();
  });
  return () => autoUpdater.checkForUpdates();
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
    const update = await readUpdate({
      get: async (name) => Buffer.from(await (await fetchOk(`${LATEST}/${name}`)).arrayBuffer()),
      publicKey,
      current: app.getVersion(),
      arch: process.arch,
    });
    if (!update || update.version === offered) return;
    offered = update.version;
    if (!replaceable(appPath)) {
      await dialog.showMessageBox({ type: 'info', message: `Kibo ${update.version} : ${dt('updateMove')}` });
      return;
    }
    // Beside the application, so that it can be moved into place in one go
    const staging = fs.mkdtempSync(path.join(path.dirname(appPath), '.kibo-update-'));
    try {
      const zip = path.join(staging, update.name);
      const res = await fetchOk(`https://github.com/chouket-be/kibo/releases/download/v${update.version}/${update.name}`);
      await download(res.body, update.sha256, zip);
      execFileSync('/usr/bin/ditto', ['-x', '-k', zip, staging]);
      if (!(await ask(`Kibo ${update.version} : ${dt('updateReady')}`))) return;
      swap(appPath, path.join(staging, 'Kibo.app'));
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

module.exports = { startUpdates, asker };
