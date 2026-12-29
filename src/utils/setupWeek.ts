import { applyProfile, lighten, type StudentProfile } from '../store/profile';
import type { TermConfig } from '../term.config';
import { addDays, computePersonalDay, getIsoWeekday } from './scheduleEngine';

export interface WeekBlock {
  /** ISO weekday, 1 = Monday. */
  day: number;
  start: string;
  end: string;
  kind: 'class' | 'study' | 'own';
}

export interface SetupWeek {
  monday: string;
  blocks: WeekBlock[];
  /** The most the week can hold: every session the planner allows. */
  studyMin: number;
  restDays: number;
  busyEvenings: number;
}

/** The first full week of the term that has a class, else the first full one. */
function firstWeek(term: TermConfig, today: string): string {
  const { start, end } = term.period;
  const from = start > today ? start : today;
  const next = addDays(from, (8 - getIsoWeekday(from)) % 7);
  const dates = (term.personalSchedule?.busyEvents ?? []).flatMap((e) => (typeof e.day === 'string' && e.day >= next ? [e.day] : []));
  const weekly = classes(term).some((e) => typeof e.day === 'number');
  const first = weekly ? undefined : dates.sort().find((d) => addDays(mondayOf(d), 6) <= end);
  if (first) return mondayOf(first);
  return addDays(next, 6) <= end ? next : mondayOf(from);
}

const mondayOf = (date: string) => addDays(date, 1 - getIsoWeekday(date));
const own = (term: TermConfig) => new Set((term.fromProfile?.regular ?? []).map((e) => `${e.day}|${e.start}|${e.title}`));
const classes = (term: TermConfig) => {
  const mine = own(term);
  return (term.personalSchedule?.busyEvents ?? []).filter((e) => !mine.has(`${e.day}|${e.start}|${e.title}`));
};

/** A week as the planner sees it: classes, activities, and every study session it allows. */
export function setupWeek(term: TermConfig, today: string, lang: 'en' | 'fr'): SetupWeek {
  const monday = firstWeek(term, today);
  const ps = term.personalSchedule;
  const mine = own(term);
  const blocks = [1, 2, 3, 4, 5, 6, 7].flatMap((day): WeekBlock[] => {
    if (!ps) return [];
    const date = addDays(monday, day - 1);
    const mode = ps.restWeekdays?.includes(day) ? 'rest' : 'normal';
    return [
      ...ps.busyEvents
        .filter((e) => e.day === day || e.day === date)
        .map((e): WeekBlock => ({ day, start: e.start, end: e.end, kind: mine.has(`${e.day}|${e.start}|${e.title}`) ? 'own' : 'class' })),
      ...computePersonalDay(date, mode, ps, lang).slots.map(({ start, end }): WeekBlock => ({ day, start, end, kind: 'study' })),
    ];
  });
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  return {
    monday,
    blocks,
    studyMin: blocks.reduce((sum, b) => (b.kind === 'study' ? sum + minutes(b.end) - minutes(b.start) : sum), 0),
    restDays: ps?.restWeekdays?.length ?? 0,
    busyEvenings: new Set(blocks.filter((b) => b.end > '19:00').map((b) => b.day)).size,
  };
}

/** The next lighter answers that really take study time off this week, and leave some. */
export function lighterProfile(term: TermConfig, profile: StudentProfile, today: string, lang: 'en' | 'fr'): StudentProfile | null {
  const now = setupWeek(term, today, lang).studyMin;
  for (let next = lighten(profile); next; next = lighten(next)) {
    const { studyMin } = setupWeek(applyProfile(term, next, lang), today, lang);
    if (studyMin > 0 && studyMin < now) return next;
  }
  return null;
}
