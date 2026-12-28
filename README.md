# Study Atelier Template

A reusable, config-driven **multi-course exam study platform** built with React 19, TypeScript, Vite, and KaTeX — packaged with a portable AI skill (`skills/study-atelier/SKILL.md`) so anyone can generate, update weekly, and deploy their own personalized study desk with any AI coding assistant.

> **New to web development or don't want OS security warnings?** Host the static build once as an **Installable Web App (PWA)** — students click **Install App** in Chrome, Edge, or Safari for a dedicated offline app window with **zero Gatekeeper/SmartScreen warnings** and **no certificates needed**. Drop university `.ics` calendars (ADE, Moodle, Google Calendar, Outlook) directly into **`#/import`** for instant commute-aware scheduling, drop AI-generated `.json` bundles, use the **Desktop Installer** (`.dmg` / `.exe` / `.AppImage` with SHA-256 checksums), or follow **[LOCAL-GUIDE.md](./LOCAL-GUIDE.md)**.

A standalone free landing page to share Study Atelier with anyone is ready in [`landing/index.html`](./landing/index.html).

## Desktop Installer (macOS / Windows / Linux)

A cross-platform Electron desktop app + interactive setup wizard lives in [`desktop/`](./desktop/):

- Creates your customized workspace folder (`src/term.config.ts`, `src/data/<course>/`, `sources/<course>/`).
- Optionally installs `skills/study-atelier/SKILL.md` into Antigravity (`.agents/skills`), Claude Code (`.claude/skills`), and/or Codex (`.codex/skills`).
- Serves the app strictly on `127.0.0.1` inside a sandboxed window (`contextIsolation: true`, `nodeIntegration: false`).

Build locally:

```bash
npm install
npm --prefix desktop install
npm run desktop:build
```

Push a `v*` tag (or run the **Release Desktop Installers** workflow manually) to generate `.AppImage`, `.dmg`, and `.exe` installers via [`.github/workflows/release-desktop.yml`](./.github/workflows/release-desktop.yml). *(Unsigned binaries trigger standard OS warnings: macOS right-click → Open, Windows SmartScreen → More info → Run anyway.)*

## What You Get

- **Adaptive multi-course schedule** — Normal, light, and rest days, recovery mode, pinned sessions, and automatic exam-day timelines ordered by exam date.
- **Rich chapter workspace** — Study notes (GFM Markdown, inline/display LaTeX, callouts, inline SVG diagrams, text highlights), SM-2 **Flashcards**, **Quiz** (MCQ, true/false, short answer), **Exercises** (hints + full solutions), interactive **Simulators**, **Labs**, **Glossary**, and personal **Notes**.
- **Exam prep tools** — Cross-course Daily Review queue, Error Notebook, Mock Exam generator, Formula Drawer (`F`), and Command Palette (`⌘K`).
- **Progressive semester tracking** — Add upcoming lectures as queued in `plannedChapters` at the start of the term and author them week by week without resetting student progress.
- **Local-first + optional cloud sync** — Stores progress in `localStorage` out of the box, with an optional Cloudflare Pages Function (`functions/api/sync.ts`) backed by Cloudflare KV (`STUDY_SYNC`) and protected by Cloudflare Access.

---

## Using This Template With Any AI

This repository ships everything an AI agent needs:
- **[`skills/study-atelier/SKILL.md`](./skills/study-atelier/SKILL.md)** — Complete step-by-step instructions for initializing a term (including optional student-assisted Moodle capture), performing safe weekly updates, and deploying.
- **[`SCHEMA.md`](./SCHEMA.md)** — Strict TypeScript/content authoring contract and progress-preservation rules.
- **`npm run validate`** — Automated gate checking math delimiter balance, unique IDs, MCQ bounds, figure anchors, simulator/lab paths, and schedule coverage.

### 1. Create your own copy

Click **Use this template** on GitHub, or clone directly:

```bash
git clone https://github.com/<owner>/study-atelier-template.git my-term-atelier
cd my-term-atelier
```

### 2. Install the skill in your AI tool

Pick your tool below:

