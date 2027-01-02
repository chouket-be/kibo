/** Reads a student's calendar (.ics) and picks the exams of the coming session. No Gemini: exact and free. */
import { join } from 'node:path';
import { renameSync, writeFileSync } from 'node:fs';
import ICAL from 'ical.js';
import { clock, day, type CalendarEvent, examsOf } from '../src/utils/calendarExams';
import { groupExams, matchCourses } from '../src/utils/calendarFill';
import type { CalendarChange, CalendarExam, CalendarState, ExamSetup } from '../src/types/setup';
import { isPublic } from './links';
import { CoachError } from './agents/types';
import { readJson } from './json';
import type { Library } from './library';

export { type CalendarEvent, examsOf };

export const isCalendar = (text: string): boolean => text.replace(/^\uFEFF/, '').trimStart().startsWith('BEGIN:VCALENDAR');

export class CalendarReadError extends Error {
  constructor() {
    super('Impossible de lire ce calendrier. Exporte un nouveau fichier .ics, puis réessaie.');
  }
}

/** How far ahead a repeated event is unrolled. */
const HORIZON_DAYS = 550;
const MAX_REPEATS = 1000;

export function readCalendar(text: string, today: string): CalendarEvent[] {
  if (!isCalendar(text)) throw new Error('Ce n’est pas un calendrier.');
  const root = new ICAL.Component(ICAL.parse(text.replace(/^\uFEFF/, '')));
  const from = new Date(`${today}T00:00:00`);
  const until = new Date(from.getTime() + HORIZON_DAYS * 86_400_000);
  const all = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c));
  const exceptions = all.filter((e) => e.isRecurrenceException());
  const out: CalendarEvent[] = [];

  const push = (e: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    if (e.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    out.push({
      title: e.summary ?? '',
      description: e.description ?? '',
      categories: e.component.getAllProperties('categories').flatMap((p) => p.getValues()).join(' '),
      start: start.toJSDate(),
      end: end.toJSDate(),
      allDay: start.isDate,
    });
  };

  for (const e of all) {
    if (e.isRecurrenceException() || !e.startDate) continue;
    if (!e.isRecurring()) {
      push(e, e.startDate, e.endDate);
      continue;
    }
    for (const x of exceptions) if (x.uid === e.uid) e.relateException(x);
    const times = e.iterator();
    for (let i = 0, next = times.next(); next && i < MAX_REPEATS && next.toJSDate() < until; i++, next = times.next()) {
      const at = e.getOccurrenceDetails(next);
      push(at.item, at.startDate, at.endDate);
    }
  }
  return out;
}

/* ---------- Receiving and following ---------- */

const MAX_SIZE = 5 * 1024 * 1024;
const DAY = 86_400_000;

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Nothing here may name the link in an error: errors are logged and copied into diagnostics. */
async function download(link: string, get: Fetch): Promise<string> {
  let url = link.trim().replace(/^webcals?:/i, 'https:');
  for (let hop = 0; hop < 5; hop++) {
    if (!isPublic(url)) throw new CoachError('invalid', 'Cette adresse n’est pas acceptée : colle l’adresse complète, qui commence par https://.');
    const res = await get(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000) }).catch(() => {
      throw new CoachError('invalid', 'Impossible de joindre cette adresse.');
    });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (next) {
      url = new URL(next, url).href;
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new CoachError('invalid', 'Ce lien demande une connexion. Si c’est une page, clique sur « Mon horaire est sur un site » ; sinon télécharge le fichier et dépose-le ici.');
    if (!res.ok || !res.body) throw new CoachError('invalid', `Le site a refusé le calendrier (${res.status}).`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += chunk.length) > MAX_SIZE) throw new CoachError('invalid', 'Ce calendrier est trop lourd.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  throw new CoachError('invalid', 'Cette adresse renvoie sans fin vers une autre.');
}

interface Saved { link: string | null; exams: CalendarExam[]; readAt: number; failedSince: number | null; changes: CalendarChange[] }
const EMPTY: Saved = { link: null, exams: [], readAt: 0, failedSince: null, changes: [] };

export interface Read {
  /** The address shows a page, not a calendar: the Chrome window has to open it. */
  page: boolean;
  exams: CalendarExam[];
  /** The coming events as text, when none of them says it is an exam. */
  text: string;
}

