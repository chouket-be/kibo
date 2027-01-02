import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSite, englishPage, PAGES, sitemap, siteHeaders } from './build-site.mjs';
import { device, DOWNLOADS } from '../landing/device.js';

let n = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    n++;
  } catch (err) {
    console.error('FAIL', name, (err as Error).message);
    process.exitCode = 1;
  }
};

const root = mkdtempSync(join(tmpdir(), 'tiwi-site-'));
const folder = (name: string, files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name, file)), { recursive: true });
    writeFileSync(join(root, name, file), text);
  }
  return join(root, name);
};

try {
  const home = readFileSync(new URL('../landing/index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const landing = folder('landing', { 'index.html': home, '404.html': 'lost' });
  const dist = folder('dist', { 'index.html': 'app', 'sw.js': 'worker', _headers: '/*\n  X-A: 1\n' });
  const out = folder('out', { 'old.txt': 'old' });

  test('the protections cover the whole site, the other rules of the app stay under /app', () => {
    // One rule for both: the host joins the values of two rules that match the same address.
    assert.equal(siteHeaders('/*\n  X-A: 1\n\n/sw.js\n  B: 2\n'), '/*\n  X-A: 1\n\n/app/sw.js\n  B: 2\n');
  });

  test('the page is at the root and the app under app/', () => {
    buildSite({ landing, dist, out });
    const read = (file: string) => readFileSync(join(out, file), 'utf8');
    const has = (file: string) => existsSync(join(out, file));
    assert.equal(read('index.html'), home);
    assert.ok(has('en/index.html') && has('sitemap.xml'));
    assert.equal(read('app/index.html'), 'app');
    assert.equal(read('_headers'), '/*\n  X-A: 1\n');
    assert.ok(has('404.html') && has('app/sw.js'));
    assert.ok(!has('app/_headers') && !has('old.txt') && !has('functions'));
  });

  test('a missing build stops everything', () => {
    assert.throws(() => buildSite({ landing, dist: join(root, 'nowhere'), out }), /npm run build/);
  });

  test('a landing folder named app is refused, it would be overwritten', () => {
    const withApp = folder('with-app', { 'index.html': 'page', 'app/index.html': 'other' });
    assert.throws(() => buildSite({ landing: withApp, dist, out }), /app/);
  });

  test('the protections of the real site are complete, and the public pages respect them', () => {
    // A checkout on Windows ends its lines differently
    const rules = siteHeaders(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
    const all = rules.split(/\n(?=\/)/).find((rule) => rule.startsWith('/*\n')) ?? '';
    for (const name of ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']) {
      assert.ok(all.includes(`${name}: `), name);
    }
    for (const file of ['index.html', 'licence.html', 'nouveautes.html', 'confidentialite.html', '404.html']) {
      const page = readFileSync(new URL(`../landing/${file}`, import.meta.url), 'utf8');
      // The policy blocks scripts written in the page and files from elsewhere.
      assert.doesNotMatch(page, /<script(?![^>]*(?:\ssrc=|type="application\/ld\+json"))|\son\w+="|(?:src|<link(?![^>]*rel="(?:canonical|alternate)")[^>]*href)="(?:https?:)?\/\//, file);
    }
  });

  test('an unknown address has its own page: without it the host answers with the home page', () => {
    const page = readFileSync(new URL('../landing/404.html', import.meta.url), 'utf8');
    // Served at any depth, so a relative address would break.
    for (const [, address] of page.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(address.startsWith('/'), address);
  });
  const landingFile = (file: string) => readFileSync(new URL(`../landing/${file}`, import.meta.url), 'utf8');

  test('the button follows the device, and a doubt opens the web version', () => {
    const cases: [string, number, string][] = [
      ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'win'],
      ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'mac'],
      ['Mozilla/5.0 (X11; Linux x86_64)', 0, 'linux'],
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 'web'],
      ['Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', 5, 'web'],
      // An iPad presents itself as a Mac
      ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'web'],
      ['Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5, 'web'],
      ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', 0, 'web'],
      ['SomethingElse/1.0', 0, 'web'],
    ];
    for (const [agent, touch, expected] of cases) assert.equal(device(agent, touch), expected, agent);
  });

  test('desktop downloads follow the latest stable release', () => {
    assert.deepEqual(DOWNLOADS, {
      win: 'https://github.com/chouket-be/tiwi/releases/latest/download/Tiwi-Setup.exe',
      mac: 'https://github.com/chouket-be/tiwi/releases/latest/download/Tiwi.dmg',
      linux: 'https://github.com/chouket-be/tiwi/releases/latest/download/Tiwi.AppImage',
    });
  });

  test('the only static GitHub link is the link to the repository', () => {
    for (const file of ['index.html', 'licence.html', 'nouveautes.html', 'confidentialite.html']) {
      const links = [...landingFile(file).matchAll(/href="(https:\/\/github\.com[^"]*)"/g)].map((m) => m[1]);
      assert.deepEqual(links, ['https://github.com/chouket-be/tiwi'], file);
    }
  });

  test('the page says « ton assistant », and every picture it names exists', () => {
    for (const file of ['index.html', 'licence.html', 'nouveautes.html', 'confidentialite.html', 'page.js', 'en.js', 'llms.txt']) assert.doesNotMatch(landingFile(file), /\bIA\b|\bAI\b|\bagents?\b/, file);
    const pictures = [...landingFile('index.html').matchAll(/(?:src|srcset)="((?:assets|shots)\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(pictures.length > 4);
    for (const picture of pictures) assert.ok(existsSync(new URL(`../landing/${picture}`, import.meta.url)), picture);
  });

  test('the English page is the French one translated, at its own address', () => {
    const english = englishPage(home);
    assert.match(english, /<html lang="en">/);
    assert.match(english, /<base href="\/" \/>/);
    assert.match(english, /rel="canonical" href="https:\/\/tiwi\.chouket\.be\/en\/"/);
    assert.match(english, /A study plan you can keep\./);
    // Only the link to the other language stays French.
    assert.doesNotMatch(english.replace('Version française', ''), /[éèàêç]/);
    assert.throws(() => englishPage(home.replace('data-i18n="lead"', 'data-i18n="unknown"')), /unknown/);
  });

  test('the language links land in the chosen language even on a previously used device', () => {
    for (const [lang, page] of [['fr', home], ['en', englishPage(home)]] as const) {
      const appLinks = [...page.matchAll(/href="(app\/[^"]*)"/g)];
      assert.ok(appLinks.length > 0);
      for (const [, href] of appLinks) assert.equal(new URL(href, 'https://tiwi.chouket.be/').searchParams.get('lang'), lang);
    }
    const footer = englishPage(home).match(/href="([^"]*)" hreflang="fr" data-i18n="otherLang"/);
    assert.ok(footer);
    const target = new URL(footer[1], 'https://tiwi.chouket.be/en/');
    assert.equal(target.pathname, '/');
    assert.equal(target.searchParams.get('lang'), 'fr');
  });

  test('the missing-page message and return link share the language of the English site', () => {
    const page = landingFile('404.html');
    const script = page.match(/<script[^>]+src="\/([^"]+)"/);
    assert.ok(script, 'the 404 must be able to choose its language on any URL');
    const heading = { textContent: '' };
    const home = { textContent: '', href: '/' };
    const document = {
      documentElement: { lang: 'fr' },
      referrer: 'https://tiwi.chouket.be/en/',
      title: 'Tiwi : cette page n’existe pas',
      querySelector: (tag: string) => tag === 'h1' ? heading : tag === 'a' ? home : null,
    };
    runInNewContext(landingFile(script[1]), {
      document, URL, URLSearchParams, location: new URL('https://tiwi.chouket.be/missing/deep/link'), localStorage: { getItem: () => 'fr' },
    });
    assert.equal(document.documentElement.lang, 'en');
    assert.match(document.title, /page not found/i);
    assert.match(heading.textContent, /page not found/i);
    assert.equal(home.href, '/en/');
    assert.match(home.textContent, /back to/i);
  });

  test('a shared or found page says what it is', () => {
    for (const page of [home, englishPage(home)]) {
      const data = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
      assert.equal(data.offers.price, '0');
      // No rating or review is ever made up.
      assert.ok(!('aggregateRating' in data) && !('review' in data));
      const picture = page.match(/property="og:image" content="https:\/\/tiwi\.chouket\.be\/([^"]+)"/)![1];
      assert.ok(existsSync(new URL(`../landing/${picture}`, import.meta.url)), picture);
    }
    for (const address of PAGES) assert.ok(sitemap().includes(`<loc>https://tiwi.chouket.be${address}</loc>`), address);
    assert.match(landingFile('robots.txt'), /^Sitemap: https:\/\/tiwi\.chouket\.be\/sitemap\.xml$/m);
    assert.doesNotMatch(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /lang="en"/);
  });
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log(`Site: ${n} tests passed`);
