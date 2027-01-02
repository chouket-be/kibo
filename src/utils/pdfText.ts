import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api';

type Line = {
  text: string;
  x: number;
  end: number;
  y: number;
  height: number;
  font: string;
  code: boolean;
  parts?: Line[];
};

const isInk = (item: TextItem) => /\S/u.test(item.str);
const x = (item: TextItem): number => item.transform[4];
const y = (item: TextItem): number => item.transform[5];
const end = (item: TextItem) => x(item) + item.width;
const horizontal = (item: TextItem) =>
  item.dir === 'ltr' && item.transform[0] > 0 && Math.abs(item.transform[1]) < item.height * 0.1 &&
  Math.abs(item.transform[2]) < item.height * 0.5;

// PDF.js usually supplies only a generic family even for Wingdings. The known
// Windows symbol-font bullet codes are useful at a line start, not mid-formula.
const BULLET = /^[•▪▫●○‣◦■\uf06c\uf06e\uf075\uf076\uf0a7\uf0b7]/u;
const SYMBOLS: Record<string, string> = {
  '\uf04a': '☺', '\uf04c': '☹', '\uf06c': '●', '\uf06e': '■', '\uf075': '◆',
  '\uf076': '❖', '\uf0a7': '▪', '\uf0b7': '•', '\uf0d8': '➢', '\uf0de': '⇒', '\uf0df': '←', '\uf0e0': '→', '\uf0fc': '✓',
};
const LIST = /^(?:[•▪▫●○‣◦■]|[-–*](?=\s)|(?:\d+|[A-Za-z])(?:[.)])(?=\s))/u;
const SPACED_WORD = /^(?:[\p{Lu}\d] ){1,}[\p{Lu}\d](?: [,.!?;:]|[,.!?;:])?$/u;
const SPACED_URL = /\bH T T P(?: S)?\s*:\s*\/\s*\/(?: [A-Z\d._~:/?#@!$&'()*+,;=%-])*$/u;

function unspaceHeading(text: string, runs: TextItem[]): string {
  const withUrl = text.replace(SPACED_URL, (url) => url.replace(/\s/g, ''));
  if (withUrl !== text || !/^(?:\p{Lu}|\p{N}|\p{P}|\s)+$/u.test(text)) return withUrl;

  // Separate PDF runs with a visible gap still delimit words. Leave reference
  // strings such as "A A A B C" and widely spaced table cells alone.
  let longWord = false;
  let gap = 0;
  let heading = '';
  for (const run of runs) {
    const value = run.str.trim();
    if (!value) {
      gap += run.width;
      heading += run.str;
      continue;
    }
    if (gap > run.height * 1.5) return text;
    if (SPACED_WORD.test(value) && !/(\p{Lu})(?: \1){2}/u.test(value) &&
        (!heading.trim() || gap >= run.height * 0.35)) {
      if (value.length >= 9) longWord = true;
      heading += run.str.replace(value, value.replaceAll(' ', ''));
    } else {
      if (/\p{Lu}(?: ?\p{Lu})/u.test(value)) return text;
      heading += run.str;
    }
    gap = 0;
  }
  return longWord ? heading.trim() : text;
}

function scriptOffset(base: TextItem, script: TextItem): '^' | '_' | '' {
  if (
    !horizontal(base) || !horizontal(script) || script.height < base.height * 0.48 || script.height > base.height * 0.86 ||
    x(script) < end(base) - base.height * 0.2 || x(script) > end(base) + base.height * 0.22 ||
    !/(?:\p{L}|\p{N}|[)\]])$/u.test(base.str) ||
    !/^[+\-−]?[\p{L}\p{N}]+(?: ?[+\-−·⋅×/÷] ?[\p{L}\p{N}]+)*$/u.test(script.str)
  ) return '';
  const rise = (y(script) - y(base)) / base.height;
  return rise >= 0.16 && rise <= 0.66 ? '^' : rise <= -0.15 && rise >= -0.46 ? '_' : '';
}

