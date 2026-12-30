# The followed notebook (31/12/2026)

**Goal**: the student writes in a notebook named « Kibo » and the new page arrives in the open exercise. Nothing to set up
in Kibo.

**How**: Goodnotes and Notability back a notebook up as a PDF to Google Drive, OneDrive or Dropbox. The engine looks for
`Kibo.pdf` (and `Sprint.pdf`, the name the earlier tool used) in the folders those services keep on the computer, and,
where `rclone` is already set up, in its remotes. Only pages never seen are taken; a page written further replaces its
earlier picture. On the first look, what is already written is old, except the last page if it was just written.

**Where**: `sprint/server/notebook.ts`, one route in `extra-routes.ts`, the answer screen. Nothing in Profile.

**Limits**: the last 15 pages are looked at; the service decides how soon the backup arrives. iCloud is not a backup
target of these applications.

**Tests**: `sprint/scripts/notebook.test.ts` (new, continued, moved, old and half-copied pages; folder and rclone).

Typed text in a notebook may not show in the picture (fonts the reader does not carry); handwriting does.
