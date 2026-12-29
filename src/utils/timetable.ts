import type { BusyEvent } from '../term.config';
import { parseIcsToBusyEvents } from './icsParser';
import { addDays, getIsoWeekday } from './scheduleEngine';

/** More places than this in a timetable are rooms, not campuses. */
const MAX_CAMPUSES = 4;

/** Reads a calendar file over a window wide enough for the dates of the term to change afterwards. */
export function readTimetable(ics: string, today: string): { classes: BusyEvent[] } | { error: 'not-ics' | 'empty' } {
  if (!/BEGIN:VCALENDAR/i.test(ics)) return { error: 'not-ics' };
  const { events } = parseIcsToBusyEvents(ics, { periodStart: addDays(today, -210), periodEnd: addDays(today, 395) });
  return events.length ? { classes: events } : { error: 'empty' };
}

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function placesOf(classes: BusyEvent[]): string[] {
  const places = new Map<string, string>();
  for (const { campus } of classes) {
    if (campus?.trim() && !places.has(plain(campus))) places.set(plain(campus), campus.trim());
  }
  return [...places.values()];
}

/** The campuses of a timetable; none when it names rooms. */
export function campusesOf(classes: BusyEvent[]): string[] {
  const places = placesOf(classes);
  return places.length > MAX_CAMPUSES ? [] : places;
}

/** Without the rooms, or the planner would add a journey between two of them. */
export function withoutRooms(classes: BusyEvent[]): BusyEvent[] {
  return placesOf(classes).length > MAX_CAMPUSES ? classes.map(({ campus: _room, ...rest }) => rest) : classes;
}

const KIND =
  '(?:cours(?: magistra(?:l|ux))?|cm|tp|td|travaux (?:pratiques|diriges)|labos?|laboratoires?|seminaires?|theorie|exercices|' +
  "seances?(?: d['’]exercices)?|groupe|gr\\.?|lectures?|labs?|tutorials?|seminars?|class(?:es)?|exercises)";
/** « TP », « Groupe 3 », « Cours magistral 2 »: the kind of class, not its name. */
const ONLY_KIND = new RegExp(`^${KIND}(?:\\s*[a-z]?\\d*)?$`);
const LAST_KIND = /\s+(?:TP|TD|CM)\s?\d*$/;
const CODE = /^[A-Z]{2,}[A-Z]?(?:[- ]?[A-Z]?-?\d{2,}[A-Z0-9]*)\s*[-–:]?\s*/;
const EXAM = /^(?:examens?|exams?|interrogations?|interros?|tests?)\b/;

function nameOf(title: string): string | null {
  const parts = title
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .replace(CODE, '')
    .split(/\s+[-–|/]\s+|\s*:\s+/)
    .map((part) => part.replace(LAST_KIND, '').replace(/\s+/g, ' ').trim())
    .filter((part) => part && !ONLY_KIND.test(plain(part)));
  return parts.length && !EXAM.test(plain(parts[0])) ? parts[0] : null;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Names of the courses in a timetable, those with the most hours first. */
export function courseNames(classes: BusyEvent[]): string[] {
  const found = new Map<string, { name: string; min: number }>();
  for (const { title, day, start, end } of classes) {
    const name = nameOf(title);
    if (!name) continue;
    const known = found.get(plain(name));
    // An event of every week counts for a whole term.
    const min = (minutes(end) - minutes(start)) * (typeof day === 'number' ? 14 : 1) + (known?.min ?? 0);
    const better = !known || (known.name === known.name.toUpperCase() && name !== name.toUpperCase());
    found.set(plain(name), { name: better ? name : known.name, min });
  }
  return [...found.values()].sort((a, b) => b.min - a.min).map((c) => c.name);
}

/** Number of classes in an ordinary week: the middle one of the weeks that have some. */
export function weeklyCount(classes: BusyEvent[], period: { start: string; end: string }): number {
  const everyWeek = classes.filter((e) => typeof e.day === 'number').length;
  const weeks = new Map<string, number>();
  for (const { day } of classes) {
    if (typeof day === 'number' || day < period.start || day > period.end) continue;
    const monday = addDays(day, 1 - getIsoWeekday(day));
    weeks.set(monday, (weeks.get(monday) ?? 0) + 1);
  }
  const counts = [...weeks.values()].sort((a, b) => a - b);
  return everyWeek + (counts[Math.floor(counts.length / 2)] ?? 0);
}
