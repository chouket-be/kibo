# Study Atelier Template

Reusable multi-course exam study platform built with React 19, TypeScript, Vite, KaTeX, SM-2 spaced repetition, adaptive scheduling, error notebook, mock exams, and optional Cloudflare Pages + KV cross-device sync.

See [SCHEMA.md](./SCHEMA.md) for the exact authoring contract used when adding or updating courses throughout a semester.

## Quick start (local)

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

## Customize for a new term

1. Edit `src/term.config.ts` (brand name, term badge, unique `storageKey`, study period dates, optional `chapterWeights`).
2. Copy or replace `src/data/sample-101/` with one folder per course (`meta.ts` + `chapters/chNN.ts`).
3. Register all courses chronologically by exam date in `src/data/index.ts`.
4. Run `npm run validate && npm run build`.

## Incremental mid-term updates

Add new `chNN.ts` files and append them to `CourseMeta.chapters` in `meta.ts` without changing `storageKey` or existing IDs (`courseId`, `chapter.id`, section/quiz/flashcard/exercise IDs). Existing student progress in `localStorage` and Cloudflare KV stays intact.

## Optional Cloudflare Pages deployment + cross-device sync

1. Copy `wrangler.toml.example` to `wrangler.toml` and set your Pages project `name`.
2. Create a KV namespace (`npx wrangler kv namespace create STUDY_SYNC`), uncomment `[[kv_namespaces]]`, and paste its `id`.
3. Protect the Pages project with **Cloudflare Access** so authenticated requests include `Cf-Access-Authenticated-User-Email`. (Without KV or Access, the app runs seamlessly in local-only mode.)
4. Deploy:

```bash
npm run deploy
```

`public/_headers` configures security headers (`X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN` for embedded simulator iframes, `Referrer-Policy`) and immutable caching for hashed assets.
