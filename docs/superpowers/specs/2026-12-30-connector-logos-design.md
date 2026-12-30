# Connector logos, and the seams for the next steps (30/12/2026)

**Goal**: an assistant or a service is recognised at a glance. Nothing else changes on screen.

**Files**: `src/components/logos.ts` (marks and their source), `ServiceLogo.tsx` on each side, the connections and
assistant screens of the exam mode, the import screen.

**Rules**: marks are copied into the repository, never loaded from elsewhere; the name is always written next to the
mark; a service without a usable mark keeps its name alone. Not included: Goodnotes and OneDrive (no mark in
`simple-icons`), Moodle and Chrome (their trademark rules).

**Seams, no visible change** (agreed so that the one-app work keeps `api.ts`, `coach.ts` and the wizard):
routes of later steps live in `sprint/server/extra-routes.ts`; `grade()` accepts pages; a course may carry a style that
changes its summaries (none is set anywhere yet).

**Tests**: `sprint/scripts/logos.test.ts`, `sprint/scripts/seams.test.ts`, `npm run validate` on both sides.
