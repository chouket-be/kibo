// Assembles what goes online: the public page (landing/) at the root, the built app (dist/) under app/.
// The server functions stay out: on an open site, the calendar reader would be a public relay.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../landing/en.js';

/** Turns the app's `_headers` file into the one of the site: `/*` covers everything, the other rules move under /app. */
export function siteHeaders(text) {
  return text.replace(/^\/(?!\*$)/gm, '/app/');
}

const SITE = 'https://tiwi.chouket.be';
/** The addresses a search engine should know; the web app is left out on purpose. */
export const PAGES = ['/', '/en/', '/licence', '/nouveautes', '/confidentialite'];

export const sitemap = () =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((page) => `  <url><loc>${SITE}${page}</loc></url>`).join('\n')}\n</urlset>\n`;

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** The English page, written from the French one. A text without a translation stops the build. */
export function englishPage(french) {
  const text = (key) => {
    if (typeof EN[key] !== 'string') throw new Error(`No English text for « ${key} » (landing/en.js).`);
    return escape(EN[key]);
  };
  const title = french.match(/<title>([^<]*)<\/title>/)[1];
  const description = french.match(/<meta name="description" content="([^"]*)"/)[1];
  return french
    .replace('<html lang="fr">', '<html lang="en">')
    .replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <base href="/" />')
    .replaceAll(title, text('page'))
    .replaceAll(description, text('description'))
    .replaceAll('"inLanguage": "fr"', '"inLanguage": "en"')
    .replace(`<link rel="canonical" href="${SITE}/" />`, `<link rel="canonical" href="${SITE}/en/" />`)
    .replace(`<meta property="og:url" content="${SITE}/" />`, `<meta property="og:url" content="${SITE}/en/" />`)
    .replace('content="fr_BE"', 'content="en_GB"')
    .replace('/shots/share-fr.jpg', '/shots/share-en.jpg')
    .replace(/(property="og:image:alt" content=")[^"]*/, `$1Tiwi: ${text('title')}`)
    .replace('href="/en/" hreflang="en"', 'href="/?lang=fr" hreflang="fr"')
    .replaceAll('href="app/?lang=fr"', 'href="app/?lang=en"')
    .replace(/(<(\w+)\b[^>]*\sdata-i18n="(\w+)"[^>]*>)[^<]*(<\/\2>)/g, (_, open, _tag, key, close) => `${open}${text(key)}${close}`)
    .replace(/<[^>]*\sdata-i18n-alt="(\w+)"[^>]*>/g, (tag, key) => tag.replace(/(\salt=")[^"]*/, `$1${text(key)}`))
    .replace(/<[^>]*\sdata-i18n-label="(\w+)"[^>]*>/g, (tag, key) => tag.replace(/(\saria-label=")[^"]*/, `$1${text(key)}`));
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
  mkdirSync(join(out, 'en'), { recursive: true });
  writeFileSync(join(out, 'en/index.html'), englishPage(readFileSync(join(landing, 'index.html'), 'utf8').replaceAll('\r\n', '\n')));
  writeFileSync(join(out, 'sitemap.xml'), sitemap());
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
  buildSite({ landing: at('landing'), dist: at('dist'), out: at('site') });
  console.log('Assembled the public page and the web app into site/');
}
