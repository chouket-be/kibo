# Following a Notion page (31/12/2026)

**Goal**: a student who takes notes in Notion picks a page once; it and its subpages become documents of the course, and
what is written later arrives too. No key to copy, no server of ours. Desktop app only. Status: waiting for approval.

**Access**: Notion's hosted MCP server (`mcp.notion.com`). Its discovery documents (read on 31/12) announce client
registration, PKCE (S256) and public clients (`none`): the app registers itself, the student approves in their browser,
the answer comes back on `127.0.0.1`. Pages are read as Markdown (`notion-fetch`), found with `notion-search`.

**Approaches**: the hosted MCP (chosen: one click); the public REST API (needs a client secret, so a server of ours that
would hold it); a token created by the student (most cannot: owners only on several plans, and Notion says not to use it
for a product); the Markdown export dropped as a zip (no sign-in, but by hand every time; Kibo does not open zips today).

**What it gives the app**: Notion's sign-in gives access to what the student can see, not only to the followed pages.
Kibo only calls search and fetch, and reads only the pages followed. The tokens stay in the app's data, out of the Drive
backup.

**Where**: `sprint/server/notion.ts` (new), the watcher, `CourseSetupView.tsx`, `Connections.tsx`, the privacy page.

**To prove first, with a real account, before the screens**: registration with a loopback address, what `notion-fetch`
really returns, whether a school workspace blocks unknown applications.

**Not in this step**: images and files of the pages, databases.
