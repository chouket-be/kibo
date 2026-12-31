# Receiving pages: phone, clouds, Obsidian (31/12/2026)

**Goal**: a page written on paper reaches the open answer without a cable or a mail to oneself, and a student who does
not use Google Drive can back up and follow folders. Desktop app only. Status: mock-up waiting for approval.

**Phone**: « Depuis mon téléphone » under an answer shows a QR code. The engine keeps listening on this computer only;
a second, separate server is opened on the local network while the panel is open (10 minutes at most). Its address holds
a one-use-session token; it takes images and PDF files of 30 MB at most and serves one page, nothing else. The file goes
through the same `add()` as a file dropped on the answer. The exchange is plain HTTP on the Wi-Fi.

**Clouds**: Google Drive, OneDrive, Dropbox and iCloud Drive are detected (`drive.ts`, also used by `notebook.ts`); only
those present are offered, for the backup folder in Profile and for the followed folders of a course.

**Obsidian**: the vaults listed in Obsidian's `obsidian.json` (`vaults.<id>.path`, checked on Linux) are offered as
followed folders.

**Approaches** for the phone: a local server (chosen: nothing to sign up for, the page stays at home); a relay on
`kibo.chouket.be` (works across networks, but the pages would leave the computer); the cloud folder of the phone (already
possible, slow and needs an account).

**Where**: `sprint/server/phone.ts` (new), `extra-routes.ts`, `src/exercises/Answer.tsx`, `drive.ts`, `Connections.tsx`,
`CourseSetupView.tsx`. One new dependency of the engine for the QR code: `uqr` (MIT, none of its own).

**Not checked before coding**: cloud and Obsidian paths on macOS and Windows, the firewall question those systems ask the
first time, HEIC photos from an iPhone.

**Not in this step**: Notion (its own pull request).

**Tests**: wrong or expired token and forbidden file refused, server closed after use, detection on temporary folders;
then a try with a real phone.
