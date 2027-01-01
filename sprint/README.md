# Engine

What the desktop application runs beside its window to prepare courses: a small local server and the agents (Gemini,
ChatGPT, Claude) that read documents, write chapters and mark answers. It only answers `/api`; Tiwi shows everything
(`../src`).

```bash
npm ci
npm run validate   # types, tests, build
npm start          # http://127.0.0.1:5620
```

## What it downloads

Courses of a Moodle platform, several at a time, and what they point to: GitHub and GitLab repositories, SharePoint files,
folders and recordings, Colab notebooks, Google Docs and Drive files, arXiv papers, YouTube transcripts. Where a site is
closed, the student gets one step: sign in, or ask for access.

The sign-in is kept on the student's disk, in a browser profile of the application's own.

## Known limits

| Limit |
|---|
| 150 pages read per course; 100 documents per repository or folder |
| Drive folders, `.zip`, `.ppt`, `.doc`, H5P activities: not taken |
| Paid papers: no guided « click on Download » step yet |
| A platform is not read again after the setup |
| Not verified on macOS and Windows |
