# Calendar Subscription Implementation Plan

> **For agentic workers:** executed in one session with superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep a student's timetable current from one or more calendar links.

**Architecture:** One plain JavaScript reader holds the reading rules; the hosted function and the Vite server import it, and `stage-template.mjs` copies it into the desktop app. The page stores links and their last events in `localStorage`, apart from the catalog, and merges them only into the configuration given to the planner.

**Tech Stack:** TypeScript, React 19, Cloudflare Pages Functions, Electron, `tsx` test scripts. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-28-ics-subscription-design.md`

**Change from the spec:** one shared reader instead of the same rules written twice, so no `desktop/calendar.cjs`.

## Global Constraints

- `https` only (`webcal://` read as `https://`), no local or private address, at most 5 redirects each checked again, 10 seconds, 5 MB, answer starts with `BEGIN:VCALENDAR`.
- A link never appears in an export, `workspace-bundle.json`, progress sync, a log or an error message.
- A failed refresh never empties the timetable.
- Texts in French and English, with the same keys.

## Review Focus

- A link pasted with spaces or as `webcal://`: accepted (Task 1).
- A link that now answers with a sign-in page: refused, old events stay (Tasks 1 and 2).
- The study period changes: events are read again for the new period (Task 3, checked in the app).
- A link removed while it is being refreshed: it does not come back (Task 3, checked in the app).
- Damaged browser storage: treated as no link, the app still opens (Task 2).

### Task 1: Read a link safely

**Files:** create `functions/lib/calendar-reader.mjs`, `functions/lib/calendar-reader.d.mts`, `functions/api/calendar.ts`, `scripts/test-calendar.ts`; modify `functions/api/sync.ts` (export helpers), `vite.config.ts`, `desktop/main.cjs`, `desktop/preload-app.cjs`, `desktop/package.json`, `desktop/scripts/stage-template.mjs`, `package.json`.

**Produces:**
- `cleanCalendarLink(raw: string): string | null`
- `readCalendar(raw: string, options?: { fetch?; lookup?; timeoutMs?; maxBytes? }): Promise<CalendarAnswer>`
- `CalendarAnswer = { ok: true; text: string } | { ok: false; reason: 'bad-link' | 'refused' | 'no-answer' | 'too-large' | 'not-calendar' }`
- `POST /api/calendar` with `{ url }` answers a `CalendarAnswer`; `atelierInstaller.readCalendar(url)` does the same.

- [ ] Failing tests: accepted and refused links, private addresses (literal, by name lookup, by redirect), too many redirects, 401/403/404 as `refused`, timeout, size, sign-in page, hosted function without sign-in or from another origin.
- [ ] Reader, function, Vite route, desktop message; tests pass; commit.

### Task 2: Store links and merge their events

**Files:** create `src/utils/calendarLinks.ts`, `src/utils/personalSchedule.ts`; modify `src/store/courseStore.tsx`; test in `scripts/test-calendar.ts`.

**Produces:**
- `CalendarLink = { id; name; url; commuteMin; events: BusyEvent[]; updatedAt: number | null; failure: CalendarFailure | null }`
- `parseCalendarLinks(raw: string | null): CalendarLink[]`
- `applyAnswer(link, answer, period, now): CalendarLink`
- `withCalendars(term, links, lang): TermConfig`
- `personalScheduleFor(term, lang, events, commuteMin?): PersonalScheduleConfig`, taken out of the file import.

- [ ] Failing tests: two links merged with fixed events, identical event kept once, refresh of one link, removal, failure keeps events, defaults without a timetable, damaged storage, no link in `serializeCatalog`.
- [ ] Implementation; tests pass; commit.

### Task 3: Refresh and screen

**Files:** create `src/store/useCalendarLinks.ts`, `src/components/CalendarLinks.tsx`; modify `src/store/courseStore.tsx`, `src/store/usePlan.ts`, `src/views/ScheduleView.tsx`, `src/views/ImportView.tsx`, `src/views/EmptyHub.tsx`, `src/components/ConfirmDialog.tsx`, `src/i18n/{fr,en}.ts`, `README.md`, `LOCAL-GUIDE.md`, `skills/kibo/SKILL.md`.

**Produces:** `useCourseCatalog()` gains `planTerm: TermConfig` (used by the planner and the schedule page) and `calendars: { links, busy, add, refresh, remove }`. `termConfig` stays free of calendar events.

- [ ] Hook: refresh on opening and when the study period changes; an answer applies only to a link that still exists.
- [ ] Screen, "keep or replace" question on the first link, texts, documentation.
- [ ] All checks, then the running app against a local test calendar; commit.
