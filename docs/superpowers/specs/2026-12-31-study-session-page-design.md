# Study session page

Status: approved by Matteo on a mock-up on 31 December 2026, then built.

## Problem

A planned session names precise work ("Redo your errors, then read the weak sections again"), but its link only
opens a tab of the whole chapter. "Reinforce" opens the full quiz.

## Approaches

- **A full work page** (chosen): the session is done on its own page, with only the items that matter.
- A start page, then the chapter (rejected): the work would happen among all the tabs and all the content.

## Screens

- **Programme**: purpose, time, reason, and the numbered steps with what each holds. "Start", or "Resume" when a
  session is running. A link to the whole chapter.
- **Step**: steps on top, only the chosen items, then the next step. "Leave the session" in the header. The header
  shrinks to the breadcrumb and the title.
- **Summary**: what was redone, answered and read, what was not, then back to the planning.

## A calm page

As in the first version: no menu, no tab bar, one centred column, the steps as plain text tabs, one item at a time,
"Ask" in the corner. The summary written by the agent opens from the programme and from the reading step, for the
student's own courses too: the window sends the text of the chapter.

The summary is read in a window over the page, opened from any step, as in Sprint: closed with its button, Escape or
a click beside it, and opened again at the same line.

## Answering an exercise

The pages, files, Goodnotes notebook, phone and dictation of `Answer` only exist on exercises the agent writes. A
course of the student's own has none: no way to answer at all on the desktop. Course exercises get the same answer
area, on the session page and on the chapter page.

- The agent marks the answer against the course solution. The mark counts in the progress, and feeds the student's
  profile and the agent's memory note of the chapter, like a generated exercise.
- "Grade myself" stays, closed, for a student who does not want a correction.
- The web version keeps marking by the student's assistant.

## Content rules

| Purpose | Steps, in order |
|---|---|
| reinforce | failed then helped exercises, missed questions, weak sections, due cards |
| learn | unread sections, exercises, cards, explain*, quiz |
| practice | exercises, cards, quiz |
| review | due cards, quiz (missed first), exercises to redo |
| oral-prep, exam-warmup | cards, oral* / cards |

\* only with the assistant.

- A weak section holds missed questions or failed exercises; the most hit first, 3 at most. Otherwise unread ones.
- Limits: all failed exercises for reinforce, 3 otherwise; 5 questions, or every missed one up to 10; 20 cards.
  Missed first, then never tried, then the rest.
- An empty step is not shown. When all are empty, the session offers every section.
- The list is fixed when the student presses Start. It lives in `sessionStorage`; the saved progress does not change.
- A step is ticked when all its items were worked on since the start, or when passed.
- "Finish" marks the planned session done only if something was worked on.

## Must never happen

- A change in the student's saved data, or a migration.
- A session marked done without any work.
