# Student Profile and Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tiwi can keep what a student says about their studies and rhythm apart from the term, and plan with it.

**Architecture:** `src/store/profile.ts` holds the profile, its storage and its conversion to and from the term's `personalSchedule`. The engine gains one optional setting, `bestMoment`, and accepts short sessions. No screen changes: the setup (step 4 of the design) is the first to write a profile.

**Tech Stack:** TypeScript, `tsx` test scripts. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-setup-design.md`, sections "Data" and "Planner changes".

## Global Constraints

- Nothing visible changes, and without the new answers every existing plan stays exactly the same.
- The events of a followed calendar never enter the profile, a backup or the term: convert from `termConfig`, never from `planTerm`.
- The profile has a version number and lives in `localStorage` under `tiwi:profile:v1`, apart from the term's `storageKey`.
- A damaged profile never stops the app: a wrong field takes its default, the others are kept.
- Lengths offered: 30, 60, 90, 120 min. Daily maximum: 60, 120, 180, 240 min, and 360 for « 4 h ou plus ».
- The file in the desktop workspace comes with the desktop setup (step 5), not here.

## Review Focus

- A student whose free time never falls at their best moment: sessions go elsewhere, the day is not empty (Task 1).
- Settings applied twice, or a sport removed from the profile: no doubled and no leftover event (Task 3).
- An assistant's file imported after the setup: the best moment survives the validation (Task 1).
- A backup made before this version, or restored on a device that already has a profile (Task 4).
- An existing student with hand-made settings outside the lengths offered, such as 75 min: kept, not rounded (Task 3).

### Task 1: Best moment and short sessions

**Files:**
- Modify: `src/term.config.ts`, `src/utils/scheduleEngine.ts` (`computePersonalDay`), `src/utils/importValidation.ts`, `src/utils/personalSchedule.ts`, the copy of the types in `desktop/main.cjs` (`buildTermConfigTs`), `SCHEMA.md`
- Create: `scripts/fixtures/personal-days.json`, `scripts/test-profile.ts` (added to `npm test`)

**Interfaces:**
- Produces: `export type BestMoment = 'morning' | 'afternoon' | 'evening'` in `src/term.config.ts`, and `bestMoment?: BestMoment` in `PersonalScheduleConfig`.

- [ ] **Step 1: Before any change, record** `scripts/fixtures/personal-days.json` with a throwaway script: the result of `computePersonalDay` for 14 days from 2027-02-01, in the three modes, for three schedules: default lengths without maximum; 90 min with a maximum of 180, two campuses and a sport; 60 min with a maximum of 120. The file holds the schedules and the results.
- [ ] **Step 2: Write the tests.** The base schedule is 08:00 to 22:00, meals 12:30 and 19:00, `blockMin` 60, `maxDailyStudyMin` 120, no event.

```ts
test('without the new answers every day stays the same', () => assert.deepEqual(recompute(fixture.schedules), fixture.results));
test('sessions take the preferred part of the day first', () => {
  assert.ok(starts({ bestMoment: 'morning' }).every((t) => t < '12:00'));
  assert.ok(starts({ bestMoment: 'afternoon' }).every((t) => t >= '12:00' && t < '18:00'));
  assert.ok(starts({ bestMoment: 'evening' }).every((t) => t >= '18:00'));
});
test('a day busy at that moment is still used', () => {
  const day = starts({ bestMoment: 'morning', busyEvents: [{ day: 1, start: '08:00', end: '12:30', title: 'Lecture', location: 'home' }] });
  assert.ok(day.length > 0 && day.every((t) => t >= '12:00'));
});
test('sessions stay in the order of the day and within the maximum', () => { /* each moment and mode: starts sorted, sum <= 120 */ });
test('an evening student learns in the evening: those sessions are not kept for light recall', () => {
  assert.ok(slots({ bestMoment: 'evening' }).every((s) => !s.isEvening));
  assert.ok(slots({ bestMoment: 'afternoon', maxDailyStudyMin: undefined }).some((s) => s.isEvening));
});
test('without a maximum the best moment changes nothing', () => { /* same start and end with and without bestMoment */ });
test('30 minutes free are enough for a 30 minute session', () => { /* blockMin 30, only 14:00-14:30 free: one slot; blockMin 60: none */ });
test('an import keeps the best moment and refuses an unknown one', () => { /* validateImportJson: 'evening' kept, 'night' gives an error naming bestMoment */ });
```

- [ ] **Step 3: Run** `npx tsx scripts/test-profile.ts`. Expected: the first test passes, the others fail.
- [ ] **Step 4: Implement.** In `computePersonalDay`: `minSlotMin = Math.min(45, blockMin)`. With a best moment, the budget loop runs on the slots of that part of the day first, then on the others, each in time order; the chosen slots are then sorted by start, because pins and day plans refer to a position in the day. A slot belongs to the morning before 12:00, to the afternoon before 18:00, else to the evening. With `evening`, no slot is marked `isEvening`: the planner gives such slots light recall, and would otherwise never teach this student anything new. `personalScheduleFor` carries the field over.
- [ ] **Step 5: Run** the file, then `npm test`. Expected: all pass. Commit: `Plan sessions at the student's best moment`.

