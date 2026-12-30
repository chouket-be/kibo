import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createCalendar, examsOf, isCalendar, readCalendar } from '../server/calendar';
import { createLibrary } from '../server/library';
import { fillExams, groupExams, matchCourses } from '../src/utils/calendarFill';
import type { ExamSetup } from '../src/types/setup';

process.env.TZ = 'Europe/Brussels';

const event = (summary: string, start: string, end: string, description = '', extra = '') =>
  `BEGIN:VEVENT\r\nUID:${summary}-${start}\r\nSUMMARY:${summary}\r\nDESCRIPTION:${description}\r\nDTSTART${start.includes(':') ? '' : ':'}${start}\r\nDTEND${end.includes(':') ? '' : ':'}${end}\r\n${extra}END:VEVENT\r\n`;
const calendar = (...events: string[]) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\n${events.join('')}END:VCALENDAR\r\n`;

// Same shape as a university export, with invented people and rooms
const ICS = calendar(
  event('CM: History of Art', '20260923T084500Z', '20260923T104500Z', 'DEMO1001-Q1\\n10h45 - 12h45\\nDupont A'),
  event('EXAM: Marine biology: methods of the field a\r\n nd lab', '20270106T073000Z', '20270106T173000Z', 'DEMO1002=O\\n08h30 - 18h30'),
  event('EXAM: Marine biology: methods of the field and lab', '20270122T073000Z', '20270122T173000Z', 'DEMO1002=O\\n08h30 - 18h30'),
  event('EXAM: Marine chemistry and the science of cooking', '20270112T140000Z', '20270112T170000Z', 'DEMO1003=E\\n15h00 - 18h00'),
  event('EXAM: History of Art', '20270119T150000Z', '20270119T170000Z', 'DEMO1001=E\\n16h00 - 18h00'),
  event('EXAM: Music theory', '20270617T070000Z', '20270617T090000Z', 'DEMO1004=E'),
);

const read = (text: string) => examsOf(readCalendar(text, '2026-12-30'), '2026-12-30');

test('the exams of the next session are read in local time, and nothing else', () => {
  assert.deepEqual(read(ICS).map((e) => [e.code, e.date, e.time, e.minutes, e.oral]), [
    ['DEMO1002', '2027-01-06', '08:30', null, true],
    ['DEMO1003', '2027-01-12', '15:00', 180, false],
    ['DEMO1001', '2027-01-19', '16:00', 120, false],
    ['DEMO1002', '2027-01-22', '08:30', null, true],
  ]);
});

test('a long range is a passing window, not a duration', () => {
  const [oral] = read(ICS);
  assert.deepEqual(oral.window, ['08:30', '18:30']);
  assert.equal(oral.title, 'Marine biology: methods of the field and lab');
});

test('a time zone named in the file, a repeated event and a whole day are understood', () => {
  const zone = 'BEGIN:VTIMEZONE\r\nTZID:America/New_York\r\nBEGIN:STANDARD\r\nDTSTART:19701101T020000\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n';
  const exams = read(calendar(zone,
    event('Examen de droit', ';TZID=America/New_York:20270105T030000', ';TZID=America/New_York:20270105T050000'),
    event('Partiel de chimie', '20261216T080000Z', '20261216T100000Z', '', 'RRULE:FREQ=WEEKLY;COUNT=4\r\n'),
    event('Examen de latin', ';VALUE=DATE:20270120', ';VALUE=DATE:20270121'),
  ));
  assert.deepEqual(exams.map((e) => [e.title, e.date, e.time, e.minutes]), [
    ['Partiel de chimie', '2026-12-30', '09:00', 120],
    ['Examen de droit', '2027-01-05', '09:00', 120],
    ['Partiel de chimie', '2027-01-06', '09:00', 120],
    ['Examen de latin', '2027-01-20', '', null],
  ]);
});

test('lessons that mention an exam and visits of the copies are not exams', () => {
  assert.deepEqual(read(calendar(
    event('CM: Droit', '20270105T080000Z', '20270105T100000Z', 'Questions avant l’examen'),
    event('Consultation des copies d’examen', '20270106T080000Z', '20270106T100000Z'),
  )), []);
});

test('only a calendar is taken for a calendar', () => {
  assert.equal(isCalendar(ICS), true);
  assert.equal(isCalendar('\uFEFF' + ICS), true);
  assert.equal(isCalendar('<!doctype html><p>BEGIN:VCALENDAR</p>'), false);
});

test('courses are matched by code, by its digits, then by title, and never in doubt', () => {
  const groups = groupExams(read(ICS));
  const found = (title: string, code = '') => matchCourses(groups, [{ title, code }])[0]?.code ?? null;
  assert.equal(found('Réseaux', 'demo 1002'), 'DEMO1002');
  assert.equal(found('Art', '1001'), 'DEMO1001');
  assert.equal(found('Marine chemistry and the science of cooking'), 'DEMO1003');
  assert.equal(found('Marine'), null, 'two courses contain this word');
  assert.equal(found('Histoire'), null);
});

const card = (patch: Partial<ExamSetup> = {}): ExamSetup => ({ id: 'c1', code: '', title: 'History of Art', date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: 'fr', links: [], folders: [], ...patch });

test('an empty card is filled, and what the student typed is kept', () => {
  const groups = groupExams(read(ICS));
  const [filled] = fillExams([card()], groups).exams;
  assert.deepEqual([filled.date, filled.time, filled.minutes, filled.oral, filled.code], ['2027-01-19', '16:00', 120, false, 'DEMO1001']);
  const [kept] = fillExams([card({ date: '2027-01-20' })], groups).exams;
  assert.deepEqual([kept.date, kept.time], ['2027-01-20', '09:00']);
  const [same] = fillExams([card({ date: '2027-01-19', time: '17:00', code: 'X' })], groups).exams;
  assert.deepEqual([same.time, same.code], ['17:00', 'X']);
});

test('with two dates the student chooses, and the rest is already there', () => {
  const groups = groupExams(read(ICS));
  const result = fillExams([card({ title: 'Marine biology: methods of the field and lab' })], groups);
  assert.equal(result.exams[0].date, '');
  assert.deepEqual([result.exams[0].oral, result.exams[0].code], [true, 'DEMO1002']);
  assert.deepEqual(result.choices.c1.map((e) => e.date), ['2027-01-06', '2027-01-22']);
  const chosen = fillExams([{ ...result.exams[0], date: '2027-01-22' }], groups);
  assert.equal(chosen.exams[0].time, '08:30');
});

test('exams of other courses are offered, not added', () => {
  const result = fillExams([card()], groupExams(read(ICS)));
  assert.deepEqual(result.others.map((g) => g.code), ['DEMO1002', 'DEMO1003']);
  assert.equal(result.exams.length, 1);
});

/* ---------- Receiving and following ---------- */

const answer = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, { status, headers });
const LINK = 'https://horaire.example/private/s3cret';

function follower(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-cal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const library = createLibrary(dir);
  const web = { text: ICS, status: 200, now: Date.parse('2026-12-30T08:00:00Z'), asked: [] as string[] };
  const calendar_ = createCalendar(library, {
    fetch: async (url) => (web.asked.push(url), answer(web.text, web.status)),
    now: () => web.now,
    today: () => '2026-12-30',
  });
  const tomorrow = () => (web.now += 25 * 3_600_000);
  return { dir, library, web, cal: calendar_, tomorrow };
}

test('a calendar link is fetched by Sprint itself, and webcal is https', async (t) => {
  const { cal, web } = follower(t);
  const got = await cal.link(LINK.replace('https', 'webcal'));
  assert.equal(web.asked[0], LINK);
  assert.equal(got.page, false);
  assert.equal(cal.view().following, true);
  assert.equal(cal.view().exams.length, 4);
  assert.ok(!JSON.stringify(cal.view()).includes('s3cret'), 'the link never goes back to the window');
});

test('a web page is left to the Chrome window, and a refused link asks for the file', async (t) => {
  const { cal, web } = follower(t);
  web.text = '<!doctype html><h1>Horaire</h1>';
  assert.equal((await cal.link(LINK)).page, true);
  assert.equal(cal.view().following, false);
  web.status = 403;
  await assert.rejects(cal.link(LINK), /télécharge le fichier/);
});

test('no address of this computer or the home network, even after a redirect', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-cal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const asked: string[] = [];
  const cal = createCalendar(createLibrary(dir), {
    fetch: async (url) => (asked.push(url), answer('', 302, { location: 'https://192.168.1.1/a.ics' })),
  });
  await assert.rejects(cal.link('https://horaire.example/a'), /adresse/);
  await assert.rejects(cal.link('https://localhost/a.ics'), /adresse/);
  assert.deepEqual(asked, ['https://horaire.example/a']);
});

test('a moved exam is told, and changes the plan only when the student says so', async (t) => {
  const { cal, web, library, tomorrow } = follower(t);
  await cal.link(LINK);
  const oralCard = card({ id: 'c2', code: 'DEMO1002', title: 'Networks', date: '2027-01-22', time: '09:00', oral: true });
  library.saveSettings({ exams: [card({ date: '2027-01-19', time: '16:00', code: 'DEMO1001' }), oralCard] });

  await cal.refresh();
  assert.equal(web.asked.length, 1, 'read at most once a day');
  tomorrow();
  await cal.refresh();
  assert.deepEqual(cal.view().changes, [], 'the hour of the oral, typed by the student, raises nothing');

  web.text = ICS.replaceAll('20270119T150000Z', '20270120T130000Z').replaceAll('20270119T170000Z', '20270120T150000Z');
  tomorrow();
  await cal.refresh();
  const [change] = cal.view().changes;
  assert.deepEqual([change.title, change.from?.date, change.to?.date, change.to?.time], ['History of Art', '2027-01-19', '2027-01-20', '14:00']);
  assert.equal(library.settings().exams[0].date, '2027-01-19');
  cal.answer(change.id, true);
  assert.deepEqual([library.settings().exams[0].date, library.settings().exams[0].time], ['2027-01-20', '14:00']);
  assert.deepEqual(cal.view().changes, []);
});

test('a vanished exam erases nothing, and a dead link is told after three days', async (t) => {
  const { cal, web, library, tomorrow } = follower(t);
  await cal.link(LINK);
  library.saveSettings({ exams: [card({ date: '2027-01-19', time: '16:00' })] });
  web.text = ICS.replaceAll('EXAM: History of Art', 'CM: History of Art').replaceAll('DEMO1001=E', 'DEMO1001-Q1');
  tomorrow();
  await cal.refresh();
  const [change] = cal.view().changes;
  assert.equal(change.to, null);
  cal.answer(change.id, false);
  assert.equal(library.settings().exams[0].date, '2027-01-19');

  web.status = 500;
  tomorrow();
  await cal.refresh();
  assert.equal(cal.view().failing, false);
  for (let i = 0; i < 3; i++) tomorrow(), await cal.refresh();
  assert.equal(cal.view().failing, true);
  assert.equal(cal.view().exams.length, 3, 'the last reading is kept');
  cal.forget();
  assert.deepEqual([cal.view().following, cal.view().failing], [false, false]);
});
