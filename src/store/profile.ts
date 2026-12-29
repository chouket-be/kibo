import type { BestMoment, BusyEvent } from '../term.config';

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
