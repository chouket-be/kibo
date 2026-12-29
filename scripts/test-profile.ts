import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERM_CONFIG, type PersonalScheduleConfig } from '../src/term.config';
import { validateImportJson } from '../src/utils/importValidation';
import { personalScheduleFor } from '../src/utils/personalSchedule';
import { computePersonalDay, enumerateDates } from '../src/utils/scheduleEngine';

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
  const hours = (change: Partial<PersonalScheduleConfig>) => slots({ maxDailyStudyMin: undefined, ...change }).map((s) => [s.start, s.end]);
  for (const bestMoment of MOMENTS) assert.deepEqual(hours({ bestMoment }), hours({}));
});
test('30 minutes free are enough for a 30 minute session', () => {
  const free = { dayStart: '14:00', dayEnd: '14:30', meals: [] };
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

console.log(`Profile: ${n} tests passed`);
