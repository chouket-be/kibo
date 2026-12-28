import type { BusyEvent } from '../term.config';

export interface IcsParseOptions {
  periodStart?: string;
  periodEnd?: string;
}

export interface IcsParseResult {
  events: BusyEvent[];
  skippedAllDay: number;
}

const BYDAY_TO_ISO: Record<string, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

const REMOTE_RE = /\b(online|zoom|teams|visio|distanciel|remote|home|webinar|google meet)\b/i;

function unescapeIcsText(raw: string): string {
  return raw
    .replace(/\\n|\\N/g, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

interface ParsedDateTime {
  date: string;
  time: string;
  isoWeekday: number;
  ms: number;
}

function formatDateTime(dt: Date): ParsedDateTime {
  const localDate = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  const localTime = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  const jsDay = dt.getDay();
  const isoWeekday = jsDay === 0 ? 7 : jsDay;
  return { date: localDate, time: localTime, isoWeekday, ms: dt.getTime() };
}

function parseIcsDateTime(rawValue: string): ParsedDateTime | null {
  const val = rawValue.trim();
  // Skip date-only (all-day) values like 20270115
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(val);
  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const min = Number(m[5]);
  const sec = Number(m[6] ?? 0);
  const isUtc = Boolean(m[7]);

  const dt = isUtc
    ? new Date(Date.UTC(year, month - 1, day, hour, min, sec))
    : new Date(year, month - 1, day, hour, min, sec);

  if (Number.isNaN(dt.getTime())) return null;

  const matches = isUtc
    ? dt.getUTCFullYear() === year &&
      dt.getUTCMonth() + 1 === month &&
      dt.getUTCDate() === day &&
      dt.getUTCHours() === hour &&
      dt.getUTCMinutes() === min &&
      dt.getUTCSeconds() === sec
    : dt.getFullYear() === year &&
      dt.getMonth() + 1 === month &&
      dt.getDate() === day &&
      dt.getHours() === hour &&
      dt.getMinutes() === min &&
      dt.getSeconds() === sec;
  if (!matches) return null;

  return formatDateTime(dt);
}

function parseIcsDateOrDateTime(rawValue: string): string | null {
  const val = rawValue.trim();
  if (val.includes('T')) return parseIcsDateTime(val)?.date ?? null;
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(val);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function parseIcsDurationMs(rawValue: string): number | null {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(rawValue.trim());
  if (!m) return null;
  const weeks = Number(m[1] ?? 0);
  const days = Number(m[2] ?? 0);
  const hours = Number(m[3] ?? 0);
  const mins = Number(m[4] ?? 0);
  const secs = Number(m[5] ?? 0);
  const totalSeconds = (((weeks * 7 + days) * 24 + hours) * 60 + mins) * 60 + secs;
  return totalSeconds > 0 ? totalSeconds * 1000 : null;
}

function dateToUtcDay(isoDate: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function formatUtcDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function utcIsoWeekday(d: Date): number {
  const jsDay = d.getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = dateToUtcDay(isoDate);
  if (!d) return isoDate;
  d.setUTCDate(d.getUTCDate() + days);
  return formatUtcDate(d);
}

function parseRruleUntil(rrule: string): string | null {
  const m = /(?:^|;)UNTIL=([^;]+)/i.exec(rrule);
  if (!m) return null;
  return parseIcsDateOrDateTime(m[1]);
}

function classifyLocation(summary: string, location: string): BusyEvent['location'] {
  const combined = `${summary} ${location}`;
  if (REMOTE_RE.test(combined)) return 'home';
  return 'campus';
}

function parseWeeklyDays(rrule: string, fallbackIsoDay: number): number[] | null {
  if (!/(^|;)FREQ=WEEKLY(;|$)/i.test(rrule)) return null;
  const byDayMatch = /(?:^|;)BYDAY=([^;]+)/i.exec(rrule);
  if (!byDayMatch) return [fallbackIsoDay];
  const days = byDayMatch[1]
    .split(',')
    .map((tok) => tok.trim().toUpperCase().slice(-2))
    .map((code) => BYDAY_TO_ISO[code])
    .filter((n): n is number => n !== undefined);
  return days.length ? Array.from(new Set(days)).sort((a, b) => a - b) : [fallbackIsoDay];
}

/**
 * Pure TypeScript RFC 5545 (.ics / iCalendar) timetable parser (zero dependencies).
 * Extracts weekly recurring events (`FREQ=WEEKLY`) and dated one-off events as `BusyEvent[]`.
 * Automatically skips all-day events and classifies remote/online events vs campus lectures.
 */
export function parseIcsToBusyEvents(icsText: string, options: IcsParseOptions = {}): IcsParseResult {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const events: BusyEvent[] = [];
  const seen = new Set<string>();
  let skippedAllDay = 0;

  let inEvent = false;
  let dtStartRaw = '';
  let dtEndRaw = '';
  let durationRaw = '';
  let summary = '';
  let location = '';
  let rrule = '';
  let exdates = new Set<string>();
  let startIsDateOnly = false;

  const pushEvent = (ev: BusyEvent) => {
    const key = `${ev.day}|${ev.start}|${ev.end}|${ev.title}`;
    if (seen.has(key)) return;
    seen.add(key);
    events.push(ev);
  };

  const flushEvent = () => {
    if (!dtStartRaw) return;
    if (startIsDateOnly || !dtStartRaw.includes('T')) {
      skippedAllDay++;
      return;
    }
    const start = parseIcsDateTime(dtStartRaw);
    if (!start) {
      skippedAllDay++;
      return;
    }
    let end = dtEndRaw ? parseIcsDateTime(dtEndRaw) : null;
    if (!end && durationRaw) {
      const durationMs = parseIcsDurationMs(durationRaw);
      if (durationMs !== null) {
        end = formatDateTime(new Date(start.ms + durationMs));
      }
    }
    if (!end || end.time <= start.time) return;

    const cleanTitle = unescapeIcsText(summary || 'Class').slice(0, 100) || 'Class';
    const cleanLoc = unescapeIcsText(location || '');
    const locKind = classifyLocation(cleanTitle, cleanLoc);
    const campusLabel =
      locKind === 'campus' && cleanLoc
        ? cleanLoc.split(/[-–,/|]/)[0].trim().slice(0, 40) || undefined
        : undefined;
    const campusField = campusLabel ? { campus: campusLabel } : {};

    const weeklyDays = rrule ? parseWeeklyDays(rrule, start.isoWeekday) : null;
    if (weeklyDays) {
      const untilDate = parseRruleUntil(rrule);
      if (untilDate || exdates.size > 0) {
        const startBound =
          options.periodStart && options.periodStart > start.date
            ? options.periodStart
            : start.date;
        const upperCandidates = [untilDate, options.periodEnd].filter((d): d is string => Boolean(d));
        const endBound = upperCandidates.length
          ? upperCandidates.reduce((a, b) => (a < b ? a : b))
          : addDaysIso(start.date, 180);
        const weeklySet = new Set(weeklyDays);
        const cursor = dateToUtcDay(startBound);
        const last = dateToUtcDay(endBound);
        if (cursor && last) {
          while (cursor <= last) {
            const curDate = formatUtcDate(cursor);
            if (weeklySet.has(utcIsoWeekday(cursor)) && !exdates.has(curDate)) {
              pushEvent({
                day: curDate,
                start: start.time,
                end: end.time,
                title: cleanTitle,
                location: locKind,
                ...campusField,
              });
            }
            cursor.setUTCDate(cursor.getUTCDate() + 1);
          }
        }
        return;
      }

      for (const isoDay of weeklyDays) {
        pushEvent({
          day: isoDay,
          start: start.time,
          end: end.time,
          title: cleanTitle,
          location: locKind,
          ...campusField,
        });
      }
      return;
    }

    // One-off dated event: skip entries clearly outside configured study period if given.
    if (options.periodStart && start.date < options.periodStart) return;
    if (options.periodEnd && start.date > options.periodEnd) return;

    pushEvent({
      day: start.date,
      start: start.time,
      end: end.time,
      title: cleanTitle,
      location: locKind,
      ...campusField,
    });
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.toUpperCase() === 'BEGIN:VEVENT') {
      inEvent = true;
      dtStartRaw = '';
      dtEndRaw = '';
      durationRaw = '';
      summary = '';
      location = '';
      rrule = '';
      exdates = new Set<string>();
      startIsDateOnly = false;
      continue;
    }

    if (trimmed.toUpperCase() === 'END:VEVENT') {
      if (inEvent) flushEvent();
      inEvent = false;
      continue;
    }

    if (!inEvent) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx < 0) continue;
    const rawKey = trimmed.slice(0, colonIdx);
    const value = trimmed.slice(colonIdx + 1);
    const keyParts = rawKey.split(';');
    const prop = keyParts[0].toUpperCase();

    if (prop === 'DTSTART') {
      dtStartRaw = value;
      startIsDateOnly = keyParts.some((p) => p.toUpperCase() === 'VALUE=DATE');
    } else if (prop === 'DTEND') {
      dtEndRaw = value;
    } else if (prop === 'DURATION') {
      durationRaw = value;
    } else if (prop === 'SUMMARY') {
      summary = value;
    } else if (prop === 'LOCATION') {
      location = value;
    } else if (prop === 'RRULE') {
      rrule = value;
    } else if (prop === 'EXDATE') {
      for (const token of value.split(',')) {
        const date = parseIcsDateOrDateTime(token);
        if (date) exdates.add(date);
      }
    }
  }

  events.sort((a, b) => {
    const dayCmp = String(a.day).localeCompare(String(b.day));
    if (dayCmp !== 0) return dayCmp;
    return a.start.localeCompare(b.start);
  });

  return { events, skippedAllDay };
}
