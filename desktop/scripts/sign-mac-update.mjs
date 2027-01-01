// Lists the Mac archives of a release and signs the list: `sign-mac-update.mjs <folder> <version> [public key]`.
// The private key comes from TIWI_UPDATE_KEY.
import { createHash, createPrivateKey, sign, verify } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [folder, version, publicKey = join(dirname(fileURLToPath(import.meta.url)), '../update-key.pub')] = process.argv.slice(2);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!process.env.TIWI_UPDATE_KEY) fail('TIWI_UPDATE_KEY is missing: Mac installations could not update to this release.');

const file = async (arch) => {
  const name = `Tiwi-${arch}-mac.zip`;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(join(folder, name))) hash.update(chunk);
  return { name, sha256: hash.digest('hex') };
};
const files = { arm64: await file('arm64'), x64: await file('x64') };

const list = Buffer.from(JSON.stringify({ version, files }, null, 2));
const signature = sign(null, list, createPrivateKey(process.env.TIWI_UPDATE_KEY));
if (!verify(null, list, readFileSync(publicKey), signature)) fail('TIWI_UPDATE_KEY does not match desktop/update-key.pub.');
writeFileSync(join(folder, 'latest-mac.json'), list);
writeFileSync(join(folder, 'latest-mac.json.sig'), signature.toString('base64'));
