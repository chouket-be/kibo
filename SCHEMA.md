# Study Atelier — Authoring Schema

Contract for AI agents and humans adding or updating courses in this template.

## 1. Global configuration (`src/term.config.ts`)

| Field | Purpose | Stability |
| --- | --- | --- |
| `appName` | Brand label in the sidebar header | Safe to change |
| `termBadge` | Compact pill next to the brand name | Safe to change |
| `sessionTitle` | Study Hub main heading | Safe to change |
| `sessionSubtitle` | Study Hub lead line | Safe to change |
| `storageKey` | `localStorage` key for student progress | **NEVER change mid-term** |
| `period.start` / `end` | Inclusive `YYYY-MM-DD` schedule window | Safe to extend |
| `chapterWeights` | Optional relative exam weight (`courseId -> chapterId -> number`, default `1.0`) | Safe to tune |

## 2. Course registration (`src/data/index.ts` & `src/data/<courseId>/meta.ts`)

- Register every course in `COURSES` ordered chronologically by `exam.dateIso`.
- Each `CourseMeta` declares:
  - `id`: lowercase slug (e.g. `'cs101'`). **Stable forever.**
  - `code`, `title`, `shortTitle`, `professor`, `colorVar`, `softColorVar`
    - Reuse palette pairs in `src/styles/tokens.css`: `--course-2241`, `--course-2145`, `--course-2142` (or define new ones there).
  - `exam`: `dateIso` (ISO with timezone offset), `dateLabel`, `timeLabel` (`HH:MM – HH:MM`), `durationLabel`, `format` (`'Written' | 'Oral'`), `room`, `conditions`, `weightSummary`, optional `examDay: { timeStart, timeEnd, formatSummary }`.
  - `professorAdviceMarkdown`: Markdown summary of syllabus, grading, and exam format rules.
  - `formulaSheetMarkdown` (optional): Markdown + LaTeX cheat sheet opened with `F`.
  - `plannedChapters`: full syllabus list (`ch00`, `ch01`, ...). Chapters not yet in `chapters` appear as **queued** without breaking validation.
  - `chapters`: array of authored `Chapter` objects imported from `./chapters/chNN`.

## 3. Chapter contract (`src/data/<courseId>/chapters/chNN.ts`)

Export `chNN: Chapter` with:
- `id`: `'ch00'`, `'ch01'`, ... matching `plannedChapters`. **Stable forever.**
- `courseId`: matches parent `CourseMeta.id`.
- `num`: integer matching order.
- `title`, `sources` (exact filenames/page ranges), `summary`, optional `estimatedMinutes`, optional `weight`.
- `sections`: `{ id, title, markdown, keyPoints? }[]`
  - Supports GFM Markdown, inline `$...$`, display `$$...$$`, and `:::callout info|tip|warn|exam ... :::`.
  - Balance all `$` and `$$` delimiters outside code blocks (`npm run validate` enforces this).
- `glossary`: `{ id, term, def }[]`
- `flashcards`: `{ id, q, a, tag? }[]`
- `quiz`: union of:
  - `{ id, type: 'mcq', q, options, answer: number | number[], explain }` (0-based indices)
  - `{ id, type: 'tf', q, answer: boolean, explain }`
  - `{ id, type: 'short', q, answer: string, explain }`
- `exercises`: `{ id, title, source, difficulty: 'easy'|'medium'|'hard', statement, hints, solution }[]`
- `simulatorIds?`: optional IDs registered in `src/simulators/registry.tsx`.

## 4. Progress-preservation invariant (mid-term updates)

Progress keys in `localStorage` and Cloudflare KV embed IDs directly:
- Read sections: `${courseId}:${chapterId}:${sectionId}`
- Quiz results: `${courseId}:${chapterId}:${questionId}`
- Exercises: `${courseId}:${chapterId}:${exerciseId}`
- SM-2 flashcards: `${courseId}:${chapterId}:${cardId}`

When adding lectures/TDs/labs during the semester:
- **DO** add new `chNN.ts` files and append new items with fresh unique IDs.
- **DO** fix typos or enrich explanations while keeping the same IDs.
- **DO NOT** rename `storageKey`, `courseId`, `chapter.id`, or existing item IDs.
- **DO NOT** renumber existing chapters unless you intentionally accept resetting their progress keys.

## 5. Optional extensions

- **Interactive simulators**: add React components under `src/simulators/<courseId>/` (reusing `src/simulators/kit.tsx`) and register them in `src/simulators/registry.tsx`.
- **Inline SVG figures**: add `Figure[]` modules under `src/figures/<courseId>.ts` and register them in `src/figures/index.ts`.
- **Notebook / HTML labs**: add metadata to `src/data/labs.ts` and static files under `public/labs/` (or external HTML sims under `public/cnp3/`).

## 6. Validation gate

Every edit must pass:

```bash
npm run validate
npm run build
```

`scripts/validate.ts` checks: math delimiter balance, unique IDs, MCQ answer bounds, figure anchors, simulator/lab references, exam-date bounds, and schedule coverage for all authored chapters.
