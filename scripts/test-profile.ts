import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERM_CONFIG, type PersonalScheduleConfig, type TermConfig } from '../src/term.config';
import { applyProfile, backupText, DEFAULT_PROFILE, lighten, loadProfile, readBackup, profileOf, restoreBackup, readProfile, saveProfile, rhythmOf, withRhythm, type RestoredProgress, type StudentProfile } from '../src/store/profile';
import { COURSES } from '../src/data';
import { buildPlan } from '../src/utils/planner';
import { DEFAULT_STATE, withDefaults } from '../src/store/state';
import { validateImportJson } from '../src/utils/importValidation';
import { withCalendars } from '../src/utils/calendarLinks';
import { personalScheduleFor } from '../src/utils/personalSchedule';
import { buildExamDayBlocks, computePersonalDay, enumerateDates } from '../src/utils/scheduleEngine';

const store = new Map<string, string>();
let full = false;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, text: string) => {
      if (full) throw new Error('QuotaExceededError');
      store.set(key, text);
    },
    removeItem: (key: string) => void store.delete(key),
  },
});

let n = 0;
const test = (name: string, fn: () => void | Promise<void>) => {
  try {
    const pending = fn();
    if (pending) return pending.then(() => { n++; }, (err: Error) => {
      console.error('FAIL', name, err.message.slice(0, 400));
      process.exitCode = 1;
    });
    n++;
  } catch (err) {
    console.error('FAIL', name, (err as Error).message.slice(0, 400));
    process.exitCode = 1;
  }
};

const MODES = ['normal', 'light', 'rest'] as const;
const DAYS = enumerateDates('2027-02-01', '2027-02-14');
const fixture = JSON.parse(readFileSync(new URL('./fixtures/personal-days.json', import.meta.url), 'utf8')) as {
  schedules: PersonalScheduleConfig[]; results: unknown[];
};
/** Through JSON, as the recorded file. */
const days = (ps: PersonalScheduleConfig) => JSON.parse(JSON.stringify(DAYS.map((d) => MODES.map((m) => computePersonalDay(d, m, ps)))));

/* ---- Best moment and short sessions ---- */
const base: PersonalScheduleConfig = {
  commuteMin: 0, dayStart: '08:00', dayEnd: '22:00', blockMin: 60, maxDailyStudyMin: 120, busyEvents: [],
  meals: [{ start: '12:30', end: '13:30', title: 'Lunch' }, { start: '19:00', end: '20:00', title: 'Dinner' }],
};
const slots = (change: Partial<PersonalScheduleConfig>, mode: (typeof MODES)[number] = 'normal') =>
  computePersonalDay('2027-02-01', mode, { ...base, ...change }).slots;
const starts = (change: Partial<PersonalScheduleConfig>) => slots(change).map((s) => s.start);
const MOMENTS = ['morning', 'afternoon', 'evening'] as const;

test('the rhythm the student saves moves the days of the plan, and nothing moves before that', () => {
  assert.equal(withRhythm(TERM_CONFIG, null, 'fr'), TERM_CONFIG);
  const rhythm = { ...rhythmOf(TERM_CONFIG, 0), restWeekdays: [1], dayStart: '10:00', dayEnd: '16:00' };
  const days = buildPlan(COURSES, { ...DEFAULT_STATE }, +new Date(`${TERM_CONFIG.period.start}T06:00:00`), withRhythm(TERM_CONFIG, rhythm, 'fr'), 'fr').days;
  const studied = (weekday: number) => days.filter((d) => (new Date(`${d.date}T12:00:00`).getDay() || 7) === weekday && !d.isExamDay).flatMap((d) => d.blocks.filter((b) => b.kind === 'study'));
  assert.equal(studied(1).length, 0);
  assert.ok(studied(2).length && studied(2).every((b) => b.start >= '10:00' && b.end <= '16:00'));
});

test('a term without a personal schedule starts with no daily maximum', () => {
  assert.equal(rhythmOf({ ...TERM_CONFIG, personalSchedule: undefined }, 0).maxDailyStudyMin, null);
});

