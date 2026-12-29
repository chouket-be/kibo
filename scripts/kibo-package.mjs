// Copies the Kibo package files for the pages that have no build step:
// the public page (landing/) and the desktop setup pages (desktop/*.html).
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tokens = 'node_modules/@chouket-be/tokens';

/** Replaces `out` with tokens/, styles/ and kibo/ (the artwork named in `art`, plus the notice). */
export function copyKiboPackage(out, art) {
  const fontsCss = readFileSync(join(root, tokens, 'fonts.css'), 'utf8');
  const fonts = [...fontsCss.matchAll(/url\('\.\/([^']+)'\)/g)].map((match) => match[1]);
  const files = [
    ...['tokens.css', 'fonts.css', 'motion.css', 'LICENSE', 'fonts/OFL.txt', ...fonts]
      .map((file) => [`${tokens}/${file}`, `tokens/${file}`]),
    ...['kibo/motion.css', 'kibo/carnet.css', 'kibo/pedagogy.css', 'kibo/lesson.css', 'kibo/landing.css', 'kibo-app.css']
      .map((file) => [`src/styles/${file}`, `styles/${file.replace('kibo/', '')}`]),
    ...[...art, 'NOTICE.md'].map((file) => [`public/kibo/${file}`, `kibo/${file}`]),
  ];

  rmSync(out, { recursive: true, force: true });
  for (const [from, to] of files) {
    mkdirSync(dirname(join(out, to)), { recursive: true });
    copyFileSync(join(root, from), join(out, to));
  }
}
