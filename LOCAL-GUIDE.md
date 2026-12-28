# Local Usage Guide (No Deployment Required)

You do **not** need to deploy a website, rent a server, or create a Cloudflare account to use Study Atelier. Every feature works right on your computer in your browser:

- Adaptive daily study schedule
- SM-2 flashcards and cross-course daily review
- Quizzes, exercises with hints & solutions, and mock exams
- Error notebook, highlights, personal notes, formula drawer, and simulators
- Dark / sepia / light modes and keyboard search (`⌘K` / `Ctrl+K`)

---

## 0. Easiest option — Desktop Installer (macOS / Windows / Linux)

If you prefer a double-click app with a guided setup wizard (no terminal needed at first launch):

1. Open the repository's **GitHub Releases** page and download the installer for your OS:
   - **macOS**: `.dmg` *(drag **Study Atelier** to Applications; on first launch if unsigned, right-click → **Open**)*
   - **Windows**: `.exe` *(if SmartScreen warns about an unsigned app, click **More info → Run anyway**)*
   - **Linux**: `.AppImage` *(make executable with `chmod +x Study*.AppImage`, then run it)*
2. Follow the built-in **Setup Wizard** to choose your workspace folder, set your study period and exams, and optionally install the AI skill for Antigravity / Claude Code / Codex.
3. Click **Prepare My Study Atelier**, then **Launch Study Atelier**.

To build the installer locally from source:

```bash
npm install
npm --prefix desktop install
npm run desktop:build
```

*(Installers are written to `desktop/release/`.)*

---

## 1. One-time setup (about 5 minutes)

### Step A — Install Node.js (LTS)
Download and install the **LTS** version from [https://nodejs.org](https://nodejs.org) (default options are fine on macOS, Windows, and Linux).

After installing, **close and reopen your terminal** (Terminal on macOS/Linux, PowerShell or Windows Terminal on Windows).

### Step B — Get your copy of the project
Either:
- Click **Code → Download ZIP** on GitHub and unzip it somewhere simple (like `Documents/my-study-atelier`), **or**
- Clone it with Git:
  ```bash
  git clone https://github.com/UnPtitBelge/study-atelier-template.git my-study-atelier
  ```

### Step C — Install dependencies
Open a terminal inside the project folder and run:

```bash
npm install
```

Wait until it finishes (usually 10–30 seconds). You only need to run this once (unless dependencies change).

---

## 2. Launching Atelier each day (10 seconds)

Inside your project folder, run:

```bash
npm run dev
```

You will see a line like:

```text
Local:   http://localhost:5173/
```

Open **`http://localhost:5173`** in Chrome, Firefox, Safari, or Edge.

- **To stop the app** when you finish studying: click the terminal and press `Ctrl+C`.
- **Tomorrow**: open the terminal in the same folder and run `npm run dev` again.

---

## 3. Where your progress is saved (and how to back it up)

In local mode, all your progress (read sections, quiz answers, SM-2 flashcards, notes, highlights, and schedule check-ins) is saved **automatically inside your browser** (`localStorage`).

> **Tip:** Always use the same browser and the same URL (`http://localhost:5173`) so your browser finds your saved progress.

### Back up before exams or move to another computer
At the bottom of the left sidebar:
1. Click the **Export** icon (download arrow) to save a file like `atelier-study-progress-2027-01-10.json`.
2. Save that file somewhere safe (Google Drive, iCloud, USB stick, or email it to yourself).
3. On another computer (or after clearing browser data), open Atelier and click the **Import** icon (upload arrow) to restore that `.json` file.

---

## 4. Open it on your phone or tablet (same Wi-Fi, still no deployment)

1. On your computer, stop any running server (`Ctrl+C`) and launch with `--host`:
   ```bash
   npm run dev -- --host
   ```
2. Look for the `Network:` address printed in the terminal, for example:
   ```text
   Network: http://192.168.1.42:5173/
   ```
3. Open that exact address on your phone or tablet while connected to the **same Wi-Fi**.

*(Note: your phone's browser has its own `localStorage`, so use Export/Import JSON if you want to move progress between phone and laptop.)*

---

## 5. Updating with new lectures & generating a personalized synthesis

1. Add the new lecture PDFs/TDs to your local folder (or use **Capture from Moodle / LMS** inside the Desktop app).
2. Send your AI assistant the **Step 2: next chapter prompt** from the **Import / AI** tab.
3. Drop or paste the AI's reply into Study Atelier — existing progress stays untouched!
4. Before exams, click **AI Synthesis Pack (.md)** on any course page (or in **Import / AI**) to export **one single file** containing the course digest, your mastery scores, open errors, notes, and highlights, ready to attach in your AI.
5. **Timetable updates (no AI needed):** Export your `.ics` calendar from ADE, Moodle, monhoraire, Google Calendar, or Outlook and drop it straight into **Import / AI** — your classes and campus commute buffers update immediately. Re-drop it anytime your timetable changes!

> **10-file limit tip:** Most web AI chats cap attachments at **10 files per prompt**. Prefer your AI's **dedicated desktop or mobile app** (Claude Desktop, ChatGPT app, Gemini app, or a coding agent) for big courses and attach the consolidated `PREPARED-FOR-AI.md` or `<course>-synthesis-pack.md` file.

---

## 6. Common issues & quick fixes

| Problem | Fix |
| --- | --- |
| `npm: command not found` | Install Node.js LTS from nodejs.org, then **close and reopen** your terminal. |
| Port `5173` is already in use | Vite automatically switches to `5174` (check the URL printed in the terminal) — note that `localhost:5174` has separate browser storage from `5173`. |
| Double-clicking `dist/index.html` shows a blank page | Modern browsers block ES modules and `fetch` over `file://`. Run `npm run preview` (or `npm run dev`) instead. |
| My progress disappeared | Check you opened the exact same browser and port (`http://localhost:5173`). If you cleared browser data, restore your latest `.json` backup via **Import**. |
| `npm run dev` stays running and won't give back the prompt | That's normal — it keeps the local server alive. Press `Ctrl+C` when you're done. |
