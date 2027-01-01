# Save Migrations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a student who updates Tiwi keeps their progress when the saved format changes.

**Architecture:** one pure module converts a save step by step; every reader of a save goes through it. Writers refuse
to replace a save of a newer version.

**Tech Stack:** TypeScript, tests run by `tsx` (`npm test`). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-31-save-migrations-design.md`

## Global Constraints

- The format stays at version 1: `MIGRATIONS` ships empty, no visible change today.
- A save of a newer version is never written over, merged or pushed.
- A save without `version` counts as version 1.
- Scope is the progress (`StudyPersistedState`) only.
- Public repository: test data is made up.
- UI text in `src/i18n/fr.ts` and `en.ts`; French says « tu ».

## Review Focus

- Opening an older Tiwi on a newer save: nothing on screen or on disk may replace it (Task 2).
- "Save my courses and progress" while blocked: exports the stored newer save, not an empty one (Task 2).
- A conversion step that throws: the stored save is left as it was (Task 1).
- Two computers on different versions sharing a folder (Task 4).
- A sync record of a newer version must not be read as corrupted and overwritten (Task 3).

---

### Task 1: The conversion chain

**Files:** Create `src/store/migrations.ts`, `scripts/test-migrations.ts`. Modify `src/store/state.ts`.

**Interfaces (produces):**
- `type Step = (old: Record<string, unknown>) => Record<string, unknown>`
- `const MIGRATIONS: Step[] = []` (index 0 converts 1 to 2); `const SAVE_VERSION = MIGRATIONS.length + 1`
- `versionOf(raw: unknown): number`
- `isNewer(raw: unknown, steps = MIGRATIONS): boolean`
- `migrate(raw: Record<string, unknown>, steps = MIGRATIONS): Record<string, unknown>`; throws on a newer save.
- In `state.ts`: `withDefaults(saved)` calls `migrate` first; `loadState(key)` and `saveState(state, key)` keep their signatures. `StudyPersistedState.version` becomes `number`, default `SAVE_VERSION`.

- [ ] **Step 1: Write the failing tests** (same `test` helper as `scripts/test-saved-data.ts`, with its `localStorage` stub)

```ts
const steps: Step[] = [(s) => ({ ...s, renamed: s.old }), (s) => ({ ...s, twice: s.renamed })];
assert.deepEqual(migrate({ version: 1, old: 'a' }, steps), { version: 3, old: 'a', renamed: 'a', twice: 'a' });
assert.equal(migrate({ old: 'a' }, steps).version, 3);                  // no version = 1
assert.equal(isNewer({ version: 2 }, []), true);
assert.throws(() => migrate({ version: 2 }, []));

