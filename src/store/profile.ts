import { isNewer } from './migrations';
import type { BestMoment, BusyEvent, PersonalScheduleConfig, TermConfig } from '../term.config';
import { laterExam, readExams, savedExams } from '../utils/examInProgress';
import { validateImportJson } from '../utils/importValidation';
import type { CatalogUndo, ImportResult } from './courseStore';
import { EMPTY_CARD, isEmptyCard, LEARNER_KEY, loadCard, mergeCards, notifyLearnerCard, readCard, type LearnerCard } from './learner';
import { stampChanges } from './merge';
import { hasBackupProgress, loadState, restoreRefused, saveState, withDefaults, type StudyPersistedState } from './state';
import { isProgressKey, rollbackText, writeText, type TextChange } from './storageText';

const LS_KEY = 'kibo:profile:v1';
export { LS_KEY as PROFILE_KEY };

type Hours = [string, string];

/** What the student says about their studies and rhythm. Kept apart from the term, which changes several times a year. */
export interface StudentProfile {
  version: 1;
  updatedAt: number;
  studies: string;
  year: '1' | '2' | '3' | 'master' | 'other' | '';
  commuteMin: number;
  commuteByCampus: Record<string, number>;
  /** ISO weekdays, 1 = Monday. */
  restWeekdays: number[];
  meals: { lunch: Hours | null; dinner: Hours | null };
  /** Job, sport and other weekly activities; never a class. */
  regular: BusyEvent[];
  bestMoment: BestMoment;
  blockMin: number;
  /** null: no maximum. */
  maxDailyStudyMin: number | null;
  dayStart: string;
  dayEnd: string;
}

export const DEFAULT_PROFILE: StudentProfile = {
  version: 1,
  updatedAt: 0,
  studies: '',
  year: '',
  commuteMin: 0,
  commuteByCampus: {},
  restWeekdays: [7],
  meals: { lunch: ['12:30', '13:30'], dinner: ['19:00', '20:00'] },
  regular: [],
  bestMoment: 'afternoon',
  blockMin: 60,
  maxDailyStudyMin: 120,
  dayStart: '08:30',
  dayEnd: '22:00',
};

