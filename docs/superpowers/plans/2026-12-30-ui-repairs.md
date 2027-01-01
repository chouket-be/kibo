# UI repairs (lot 1 of the 2026-12-30 review)

**Goal:** nothing offered that cannot work on the public web version, and no broken layout.

| Problem | Fix | Files |
|---|---|---|
| Settings menu: stacked icons, visible file field | A real `[hidden]` rule; menu entries stay rows | `src/styles/base.css`, `src/styles/tiwi-app.css` |
| Syllabus rows thrown apart | The entry stays a row inside the course list | `src/styles/tiwi-courses.css` |
| Date and time fields overlap on a phone | The fields may shrink | `src/styles/tiwi-courses.css` |
| Day ribbon cut with no sign | Fade on the side that holds more days | `src/views/ScheduleView.tsx`, `src/styles/tiwi-planning.css` |
| Calendar by link offered where nothing can read it | Ask once; without a reader, a sentence instead of the form | `src/store/useCalendarLinks.ts`, `src/components/CalendarLinks.tsx` |
| « Local only » is a button with nothing behind | Plain text where the host has no sync | `src/store/useCloudSync.ts`, `src/store/useStudyStore.tsx`, `src/components/Sidebar.tsx` |
| Desktop setup: a sentence broken in three | The note is a paragraph | `desktop/wizard.css` |

**Tests:** a browser check on the built app served as a static host (no server function), at 390 and 1280 px, failing
before and passing after; then `npm run validate`, `npm run build`, `npm run desktop:test`.

**Demo before merge.** Merging puts the site online.
