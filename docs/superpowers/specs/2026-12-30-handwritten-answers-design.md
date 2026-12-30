# Answering by hand, and being marked (30/12/2026)

**Goal**: in an exercise or a mock exam, add a photo, a PDF or a document, check what was read, get marked with a
return on one's own answer. Inside the existing screens: no new tab, no new place to learn.

**Flow**: add (button, drop, paste) → "Lire ma page" → the transcription next to the page, corrected line by line →
mark, with what is right, what is missing and how to write it next time, then the model answer.

**Rules**: handwriting works at once; two sheets to copy are offered to improve the reading and are never required;
every correction teaches the next reading. A typed document is read as text. A drawing is shown to the marker. Pages
stay on the computer and go only to the chosen agent, which the screen says.

**Files**: `sprint/server/{handwriting,sheets,extra-routes}.ts`, `src/exercises/{Answer,Transcript,Writing,MarkView}.tsx`.
Ported from the earlier exam tool (`handwriting`, `Transcript`), for the three agents.

**Not in this step**: the course's own exercises (they have no marking grid yet), the followed notebook and the phone
(next step), HEIC files.

**Tests**: `sprint/scripts/handwriting.test.ts`, a walk in the real window, one reading with a real agent.
