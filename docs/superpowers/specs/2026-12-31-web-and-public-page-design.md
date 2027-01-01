# Web version and public page (31/12/2026)

Asked by Matteo: make the site more explanatory and more attractive to students, make Tiwi easy to share and to find
(search engines and assistants), and bring the web version up to the desktop app.

## Goals

- A student understands what Tiwi does and how, and can try it before choosing.
- The web version follows the app: the same three setup screens, the same pages, the student's own assistant.
- Copy and paste with the assistant is as short as it can be, and automated wherever possible.
- A shared link looks good, and the site can be found and quoted.

## Must never happen

- A promise Tiwi does not keep today. The new public page goes online after the new web version.
- « IA » or « agent » on a page. ChatGPT, Claude and Gemini are named.
- A student with courses sees a change in their data.
- Tiwi presented as an exam tool only.

## Approaches

- The assistant in the web version: **copy and paste, chosen.** A personal API key was left out (a key kept in the
  browser, weaker protections, few students have one). Agents hosted or paid by use by Chouket stay in the roadmap.
- Look of the public page: **the Tiwi base, livelier, chosen**, over a clean break or two mock-ups to compare.
- Search: **a general home page and separate guides, chosen**, over a home page about the exam period.

- Seen on the mock-up (31/12): the yellow cover stood apart, it is now a pale mint. No demo to play with in the page:
  a silent video made with Chouket Studio (`productions/site/tiwi-hero-loop`, real screens, invented courses).
- Language: `/` is French and `/en/` English. The language is no longer guessed from the browser, or search engines
  would be sent away from the French page.

## Steps

One pull request each.

1. Found and shared, on the current page: `/en/`, `sitemap.xml`, `robots.txt`, `llms.txt`, canonical addresses,
   structured data without ratings, share pictures 1200 × 630, « Envoyer à un ami », repository address and topics.
2. Web setup: `#/start` without the engine (assistant, courses, preparation), sample with dates from today, no JSON in
   sight, lasting storage, a backup that includes the courses. Reuses `setupMessage`, `timetable`, `device` and
   `importSetupAnswer` from the branch `feat/web-setup` (pull request 24, to close afterwards).
3. Assistant by copy and paste: one component, `src/assistant/Handoff.tsx`. It copies the message, opens the
   assistant, reads the pasted answer, and writes the repair message itself. PDF text read on the device
   (`pdfjs-dist`, loaded only then). The desktop screens do not change.
4. New public page: promise, a silent video of a student using Tiwi, how it works, what is in it, with or without an assistant, app or browser,
   questions, send to a friend.
5. Four guides under `/guides/`: blocus planning, revising with ChatGPT or Claude, spaced repetition, importing a
   timetable. French first.

## To check before step 3

Prefilled links of each assistant and their longest length, a very long paste, sharing a PDF from the phone. When a link
does not work, the copied message is the normal way.

## Tests

`npm run validate`, `npm run site:build`, the assembled site at 320, 390 and 1280 px in both themes and languages,
`test-saved-data.ts`, `desktop:test`, then Lighthouse for step 4.
