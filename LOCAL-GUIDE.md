# Local Usage Guide (No Deployment Required)

You do **not** need to deploy a website, rent a server, or create a Cloudflare account to use **Tiwi**. Every core feature works right on your computer:

- Adaptive multi-campus study schedule (`blocus`, `early`, or `semester` rhythm)
- Direct `.ics` calendar import & commute/transfer buffers
- SM-2 flashcards and cross-course daily review
- Quizzes, exercises with hints & solutions, and mock exams
- Error notebook, highlights, personal notes, formula drawer, and simulators
- Dark / sepia / light modes and keyboard search (`⌘K` / `Ctrl+K`)

---

## 0. Easiest option — Desktop App (macOS / Windows / Linux)

If you prefer a double-click app with a guided setup wizard (no terminal needed at first launch):

1. Open the **[Tiwi Releases](https://github.com/chouket-be/tiwi/releases)** page and download the installer for your OS:
   - **macOS (Apple Silicon `arm64` or Intel `x64`)**: download the matching `.dmg`, drag **Tiwi.app** to **Applications**. On first launch if macOS Gatekeeper blocks an unnotarized open-source build, open Terminal and run:
     ```bash
     xattr -cr "/Applications/Tiwi.app"
     ```
     *(or open **System Settings → Privacy & Security → Open Anyway**.)*
   - **Windows**: `.exe` *(if SmartScreen warns about an unsigned app, click **More info → Run anyway**)*
   - **Linux**: `.AppImage` *(make executable with `chmod +x Tiwi*.AppImage`, then run it)*
2. Follow the built-in **Setup Wizard** to choose your workspace folder, set your study period, rhythm preset, exams (even TBA), and optionally install the agent skill for Antigravity / Claude Code / Codex.
3. Click **Prepare My Tiwi Workspace**, then **Launch Tiwi**. Courses load immediately via `workspace-bundle.json` (no build step required).

To build the installer locally from source:

```bash
npm install
npm --prefix desktop install
npm run desktop:build
```

*(Installers are written to `desktop/release/`.)*

---

## 1. One-time web setup (about 5 minutes)

### Step A — Install Node.js (LTS)
Download and install the **LTS** version from [https://nodejs.org](https://nodejs.org) (default options are fine on macOS, Windows, and Linux).

After installing, **close and reopen your terminal** (Terminal on macOS/Linux, PowerShell or Windows Terminal on Windows).

### Step B — Get your copy of Tiwi
Either:
- Click **Code → Download ZIP** on GitHub and unzip it somewhere simple (like `Documents/tiwi`), **or**
- Clone it with Git:
  ```bash
  git clone https://github.com/chouket-be/tiwi.git my-tiwi
  ```

### Step C — Install dependencies
Open a terminal inside the project folder and run:

```bash
npm install
```

---

## 2. Launching Tiwi each day (10 seconds)

Inside your project folder, run:

```bash
npm run dev
```

Open **`http://localhost:5173`** in Chrome, Firefox, Safari, or Edge.

- **To stop the app** when you finish studying: click the terminal and press `Ctrl+C`.
- **Tomorrow**: open the terminal in the same folder and run `npm run dev` again.

---

## 3. Where your progress is saved (and how to back it up)

In local mode:
- **Study progress** (read sections, quiz answers, SM-2 flashcards, notes, highlights, and schedule check-ins) is saved automatically in **`localStorage`**.
- **Courses and exams** can be added, edited and removed on the home page, without an agent. Chapters without content are scheduled too; the daily check-in sets their level.
- **Custom imported courses/timetables** are saved in **`IndexedDB`** (`study-atelier-catalog`, and written to `workspace-bundle.json` inside the Desktop app, where that file is the reference). The version it replaces stays in `workspace-bundle.previous.json`.

> **Tip:** Always open the same origin (Desktop app keeps port `47321` automatically; web dev uses `http://localhost:5173`).

### Back up before exams or move to another computer
At the bottom of the left sidebar:
1. Click the **Export** icon (download arrow) to save your progress JSON backup.
2. Save that file somewhere safe (Google Drive, iCloud, USB stick, etc.).
3. On another computer (or after clearing browser data), open Tiwi and click **Import** to restore it.

---

## 4. Open it on your phone or tablet (same Wi-Fi)

1. Stop any running server (`Ctrl+C`) and launch with `--host`:
   ```bash
   npm run dev -- --host
   ```
2. Open the printed `Network:` URL (e.g. `http://192.168.1.42:5173/`) on your phone or tablet on the same Wi-Fi.

*(Your phone's browser has separate local storage — use Export/Import JSON to move progress between devices.)*

---

## 5. Updating lectures, timetables & generating a personalized synthesis

**Without any assistant:** add a course, open one of its chapters and type your lesson (or add the text of a PDF to it), flashcards, questions, exercises and glossary (one `question :: answer` per line; two columns pasted from a spreadsheet work too). Review, quiz, mock exam and error notebook then use them. The steps below are optional.

1. Add new lecture PDFs/TDs to your local folder (or use **Capture from Moodle / LMS** inside the Desktop app).
2. Send your agent the **Step 2: next chapter prompt** from the **Import / AI** tab (2-step workflow: skeleton once, then one chapter at a time).
3. Drop or paste the returned `.json` into Tiwi — existing progress stays untouched!
4. Before exams, click **AI Synthesis Pack (.md)** on any course page (or in **Import / AI**) to export **one single file** named `<course>-synthesis-pack-YYYY-MM-DD.md` containing the course digest, your mastery scores, open errors, notes, and highlights.
5. **Timetable updates (no agent needed):** Export your `.ics` calendar from ADE, Moodle, Google Calendar, or Outlook and drop it straight into **Import / AI** — your classes and multi-campus commute/transfer buffers (`commuteByCampus`, `campusTransfers`, `transitionMin`) update cleanly without wiping your per-campus overrides.
6. **Timetable by link:** in **Import / AI**, paste the subscription link (`https://` or `webcal://`) of your calendar. Tiwi reads it again each time it opens. The link stays on the device and is never exported. A hosted copy needs the same Cloudflare Access and `STUDY_SYNC` setup as progress sync.

> **10-file limit tip:** Most web chats cap attachments at **10 files per prompt**. Prefer a **dedicated desktop or mobile agent app** (Claude Desktop, ChatGPT app, Gemini app, or a coding agent) for large courses and attach the consolidated `PREPARED-FOR-AI.md` or `<course>-synthesis-pack-YYYY-MM-DD.md` file.

---

## 6. Common issues & quick fixes

| Problem | Fix |
| --- | --- |
| macOS says *"Tiwi is damaged"* or unverified | Drag `Tiwi.app` to `/Applications` and run `xattr -cr "/Applications/Tiwi.app"`, or allow it in System Settings → Privacy & Security. |
| `npm: command not found` | Install Node.js LTS from nodejs.org, then **close and reopen** your terminal. |
| Port `5173` is already in use | Vite switches to `5174` (separate browser storage from `5173`). |
| Double-clicking `dist/index.html` shows a blank page | Modern browsers block ES modules and `fetch` over `file://`. Run `npm run preview` (or `npm run dev`) instead. |
| My progress disappeared | Check you opened the exact same browser and port. Restore your latest `.json` backup via **Import**. |
| `npm run dev` stays running | Normal — it keeps the local server alive. Press `Ctrl+C` when done. |
