import type { CalendarState, ExamSetup } from '../types/setup';
import { cardFor, fillExams, groupExams } from './calendarFill';

/** An exam read in a document when no course was typed yet. */
export interface Listed { title: string; code: string; date: string; time: string; minutes: number | null; oral: boolean | null }
/** A date read for one of the courses typed, by its place among them. */
export interface Guess { course: number; date: string; time: string; minutes: number | null }
/** What one file gave. */
export interface Reading { found?: Listed[]; exams?: Guess[]; calendar?: CalendarState }

/** The cards once every file is read: a school may give one file a week. */
export function withReadings(cards: ExamSetup[], readings: Reading[], blank: () => ExamSetup): ExamSetup[] {
  // The courses whose names went with the files
  const named = cards.filter((e) => e.title.trim());
  let next = named;
  const add = (card: ExamSetup) => {
    const same = next.find((e) => e.title.trim().toLowerCase() === card.title.trim().toLowerCase() || (!!card.code && e.code === card.code));
    if (!same) next = [...next, card];
    // A later week or page gives the date the card still lacks
    else if (!same.date && card.date) next = next.map((e) => (e === same ? { ...e, date: card.date, time: card.time, minutes: card.minutes } : e));
  };
  for (const r of readings) {
    const groups = r.calendar ? groupExams(r.calendar.exams) : [];
    if (groups.length && named.length) next = fillExams(next, groups).exams;
    else if (groups.length) for (const g of groups) add(cardFor(g, blank()));
    else {
      // Dates of the courses typed first: a course added below must not take one of their places
      for (const f of r.exams ?? [])
        next = next.map((e) => (e.id === named[f.course]?.id && !e.date ? { ...e, date: f.date, time: f.time || e.time, minutes: f.minutes ?? e.minutes } : e));
      for (const f of r.found ?? []) add({ ...blank(), title: f.title, code: f.code, date: f.date, time: f.time || '09:00', minutes: f.minutes ?? 120, oral: !!f.oral });
    }
  }
  return next.length ? next : cards;
}
