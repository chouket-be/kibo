# Putting the site online

The workflow `Check` (`.github/workflows/ci.yml`) builds one folder, `site/`: the public page (`landing/`) at the root and
the web app under `app/`. The same
build writes the English page (`en/`, texts in `landing/en.js`) and `sitemap.xml`. When every check passes, it uploads that folder to the Cloudflare Pages project `tiwi`.

| Event | Where |
|---|---|
| Merge into `main` | https://tiwi.chouket.be and https://tiwi.chouket.be/app/ |
| Pull request of this repository | an address of its own, shown on the pull request (« View deployment ») |
| Pull request of a fork | nothing: the checks run, without the secrets |

- A preview keeps its own data: nothing typed there reaches the real site.
- The protections (`public/_headers`, rule `/*`) cover the page and the app: no script written in a page, no file from
  another site.
- `functions/` is not sent. On an open site the calendar reader would be a public relay, and sync needs Cloudflare Access.
- The desktop app is not concerned: it has its own release, below.
- Unfinished work can be merged as long as nothing leads to it.

## Release the desktop application

Each pull request brings its release note in `notes/` (see `AGENTS.md`). The first release command after a merge
gathers them into the notes page and the update summary, on a branch `notes/vX.Y.Z-…`: read and merge that pull
request, then run the command again.

From a computer:

    npm run release

It takes what is on `main`, proposes the next number, waits for the build, then asks before publishing the draft.
`npm run release -- minor` (or `major`, or `vX.Y.Z`) chooses another number. Run it again after an interruption.

From GitHub, also on a phone: Actions, « Publier », « Run workflow », then choose the number. The run summary says
either which pull request to open and merge, or that the draft is ready. Publishing the draft (« Releases », edit,
« Publish release ») sends the update to installed copies.

Read the version pull request before merging it: a version with one note gets a thin summary for the update window.
After publishing, GitHub's « latest release » page can lag a few minutes; `node desktop/scripts/check-channel.mjs
after-rename` says when every update channel serves the new version.

Tags `v*` are created by the organisation's owner only (ruleset « versions : créées par Matteo »), so nobody else can
publish a version. Anyone who can push a branch can still read the repository's secrets through a workflow of their
own, among them the key that signs Mac updates: before giving write access to someone, move `KIBO_UPDATE_KEY` into an
environment restricted to `main` and the tags.

## Try it locally

    npm run site:build
    cd site && npx wrangler@4.177.0 pages dev .

## Go back to the previous version

Cloudflare dashboard, Workers & Pages, `tiwi`, Deployments: on the last good one, « Rollback to this deployment ». Then
revert the faulty merge, or the next merge puts it online again.

## Replace the token

The repository holds two secrets: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (permission « Account, Cloudflare
Pages, Edit », this account only). Create a new token, run `gh secret set CLOUDFLARE_API_TOKEN`, then delete the old one.

## Saved work

`scripts/test-saved-data.ts` opens what earlier versions saved. At each release, add `scripts/fixtures/saved-vX.Y.Z.json`.
