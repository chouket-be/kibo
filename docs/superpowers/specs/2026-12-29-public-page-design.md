# Public page for students

Status: mock-up reviewed by Matteo on 29 December 2026; this document is to approve before the plan.

## Why

Students should want to use Kibo for themselves. The current page sends them to GitHub and to technical guides, which
scares most of them. Kibo is not an exam tool: it aims to be a platform they trust during all their studies, with a study
plan that is rigorous and feasible whatever their profile, in a calm place to work.

## Goals

- Understood in twenty seconds, with little text, phone first.
- Clear that Kibo is free and open source, and that the student's own assistant is optional but strongly recommended.
- One button that gives the right file for the computer, or opens the web version on a phone.

## Must never happen

- A promise Kibo does not keep today. The block about following the student from year to year stays out until the student
  profile exists.
- A link to a GitHub document or release page. Only one discreet link to the repository, in the footer.
- An installer offered on a phone or a tablet.
- A terminal command in the help.

## Approaches

- **A. Short page, one sentence and one visual per block. Chosen by Matteo**: quick to read, each visual replaced alone.
- B. One screen and a video: less text, but everything rests on the video and the assistant is easily missed.
- C. A scrolling story: the most striking, the longest to produce and the most fragile on a phone.

## Decided by Matteo

- The page says « tu » and « ton assistant », never « IA » or « agent ».
- A small licence page in plain words, on the site.
- Tablets and Chromebooks go to the web version, like phones.
- Visuals come from Studio and Neon. No demo version of the app.
- The page and the web version at `kibo.chouket.be/app/` go online together, once the new setup is ready.

## Content

| Block | Text | Visual |
|---|---|---|
| Cover | Un plan d’étude que tu peux tenir. / Kibo organise tes cours et tes révisions toute l’année, et s’adapte à toi. / Gratuit, open source et sans compte. | A normal week of classes in Kibo, 16:10, picture or silent loop of 6 to 10 s |
| Plan | Rigoureux, mais faisable / Kibo part de ton horaire, de tes trajets et de tes jours de repos. Une séance ratée ? Il la replace. | A missed session finds a new place, 4:3 |
| Place | Un endroit calme, fait pour étudier / Cours, notes, cartes, quiz et examens blancs. Rien d’autre autour. | A chapter, then a card, 4:3 |
| Assistant | Avec ton assistant, Kibo te suit de plus près / With (Vivement conseillé): Il trie tes cours, crée un contenu fait pour toi et adapte Kibo bien plus vite. / Without: Tu tries et tu ajoutes tous tes cours toi-même. Kibo planifie quand même. | Loose files become tidy courses, 4:3 |
| End | Gratuit, et à toi / Le code est ouvert, sous licence Apache 2.0. Tes cours et ta progression restent sur ton appareil. | none |

Footer: Chouket, Licence, GitHub. The English version is written once the French text is approved. Look: the mock-up in
`.superpowers/brainstorm/landing-a/site` of the main checkout (local file), built with the Kibo package only. The theme
follows the device; the theme switch goes away.

## The button

| Device | Button | Second link |
|---|---|---|
| Windows | Télécharger pour Windows | open in the browser |
| Mac | Télécharger pour Mac | open in the browser |
| Linux | Télécharger pour Linux | open in the browser |
| Phone, tablet, Chromebook | Ouvrir Kibo | none |
| Unknown, or no script | Ouvrir Kibo | none |

- An iPad presents itself as a Mac: a Mac with a touch screen counts as a tablet.
- The file starts at once from `releases/latest/download/<name>`, without showing GitHub. This needs file names without a
  version number. A single universal Mac file, because Safari does not tell the processor.
- After the click, a short help for the first launch on that system, and a way to the web version if it is blocked.

## Hosting

- `landing/` stays static, and the built app is added under `app/` when deploying.
- A `404.html` is needed: today every unknown address answers with the home page, so a missing file or function looks fine.
- The function that reads calendar links is not deployed: on an open site it would be a public relay. In the web version a
  timetable comes from an `.ics` file. The app must say so clearly.

## Going online (agreed by Matteo on 29 December 2026)

- Each merge into `main` puts the page and the web version online, only when the checks pass. Unfinished work stays hidden.
- Each pull request of the repository gets its own address to open on a phone; it has its own data, apart from the real site.
  Pull requests from forks get none, since they cannot read the secrets.
- Going back means restoring the previous deployment in Cloudflare.
- The `kibo` Pages project was created by direct upload, which Cloudflare cannot turn into its Git link. A GitHub workflow
  therefore uploads the folder with Wrangler. It needs one Cloudflare token, created by Matteo, limited to Pages.
- A test opens data saved by the previous version with the new one, so an update never loses a student's work.
- The downloaded app does not update itself. It says when a newer version exists, with a button to the public page, and
  works the same without a connection. Releases stay manual and need Matteo's agreement.

## Before going online

1. The new setup is merged.
2. A new release exists, with the new file names. A tag needs Matteo's agreement.
3. The visuals are in place, for light and dark.
4. The help is followed once on a real Mac, Windows and Linux computer, and the page is opened on a real iPhone.

## Left to the builder

File names, detection code, and the way the app is copied into the deployed folder. Automatic tests cover the detection
(Windows, Mac, Linux, iPhone, iPad, Android, Chromebook, unknown) and the absence of any other GitHub link on the page;
download addresses are the only exception.
