import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/calendar';
import { cleanCalendarLink, readCalendar } from '../functions/lib/calendar-reader.mjs';

let n = 0;
const test = async (name: string, f: () => void | Promise<void>) => {
  try {
    await f();
    n++;
  } catch (e) {
    console.error('FAIL', name, (e as Error).message);
    process.exitCode = 1;
  }
};

const ICS = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR';
const LINK = 'https://calendar.example.org/secret-token.ics';
type Fetch = typeof fetch;
const answers = (make: (url: string) => Response) => {
  const asked: string[] = [];
  const fake = (async (url: string) => {
    asked.push(url);
    return make(url);
  }) as unknown as Fetch;
  return { fake, asked };
};
const reasonOf = async (raw: string, make: (url: string) => Response, more = {}) => {
  const res = await readCalendar(raw, { fetch: answers(make).fake, ...more });
  return res.ok ? 'ok' : res.reason;
};
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

await test('a link is accepted as pasted, webcal included', () => {
  assert.equal(cleanCalendarLink(`  ${LINK}\n`), LINK);
  assert.equal(cleanCalendarLink('webcal://calendar.example.org/a.ics?x=1'), 'https://calendar.example.org/a.ics?x=1');
});

await test('other schemes, passwords and private addresses are refused', () => {
  for (const bad of [
    '', 'calendar', 'http://example.org/a.ics', 'file:///etc/passwd', 'javascript:alert(1)', 'https://user:pw@example.org/a.ics',
    'https://localhost/a.ics', 'https://printer.local/a.ics', 'https://nas/a.ics', 'https://127.0.0.1/a.ics', 'https://2130706433/a.ics',
    'https://10.0.0.1/', 'https://172.20.0.1/', 'https://192.168.1.1/', 'https://169.254.169.254/latest', 'https://100.100.1.1/',
    'https://[::1]/', 'https://[fd00::1]/', 'https://[fe80::1]/', 'https://[::ffff:10.0.0.1]/',
  ]) {
    assert.equal(cleanCalendarLink(bad), null, bad);
  }
  assert.ok(cleanCalendarLink('https://8.8.8.8/a.ics'));
  assert.ok(cleanCalendarLink('https://[2606:4700::1111]/a.ics'));
});

await test('a calendar is read, after redirects too', async () => {
  const { fake, asked } = answers((url) => (url === LINK ? redirect('/moved.ics') : new Response(`\uFEFF${ICS}`)));
  assert.deepEqual(await readCalendar(LINK, { fetch: fake }), { ok: true, text: ICS });
  assert.deepEqual(asked, [LINK, 'https://calendar.example.org/moved.ics']);
});

await test('a redirect or a name that leads to a private address is refused', async () => {
  const { fake, asked } = answers(() => redirect('https://192.168.1.1/a.ics'));
  assert.deepEqual(await readCalendar(LINK, { fetch: fake }), { ok: false, reason: 'bad-link' });
  assert.equal(asked.length, 1);
  assert.equal(await reasonOf(LINK, () => redirect('http://calendar.example.org/a.ics')), 'bad-link');
  assert.equal(await reasonOf(LINK, () => new Response(ICS), { lookup: async () => ['8.8.8.8', '10.0.0.5'] }), 'bad-link');
  assert.equal(await reasonOf(LINK, () => new Response(ICS), { lookup: async () => ['8.8.8.8'] }), 'ok');
});

await test('five redirects are followed, not six', async () => {
  const chain = (length: number) => (url: string) => {
    const step = Number(new URL(url).searchParams.get('n') ?? 0);
    return step < length ? redirect(`/a.ics?n=${step + 1}`) : new Response(ICS);
  };
  assert.equal(await reasonOf(LINK, chain(5)), 'ok');
  assert.equal(await reasonOf(LINK, chain(6)), 'no-answer');
});

await test('each failure has its own reason and never repeats the link', async () => {
  for (const status of [401, 403, 404, 410]) assert.equal(await reasonOf(LINK, () => new Response('', { status })), 'refused');
  assert.equal(await reasonOf(LINK, () => new Response('', { status: 500 })), 'no-answer');
  assert.equal(await reasonOf(LINK, () => { throw new Error(`cannot reach ${LINK}`); }), 'no-answer');
  assert.equal(await reasonOf(LINK, () => new Response('<html>Sign in</html>')), 'not-calendar');
  assert.equal(await reasonOf(LINK, () => new Response(ICS + 'x'.repeat(100)), { maxBytes: 100 }), 'too-large');
  const never = ((_: string, init: RequestInit) =>
    new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as Fetch;
  assert.deepEqual(await readCalendar(LINK, { fetch: never, timeoutMs: 20 }), { ok: false, reason: 'no-answer' });
});

const ask = (headers: Record<string, string>, body: unknown = { url: LINK }, env: object = { STUDY_SYNC: {} }) =>
  onRequestPost({
    request: new Request('https://kibo.example/api/calendar', { method: 'POST', headers, body: JSON.stringify(body) }),
    env,
  } as Parameters<typeof onRequestPost>[0]);

await test('the hosted function answers signed-in users of the same site only', async () => {
  const signedIn = { 'Cf-Access-Authenticated-User-Email': 'student@example.org' };
  const same = { origin: 'https://kibo.example' };
  assert.equal((await ask(same)).status, 401);
  assert.equal((await ask({ ...signedIn, ...same }, undefined, {})).status, 501);
  assert.equal((await ask({ ...signedIn, origin: 'https://evil.example' })).status, 403);
  assert.equal((await ask(signedIn)).status, 403);
  assert.equal((await ask({ ...signedIn, ...same }, { url: 5 })).status, 400);

  const real = globalThis.fetch;
  globalThis.fetch = answers(() => new Response(ICS)).fake;
  try {
    const res = await ask({ ...signedIn, ...same });
    assert.deepEqual([res.status, res.headers.get('cache-control'), await res.json()], [200, 'no-store', { ok: true, text: ICS }]);
  } finally {
    globalThis.fetch = real;
  }
});

console.log(`${n} calendar tests passed`);
