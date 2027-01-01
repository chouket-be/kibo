import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CalendarAnswer } from '../../functions/lib/calendar-reader.mjs';
import { cleanCalendarLink } from '../../functions/lib/calendar-reader.mjs';
import type { TermPeriodConfig } from '../term.config';
import { applyAnswer, calendarName, parseCalendarLinks, type CalendarFailure, type CalendarLink, type CalendarResult } from '../utils/calendarLinks';

import { CALENDAR_LINKS_KEY as LS_KEY } from './storageText';

export interface CalendarLinksValue {
  links: CalendarLink[];
  /** Links being read now. */
  busy: ReadonlySet<string>;
  /** Reads the link first: one that cannot be read is not kept. Returns the reason, or null when added. */
  add: (link: { url: string; name: string; commuteMin: number }) => Promise<CalendarFailure | null>;
  refresh: (id: string) => Promise<void>;
  remove: (id: string) => void;
  /** False where nothing can read a link: neither the desktop app nor a server function. */
  canRead: () => Promise<boolean>;
}

function load(): CalendarLink[] {
  try {
    return parseCalendarLinks(localStorage.getItem(LS_KEY));
  } catch {
    return [];
  }
}

async function ask(url: string): Promise<CalendarResult> {
  try {
    const bridge = window.atelierInstaller?.readCalendar;
    if (bridge) return await bridge(url);
    const res = await fetch('./api/calendar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    // Without the function, static hosts answer with an error or with index.html; a function that is not set up
    // refuses. Any other error may pass.
    if ([401, 403, 404, 405, 501].includes(res.status)) return { ok: false, reason: 'unavailable' };
    if (!res.ok) return { ok: false, reason: 'no-answer' };
    if (!res.headers.get('content-type')?.includes('json')) return { ok: false, reason: 'unavailable' };
    return (await res.json()) as CalendarAnswer;
  } catch {
    return { ok: false, reason: 'no-answer' };
  }
}

/** Whether a link can be read here. `before` stands until the answer is known. */
export function useLinkReader(canRead: CalendarLinksValue['canRead'], before: boolean): boolean {
  const [readable, setReadable] = useState(before);
  useEffect(() => void canRead().then(setReadable), [canRead]);
  return readable;
}

/** Calendars followed on this device, read again when the app opens and when the study period changes. */
export function useCalendarLinks(period: TermPeriodConfig, ready: boolean): CalendarLinksValue {
  const [links, setLinks] = useState(load);
  const linksRef = useRef(links);
  const periodRef = useRef(period);
  periodRef.current = period;
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  /** Starts from the newest list: a link removed during a reading does not come back. */
  const update = useCallback((make: (current: CalendarLink[]) => CalendarLink[]) => {
    const next = make(linksRef.current);
    linksRef.current = next;
    setLinks(next);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the links stay until the page closes.
    }
  }, []);

  const refresh = useCallback(
    async (id: string) => {
      const link = linksRef.current.find((l) => l.id === id);
      if (!link) return;
      setBusy((now) => new Set(now).add(id));
      const answer = await ask(link.url);
      update((current) => current.map((l) => (l.id === id && l.url === link.url ? applyAnswer(l, answer, periodRef.current, Date.now()) : l)));
      setBusy((now) => new Set([...now].filter((other) => other !== id)));
    },
    [update]
  );

  const add = useCallback<CalendarLinksValue['add']>(
    async ({ url: raw, name, commuteMin }) => {
      const url = cleanCalendarLink(raw);
      if (!url) return 'bad-link';
      const answer = await ask(url);
      if (!answer.ok) return answer.reason;
      update((current) => {
        const known = current.find((l) => l.url === url);
        const link: CalendarLink = applyAnswer(
          {
            id: known?.id ?? crypto.randomUUID(),
            name: name.trim() || known?.name || calendarName(answer.text) || new URL(url).hostname,
            url,
            commuteMin,
            events: [],
            updatedAt: null,
            failure: null,
          },
          answer,
          periodRef.current,
          Date.now()
        );
        return known ? current.map((l) => (l === known ? link : l)) : [...current, link];
      });
      return null;
    },
    [update]
  );

  const remove = useCallback((id: string) => update((current) => current.filter((l) => l.id !== id)), [update]);

  useEffect(() => {
    if (ready) for (const { id } of linksRef.current) void refresh(id);
  }, [ready, period.start, period.end, refresh]);

  // No address at all: a reader answers « bad link », a host without one says it cannot read.
  const canRead = useCallback(async () => {
    const answer = await ask('');
    return answer.ok || answer.reason !== 'unavailable';
  }, []);

  // Another tab changed the list.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== LS_KEY) return;
      linksRef.current = load();
      setLinks(linksRef.current);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return useMemo(() => ({ links, busy, add, refresh, remove, canRead }), [links, busy, add, refresh, remove, canRead]);
}