const newer = JSON.stringify({ version: 99, readSections: { a: true } });
store.set('k', newer);
saveState(DEFAULT_STATE, 'k');
assert.equal(store.get('k'), newer);                                    // never written over
assert.deepEqual(loadState('k'), DEFAULT_STATE);
```

Also, with a step pushed onto `MIGRATIONS` for the test and popped after: `loadState('k')` writes the original text to
`k:before-v1` once (a second load keeps the first copy); a step that throws leaves `store.get('k')` unchanged after
`loadState` then `saveState`.

- [ ] **Step 2:** Run `npx tsx scripts/test-migrations.ts`; expected: fails, module missing.
- [ ] **Step 3:** Implement. `saveState` writes nothing when the stored text `isNewer`, or is older and cannot be converted.
- [ ] **Step 4:** Run `npm test && npm run typecheck`; expected: pass, `saved-v2.2.1.json` unchanged.
- [ ] **Step 5:** Commit `feat: convert older saves step by step`.

### Task 2: Import, export and the message

**Files:** Modify `src/store/useStudyStore.tsx`, `src/store/profile.ts` (`readBackup`), `src/App.tsx`, `src/i18n/fr.ts`,
`src/i18n/en.ts`. Test in `scripts/test-migrations.ts`.

**Interfaces (consumes):** `isNewer`, `migrate`. **Produces:** `saveIsNewer: boolean` on the study context.

- [ ] **Step 1: Failing tests:** `readBackup` returns `null` for `{version: 99, catalog: {courses: []}}` and a converted
  object for an older one; `backupText` is not used when the stored save is newer (export returns the stored text:
  extract `exportText(key, fallback: () => string): string` into `state.ts` and assert on it).
- [ ] **Step 2:** Run; expected: fail.
- [ ] **Step 3:** `importProgressJSON` replaces `parsed.version !== 1`: newer gives the "update Tiwi" error, other invalid
  values keep today's message. While `saveIsNewer`: no sync, no engine import, and `App.tsx` shows a `role="alert"` block.
  Copy (fr): « Ta progression vient d’une version plus récente de Tiwi. Mets Tiwi à jour : rien n’a été modifié. »
  Copy (en): "Your progress comes from a newer version of Tiwi. Update Tiwi: nothing has been changed."
- [ ] **Step 4:** `npm test && npm run typecheck`; then in a browser put `{"version":99}` under `tiwi:sample:v1`, reload:
  the message shows and the stored text is unchanged.
- [ ] **Step 5:** Commit `feat: keep a save from a newer Tiwi untouched`.

### Task 3: Online sync

**Files:** Modify `functions/api/sync.ts`, `src/store/useCloudSync.ts`. Test in `scripts/test-sync.ts`.

**Interfaces (consumes):** `isNewer`. The server does not convert: it compares version numbers only.

- [ ] **Step 1: Failing tests** with the existing KV stub: a stored version 2 is returned by GET without
  `corrupted_remote`; a PUT of version 1 over it answers 409 `{ error: 'newer_version', data }`, with or without
  `baseUpdatedAt`, and KV is unchanged; a PUT of version 2 over version 1 is accepted; version `0`, `1.5` and `"1"` answer 400.
- [ ] **Step 2:** Run `npx tsx scripts/test-sync.ts`; expected: fail.
- [ ] **Step 3:** `isValidStatePayload` and `parseStoredState` accept any integer `version >= 1`. In `useCloudSync`,
  remote data (GET or 409) that `isNewer` stops the sync: no merge, no push, status `local`.
- [ ] **Step 4:** `npm test && npm run typecheck`; expected: pass.
- [ ] **Step 5:** Commit `feat: sync never replaces a newer format with an older one`.

### Task 4: Desktop engine

**Dropped during execution (31/12):** the engine has its own format (`sprint/src/store`) and `desktop/engine-proxy.cjs`
closes `PUT /api/sync` to Tiwi. Only the note on how to add a version is kept.

**Files:** Modify `sprint/server/api.ts` (`PUT /api/sync`), `sprint/server/store.ts` (`saveProgress`),
`sprint/server/backup.ts` (progress merge). Test: `sprint/scripts/save-version.test.ts`, run as the other tests there.

**Interfaces (consumes):** `isNewer`, `migrate`, `versionOf`.

- [ ] **Step 1: Failing tests** on temporary folders: a PUT older than the stored progress changes nothing; a PUT that
  `isNewer` is refused with « Mets Tiwi à jour. »; `saveProgress` over an older version keeps
  `backup/progress-before-v1.json`; the folder merge leaves both `progress.json` untouched when either side is newer,
  and converts both sides before `mergeStates` otherwise.
- [ ] **Step 2:** Run; expected: fail.
- [ ] **Step 3:** Implement with the functions of Task 1.
- [ ] **Step 4:** `npm test && npm run typecheck && npm --prefix sprint test && npm run desktop:test`; expected: pass.
- [ ] **Step 5:** Add at the top of `migrations.ts` how to add a version: one step in `MIGRATIONS`, new fields added to
  `ALLOWED_STATE_KEYS` and `MAP_STATE_FIELDS`, one fixture in `scripts/fixtures/`. Commit `feat: desktop keeps newer saves`.