function renderLine(runs: TextItem[], styles: TextContent['styles']): Line {
  const first = runs.find(isInk)!;
  let anchor = first;
  let text = '';
  let previous: TextItem | undefined;
  let right = end(first);
  let code = false;
  let supported = true;
  let marker = false;
  for (const item of runs) {
    if (!isInk(item)) {
      text += item.str;
      previous = undefined;
      continue;
    }
    supported &&= horizontal(item);
    right = Math.max(right, end(item));
    code ||= /monospace/i.test(styles[item.fontName]?.fontFamily ?? '');
    const mark = item === first ? item.str.trimStart().match(BULLET)?.[0] : undefined;
    if (mark) {
      text += item.str.replace(mark, '•');
      marker = item.str.trim() === mark;
    } else {
      if (marker && anchor === first) anchor = item;
      const script = previous && scriptOffset(previous, item);
      const value = script && !/^(?:[+\-−]?\d+|[\p{L}\p{N}])$/u.test(item.str) ? `{${item.str}}` : item.str;
      text += (script || '') + value;
    }
    previous = item;
  }
  if (marker && anchor !== first) text = text.replace(/^(\s*•)(?=\S)/u, '$1 ');
  const content = supported && !code ? unspaceHeading(text.trim(), runs) : text.trim();
  // Keep the PDF-provided separators when neighbouring fragments turn out to
  // be cells on one row instead of separate columns.
  text = text.replace(text.trim(), () => content);
  return {
    text, x: x(anchor), end: right, y: y(anchor), height: supported ? anchor.height : 0,
    font: styles[anchor.fontName]?.fontFamily ?? anchor.fontName, code,
  };
}

// A numeric numerator/denominator centred on each other, bracketed by the
// surrounding text on the same baseline. Other stacked math stays as read.
function numericFraction(runs: TextItem[], items: TextContent['items'], next: number): boolean {
  const num = runs.at(-1);
  const den = items[next];
  if (!num || !den || !('str' in den) || !/^\d+$/.test(num.str) || !/^\d+$/.test(den.str) ||
      num.fontName !== den.fontName || !horizontal(num) || !horizontal(den) || den.hasEOL ||
      Math.abs(num.height - den.height) > num.height * 0.1) return false;
  let i = runs.length - 2;
  while (i >= 0 && !isInk(runs[i])) i--;
  if (i < 0) return false;
  const before = runs[i];
  let last = den;
  const exponent = items[++next];
  if (exponent && 'str' in exponent && scriptOffset(den, exponent) === '^') {
    last = exponent;
    next++;
  }
  const space = items[next];
  if (space && 'str' in space && !space.hasEOL && !isInk(space)) next++;
  const after = items[next];
  const h = before.height;
  return !!after && 'str' in after && before.fontName === after.fontName &&
    Math.abs(y(before) - y(after)) < h * 0.1 && x(den) >= end(before) - h * 0.15 && x(after) >= end(last) &&
    num.height >= h * 0.48 && num.height <= h * 0.86 &&
    y(num) - y(before) > h * 0.25 && y(num) - y(before) < h * 0.8 &&
    y(before) - y(den) > h * 0.25 && y(before) - y(den) < h * 0.8 &&
    Math.abs(x(num) + end(num) - x(den) - end(last)) < h * 0.45;
}

function readLines({ items, styles }: TextContent): Line[] {
  const lines: Line[] = [];
  let runs: TextItem[] = [];
  let parts: Line[] = [];
  let last: TextItem | undefined;
  function flush() {
    if (last) parts.push(renderLine(runs, styles));
    if (parts.length > 1) {
      lines.push({
        ...parts[0],
        end: parts.reduce((right, part) => Math.max(right, part.end), parts[0].end),
        text: parts.map((part) => part.text).join(''),
        parts,
      });
    } else if (parts.length) lines.push(parts[0]);
    parts = [];
    runs = [];
    last = undefined;
  }
  for (const [i, item] of items.entries()) {
    if (!('str' in item)) continue;
    if (isInk(item)) {
      if (last && horizontal(last) && horizontal(item)) {
        const height = Math.max(last.height, item.height);
        const gap = x(item) - end(last);
        // PDF.js can omit hasEOL when drawing another box over the line.
        if (gap < -0.75 * height || Math.abs(y(item) - y(last)) > 0.8 * height) flush();
        else if (gap > 2.2 * height) {
          parts.push(renderLine(runs, styles));
          runs = [];
        }
      }
      last = item;
    }
    if (item.str) runs.push(item);
    if (item.hasEOL) {
      if (numericFraction(runs, items, i + 1)) {
        const num = runs[runs.length - 1];
        runs[runs.length - 1] = { ...num, str: `${num.str} / ` };
        last = undefined; // The next run moves back to the denominator, not to another box.
      } else flush();
    }
  }
  flush();
  return lines;
}

