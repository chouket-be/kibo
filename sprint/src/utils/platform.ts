/** Puts the courses found on the school's platform on the cards of the student. */
import type { ExamSetup, Lang } from '../types/setup';
import { flat } from './calendarFill';

export type PlatformCourse = Omit<ExamSetup, 'id' | 'folders'>;

/** Above this, a list is not the courses of one student. */
const MOST = 30;

const CODE = /(?<![A-Za-z])[A-Z]{3,6}[ -]?\d{3,4}[A-Z]?(?![A-Za-z0-9])/;
/** The code of a course, without what a platform adds around it: "LDROI1001-2026" is LDROI1001. */
const sigle = (code: string, title: string) => (code.toUpperCase().match(CODE)?.[0] ?? title.match(CODE)?.[0] ?? '').replace(/[ -]/g, '');
/** A title without the code and the year. */
const name = (title: string) => flat(title.replace(new RegExp(CODE, 'g'), '').replace(/(?<!\d)20\d\d(\s*[-–/]\s*(20)?\d\d)?(?!\d)/g, ''));
const digits = (s: string) => s.match(/\d{3,}/)?.[0] ?? '';

export interface Platform {
  all: ExamSetup[];
  /** The cards whose documents can be taken at once. */
  fetch: ExamSetup[];
  /** Cards a course looks like, without being sure: nothing is taken before the student agrees. */
  doubts: { card: string; link: string }[];
  /** Courses no card stands for. */
  others: PlatformCourse[];
}

/** `hasFiles` says which cards already hold documents. */
export function withPlatform(cards: ExamSetup[], found: PlatformCourse[], blank: () => ExamSetup, hasFiles: (card: ExamSetup) => boolean): Platform {
  const kept = cards.filter((e) => e.title.trim() || e.links.length || e.folders.length || hasFiles(e));
  const known = new Set(kept.flatMap((e) => e.links));
  let left = found.filter((f) => !known.has(f.links[0]));
  const taken = new Map<string, PlatformCourse>();
  const waiting = () => kept.filter((c) => !c.links.length && !taken.has(c.id));

  // Every sure match is given before the next kind is looked at, so that no card takes another's course
  const sure: ((card: ExamSetup, course: PlatformCourse) => boolean)[] = [
    (card, f) => !!sigle(card.code, card.title) && sigle(card.code, card.title) === sigle(f.code, f.title),
    (card, f) => {
      const a = sigle(card.code, card.title), b = sigle(f.code, f.title);
      return !(a && b && a !== b) && !!name(card.title) && name(card.title) === name(f.title);
    },
  ];
  for (const fits of sure)
    for (const card of waiting()) {
      const found = left.filter((f) => fits(card, f));
      if (found.length !== 1) continue;
      taken.set(card.id, found[0]);
      left = left.filter((f) => f !== found[0]);
    }

  const doubts = waiting().flatMap((card) => {
    const title = name(card.title), number = digits(card.code);
    const like = left.find((f) => {
      const other = name(f.title);
      return (!!number && digits(sigle(f.code, f.title)) === number)
        || (title.length >= 4 && !!other && (` ${other} `.includes(` ${title} `) || ` ${title} `.includes(` ${other} `)));
    });
    return like ? [{ card: card.id, link: like.links[0] }] : [];
  });

  const fetch: ExamSetup[] = [];
  const next = kept.map((card) => {
    const course = taken.get(card.id);
    const out = course ? join(card, course) : card;
    // A card known by its address is taken again while it holds nothing
    if (course || (!hasFiles(card) && card.links.some((l) => found.some((f) => f.links[0] === l)))) fetch.push(out);
    return out;
  });
  if (kept.length) return { all: next, fetch, doubts, others: left };
  const added = left.slice(0, MOST).map((f) => ({ ...blank(), ...f }));
  return { all: added, fetch: added, doubts: [], others: [] };
}

/** A course of the platform on a card: what the card already says is kept, the platform only fills what is missing. */
export function join(card: ExamSetup, course: PlatformCourse): ExamSetup {
  return fill({ ...card, links: course.links, code: card.code || course.code }, course);
}

interface Dated { date: string; time: string; minutes: number | null; oral: boolean | null; conditions: string; language: Lang | null }

/** The same rule as for the calendar: a value the student typed is never replaced. */
function fill(card: ExamSetup, found: Partial<Dated> & { languageChosen?: boolean }): ExamSetup {
  // The time of another day than the student's says nothing about theirs
  const same = !card.date || card.date === found.date;
  return {
    ...card,
    date: card.date || found.date || '',
    time: same && card.time === '09:00' && found.time ? found.time : card.time,
    minutes: same && card.minutes === 120 && found.minutes ? found.minutes : card.minutes,
    oral: card.oral || !!found.oral,
    conditions: card.conditions || found.conditions || '',
    ...(!card.languageChosen && found.languageChosen && found.language && { language: found.language, languageChosen: true }),
  };
}

/** The dates read on the page of each course, put on the card that has its address. */
export function withDates(cards: ExamSetup[], dated: (Dated & { link: string })[]): ExamSetup[] {
  return cards.map((card) => {
    const found = dated.find((d) => card.links.includes(d.link));
    return found ? fill(card, { ...found, languageChosen: !!found.language }) : card;
  });
}

/** What the student ticked: a course for one of their cards, or as a new one. A course is taken once. */
export function accept(cards: ExamSetup[], courses: PlatformCourse[], ticked: { card: string | null; link: string }[], blank: () => ExamSetup): { all: ExamSetup[]; fetch: ExamSetup[] } {
  const used = new Set<string>();
  const fetch: ExamSetup[] = [], added: ExamSetup[] = [];
  let all = cards;
  // Cards first: a course also ticked alone is then already theirs
  for (const t of [...ticked].sort((a, b) => Number(!a.card) - Number(!b.card))) {
    const course = courses.find((c) => c.links[0] === t.link);
    if (!course || used.has(t.link)) continue;
    used.add(t.link);
    const card = t.card ? all.find((c) => c.id === t.card) : undefined;
    if (card) {
      const next = join(card, course);
      all = all.map((c) => (c === card ? next : c));
      fetch.push(next);
    } else if (!t.card) added.push({ ...blank(), ...course });
  }
  return { all: [...all, ...added], fetch: [...fetch, ...added] };
}
