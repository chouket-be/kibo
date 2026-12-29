const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const MAX_CHARS_PER_FILE_DIGEST = 40_000;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function countWords(text) {
  return (text.trim().match(/\S+/g) || []).length;
}

function convertNotebookToMarkdown(rawJson) {
  const nb = JSON.parse(rawJson);
  const cells = Array.isArray(nb.cells) ? nb.cells : [];
  const parts = [];
  for (const cell of cells) {
    const src = Array.isArray(cell.source) ? cell.source.join('') : String(cell.source || '');
    if (cell.cell_type === 'markdown') {
      parts.push(src.trim());
    } else if (cell.cell_type === 'code') {
      parts.push(`\`\`\`python\n${src.trim()}\n\`\`\``);
      const outputs = Array.isArray(cell.outputs) ? cell.outputs : [];
      for (const out of outputs) {
        if (out.text) {
          const txt = Array.isArray(out.text) ? out.text.join('') : String(out.text);
          if (txt.trim()) parts.push(`> Output:\n\`\`\`text\n${txt.trim().slice(0, 2000)}\n\`\`\``);
        }
      }
    }
  }
  return parts.filter(Boolean).join('\n\n');
}

async function tryExtractPdfText(pdfPath, outTxtPath) {
  try {
    await execFileAsync('pdftotext', ['-layout', '--', pdfPath, outTxtPath], {
      timeout: 15_000,
    });
    if (fs.existsSync(outTxtPath)) {
      return fs.readFileSync(outTxtPath, 'utf8');
    }
  } catch {
    // pdftotext unavailable or PDF unreadable — caller handles fallback cleanly.
  }
  return null;
}

/**
 * Preprocesses downloaded course files into a clean local folder ready for any AI tool.
 * Produces:
 * - extracted `.md` / `.txt` files for notebooks, text, and PDFs (when `pdftotext` is installed)
 * - `COURSE-INDEX.md`: inventory of files, sizes, word counts, and captured page notes
 * - `PREPARED-FOR-AI.md`: consolidated Markdown digest to attach directly to ChatGPT/Claude/Gemini
 */
async function preprocessCourseFolder(rawDir, outDir, meta = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const entries = fs.readdirSync(rawDir, { withFileTypes: true }).filter((e) => e.isFile());

  const records = [];
  const digestParts = [];

  if (meta.pageTitle || meta.pageNotes) {
    digestParts.push(`# Captured Course Context\n\n**Page:** ${meta.pageTitle || 'Unknown'}\n\n${meta.pageNotes || ''}`.trim());
  }

  for (const entry of entries) {
    const fileName = entry.name;
    const filePath = path.join(rawDir, fileName);
    const stat = fs.statSync(filePath);
    const ext = path.extname(fileName).toLowerCase();
    const baseName = path.basename(fileName, ext);

    let status = 'Saved raw (attach directly to your assistant)';
    let extractedText = null;

    if (ext === '.md' || ext === '.txt') {
      extractedText = fs.readFileSync(filePath, 'utf8');
      fs.writeFileSync(path.join(outDir, fileName), extractedText, 'utf8');
      status = 'Text copied';
    } else if (ext === '.ipynb') {
      try {
        extractedText = convertNotebookToMarkdown(fs.readFileSync(filePath, 'utf8'));
        fs.writeFileSync(path.join(outDir, `${baseName}.md`), extractedText, 'utf8');
        status = 'Notebook → Markdown';
      } catch {
        status = 'Notebook parse failed (raw kept)';
      }
    } else if (ext === '.pdf') {
      const outTxt = path.join(outDir, `${baseName}.txt`);
      const text = await tryExtractPdfText(filePath, outTxt);
      if (text && text.trim()) {
        extractedText = text;
        status = 'PDF → text (pdftotext)';
      } else {
        status = 'PDF saved (attach directly to your assistant — install poppler/pdftotext for auto text extraction)';
      }
    }

    const words = extractedText ? countWords(extractedText) : 0;
    records.push({ fileName, size: formatBytes(stat.size), status, words });

    if (extractedText && extractedText.trim()) {
      const clipped =
        extractedText.length > MAX_CHARS_PER_FILE_DIGEST
          ? `${extractedText.slice(0, MAX_CHARS_PER_FILE_DIGEST)}\n\n[…truncated for digest size; full text saved in ${baseName}]`
          : extractedText;
      digestParts.push(`## ${fileName}\n\n${clipped.trim()}`);
    }
  }

  const indexLines = [
    `# Course Index`,
    '',
    meta.pageTitle ? `Source page: **${meta.pageTitle}**` : '',
    meta.pageUrl ? `URL: ${meta.pageUrl}` : '',
    `Processed: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    '',
    '| File | Size | Words | Status |',
    '| --- | --- | --- | --- |',
    ...records.map((r) => `| \`${r.fileName}\` | ${r.size} | ${r.words || '—'} | ${r.status} |`),
    '',
  ];

  if (meta.pageNotes) {
    indexLines.push('## Captured Page Notes / Announcements', '', meta.pageNotes, '');
  }

  const indexFile = path.join(outDir, 'COURSE-INDEX.md');
  const aiBundleFile = path.join(outDir, 'PREPARED-FOR-AI.md');
  fs.writeFileSync(indexFile, indexLines.join('\n'), 'utf8');
  fs.writeFileSync(aiBundleFile, digestParts.join('\n\n---\n\n') || '# No extractable text yet\n\nAttach the PDF files from `raw/` directly to your assistant.\n', 'utf8');

  return { indexFile, aiBundleFile, fileCount: records.length, records };
}

module.exports = { preprocessCourseFolder };
