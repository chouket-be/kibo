// Copies the Kibo package files used by the public page into landing/assets/.
// landing/ is deployed as is, with no build, so the copies are committed.
import { fileURLToPath } from 'node:url';
import { copyKiboPackage } from './kibo-package.mjs';

copyKiboPackage(fileURLToPath(new URL('../landing/assets', import.meta.url)), [
  'k-pupitre.svg', 'k-pupitre-dark.svg', 'kibo-bookmark.svg', 'binary-search.svg', 'kibo-glyphs-sprite.svg',
]);
console.log('Synced the Kibo package files into landing/assets/');
