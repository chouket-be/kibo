// Assembles what goes online: the public page (landing/) at the root, the built app (dist/) under app/.
// The server functions stay out: on an open site, the calendar reader would be a public relay.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Turns the app's `_headers` file into the one of the site: `/*` covers everything, the other rules move under /app. */
export function siteHeaders(text) {
  return text.replace(/^\/(?!\*$)/gm, '/app/');
}

/** Replaces `out`. */
export function buildSite({ landing, dist, out }) {
  if (!existsSync(join(dist, 'index.html'))) throw new Error('No built app: run `npm run build` first.');
  if (existsSync(join(landing, 'app'))) throw new Error('landing/app would be overwritten by the web app.');
  rmSync(out, { recursive: true, force: true });
  cpSync(landing, out, { recursive: true });
  cpSync(dist, join(out, 'app'), { recursive: true });
  // The host reads this file at the root only.
  const headers = join(out, 'app/_headers');
  writeFileSync(join(out, '_headers'), siteHeaders(readFileSync(headers, 'utf8')));
  rmSync(headers);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
  buildSite({ landing: at('landing'), dist: at('dist'), out: at('site') });
  console.log('Assembled the public page and the web app into site/');
}
