// Copies the Tiwi package files for the pages that have no build step:
// the public page (landing/) and the desktop setup pages (desktop/*.html).
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tokens = 'node_modules/@chouket-be/tokens';

/** What the desktop setup and capture pages draw. */
export const DESKTOP_ART = ['t-pupitre.svg', 't-pupitre-dark.svg', 'tiwi-bookmark.svg', 'sprites-inline.js'];

/** Replaces `out` with tokens/, styles/ and tiwi/ (the artwork named in `art`, plus the notice). */
export function copyTiwiPackage(out, art) {
  const fontsCss = readFileSync(join(root, tokens, 'fonts.css'), 'utf8');
  const fonts = [...fontsCss.matchAll(/url\('\.\/([^']+)'\)/g)].map((match) => match[1]);
  const files = [
    ...['tokens.css', 'fonts.css', 'motion.css', 'LICENSE', 'fonts/OFL.txt', ...fonts]
      .map((file) => [`${tokens}/${file}`, `tokens/${file}`]),
    ...['tiwi/motion.css', 'tiwi/carnet.css', 'tiwi/pedagogy.css', 'tiwi/lesson.css', 'tiwi/landing.css', 'tiwi-app.css']
      .map((file) => [`src/styles/${file}`, `styles/${file.replace('tiwi/', '')}`]),
    ...[...art, 'NOTICE.md'].map((file) => [`public/tiwi/${file}`, `tiwi/${file}`]),
  ];

  rmSync(out, { recursive: true, force: true });
  for (const [from, to] of files) {
    mkdirSync(dirname(join(out, to)), { recursive: true });
    copyFileSync(join(root, from), join(out, to));
  }
}
