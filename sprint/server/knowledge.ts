/**
 * What the assistant knows about the student, line by line, and what the student answered.
 * Corrections are kept apart from the notes, so that rewriting a note never undoes them.
 */
import { createHash } from 'node:crypto';

export interface Fix { was: string; now: string | null }

export interface Known {
  text: string;
  corrected: boolean;
  /** The heading of the note it stands under: what is mastered must not read as a weakness. */
  under: string;
}

const BULLET = /^\s*(?:[-*•]|\d+\.)\s+/;
const MARKS = /`([^`]*)`|(?<![\w*])\*\*(?=\S)(.+?)(?<=\S)\*\*(?![\w*])|(?<![\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])/g;
/** Notes are written in Markdown: a line is read, corrected and forgotten without its signs. */
const unmarked = (s: string): string => s.replace(MARKS, (_, code?: string, bold?: string, em?: string) => code ?? unmarked(bold ?? em!));
const textOf = (line: string) => unmarked(line.replace(BULLET, '')).trim();
const plain = (text: string) => textOf(text).replace(/[*_`]/g, '').replace(/\s+/g, ' ').replace(/[\s.!?;,]+$/, '').toLowerCase();

/** Whether a text says again what the student asked to forget. */
export function forgotten(fixes: Fix[]): (text: string) => boolean {
  const gone = fixes.filter((f) => !f.now).map((f) => plain(f.was));
  // What the student says today stands, even when an older wording they replaced is part of it
  const kept = fixes.flatMap((f) => (f.now ? [plain(f.now)] : [])).filter((k) => gone.some((g) => k.includes(g)));
  // A very short line is only matched whole: « DFS » must not erase every line that names it
  return (text) => {
    const said = kept.reduce((rest, k) => rest.replaceAll(k, ''), plain(text));
    return gone.some((g) => said === g || (g.length >= 12 && said.includes(g)));
  };
}

/** The note without the lines the student corrected or asked to forget. */
export function withoutFixed(note: string, fixes: Fix[]): string {
  const gone = forgotten(fixes);
  return note.split('\n').filter((l) => !gone(l) && !fixes.some((f) => textOf(f.was) === textOf(l) || f.now === textOf(l))).join('\n').trim();
}

/** Changes with what the student answered: what was written before is no longer to be trusted. */
export const fixStamp = (fixes: Fix[] = []): string =>
  fixes.length ? createHash('sha1').update(JSON.stringify(fixes.map((f) => [f.was, f.now]).sort())).digest('hex').slice(0, 8) : '';

export function knownLines(note: string, fixes: Fix[]): Known[] {
  let under = '';
  const gone = forgotten(fixes);
  const lines = note.split('\n').flatMap((line) => {
    if (!textOf(line)) return [];
    if (line.startsWith('#') || textOf(line).endsWith(':')) {
      under = textOf(line).replace(/^#+\s*|\s*:$/g, '');
      return [];
    }
    return [{ text: textOf(line), under }];
  });
  return [
    ...lines.filter((l) => !gone(l.text) && !fixes.some((f) => textOf(f.was) === l.text || f.now === l.text)).map((l) => ({ ...l, corrected: false })),
    ...fixes.flatMap((f) => (f.now ? [{ text: f.now, under: lines.find((l) => l.text === textOf(f.was))?.under ?? '', corrected: true }] : [])),
  ];
}

export function correct(fixes: Fix[], was: string, now: string | null): Fix[] {
  const said = now?.trim().slice(0, 300) || null;
  if (!fixes.some((f) => f.now === was)) return [...fixes.filter((f) => f.was !== was), { was, now: said }];
  const next = fixes.map((f) => (f.now === was ? { ...f, now: said } : f));
  // The replaced wording may have made its way into the note: it goes too
  return said === was || next.some((f) => f.was === was) ? next : [...next, { was, now: null }];
}

/** What the student answered on two devices: everything is kept, and the later list wins on the same line. */
export function mergeFixes(older: Record<string, Fix[]>, later: Record<string, Fix[]>): Record<string, Fix[]> {
  const keys = new Set([...Object.keys(older), ...Object.keys(later)]);
  return Object.fromEntries([...keys].map((key) => {
    const mine = later[key] ?? [];
    return [key, [...(older[key] ?? []).filter((f) => !mine.some((m) => m.was === f.was)), ...mine]];
  }));
}

/** The note as it goes into a request. What was forgotten is left out, never named. */
export function guidance(note: string, fixes: Fix[], max = Infinity): string {
  if (!fixes.length) return note.slice(0, max);
  const items = fixes.flatMap((f) => (f.now ? [`- ${f.now}`] : []));
  const said = items.length ? `Said by the student, trust this over the note:\n${items.join('\n')}` : '';
  // What the student said comes first and whole: only the note is cut
  const rest = withoutFixed(note, fixes).slice(0, Math.max(0, max - said.length));
  return [said, said && rest ? `Note:\n${rest}` : rest].filter(Boolean).join('\n\n');
}
