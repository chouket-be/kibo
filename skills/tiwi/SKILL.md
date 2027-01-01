---
name: tiwi
description: Create, update incrementally across a semester, and deploy Tiwi — Chouket's open-core multi-course interactive exam study desk with adaptive multi-campus scheduling, SM-2 flashcards, mock exams, error notebook, simulators, .ics timetable import, and optional Cloudflare Pages + KV cross-device sync. Includes optional student-assisted Moodle/LMS capture to gather slides, TDs, labs, and exam details. Use when setting up a multi-course study workspace for a term/exam session, updating it with new weekly lectures, exporting a course synthesis pack, or deploying it to Cloudflare Pages. (For a single-course offline no-build HTML book, use study-book instead.)
---

# tiwi – Open-core student study desk & semester tracker

Builds and maintains a **Tiwi** workspace (`chouket-be/tiwi`, Apache-2.0 open-core core).

Unlike a single-course offline HTML book, Tiwi provides:
- Multiple courses ordered by exam date (supports `'TBA'` exam dates) with a shared adaptive daily schedule (`blocus` / `early` / `semester` presets, light/rest days, recovery mode, pinned sessions).
- **Multi-campus commute-aware scheduling**: direct `.ics` calendar import (`#/import`) or agent-scanned timetables supporting `commuteByCampus`, symmetric `campusTransfers`, zero commute across long same-campus gaps, and mandatory `transitionMin` breathing buffers (default 10 min).
- Per-chapter tabs: Study (Markdown + LaTeX + 10 callout types + inline SVG figures + highlights), Flashcards (SM-2), Quiz (MCQ / TF / short), Exercises (hints + solutions), Simulators, Labs, Glossary, Notes.
- Cross-course Daily Review, Error Notebook, Mock Exam generator, Formula Drawer (`F`), Command Palette (`⌘K`).
- Zero-build live `workspace-bundle.json` serving in the Desktop app (macOS `arm64`/`x64`, Windows, Linux), plus installable offline PWA support.
- Optional Cloudflare Pages deployment with `STUDY_SYNC` KV cross-device sync behind Cloudflare Access.
- Safe **incremental updates** as new lectures, TDs, and labs are published during the term.

## Choose the workflow

- **Init** — New term or new study workspace → go to *Workflow 1*.
- **Update** — Add newly published lectures/TDs/labs, import a revised `.ics` timetable, or revise exam dates mid-term → go to *Workflow 2*.
- **Synthesis** — Export a single-file personalized course synthesis pack (`<course>-synthesis-pack-YYYY-MM-DD.md` containing progress, open errors, notes, highlights + course digest) via **Course → AI Synthesis Pack (.md)** or **Import / AI**. *(Note: most web chats cap attachments at 10 files per prompt — recommend a dedicated desktop/mobile agent app.)*
- **Deploy** — Preview locally or publish/redeploy to Cloudflare Pages → go to *Workflow 3*.

---

## Workflow 1 — Initialize a new term (`init`)

### Step 1: Collect sources (always offer Moodle assisted capture!)

Ask the student which source collection mode they prefer (keep questions short):
1. **Local course folders** — student already has PDFs, PPTX, TDs, notebooks, or notes on disk.
2. **Moodle / LMS assisted capture** — offer either the Desktop app's built-in **Capture from Moodle / LMS** window (produces `COURSE-INDEX.md` and `PREPARED-FOR-AI.md` in an ephemeral memory-only session) or browser-assisted capture into `<workspace>/<courseId>/`.
   - **Strict auth rule:** Open the Moodle URL in a visible window and ask the student to sign in manually (including SSO / MFA / CAPTCHA). **NEVER** read, request, store, or bypass credentials, MFA, or anti-bot/CAPTCHA gates.
   - Once the student confirms they are logged in:
     - List enrolled courses for the current term.
     - For each selected course, gather exam dates, times, rooms, grading weights, professor advice, and forum announcements into `<workspace>/<courseId>/prof-advice.md`.
     - Download available lecture slides, TDs, exercise sheets, labs, readings, and past exams into `<workspace>/<courseId>/{lectures,tds,labs,readings,exams}/`.
     - Record anything unavailable or gated (e.g., external SharePoint/GitLab links) in `<workspace>/<courseId>/SOURCES.md` so the student can provide it later.

### Step 2: Gather missing configuration & scan personal timetable (one prompt at most)

