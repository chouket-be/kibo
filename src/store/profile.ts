import type { BestMoment, BusyEvent, PersonalScheduleConfig, TermConfig } from '../term.config';
import { areHours, isBetween, isObject, isWeekday, readEvents } from '../utils/timetableFields';
import type { StudyPersistedState } from './state';

const LS_KEY = 'kibo:profile:v1';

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


function readMeal(raw: unknown, usual: Hours | null): Hours | null {
  if (raw === null) return null;
  return Array.isArray(raw) && areHours(raw[0], raw[1]) ? [raw[0], raw[1]] : usual;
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
    regular: Array.isArray(raw.regular) ? readEvents(raw.regular).filter((e) => typeof e.day === 'number') : [],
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

/** Null removes the profile. False when the browser refused. */
export function saveProfile(profile: StudentProfile | null): boolean {
  try {
    if (profile) localStorage.setItem(LS_KEY, JSON.stringify(profile));
    else localStorage.removeItem(LS_KEY);
    return true;
  } catch {
    return false;
  }
}

type Meal = NonNullable<PersonalScheduleConfig['meals']>[number];

const MEAL_TITLES = { fr: { lunch: 'Déjeuner', dinner: 'Dîner' }, en: { lunch: 'Lunch', dinner: 'Dinner' } } as const;

function mealsOf(all: Meal[]): { lunch?: Meal; dinner?: Meal; others: Meal[] } {
  const lunch = all.find((m) => m.start >= '11:00' && m.start < '16:00');
  // The last one: a snack at 17:00 is not the dinner.
  const dinner = all.filter((m) => m.start >= '17:00').sort((a, b) => a.start.localeCompare(b.start)).pop();
  return { lunch, dinner, others: all.filter((m) => m !== lunch && m !== dinner) };
}

const eventKey = (e: BusyEvent) => `${e.day}|${e.start}|${e.end}|${e.title}`;

/** The events of a term the profile did not put there: classes, exams, appointments. */
export function classesOf(term: TermConfig): BusyEvent[] {
  const own = new Set((term.fromProfile?.regular ?? []).map(eventKey));
  return (term.personalSchedule?.busyEvents ?? []).filter((e) => !own.has(eventKey(e)));
}

/** The term with these answers. What the profile put there before is replaced; classes and other meals stay. */
export function applyProfile(term: TermConfig, next: StudentProfile, lang: 'en' | 'fr'): TermConfig {
  const old = term.personalSchedule;
  const activities = new Set(next.regular.map(eventKey));
  const own: Meal[] = (['lunch', 'dinner'] as const).flatMap((name) => {
    const hours = next.meals[name];
    return hours ? [{ start: hours[0], end: hours[1], title: MEAL_TITLES[lang][name] }] : [];
  });
  const put = term.fromProfile?.meals;
  const others = put
    ? (old?.meals ?? []).filter((m) => !put.some((p) => p.start === m.start && p.end === m.end && p.title === m.title))
    : mealsOf(old?.meals ?? []).others;
  // An assistant may have rewritten them meanwhile: never two meals at the same time.
  const meals = [...others.filter((m) => !own.some((o) => m.start < o.end && o.start < m.end)), ...own];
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
      busyEvents: [...classesOf(term).filter((e) => !activities.has(eventKey(e))), ...next.regular],
    },
    fromProfile: { regular: next.regular, meals: own },
  };
}

/** First profile of a student who already has a term. Its events stay classes, except those a profile put there. */
export function profileOf(term: TermConfig, now: number): StudentProfile {
  const ps = term.personalSchedule;
  if (!ps) return { ...DEFAULT_PROFILE, updatedAt: now };
  const { lunch, dinner } = mealsOf(ps.meals ?? []);
  return {
    ...DEFAULT_PROFILE,
    updatedAt: now,
    commuteMin: ps.commuteMin,
    commuteByCampus: ps.commuteByCampus ?? {},
    restWeekdays: ps.restWeekdays ?? [],
    meals: { lunch: lunch ? [lunch.start, lunch.end] : null, dinner: dinner ? [dinner.start, dinner.end] : null },
    regular: term.fromProfile?.regular ?? [],
    // The planner fills a day from the morning: anything else would move the week of a student who never answered.
    bestMoment: ps.bestMoment ?? 'morning',
    blockMin: ps.blockMin ?? 90,
    maxDailyStudyMin: ps.maxDailyStudyMin ?? null,
    dayStart: ps.dayStart,
    dayEnd: ps.dayEnd,
  };
}

/** One step lighter, or null when the week cannot be lighter. */
export function lighten(profile: StudentProfile): StudentProfile | null {
  const now = profile.maxDailyStudyMin ?? Infinity;
  const maxDailyStudyMin = [360, 240, 180, 120, 60].find((min) => min < now);
  if (!maxDailyStudyMin) return null;
  const freeEvening = profile.bestMoment !== 'evening' && profile.dayStart < '18:00' && profile.dayEnd > '19:00';
  return { ...profile, maxDailyStudyMin, dayEnd: freeEvening ? '19:00' : profile.dayEnd };
}

/** The backup file: the progress, with the profile beside it when there is one. */
export function backupText(state: StudyPersistedState, profile: StudentProfile | null): string {
  return JSON.stringify(profile ? { ...state, profile } : state, null, 2);
}

export function profileInBackup(text: string): StudentProfile | null {
  try {
    return readProfile(JSON.parse(text)?.profile);
  } catch {
    return null;
  }
}

/** Saves the profile of a backup, if it has one. The answer undoes it, unless the student changed their profile since. */
export function restoreProfile(text: string): () => void {
  const restored = profileInBackup(text);
  if (!restored) return () => {};
  const before = loadProfile();
  saveProfile(restored);
  return () => {
    if (JSON.stringify(loadProfile()) === JSON.stringify(restored)) saveProfile(before);
  };
}