test('without the new answers every day stays the same', () => {
  fixture.schedules.forEach((ps, i) => assert.deepEqual(days(ps), fixture.results[i], `schedule ${i}`));
});
test('sessions take the preferred part of the day first', () => {
  for (const [moment, from, to] of [['morning', '08:00', '12:00'], ['afternoon', '12:00', '18:00'], ['evening', '18:00', '22:00']] as const) {
    const day = starts({ bestMoment: moment });
    assert.ok(day.length > 0 && day.every((t) => t >= from && t < to), `${moment}: ${day}`);
  }
});
test('a day busy at that moment is still used', () => {
  const day = starts({ bestMoment: 'morning', busyEvents: [{ day: 1, start: '08:00', end: '12:30', title: 'Lecture', location: 'home' }] });
  assert.ok(day.length > 0 && day.every((t) => t >= '12:00'), String(day));
});
test('free time across the start of the best moment is not lost', () => {
  const only = (dayStart: string, dayEnd: string, bestMoment: (typeof MOMENTS)[number]) => slots({ dayStart, dayEnd, bestMoment, meals: [] }).map((s) => s.start);
  assert.deepEqual(only('17:20', '18:40', 'evening'), ['17:20']);
  assert.deepEqual(only('11:20', '12:20', 'afternoon'), ['11:20']);
});
test('sessions stay in the order of the day and within the maximum', () => {
  for (const bestMoment of MOMENTS) for (const mode of ['normal', 'light'] as const) for (const maxDailyStudyMin of [60, 120, 200, 360]) {
    const day = slots({ bestMoment, maxDailyStudyMin }, mode);
    assert.deepEqual(day.map((s) => s.start), day.map((s) => s.start).sort());
    assert.ok(day.reduce((sum, s) => sum + s.durationMin, 0) <= maxDailyStudyMin, `${bestMoment} ${mode} ${maxDailyStudyMin}`);
  }
});
test('the last session is shortened to fill the time asked for', () => {
  // One free window of 75 minutes, then one of 75: two hours are 75 + 45.
  const day = slots({ bestMoment: 'morning', transitionMin: 0, dayStart: '08:00', dayEnd: '11:15', meals: [{ start: '09:15', end: '10:00', title: 'Break' }] });
  assert.deepEqual(day.map((s) => s.durationMin), [75, 45]);
});
test('an evening student learns in the evening: those sessions are not kept for light recall', () => {
  assert.ok(slots({ bestMoment: 'evening' }).every((s) => !s.isEvening));
  assert.ok(slots({ bestMoment: 'afternoon', maxDailyStudyMin: undefined }).some((s) => s.isEvening));
});
test('without a maximum the best moment moves nothing', () => {
  for (const mode of ['normal', 'light'] as const) {
    const hours = (change: Partial<PersonalScheduleConfig>) => slots({ maxDailyStudyMin: undefined, ...change }, mode).map((s) => [s.start, s.end]);
    for (const bestMoment of MOMENTS) assert.deepEqual(hours({ bestMoment }), hours({}));
  }
});
test('30 minutes free are enough for a 30 minute session', () => {
  const free = { dayStart: '14:00', dayEnd: '14:30', meals: [], bestMoment: 'afternoon' as const };
  assert.deepEqual(slots({ ...free, blockMin: 30 }).map((s) => [s.start, s.end]), [['14:00', '14:30']]);
  assert.deepEqual(slots({ ...free, blockMin: 60 }), []);
});
test('an import keeps the best moment and refuses an unknown one', () => {
  const read = (bestMoment: string) => validateImportJson(JSON.stringify({ kind: 'schedule-bundle', personalSchedule: { ...base, bestMoment } }));
  const good = read('evening');
  assert.ok(good.ok && good.bundle.kind === 'schedule-bundle' && good.bundle.personalSchedule.bestMoment === 'evening');
  const bad = read('night');
  assert.ok(!bad.ok && bad.errors.some((e) => e.includes('bestMoment')));
});
test('a new timetable keeps the best moment', () => {
  assert.equal(personalScheduleFor({ ...TERM_CONFIG, personalSchedule: { ...base, bestMoment: 'morning' } }, 'en', []).bestMoment, 'morning');
});

