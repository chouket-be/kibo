# Feedback service

Receives what students send from Tiwi and files one issue per message in the private repository `chouket-be/kibo-retours`.
It has its own deployment: the site itself stays without server code (`docs/deployment.md`).

## Put it online

Once: create the private repository `chouket-be/kibo-retours` with the labels `bug`, `opinion` and `idea`, then a
fine-grained token limited to that repository, permission « Issues: read and write ».

    npx wrangler@4.177.0 deploy
    npx wrangler@4.177.0 secret put GITHUB_TOKEN

Run both from this folder. The second asks for the token without showing it. When the token expires, the service
answers 502: create a new one and run the second command again.

Test: `npx tsx scripts/test-feedback.ts` from the root.