const same = (a: CalendarExam, b: CalendarExam) => a.date === b.date && a.time === b.time && a.minutes === b.minutes && `${a.window}` === `${b.window}`;

/** What the new reading changes for the cards, compared with the one before and not with the card. */
function compare(cards: ExamSetup[], before: CalendarExam[], after: CalendarExam[], pending: CalendarChange[]): CalendarChange[] {
  const old = matchCourses(groupExams(before), cards);
  const now = matchCourses(groupExams(after), cards);
  return cards.flatMap((card, i) => {
    const kept = pending.filter((c) => c.courseId === card.id);
    const was = old[i]?.dates ?? [];
    const is = now[i]?.dates ?? [];
    if (was.length === is.length && was.every((w) => is.some((n) => same(w, n)))) return kept;
    const from = was.find((d) => d.date === card.date) ?? (was.length === 1 ? was[0] : null);
    if (!from) return kept;
    if (is.some((n) => same(from, n))) return [];
    const to = is.find((n) => n.date === from.date) ?? (is.length === 1 ? is[0] : null);
    if (to && to.date === card.date && (to.time === card.time || !to.time)) return [];
    return [{ id: `${card.id}-${after.length}-${to?.date ?? 'x'}-${to?.time ?? ''}`, courseId: card.id, title: card.title, from, to }];
  });
}

export function createCalendar(library: Library, options: { fetch?: Fetch; now?: () => number; today?: () => string } = {}) {
  const get = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const today = options.today ?? (() => new Date().toLocaleDateString('sv'));
  const file = join(library.data, 'calendar.json');
  const saved = (): Saved => ({ ...EMPTY, ...readJson<Partial<Saved>>(file, {}) });
  const save = (value: Saved) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(value), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };

  function parse(text: string): { exams: CalendarExam[]; text: string } {
    const date = today();
    let events: CalendarEvent[];
    try {
      events = readCalendar(text, date);
    } catch {
      throw new CalendarReadError();
    }
    const exams = examsOf(events, date);
    const coming = exams.length
      ? ''
      : events
          .filter((e) => day(e.start) >= date)
          .slice(0, 400)
          .map((e) => `${day(e.start)} ${e.allDay ? '' : `${clock(e.start)}-${clock(e.end)}`} ${e.title} ${e.description.replace(/\s+/g, ' ').slice(0, 120)}`)
          .join('\n');
    return { exams, text: coming };
  }

  function keep(link: string | null, text: string): Read {
    const read = parse(text);
    save({ ...EMPTY, link, exams: read.exams, readAt: now() });
    return { page: false, ...read };
  }

  return {
    async link(link: string): Promise<Read> {
      const text = await download(link, get);
      if (!isCalendar(text)) return { page: true, exams: [], text: '' };
      return keep(link.trim(), text);
    },
    /** A file cannot be read again: nothing is followed. */
    file: (text: string): Read => keep(null, text),
    async refresh() {
      const s = saved();
      if (!s.link || now() - s.readAt < DAY) return;
      try {
        const text = await download(s.link, get);
        const { exams } = parse(text);
        // The student may have stopped following while the site was answering
        if (saved().link !== s.link) return;
        save({ ...s, exams, readAt: now(), failedSince: null, changes: compare(library.settings().exams, s.exams, exams, s.changes) });
      } catch {
        if (saved().link === s.link) save({ ...s, failedSince: s.failedSince ?? now() });
      }
    },
    answer(id: string, apply: boolean) {
      const s = saved();
      const change = s.changes.find((c) => c.id === id);
      if (change?.to && apply) {
        const to = change.to;
        library.saveSettings({
          exams: library.settings().exams.map((e) =>
            e.id === change.courseId ? { ...e, date: to.date, time: to.time || e.time, minutes: to.minutes ?? e.minutes, oral: to.oral ?? e.oral } : e
          ),
        });
      }
      save({ ...s, changes: s.changes.filter((c) => c.id !== id) });
    },
    forget: () => save({ ...saved(), link: null, changes: [], failedSince: null }),
    view(): CalendarState {
      const s = saved();
      return { following: !!s.link, exams: s.exams, changes: s.changes, failing: s.failedSince !== null && now() - s.failedSince >= 3 * DAY };
    },
  };
}
