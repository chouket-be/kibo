# One app, no exam mode (30/12/2026)

Approved by Matteo on the clickable mock-up: "it suits me; I fear Profile is too much".

## Why

The desktop holds two applications (Kibo and the exam mode) with their own navigation, courses, plan and progress. The
exam mode hides almost everything behind one menu. The student gets one interface, one plan, one progress.

## Screens

- **Today**: the session to do, one "Start" button, the rest of the day, news (new files, a moved exam), cards due.
- **Planning**: move to tomorrow, remove, add a session; day review.
- **Courses**: list, add a course; a course page with exam date, chapters, documents, mock exam.
- **Review**: cards and mistakes.
- **Profile**, kept short: what the assistant knows about you (one sentence per line, "Correct", which also offers
  "Forget"); "My rhythm" folded (hours, session length, rest days, difficulty); "Settings" folded.
- **Session**: a step bar above the normal chapter (summary, exercises, cards, quiz); every step is free; leaving is one tap.
- **Chapter**: Understand, Practise, Notes.
- **Assistant**: "Ask" everywhere; hints only during an exercise, off during a mock exam.
- Without the engine (web), its functions do not appear.

Removed from the plan after the mock-up: settings for exercises per session and for hints.

## Approaches

1. One application: the engine stays, Kibo's screens use it. **Chosen.**
2. Kibo's look on the exam mode, two engines: faster, but two plans and two progresses remain.

## Lots

2 one base, 3 navigation and session, 4 exercises and mock exam, 5 courses and planning, 6 profile, 7 remove the old
screens. One pull request and one demo each; the old exam mode stays in the window menu until lot 7.

## Lot 2: one base

**Goal**: in the desktop app, the courses and results of the exam mode show in Kibo. Nothing else changes.

- The window keeps Kibo's address. Its server relays `/api/*` to the engine, started beside it when the exam mode was
  set up (`desktop/engine-proxy.cjs`). `/api/quit` is never relayed; a request of another page is refused.
- Progress goes **one way**, from the engine to Kibo: only entries of the engine's courses; never the day plans, day modes,
  pins or day reviews (they are kept per date and would replace Kibo's). Kibo never writes the engine's progress, so
  nothing can be erased there. The progress before the first import is copied aside. Both ways comes with lot 4.
- The engine stays the only source of its courses: they are added when shown, never saved in `workspace-bundle.json`, and
  cannot be edited here before lot 5.
- Corrected exercises (`attempts`) count in the level of a chapter.

**Known limit**: a student who only had the exam mode and later imports a term in Kibo starts a new progress key; the
engine's results come back by themselves, what was answered in Kibo stays under the old key. Lot 5.

**Tests**: `scripts/test-engine.ts`, `desktop/scripts/test-engine-proxy.cjs`, then an Electron walk on a copy of real data.
