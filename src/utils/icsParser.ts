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

function getTzOffsetMs(utcMs: number, timeZone: string): number | null {
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = dtf.formatToParts(new Date(utcMs));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const hour = map.hour === 24 ? 0 : map.hour;
    const asUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
    return asUtc - utcMs;
  } catch {
    return null;
  }
}

function extractTzid(keyParts: string[]): string | undefined {
  for (let i = 1; i < keyParts.length; i++) {
    const part = keyParts[i];
    if (/^TZID=/i.test(part)) {
      const raw = part.slice(5).trim().replace(/^"(.*)"$/, '$1').trim();
      return raw || undefined;
    }
  }
  return undefined;
}

function parseIcsDateTime(rawValue: string, tzid?: string): ParsedDateTime | null {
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

  if (isUtc) {
    const dt = new Date(Date.UTC(year, month - 1, day, hour, min, sec));
    if (
      Number.isNaN(dt.getTime()) ||
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() + 1 !== month ||
      dt.getUTCDate() !== day ||
      dt.getUTCHours() !== hour ||
      dt.getUTCMinutes() !== min ||
      dt.getUTCSeconds() !== sec
    ) {
      return null;
    }
    return formatDateTime(dt);
  }

  // Validate calendar date/time before applying TZID or floating local fallback.
  const naiveUtc = Date.UTC(year, month - 1, day, hour, min, sec);
  const check = new Date(naiveUtc);
  if (
    Number.isNaN(naiveUtc) ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== min ||
    check.getUTCSeconds() !== sec
  ) {
    return null;
  }

  if (tzid) {
    const offset1 = getTzOffsetMs(naiveUtc, tzid);
    if (offset1 !== null) {
      let candidate = naiveUtc - offset1;
      const offset2 = getTzOffsetMs(candidate, tzid);
      if (offset2 !== null && offset2 !== offset1) {
        candidate = naiveUtc - offset2;
      }
      return formatDateTime(new Date(candidate));
    }
  }

  const dt = new Date(year, month - 1, day, hour, min, sec);
  if (Number.isNaN(dt.getTime())) return null;
  const matches =
    dt.getFullYear() === year &&
    dt.getMonth() + 1 === month &&
    dt.getDate() === day &&
    dt.getHours() === hour &&
    dt.getMinutes() === min &&
    dt.getSeconds() === sec;
  if (!matches) return null;

  return formatDateTime(dt);
}

