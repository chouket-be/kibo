// One-shot migration on disposable GitHub runners, never on a student's machine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { _electron as electron } from 'playwright-core';

assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
assert(['darwin', 'win32'].includes(process.platform));
const root = resolve('rehearsal');
const windows = process.platform === 'win32';
const bundle = join(root, 'Kibo.app');
const legacy = join(bundle, 'Contents', 'MacOS', 'Kibo');
const run = (file, args, options) => execFileSync(file, args, { timeout: 120_000, stdio: 'inherit', ...options });

function installWindows(name) {
  // No /D override: the installer must find the previous location by itself.
  run(join(root, `${name}-Setup.exe`), name === 'Kibo' ? ['/S'] : ['--updated', '/S']);
  const programs = join(process.env.LOCALAPPDATA, 'Programs');
  const matches = readdirSync(programs).map(dir => join(programs, dir, `${name}.exe`)).filter(p => existsSync(p));
  assert.equal(matches.length, 1, `Expected one installed ${name}.exe`);
  return matches[0];
}

async function updateMac() {
  const { readUpdate, download, swap } = await import('../../rehearsal/previous.cjs');
  const keys = generateKeyPairSync('ed25519');
  const pub = join(root, 'test.pub');
  writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }));
  run(process.execPath, ['desktop/scripts/sign-mac-update.mjs', root, '2.6.1', pub], {
    env: { TIWI_UPDATE_KEY: keys.privateKey.export({ type: 'pkcs8', format: 'pem' }) },
  });
  const update = await readUpdate({ current: '2.6.0', arch: process.arch, publicKey: keys.publicKey,
    get: name => readFileSync(join(root, name)) });
  assert.equal(update.version, '2.6.1');
  const stage = join(root, 'stage');
  mkdirSync(stage);
  const zip = join(stage, 'update.zip');
  await download(Readable.toWeb(createReadStream(join(root, update.name))), update.sha256, zip);
  run('/usr/bin/ditto', ['-x', '-k', zip, stage]);
  swap(bundle, join(stage, 'Kibo.app'));
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle]);
  return legacy;
}

async function study(executablePath, version, previous) {
  const app = await electron.launch({ executablePath, timeout: 60_000 });
  try {
    const page = await app.firstWindow();
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:/, { timeout: 60_000 });
    await page.locator('#root > *').first().waitFor({ state: 'attached' });
    const profile = await app.evaluate(({ app }) => ({ path: app.getPath('userData'), version: app.getVersion() }));
    assert.equal(profile.version, version);
    const config = JSON.parse(readFileSync(join(profile.path, 'config.json'), 'utf8'));
    const state = { profile: profile.path, workspace: config.workspacePath, origin: new URL(page.url()).origin };
    const course = join(state.workspace, 'migration-440.txt');
    if (!previous) writeFileSync(course, 'synthetic course', { flag: 'wx' });
    else assert.deepEqual(state, previous);
    assert.equal(readFileSync(course, 'utf8'), 'synthetic course');
    await page.evaluate(async seed => {
      const key = 'kibo:profile:v1';
      if (seed) localStorage.setItem(key, JSON.stringify({ version: 1, studies: 'Synthetic', year: '2', updatedAt: 1234 }));
      if (JSON.parse(localStorage.getItem(key) ?? 'null')?.studies !== 'Synthetic') throw Error('Profile lost');
      await new Promise((ok, fail) => {
        const req = indexedDB.open('kibo-journal', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('entries', { autoIncrement: true });
        req.onerror = () => fail(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('entries', seed ? 'readwrite' : 'readonly');
          const entries = tx.objectStore('entries');
          if (seed) entries.add({ course: 'Synthetic', score: 17 });
          const all = entries.getAll();
          tx.onabort = () => fail(tx.error);
          tx.oncomplete = () => {
            req.result.close();
            if (all.result.some(entry => entry.course === 'Synthetic' && entry.score === 17)) ok();
            else fail(Error('Study journal lost'));
          };
        };
      });
    }, !previous);
    console.log(`${process.platform}/${process.arch} ${version}: profile, journal, origin and course ${previous ? 'preserved' : 'seeded'}`);
    return state;
  } finally {
    await app.close();
  }
}

if (!windows) run('/usr/bin/ditto', ['-x', '-k', join(root, `Kibo-${process.arch}-mac.zip`), root]);
const before = windows ? installWindows('Kibo') : legacy;
const state = await study(before, '2.6.0');
const after = windows ? installWindows('Tiwi') : await updateMac();
if (windows) assert(!existsSync(before), 'Old executable still installed');
await study(after, '2.6.1', state);
