const fs = require('node:fs');
const path = require('node:path');

/** Where a student or their agent adds what a built copy alone would show. */
const OWN = ['src/simulators', 'src/figures', 'public'];

const holdsMore = (study, template, folder) =>
  fs.existsSync(path.join(study, folder)) &&
  fs.readdirSync(path.join(study, folder), { recursive: true, withFileTypes: true }).some(
    (file) => file.isFile() && !file.name.startsWith('.') && !fs.existsSync(path.join(template, path.relative(study, path.join(file.parentPath, file.name))))
  );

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
