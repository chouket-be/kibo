# Reporting a wrong card, quiz question or exercise (31/12/2026)

**Goal**: a student who doubts an item has it checked against the course at once, and stops learning what is wrong.
Desktop app only, courses written by the assistant. Status: waiting for approval.

**Flow**: « Signaler une erreur » (with the answer of a card, under a quiz question or an exercise), an optional line
saying what is wrong, then the assistant reads the chapter's sections and material and answers one of three ways:

- **corrected**: applied at once, shown before and after with the page;
- **removed**: the course does not let one answer it;
- **confirmed**: the reason and the page; the student may still remove it.

A corrected item gets a new number, so that it comes back as never seen: what was learnt was wrong. A removed number is
never given again (`keepIds`).

**Approaches**: the item alone checked with the chapter (chosen: quick, small request); the whole chapter checked again as
when files change (slow, costly); removal without a check (loses good items).

**Where**: `sprint/server/prepare.ts` (the check), `coach.ts` (exercises), a route in `extra-routes.ts`, the card, quiz
and exercise screens.

**Not in this step**: the sample course and courses imported as a package; undoing a correction.
