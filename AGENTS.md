# Rules for agents working on Tiwi

## Release notes

A pull request that changes the application (`src/`, `public/`, `sprint/server/`, `desktop/` outside its scripts and
package files) adds one file `notes/<short-name>.json`. The check `Release note` refuses it otherwise.

```json
{
  "fr": "Tu peux mettre à jour un cours en un clic.",
  "en": "You can update a course in one click.",
  "page": "Tu peux mettre à jour un cours, ou tous tes cours. Tes cartes et tes notes restent. Cela utilise ton quota."
}
```

- `fr` and `en`: what changes for a student, one sentence, 120 characters at most. Shown in the update window.
- `page` (optional): a longer French text for https://tiwi.chouket.be/nouveautes. Without it, `fr` is used.
- Address the student as « tu ». Say « assistant », never « agent » or « IA ». Say what changes for them, not how it
  was built, and say when it uses their quota.
- Nothing a student can notice: `{"none": "why"}`.

Do not write `landing/nouveautes.html` or `landing/updates/` for a new version: `npm run release` and the « Publier »
button gather these files into a pull request that Matteo reads and merges.

## Roadmap

`ROADMAP.md` is public. A pull request that ships one of its items removes it there. Nothing about a person, a business
plan or an unfixed security weakness goes in it.
