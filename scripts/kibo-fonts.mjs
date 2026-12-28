import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Font files that the package's fonts.css points to, relative to the package. */
export function fontFiles(tokensDir) {
  const css = readFileSync(join(tokensDir, 'fonts.css'), 'utf8');
  return [...css.matchAll(/url\('\.\/([^']+)'\)/g)].map((match) => match[1]);
}
