# Tiwi

**Open-core student study desk by [Chouket](https://github.com/chouket-be).** Adaptive multi-campus scheduling, SM-2 flashcards, quizzes, exercises, error notebook, mock exams, and agent-powered course authoring — local-first in your browser or desktop app.

> **Open-core & free local core:** Tiwi's local-first desktop app, web app (PWA), importer, and agent skill (`skills/tiwi/SKILL.md`) are open-source under **Apache-2.0** — bring your own coding agent or chat subscription and keep 100% of your data on your device. Optional managed cloud services (hosted cross-device sync, built-in managed agents) are planned separately as paid **Chouket Cloud** add-ons outside the open-source core.

> **No OS warnings?** Host the static build once as an **Installable Web App (PWA)** — students click **Install App** in Chrome, Edge, or Safari for a dedicated offline app window with **zero Gatekeeper/SmartScreen warnings**. Or grab the **Desktop App** (`.dmg` for Apple Silicon & Intel, `.exe`, `.AppImage` with SHA-256 checksums), or follow **[LOCAL-GUIDE.md](./LOCAL-GUIDE.md)**.

A standalone landing page lives in [`landing/index.html`](./landing/index.html).

## Desktop App (macOS / Windows / Linux)

A cross-platform Electron desktop app lives in [`desktop/`](./desktop/). It opens Tiwi itself, with a first setup in three screens (your assistant, your courses, Tiwi prepares); the courses are prepared by the engine in [`sprint/`](./sprint/), which runs beside the window:

- Installs and signs in the assistant you choose (Gemini through Antigravity, ChatGPT or Claude), which writes your chapters without any prompt to copy.
- Includes an ephemeral **Moodle / LMS Capture** window (memory-only login session, never stores passwords) that downloads selected files and generates `COURSE-INDEX.md` + `PREPARED-FOR-AI.md`.
- Persists a stable `127.0.0.1` origin (`47321`, fallback on collision) so `localStorage` and `IndexedDB` progress survive restarts.
- Runs inside a sandboxed window (`contextIsolation: true`, `nodeIntegration: false`, separate minimal preload for the web app).

Build locally:

```bash
npm install
npm --prefix desktop install
npm run desktop:build
```

The **Publier** workflow (or `npm run release`) builds, **smoke-tests** and checksums the installers, then leaves the version as a draft to publish: see [`docs/deployment.md`](./docs/deployment.md#release-the-desktop-application).
- **macOS (one universal `.dmg` for Apple Silicon and Intel)**: ad-hoc signed and strictly verified with `codesign --verify --deep --strict`. On first launch if macOS Gatekeeper blocks an unnotarized download, drag **Tiwi.app** to `/Applications` and run:
  ```bash
  xattr -cr "/Applications/Tiwi.app"
  ```
  *(or System Settings → Privacy & Security → Open Anyway.)*
- **Windows (`.exe`)**: if SmartScreen warns about an unsigned build, click **More info → Run anyway**.
- **Linux (`.AppImage`)**: run `chmod +x Tiwi*.AppImage` then launch it.

What is planned next: [`ROADMAP.md`](./ROADMAP.md).

## Key Features

- **Adaptive multi-course & multi-campus schedule** — 3 rhythm presets (`blocus`, `early`, `semester`), light/rest days, recovery mode, pinned sessions, `TBA` exam dates, direct **`.ics` calendar import**, **calendar links** read again at each opening, per-campus commutes (`commuteByCampus`), symmetric inter-campus transfers (`campusTransfers`), zero commute across long same-campus gaps, and mandatory breathing buffers (`transitionMin`, default 10 min).
- **Rich chapter workspace** — Study notes (GFM Markdown, inline/display LaTeX, 10 callout types, inline SVG diagrams, text highlights), SM-2 **Flashcards**, **Quiz** (MCQ, true/false, short answer), **Exercises** (progressive hints + full solutions), interactive **Simulators**, **Labs**, **Glossary**, and personal **Notes**.
- **Usable without an assistant** — type a chapter in the app (lesson, with the text of a PDF or PowerPoint file if you like, flashcards, quiz and mock exam questions, exercises and glossary, one `question :: answer` per line), in the browser and on desktop. Without a signed-in assistant, the desktop app corrects itself the way the web version does.
- **2-step agent workflow & 1-file synthesis** — Generate a compact term skeleton first, then author one rigorous chapter at a time (fenced JSON stripped automatically). Export a single-file personalized course synthesis pack (`<course>-synthesis-pack-YYYY-MM-DD.md`) with mastery, open errors, notes, and highlights.
- **Exam prep tools** — Cross-course Daily Review queue, Error Notebook, Mock Exam generator, Formula Drawer (`F`), and Command Palette (`⌘K`).
- **Course updates (desktop app)** — update one course or all: new documents of the Moodle course pages and chapters written again with the current layout, keeping cards, answers and notes. At launch the course pages already downloaded from are checked with no window, as long as the site keeps you signed in ("stay signed in"); a file replaced at the same address is not noticed. The check at launch can be turned off in Profile > Settings.
- **Your assistant's limits (desktop app)** — what is left of the 5-hour and weekly windows is shown under the navigation (on a narrow screen, on the Profile page), for Gemini and ChatGPT; Claude does not publish it. A summary is written once and again only when its chapter, your style or your corrections change; summaries and sheets can be regenerated on request, with an estimate once a first one has been measured.
- **Progressive semester tracking** — Keep upcoming lectures queued in `plannedChapters` and author them week by week without resetting student progress.
- **Local-first + optional cloud sync** — Stores progress in `localStorage` and custom catalogs in `IndexedDB` out of the box, with an optional self-hosted Cloudflare Pages Function (`functions/api/sync.ts`) backed by Cloudflare KV (`STUDY_SYNC`) and protected by Cloudflare Access.

---

## Using Tiwi With Any Coding Agent

This repository ships everything an agent needs:
- **[`skills/tiwi/SKILL.md`](./skills/tiwi/SKILL.md)** — Complete workflow for initializing a term (including optional student-assisted Moodle capture), performing safe weekly updates, exporting synthesis packs, and deploying.
- **[`SCHEMA.md`](./SCHEMA.md)** — Strict TypeScript, JSON bundle, callout, and progress-preservation contract.
- **`npm run validate`** — Automated gate checking TypeScript types, math delimiter balance, unique IDs, MCQ bounds, figure anchors, simulator/lab paths, schedule coverage, and all test suites.

### 1. Clone Tiwi

```bash
git clone https://github.com/chouket-be/tiwi.git my-tiwi
cd my-tiwi
```

### 2. Install the skill in your agent tool

| Agent Tool | How to install / load `skills/tiwi/SKILL.md` |
| --- | --- |
| **Antigravity / `.agents` tools** | `mkdir -p ~/.agents/skills && cp -r skills/tiwi ~/.agents/skills/` |
| **Claude Code** | `mkdir -p ~/.claude/skills && cp -r skills/tiwi ~/.claude/skills/` *(or reference it from `CLAUDE.md`)* |
| **Codex CLI** | `mkdir -p ~/.codex/skills && cp -r skills/tiwi ~/.codex/skills/` *(or reference it from `AGENTS.md`)* |
| **Cursor / Windsurf / Copilot** | Copy `skills/tiwi/SKILL.md` into your workspace rules (e.g. `.cursor/rules/tiwi.mdc` or `.github/copilot-instructions.md`) |
| **Chat apps** | Attach or paste `skills/tiwi/SKILL.md` and `SCHEMA.md` along with your syllabus or consolidated `PREPARED-FOR-AI.md` |

### 3. Copy-paste prompt recipes

#### Start a new term (`init` — local folders)

```text
Use the tiwi skill (skills/tiwi/SKILL.md) and SCHEMA.md to initialize my Tiwi
workspace in this repo.

- Term: Spring 2027 (study period: 2027-05-15 to 2027-06-20, preset: semester)
- Campuses & commutes: ULB Solbosch (25m), ULB Erasme (40m), transfer 35m, buffer 10m
- Courses & exams:
  - CS101 (Algorithms) — Written, 2027-06-05 09:00–12:00, Room A.01, closed book
  - MATH202 (Probability) — TBA
- Course files are in: ./sources/cs101/ and ./sources/math202/
- Output language: English
- Deployment target: local only (or Cloudflare Pages)

Ask only for missing details, author all available chapters (leave future ones
queued), then run `npm run validate && npm run build`.
```

#### Start a new term (`init` — student-assisted Moodle capture)

```text
Use the tiwi skill (skills/tiwi/SKILL.md) to initialize Tiwi using Moodle
assisted capture.

1. Open my Moodle URL (https://moodle.example.edu) in the browser and wait for
   me to sign in manually (do NOT ask for or bypass credentials/MFA/CAPTCHA).
2. Once I confirm I am logged in, list my courses for this term, harvest exam
   dates/rooms/grading rules into prof-advice.md, and download available slides,
   TDs, labs, and readings into ./sources/<courseId>/.
3. Configure src/term.config.ts and src/data/, author all available chapters
   following SCHEMA.md, then run `npm run validate && npm run build`.
```

#### Weekly incremental update (`update`)

```text
Use the tiwi skill (update workflow) to add this week's new lectures and
exercise sheets from ./sources/ (or check Moodle again after I log in).

Keep TERM_CONFIG.storageKey and all existing course/chapter/item IDs unchanged
so my existing progress stays intact. Only add new chapters/items, update exam
metadata if anything changed, then run `npm run validate && npm run build`.
```

---

## Manual Quick Start (Local)

```bash
npm install
npm run validate
npm run dev
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

> **Progress-preservation rule:** Once you start studying, **never** rename `storageKey`, `courseId`, `chapter.id`, or existing section/quiz/flashcard/exercise IDs — otherwise `localStorage` and KV progress keys will no longer match.

---

## Optional Self-Hosted Cloudflare Pages Deployment

1. Copy [`wrangler.toml.example`](./wrangler.toml.example) to `wrangler.toml` and set your Cloudflare Pages project `name`.
2. Create a KV namespace for progress sync (optional):
   ```bash
   npx wrangler kv namespace create STUDY_SYNC
   ```
   Uncomment `[[kv_namespaces]]` in `wrangler.toml` and paste the returned `id`.
3. Protect the Pages project with **Cloudflare Access** in the Cloudflare Dashboard so authenticated requests include `Cf-Access-Authenticated-User-Email`. *(Without KV or Access, `/api/sync` cleanly falls back to local browser storage.)*
4. Deploy:
   ```bash
   npm run deploy
   ```

> Never commit personal KV namespace IDs or secrets.

---

## Repository Layout

```text
.
├── LICENSE                        # Apache License 2.0 (open-core)
├── SCHEMA.md                      # Content, bundle & ID-stability contract
├── LOCAL-GUIDE.md                 # Beginner guide (no deployment needed)
├── skills/tiwi/SKILL.md           # Portable agent skill (init / update / synthesis / deploy)
├── desktop/                       # Electron app, LMS capture & image smoke tests
├── landing/index.html             # Standalone product landing page
├── wrangler.toml.example          # Self-hosted Cloudflare Pages + KV config
├── functions/api/sync.ts          # Optional KV sync endpoint (Cloudflare Access)
├── functions/api/calendar.ts      # Reads calendar links for signed-in users (same setup as sync)
├── public/_headers                # Security & caching headers for Pages
├── scripts/
│   ├── validate.ts                # Content, anchor, asset & schedule validator
│   ├── test-planner.ts            # Planner regression tests
│   ├── test-sync.ts               # Cross-device state merge tests
│   ├── test-import.ts             # JSON & .ics bundle validation tests
│   ├── test-calendar.ts           # Calendar link tests
│   └── test-stress.ts             # Stress & edge-case tests
└── src/
    ├── term.config.ts             # Term metadata & multi-campus schedule types
    ├── types/                     # TypeScript domain definitions
    ├── data/                      # Course metadata & chapter files
    ├── figures/                   # Optional inline SVG diagram helpers
    ├── simulators/                # Optional interactive React simulators
    ├── store/                     # State, catalog (IndexedDB), stats, merge & sync
    ├── utils/                     # SM-2, mastery, planner, .ics parser, synthesis export
    ├── components/                # Shared UI components
    └── views/                     # Hub, Course, Chapter, Review, Errors, Schedule, Import, Mock Exam
```
