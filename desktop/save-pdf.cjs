/** The page on screen, as it prints, saved where the student says. */
const path = require('node:path');

/** A title as a file name: no folder, nothing a system refuses. */
const pdfName = (name) =>
  `${String(name ?? '').replace(/[\x00-\x1f/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').trim().slice(0, 100) || 'Tiwi'}.pdf`;

async function savePdf({ contents, ask, write, dir, name }) {
  const chosen = await ask(path.join(dir, pdfName(name)));
  if (chosen.canceled || !chosen.filePath) return { ok: false };
  await write(chosen.filePath, await contents.printToPDF({ printBackground: true, preferCSSPageSize: true }));
  return { ok: true };
}

module.exports = { savePdf, pdfName };
