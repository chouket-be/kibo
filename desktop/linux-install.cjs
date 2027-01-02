const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Where the launcher lives, and its name: installations that came from Kibo keep Kibo's, with their pins. */
function linuxLauncher({ homeDir = os.homedir(), xdgDataHome = process.env.XDG_DATA_HOME } = {}) {
  const dataHome = xdgDataHome && path.isAbsolute(xdgDataHome) ? xdgDataHome : path.join(homeDir, '.local', 'share');
  const legacy = fs.existsSync(path.join(dataHome, 'kibo', 'Kibo.AppImage'))
    || fs.existsSync(path.join(dataHome, 'applications', 'be.chouket.kibo.desktop'));
  return { dataHome, legacy, desktopId: legacy ? 'be.chouket.kibo' : 'be.chouket.tiwi' };
}

/**
 * Self-installs the running Linux AppImage and its launcher into $XDG_DATA_HOME.
 */
function installLinuxAppImage({
  appImagePath,
  iconSourcePath,
  version,
  homeDir = os.homedir(),
  xdgDataHome = process.env.XDG_DATA_HOME,
  runUpdateDb = true,
} = {}) {
  if (!appImagePath || !fs.existsSync(appImagePath)) {
    return { installed: false, reason: 'no-appimage' };
  }

  const { dataHome, legacy, desktopId } = linuxLauncher({ homeDir, xdgDataHome });
  const desktopDir = path.join(dataHome, 'applications');
  const appDir = path.join(dataHome, legacy ? 'kibo' : 'tiwi');
  const targetAppImage = path.join(appDir, legacy ? 'Kibo.AppImage' : 'Tiwi.AppImage');
  // GNOME can keep the Kibo texture cached by absolute path even after the PNG changes.
  const appIcon = path.join(appDir, legacy ? 'tiwi.png' : 'icon.png');
  const hicolorIcon = path.join(dataHome, 'icons', 'hicolor', '512x512', 'apps', `${desktopId}.png`);
  const desktopFile = path.join(desktopDir, `${desktopId}.desktop`);

  fs.mkdirSync(appDir, { recursive: true });
  fs.mkdirSync(path.dirname(hicolorIcon), { recursive: true });
  fs.mkdirSync(desktopDir, { recursive: true });

  // An old download opened again must not put the application back to an older version
  const versionFile = path.join(appDir, 'version');
  const installed = fs.existsSync(targetAppImage) && fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : '';
  const older = !!version && !!installed && version.localeCompare(installed, 'en', { numeric: true }) < 0;

  const resolvedSource = path.resolve(appImagePath);
  const resolvedTarget = path.resolve(targetAppImage);
  if (resolvedSource !== resolvedTarget && !older) {
    const srcStat = fs.statSync(resolvedSource);
    const dstStat = fs.existsSync(resolvedTarget) ? fs.statSync(resolvedTarget) : null;
    if (!dstStat || dstStat.size !== srcStat.size || Math.floor(dstStat.mtimeMs) !== Math.floor(srcStat.mtimeMs)) {
      const tmp = `${resolvedTarget}.tmp`;
      fs.copyFileSync(resolvedSource, tmp);
      fs.chmodSync(tmp, 0o755);
      fs.utimesSync(tmp, srcStat.atime, srcStat.mtime);
      fs.renameSync(tmp, resolvedTarget);
    }
  }
  if (version && !older) fs.writeFileSync(versionFile, `${version}\n`);

  if (iconSourcePath && fs.existsSync(iconSourcePath)) {
    const iconBytes = fs.readFileSync(iconSourcePath);
    fs.writeFileSync(appIcon, iconBytes);
    fs.writeFileSync(hicolorIcon, iconBytes);
  }

  const escapedExec = targetAppImage.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const desktopEntry = [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Tiwi',
    'Comment=Open-core interactive exam study desk',
    `Exec="${escapedExec}" %U`,
    `Icon=${appIcon}`,
    'Terminal=false',
    'Categories=Education;',
    'StartupNotify=true',
    'StartupWMClass=tiwi-desktop',
    '',
  ].join('\n');

  fs.writeFileSync(desktopFile, desktopEntry, { mode: 0o644 });

  if (runUpdateDb) {
    try {
      execFileSync('update-desktop-database', [desktopDir], { stdio: 'ignore' });
    } catch {
      // Optional desktop helper; ignore when unavailable.
    }
  }

  return { installed: true, targetAppImage, desktopFile, iconPath: appIcon };
}

module.exports = { installLinuxAppImage, linuxLauncher };
