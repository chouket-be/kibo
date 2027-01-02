# Updating courses

Goal: a student updates one course or all of them, and new documents of the course pages arrive at launch.

- Update one course: its page is looked at again, then all its written chapters are written again.
- Update all: same for the pages, then only the chapters made by an older `GENERATOR_VERSION` (`sprint/server/prepare.ts`).
- Launch: Moodle course pages already downloaded from are read with the same Chrome and profile, headless.
  Only documents never seen are taken, no agent classifies links. New ones follow the watched-folder path (20 % reserve).
  On by default; `webCheck: false` (Profile > Settings) turns it off on that computer only.
- Sign-in: Tiwi stores no password. The student stays signed in only if the site keeps a lasting cookie ("stay signed in").

Limits: a file replaced at the same address is not noticed; sites other than Moodle are not checked at launch;
courses imported by hand are not covered.

Tests: `sprint/scripts/crawl.test.ts`, `sprint/scripts/retry.test.ts`.

Demo before merge: a real school site, signed in with "stay signed in", app closed then opened again.
