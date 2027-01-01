import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/calendar';
import { SAMPLE, serializeCatalog } from '../src/store/catalog';
import { TERM_CONFIG, type BusyEvent, type TermConfig } from '../src/term.config';
import { applyAnswer, calendarName, parseCalendarLinks, withCalendars, type CalendarLink } from '../src/utils/calendarLinks';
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
    request: new Request('https://tiwi.example/api/calendar', { method: 'POST', headers, body: JSON.stringify(body) }),
    env,
  } as Parameters<typeof onRequestPost>[0]);

await test('the hosted function answers signed-in users of the same site only', async () => {
  const signedIn = { 'Cf-Access-Authenticated-User-Email': 'student@example.org' };
  const same = { origin: 'https://tiwi.example' };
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

const PERIOD = { start: '2027-01-01', end: '2027-01-31', label: 'Plan' };
const event = (title: string, day: number | string = '2027-01-05'): BusyEvent => ({ day, start: '09:00', end: '11:00', title, location: 'campus' });
const link = (id: string, events: BusyEvent[]): CalendarLink => ({ id, name: id, url: `https://calendar.example.org/${id}.ics`, commuteMin: 45, events, updatedAt: 1, failure: null });
const term = (events?: BusyEvent[]): TermConfig => ({
  ...TERM_CONFIG,
  period: PERIOD,
  ...(events ? { personalSchedule: { commuteMin: 20, dayStart: '08:00', dayEnd: '20:00', busyEvents: events } } : {}),
});
const titles = (t: TermConfig) => t.personalSchedule?.busyEvents.map((e) => e.title);
const calendar = (title: string) => ({
  ok: true as const,
  text: ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART:20270112T140000', 'DTEND:20270112T160000', `SUMMARY:${title}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'),
});

await test('calendar events join the fixed ones, and the student\'s settings stay', () => {
  const mine = term([event('Job', 3)]);
  const got = withCalendars(mine, [link('classes', [event('Algo')]), link('sport', [event('Judo'), event('Algo')])], 'fr');
  assert.deepEqual(titles(got), ['Job', 'Algo', 'Judo']);
  assert.deepEqual([got.personalSchedule?.commuteMin, got.personalSchedule?.dayStart], [20, '08:00']);
  assert.deepEqual(titles(mine), ['Job']);
  assert.equal(withCalendars(mine, [], 'fr'), mine);
});

await test('a student without a timetable gets the usual defaults and the chosen commute', () => {
  const got = withCalendars(term(), [link('classes', [event('Algo')])], 'fr').personalSchedule;
  assert.deepEqual([got?.commuteMin, got?.dayStart, got?.meals?.[0].title, got?.busyEvents.length], [45, '08:30', 'Déjeuner', 1]);
  // A calendar without any event must not change the study rhythm.
  assert.equal(withCalendars(term(), [link('classes', [])], 'fr').personalSchedule, undefined);
});

await test('a refresh replaces the events of its link; a failure keeps them with their date', () => {
  const before = link('classes', [event('Old')]);
  const fresh = applyAnswer(before, calendar('New'), PERIOD, 500);
  assert.deepEqual([fresh.events.map((e) => `${e.day} ${e.title}`), fresh.updatedAt, fresh.failure], [['2027-01-12 New'], 500, null]);
  const failed = applyAnswer(fresh, { ok: false, reason: 'refused' }, PERIOD, 900);
  assert.deepEqual([failed.events, failed.updatedAt, failed.failure], [fresh.events, 500, 'refused']);
  assert.equal(applyAnswer(failed, calendar('New'), PERIOD, 1000).failure, null);
});

await test('a calendar can name itself', () => {
  assert.equal(calendarName('BEGIN:VCALENDAR\r\nX-WR-CALNAME;VALUE=TEXT:Horaire\\, BA\r\n C2\r\nEND:VCALENDAR'), 'Horaire, BAC2');
  assert.equal(calendarName(ICS), '');
});

await test('damaged storage gives the links that can still be read', () => {
  const good = link('classes', [event('Algo')]);
  assert.deepEqual(parseCalendarLinks(JSON.stringify([good])), [good]);
  for (const bad of [null, '', '{', '5', '{"a":1}', '[null,3]']) assert.deepEqual(parseCalendarLinks(bad), []);
  assert.deepEqual(parseCalendarLinks(JSON.stringify([{ ...good, url: 'https://10.0.0.1/' }, { ...good, events: 'x' }])), [{ ...good, events: [] }]);
  assert.deepEqual(parseCalendarLinks(JSON.stringify([{ ...good, events: [event('Algo'), { day: 1 }, null] }])), [good]);
});

await test('neither the link nor its events reach what is exported or written in the workspace', () => {
  const mine = { ...SAMPLE, term: term([event('Job', 3)]) };
  withCalendars(mine.term, [link('classes', [event('Followed class')])], 'fr');
  const text = serializeCatalog(mine);
  assert.ok(text.includes('Job') && !text.includes('Followed class') && !text.includes('calendar.example.org'));
});

console.log(`${n} calendar tests passed`);
