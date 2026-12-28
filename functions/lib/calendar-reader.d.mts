export type CalendarRefusal = 'bad-link' | 'refused' | 'no-answer' | 'too-large' | 'not-calendar';
export type CalendarAnswer = { ok: true; text: string } | { ok: false; reason: CalendarRefusal };

export function cleanCalendarLink(raw: string): string | null;
export function readCalendar(
  raw: string,
  options?: {
    fetch?: typeof fetch;
    lookup?: (hostname: string) => Promise<string[]>;
    timeoutMs?: number;
    maxBytes?: number;
  }
): Promise<CalendarAnswer>;
