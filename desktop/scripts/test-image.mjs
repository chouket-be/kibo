import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const releaseDir = path.join(desktopDir, 'release');
const MIN_INSTALLER_BYTES = 20 * 1024 * 1024;
const SMOKE_TIMEOUT_MS = 90_000;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function listFilesByExt(dir, ext) {
  assert(fs.existsSync(dir), `Release directory missing: ${dir}`);
  return fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(ext.toLowerCase()))
    .map((name) => path.join(dir, name))
    .sort();
}

function verifyResources(resourcesDir, label) {
  const required = [
    path.join(resourcesDir, 'app-dist', 'index.html'),
    path.join(resourcesDir, 'template', 'package.json'),
    path.join(resourcesDir, 'template', 'skills', 'tiwi', 'SKILL.md'),
    path.join(resourcesDir, 'exam', 'server.mjs'),
    path.join(resourcesDir, 'exam', 'node_modules', 'playwright-core', 'package.json'),
  ];
  for (const file of required) {
    assert(fs.existsSync(file), `[${label}] Missing bundled resource: ${file}`);
    assert(fs.statSync(file).size > 0, `[${label}] Empty bundled resource: ${file}`);
  }
  console.log(`[test-image] ${label}: bundled resources OK`);
}

/** What an installed application will ask for must be what was built, under a name GitHub keeps. */
function verifyUpdateList(name) {
  const list = fs.readFileSync(path.join(releaseDir, name), 'utf8');
  const urls = [...list.matchAll(/url: (.+)/g)].map((m) => m[1].trim());
  assert(urls.length > 0, `${name} names no file`);
  for (const url of urls) {
    assert(!url.includes(' ') && fs.existsSync(path.join(releaseDir, url)), `${name} asks for ${url}, which was not built under that name`);
  }
  console.log(`[test-image] ${name}: OK`);
}

