const fs = require('node:fs');
const path = require('node:path');

/** Where a student or their agent adds what a built copy alone would show. */
const OWN = ['src/simulators', 'src/figures', 'public'];

function holdsMore(study, template, folder) {
  const root = path.join(study, folder);
  return fs.existsSync(root) && fs.readdirSync(root, { recursive: true, withFileTypes: true }).some((file) => {
    if (!file.isFile() || file.name.startsWith('.')) return false;
    const relative = path.relative(study, path.join(file.parentPath, file.name));
    if (fs.existsSync(path.join(template, relative))) return false;
    // Former bundled artwork is not a custom addition to a study folder.
    const renamed = folder === 'public' && relative
      .replace(/^public([\\/])kibo([\\/]|-)/, 'public$1tiwi$2')
      .replace(/([\\/])k-pupitre/, '$1t-pupitre')
      .replace(/([\\/])kibo-/, '$1tiwi-');
    return !(renamed && renamed !== relative && fs.existsSync(path.join(template, renamed)));
  });
}

/**
 * The copy of the app built in a study folder, or null when the app of this version must be shown.
 * That copy stays at the age of its build: it is kept only for what exists nowhere else, courses
 * without a workspace file, or activities added to the folder.
 */
function studyCopy(study, template) {
  const dist = path.join(study, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) return null;
  if (!fs.existsSync(path.join(study, 'workspace-bundle.json'))) return dist;
  return OWN.some((folder) => holdsMore(study, template, folder)) ? dist : null;
}

module.exports = { studyCopy };
