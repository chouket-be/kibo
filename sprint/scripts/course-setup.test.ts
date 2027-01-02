import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const dir = mkdtempSync(join(tmpdir(), 'tiwi-course-setup-'));
process.env.SPRINT_HOME = dir;
process.env.SPRINT_DATA = join(dir, 'data');
process.env.SPRINT_DRIVE = join(dir, 'drive');
process.env.SPRINT_AGY = join(dir, 'no-assistant');
after(() => rmSync(dir, { recursive: true, force: true }));

// The engine reads the isolated profile paths when its modules load.
const { createApi } = await import('../server/api');
const { chromePath } = await import('../server/browser');
const moodle = 'https://moodle.example.edu/course/view.php?id=42';
const exam = { id: 'law', code: 'LAW', title: 'Law', date: '', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'en', links: [moodle], folders: [] } as const;

async function setup(t: TestContext) {
  const api = createApi(mkdtempSync(join(dir, 'api-')), { settleMs: 1, run: async () => assert.fail('Unexpected assistant request') });
  api.library.saveSettings({ step: 'courses', exams: [{ ...exam, links: [moodle], folders: [] }] });
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    plugins: [{
      name: 'course-setup-test-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/api/setup') {
            res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: 'gemini', signedIn: true }));
          } else void api.handle(req, res, next);
        });
      },
    }],
  });
  t.after(() => vite.close());
  await vite.listen();
  return { api, url: `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}` };
}

test('settings refuse non-public or non-HTTPS course addresses and keep the Moodle link', async (t) => {
  const { api, url } = await setup(t);
  const save = (link: string) => fetch(`${url}/api/settings`, { method: 'POST', body: JSON.stringify({ exams: [{ ...exam, links: [link] }] }) });
  for (const link of ['https://localhost/course', 'http://moodle.example.edu/course', 'not an address']) {
    const response = await save(link);
    assert.deepEqual([response.ok, api.library.settings().exams[0].links], [false, [moodle]], link);
    assert.match((await response.json()).error, /https/i);
  }
  const replacement = 'https://other.example.edu/course';
  assert.equal((await save(replacement)).ok, true);
  assert.deepEqual(api.library.settings().exams[0].links, [replacement]);
});

test('the course form saves changes without an exam date and explains when preparation needs it', { skip: !chromePath() }, async (t) => {
  const { url } = await setup(t);
  const browser = await chromium.launch({ executablePath: chromePath()!, args: ['--disable-background-networking'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.route('**/*', (route) => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.addInitScript(() => Object.assign(window, { atelierInstaller: {} }));
  await page.goto(`${url}/?lang=en#/setup/law`);
  const prepare = page.getByRole('button', { name: 'Prepare the course' });
  await prepare.waitFor();
  await page.getByLabel('Name of the course').fill('Civil law');
  await page.getByText('Details of the exam', { exact: true }).click();
  await page.getByLabel('Conditions').fill('Open book');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.waitFor();
  assert.equal(await save.isEnabled(), true, 'An unknown date must not disable saving the course');
  const [saved] = await Promise.all([page.waitForResponse('**/api/settings'), save.click()]);
  assert.equal(saved.ok(), true);
  const app = await (await fetch(`${url}/api/app`)).json();
  assert.deepEqual([app.settings.exams[0].title, app.settings.exams[0].conditions, app.settings.exams[0].date], ['Civil law', 'Open book', '']);
  assert.equal(await prepare.isDisabled(), true);
  assert.match(await prepare.getAttribute('aria-describedby').then((id) => page.locator(`[id="${id}"]`).innerText()), /exam date/i);

  await page.getByLabel('Date of the exam').fill('2099-01-30');
  await save.click();
  await page.getByRole('button', { name: 'Prepare the course', disabled: false }).waitFor();
  assert.equal(await prepare.isEnabled(), true);
});