const prose = (text: string) => /(?:\p{L}[\p{L}’'-]*[.,;:!?)]*\s+){2,}\p{L}/u.test(text) &&
  !/\b(\w+)(?:\s+\1){2}/i.test(text);

function wraps(a: Line, b: Line): boolean {
  const step = a.y - b.y;
  if (a.parts || b.parts || a.code || b.code || a.font !== b.font || a.height <= 0 ||
      Math.abs(a.height - b.height) > a.height * 0.1 || step < a.height * 0.75 || step > a.height * 1.55) return false;
  const indent = (b.x - a.x) / a.height;
  const next = b.text.trimStart();
  return indent >= -0.35 && indent <= (LIST.test(a.text.trimStart()) ? 1.4 : 0.35) &&
    /^\p{Ll}/u.test(next) && !LIST.test(next) && !/^\p{L}[\p{L}\p{N}_]*\s*(?:[=<>≤≥≠]|:=)/u.test(next) &&
    prose(a.text) && !/[.!?:;{}]$/u.test(a.text.trimEnd());
}

function reflow(lines: Line[]): string {
  let text = '';
  for (const [i, line] of lines.entries()) {
    if (i) text += wraps(lines[i - 1], line) ? ' ' : '\n';
    text += line.code ? line.text : line.text.trim();
  }
  return text;
}

function readColumns(lines: Line[], left: number, right: number): string | undefined {
  if (lines.length < 3) return;
  const rows = lines.slice().sort((a, b) => b.y - a.y);
  let best: { score: number; before: number; after: number; cols: [Line[], Line[]] } | undefined;
  // Look for a sustained gutter near the centre, bounded by full-width rows.
  for (let fraction = 0.3; fraction <= 0.701; fraction += 0.025) {
    const cut = left + (right - left) * fraction;
    const side = (line: Line) => !line.height ? -1
      : line.end <= cut - line.height * 0.45 ? 0
      : line.x >= cut + line.height * 0.45 ? 1 : -1;
    let cols: [Line[], Line[]] = [[], []];
    let before = 0;
    for (let i = 0; i <= rows.length; i++) {
      const row = rows[i];
      const s = row ? side(row) : -1;
      if (s >= 0) cols[s as 0 | 1].push(row);
      else if (row?.parts?.length === 2 && side(row.parts[0]) === 0 && side(row.parts[1]) === 1) {
        cols[0].push(row.parts[0]);
        cols[1].push(row.parts[1]);
      } else {
        const a = cols[0].filter((line) => !line.code && !line.parts && prose(line.text));
        const b = cols[1].filter((line) => !line.code && !line.parts && prose(line.text));
        const shorter = Math.min(a.length, b.length);
        const score = 2 * shorter + a.length + b.length;
        if (shorter >= 3 && score > (best?.score ?? 0) &&
            Math.abs(a[0].y - b[0].y) <= 3 * Math.min(a[0].height, b[0].height) &&
            Math.min(a[0].y, b[0].y) - Math.max(a.at(-1)!.y, b.at(-1)!.y) >= Math.min(a[0].height, b[0].height)) {
          // A grid with aligned baselines is a table unless both sides show
          // wrapped prose. Overlaid text and scattered labels aren't columns.
          const straight = (col: Line[]) => col.some((line) => {
            let atMargin = 0;
            return col.some((other) => Math.abs(line.x - other.x) < line.height * 0.6 && ++atMargin === 3);
          });
          const overlap = (col: Line[]) => col.some((line, j) => j > 0 &&
            Math.abs(line.y - col[j - 1].y) < line.height * 0.5 && line.x < col[j - 1].end && col[j - 1].x < line.end);
          const looksWrapped = (col: Line[]) => col.some((line, j) => j > 0 && wraps(col[j - 1], line));
          const aligned = a.filter((line) => b.some((other) => Math.abs(line.y - other.y) < line.height * 0.3)).length;
          if (straight(a) && straight(b) && !cols.some(overlap) &&
              (aligned / shorter < 0.8 || cols.every(looksWrapped))) best = { score, before, after: i, cols };
        }
        cols = [[], []];
        before = i + 1;
      }
    }
  }
  return best && [
    reflow(rows.slice(0, best.before)),
    ...best.cols.map(reflow),
    reflow(rows.slice(best.after)),
  ].filter(Boolean).join('\n');
}

/** Text of a PDF, read on the device. The reader is loaded only when a file is chosen. */
export async function pdfText(file: File): Promise<string> {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.mjs?url'),
  ]);
  if (worker.default) pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const lines = readLines(await page.getTextContent());
      const text = (readColumns(lines, page.view[0], page.view[2]) ?? reflow(lines)).trim().replace(/\p{Co}/gu,
        (glyph: string) => SYMBOLS[glyph] ?? '•');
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