const YEARS: unknown[] = ['1', '2', '3', 'master', 'other', ''];
const MOMENTS: unknown[] = ['morning', 'afternoon', 'evening'];
const PLACES: unknown[] = ['campus', 'home', 'other'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isBetween = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const isWeekday = (v: unknown): v is number => Number.isInteger(v) && isBetween(v, 1, 7);
const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const areHours = (start: unknown, end: unknown) => isTime(start) && isTime(end) && start < end;

function readMeal(raw: unknown, usual: Hours | null): Hours | null {
  if (raw === null) return null;
  return Array.isArray(raw) && areHours(raw[0], raw[1]) ? [raw[0], raw[1]] : usual;
}

function readActivity(raw: unknown): BusyEvent[] {
  if (!isObject(raw) || !isWeekday(raw.day) || !areHours(raw.start, raw.end)) return [];
  if (typeof raw.title !== 'string' || !raw.title.trim()) return [];
  return [{
    day: raw.day,
    start: raw.start as string,
    end: raw.end as string,
    title: raw.title.trim(),
    ...(PLACES.includes(raw.location) ? { location: raw.location as BusyEvent['location'] } : {}),
    ...(typeof raw.campus === 'string' && raw.campus.trim() ? { campus: raw.campus.trim() } : {}),
  }];
}

/** A wrong field takes its default. Null when this is not a profile this version can read. */
export function readProfile(raw: unknown): StudentProfile | null {
  if (!isObject(raw) || raw.version !== 1) return null;
  const usual = DEFAULT_PROFILE;
  const meals = isObject(raw.meals) ? raw.meals : {};
  const dayOk = areHours(raw.dayStart, raw.dayEnd);
  return {
    version: 1,
    updatedAt: isBetween(raw.updatedAt, 0, Number.MAX_SAFE_INTEGER) ? raw.updatedAt : usual.updatedAt,
    studies: typeof raw.studies === 'string' ? raw.studies.slice(0, 80) : usual.studies,
    year: YEARS.includes(raw.year) ? (raw.year as StudentProfile['year']) : usual.year,
    commuteMin: isBetween(raw.commuteMin, 0, 240) ? raw.commuteMin : usual.commuteMin,
    commuteByCampus: isObject(raw.commuteByCampus)
      ? Object.fromEntries(Object.entries(raw.commuteByCampus).filter((e): e is [string, number] => isBetween(e[1], 0, 240)))
      : {},
    restWeekdays: Array.isArray(raw.restWeekdays) ? raw.restWeekdays.filter(isWeekday) : [...usual.restWeekdays],
    meals: { lunch: readMeal(meals.lunch, usual.meals.lunch), dinner: readMeal(meals.dinner, usual.meals.dinner) },
    regular: Array.isArray(raw.regular) ? raw.regular.flatMap(readActivity) : [],
    bestMoment: MOMENTS.includes(raw.bestMoment) ? (raw.bestMoment as BestMoment) : usual.bestMoment,
    blockMin: isBetween(raw.blockMin, 30, 180) ? raw.blockMin : usual.blockMin,
    maxDailyStudyMin:
      raw.maxDailyStudyMin === null || isBetween(raw.maxDailyStudyMin, 30, 900) ? raw.maxDailyStudyMin : usual.maxDailyStudyMin,
    dayStart: dayOk ? (raw.dayStart as string) : usual.dayStart,
    dayEnd: dayOk ? (raw.dayEnd as string) : usual.dayEnd,
  };
}

export function loadProfile(): StudentProfile | null {
  try {
    return readProfile(JSON.parse(localStorage.getItem(LS_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

export const PROFILE_CHANGED = 'tiwi:profile-changed';

/** Null removes the profile. False when the browser refused. */
export function saveProfile(profile: StudentProfile | null): boolean {
  try {
    writeText(localStorage, LS_KEY, profile ? JSON.stringify(profile) : null);
    globalThis.dispatchEvent?.(new Event(PROFILE_CHANGED));
    return true;
  } catch {
    return false;
  }
}

type Meal = NonNullable<PersonalScheduleConfig['meals']>[number];

const MEAL_TITLES = { fr: { lunch: 'Déjeuner', dinner: 'Dîner' }, en: { lunch: 'Lunch', dinner: 'Dinner' } } as const;

function mealsOf(term: TermConfig): { lunch?: Meal; dinner?: Meal; others: Meal[] } {
  const all = term.personalSchedule?.meals ?? [];
  const lunch = all.find((m) => m.start >= '11:00' && m.start < '16:00');
  const dinner = all.find((m) => m.start >= '17:00');
  return { lunch, dinner, others: all.filter((m) => m !== lunch && m !== dinner) };
}

/** The term with these answers. Classes stay; the activities of `previous` are replaced by those of `next`. */
export function applyProfile(term: TermConfig, next: StudentProfile, previous: StudentProfile | null, lang: 'en' | 'fr'): TermConfig {
  const old = term.personalSchedule;
  const key = (e: BusyEvent) => `${e.day}|${e.start}|${e.end}|${e.title}`;
  const activities = new Set([...(previous?.regular ?? []), ...next.regular].map(key));
  const meals = mealsOf(term).others;
  for (const name of ['lunch', 'dinner'] as const) {
    const hours = next.meals[name];
    if (hours) meals.push({ start: hours[0], end: hours[1], title: MEAL_TITLES[lang][name] });
  }
  return {
    ...term,
    personalSchedule: {
      commuteMin: next.commuteMin,
      ...(Object.keys(next.commuteByCampus).length ? { commuteByCampus: next.commuteByCampus } : {}),
      ...(old?.campusTransfers ? { campusTransfers: old.campusTransfers } : {}),
      ...(old?.transitionMin !== undefined ? { transitionMin: old.transitionMin } : {}),
      dayStart: next.dayStart,
      dayEnd: next.dayEnd,
      meals: meals.sort((a, b) => a.start.localeCompare(b.start)),
      blockMin: next.blockMin,
      ...(old?.breakMin !== undefined ? { breakMin: old.breakMin } : {}),
      ...(next.maxDailyStudyMin !== null ? { maxDailyStudyMin: next.maxDailyStudyMin } : {}),
      bestMoment: next.bestMoment,
      restWeekdays: next.restWeekdays,
      busyEvents: [...(old?.busyEvents ?? []).filter((e) => !activities.has(key(e))), ...next.regular],
    },
  };
}

/** First profile of a student who already has a term. Its events all stay classes. */
export function profileOf(term: TermConfig, now: number): StudentProfile {
  const ps = term.personalSchedule;
  if (!ps) return { ...DEFAULT_PROFILE, updatedAt: now };
  const { lunch, dinner } = mealsOf(term);
  return {
    ...DEFAULT_PROFILE,
    updatedAt: now,
    commuteMin: ps.commuteMin,
    commuteByCampus: ps.commuteByCampus ?? {},
    restWeekdays: ps.restWeekdays ?? [],
    meals: { lunch: lunch ? [lunch.start, lunch.end] : null, dinner: dinner ? [dinner.start, dinner.end] : null },
    // The planner fills a day from the morning: anything else would move the week of a student who never answered.
    bestMoment: ps.bestMoment ?? 'morning',
    blockMin: ps.blockMin ?? 90,
    maxDailyStudyMin: ps.maxDailyStudyMin ?? null,
    dayStart: ps.dayStart,
    dayEnd: ps.dayEnd,
  };
}

/** What the rhythm form starts from, for a student who never saved it. */
export function rhythmOf(term: TermConfig, now: number): StudentProfile {
  const first = profileOf(term, now);
  return term.personalSchedule ? first : { ...first, maxDailyStudyMin: null };
}

/** The term the plan is built on: the student's rhythm once they saved one. */
export const withRhythm = (term: TermConfig, profile: StudentProfile | null, lang: 'en' | 'fr'): TermConfig =>
  profile ? applyProfile(term, profile, null, lang) : term;

/** One step lighter, or null when the week cannot be lighter. */
export function lighten(profile: StudentProfile): StudentProfile | null {
  const now = profile.maxDailyStudyMin ?? Infinity;
  const maxDailyStudyMin = [360, 240, 180, 120, 60].find((min) => min < now);
  if (!maxDailyStudyMin) return null;
  const freeEvening = profile.bestMoment !== 'evening' && profile.dayStart < '18:00' && profile.dayEnd > '19:00';
  return { ...profile, maxDailyStudyMin, dayEnd: freeEvening ? '19:00' : profile.dayEnd };
}

/** The backup file: the progress, with the profile, the learner card and the mock exams beside it when there are any. */
export function backupText(state: StudyPersistedState, profile: StudentProfile | null, learner?: LearnerCard, courses?: object): string {
  const card = learner && !isEmptyCard(learner) ? learner : undefined;
  const exams = savedExams();
  return JSON.stringify({ ...state, exportedAt: Date.now(), ...(profile ? { profile } : {}), ...(card ? { learner: card } : {}), ...(courses ? { catalog: courses } : {}), ...(Object.keys(exams).length ? { exams } : {}) }, null, 2);
}

export interface Backup {
  exportedAt?: number;
  progress: StudyPersistedState;
  profile: StudentProfile | null;
  learner: LearnerCard;
  catalog?: { text: string; courseCount: number; storageKey?: string };
  /** Mock exams, by storage key. */
  exams: [key: string, text: string][];
}

type BackupError =
  | { ok: false; reason: 'invalid' | 'version' | 'newer' | 'storage' }
  | { ok: false; errors: string[] };

export function readBackup(text: string): { ok: true; backup: Backup } | BackupError {
  try {
    const raw: unknown = JSON.parse(text);
    if (!isObject(raw)) return { ok: false, reason: 'invalid' };
    if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) return { ok: false, reason: 'version' };
    if (isNewer(raw)) return { ok: false, reason: 'newer' };
    if (!hasBackupProgress(raw)) return { ok: false, reason: 'invalid' };

    const profile = readProfile(raw.profile);
    const learner = readCard(raw.learner);
    if (('profile' in raw && !profile) || ('learner' in raw && learner === EMPTY_CARD)) {
      return { ok: false, reason: 'invalid' };
    }

    let catalog: Backup['catalog'];
    if ('catalog' in raw) {
      if (!isObject(raw.catalog)) return { ok: false, reason: 'invalid' };
      const bundleText = JSON.stringify({ ...raw.catalog, kind: 'term-bundle' });
      const checked = validateImportJson(bundleText, { allowEmptyCourses: true });
      if (!checked.ok) return checked;
      if (checked.bundle.kind !== 'term-bundle') return { ok: false, reason: 'invalid' };
      const storageKey = checked.bundle.term?.storageKey;
      if (storageKey !== undefined && !isProgressKey(storageKey)) return { ok: false, reason: 'invalid' };
      catalog = { text: bundleText, storageKey, courseCount: checked.bundle.courses.length };
    }

    const exportedAt = typeof raw.exportedAt === 'number' && raw.exportedAt > 0 && Number.isFinite(new Date(raw.exportedAt).getTime())
      ? raw.exportedAt : undefined;
    return { ok: true, backup: { exportedAt, progress: withDefaults(raw as Partial<StudyPersistedState>), profile, learner, catalog, exams: readExams(raw.exams) } };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

/** What a restore put in place, for the progress on screen to follow. */
export interface RestoredProgress {
  progress: StudyPersistedState;
  key: string;
  text: string;
  /** Saved under `key` before. */
  previous: StudyPersistedState;
  undo: {
    /** False once the restored courses changed: going back would erase that. */
    isCurrent: () => boolean;
    /** Replaces `expected` with `progress`, and puts back the courses, profile and learner card of before. */
    run: (progress: StudyPersistedState, expected: string | null, adopt: (text: string) => boolean) => Promise<boolean>;
  };
}

type Refused = { ok: false; reason: 'storage' } | Extract<ImportResult, { ok: false }>;

/**
 * Changes local keys and the catalog together. The keys are staged first; if the catalog is refused, a key changes
 * while it is saved, or `adopt` answers false, both go back. A value written meanwhile by someone else stays.
 */
async function changeTogether(
  stage: (changes: TextChange[]) => void,
  saveCatalog: ((prepare: () => void) => Promise<ImportResult>) | undefined,
  adopt: (undoCatalog?: CatalogUndo) => boolean,
): Promise<{ ok: true } | Refused> {
  const changes: TextChange[] = [];
  let staged = false;
  let undoCatalog: CatalogUndo | undefined;
  const verify = () => {
    if (changes.some(([key, , after]) => localStorage.getItem(key) !== after)) throw new Error('Storage changed meanwhile');
  };
  const prepare = () => {
    if (staged) return verify();
    stage(changes);
    staged = true;
  };
  try {
    if (saveCatalog) {
      const result = await saveCatalog(prepare);
      if (!result.ok) {
        rollbackText(localStorage, changes);
        return result;
      }
      undoCatalog = result.undo;
      if (!staged) throw new Error('Nothing was staged');
    } else prepare();
    verify();
    if (!adopt(undoCatalog)) throw new Error('Progress changed meanwhile');
    return { ok: true };
  } catch {
    // Courses that cannot go back keep the progress that came with them.
    const undone = !undoCatalog || await undoCatalog.run().then((res) => res.ok, () => false);
    if (undone) try { rollbackText(localStorage, changes); } catch { /* Reported as a storage failure. */ }
    return { ok: false, reason: 'storage' };
  } finally {
    globalThis.dispatchEvent?.(new Event(PROFILE_CHANGED));
    notifyLearnerCard();
  }
}

function stageText(changes: TextChange[], key: string, value: string | null): void {
  changes.push([key, localStorage.getItem(key), value]);
  writeText(localStorage, key, value);
}

function stageProgress(changes: TextChange[], key: string, progress: StudyPersistedState, expected: string | null): string {
  const text = JSON.stringify(progress);
  changes.push([key, expected, text]);
  if (!saveState(progress, key, expected)) throw new Error('Progress was not saved');
  return text;
}

/** `onRestored` answers false when the progress on screen changed meanwhile: nothing is restored then. */
export async function restoreBackup(
  text: string,
  currentKey: string,
  saveIsNewer: boolean,
  importCatalog: (text: string, key: string, prepare: () => void) => Promise<ImportResult>,
  onRestored: (restored: RestoredProgress) => boolean,
): Promise<{ ok: true } | BackupError | Refused> {
  const checked = readBackup(text);
  const targetKey = (checked.ok ? checked.backup.catalog?.storageKey : undefined) ?? currentKey;
  if (restoreRefused(saveIsNewer, targetKey)) return { ok: false, reason: 'newer' };
  if (!checked.ok) return checked;
  if (!isProgressKey(targetKey)) return { ok: false, reason: 'invalid' };

  const { backup } = checked;
  const { catalog } = backup;
  let sideChanges: TextChange[] = [];
  let restored: Omit<RestoredProgress, 'undo'> | undefined;

  return changeTogether(
    (changes) => {
      if (restoreRefused(saveIsNewer, targetKey)) throw new Error('Progress was changed by a newer version');
      if (backup.profile) stageText(changes, LS_KEY, JSON.stringify(backup.profile));
      if (!isEmptyCard(backup.learner)) stageText(changes, LEARNER_KEY, JSON.stringify(mergeCards(loadCard(), backup.learner)));
      for (const [key, exam] of backup.exams) {
        const here = localStorage.getItem(key);
        if (here === null || !laterExam(here, exam)) stageText(changes, key, exam);
      }
      sideChanges = [...changes];

      const before = localStorage.getItem(targetKey);
      const previous = loadState(targetKey);
      const at = Math.max(Date.now(), Math.max(previous.updatedAt, backup.progress.updatedAt) + 1);
      const progress = stampChanges(
        { ...previous, stamps: { ...backup.progress.stamps, ...previous.stamps } },
        { ...backup.progress, updatedAt: at },
        at,
      );
      restored = { progress, key: targetKey, previous, text: stageProgress(changes, targetKey, progress, before) };
    },
    catalog && ((prepare) => importCatalog(catalog.text, targetKey, prepare)),
    (undoCatalog) => onRestored({
      ...restored!,
      undo: {
        isCurrent: () => !undoCatalog || undoCatalog.isCurrent(),
        run: async (progress, expected, adopt) => {
          let undoneText = '';
          const result = await changeTogether(
            (changes) => {
              undoneText = stageProgress(changes, targetKey, progress, expected);
              for (const [key, before, after] of sideChanges) {
                if (localStorage.getItem(key) === after) stageText(changes, key, before);
              }
            },
            undoCatalog?.run,
            () => adopt(undoneText),
          );
          return result.ok;
        },
      },
    }),
  );
}
