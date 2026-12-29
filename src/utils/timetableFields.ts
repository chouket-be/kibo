import type { BusyEvent, PersonalScheduleConfig } from '../term.config';

/* Readers for data that may be damaged: a wrong entry is left out, the others are kept. */

const PLACES: unknown[] = ['campus', 'home', 'other'];

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isBetween = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
export const isWeekday = (v: unknown): v is number => Number.isInteger(v) && isBetween(v, 1, 7);
export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const areHours = (start: unknown, end: unknown): boolean => isTime(start) && isTime(end) && start < end;
export const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v;

const titled = (v: Record<string, unknown>): v is Record<string, unknown> & { title: string } =>
  typeof v.title === 'string' && v.title.trim() !== '';

export function readEvents(raw: unknown): BusyEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((e): BusyEvent[] => {
    if (!isObject(e) || !titled(e) || !areHours(e.start, e.end)) return [];
    if (!isWeekday(e.day) && !isDate(e.day)) return [];
    return [{
      day: e.day,
      start: e.start as string,
      end: e.end as string,
      title: e.title.trim(),
      ...(PLACES.includes(e.location) ? { location: e.location as BusyEvent['location'] } : {}),
      ...(typeof e.campus === 'string' && e.campus.trim() ? { campus: e.campus.trim() } : {}),
    }];
  });
}

export function readMeals(raw: unknown): NonNullable<PersonalScheduleConfig['meals']> {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m) =>
    isObject(m) && titled(m) && areHours(m.start, m.end) ? [{ start: m.start as string, end: m.end as string, title: m.title.trim() }] : []
  );
}
