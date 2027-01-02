# Tiwi — Authoring & Import Schema

Contract for coding agents, chat workflows, and humans authoring or updating courses in **Tiwi**.

## 1. Global configuration (`src/term.config.ts`)

| Field | Purpose | Stability |
| --- | --- | --- |
| `appName` | Brand label in the sidebar header | Safe to change |
| `termBadge` | Compact pill next to the brand name | Safe to change |
| `sessionTitle` | Study Hub main heading | Safe to change |
| `sessionSubtitle` | Study Hub lead line | Safe to change |
| `storageKey` | `localStorage` key for student progress | **NEVER change mid-term** |
| `period` | `{ start, end, label }` — inclusive `YYYY-MM-DD` schedule window | Safe to extend |
| `schedulePreset?` | `'blocus' \| 'early' \| 'semester'` daily rhythm preset | Safe to change |
| `personalSchedule?` | `PersonalScheduleConfig` (overrides `schedulePreset` when present) | Safe to update |
| `chapterWeights?` | Optional relative exam weight (`courseId -> chapterId -> number`, default `1.0`) | Safe to tune |

### `PersonalScheduleConfig` & `BusyEvent`

```ts
interface BusyEvent {
  day: number | string; // ISO weekday (1=Mon..7=Sun) or exact YYYY-MM-DD
  start: string;        // HH:MM (24h)
  end: string;          // HH:MM (start < end)
  title: string;
  location?: 'campus' | 'home' | 'other';
  campus?: string;      // e.g. "ULB Solbosch", "ULB Erasme", "UCL LLN"
}

interface PersonalScheduleConfig {
  commuteMin: number;                         // 0..240 default fallback one-way commute (min)
  commuteByCampus?: Record<string, number>;   // 0..240 per-campus one-way commute
  campusTransfers?: Record<string, number>;   // 0..240 "CampusA->CampusB" (symmetric)
  transitionMin?: number;                     // 0..30 breathing buffer (default 10)
  dayStart: string;                           // HH:MM
  dayEnd: string;                             // HH:MM (> dayStart)
  meals?: { start: string; end: string; title: string }[];
  blockMin?: number;                          // 30..180 (default 90)
  breakMin?: number;                          // 0..60 (default 15)
  maxDailyStudyMin?: number;                  // 30..900
  bestMoment?: 'morning' | 'afternoon' | 'evening'; // filled first when maxDailyStudyMin leaves a choice
  restWeekdays?: number[];                    // ISO weekdays 1..7
  busyEvents: BusyEvent[];
}
```

## 2. Course registration (`src/data/index.ts` & `src/data/<courseId>/meta.ts`)

- Register every course in `COURSES` ordered chronologically by `exam.dateIso` (`'TBA'` allowed and sorted last).
- Each `CourseMeta` declares:
  - `id`: lowercase slug matching `/^[a-z0-9][a-z0-9-]*$/` (e.g. `'cs101'`). **Stable forever.**
  - `code`, `title`, `shortTitle`, `professor`, `colorVar`, `softColorVar`
    - Reuse palette pairs in `src/styles/tokens.css`: `--course-1`..`--course-6` (and matching `-soft` tokens).
  - `exam`: `dateIso` (ISO timestamp with timezone offset **or** `'TBA'`), `dateLabel`, `timeLabel` (`HH:MM – HH:MM` or `'TBA'`), `durationLabel`, `format` (`'Written' | 'Oral'`), `room`, `conditions`, `weightSummary`, optional `examDay: { timeStart, timeEnd, formatSummary }`.
  - `professorAdviceMarkdown`: Markdown summary of syllabus, grading, and exam format rules.
  - `formulaSheetMarkdown?`: optional Markdown + LaTeX cheat sheet opened with `F`.
  - `plannedChapters`: `{ id, num, title, sourceLabel, description, selfStudy? }[]`. Chapters not yet in `chapters` appear as **queued** without breaking validation. `selfStudy: true` marks a chapter the student added in the app: it is scheduled without content and rated in the daily check-in. Keep the mark and the `id`; when you author the chapter, reuse that `id` so its history stays.
  - `chapters`: array of authored `Chapter` objects imported from `./chapters/chNN`.

## 3. Chapter contract (`src/data/<courseId>/chapters/chNN.ts`)

