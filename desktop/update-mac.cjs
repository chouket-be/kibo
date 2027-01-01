/**
 * Updates on macOS. The system's own updater needs a paid Apple signature, so Tiwi does it:
 * the release carries a list of its archives signed with a key only the publisher holds.
 */
const { createHash, verify } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const VERSION = /^\d+\.\d+\.\d+$/;

function newer(candidate, current) {
  if (!VERSION.test(candidate) || !VERSION.test(current)) return false;
  const a = candidate.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** `get(name)` returns a file of the latest release. Null when there is nothing newer. */
async function readUpdate({ get, publicKey, current, arch }) {
  const list = await get('latest-mac.json');
  const signature = Buffer.from(String(await get('latest-mac.json.sig')), 'base64');
  if (!verify(null, list, publicKey, signature)) throw new Error('Update refused: bad signature.');
  const { version, files } = JSON.parse(String(list));
  const file = files?.[arch];
  if (!file || !newer(version, current)) return null;
  return { version, name: path.basename(file.name), sha256: file.sha256 };
}

/** Writes a web stream to `file` and keeps it only if it is the signed archive. */
async function download(body, sha256, file) {
  const hash = createHash('sha256');
  try {
    await pipeline(
      Readable.fromWeb(body),
      async function* (chunks) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          yield chunk;
        }
      },
      fs.createWriteStream(file),
    );
    if (hash.digest('hex') !== sha256) throw new Error('Update refused: wrong checksum.');
  } catch (error) {
    fs.rmSync(file, { force: true });
    throw error;
  }
}

/** False from a disk image, from quarantine or from a folder one may not write in. */
function replaceable(appPath) {
  if (!appPath.endsWith('.app') || appPath.includes('/AppTranslocation/')) return false;
  try {
    fs.accessSync(path.dirname(appPath), fs.constants.W_OK);
    fs.accessSync(appPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** The published update ZIPs keep the 2.6.0 bundle name, unlike fresh installs. */
function unpackedApp(folder) {
  for (const name of ['Tiwi.app', 'Kibo.app']) {
    const candidate = path.join(folder, name);
    if (fs.statSync(candidate, { throwIfNoEntry: false })?.isDirectory()) return candidate;
  }
  throw new Error('Update refused: no application in archive.');
}

/** Puts `next` where `current` is. Both must be on the same disk. */
function swap(current, next) {
  const backup = fs.mkdtempSync(path.join(path.dirname(current), '.tiwi-previous-'));
  const old = path.join(backup, path.basename(current));
  try {
    fs.renameSync(current, old);
    fs.renameSync(next, current);
  } catch (error) {
    if (fs.existsSync(old)) fs.renameSync(old, current);
    fs.rmdirSync(backup);
    throw error;
  }
  fs.rmSync(backup, { recursive: true, force: true });
}

module.exports = { newer, readUpdate, download, replaceable, swap, unpackedApp };
