/** Which events of a calendar are exams. The same on the server and in the window. */
import type { CalendarExam } from '../types/setup';

export interface CalendarEvent { title: string; description: string; categories: string; start: Date; end: Date; allDay: boolean }

const EXAM = /(?<![\p{L}])(exam|exams|examen|examens|examination|tentamen|partiel|midterm)(?![\p{L}])/iu;
const LESSON = /^\s*(cm|tp|td|cours|lecture|lab)\s*[:\-–]/i;
const AFTER = /consultation|visite des copies|copies|feedback|résultats/i;
const PREFIX = /^\s*(exam(en|ination)?|tentamen|partiel|midterm)\s*(?:[:\-–—]\s*)/i;
const CODE = /(?<![A-Za-z0-9])([A-Z]{3,6} ?\d{3,4}[A-Z]?)(?![A-Za-z0-9])/;
/** Longer than any written exam: a period in which the student passes at some moment. */
const LONGEST = 6 * 60;
/** Exams further apart than this belong to another session. */
const SESSION_GAP = 30;

const two = (n: number) => String(n).padStart(2, '0');
export const day = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const clock = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

function exam(e: CalendarEvent): CalendarExam | null {
  const named = EXAM.test(e.title) || EXAM.test(e.categories);
  if (AFTER.test(e.title) || (!named && (LESSON.test(e.title) || !EXAM.test(e.description)))) return null;
  const all = `${e.title}\n${e.description}`;
  const length = Math.round((e.end.getTime() - e.start.getTime()) / 60_000);
  const window: CalendarExam['window'] = !e.allDay && length > LONGEST ? [clock(e.start), clock(e.end)] : null;
  return {
    title: e.title.replace(PREFIX, '').trim(),
    code: all.match(CODE)?.[1].replace(' ', '') ?? '',
    date: day(e.start),
    time: e.allDay ? '' : clock(e.start),
    minutes: !e.allDay && !window && length >= 10 ? length : null,
    window,
    oral: /=\s*O(?![\p{L}])|(?<![\p{L}])orale?(?![\p{L}])/u.test(all) ? true : /=\s*E(?![\p{L}])|(?<![\p{L}])([Éé]crit|written|schriftelijk)/u.test(all) ? false : null,
  };
}

/** The exams from the next one on, until a month without any. */
export function examsOf(events: CalendarEvent[], today: string): CalendarExam[] {
  const found = events
    .flatMap((e) => exam(e) ?? [])
    .filter((e) => e.date >= today)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const out: CalendarExam[] = [];
  for (const e of found) {
    const last = out[out.length - 1];
    if (last && (Date.parse(e.date) - Date.parse(last.date)) / 86_400_000 > SESSION_GAP) break;
    if (!out.some((o) => o.title === e.title && o.date === e.date && o.time === e.time)) out.push(e);
  }
  return out;
}