### Task 2: The profile and its storage

**Files:**
- Create: `src/store/profile.ts`
- Test: `scripts/test-profile.ts`

**Interfaces:**
- Produces:

```ts
export interface StudentProfile {
  version: 1;
  updatedAt: number;
  studies: string;            // up to 80 characters
  year: '1' | '2' | '3' | 'master' | 'other' | '';
  commuteMin: number;
  commuteByCampus: Record<string, number>;
  restWeekdays: number[];
  meals: { lunch: [string, string]; dinner: [string, string] };
  /** Job, sport and other weekly activities; never a class. */
  regular: BusyEvent[];
  bestMoment: BestMoment;
  blockMin: number;
  maxDailyStudyMin: number | null;  // null: no maximum, for a term that had none
  dayStart: string;
  dayEnd: string;
}
export const DEFAULT_PROFILE: StudentProfile;
export function readProfile(raw: unknown): StudentProfile | null;  // null when it is not a version 1 profile
export function loadProfile(): StudentProfile | null;
export function saveProfile(profile: StudentProfile): boolean;     // false when the browser refused
```

  Defaults: afternoon, 60 min, 120 min a day, 08:30 to 22:00, lunch 12:30 to 13:30, dinner 19:00 to 20:00, Sunday off, commute 0.

- [ ] **Step 1: Write the tests**: saved then loaded gives the same object; nothing saved, broken JSON and `version: 2` give null; `{ version: 1, blockMin: 'x', restWeekdays: [1, 9], studies: 'Law' }` keeps `studies`, gives 60 and `[1]`; an activity with a date instead of a weekday is dropped; a storage that throws makes `saveProfile` return false.
- [ ] **Step 2: Run them.** Expected: fail, module not found.
- [ ] **Step 3: Implement**, with the same limits as `validatePersonalSchedule` (commute 0 to 240, length 30 to 180, maximum 30 to 900, `HH:MM`, start before end).
- [ ] **Step 4: Run** and commit: `Keep a student profile apart from the term`.

### Task 3: From the profile to the term and back

**Files:**
- Modify: `src/store/profile.ts`, `scripts/test-profile.ts`

**Interfaces:**
- Produces:

```ts
/** The term with these answers. Classes stay; the activities of `previous` are replaced by those of `next`. */
export function applyProfile(term: TermConfig, next: StudentProfile, previous: StudentProfile | null, lang: 'en' | 'fr'): TermConfig;
/** First profile of a student who already has a term. Its events all stay classes. */
export function profileOf(term: TermConfig, now: number): StudentProfile;
/** One step lighter, or null when the week cannot be lighter. */
export function lighten(profile: StudentProfile): StudentProfile | null;
```

- [ ] **Step 1: Write the tests**:
  - A term with two classes and a profile with football: three events; applied again with `previous`: still three; football removed: the two classes.
  - `storageKey`, `period`, `chapterWeights`, `campusTransfers` and `transitionMin` are untouched, and the term given is not modified.
  - `applyProfile(term, profileOf(term), null)` gives the same days as before, over 14 days, for the schedule of the fixture without a maximum: `profileOf` gives `maxDailyStudyMin: null`, and the best moment then changes nothing. A length of 75 min stays 75.
  - Meals are called « Déjeuner » and « Dîner » in French, « Lunch » and « Dinner » in English.
  - `lighten`: no maximum, 360, 240, 180, 120, 60, then null; a maximum between two steps goes to the step below. The day ends at 19:00 at the latest, except for a student who works best in the evening.
  - A term given with followed calendars merged by `withCalendars` is not what the callers use: the test passes `termConfig` and checks that no event of the link is in the profile.
- [ ] **Step 2: Run, implement, run.** Expected: fail, then pass. Commit: `Build the timetable from the student profile`.

### Task 4: The profile in the backup

**Files:**
- Modify: `src/store/useStudyStore.tsx` (`exportProgressJSON`, `importProgressJSON`), `src/store/profile.ts`, `scripts/test-profile.ts`

**Interfaces:**
- Produces: `backupText(state: StudyPersistedState, profile: StudentProfile | null): string` and `profileInBackup(text: string): StudentProfile | null`, in `src/store/profile.ts`. The backup stays the present object, with one more field, `profile`, only when there is one.

- [ ] **Step 1: Write the tests**: without a profile the text is exactly today's; with one, `withDefaults(JSON.parse(text))` equals the state and `profileInBackup` gives the profile; an old backup gives null.
- [ ] **Step 2: Implement.** Restoring a backup that has a profile saves it; one without leaves the profile of the device alone. « Annuler » puts back the profile of before too.
- [ ] **Step 3: Run** `npm run validate` and `npm run build`. Expected: all pass. Commit: `Carry the profile in the backup`.

### Task 5: Prove that nothing visible changed

- [ ] **Step 1: On the preview of the pull request**, in Chrome at 390 and 1280 px: the home and the schedule of the sample course are the same as on tiwi.chouket.be, no error, and a backup can be exported and restored.
- [ ] **Step 2: One fresh review** of the whole branch, then the pull request is ready for Matteo.
