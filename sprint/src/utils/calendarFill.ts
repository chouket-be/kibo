/** Puts the exams of the calendar on the cards of the student. The same on the server and in the window. */
import type { CalendarExam, ExamSetup } from '../types/setup';

/** One course of the calendar, with every date it gives for it. */
export interface CourseExams { key: string; code: string; title: string; dates: CalendarExam[] }

export const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const code = (s: string) => s.toUpperCase().replace(/\s+/g, '');
const digits = (s: string) => s.match(/\d{3,}/)?.[0] ?? '';
const prefix = (s: string) => s.match(/^\s*([a-z]+)(?=[\s-]*\d)/i)?.[1].toUpperCase();
/** A title as written on a course platform may carry the code. */
const name = (s: string) => flat(s.replace(/[A-Za-z]{3,6} ?\d{3,4}[A-Za-z]?/g, ''));

export function groupExams(exams: CalendarExam[]): CourseExams[] {
  const groups = new Map<string, CourseExams>();
  for (const e of exams) {
    const key = e.code ? code(e.code) : flat(e.title);
    const g = groups.get(key) ?? { key, code: e.code, title: e.title, dates: [] };
    g.dates.push(e);
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** For each course, its exams in the calendar. Nothing when two could be meant. */
export function matchCourses(groups: CourseExams[], courses: { title: string; code: string }[]): (CourseExams | null)[] {
  const only = (list: CourseExams[]) => (list.length === 1 ? list[0] : null);
  return courses.map((c) => {
    const title = name(c.title);
    const fullCode = code(c.code);
    const number = digits(fullCode);
    const letters = prefix(c.code);
    const candidates = letters ? groups.filter((g) => {
      const other = prefix(g.code);
      return !other || other === letters;
    }) : groups;
    const tries: ((g: CourseExams) => boolean)[] = [
      (g) => !!fullCode && code(g.code) === fullCode,
      (g) => !!number && (fullCode === number || code(g.code) === number) && digits(g.code) === number,
      (g) => !!title && name(g.title) === title,
      (g) => title.length >= 8 && (` ${name(g.title)} `.includes(` ${title} `) || ` ${title} `.includes(` ${name(g.title)} `)),
    ];
    for (const fits of tries) {
      const found = candidates.filter(fits);
      if (found.length) return only(found);
    }
    return null;
  });
}

export interface Filled {
  exams: ExamSetup[];
  /** Cards with several possible dates, by card id. */
  choices: Record<string, CalendarExam[]>;
  /** Exams of the calendar that no card stands for. */
  others: CourseExams[];
}

/** A value the student typed is never replaced: only empty fields and the values of a new card. */
function fill(card: ExamSetup, found: CalendarExam): ExamSetup {
  return {
    ...card,
    date: found.date,
    time: card.time === '09:00' && found.time ? found.time : card.time,
    minutes: card.minutes === 120 && found.minutes ? found.minutes : card.minutes,
    oral: !card.oral && found.oral ? true : card.oral,
    code: card.code || found.code,
  };
}

export function fillExams(cards: ExamSetup[], groups: CourseExams[]): Filled {
  const choices: Filled['choices'] = {};
  const matches = matchCourses(groups, cards);
  const exams = cards.map((card, i) => {
    const g = matches[i];
    if (!g) return card;
    if (g.dates.length > 1) choices[card.id] = g.dates;
    const found = card.date ? g.dates.find((d) => d.date === card.date) : g.dates.length === 1 ? g.dates[0] : null;
    if (found) return fill(card, found);
    if (card.date) return card;
    // Which date is not known, but what the dates agree on is
    const [first] = g.dates;
    return { ...card, oral: card.oral || g.dates.every((d) => d.oral === true), code: card.code || first.code };
  });
  const used = new Set(matches.flatMap((g) => g?.key ?? []));
  return { exams, choices, others: groups.filter((g) => !used.has(g.key)) };
}

/** A card for one course of the calendar, to be filled like the others. */
export const cardFor = (g: CourseExams, blank: ExamSetup): ExamSetup => fillExams([{ ...blank, title: g.title, code: g.code }], [g]).exams[0];
