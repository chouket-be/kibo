# Subscribe to a calendar by link

Status: approved by Matteo on 28 December 2026. Builds on PR #14 (`.ics` parser fixes).

## Intent

A student's timetable changes during the term. Importing a file again each time is work they will
forget, and Kibo then plans study during a class. With a link, the timetable stays current by itself.

## Goals

- Add one or more calendar links (`https://`, or `webcal://` read as `https://`), each with a name.
- Refresh every link when the app opens, and on a "Refresh" button.
- Replace only the events of the refreshed link. Fixed events from a file, a form or an agent stay.
- When a link fails, keep its last events and show the date of the last update and the reason.
- Work in the desktop app, on a hosted site, and in `npm run dev`.

## Non-goals

- Writing to the calendar, signing in to Google or Microsoft, notifications.
- Syncing the links between devices: each device gets its own.
- Refreshing in the background while the app stays open.

## Must never happen

- A link in an export, in `workspace-bundle.json`, in progress sync, in a log or in an error message.
  Such a link often opens the whole calendar without a password.
- A failed refresh that empties the timetable.
- A refresh that overwrites an agent's work.

## Approaches

1. **The page reads the link itself.** No server part, but most calendars refuse it (no CORS) and
   the site's CSP blocks it.
2. **A public relay.** Works everywhere, but a third party would see the student's calendar.
3. **Kibo reads the link (chosen by Matteo).** The desktop app reads it; on a hosted site, a small
   function does, for signed-in users only. The reading rules live in one
   file, copied into the desktop app when it is built.

## Design

### Where things live

Links and their last events are stored in the browser storage of the device, apart from the catalog.
They are merged with `personalSchedule.busyEvents` only when the plan is computed. The workspace file
is therefore never written by a refresh, and cannot conflict with an agent.
Consequence: an agent does not see these events, and an exported catalog does not contain them.

A student without a personal timetable gets the defaults that the file import already uses.

### Reading a link

One request format, `POST` with the link in the body so that it never lands in a URL log:

- Desktop: a new `atelier:read-calendar` message, accepted from the app window only.
- Hosted: `functions/api/calendar.ts`, with the same Cloudflare Access and same-origin checks as
  `sync.ts`. It stores nothing.
- Development: the Vite server answers the same path.

Rules common to all three: `https` only, no local or private address, at most 5 redirects with each
one checked again, 10 seconds, 5 MB, and an answer that starts with `BEGIN:VCALENDAR`. No cookie or
identity is sent along. The page gets either the text or a short error code, never the remote page.

### Screen (Import, step 2)

    Calendar links
    [ https://…                         ] [ Name ]  [ Add ]
    Classes   42 events   updated today at 09:12        [Refresh] [Remove]
    Sport     not updated since 26 Dec: no answer       [Refresh] [Remove]

- The link is hidden once added.
- If fixed events already exist when the first link is added, the app asks whether to keep or replace
  them, so that a timetable imported from a file earlier does not appear twice.
- Without a way to read links (static host without the function), the field explains it and the file
  import remains.
- French and English texts.

## Files

- New: `src/utils/calendarLinks.ts` (storage, merge), `functions/api/calendar.ts`, `functions/lib/calendar-reader.mjs`
  (reading rules), `src/store/useCalendarLinks.ts`, `src/components/CalendarLinks.tsx`, `scripts/test-calendar.ts`.
- Changed: `desktop/main.cjs`, `desktop/preload-app.cjs`, `vite.config.ts`, `src/store/courseStore.tsx`,
  `src/views/ImportView.tsx`, `src/i18n/{fr,en}.ts`, `README.md`, `LOCAL-GUIDE.md`, `skills/kibo/SKILL.md`.

## Tests

- Reading rules: `webcal`, refused schemes and private addresses, redirect to a private address, too
  large, too slow, not a calendar.
- Merge: two links, refresh of one, removal, failure keeps the old events, period change.
- Privacy: no link in the export, the workspace file or the synced state.
- In the running app, against a local test calendar, then with a real link given by Matteo.

## Left to the builder

Storage format, error wording, exact layout within the existing screen.
