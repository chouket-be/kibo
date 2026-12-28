---
name: study-atelier
description: Create, update incrementally across a semester, and deploy a multi-course interactive exam study platform (Atelier) with adaptive scheduling, SM-2 flashcards, mock exams, error notebook, simulators, and optional Cloudflare Pages + KV cross-device sync. Includes optional student-assisted Moodle capture to gather slides, TDs, labs, and exam details. Use when setting up a multi-course study workspace for a term/exam session, updating it with new weekly lectures, or deploying it to Cloudflare Pages. (For a single-course offline no-build HTML book, use study-book instead.)
---

# study-atelier – Multi-course exam study platform & semester tracker

Builds and maintains a config-driven React/Vite/TypeScript study platform created from the `study-atelier-template` repository.

Unlike a single-course offline HTML book, `study-atelier` provides:
- Multiple courses ordered by exam date with a shared adaptive daily schedule (normal / light / rest days, recovery mode, pinned sessions).
- Per-chapter tabs: Study (Markdown + LaTeX + callouts + inline SVG figures + highlights), Flashcards (SM-2), Quiz (MCQ / TF / short), Exercises (hints + solutions), Simulators, Labs, Glossary, Notes.
- Cross-course Daily Review, Error Notebook, Mock Exam generator, Formula Drawer (`F`), Command Palette (`⌘K`).
- Optional Cloudflare Pages deployment with `STUDY_SYNC` KV cross-device sync behind Cloudflare Access.
- Safe **incremental updates** as new lectures, TDs, and labs are published during the term.

## Choose the workflow

- **Init** — New term or new study workspace → go to *Workflow 1*.
- **Update** — Add newly published lectures/TDs/labs or revise exam dates mid-term → go to *Workflow 2*.
- **Synthesis** — Export a single-file personalized course synthesis pack (progress, open errors, notes, highlights + course digest) via **Course → AI Synthesis Pack (.md)** or **Import / AI**. *(Note: most web AI chats cap attachments at 10 files per prompt — recommend the student's dedicated desktop/mobile AI app.)*
- **Deploy** — Preview locally or publish/redeploy to Cloudflare Pages → go to *Workflow 3*.

---

## Workflow 1 — Initialize a new term (`init`)

### Step 1: Collect sources (always offer Moodle assisted capture!)

Ask the student which source collection mode they prefer (keep questions short):
1. **Local course folders** — student already has PDFs, PPTX, TDs, notebooks, or notes on disk.
2. **Moodle assisted capture** — offer to take control of the browser (e.g., Playwright MCP / browser tools) on the student's Moodle page to harvest syllabus metadata and download course files into `<workspace>/<courseId>/`.
   - **Strict auth rule:** Open the Moodle URL in a visible browser tab and ask the student to sign in manually (including SSO / MFA / CAPTCHA). **NEVER** read, request, store, or bypass credentials, MFA, or anti-bot/CAPTCHA gates.
   - Once the student confirms they are logged in:
     - List enrolled courses for the current term.
     - For each selected course, gather exam dates, times, rooms, grading weights, professor advice, and forum announcements into `<workspace>/<courseId>/prof-advice.md`.
     - Download available lecture slides, TDs, exercise sheets, labs, readings, and past exams into `<workspace>/<courseId>/{lectures,tds,labs,readings,exams}/`.
     - Record anything unavailable or gated (e.g., external SharePoint/GitLab links) in `<workspace>/<courseId>/SOURCES.md` so the student can provide it later.

### Step 2: Gather missing configuration & scan personal timetable (one prompt at most)

Ask only what cannot be inferred from the syllabus/Moodle:
- App name & term badge (e.g., `Atelier`, `Jun ’27`), output language.
- Study period `start` / `end` dates (`YYYY-MM-DD`).
- Exam details not found on Moodle (date, start/end time, room, written/oral, closed/open book; use `'TBA'` if unannounced).
- **Personal timetable (optional):** Ask for their timetable (PDF, screenshot, or text) plus 5 quick preferences: one-way commute time to campus (minutes), study day start/end (`HH:MM`), protected meal breaks, recurring sport/work commitments, max study hours/day & weekly rest day. Save into `TERM_CONFIG.personalSchedule` (or emit a `schedule-bundle` JSON for `#/import`) — consecutive campus classes automatically share one round-trip commute.
- Deployment target: **local only** or **Cloudflare Pages (+ optional KV sync)**.

### Step 3: Set up from the template

Use the cloned/created `study-atelier-template` repository directly, or copy it into `<workspace>/platform` (do NOT overwrite an existing `platform/`):

```bash
# If starting from a fresh template clone:
#   git clone <your-template-repo-url> "<workspace>/platform"
# If copying from a local copy of the template:
cp -r "<path-to-study-atelier-template>" "<workspace>/platform"
rm -rf "<workspace>/platform/.git"
```

Read `<workspace>/platform/SCHEMA.md` before writing course data.
- Configure `src/term.config.ts` with a **unique `storageKey`** for this term (e.g. `'<school>-<term>:v1'`).
- Remove `src/data/sample-101/`.
- Create `src/data/<courseId>/meta.ts` for each course with the full `plannedChapters` list (future un-released lectures stay queued cleanly without failing validation).
- Register courses chronologically by `exam.dateIso` in `src/data/index.ts`.
- Define any extra course accent CSS variables in `src/styles/tokens.css` if more than 3 courses are needed.

### Step 4: Author available chapters in parallel

1. Extract text from PDFs (`pdftotext -layout`), PPTX/DOCX, and notebooks; inspect diagram/formula pages visually (`pdftoppm` + image viewing) so diagrams, tables, and pseudocode are accurate.
2. Map every TD/exercise sheet/lab file to exactly one owning chapter (split multi-chapter sheets by problem number).
3. Author available chapters (in parallel subagents if your AI tool supports them, one per chapter, following `SCHEMA.md`):
   - **Exhaustive coverage:** cover 100% of every slide, page, figure, table, formula, algorithm, and TD/lab problem (never summarize superficially).
   - **Dense chapters:** 25–40 flashcards, 25–45 quiz questions (mix `mcq` single/multi, `tf`, `short` — explain why distractors fail), 8–15 exercises with progressive hints & full step-by-step solutions with units, 15–30 glossary terms.
   - **Light/intro chapters:** ~12–20 flashcards, 12–20 quiz questions, 4–6 exercises, 10–15 glossary terms.
   - **Scientific honesty:** never fabricate formulas or constants; cite exact slide/page numbers in `sources`; explicitly label `[Derived solution]` and `[Beyond slides]`.
   - Build interactive React simulators in `src/simulators/<courseId>/` (reusing `src/simulators/kit.tsx`) and inline SVG figures in `src/figures/<courseId>.ts` where they add genuine intuition.
4. Register all authored chapters in each course's `meta.ts`.

### Step 5: Verify & report

```bash
cd "<workspace>/platform"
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
2. **Preserve progress (CRITICAL):**
   - **NEVER** change `TERM_CONFIG.storageKey`, existing `courseId`, existing `chapter.id`, or existing item IDs (`section.id`, `quiz.id`, `flashcard.id`, `exercise.id`).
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
cd "<workspace>/platform"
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
cd "<workspace>/platform"
npm run deploy
```
(`deploy` runs `validate` → `vite build` → `npx wrangler pages deploy dist`.)
4. Never commit personal KV IDs or secrets back to the public template repository.
