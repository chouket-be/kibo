import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { appHeaders, buildSite } from './build-site.mjs';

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

const root = mkdtempSync(join(tmpdir(), 'kibo-site-'));
const folder = (name: string, files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name, file)), { recursive: true });
    writeFileSync(join(root, name, file), text);
  }
  return join(root, name);
};

try {
  const landing = folder('landing', { 'index.html': 'page', '404.html': 'lost' });
  const dist = folder('dist', { 'index.html': 'app', 'sw.js': 'worker', _headers: '/*\n  X-A: 1\n' });
  const out = folder('out', { 'old.txt': 'old' });

  test('the rules of the app apply under /app only', () => {
    assert.equal(appHeaders('/*\n  X-A: 1\n\n/sw.js\n  B: 2\n'), '/app/*\n  X-A: 1\n\n/app/sw.js\n  B: 2\n');
  });

  test('the page is at the root and the app under app/', () => {
    buildSite({ landing, dist, out });
    const read = (file: string) => readFileSync(join(out, file), 'utf8');
    const has = (file: string) => existsSync(join(out, file));
    assert.equal(read('index.html'), 'page');
    assert.equal(read('app/index.html'), 'app');
    assert.equal(read('_headers'), '/app/*\n  X-A: 1\n');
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

  test('an unknown address has its own page: without it the host answers with the home page', () => {
    const page = readFileSync(new URL('../landing/404.html', import.meta.url), 'utf8');
    // Served at any depth, so a relative address would break.
    for (const [, address] of page.matchAll(/(?:href|src)="([^"]+)"/g)) assert.ok(address.startsWith('/'), address);
  });
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log(`Site: ${n} tests passed`);
