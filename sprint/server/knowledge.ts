/**
 * What the assistant knows about the student, line by line, and what the student answered.
 * Corrections are kept apart from the notes, so that rewriting a note never undoes them.
 */
export interface Fix { was: string; now: string | null }

export interface Known { text: string; corrected: boolean }

const BULLET = /^\s*(?:[-*•]|\d+\.)\s+/;
const textOf = (line: string) => line.replace(BULLET, '').trim();
const dropped = (line: string, fixes: Fix[]) => fixes.some((f) => f.was === textOf(line));

export function knownLines(note: string, fixes: Fix[]): Known[] {
  const lines = note.split('\n').filter((l) => textOf(l) && !l.startsWith('#') && !l.trimEnd().endsWith(':') && !dropped(l, fixes));
  return [
    ...lines.map((l) => ({ text: textOf(l), corrected: false })),
    ...fixes.flatMap((f) => (f.now ? [{ text: f.now, corrected: true }] : [])),
  ];
}

export function correct(fixes: Fix[], was: string, now: string | null): Fix[] {
  const said = now?.trim().slice(0, 300) || null;
  const earlier = fixes.find((f) => f.now === was);
  if (earlier) return fixes.map((f) => (f === earlier ? { ...f, now: said } : f));
  return [...fixes.filter((f) => f.was !== was), { was, now: said }];
}

/** What the student answered on two devices: everything is kept, and the later list wins on the same line. */
export function mergeFixes(older: Record<string, Fix[]>, later: Record<string, Fix[]>): Record<string, Fix[]> {
  const keys = new Set([...Object.keys(older), ...Object.keys(later)]);
  return Object.fromEntries([...keys].map((key) => {
    const mine = later[key] ?? [];
    return [key, [...(older[key] ?? []).filter((f) => !mine.some((m) => m.was === f.was)), ...mine]];
  }));
}

/** The note as it goes into a request. */
export function guidance(note: string, fixes: Fix[]): string {
  if (!fixes.length) return note;
  const list = (title: string, items: string[]) => (items.length ? `${title}:\n${items.map((i) => `- ${i}`).join('\n')}` : '');
  return [
    note.split('\n').filter((l) => !dropped(l, fixes)).join('\n').trim(),
    list('Said by the student, trust this over the note', fixes.flatMap((f) => f.now ?? [])),
    list('The student asked to forget, do not bring it back', fixes.filter((f) => !f.now).map((f) => f.was)),
  ].filter(Boolean).join('\n\n');
}
