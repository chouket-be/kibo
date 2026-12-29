import type { BusyEvent, TermConfig } from '../term.config';
import { personalScheduleFor } from '../utils/personalSchedule';
import { addDays } from '../utils/scheduleEngine';
import { isDate, isObject, readEvents } from '../utils/timetableFields';
import type { Catalog } from './catalog';
import { ownSession } from './catalogEdit';
import { applyProfile, classesOf, DEFAULT_PROFILE, profileOf, readProfile, type StudentProfile } from './profile';

const LS_KEY = 'kibo:setup:v1';
const MAX_DAYS = 370;

export type SetupStep = 1 | 2 | 3 | 4 | 5 | 6;

/** The answers of the setup, kept in this browser until it is finished. */
export interface SetupDraft {
  version: 1;
  step: SetupStep;
  /** Started without courses: it opens by itself until finished or put off. */
  first: boolean;
  putOff: boolean;
  profile: StudentProfile;
  period: { start: string; end: string };
  /** Read over a wide window; only those of the period reach the term. */
  classes: BusyEvent[];
  helper: 'assistant' | 'self';
}

export const isStep = (v: unknown): v is SetupStep => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 6;

/** End of the first Belgian term, of the second, or of the second exam session: the next one far enough to plan. */
function usualEnd(today: string): string {
  const year = Number(today.slice(0, 4));
  const ends = [year, year + 1].flatMap((y) => [`${y}-01-31`, `${y}-06-30`, `${y}-09-10`]);
  return ends.find((end) => end >= addDays(today, 14))!;
}

export function newDraft(today: string, profile: StudentProfile | null): SetupDraft {
  return {
    version: 1, step: 1, first: true, putOff: false, profile: profile ?? DEFAULT_PROFILE,
    period: { start: today, end: usualEnd(today) }, classes: [], helper: 'assistant',
  };
}

/** The setup filled in with what the student already has. */
export function draftOfTerm(term: TermConfig, profile: StudentProfile | null, now: number): SetupDraft {
  return {
    version: 1, step: 1, first: false, putOff: false, profile: profile ?? profileOf(term, now),
    period: { start: term.period.start, end: term.period.end }, classes: classesOf(term), helper: 'assistant',
  };
}

function readDraft(raw: unknown): SetupDraft | null {
  if (!isObject(raw) || raw.version !== 1 || !isObject(raw.period)) return null;
  const profile = readProfile(raw.profile);
  const { start, end } = raw.period;
  if (!profile || !isDate(start) || !isDate(end)) return null;
  return {
    version: 1,
    step: isStep(raw.step) ? raw.step : 1,
    first: raw.first === true,
    putOff: raw.putOff === true,
    profile,
    period: { start, end },
    classes: readEvents(raw.classes),
    helper: raw.helper === 'self' ? 'self' : 'assistant',
  };
}

export function loadDraft(): SetupDraft | null {
  try {
    return readDraft(JSON.parse(localStorage.getItem(LS_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

/** Null removes the draft. False when the browser refused. */
export function saveDraft(draft: SetupDraft | null): boolean {
  try {
    if (draft) localStorage.setItem(LS_KEY, JSON.stringify(draft));
    else localStorage.removeItem(LS_KEY);
    return true;
  } catch {
    return false;
  }
}

export function periodError({ start, end }: SetupDraft['period'], today: string): 'order' | 'past' | 'long' | null {
  if (!isDate(start) || !isDate(end) || end < start) return 'order';
  if (end < today) return 'past';
  return end > addDays(start, MAX_DAYS) ? 'long' : null;
}

/** « Février à juin 2027 » */
function termName({ start, end }: SetupDraft['period'], lang: 'en' | 'fr'): string {
  const month = (date: string, year: boolean) =>
    new Intl.DateTimeFormat(lang === 'fr' ? 'fr-BE' : 'en-GB', { month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
      .format(new Date(`${date}T12:00:00Z`));
  const name =
    start.slice(0, 7) === end.slice(0, 7)
      ? month(end, true)
      : `${month(start, start.slice(0, 4) !== end.slice(0, 4))} ${lang === 'fr' ? 'à' : 'to'} ${month(end, true)}`;
  return name[0].toUpperCase() + name.slice(1);
}

/** The student's term with the answers of screens 1 to 4. Courses and progress stay; the sample gives way to an empty desk. */
export function applySetup(current: Catalog, draft: SetupDraft, today: string, lang: 'en' | 'fr'): Catalog {
  const { period, profile } = draft;
  const name = termName(period, lang);
  const own = ownSession(today, period.end, lang);
  const desk: Catalog = current.isCustom
    ? current
    : { ...own, term: { ...own.term, sessionTitle: name, sessionSubtitle: name, termBadge: name } };
  const classes = draft.classes.filter(({ day }) => typeof day === 'number' || (day >= period.start && day <= period.end));
  const term: TermConfig = {
    ...desk.term,
    period: { ...desk.term.period, ...period },
    personalSchedule: personalScheduleFor(desk.term, lang, classes),
  };
  return { ...desk, term: applyProfile(term, profile, lang) };
}

/** An existing student is never sent to the setup, and the desktop app still has its own. */
export function opensSetup(o: { draft: SetupDraft | null; isCustom: boolean; hasErrors: boolean; desktop: boolean }): boolean {
  if (o.desktop || o.hasErrors) return false;
  return o.draft ? o.draft.first && !o.draft.putOff : !o.isCustom;
}
