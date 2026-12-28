// Copies the Kibo package files used by the public page into landing/assets/.
// landing/ is deployed as is, with no build, so the copies are committed.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fontFiles } from './kibo-fonts.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'landing/assets');
const tokens = 'node_modules/@chouket-be/tokens';

const FILES = {
  tokens: ['tokens.css', 'fonts.css', 'motion.css', 'LICENSE', 'fonts/OFL.txt', ...fontFiles(join(root, tokens))]
    .map((file) => [`${tokens}/${file}`, file]),
  styles: ['kibo/motion.css', 'kibo/carnet.css', 'kibo/pedagogy.css', 'kibo/lesson.css', 'kibo-app.css']
    .map((file) => [`src/styles/${file}`, file.replace('kibo/', '')]),
  kibo: [
    'k-pupitre.svg', 'k-pupitre-dark.svg', 'kibo-bookmark.svg', 'binary-search.svg',
    'kibo-glyphs-sprite.svg', 'NOTICE.md',
  ].map((file) => [`public/kibo/${file}`, file]),
};

rmSync(out, { recursive: true, force: true });
for (const [folder, files] of Object.entries(FILES)) {
  for (const [from, to] of files) {
    mkdirSync(dirname(join(out, folder, to)), { recursive: true });
    copyFileSync(join(root, from), join(out, folder, to));
  }
}
console.log('Synced the Kibo package files into landing/assets/');