test('a meal taken by the trip to the exam moves before the trip, if there is room', () => {
  const ps = { ...base, commuteMin: 30 };
  const exam = { courseId: 'c1', courseCode: 'CS101', isOral: false, timeStart: '13:30', timeEnd: '15:30', room: '', format: '' };
  const lunch = (change: Partial<PersonalScheduleConfig>) =>
    buildExamDayBlocks('2027-02-01', exam, [], 'en', { ...ps, ...change }).filter((b) => b.title === 'Lunch').map((b) => `${b.start}-${b.end}`);
  const busy = (start: string, end: string) => ({ day: 1, start, end, title: 'Work', location: 'home' as const });
  assert.deepEqual(lunch({}), ['12:00-13:00']);
  assert.deepEqual(lunch({ busyEvents: [busy('11:45', '12:15')] }), ['10:45-11:45']);
  assert.deepEqual(lunch({ meals: [...base.meals!, { start: '11:30', end: '12:15', title: 'Snack' }] }), ['10:30-11:30']);
  assert.deepEqual(lunch({ busyEvents: [busy('09:00', '12:15')] }), [], 'do not turn lunch into breakfast');
  assert.deepEqual(lunch({ busyEvents: [busy('11:29', '12:15')] }), [], 'more than two hours early');
  assert.deepEqual(lunch({ busyEvents: [busy('08:00', '12:15')] }), [], 'no room left');
  assert.deepEqual(lunch({ busyEvents: [busy('12:30', '12:45')] }), [], 'a meal already taken by a commitment stays out');
});

/* ---- The profile and its storage ---- */
const FOOTBALL = { day: 3, start: '18:00', end: '20:00', title: 'Football', location: 'other' as const };
const PROFILE: StudentProfile = {
  ...DEFAULT_PROFILE, updatedAt: 5, studies: 'Droit', year: '2', commuteMin: 20, commuteByCampus: { Solbosch: 25 },
  regular: [FOOTBALL], bestMoment: 'morning', blockMin: 30,
};

test('a saved profile comes back the same, apart from the term', () => {
  assert.equal(saveProfile(PROFILE), true);
  assert.deepEqual(loadProfile(), PROFILE);
  assert.deepEqual([...store.keys()], ['kibo:profile:v1']);
  saveProfile(null);
  assert.equal(loadProfile(), null);
});
test('nothing usable gives no profile', () => {
  for (const text of ['{broken', 'null', '[]', '{}', '{"version":2}']) {
    store.set('kibo:profile:v1', text);
    assert.equal(loadProfile(), null, text);
  }
  store.clear();
});
test('a wrong field takes its default, the others are kept', () => {
  assert.deepEqual(readProfile({ version: 1, blockMin: 'x', restWeekdays: [1, 9], studies: 'Law' }), {
    ...DEFAULT_PROFILE, studies: 'Law', restWeekdays: [1],
  });
  const read = readProfile({
    version: 1, year: '12', commuteMin: 900, commuteByCampus: { A: 30, B: 'far' }, maxDailyStudyMin: 5000, bestMoment: 'night',
    dayStart: '22:00', dayEnd: '08:00', meals: { lunch: ['13:00', '12:00'], dinner: null }, studies: 'x'.repeat(200),
    regular: [FOOTBALL, { ...FOOTBALL, day: '2027-02-03' }, { ...FOOTBALL, end: '17:00' }, { ...FOOTBALL, title: ' ' }, null],
  });
  assert.deepEqual(read, {
    ...DEFAULT_PROFILE, commuteByCampus: { A: 30 }, meals: { lunch: DEFAULT_PROFILE.meals.lunch, dinner: null },
    regular: [FOOTBALL], studies: 'x'.repeat(80),
  });
});
test('a day without a maximum is kept', () => assert.equal(readProfile({ version: 1, maxDailyStudyMin: null })?.maxDailyStudyMin, null));
test('a browser that refuses to save says so', () => {
  full = true;
  assert.equal(saveProfile(PROFILE), false);
  full = false;
});

/* ---- From the profile to the term and back ---- */
const LECTURE = { day: 1, start: '09:00', end: '11:00', title: 'Algebra', location: 'campus' as const };
const LAB = { day: '2027-02-04', start: '14:00', end: '16:00', title: 'Lab', location: 'campus' as const };
const termWith = (ps: PersonalScheduleConfig | undefined): TermConfig => ({ ...TERM_CONFIG, personalSchedule: ps });
const TERM = termWith({ ...base, transitionMin: 5, breakMin: 20, campusTransfers: { 'A->B': 30 }, busyEvents: [LECTURE, LAB] });
const titles = (term: TermConfig) => term.personalSchedule!.busyEvents.map((e) => e.title);

