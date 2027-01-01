# French Tone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every French text of the app says « tu » and « ton assistant », and every English one « your assistant ».

**Architecture:** Texts only, in place: no key, no function and no layout changes. A test reads the French texts and refuses the formal form, so that it cannot come back.

**Tech Stack:** TypeScript, `tsx` test scripts. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-setup-design.md`, step 3; tone rules in `2026-12-29-public-page-design.md`.

## Global Constraints

- « tu », « ton assistant »; never « vous », « agent » or « IA » in a text the student reads.
- Buttons where the student speaks keep the first person: « mon assistant ».
- No word that supposes the student's gender: « reste au calme », not « reste serein ».
- Imperatives without a final s for -er verbs: « Appuie », « Note », « Colle », but « Fais », « Dis », « Écris », « Reviens ».
- File names (`PREPARED-FOR-AI.md`), the prompts copied to the assistant (`promptSchedule`, `promptSkeleton`, `promptChapter`), JSON keys and the names of tools (`.agents`) stay as they are.
- English changes only where it says « agent »: « your assistant », « Import / Assistant ».
- Out of scope, replaced by steps 5 and 6: `desktop/wizard.js`, `desktop/wizard.html`, `landing/`. No desktop release before step 5.

## Review Focus

- A formal form without « vous », such as « Faites » or « Reposez-vous »: refused by the test (Task 1).
- A text built outside the dictionary, in the planner, an error or the desktop menus: covered (Tasks 1 and 3).
- A longer label on a phone or in the sidebar: not cut, nothing overflows (Task 4).
- « L'assistant de configuration » read as the student's own assistant: say « la configuration » (Task 3).
- « Ton erreur », « ton énergie »: « ton » before a feminine word that starts with a vowel (Task 2).

### Task 1: The test that keeps the tone

**Files:**
- Create: `scripts/test-tone.ts`, added to `npm test` after `test-i18n.ts`

- [ ] **Step 1: Write the test.** It reads `fr` (flattened, without the three prompts) and, line by line, the source of `src/utils/scheduleEngine.ts`, `src/utils/planner.ts`, `src/store/courseStore.tsx`, `src/store/useStudyStore.tsx`, `desktop/capture.js` and `desktop/main.cjs`. It lists every line at fault at once, with its key or its file and line.

```ts
const word = (list: string) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, 'iu');
const FORMAL = word('vous|votre|vos|vôtres?|(?:re|dé)?faites|(?:re)?dites|êtes|(?!(?:chez|assez|nez|rez)(?!\\p{L}))\\p{L}+ez');
const AGENT = word('agents?|IA');                                      // dictionary
const FRENCH_AGENT = /(?:votre|ton|mon|un|des?|l’|d’)\s?agents?|Importer \/ Agents/i;  // source files, which also hold English

for (const bad of ['Faites un quiz', 'Refaites tes erreurs', 'Reposez-vous', 'Fêtez la fin', 'Vous êtes prêt', 'votre note']) assert.match(bad, FORMAL);
for (const good of ['chez toi', 'Assez dormi', 'Fais un quiz', 'Note ta journée']) assert.doesNotMatch(good, FORMAL);
```

- [ ] **Step 2: Run** `npx tsx scripts/test-tone.ts`. Expected: fail, about 60 dictionary keys and 50 source lines listed. Do not commit before Task 3.

### Task 2: The dictionary

**Files:**
- Modify: `src/i18n/fr.ts`

- [ ] **Step 1: Turn every listed text to « tu »**, word for word where possible. These are not word for word:

| Key | Text |
|---|---|
| `importPrompts`, `importAgents` | Importer / Assistant |
| `workspaceConflictBody` | Ton assistant a modifié le fichier de l’espace, et Tiwi contient des changements qui n’y sont pas. Quelle version gardes-tu ? |
| `workspaceUseFile` | Prendre celle de mon assistant |
| `emptyAskAgent` | Préparer mes cours avec mon assistant |
| `synthesisPack` | Pack de synthèse pour ton assistant (.md) |
| `whatDidYouStudy` | Qu’as-tu étudié ? |
| `reflectionPlaceholder` | Qu’est-ce qui est passé ? Qu’est-ce qui a été difficile aujourd’hui ? |
| `pinnedAria` | Fixé par toi |
| `shortNote` (exam) | Pour les questions à réponse courte, évalue-toi ci-dessous pour mettre à jour ton score final. |
| `title` (import) | Importer des cours et des prompts pour ton assistant |
| `dropSub` (start) | Fichiers préparés par ton assistant (le texte et les balises ```json sont retirés) |
| `tipBody` (end) | Pour les gros cours, utilise plutôt l’application de ton assistant (Claude Desktop, ChatGPT, Gemini…) qu’un onglet de navigateur. |
| `step3Desc` (end) | joins ce seul fichier dans l’application de ton assistant pour obtenir un guide de révision ciblé sur tes points faibles. |

- [ ] **Step 2: Run** `npx tsx scripts/test-i18n.ts` (placeholders and keys still match). Expected: pass. The tone test lists no dictionary key.

### Task 3: The planner, the errors and the desktop app

**Files:**
- Modify: `src/utils/scheduleEngine.ts` (`SE_TEXT.fr`), `src/utils/planner.ts` (`SUBTITLES`, `PLAN_TEXT`), `src/store/courseStore.tsx`, `desktop/capture.js` (French), `desktop/main.cjs` (`dt` table, French)

- [ ] **Step 1: Turn them to « tu ».** Not word for word:

| Where | Text |
|---|---|
| `arriveEarlySub` | Arrive tôt, reste au calme |
| `clearHeadSub` | Aère-toi l’esprit |
| `takeBreathSub` | Souffle un coup après {code} |
| `quickReflectSub` | Ajoute une courte note si tu veux |
| `review`, own notes (planner) | Dis ce dont tu te souviens, puis vérifie dans tes notes |
| `reinforce`, own notes (planner) | Reprends ce qui t’a semblé difficile |
| `multiExamNote` | {n} examens aujourd’hui : gère ton rythme et repose-toi entre les épreuves. |
| `errRunWizardFirst` | Lance d’abord la configuration pour créer ton dossier d’étude. |
| Capture, last steps | … joins … à ton assistant (Claude, ChatGPT ou Gemini). / … depuis l’onglet Importer / Assistant dans Tiwi. |

- [ ] **Step 2: Run** `npm test`, `npm run typecheck` and `npm run build`. Expected: all pass, the tone test included. A change in a test's expected text is allowed only for a text of this plan.
- [ ] **Step 3: Commit**: `Say tu and ton assistant in the French app`.

### Task 4: Read it as a student

- [ ] **Step 1: Read the whole French diff aloud once**: agreement, « ton » before a vowel, the gender rule, non-breaking spaces and curly apostrophes kept.
- [ ] **Step 2: On the preview of the pull request**, in Chrome at 390 and 1280 px, French: home, schedule, a day's report, a course, review, mistakes, import, calendar link. No text cut, no overflow, no « vous » in the page text. English: same text as on the live app, except « assistant ».
- [ ] **Step 3: One fresh review** of the branch, then the pull request is ready for Matteo.
