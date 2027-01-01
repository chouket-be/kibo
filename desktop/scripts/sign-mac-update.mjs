// Lists the Mac archives of a release and signs the list: `sign-mac-update.mjs <folder> <version> [public key]`.
// The private key comes from TIWI_UPDATE_KEY.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { productionKey } from './release-channel.mjs';

const [folder, version, testKey] = process.argv.slice(2);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!process.env.TIWI_UPDATE_KEY) fail('TIWI_UPDATE_KEY is missing: Mac installations could not update to this release.');
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) fail('Invalid release version.');
const publicKey = testKey ? createPublicKey(readFileSync(testKey)) : productionKey;
const key = createPrivateKey(process.env.TIWI_UPDATE_KEY);
if (key.asymmetricKeyType !== 'ed25519' || !createPublicKey(key).equals(publicKey)) fail('TIWI_UPDATE_KEY does not match the trusted Ed25519 key.');

const file = async (arch) => {
  const name = `Tiwi-${arch}-mac.zip`;
  const hash = createHash('sha256');
  const stream = createReadStream(join(folder, name));
  for await (const chunk of stream) hash.update(chunk);
  if (!stream.bytesRead) fail(`Empty archive: ${name}`);
  return { name, sha256: hash.digest('hex'), size: stream.bytesRead };
};
const files = { arm64: await file('arm64'), x64: await file('x64') };

const list = Buffer.from(JSON.stringify({ version, files }, null, 2));
const signature = sign(null, list, key);
if (!verify(null, list, publicKey, signature)) fail('Mac update signature verification failed.');
writeFileSync(join(folder, 'latest-mac.json'), list);
writeFileSync(join(folder, 'latest-mac.json.sig'), signature.toString('base64'));