test('classes stay, activities follow the profile without doubling', () => {
  const once = applyProfile(TERM, PROFILE, null, 'fr');
  assert.deepEqual(titles(once), ['Algebra', 'Lab', 'Football']);
  assert.deepEqual(applyProfile(once, PROFILE, PROFILE, 'fr'), once);
  assert.deepEqual(applyProfile(once, PROFILE, null, 'fr'), once);
  const moved = { ...PROFILE, regular: [{ ...FOOTBALL, day: 5 }] };
  assert.deepEqual(applyProfile(once, moved, PROFILE, 'fr').personalSchedule!.busyEvents, [LECTURE, LAB, { ...FOOTBALL, day: 5 }]);
  assert.deepEqual(titles(applyProfile(once, { ...PROFILE, regular: [] }, PROFILE, 'fr')), ['Algebra', 'Lab']);
});
test('the answers reach the timetable, the rest of the term is untouched', () => {
  const before = JSON.stringify(TERM);
  const { personalSchedule, ...rest } = applyProfile(TERM, PROFILE, null, 'fr');
  const { personalSchedule: _, ...restBefore } = TERM;
  assert.deepEqual(rest, restBefore);
  assert.equal(JSON.stringify(TERM), before);
  assert.deepEqual(personalSchedule, {
    commuteMin: 20, commuteByCampus: { Solbosch: 25 }, campusTransfers: { 'A->B': 30 }, transitionMin: 5, breakMin: 20,
    dayStart: '08:30', dayEnd: '22:00', blockMin: 30, maxDailyStudyMin: 120, bestMoment: 'morning', restWeekdays: [7],
    meals: [{ start: '12:30', end: '13:30', title: 'Déjeuner' }, { start: '19:00', end: '20:00', title: 'Dîner' }],
    busyEvents: [LECTURE, LAB, FOOTBALL],
  });
  const read = validateImportJson(JSON.stringify({ kind: 'schedule-bundle', personalSchedule }));
  assert.ok(read.ok, 'the result is a valid timetable');
});
test('a term without a timetable gets one', () => {
  const ps = applyProfile(termWith(undefined), PROFILE, null, 'en').personalSchedule!;
  assert.deepEqual(ps.busyEvents, [FOOTBALL]);
  assert.deepEqual(ps.meals!.map((m) => m.title), ['Lunch', 'Dinner']);
});
test('meals of the student stay as they are', () => {
  const breakfast = { start: '07:30', end: '08:00', title: 'Breakfast' };
  const late = { start: '12:00', end: '12:45', title: 'Lunch' };
  const term = termWith({ ...base, meals: [breakfast, late] });
  const profile = profileOf(term, 1);
  assert.deepEqual(profile.meals, { lunch: ['12:00', '12:45'], dinner: null });
  assert.deepEqual(applyProfile(term, profile, null, 'en').personalSchedule!.meals, [breakfast, late]);
});
test('a first profile changes no day of a student without a maximum', () => {
  const ps = fixture.schedules[0];
  assert.equal(ps.maxDailyStudyMin, undefined);
  const profile = profileOf(termWith(ps), 7);
  assert.equal(profile.updatedAt, 7);
  assert.equal(profile.maxDailyStudyMin, null);
  assert.deepEqual(profile.regular, [], 'events of a term stay classes');
  assert.deepEqual(days(applyProfile(termWith(ps), profile, null, 'en').personalSchedule!), fixture.results[0]);
});
test('a first profile does not move the week of a student who has a maximum', () => {
  const ps = fixture.schedules[1];
  const first = (s: PersonalScheduleConfig) => DAYS.map((d) => computePersonalDay(d, 'normal', s).slots[0]?.start);
  assert.deepEqual(first(applyProfile(termWith(ps), profileOf(termWith(ps), 7), null, 'en').personalSchedule!), first(ps));
});
test('a first profile keeps the settings of the student', () => {
  const ps = { ...fixture.schedules[1], blockMin: 75, bestMoment: 'evening' as const };
  const back = applyProfile(termWith(ps), profileOf(termWith(ps), 7), null, 'en').personalSchedule!;
  assert.deepEqual(back, ps);
  assert.deepEqual(profileOf(termWith(undefined), 7), { ...DEFAULT_PROFILE, updatedAt: 7 });
});
test('a followed calendar stays out of the profile and of the term', () => {
  const link = { id: 'x', url: 'https://example.org/a.ics', name: 'Agenda', events: [{ day: 2, start: '10:00', end: '11:00', title: 'Secret' }], updatedAt: 1, failure: null };
  assert.ok(titles(withCalendars(TERM, [link] as never, 'fr')).includes('Secret'), 'the link is read');
  const after = applyProfile(TERM, profileOf(TERM, 1), null, 'fr');
  assert.ok(!JSON.stringify([after, profileOf(TERM, 1)]).includes('Secret'));
});
test('a lighter week goes down one step at a time', () => {
  const from = (maxDailyStudyMin: number | null) => lighten({ ...PROFILE, maxDailyStudyMin })?.maxDailyStudyMin;
  assert.deepEqual([null, 720, 360, 300, 240, 180, 150, 120, 60, 45].map(from), [360, 360, 240, 240, 180, 120, 120, 60, undefined, undefined]);
});
test('a lighter week frees the evening, except for a student who works best then', () => {
  assert.equal(lighten(PROFILE)!.dayEnd, '19:00');
  assert.equal(lighten({ ...PROFILE, dayEnd: '18:00' })!.dayEnd, '18:00');
  assert.equal(lighten({ ...PROFILE, bestMoment: 'evening' })!.dayEnd, '22:00');
  assert.equal(lighten({ ...PROFILE, dayStart: '18:30' })!.dayEnd, '22:00');
});

