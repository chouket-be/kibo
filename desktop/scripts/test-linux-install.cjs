const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { installLinuxAppImage, linuxLauncher } = require('../linux-install.cjs');
const desktopPkg = require('../package.json');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-linux-install-'));
}

// GNOME ties a window to its launcher by name: a computer that came from Kibo keeps Kibo's
test('the window is named after the launcher installed on this computer', () => {
  const dir = makeTempDir();
  try {
    const xdgDataHome = path.join(dir, 'share');
    assert.equal(linuxLauncher({ xdgDataHome }).desktopId, 'be.chouket.tiwi');
    fs.mkdirSync(path.join(xdgDataHome, 'applications'), { recursive: true });
    fs.writeFileSync(path.join(xdgDataHome, 'applications', 'be.chouket.kibo.desktop'), '');
    assert.equal(linuxLauncher({ xdgDataHome }).desktopId, 'be.chouket.kibo');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installs AppImage, icon and .desktop entry into XDG_DATA_HOME', () => {
  const dir = makeTempDir();
  try {
    const xdgDataHome = path.join(dir, 'share');
    const sourceAppImage = path.join(dir, 'Downloads', 'Tiwi.AppImage');
    const sourceIcon = path.join(dir, 'icon.png');
    fs.mkdirSync(path.dirname(sourceAppImage), { recursive: true });
    fs.writeFileSync(sourceAppImage, 'fake-appimage-v1');
    fs.writeFileSync(sourceIcon, 'fake-png-bytes');

    const res = installLinuxAppImage({
      appImagePath: sourceAppImage,
      iconSourcePath: sourceIcon,
      xdgDataHome,
      runUpdateDb: false,
    });

    assert.equal(res.installed, true);
    const expectedAppImage = path.join(xdgDataHome, 'tiwi', 'Tiwi.AppImage');
    const expectedIcon = path.join(xdgDataHome, 'tiwi', 'icon.png');
    const expectedHicolor = path.join(xdgDataHome, 'icons', 'hicolor', '512x512', 'apps', 'be.chouket.tiwi.png');
    const expectedDesktop = path.join(xdgDataHome, 'applications', 'be.chouket.tiwi.desktop');

    assert.equal(res.targetAppImage, expectedAppImage);
    assert.equal(res.iconPath, expectedIcon);
    assert.equal(res.desktopFile, expectedDesktop);

    assert.equal(fs.readFileSync(expectedAppImage, 'utf8'), 'fake-appimage-v1');
    assert.equal(fs.statSync(expectedAppImage).mode & 0o777, 0o755);
    assert.equal(fs.readFileSync(expectedIcon, 'utf8'), 'fake-png-bytes');
    assert.equal(fs.readFileSync(expectedHicolor, 'utf8'), 'fake-png-bytes');

    const entry = fs.readFileSync(expectedDesktop, 'utf8');
    assert.match(entry, /^\[Desktop Entry\]/m);
    assert.match(entry, new RegExp(`^Exec="${expectedAppImage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" %U$`, 'm'));
    assert.match(entry, new RegExp(`^Icon=${expectedIcon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    assert.match(entry, /^StartupWMClass=tiwi-desktop$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('is idempotent when launched from installed targetAppImage', () => {
  const dir = makeTempDir();
  try {
    const xdgDataHome = path.join(dir, 'share');
    const targetAppImage = path.join(xdgDataHome, 'tiwi', 'Tiwi.AppImage');
    const sourceIcon = path.join(dir, 'icon.png');
    fs.mkdirSync(path.dirname(targetAppImage), { recursive: true });
    fs.writeFileSync(targetAppImage, 'installed-binary');
    fs.writeFileSync(sourceIcon, 'icon-bytes');

    const res = installLinuxAppImage({
      appImagePath: targetAppImage,
      iconSourcePath: sourceIcon,
      xdgDataHome,
      runUpdateDb: false,
    });

    assert.equal(res.installed, true);
    assert.equal(fs.readFileSync(targetAppImage, 'utf8'), 'installed-binary');
    assert.ok(fs.existsSync(res.desktopFile));
    assert.ok(fs.existsSync(res.iconPath));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('updates installed AppImage when a newer AppImage is launched elsewhere', () => {
  const dir = makeTempDir();
  try {
    const xdgDataHome = path.join(dir, 'share');
    const targetAppImage = path.join(xdgDataHome, 'tiwi', 'Tiwi.AppImage');
    const newerAppImage = path.join(dir, 'Downloads', 'Tiwi.AppImage');
    fs.mkdirSync(path.dirname(targetAppImage), { recursive: true });
    fs.mkdirSync(path.dirname(newerAppImage), { recursive: true });
    fs.writeFileSync(targetAppImage, 'old');
    fs.writeFileSync(newerAppImage, 'newer-version-payload');

    const res = installLinuxAppImage({
      appImagePath: newerAppImage,
      xdgDataHome,
      runUpdateDb: false,
    });

    assert.equal(res.installed, true);
    assert.equal(fs.readFileSync(targetAppImage, 'utf8'), 'newer-version-payload');
    assert.equal(fs.statSync(targetAppImage).mode & 0o777, 0o755);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an older AppImage opened later does not replace the installed newer one', () => {
  const dir = makeTempDir();
  try {
    const xdgDataHome = path.join(dir, 'share');
    const target = path.join(xdgDataHome, 'tiwi', 'Tiwi.AppImage');
    const open = (name, version) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, name);
      return installLinuxAppImage({ appImagePath: file, version, xdgDataHome, runUpdateDb: false });
    };

    open('Tiwi-2.10.0.AppImage', '2.10.0');
    assert.equal(open('Tiwi-2.9.1.AppImage', '2.9.1').installed, true);
    assert.equal(fs.readFileSync(target, 'utf8'), 'Tiwi-2.10.0.AppImage');

    open('Tiwi-2.11.0.AppImage', '2.11.0');
    assert.equal(fs.readFileSync(target, 'utf8'), 'Tiwi-2.11.0.AppImage');

    // A copy the student removed comes back, whatever was written about it
    fs.rmSync(target);
    open('Tiwi-2.9.1.AppImage', '2.9.1');
    assert.equal(fs.readFileSync(target, 'utf8'), 'Tiwi-2.9.1.AppImage');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an upgraded launcher keeps its pinned desktop ID and old AppImage path', () => {
  const xdgDataHome = makeTempDir();
  try {
    const legacy = path.join(xdgDataHome, 'kibo', 'Kibo.AppImage');
    const launcher = path.join(xdgDataHome, 'applications', 'be.chouket.kibo.desktop');
    fs.mkdirSync(path.dirname(launcher));
    fs.writeFileSync(launcher, '[Desktop Entry]\nName=Kibo\n');
    const next = path.join(xdgDataHome, 'Tiwi.AppImage');
    fs.writeFileSync(next, 'upgraded-binary');

    // The updater may have already removed or replaced the old executable; the pin survives.
    const iconSourcePath = path.join(xdgDataHome, 'tiwi.png');
    fs.writeFileSync(iconSourcePath, 'new-logo');
    const installed = installLinuxAppImage({ appImagePath: next, iconSourcePath, version: '2.6.2', xdgDataHome, runUpdateDb: false });
    assert.notEqual(installed.iconPath, path.join(xdgDataHome, 'kibo', 'icon.png'));
    assert.equal(fs.readFileSync(installed.iconPath, 'utf8'), 'new-logo');
    assert.ok(fs.readFileSync(launcher, 'utf8').includes(`Icon=${installed.iconPath}\n`));
    assert.equal(installed.desktopFile, launcher);
    assert.equal(fs.readFileSync(legacy, 'utf8'), 'upgraded-binary');
    const entry = fs.readFileSync(launcher, 'utf8');
    assert.match(entry, /^Name=Tiwi$/m);
    assert.ok(entry.includes(`Exec="${legacy}" %U`));
    assert.match(entry, /^StartupWMClass=tiwi-desktop$/m);
  } finally {
    fs.rmSync(xdgDataHome, { recursive: true, force: true });
  }
});

test('no-ops safely when appImagePath is empty or missing', () => {
  const dir = makeTempDir();
  try {
    assert.deepEqual(installLinuxAppImage({ appImagePath: '', xdgDataHome: dir, runUpdateDb: false }), {
      installed: false,
      reason: 'no-appimage',
    });
    assert.deepEqual(installLinuxAppImage({ appImagePath: path.join(dir, 'missing.AppImage'), xdgDataHome: dir, runUpdateDb: false }), {
      installed: false,
      reason: 'no-appimage',
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('desktop/package.json bundles linux-install.cjs, build/icon.png and sets StartupWMClass', () => {
  assert.ok(desktopPkg.build.files.includes('linux-install.cjs'));
  assert.ok(desktopPkg.build.files.includes('build/icon.png'));
  assert.equal(desktopPkg.build.linux.desktop.entry.StartupWMClass, 'tiwi-desktop');
});
