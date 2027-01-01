# One setup, three screens (30/12/2026)

Approved by Matteo: "as few steps as possible, only the important ones; at the end the student starts directly; no
prompt to copy". Replaces the six screens of `2026-12-29-setup-design.md` for now, and merges the desktop wizard and the
exam-mode wizard into one, built on the latter.

1. **Ton assistant**: choose it; one click installs it and opens the sign-in.
2. **Tes cours**: the course site (courses, dates and documents are found and downloaded) or files dropped per course.
   Only the name and the exam date are asked; the rest sits behind "Détails".
3. **Tiwi prépare**: chapters are planned and written without review, the app opens with the first one ready.

Removed from the setup: welcome page, Drive (stays in "Connexions"), working hours (defaults), chapter review,
copy-paste prompts. A student without an exam opens Tiwi directly from screen 1.

Files: `sprint/server/api.ts` (`POST /api/start`), `sprint/src/wizard/`, `desktop/main.cjs`, `desktop/saved-setup.cjs`;
the old `desktop/wizard.*` goes.

Tests: `sprint/scripts/start.test.ts` (chain, one failing course, restart), `desktop:test`, Electron walk on Linux.
