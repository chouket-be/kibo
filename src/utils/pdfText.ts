/** Text of a PDF, read on the device. The reader is loaded only when a file is chosen. */
export async function pdfText(file: File): Promise<string> {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      const text = items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('').trim();
      // Numbered, so that the assistant can cite its pages
      if (text) pages.push(`[p. ${n}]\n${text}`);
    }
    return pages.join('\n\n');
  } finally {
    await task.destroy();
  }
}

/** A scan is pictures of pages: next to no text comes out, and the file itself has to be attached. */
export const looksScanned = (text: string): boolean => text.replace(/\[p\. \d+\]|\s/g, '').length < 200;

export const withDocuments = (message: string, documents: { name: string; text: string }[], lang: 'en' | 'fr'): string =>
  documents.length
    ? `${message}\n\n${lang === 'fr' ? 'Voici le texte de mes documents.' : 'Here is the text of my documents.'}\n\n` +
      documents.map((d) => `=== ${d.name} ===\n${d.text}`).join('\n\n')
    : message;
