import assert from 'node:assert/strict';
import { createPublicKey, randomUUID, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Trust anchor shipped with 2.6.0. A repository rename is not a key rotation.
const pinned = 'MCowBQYDK2VwAyEAKh/2V7IaFtiUkgIRfS9CQj97R0eh/lxyq7L+gKw15NE=';
export const productionKey = createPublicKey(readFileSync(new URL('../update-key.pub', import.meta.url)));
assert.equal(productionKey.export({ type: 'spki', format: 'der' }).toString('base64'), pinned, 'Mac update key changed');

export function verifyMac(list, signature, key, tag, assets) {
  assert(verify(null, list, key, Buffer.from(signature, 'base64')), 'Invalid Mac signature');
  const { version, files } = JSON.parse(list);
  assert.equal(`v${version}`, tag);
  for (const arch of ['arm64', 'x64']) {
    const { name, sha256, size } = files[arch];
    assert([`Kibo-${arch}-mac.zip`, `Tiwi-${arch}-mac.zip`].includes(name), 'Wrong Mac architecture');
    assert.match(sha256, /^[a-f0-9]{64}$/);
    const asset = assets.find(item => item.name === name);
    assert.equal(asset?.digest, `sha256:${sha256}`, `Wrong digest: ${name}`);
    // The original Kibo manifest did not sign sizes.
    if (name.startsWith('Tiwi-')) {
      assert(Number.isSafeInteger(size) && size > 0 && size === asset.size, `Wrong size: ${name}`);
    }
  }
  return files;
}

const id = 1515238434;
const github = 'https://github.com/chouket-be/';
const api = `https://api.github.com/repositories/${id}`;

// Never log the temporary URLs that grant access to release assets.
export async function follow(start, allowed, request, download, headers = {}) {
  const seen = new Set();
  let url = new URL(start);
  for (;;) {
    const asset = download && url.origin === 'https://release-assets.githubusercontent.com' &&
      url.pathname.startsWith(`/github-production-release-asset/${id}/`);
    assert(!url.username && !url.password && (asset || allowed.includes(url.href)), 'Unexpected update destination');
    assert(!seen.has(url.href), 'Update redirect loop');
    seen.add(url.href);
    const res = await request(url, { redirect: 'manual', cache: 'no-store', headers, signal: AbortSignal.timeout(15000) });
    if (res.ok && Boolean(download) === Boolean(asset)) return res;
    await res.body?.cancel();
    assert(!asset && [301, 302, 303, 307, 308].includes(res.status) && res.headers.has('location'), `Unexpected update response: ${res.status}`);
    url = new URL(res.headers.get('location'), url);
  }
}

export async function checkChannel(name) {
  assert(['kibo', 'tiwi'].includes(name));
  const metadata = async path => {
    // GitHub's shared cache can retain the previous repository name for 60 seconds.
    const response = await fetch(`${api}${path}?check=${randomUUID()}`, {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    assert(response.ok, `Repository lookup failed: ${response.status}`);
    return response.json();
  };
  const repo = await metadata('');
  assert.equal(repo.id, id);
  assert.equal(repo.full_name, `chouket-be/${name}`, 'Repository rename not confirmed');
  const { tag_name: tag, assets } = await metadata('/releases/latest');
  assert.match(tag, /^v\d+\.\d+\.\d+$/);
  const canonical = `${github}${name}/releases`;
  for (const slug of new Set(['kibo', name])) {
    const base = `${github}${slug}/releases`;
    const get = (path, target, download, headers) => follow(base + path,
      [base + path, canonical + path, canonical + target, base + target], fetch, download, headers);
    const feed = await (await get('.atom', '.atom')).text();
    assert(feed.includes(`${canonical}/tag/${tag}`), 'Release missing from Atom feed');
    const latest = await get('/latest', `/tag/${tag}`, false, { Accept: 'application/json' });
    assert.equal((await latest.json()).tag_name, tag);
    const file = (name, latest = false, probe = false) => {
      const target = `/download/${tag}/${name}`;
      return get(latest ? `/latest/download/${name}` : target, target, true, probe ? { Range: 'bytes=0-0' } : {});
    };
    const list = Buffer.from(await (await file('latest-mac.json', true)).arrayBuffer());
    const sig = await (await file('latest-mac.json.sig', true)).text();
    const files = verifyMac(list, sig, productionKey, tag, assets);
    const names = Object.values(files).map(f => f.name);
    for (const [channel, suffix] of [['latest.yml', '-Setup.exe'], ['latest-linux.yml', '.AppImage']]) {
      const yaml = await (await file(channel)).text();
      assert.equal(yaml.match(/^version: (\S+)/m)?.[1], tag.slice(1));
      const installer = yaml.match(/^\s*- url: (\S+)/m)?.[1];
      assert(['Kibo', 'Tiwi'].some(product => installer === product + suffix), 'Unexpected installer');
      names.push(installer);
    }
    for (const item of names) await (await file(item, false, true)).body.cancel();
    for (const item of ['Kibo.dmg', 'Kibo.AppImage', 'Kibo-Setup.exe']) await (await file(item, true, true)).body.cancel();
    console.log(`${slug}: ${tag} signed Mac manifest, both architectures, Atom, latest, Windows, Linux and legacy downloads OK`);
  }
  return tag;
}
