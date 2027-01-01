const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash, generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const { download, newer, readUpdate, replaceable, swap, unpackedApp } = require('../update-mac.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-update-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const keys = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { pub: publicKey.export({ type: 'spki', format: 'pem' }), key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};
const mine = keys();

/** A release as the workflow makes it: two archives, then the signed list. */
function release(version, key = mine) {
  const out = fs.mkdtempSync(path.join(dir, 'release-'));
  fs.writeFileSync(path.join(out, 'Tiwi-arm64-mac.zip'), 'arm');
  fs.writeFileSync(path.join(out, 'Tiwi-x64-mac.zip'), 'intel');
  fs.writeFileSync(path.join(dir, 'pub.pem'), key.pub);
  execFileSync(process.execPath, [path.join(__dirname, 'sign-mac-update.mjs'), out, version, path.join(dir, 'pub.pem')], { env: { ...process.env, TIWI_UPDATE_KEY: key.key }, stdio: 'pipe' });
  return async (name) => fs.readFileSync(path.join(out, name));
}

const read = (get, extra) => readUpdate({ get, publicKey: mine.pub, current: '2.6.0', arch: 'arm64', ...extra });

test('versions are compared number by number', () => {
  assert.equal(newer('2.10.0', '2.9.1'), true);
  assert.equal(newer('2.3.0', '2.3.0'), false);
  assert.equal(newer('2.2.9', '2.3.0'), false);
  assert.equal(newer('nonsense', '2.3.0'), false);
});

test('a newer signed release is offered, for the right processor', async () => {
  const update = await read(release('2.7.0'));
  assert.equal(update.version, '2.7.0');
  assert.equal(update.name, 'Tiwi-arm64-mac.zip');
  assert.equal(update.sha256, createHash('sha256').update('arm').digest('hex'));
  assert.equal((await read(release('2.7.0'), { arch: 'x64' })).name, 'Tiwi-x64-mac.zip');
});

test('the same or an older version is not installed', async () => {
  assert.equal(await read(release('2.6.0')), null);
  assert.equal(await read(release('2.0.0')), null);
});

test('a list signed by someone else, or changed afterwards, is refused', async () => {
  await assert.rejects(read(release('2.7.0', keys())), /signature/i);
  const real = release('2.7.0');
  await assert.rejects(read(async (name) => (name === 'latest-mac.json' ? Buffer.from(String(await real(name)).replace('2.7.0', '9.0.0')) : real(name))), /signature/i);
});

test('an archive that is not the signed one is thrown away', async () => {
  const file = path.join(dir, 'archive.zip');
  const body = () => new Response('tampered').body;
  await assert.rejects(download(body(), createHash('sha256').update('real').digest('hex'), file), /somme|checksum/i);
  assert.equal(fs.existsSync(file), false);
  await download(body(), createHash('sha256').update('tampered').digest('hex'), file);
  assert.equal(fs.readFileSync(file, 'utf8'), 'tampered');
});

function bundle(parent, name, content) {
  const app = path.join(parent, name);
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'version'), content);
  return app;
}

test('both archive layouts update either installed bundle name without changing its path', () => {
  for (const [installedName, archiveName] of [['Kibo.app', 'Tiwi.app'], ['Tiwi.app', 'Kibo.app']]) {
    const apps = fs.mkdtempSync(path.join(dir, 'apps-'));
    const current = bundle(apps, installedName, 'old');
    const staging = path.join(apps, 'staging');
    bundle(staging, archiveName, 'new');
    swap(current, unpackedApp(staging));
    assert.equal(fs.readFileSync(path.join(current, 'version'), 'utf8'), 'new');
    assert.deepEqual(fs.readdirSync(apps).sort(), [installedName, 'staging']);
  }
});

test('a failed replacement restores the app without erasing a preexisting backup', () => {
  const apps = fs.mkdtempSync(path.join(dir, 'apps-'));
  const current = bundle(apps, 'Tiwi.app', 'current');
  const previous = bundle(apps, 'Tiwi.app.old', 'previous');
  assert.throws(() => swap(current, path.join(apps, 'missing', 'Tiwi.app')));
  assert.equal(fs.readFileSync(path.join(current, 'version'), 'utf8'), 'current');
  assert.equal(fs.readFileSync(path.join(previous, 'version'), 'utf8'), 'previous');
});

test('an application run from the disk image or from quarantine is not replaced', () => {
  const apps = fs.mkdtempSync(path.join(dir, 'apps-'));
  assert.equal(replaceable(bundle(apps, 'Tiwi.app', 'x')), true);
  assert.equal(replaceable('/private/var/folders/x/AppTranslocation/1234/d/Tiwi.app'), false);
  assert.equal(replaceable(path.join(apps, 'nowhere', 'Tiwi.app')), false);
});
