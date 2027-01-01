# Student follow-up: lasting memory, review priority, difficulty (31/12/2026)

Approved by Matteo on 31/12/2026.

## Why

Plans and content must fit the student better and better, over all their study years. Today Tiwi keeps only the last
result of each item, per session, measures no time, and the assistant does not see most of what is done in the app.

## Approaches

1. **Event journal + learner card derived from it. Chosen.** Can be computed again when a formula changes.
2. Learner card only: lighter, history lost.
3. Readable note files: transparent, weak on the web and for computing. Possible later as an export of the card.

## Design

- **Journal** (`src/store/journal.ts`): append only, IndexedDB. One line: date, `course:chapter`, item, kind, result 0..1,
  seconds, difficulty. Time runs from display to answer, window visible only, capped (question 10 min, exercise 45 min).
- **Learner card** (`src/store/learner.ts`, key `tiwi:learner:v1`, outside the session): totals per
  `device|course|month` (answers, first-try successes, real and expected time, mistake types). A device only writes its
  own lines. In the backup file, shown in plain sentences in Profile, can be erased.
- **Difficulty** per course: easy / normal / hard, computed (first-try success, share of `hard` exercises), the student's
  own choice wins. **Pace** per course: real / expected time, 0.7 to 1.6, after 20 timed answers.
- `chapterMinutes` x pace x difficulty (0.85 / 1 / 1.25). Today shows the expected length of the session. The course
  difficulty replaces the global exercise setting when it is "auto". Without history or choice every factor is 1: plans
  do not move.
- **Review first** (`src/utils/priority.ts`): exam weight x gap to 80 on exam day x closeness of the exam, raised by
  recurring errors and difficulty; past exams left out. Five chapters at the top of Review, the full list in Planning.
- **Adapted content**: the app sends what it knows about the student with each request to the assistant. The window still
  never writes the engine's progress.

## Lots

One pull request and one demo each; mock-up first for 2, 3 and 4.

1. Audio and summary receive the app's results.
2. Review first.
3. Journal, card, measured time.
4. Difficulty and session length.
