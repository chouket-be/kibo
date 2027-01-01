// Copies the Tiwi package files used by the public page into landing/assets/.
// landing/ is deployed as is, with no build, so the copies are committed.
import { fileURLToPath } from 'node:url';
import { copyTiwiPackage } from './tiwi-package.mjs';

copyTiwiPackage(fileURLToPath(new URL('../landing/assets', import.meta.url)), [
  't-pupitre.svg', 't-pupitre-dark.svg', 'tiwi-bookmark.svg', 'binary-search.svg', 'tiwi-glyphs-sprite.svg',
]);
console.log('Synced the Tiwi package files into landing/assets/');