| AI Tool | How to install / load `skills/study-atelier/SKILL.md` |
| --- | --- |
| **Antigravity / `.agents` tools** | `mkdir -p ~/.agents/skills && cp -r skills/study-atelier ~/.agents/skills/` |
| **Claude Code** | `mkdir -p ~/.claude/skills && cp -r skills/study-atelier ~/.claude/skills/` *(or reference it from `CLAUDE.md`)* |
| **Codex CLI** | `mkdir -p ~/.codex/skills && cp -r skills/study-atelier ~/.codex/skills/` *(or reference it from `AGENTS.md`)* |
| **Cursor / Windsurf / Copilot** | Copy `skills/study-atelier/SKILL.md` into your workspace rules (e.g. `.cursor/rules/study-atelier.mdc` or `.github/copilot-instructions.md`) |
| **Web chat / other AI tools** | Attach or paste `skills/study-atelier/SKILL.md` and `SCHEMA.md` along with your syllabus or lecture PDFs |

### 3. Copy-paste prompt recipes

#### Start a new term (`init` — local folders)

```text
Use the study-atelier skill (skills/study-atelier/SKILL.md) and SCHEMA.md to
initialize my study platform in this repo.

- Term: Spring 2027 (study period: 2027-05-15 to 2027-06-20)
- Courses & exams:
  - CS101 (Algorithms) — Written, 2027-06-05 09:00–12:00, Room A.01, closed book
  - MATH202 (Probability) — Written, 2027-06-12 14:00–17:00, Room B.04, formula sheet allowed
- Course files are in: ./sources/cs101/ and ./sources/math202/
- Output language: English
- Deployment target: local only (or Cloudflare Pages)

Ask only for missing details, author all available chapters (leave future ones
queued), then run `npm run validate && npm run build`.
```

#### Start a new term (`init` — student-assisted Moodle capture)

```text
Use the study-atelier skill (skills/study-atelier/SKILL.md) to initialize my
study platform using Moodle assisted capture.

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
Use the study-atelier skill (update workflow) to add this week's new lectures
and exercise sheets from ./sources/ (or check Moodle again after I log in).

Keep TERM_CONFIG.storageKey and all existing course/chapter/item IDs unchanged
so my existing progress stays intact. Only add new chapters/items, update exam
metadata if anything changed, then run `npm run validate && npm run build`.
```

#### Deploy or redeploy (`deploy`)

```text
Use the study-atelier skill (deploy workflow) to deploy this platform to
Cloudflare Pages (with STUDY_SYNC KV cross-device sync if configured), or give
me the exact command to run once wrangler.toml is ready.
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

### Manual Customization Checklist

1. Edit [`src/term.config.ts`](./src/term.config.ts) (brand name, term badge, unique `storageKey`, study period `start`/`end`, optional `chapterWeights`).
2. Replace `src/data/sample-101/` with one folder per course (`meta.ts` + `chapters/chNN.ts`).
3. Register all courses chronologically by `exam.dateIso` in [`src/data/index.ts`](./src/data/index.ts).
4. Optional: add custom simulators under `src/simulators/` (register in `src/simulators/registry.tsx`), inline SVG figures under `src/figures/` (register in `src/figures/index.ts`), or lab files under `public/labs/` (register in `src/data/labs.ts`).
5. Run `npm run validate && npm run build`.

> **Progress-preservation rule:** Once you start studying, **never** rename `storageKey`, `courseId`, `chapter.id`, or existing section/quiz/flashcard/exercise IDs — otherwise `localStorage` and KV progress keys will no longer match.

---

## Optional Cloudflare Pages Deployment & Cross-Device Sync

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

`public/_headers` configures security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` for embedded simulator iframes, `Referrer-Policy`) and immutable caching for hashed `/assets/*`.

> Never commit personal KV namespace IDs or secrets back to a public template repository.

---

## Repository Layout

```text
.
├── SCHEMA.md                      # Content & ID-stability contract for agents
├── skills/study-atelier/SKILL.md  # Portable AI skill (init / update / deploy)
├── wrangler.toml.example          # Cloudflare Pages + KV config template
├── functions/api/sync.ts          # Optional KV sync endpoint (Cloudflare Access)
├── public/_headers                # Security & caching headers for Pages
├── scripts/
│   ├── validate.ts                # Content, anchor, asset & schedule validator
│   ├── test-planner.ts            # Planner regression tests
│   └── test-sync.ts               # Cross-device state merge tests
└── src/
    ├── term.config.ts             # Single source of truth for term metadata
    ├── data/                      # Course metadata & chapter files
    ├── figures/                   # Optional inline SVG diagram helpers
    ├── simulators/                # Optional interactive React simulators
    ├── store/                     # State, stats, merge & cloud sync hook
    ├── utils/                     # SM-2, mastery, planner, router, schedule engine
    ├── components/                # Shared UI components
    └── views/                     # Hub, Course, Chapter, Review, Errors, Schedule, Mock Exam
```