/* ---- The profile in the backup ---- */
const STATE = { ...DEFAULT_STATE, updatedAt: 42, notes: { a: 'b' } };

const backupOf = (text: string) => {
  const checked = readBackup(text);
  assert.ok(checked.ok);
  return checked.backup;
};

test('a dated backup without a profile preserves the original progress', () => {
  const text = backupText(STATE, null);
  const { exportedAt, ...progress } = JSON.parse(text);
  assert.ok(Number.isFinite(exportedAt));
  assert.deepEqual(progress, STATE);
  assert.equal(backupOf(text).profile, null);
});
test('a backup carries the progress and the profile', () => {
  const { progress, profile } = backupOf(backupText(STATE, PROFILE));
  assert.deepEqual(progress, withDefaults(STATE));
  assert.deepEqual(profile, PROFILE);
});

const restoreProfileFrom = async (text: string) => {
  let restored: RestoredProgress | undefined;
  const result = await restoreBackup(text, 'test-profile-progress', false, async () => ({ ok: false, errors: ['No catalog expected'] }),
    (value) => { restored = value; return true; });
  assert.equal(result.ok, true);
  assert.ok(restored);
  const { undo, previous, text: saved } = restored;
  return async () => assert.ok(await undo.run({ ...previous, updatedAt: Date.now() + 1 }, saved, () => true));
};

await test('a partial older backup restores the supplied progress and profile', async () => {
  saveProfile(null);
  const text = JSON.stringify({ version: 1, readSections: { a: true }, profile: PROFILE });
  const backup = backupOf(text);
  assert.deepEqual(backup.progress.readSections, { a: true });
  const undo = await restoreProfileFrom(text);
  assert.deepEqual(loadProfile(), PROFILE);
  await undo();
  assert.equal(loadProfile(), null);
});

await test('restoring brings the profile, undoing puts back the one of before', async () => {
  const mine = { ...PROFILE, studies: 'Médecine', updatedAt: 9 };
  for (const before of [mine, null]) {
    saveProfile(before);
    const undo = await restoreProfileFrom(backupText(STATE, PROFILE));
    assert.deepEqual(loadProfile(), PROFILE);
    await undo();
    assert.deepEqual(loadProfile(), before);
  }
  store.clear();
});
await test('an old backup leaves the profile of the device alone', async () => {
  saveProfile(PROFILE);
  const undo = await restoreProfileFrom(backupText(STATE, null));
  assert.deepEqual(loadProfile(), PROFILE);
  const later = { ...PROFILE, studies: 'Biologie', updatedAt: 10 };
  saveProfile(later);
  await undo();
  assert.deepEqual(loadProfile(), later);
  store.clear();
});
await test('undoing does not erase answers given after the restore', async () => {
  const undo = await restoreProfileFrom(backupText(STATE, PROFILE));
  const later = { ...PROFILE, studies: 'Biologie', updatedAt: 10 };
  saveProfile(later);
  await undo();
  assert.deepEqual(loadProfile(), later);
  store.clear();
});

console.log(`Profile: ${n} tests passed`);
