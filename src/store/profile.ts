import { isNewer } from './migrations';
import type { BestMoment, BusyEvent, PersonalScheduleConfig, TermConfig } from '../term.config';
import { validateImportJson } from '../utils/importValidation';
import type { ImportResult } from './courseStore';
import { EMPTY_CARD, isEmptyCard, readCard, restoreCard, type LearnerCard } from './learner';
import { hasBackupProgress, restoreRefused, saveState, withDefaults, type StudyPersistedState } from './state';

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
    if (profile) localStorage.setItem(LS_KEY, JSON.stringify(profile));
    else localStorage.removeItem(LS_KEY);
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

/** The backup file: the progress, with the profile and the learner card beside it when there are any. */
export function backupText(state: StudyPersistedState, profile: StudentProfile | null, learner?: LearnerCard, courses?: object): string {
  const card = learner && !isEmptyCard(learner) ? learner : undefined;
  return JSON.stringify({ ...state, ...(profile ? { profile } : {}), ...(card ? { learner: card } : {}), ...(courses ? { catalog: courses } : {}) }, null, 2);
}

/** Saves the profile of a backup, if it has one. The answer undoes it, unless the student changed their profile since. */
export function restoreProfile(restored: StudentProfile | null): () => void {
  if (!restored) return () => {};
  const before = loadProfile();
  saveProfile(restored);
  return () => {
    if (JSON.stringify(loadProfile()) === JSON.stringify(restored)) saveProfile(before);
  };
}

export interface Backup {
  progress: StudyPersistedState;
  profile: StudentProfile | null;
  learner: LearnerCard;
  catalog?: { text: string; storageKey?: string };
}

type BackupError =
  | { ok: false; reason: 'invalid' | 'version' | 'newer' }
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
      catalog = { text: bundleText, storageKey: checked.bundle.term?.storageKey };
    }

    return { ok: true, backup: { progress: withDefaults(raw as Partial<StudyPersistedState>), profile, learner, catalog } };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

/** Checks the whole backup before changing the catalog, progress, profile or learner card. */
export async function restoreBackup(
  text: string,
  currentKey: string,
  saveIsNewer: boolean,
  importCatalog: (text: string) => Promise<ImportResult>,
  importProgress: (backup: Backup) => void,
): Promise<{ ok: true } | BackupError | Extract<ImportResult, { ok: false }>> {
  const checked = readBackup(text);
  const targetKey = checked.ok ? checked.backup.catalog?.storageKey : undefined;
  if (restoreRefused(saveIsNewer, targetKey)) return { ok: false, reason: 'newer' };
  if (!checked.ok) return checked;

  const { backup } = checked;
  if (backup.catalog) {
    const result = await importCatalog(backup.catalog.text);
    if (!result.ok) return result;
  }

  if (targetKey && targetKey !== currentKey) {
    saveState(backup.progress, targetKey);
    restoreProfile(backup.profile);
    restoreCard(backup.learner);
  } else {
    importProgress(backup);
  }
  return { ok: true };
}
