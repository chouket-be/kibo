# Home outside the study period, new cards and past exams

Status: direction agreed by Matteo on 29 December 2026; screens to approve on a demo before merge.

## Problems

- After the last day of the session, the home keeps showing the last planned day.
- A card never seen counts as "due". Importing a course fills the counter with work nobody owes.
- Once an exam is over, its course stays among the active ones and its cards and mistakes keep being asked.

## Rules

1. **Past exam**: the exam date is before today, or it is today and its end time has passed. Without a date (TBA) an exam
   is never past. Without a readable time it is past from the next day. One function decides, everywhere.
2. **Due card**: rated at least once and its date has come. **New card**: never rated. They are counted apart.
3. A course whose exam is past leaves every global count (cards due, new cards, mistakes) and the global review. Nothing is
   deleted: its page, cards, mistakes and exam stay reachable, and a new exam date brings it back.

## Screens

- **Home, session over** (today is after the period, or every course has a past exam): the main card says the session is
  over. Main button: prepare the next session (`#/session`). Second: continue the last chapter, if any. No planned block.
  If a course still has an exam ahead, the card names the nearest one with its countdown, and the main button extends
  the session (`#/session`).
- **Home, before and during**: as today. "Continue" never proposes a chapter of a past exam when another course is active.
- **Home, cards**: "Review the cards · n to review" when some are due; otherwise "Discover n new cards" when some are new.
- **Home and sidebar, courses**: active courses first; courses with a past exam in a closed group "Past exams".
- **Review**: opens on due cards, or on new cards when none is due. The badges of the sidebar and the phone bar count due
  cards only.
- **Error notebook**: "All" holds the active courses; a past course keeps its own filter button.

## Must never happen

- Lost progress, or a stored value changed by this work: everything is computed when shown.
- A change in the plan made by the planner.
- A student whose exams are all undated told that the session is over before the end of the period.

## Tests

`scripts/test-exam-status.ts`: past, today before and after the end time, today without time, TBA, invalid date, retake with a
new date; due and new cards apart; past courses left out of the counts; session over by period, by exams, mixed with TBA,
no course.
