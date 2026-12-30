// Lists the Mac archives of a release and signs the list: `sign-mac-update.mjs <folder> <version> [public key]`.
// The private key comes from KIBO_UPDATE_KEY.
import { createHash, createPrivateKey, sign, verify } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [folder, version, publicKey = join(dirname(fileURLToPath(import.meta.url)), '../update-key.pub')] = process.argv.slice(2);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!process.env.KIBO_UPDATE_KEY) fail('KIBO_UPDATE_KEY is missing: Mac installations could not update to this release.');

const zips = readdirSync(folder).filter((name) => name.endsWith('.zip'));
const file = (name) => name && { name, sha256: createHash('sha256').update(readFileSync(join(folder, name))).digest('hex') };
const files = { arm64: file(zips.find((n) => n.includes('arm64'))), x64: file(zips.find((n) => !n.includes('arm64'))) };
if (!files.arm64 || !files.x64) fail(`Both Mac archives are needed, found: ${zips.join(', ') || 'none'}`);

const list = Buffer.from(JSON.stringify({ version, files }, null, 2));
const signature = sign(null, list, createPrivateKey(process.env.KIBO_UPDATE_KEY));
if (!verify(null, list, readFileSync(publicKey), signature)) fail('KIBO_UPDATE_KEY does not match desktop/update-key.pub.');
writeFileSync(join(folder, 'latest-mac.json'), list);
writeFileSync(join(folder, 'latest-mac.json.sig'), signature.toString('base64'));
