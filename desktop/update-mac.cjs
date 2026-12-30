/**
 * Updates on macOS. The system's own updater needs a paid Apple signature, so Kibo does it:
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

/** Puts `next` where `current` is. Both must be on the same disk. */
function swap(current, next) {
  const old = `${current}.old`;
  fs.rmSync(old, { recursive: true, force: true });
  fs.renameSync(current, old);
  try {
    fs.renameSync(next, current);
  } catch (error) {
    fs.renameSync(old, current);
    throw error;
  }
  fs.rmSync(old, { recursive: true, force: true });
}

module.exports = { newer, readUpdate, download, replaceable, swap };
