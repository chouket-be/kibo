const fs = require('node:fs');

/**
 * The configuration survives a reinstall. A folder left by an older version would open the app
 * without a word: the student is asked once whether to keep it.
 */
function mustAskToKeep(saved) {
  return Boolean(saved.workspacePath && !saved.saveConfirmed && fs.existsSync(saved.workspacePath));
}

/** `base`, or `base 2`, `base 3`… : the first that does not exist, so starting over erases nothing. */
function freshFolder(base) {
  let folder = base;
  for (let n = 2; fs.existsSync(folder); n++) folder = `${base} ${n}`;
  return folder;
}

module.exports = { mustAskToKeep, freshFolder };
