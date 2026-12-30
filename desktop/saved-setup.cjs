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

/**
 * The one setup (`setup`) is offered until it is done. `app`: a study folder, or no exam to prepare.
 * `ask`: a folder left by an older version, which the student decides about.
 * `prepared`: the engine already has the student's courses.
 */
function startScreen(saved, prepared = false) {
  if (saved.mode === 'exam' || saved.setupPending) return prepared ? 'app' : 'setup';
  if (saved.workspacePath && fs.existsSync(saved.workspacePath)) return mustAskToKeep(saved) ? 'ask' : 'app';
  return saved.mode === 'app' ? 'app' : 'setup';
}

/** What a reset keeps. The port: the progress the window remembers is tied to the address. */
function afterReset({ lang, theme, serverPort }) {
  return { ...(lang && { lang }), ...(theme && { theme }), ...(serverPort && { serverPort }) };
}

/** Renames `folder` out of the way; nothing is erased. */
function setAside(folder) {
  if (fs.existsSync(folder)) fs.renameSync(folder, freshFolder(`${folder}.ancien`));
}

module.exports = { mustAskToKeep, freshFolder, startScreen, afterReset, setAside };