Ask only what cannot be inferred from the syllabus/Moodle:
- App name & term badge (e.g., `Tiwi`, `Jun ’27`), output language.
- Study period `start` / `end` dates (`YYYY-MM-DD`) and rhythm preset (`blocus`, `early`, or `semester`).
- Exam details not found on Moodle (date, start/end time, room, written/oral, closed/open book; use `'TBA'` if unannounced).
- **Personal timetable (optional):** Prefer dropping an `.ics` export (ADE, Moodle, Google Calendar, Outlook) straight into `#/import`. Otherwise ask for a PDF/screenshot/text timetable plus 6 quick preferences:
  1. Campuses attended & one-way commute time (min) per campus (`commuteByCampus`, with default `commuteMin` fallback).
  2. Inter-campus transfer times (min) if switching campuses the same day (`campusTransfers`, matched symmetrically).
  3. Earliest study start & evening cutoff (`HH:MM`).
  4. Protected meal windows (`HH:MM–HH:MM`).
  5. Recurring sport, work, or personal commitments not on the timetable.
  6. Max daily study minutes, preferred block length (60/90/120 min), breathing buffer between events (`transitionMin`, default 10 min), and weekly rest day(s).
  Save into `TERM_CONFIG.personalSchedule` or emit a `schedule-bundle` JSON for `#/import`.
- Deployment target: **local only (Desktop / PWA)** or **Cloudflare Pages (+ optional KV sync)**.

### Step 3: Set up the Tiwi workspace

Clone `chouket-be/tiwi` (or use the folder created by the Tiwi Desktop Setup Wizard; do NOT overwrite an existing workspace):

```bash
git clone https://github.com/chouket-be/tiwi.git "<workspace>/tiwi"
```

Read `<workspace>/tiwi/SCHEMA.md` before writing course data.
- **Desktop app workspace:** the app reads `workspace-bundle.json`, not `src/data/`. The student can add courses, exams and dates in the app, and they exist only in that file. Read it again just before each change, edit it in place, and keep every course, date, `selfStudy` mark and `id` you did not mean to change. Never rebuild it from `src/data/` alone. The version replaced by the app is in `workspace-bundle.previous.json`.
- Configure `src/term.config.ts` with a **unique `storageKey`** for this term (e.g. `'tiwi:<school>-<term>:v1'`).
- Remove `src/data/sample-101/`.
- Create `src/data/<courseId>/meta.ts` for each course with the full `plannedChapters` list (future un-released lectures stay queued cleanly without failing validation).
- Register courses chronologically by `exam.dateIso` in `src/data/index.ts`.
- Reuse course accent palette tokens `--course-1`..`--course-6` from `src/styles/tokens.css`.

### Step 4: Author available chapters in parallel