function hasCommand(cmd) {
  const res = spawnSync('which', [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function runSmokeTest(binaryPath, extraArgs, label, useXvfb = false) {
  const args = [...extraArgs, '--smoke-test'];
  let cmd = binaryPath;
  let cmdArgs = args;
  if (useXvfb && !process.env.DISPLAY && hasCommand('xvfb-run')) {
    cmd = 'xvfb-run';
    cmdArgs = ['-a', binaryPath, ...args];
  }

  console.log(`[test-image] ${label}: running smoke test (${path.basename(cmd)})...`);
  const result = spawnSync(cmd, cmdArgs, {
    encoding: 'utf8',
    timeout: SMOKE_TIMEOUT_MS,
    env: {
      ...process.env,
      ELECTRON_ENABLE_LOGGING: '1',
    },
  });

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);

  if (result.error) {
    throw new Error(`[${label}] Smoke test spawn error: ${result.error.message}`);
  }
  assert(
    result.status === 0,
    `[${label}] Smoke test exited with status ${result.status} (signal: ${result.signal || 'none'})`
  );
  const combined = `${result.stdout || ''}\n${result.stderr || ''}`;
  assert(
    combined.includes('[smoke-test] PASS'),
    `[${label}] Smoke test did not emit [smoke-test] PASS`
  );
  console.log(`[test-image] ${label}: smoke test PASSED`);
}

function testLinux() {
  verifyUpdateList('latest-linux.yml');
  const appImages = listFilesByExt(releaseDir, '.AppImage');
  assert(appImages.length > 0, `No .AppImage found in ${releaseDir}`);

  for (const appImage of appImages) {
    const label = path.basename(appImage);
    const stat = fs.statSync(appImage);
    assert(stat.size >= MIN_INSTALLER_BYTES, `[${label}] Too small (${stat.size} bytes)`);
    assert((stat.mode & 0o111) !== 0, `[${label}] Missing executable bit`);
    console.log(`[test-image] ${label}: size=${(stat.size / 1024 / 1024).toFixed(1)} MB OK`);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-appimage-test-'));
    try {
      execFileSync(appImage, ['--appimage-extract'], {
        cwd: tmpDir,
        stdio: 'pipe',
        timeout: 60_000,
      });
      const squashfsRoot = path.join(tmpDir, 'squashfs-root');
      verifyResources(path.join(squashfsRoot, 'resources'), label);

      const candidateBins = [
        path.join(squashfsRoot, 'tiwi-desktop'),
        path.join(squashfsRoot, 'AppRun'),
      ];
      const bin = candidateBins.find((p) => fs.existsSync(p));
      assert(bin, `[${label}] Extracted binary not found in ${squashfsRoot}`);

      runSmokeTest(bin, ['--no-sandbox', '--disable-gpu'], label, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

function testMac() {
  const dmgs = listFilesByExt(releaseDir, '.dmg');
  assert(dmgs.length > 0, `No .dmg found in ${releaseDir}`);
  assert(dmgs.length === 1, `Expected one universal .dmg in ${releaseDir}, found: ${dmgs.map((d) => path.basename(d)).join(', ')}`);

  for (const dmg of dmgs) {
    const label = path.basename(dmg);
    const stat = fs.statSync(dmg);
    assert(stat.size >= MIN_INSTALLER_BYTES, `[${label}] Too small (${stat.size} bytes)`);
    console.log(`[test-image] ${label}: size=${(stat.size / 1024 / 1024).toFixed(1)} MB OK`);

    const mountPoint = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-dmg-mount-'));
    let attached = false;
    try {
      execFileSync(
        'hdiutil',
        ['attach', dmg, '-nobrowse', '-readonly', '-mountpoint', mountPoint],
        { stdio: 'pipe', timeout: 60_000 }
      );
      attached = true;

      const appPath = path.join(mountPoint, 'Tiwi.app');
      assert(fs.existsSync(appPath), `[${label}] Missing Tiwi.app inside mounted DMG`);
      verifyResources(path.join(appPath, 'Contents', 'Resources'), label);

      console.log(`[test-image] ${label}: verifying codesign signature...`);
      execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], {
        stdio: 'inherit',
      });
      console.log(`[test-image] ${label}: codesign OK`);

      const binPath = path.join(appPath, 'Contents', 'MacOS', 'Tiwi');
      assert(fs.existsSync(binPath), `[${label}] Missing macOS executable at ${binPath}`);
      const lipoOut = execFileSync('lipo', ['-info', binPath], { encoding: 'utf8' }).trim();
      console.log(`[test-image] ${label}: ${lipoOut}`);

      assert(lipoOut.includes('arm64') && lipoOut.includes('x86_64'), `[${label}] Expected both processors, got: ${lipoOut}`);

      runSmokeTest(binPath, [], label, false);
    } finally {
      if (attached) {
        try {
          execFileSync('hdiutil', ['detach', mountPoint, '-force'], { stdio: 'pipe', timeout: 30_000 });
        } catch (err) {
          console.warn(`[test-image] ${label}: failed to detach ${mountPoint}: ${err.message}`);
        }
      }
      fs.rmSync(mountPoint, { recursive: true, force: true });
    }
  }
}

function testMacUpdates() {
  const archives = listFilesByExt(releaseDir, '.zip');
  assert(archives.length === 2, 'Expected one macOS update archive per processor');

  for (const archive of archives) {
    const label = path.basename(archive);
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-mac-update-test-'));
    try {
      execFileSync('/usr/bin/ditto', ['-x', '-k', archive, directory], { timeout: 60_000 });
      const bundle = path.join(directory, 'Kibo.app');
      execFileSync('codesign', ['--verify', '--deep', '--strict', bundle], { stdio: 'inherit' });

      // The released 2.6.0 binary swaps Kibo.app in place and relaunches this exact executable.
      const legacyExe = path.join(bundle, 'Contents', 'MacOS', 'Kibo');
      fs.accessSync(legacyExe, fs.constants.X_OK);
      const architectures = execFileSync('lipo', ['-archs', legacyExe], { encoding: 'utf8' }).trim();
      const arch = label.includes('arm64') ? 'arm64' : 'x64';
      assert(architectures === (arch === 'arm64' ? 'arm64' : 'x86_64'), `[${label}] Unexpected processors: ${architectures}`);
      if (process.arch === arch) runSmokeTest(legacyExe, [], label);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
}

function testWindows() {
  verifyUpdateList('latest.yml');
  const exes = listFilesByExt(releaseDir, '.exe');
  assert(exes.length > 0, `No .exe found in ${releaseDir}`);
  for (const exe of exes) {
    const label = path.basename(exe);
    const stat = fs.statSync(exe);
    assert(stat.size >= MIN_INSTALLER_BYTES, `[${label}] Too small (${stat.size} bytes)`);
    console.log(`[test-image] ${label}: size=${(stat.size / 1024 / 1024).toFixed(1)} MB OK`);
  }

  const unpackedDir = path.join(releaseDir, 'win-unpacked');
  assert(fs.existsSync(unpackedDir), `Missing win-unpacked directory at ${unpackedDir}`);
  verifyResources(path.join(unpackedDir, 'resources'), 'win-unpacked');

  const binPath = path.join(unpackedDir, 'Tiwi.exe');
  assert(fs.existsSync(binPath), `Missing Windows executable at ${binPath}`);
  runSmokeTest(binPath, ['--disable-gpu'], 'win-unpacked', false);
}

try {
  if (process.platform === 'linux') {
    testLinux();
  } else if (process.platform === 'darwin') {
    testMac();
    testMacUpdates();
  } else if (process.platform === 'win32') {
    testWindows();
  } else {
    throw new Error(`Unsupported platform for image test: ${process.platform}`);
  }
  console.log(`[test-image] ALL CHECKS PASSED on ${process.platform} (${process.arch})`);
} catch (err) {
  console.error(`[test-image] FAIL: ${err.message}`);
  process.exit(1);
}