Export `chNN: Chapter` with:
- `id`: `'ch00'`, `'ch01'`, ... matching `plannedChapters`. **Stable forever.**
- `courseId`: matches parent `CourseMeta.id`.
- `num`: integer matching order.
- `title`, `sources` (exact filenames/page ranges), `summary`, optional `estimatedMinutes`, optional `weight`.
- `ofEngine: true` (on a course) holds only what the student typed into a course of the desktop engine: Tiwi shows it over that course, under the same `id`. Agents keep it as it is.
- `handWritten: true` marks a chapter the student typed in Tiwi. Agents never set it, and ask before replacing such a chapter: the student can no longer edit it in the app afterwards.
- `sections` contain the full syllabus, not just revision notes. `sources` may include an optional stable HTTPS link as `[Lecture 1, pp. 1–8](https://example.edu/lecture.pdf#page=1)` or a bare HTTPS URL. Other entries are plain citations. Never include credentials or temporary signed URLs: citations travel with the exported course.
- Keep explanations and solutions self-contained. Slide directions such as “see slide 8” are rejected. Keep citations in `sources` or exercise `source`. Include the actual formulas and illustrate them with a captioned local figure or Markdown image with descriptive alt text.
- `sections`: `{ id, title, markdown, keyPoints?, questionIds?, simulatorIds?, exerciseIds? }[]`
  - `questionIds`, `exerciseIds` and `simulatorIds` link a section to items of the same chapter (`quiz`, `exercises`, the chapter's `simulatorIds`), shown in the listed order. IDs are unique within a list; unknown IDs are rejected at import and by `npm run validate`.
  - Without `questionIds`, quiz questions not listed by any section are matched to such sections automatically. `[]` shows no questions.
  - Supports GFM Markdown, inline `$...$`, display `$$...$$`, and these **exact 10 callout tags**:
    `:::def`, `:::theorem`, `:::algo`, `:::example`, `:::intuition`, `:::warn`, `:::exam`, `:::code`, `:::note`, `:::tip`
    *(closed by `:::`; optional title on the opening line, e.g. `:::tip Exam shortcut`).*
  - Balance all `$` and `$$` delimiters outside code blocks (`npm run validate` enforces this).
- `glossary`: `{ id, term, def }[]`
- `flashcards`: `{ id, q, a, tag? }[]`
- `quiz`: union of:
  - `{ id, type: 'mcq', q, options, answer: number | number[], explain }` (`options.length >= 2`, 0-based indices)
  - `{ id, type: 'tf', q, answer: boolean, explain }`
  - `{ id, type: 'short', q, answer: string, explain }`
- `exercises`: `{ id, title, source, difficulty: 'easy'|'medium'|'hard', statement, hints, solution }[]`
- `simulatorIds?`: unique IDs registered in `src/simulators/registry.tsx`, e.g. `["retention-curve"]`. Imports select installed activities, never executable code. Keep a worked example in the section and link to `#/course/<courseId>/<chapterId>/sims`.

## 4. Runtime JSON import bundles (`src/utils/importValidation.ts`)

`#/import` accepts raw JSON (Markdown code fences stripped automatically) matching one of three discriminated kinds:
- **`term-bundle`**: `{ kind: 'term-bundle', term?, courses: CourseMeta[] }`
- **`chapter-bundle`**: `{ kind: 'chapter-bundle', courseId, chapter: Chapter }`
- **`schedule-bundle`**: `{ kind: 'schedule-bundle', personalSchedule: PersonalScheduleConfig }`

Validation rejects forbidden keys (`__proto__`, `constructor`, `prototype`), enforces nesting depth and numeric/time bounds (`commuteMin`/`commuteByCampus`/`campusTransfers` `0..240`, `transitionMin` `0..30`, `blockMin` `30..180`, `breakMin` `0..60`, `maxDailyStudyMin` `30..900`, `restWeekdays` `1..7`, `location` enum, `mcq` >= 2 options, course ID regex), and checks section math delimiter balance.

## 5. Progress-preservation invariant (mid-term updates)

Progress keys in `localStorage` and Cloudflare KV embed IDs directly:
- Read sections: `${courseId}:${chapterId}:${sectionId}`
- Quiz results: `${courseId}:${chapterId}:${questionId}`
- Exercises & grades: `${courseId}:${chapterId}:${exerciseId}` (`exerciseGrades`)
- SM-2 flashcards: `${courseId}:${chapterId}:${cardId}`
- User annotations & planner state: `highlights`, `chapterNotes`, `activity`, `dayPlans`, `pins`, `dayModes`, `dayFeedbacks`

When adding lectures/TDs/labs during the semester:
- **DO** add new `chNN.ts` files and append new items with fresh unique IDs.
- **DO** fix typos or enrich explanations while keeping the same IDs.
- **DO NOT** rename `storageKey`, `courseId`, `chapter.id`, or existing item IDs.
- **DO NOT** renumber existing chapters unless you intentionally accept resetting their progress keys.

## 6. Optional extensions

- **Interactive simulators**: add React components under `src/simulators/<courseId>/` (reusing `src/simulators/kit.tsx`) and register them in `src/simulators/registry.tsx`.
- **Inline SVG figures**: add `Figure[]` modules under `src/figures/<courseId>.ts` and register them in `src/figures/index.ts`.
- **Notebook / HTML labs**: add metadata to `src/data/labs.ts` and static files under `public/labs/`.
- **Offline assets**: put local illustrations in `public/figures/` and keep each notebook or sandboxed HTML activity's dependencies under `public/labs/` or `public/cnp3/`. The build precaches these directories and public images. Use relative URLs, never remote dependencies. Prefer self-contained HTML: sandboxed frames may not be controlled by the app's service worker. Verify each activity after disconnecting; downloading a notebook does not provide a local kernel.

## 7. Validation gate

Every edit must pass:

```bash
npm run validate
npm run build
```

- `npm run typecheck` checks both `tsconfig.json` and `tsconfig.functions.json`.
- `scripts/validate.ts` checks math delimiter balance, unique IDs, MCQ answer bounds, figure anchors, simulator/lab references, exam-date bounds, and schedule coverage for all authored chapters.
- `npm test` runs `test-planner.ts`, `test-sync.ts`, `test-import.ts`, and `test-stress.ts`.
