# Automatic Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each merge into `main` puts the public page and the web app online, and each pull request gets its own address.

**Architecture:** One script assembles a folder `site/`: the content of `landing/` at the root, the built app under `app/`. The existing `Check` workflow builds it once; a second job uploads that same folder with Wrangler to the Pages project `tiwi`, created by direct upload.

**Tech Stack:** Node 22, `tsx` test scripts, GitHub Actions, Wrangler 4.177.0 through `npx`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-29-public-page-design.md`, section "Going online".

## Global Constraints

- The present public page does not change. The app at `/app/` is not linked from it.
- No server function is deployed: `functions/` never reaches `site/`, and Wrangler runs from inside `site/`.
- Nothing goes online unless every check passes.
- Pages project `tiwi`, production branch `main` (read from Cloudflare on 29 December 2026).
- A branch name never enters a shell command as text: it goes through an environment variable.
- The checks run with read access only; the Cloudflare secrets exist only in the deployment job.

## Review Focus

- A pull request from a fork: checks run, no deployment, no red cross (Task 3, condition of the job).
- An unknown address or a missing function: a real 404, not the home page (Task 1).
- The app opened at `/app/` with its scripts, fonts, offline worker and security headers (Tasks 1 and 4).
- Two merges close together: the older one never replaces the newer one (Task 3, `concurrency`).
- A student with work saved by v2.2.1 opens the new version: everything is still there (Task 2).

### Task 1: Assemble the site

**Files:**
- Create: `scripts/build-site.mjs`, `scripts/test-site.ts`, `landing/404.html`
- Modify: `package.json` (scripts), `.gitignore` (add `site/`)

**Interfaces:**
- Produces: `buildSite({ landing, dist, out }: { landing: string; dist: string; out: string }): void` and `appHeaders(text: string): string`, both exported; run directly, the script uses `landing/`, `dist/` and `site/`. npm scripts `site:build` (`npm run build && node scripts/build-site.mjs`) and `test:site`.

- [ ] **Step 1: Write `scripts/test-site.ts`**, in the style of `scripts/test-workspace.ts`, on temporary folders:

```ts
test('the rules of the app apply under /app only', () => {
  assert.equal(appHeaders('/*\n  X-A: 1\n\n/sw.js\n  B: 2\n'), '/app/*\n  X-A: 1\n\n/app/sw.js\n  B: 2\n');
});
test('the page is at the root and the app under app/', () => {
  // landing: index.html, 404.html; dist: index.html, sw.js, _headers. `out` already holds old.txt.
  assert.equal(read('index.html'), 'page');
  assert.equal(read('app/index.html'), 'app');
  assert.ok(exists('404.html') && exists('app/sw.js') && exists('_headers'));
  assert.ok(!exists('app/_headers') && !exists('old.txt') && !exists('functions'));
});
test('a missing build stops everything', () => {
  assert.throws(() => buildSite({ landing, dist: 'nowhere', out }), /npm run build/);
});
test('a landing folder named app is refused, it would be overwritten', () => {
  assert.throws(() => buildSite({ landing: withApp, dist, out }), /app/);
});
```

- [ ] **Step 2: Run** `npx tsx scripts/test-site.ts`. Expected: fails, `build-site.mjs` not found.
- [ ] **Step 3: Write `scripts/build-site.mjs`** with the two functions above. `appHeaders` prefixes with `/app` every line that starts with `/`. Cloudflare reads `_headers` at the root only, so `app/_headers` is moved, not copied.
- [ ] **Step 4: Write `landing/404.html`**: same head and header as `landing/index.html` with absolute paths (`/assets/…`, `/landing.css`), title « Cette page n’existe pas », one button « Revenir à l’accueil » to `/`, and the same sentence in English below. No script except `/theme.js`.
- [ ] **Step 5: Run** `npx tsx scripts/test-site.ts`, then `npm run site:build && ls site site/app`. Expected: tests pass; both folders hold an `index.html`.
- [ ] **Step 6: Add** `tsx scripts/test-site.ts` to `npm test`, and commit: `Assemble the public page and the web app in one folder`.

### Task 2: Keep the work saved by the previous version

**Files:**
- Create: `scripts/fixtures/saved-v2.2.1.json`, `scripts/test-saved-data.ts`
- Modify: `package.json` (`npm test`)

**Interfaces:**
- Consumes: `loadState(storageKey)` from `src/store/state.ts`, `chooseCatalog(saved, null, false)` from `src/store/catalog.ts`.
- Produces: the fixture `{ state, catalog }`. Each later release adds its own file; none is ever edited.

- [ ] **Step 1: Write the fixture** from the types at tag v2.2.1 (`git show v2.2.1:src/store/state.ts` and `:src/store/courseStore.tsx`): invented data, two courses, and at least one entry in every record of `StudyPersistedState`.
- [ ] **Step 2: Write the test**, with a minimal in-memory `localStorage` on `globalThis`, for every file `scripts/fixtures/saved-*.json`:

```ts
const kept = loadState('tiwi:old:v1');
for (const [field, value] of Object.entries(fixture.state)) assert.deepEqual(kept[field], value, field);
const desk = chooseCatalog(fixture.catalog, null, false);
assert.deepEqual([desk.isCustom, desk.courses.map((c) => c.id)], [true, fixture.catalog.courses.map((c) => c.id)]);
assert.equal(desk.term.storageKey, fixture.catalog.term.storageKey);
```

- [ ] **Step 3: Run** `npx tsx scripts/test-saved-data.ts`. Expected: pass. A field that differs is a real loss: stop and report it, never adapt the fixture. An intended conversion is written down in the test, field by field.
- [ ] **Step 4: Prove the test**: rename `sm2Cards` in the loaded copy, see it fail, put it back.
- [ ] **Step 5: Add** it to `npm test`, and commit: `Check that saved work survives an update`.

### Task 3: Put it online

**Files:**
- Modify: `.github/workflows/ci.yml`
- Create: `docs/deployment.md`

**Interfaces:**
- Consumes: `npm run site:build` (Task 1). Secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

- [ ] **Step 1: In the job `check`**, replace `npm run build` with `npm run site:build`, then upload `site/` as the artifact `site` (`actions/upload-artifact`, `if-no-files-found: error`, kept 7 days).
- [ ] **Step 2: Add the job `deploy`**:

```yaml
  deploy:
    needs: check
    # The secrets are not given to forks nor to Dependabot.
    if: github.event_name == 'push' || (github.event.pull_request.head.repo.full_name == github.repository && github.actor != 'dependabot[bot]')
    runs-on: ubuntu-latest
    concurrency:
      group: deploy-${{ github.head_ref || github.ref_name }}
      cancel-in-progress: false
    environment:
      name: ${{ github.event_name == 'push' && 'production' || 'preview' }}
      url: ${{ steps.pages.outputs.url }}
    steps:
      - uses: actions/download-artifact@<current major>
        with: { name: site, path: site }
      - id: pages
        working-directory: site
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          BRANCH: ${{ github.head_ref || github.ref_name }}
          COMMIT: ${{ github.event.pull_request.head.sha || github.sha }}
        run: |
          set -o pipefail
          npx --yes wrangler@4.177.0 pages deploy . --project-name=tiwi --branch="$BRANCH" --commit-hash="$COMMIT" | tee ../out.txt
          echo "url=$(grep -oE 'https://[a-z0-9.-]+\.pages\.dev' ../out.txt | tail -1)" >> "$GITHUB_OUTPUT"