1. Extract text from PDFs (`pdftotext -layout`), PPTX/DOCX, and notebooks; inspect diagram/formula pages visually (`pdftoppm` + image viewing) so diagrams, tables, and pseudocode are accurate.
2. Map every TD/exercise sheet/lab file to exactly one owning chapter (split multi-chapter sheets by problem number).
3. Author available chapters (in parallel subagents if supported, one per chapter, following `SCHEMA.md`):
   - **Exhaustive coverage:** the lesson text covers 100% of every slide, page, figure, table, formula, algorithm, and TD/lab problem (never summarize superficially).
   - **Relevant questions only:** flashcards, quiz and exercises are about the subject the exam examines. Never about how the course is organised (grading and weights, dates, exam conditions, tutorials, attendance, teaching goals, slide numbers): those facts stay in the text.
   - Link each section to its own practice with `questionIds`, `exerciseIds` and `simulatorIds`: IDs already in the same chapter (simulators must also be in the chapter's `simulatorIds`).
   - Write the full syllabus in progressive sections with explanations, worked examples and key points. Keep revision sheets separate. In `sources`, link original documents only when a verified stable HTTPS address is provided, using `[Document and pages](URL)`. Never guess links or export signed URLs.
   - **Dense chapters:** 25–40 flashcards, 25–45 quiz questions (mix `mcq` single/multi, `tf`, `short` — explain why distractors fail), 8–15 exercises with progressive hints & full step-by-step solutions with units, 15–30 glossary terms.
   - **Light/intro chapters:** only as many items as there is subject matter to examine, none if there is none. No minimum.
   - **Scientific honesty:** never fabricate formulas or constants; cite exact slide/page numbers in `sources`; explicitly label `[Derived solution]` and `[Beyond slides]`.
   - Use the 10 valid callout tags (`:::def`, `:::theorem`, `:::algo`, `:::example`, `:::intuition`, `:::warn`, `:::exam`, `:::code`, `:::note`, `:::tip`).
   - Build interactive React simulators in `src/simulators/<courseId>/` (reusing `src/simulators/kit.tsx`) and inline SVG figures in `src/figures/<courseId>.ts` where they add genuine intuition.
   - For JSON imports, select only installed `simulatorIds` (e.g. `retention-curve`); never embed code. In the relevant section, give a worked example, link to `#/course/<courseId>/<chapterId>/sims`, and ask for a prediction, one controlled change, and an explanation. The lesson must stand on its own in print.
   - Make every lesson and answer self-contained. Never redirect the reader to slides. Recreate instructional illustrations as local diagrams or embed a cleared local image with meaningful alt text. Include the axes, units, interpretation and accessible text equivalent. Use LaTeX for notation and reserve slide references for source metadata.
4. Register all authored chapters in each course's `meta.ts`.

### Step 5: Verify & report

```bash
cd "<workspace>/tiwi"
npm install
npm run validate
npm run build
```

Both must exit 0 with 0 errors. Spot-check at least one chapter per course, then report:
- Table of courses & chapter counts (authored vs queued, flashcards, quiz, exercises, simulators).
- Exact verification status (`typecheck`, `validate.ts`, tests, `vite build`, deployment status).
- Judgment calls (derived solutions, missing slides, ambiguities, external links not fetched).

---

## Workflow 2 — Incremental weekly update (`update`)

Use this throughout the semester as new lectures, TDs, or exam updates appear.

1. **Detect new material:**
   - Offer Moodle assisted capture again (same manual-login rule) or diff local course folders against existing `sources` in `src/data/<courseId>/chapters/*.ts`.
   - If the student follows a calendar by link (`#/import`), it updates by itself. Its events are not in `workspace-bundle.json`: ask before adding classes there, to avoid duplicates.
   - Otherwise, for timetable changes, re-drop the updated `.ics` file in `#/import` (multi-campus `commuteByCampus`, `campusTransfers`, and `transitionMin` settings are preserved automatically).
2. **Preserve progress (CRITICAL):**
   - **NEVER** change `TERM_CONFIG.storageKey`, existing `courseId`, existing `chapter.id`, or existing item IDs (`section.id`, `quiz.id`, `flashcard.id`, `exercise.id`).
   - Chapters marked `selfStudy` were added by the student: author them under the same `id`.
   - Only **append** new chapters (`chNN.ts`), append new items with fresh IDs, or refine wording/explanations under existing IDs.
   - If the student requests extending the study period, update `TERM_CONFIG.period.start` / `end` (keep `storageKey` identical).
3. **Author only the delta:** generate/update only the new or changed chapters (in parallel if multiple new chapters arrived) and add them to `CourseMeta.chapters` in `meta.ts` (and `plannedChapters` if newly announced).
4. **Update exam metadata** if rooms, times, or formats changed on Moodle.
5. **Verify:** run `npm run validate && npm run build`.
6. **Optional redeploy:** run Workflow 3 if deployed on Cloudflare Pages.

---

## Workflow 3 — Deploy / Redeploy (`deploy`)

### Local only
```bash
cd "<workspace>/tiwi"
npm run validate && npm run build && npm run preview
```

### Cloudflare Pages + optional KV cross-device sync
1. Copy `wrangler.toml.example` to `wrangler.toml` (skip if it already exists) and set `name = "<project-name>"`.
2. For cross-device sync:
   - Run `npx wrangler kv namespace create STUDY_SYNC` (only once per project).
   - Uncomment `[[kv_namespaces]]` in `wrangler.toml` with the returned `id`.
   - Remind the student to protect the Pages project with **Cloudflare Access** in the Cloudflare Dashboard so `Cf-Access-Authenticated-User-Email` is injected on every authenticated request.
   - Note: Without KV or Access, `/api/sync` cleanly falls back to local browser storage.
3. Deploy:
```bash
cd "<workspace>/tiwi"
npm run deploy
```
(`deploy` runs `validate` → `vite build` → `npx wrangler pages deploy dist`.)
4. Never commit personal KV IDs or secrets back to the public repository.
