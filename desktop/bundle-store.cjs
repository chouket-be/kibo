const fs = require('node:fs');
const path = require('node:path');

const BUNDLE_NAME = 'workspace-bundle.json';
const PREVIOUS_NAME = 'workspace-bundle.previous.json';

function readText(file) {
  try {
    // The app reads this file through fetch, which drops the byte order mark some Windows tools add.
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Replaces the workspace file only if it still holds what the app last read (`expectedText`, null when absent).
 * An agent may have written it meanwhile: the app must then read it again instead of erasing that work.
 * The replaced version stays next to it, and the rename keeps readers from seeing half a file.
 */
function saveBundle(workspacePath, text, expectedText) {
  fs.mkdirSync(workspacePath, { recursive: true });
  const dest = path.join(workspacePath, BUNDLE_NAME);
  const current = readText(dest);
  if (current !== expectedText) return { ok: false, reason: 'changed' };
  if (current === text) return { ok: true };
  if (current !== null) fs.writeFileSync(path.join(workspacePath, PREVIOUS_NAME), current, 'utf8');
  const tmp = `${dest}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, dest);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  return { ok: true };
}

module.exports = { saveBundle, BUNDLE_NAME, PREVIOUS_NAME };
