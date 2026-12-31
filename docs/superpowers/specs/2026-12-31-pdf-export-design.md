# PDF export (31/12/2026)

**Goal**: the student takes a chapter, a written summary or a whole course on paper or on their tablet. One touch, no
setting. Mock-up approved on 31/12.

**The document**: course code and chapter title; each section with its text (restyled when there is one), formulas,
figures, source line and key points; then the course's exercises and quiz. Every answer and solution is at the end, on
its own page. A whole course adds the formula sheet when it has one.

**Interactive blocks on paper**: a question to reveal keeps only the question, an ordering shows the steps shuffled with
boxes, a curve is drawn still. Their answers join the others at the end.

**Where**: « PDF » in the section strip of a chapter, « Cours en PDF » in the course page, « Résumé en PDF » under a
summary. Desktop: « Save as » then `printToPDF`. Web: the print dialog. Nothing is generated for the export.

**Approaches**: a print view of the same HTML, printed by Electron or the browser (chosen: formulas and figures come out
as on screen, no dependency). A PDF library drawing the text itself was set aside: it would render formulas and figures
a second time.

**Not in this step**: flashcards, glossary, the student's notes and highlights.

**Tests**: the print view and the paper blocks; one real PDF made and read page by page.

A summary is printed as it was written: its own check questions keep their answers in place.
