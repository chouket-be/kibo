# One complete setup, on the web and in the desktop app

Status: approved by Matteo on 29 December 2026.

## Why

Students start Kibo at any moment of the year and should have nothing left to configure once inside. Today the web version
has no setup: it opens on a sample course. The desktop wizard asks for neither the timetable, the rest days, the meals nor
the commute of each campus, although the planner already uses them. The answers are also the start of a student profile
that will grow from term to term.

## Goals

- Six short screens, phone first, ending on a real week the student finds feasible.
- The same setup everywhere. The student's own assistant is strongly recommended, never required.
- The answers last longer than the term.

## Not now

- A profile that adapts by itself from term to term (Vikunja 358), and an assistant built into the app (357).
- Accounts, sync, and calendar links in the web version.

## Must never happen

- An existing student sent back to the setup, or losing courses or progress.
- A dead end: every screen can be passed or left, and the student finds their answers again when they come back.
- A question whose answer changes nothing.

## Approaches

- **A. One setup inside the app, replacing the desktop wizard. Chosen by Matteo**: one thing to maintain, more work first.
- B. A new one for the web only: faster, but two to maintain, and the downloaded app stays incomplete.
- C. A conversation led by the assistant: very personal, useless without one.

## Screens

Mock-up: `.superpowers/brainstorm/wizard-a/site` of the main checkout (local file). Texts say « tu » and « ton assistant ».

| Screen | Asks | Used for |
|---|---|---|
| 1 Tu en es où dans tes études ? | studies, year, start and end of the term | period; level of the content made by the assistant |
| 2 Ton horaire de cours | `.ics` file, or by hand, or later | fixed events, campuses, names of the courses |
| 3 Et en dehors des cours ? | commute per campus found, rest days, job and sport, meals (folded) | fixed events, commute, rest days |
| 4 Ton rythme à toi | best moment, length of concentration, daily maximum | place, length and number of sessions |
| 5 Qui range tes cours ? | the assistant (selected, « Vivement conseillé ») or the student | courses and chapters |
| 6 Cette semaine te semble tenable ? | yes, or a lighter week | daily maximum and end of the day |

- **Screen 2 by hand**: name, day, start, end, campus; the same small form as « + Ajouter » on screen 3.
- **Screen 5 with the assistant**: one message to copy, holding the answers and the format expected. « Voir le message »
  shows what leaves Kibo before it is copied. The answer is pasted or dropped as a file; an invalid one gives a message to
  copy back to the assistant. The setup answers win over any schedule in that answer. The student may go on without waiting
  and paste it later from the home. Its chapters have no content yet: they are studied from the student's own notes, so
  they get sessions at once. An answer adds to the courses already there and never removes what the student typed.
- **Screen 5 alone**: the courses found in the timetable, each to complete with the existing course form.
- **Screen 6**: the week comes from the real planner. It shows the most the week can hold
  (« jusqu’à 12 h d’étude »), as the real sessions depend on the courses and the exams. « Alléger »
  lowers the daily maximum by one step and frees the evenings; it can be repeated and undone.
- **Before, on iPhone and iPad in Safari**: how to add Kibo to the home screen. The app there does not see what was done in
  Safari, so it comes first. It can be passed.
- **Desktop only**: screen 1 shows the folder chosen by default, with « Changer ». Screen 5 keeps what the present wizard
  does: installing the Kibo instructions for Claude Code, Codex and the others, and collecting files from Moodle.

## When it opens

- No saved courses and no workspace: the setup opens. « Voir un exemple » leads to the sample.
- Courses already there: never by itself. The settings of the session open the same screens, filled in.
- Setup left halfway: it opens again on the same screen, unless the timetable or the profile changed since in another way.

## Data

- The profile (studies, year, commute, rest, rhythm, meals, regular activities) is a record of its own, with a version
  number, apart from the term. The term is built from it. A new term starts from the last profile.
- On desktop it is also a file in the workspace, so the assistant can read it. It is part of the backup export.
- Each term remembers the activities and meals the profile put in it. They are the ones to replace next time: the profile
  may have changed since, through a restored backup or another term, and a sport given up must not stay as a class.
- Calendar links keep their rule: never in the profile, an export, a message or a file.

## Planner changes

- **Best moment**: within the daily maximum, sessions take free time in the preferred part of the day first.
- **30 minute sessions**: the engine ignores free time under 45 minutes; the limit becomes the length chosen.
- Without these answers, every existing plan stays exactly the same.

## Data on an iPhone

WebKit has announced that Safari deletes what a site stored after seven days of Safari use without a visit, and that an app
on the home screen has its own counter. Reports differ and no current official text settles it. So the app asks the browser
for lasting storage, proposes the home screen, and reminds the student to save a backup when the browser refused. No text
promises that nothing can be lost. To test on a real iPhone, over more than seven days.

## Order of the work

One pull request each, with a preview to open on a phone:

1. Automatic deployment, with the present page unchanged.
2. Profile and planner changes, nothing visible.
3. The French texts of the whole app say « tu » and « ton assistant », like the page and the setup.
4. The setup in the web version, not linked from the page yet. Then 4b, the protection of the data: lasting storage, one
   complete backup with the courses, a reminder, and the home screen on Android.
5. The setup in the desktop app, the old wizard removed, and the notice of a newer version.
6. The new public page. It is merged after the new release, as its buttons need the new files.

## Tests

Profile to term and back; a term saved by the previous version; preferred moment, 30 minutes and lighter week; an existing
plan unchanged; an invalid assistant answer; the setup reopened halfway; no calendar link in the message or the profile.
By eye: 390 px and desktop, light and dark, keyboard only, then a real iPhone.

## Left to the builder

Component names, where the draft is stored, and the exact steps of « Alléger ».
