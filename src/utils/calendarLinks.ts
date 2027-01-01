import { cleanCalendarLink, type CalendarAnswer, type CalendarRefusal } from '../../functions/lib/calendar-reader.mjs';
import type { BusyEvent, TermConfig, TermPeriodConfig } from '../term.config';
import { parseIcsToBusyEvents } from './icsParser';
import { personalScheduleFor } from './personalSchedule';

/** `unavailable`: this copy of Tiwi has no way to read a link. */
export type CalendarFailure = CalendarRefusal | 'unavailable';
export type CalendarResult = CalendarAnswer | { ok: false; reason: 'unavailable' };

/**
 * A calendar the student follows on this device. The link often opens the whole calendar without a
 * password: it must never reach the catalog, an export or the synced progress.
 */
export interface CalendarLink {
  id: string;
  name: string;
  url: string;
  /** One-way commute, used only while the student has no timetable of their own. */
  commuteMin: number;
  /** Events of the last successful reading. */
  events: BusyEvent[];
  updatedAt: number | null;
  /** Why the last reading failed. */
  failure: CalendarFailure | null;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isEvent = (value: unknown): value is BusyEvent => {
  const ev = value as Partial<BusyEvent> | null;
  return Boolean(ev) && (typeof ev!.day === 'number' || isText(ev!.day)) && isText(ev!.start) && isText(ev!.end) && isText(ev!.title);
};

export function parseCalendarLinks(raw: string | null): CalendarLink[] {
  let saved: unknown;
  try {
    saved = JSON.parse(raw ?? '');
  } catch {
    return [];
  }
  if (!Array.isArray(saved)) return [];
  return (saved as (Partial<CalendarLink> | null)[]).flatMap((entry) => {
    const url = isText(entry?.url) ? cleanCalendarLink(entry.url) : null;
    if (!entry || !url || !isText(entry.id)) return [];
    return [{
      id: entry.id,
      name: isText(entry.name) ? entry.name : new URL(url).hostname,
      url,
      commuteMin: Number.isFinite(entry.commuteMin) ? entry.commuteMin! : 30,
      events: Array.isArray(entry.events) ? entry.events.filter(isEvent) : [],
      updatedAt: Number.isFinite(entry.updatedAt) ? entry.updatedAt! : null,
      failure: entry.failure ?? null,
    }];
  });
}

/** Replaces the events of the link, or keeps them when it could not be read. */
export function applyAnswer(link: CalendarLink, answer: CalendarResult, period: TermPeriodConfig, now: number): CalendarLink {
  if (!answer.ok) return { ...link, failure: answer.reason };
  const { events } = parseIcsToBusyEvents(answer.text, { periodStart: period.start, periodEnd: period.end });
  return { ...link, events, updatedAt: now, failure: null };
}

/** The configuration for the planner. Never save it: the catalog must not hold calendar events. */
export function withCalendars(term: TermConfig, links: CalendarLink[], lang: 'en' | 'fr'): TermConfig {
  const followed = links.flatMap((link) => link.events);
  if (!followed.length) return term;
  const once = new Map<string, BusyEvent>();
  for (const ev of [...(term.personalSchedule?.busyEvents ?? []), ...followed]) {
    const key = `${ev.day}|${ev.start}|${ev.end}|${ev.title}`;
    if (!once.has(key)) once.set(key, ev);
  }
  const commute = term.personalSchedule ? undefined : links[0].commuteMin;
  return { ...term, personalSchedule: personalScheduleFor(term, lang, [...once.values()], commute) };
}

/** Name the calendar gives itself, if any. */
export function calendarName(text: string): string {
  const name = /^X-WR-CALNAME[^:\r\n]*:(.*)$/im.exec(text.replace(/\r?\n[ \t]/g, ''))?.[1] ?? '';
  return name.replace(/\\([,;\\])/g, '$1').trim().slice(0, 60);
}