function parseIcsDateOrDateTime(rawValue: string, tzid?: string): string | null {
  const val = rawValue.trim();
  if (val.includes('T')) return parseIcsDateTime(val, tzid)?.date ?? null;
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

function parsePositiveIntRruleParam(rrule: string, name: string): number | null {
  const re = new RegExp(`(?:^|;)${name}=([^;]+)`, 'i');
  const m = re.exec(rrule);
  if (!m) return null;
  const raw = m[1].trim();
  if (!/^\d+$/.test(raw)) return null;
  const val = Number(raw);
  return Number.isSafeInteger(val) && val >= 1 ? val : null;
}

function classifyLocation(summary: string, location: string): BusyEvent['location'] {
  const combined = `${summary} ${location}`;
  if (REMOTE_RE.test(combined)) return 'home';
  return 'campus';
}

/** Weekdays on which a weekly or daily rule can fall; null for any other rule. */
function parseRuleDays(rrule: string, startIsoDay: number): number[] | null {
  const freq = /(?:^|;)FREQ=(WEEKLY|DAILY)(?:;|$)/i.exec(rrule)?.[1].toUpperCase();
  if (!freq) return null;
  const fallback = freq === 'DAILY' ? [1, 2, 3, 4, 5, 6, 7] : [startIsoDay];
  const byDayMatch = /(?:^|;)BYDAY=([^;]+)/i.exec(rrule);
  if (!byDayMatch) return fallback;
  const days = byDayMatch[1]
    .split(',')
    .map((tok) => tok.trim().toUpperCase().slice(-2))
    .map((code) => BYDAY_TO_ISO[code])
    .filter((n): n is number => n !== undefined);
  return days.length ? Array.from(new Set(days)).sort((a, b) => a - b) : fallback;
}

interface RawIcsEvent {
  uid: string;
  dtStartRaw: string;
  dtStartTzid?: string;
  startIsDateOnly: boolean;
  dtEndRaw: string;
  dtEndTzid?: string;
  durationRaw: string;
  summary: string;
  location: string;
  rrule: string;
  exdates: Set<string>;
  /** Date this event replaces in the series of the same UID (RECURRENCE-ID). */
  replacesDate: string | null;
  cancelled: boolean;
}

/** Reads the VEVENTs, leaving out what belongs to a nested component such as a VALARM. */
function readRawEvents(icsText: string): RawIcsEvent[] {
  const lines = icsText.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const found: RawIcsEvent[] = [];
  let ev: RawIcsEvent | null = null;
  let nested = '';

  for (const line of lines) {
    const trimmed = line.trim();
    const upper = trimmed.toUpperCase();

    if (upper === 'BEGIN:VEVENT') {
      ev = {
        uid: '',
        dtStartRaw: '',
        startIsDateOnly: false,
        dtEndRaw: '',
        durationRaw: '',
        summary: '',
        location: '',
        rrule: '',
        exdates: new Set<string>(),
        replacesDate: null,
        cancelled: false,
      };
      nested = '';
      continue;
    }
    if (!ev) continue;
    if (upper === 'END:VEVENT') {
      found.push(ev);
      ev = null;
      continue;
    }
    if (nested) {
      if (upper === `END:${nested}`) nested = '';
      continue;
    }
    if (upper.startsWith('BEGIN:')) {
      nested = upper.slice('BEGIN:'.length);
      continue;
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx < 0) continue;
    const value = trimmed.slice(colonIdx + 1);
    const keyParts = trimmed.slice(0, colonIdx).split(';');

    switch (keyParts[0].toUpperCase()) {
      case 'UID':
        ev.uid = value;
        break;
      case 'DTSTART':
        ev.dtStartRaw = value;
        ev.dtStartTzid = extractTzid(keyParts);
        ev.startIsDateOnly = keyParts.some((p) => p.toUpperCase() === 'VALUE=DATE');
        break;
      case 'DTEND':
        ev.dtEndRaw = value;
        ev.dtEndTzid = extractTzid(keyParts);
        break;
      case 'DURATION':
        ev.durationRaw = value;
        break;
      case 'SUMMARY':
        ev.summary = value;
        break;
      case 'LOCATION':
        ev.location = value;
        break;
      case 'RRULE':
        ev.rrule = value;
        break;
      case 'STATUS':
        ev.cancelled = value.trim().toUpperCase() === 'CANCELLED';
        break;
      case 'RECURRENCE-ID':
        ev.replacesDate = parseIcsDateOrDateTime(value, extractTzid(keyParts));
        break;
      case 'EXDATE':
        for (const token of value.split(',')) {
          const date = parseIcsDateOrDateTime(token, extractTzid(keyParts));
          if (date) ev.exdates.add(date);
        }
        break;
    }
  }
  return found;
}

/**
 * Pure TypeScript RFC 5545 (.ics / iCalendar) timetable parser (zero dependencies).
 * Extracts weekly and daily recurring events and dated one-off events as `BusyEvent[]`.
 * Leaves out cancelled events; a moved occurrence replaces its original date.
 * Automatically skips all-day events and classifies remote/online events vs campus lectures.
 */
export function parseIcsToBusyEvents(icsText: string, options: IcsParseOptions = {}): IcsParseResult {
  const rawEvents = readRawEvents(icsText);
  const events: BusyEvent[] = [];
  const seen = new Set<string>();
  let skippedAllDay = 0;

  // A moved or cancelled occurrence is its own VEVENT, before or after its series in the file.
  for (const moved of rawEvents) {
    if (!moved.replacesDate || !moved.uid) continue;
    for (const series of rawEvents) {
      if (series.uid === moved.uid && series.rrule && !series.replacesDate) series.exdates.add(moved.replacesDate);
    }
  }

  const pushEvent = (ev: BusyEvent) => {
    const key = `${ev.day}|${ev.start}|${ev.end}|${ev.title}`;
    if (seen.has(key)) return;
    seen.add(key);
    events.push(ev);
  };

  const addEvent = (raw: RawIcsEvent) => {
    const { dtStartRaw, dtStartTzid, startIsDateOnly, dtEndRaw, dtEndTzid, durationRaw, summary, location, rrule, exdates } = raw;
    if (!dtStartRaw || raw.cancelled) return;
    if (startIsDateOnly || !dtStartRaw.includes('T')) {
      skippedAllDay++;
      return;
    }
    const start = parseIcsDateTime(dtStartRaw, dtStartTzid);
    if (!start) {
      skippedAllDay++;
      return;
    }
    let end = dtEndRaw ? parseIcsDateTime(dtEndRaw, dtEndTzid) : null;
    if (!end && durationRaw) {
      const durationMs = parseIcsDurationMs(durationRaw);
      if (durationMs !== null) {
        end = formatDateTime(new Date(start.ms + durationMs));
      }
    }
    if (!end || end.ms <= start.ms) return;
    const endTime = end.date > start.date ? '23:59' : end.time;
    if (endTime <= start.time) return;

    const cleanTitle = unescapeIcsText(summary || 'Class').slice(0, 100) || 'Class';
    const cleanLoc = unescapeIcsText(location || '');
    const locKind = classifyLocation(cleanTitle, cleanLoc);
    const campusLabel =
      locKind === 'campus' && cleanLoc
        ? cleanLoc.split(/[-–,/|]/)[0].trim().slice(0, 40) || undefined
        : undefined;
    const campusField = campusLabel ? { campus: campusLabel } : {};

    const ruleDays = rrule ? parseRuleDays(rrule, start.isoWeekday) : null;
    if (ruleDays) {
      const isDaily = /(?:^|;)FREQ=DAILY(?:;|$)/i.test(rrule);
      const untilDate = parseRruleUntil(rrule);
      const interval = parsePositiveIntRruleParam(rrule, 'INTERVAL') ?? 1;
      const count = parsePositiveIntRruleParam(rrule, 'COUNT');
      if (isDaily || untilDate || exdates.size > 0 || interval > 1 || count !== null) {
        const iterStart =
          count === null && options.periodStart && options.periodStart > start.date
            ? options.periodStart
            : start.date;
        const upperCandidates = [untilDate, options.periodEnd].filter((d): d is string => Boolean(d));
        const fallbackSpanDays =
          count !== null
            ? Math.min(3650, Math.max(180, Math.ceil(count / ruleDays.length) * interval * 7 + 14))
            : 180;
        const endBound = upperCandidates.length
          ? upperCandidates.reduce((a, b) => (a < b ? a : b))
          : addDaysIso(start.date, fallbackSpanDays);
        const daySet = new Set(ruleDays);
        const startDay = dateToUtcDay(start.date);
        const startMondayMs = startDay
          ? startDay.getTime() - (utcIsoWeekday(startDay) - 1) * 86_400_000
          : 0;
        const cursor = dateToUtcDay(iterStart);
        const last = dateToUtcDay(endBound);
        let generated = 0;
        if (cursor && last) {
          while (cursor <= last) {
            const curDate = formatUtcDate(cursor);
            const cursorMondayMs = cursor.getTime() - (utcIsoWeekday(cursor) - 1) * 86_400_000;
            const weekIndex = Math.round((cursorMondayMs - startMondayMs) / (7 * 86_400_000));
            const step = isDaily && startDay ? Math.round((cursor.getTime() - startDay.getTime()) / 86_400_000) : weekIndex;
            if (step >= 0 && step % interval === 0 && daySet.has(utcIsoWeekday(cursor))) {
              generated++;
              const inPeriod =
                (!options.periodStart || curDate >= options.periodStart) &&
                (!options.periodEnd || curDate <= options.periodEnd);
              if (inPeriod && !exdates.has(curDate)) {
                pushEvent({
                  day: curDate,
                  start: start.time,
                  end: endTime,
                  title: cleanTitle,
                  location: locKind,
                  ...campusField,
                });
              }
              if (count !== null && generated >= count) break;
            }
            cursor.setUTCDate(cursor.getUTCDate() + 1);
          }
        }
        return;
      }

      for (const isoDay of ruleDays) {
        pushEvent({
          day: isoDay,
          start: start.time,
          end: endTime,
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
      end: endTime,
      title: cleanTitle,
      location: locKind,
      ...campusField,
    });
  };

  rawEvents.forEach(addEvent);

  events.sort((a, b) => {
    const dayCmp = String(a.day).localeCompare(String(b.day));
    if (dayCmp !== 0) return dayCmp;
    return a.start.localeCompare(b.start);
  });

  return { events, skippedAllDay };
}
