const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const fs = require('node:fs');

const channel = import('./release-channel.mjs');
const old = 'https://github.com/chouket-be/kibo/releases';
const current = 'https://github.com/chouket-be/tiwi/releases';
const asset = 'https://release-assets.githubusercontent.com/github-production-release-asset/1515238434/file';

test('legacy downloads must reach the same tag and file in the original repository', async () => {
  const { follow } = await channel;
  const route = '/download/v2.6.1/Tiwi.AppImage';
  const run = (...hops) => follow(old + route, [old + route, current + route], async () =>
    hops.length ? Response.redirect(hops.shift()) : new Response('ok'), true);
  assert.equal(await (await run(current + route, asset)).text(), 'ok');
  for (const bad of [asset.replace('1515238434', '1450427323'), asset.replace('https:', 'http:'),
    asset.replace('.com/', '.com.invalid/'), current + route.replace('2.6.1', '2.6.0'), current + '/other', old + route]) {
    await assert.rejects(run(bad, asset));
  }
  await assert.rejects(run());
});

test('a signed manifest must match both uploaded ZIPs and the intended version', async () => {
  const { verifyMac } = await channel;
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const files = Object.fromEntries(['arm64', 'x64'].map(arch => [arch, {
    name: `Tiwi-${arch}-mac.zip`, sha256: createHash('sha256').update(arch).digest('hex'), size: arch.length,
  }]));
  const list = Buffer.from(JSON.stringify({version: '2.6.1', files}));
  const signature = sign(null, list, privateKey).toString('base64');
  const assets = Object.values(files).map(f => ({name: f.name, digest: `sha256:${f.sha256}`, size: f.size}));
  const check = (items, tag = 'v2.6.1', sig = signature) => verifyMac(list, sig, publicKey, tag, items);
  check(assets);
  assert.throws(() => check(assets, 'v2.6.2'));
  assert.throws(() => check(assets.slice(1)));
  assert.throws(() => check([assets[0], {...assets[1], size: 0}]));
  assert.throws(() => check(assets, 'v2.6.1', 'invalid'));
  assert.throws(() => check([assets[0], {...assets[1], digest: assets[0].digest}]));
});

test('production signing rejects an unrelated key without leaving a signed manifest', t => {
  const dir = fs.mkdtempSync(join(require('node:os').tmpdir(), 'sign-test-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  for (const arch of ['x64', 'arm64']) fs.writeFileSync(join(dir, `Tiwi-${arch}-mac.zip`), arch);
  const key = generateKeyPairSync('ed25519').privateKey.export({format: 'pem', type: 'pkcs8'});
  const run = version => execFileSync(process.execPath, [join(__dirname, 'sign-mac-update.mjs'), dir, version],
    {env: {TIWI_UPDATE_KEY: key}, stdio: 'pipe'});
  assert.throws(() => run('2.6.1'), /does not match/);
  assert.throws(() => run('2.6.1-beta'), /version/i);
  assert.equal(fs.existsSync(join(dir, 'latest-mac.json.sig')), false);
});
