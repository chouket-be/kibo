/** Puts the courses found on the school's platform on the cards of the student. */
import type { ExamSetup } from '../types/setup';
import { matchCourses } from './calendarFill';

export type PlatformCourse = Omit<ExamSetup, 'id' | 'folders'>;

/**
 * A card made from a timetable has no address: the same course on the platform gives it one, so that
 * its documents can be taken. `fetch` holds the cards that just got an address.
 */
export function withPlatform(cards: ExamSetup[], found: PlatformCourse[], blank: () => ExamSetup): { all: ExamSetup[]; fetch: ExamSetup[] } {
  const named = cards.filter((e) => e.title.trim());
  const known = new Set(named.flatMap((e) => e.links));
  let left = found.filter((f) => !known.has(f.links[0]));
  const groups = left.map((f) => ({ key: f.links[0], code: f.code, title: f.title, dates: [] }));
  const matches = matchCourses(groups, named);
  const fetch: ExamSetup[] = [];
  const all = named.map((card, i) => {
    const course = !card.links.length && left.find((f) => f.links[0] === matches[i]?.key);
    if (!course) return card;
    left = left.filter((f) => f !== course);
    // What the card already says is kept: the platform only fills what is missing
    const next = {
      ...card,
      links: course.links,
      code: card.code || course.code,
      conditions: card.conditions || course.conditions,
      ...(!card.date && course.date && { date: course.date, time: course.time, minutes: course.minutes }),
      ...(!card.languageChosen && course.languageChosen && { language: course.language, languageChosen: true }),
    };
    fetch.push(next);
    return next;
  });
  const added = left.map((f) => ({ ...blank(), ...f }));
  return { all: [...all, ...added], fetch: [...fetch, ...added] };
}
