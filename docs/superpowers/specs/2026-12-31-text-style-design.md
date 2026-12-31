# The style of the text (31/12/2026)

**Goal**: the student asks for a lesson or summary that is shorter or more detailed, simpler or deeper, with fewer or
more figures and interaction, for one chapter or a whole course. Mock-up approved on 31/12.

**How**: the chapter as written is never changed. A restyled text of each section is kept beside it (`data/styled/`) and
shown in its place, so exercises, cards, results and the highlights of the original are untouched. All four settings on
« normal » removes it: exactly today's text. A chapter prepared again falls back to its new original.

**Blocks**: figures and interaction are data in fenced blocks (`kibo-flow`, `kibo-timeline`, `kibo-curve`,
`kibo-reveal`, `kibo-order`), drawn by Kibo. No code comes from the assistant. A malformed block shows as text.

**Differences from the mock-up**: no instant preview (it would cost a request per try); no page extract figure.

**Where**: `sprint/server/style.ts`, routes in `extra-routes.ts`, the default style note of `coach.ts`,
`src/components/blocks.ts`, `src/engine/TextStyle.tsx`, the lesson tab.

**Tests**: `sprint/scripts/style.test.ts`, `scripts/test-blocks.ts`.