```

  A pull request whose branch is called `main` would reach production: before the upload, a step stops when `GITHUB_EVENT_NAME` is `pull_request` and `BRANCH` is `main`. Take the current major of each action from its releases page. For a merge, a step first compares `github.sha` with the head of `main` (`git ls-remote`) and skips the upload when a newer one exists.

- [ ] **Step 3: Run** `actionlint` on the file if present (`command -v actionlint`), otherwise read it with a YAML parser. Expected: no error.
- [ ] **Step 4: Write `docs/deployment.md`**, under 40 lines: what goes online and when, where the address of a pull request is shown, how to restore the previous deployment in Cloudflare, how to replace the token.
- [ ] **Step 5: Commit**: `Put the site online after each merge`.

### Task 4: Prove it

- [ ] **Step 1: Locally**, `npx --yes wrangler@4.177.0 pages dev site`, then with Chrome at 390 px and 1280 px: `/` as before; `/app/` opens with no failed request and no console error; `/app` leads to `/app/`; `/nothing` and `/app/api/calendar` answer 404; `/app/` carries the `Content-Security-Policy`; `/app/` opens again with the server stopped.
- [ ] **Step 2: Matteo** creates the token (Cloudflare, "Account / Cloudflare Pages / Edit", this account only) and stores both secrets with `gh secret set`, so no agent sees them.
- [ ] **Step 3: Open the pull request.** Expected: both jobs green, an address shown on it, and the checks of Step 1 pass there. Matteo opens it on his iPhone.
- [ ] **Step 4: After Matteo merges**: `tiwi.chouket.be` shows the same page as before, `/app/` opens, `/nothing` answers 404.
