import { renderBlock } from '../../src/components/blocks';
import { CoachError } from './agents/types';

const plain = (s: string) => s;
const words = (s: string) => s.match(/\S+/g)?.length ?? 0;

/** Validate with the reader's parser before replacing previously usable material. */
function proseOf(markdown: string, limit = Infinity) {
  let count = 0;
  const prose = markdown.replace(/^```(?:tiwi|kibo)-([a-z]+)[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm, (_, kind: string, body: string) => {
    if (!renderBlock(kind, body, plain, plain)) throw new CoachError('invalid', 'Invalid diagram or activity.');
    if (kind !== 'reveal' && kind !== 'order' && ++count > limit) throw new CoachError('invalid', 'Too many diagrams for one revision sheet.');
    return '';
  });
  if (/^\s*```(?:tiwi|kibo)-/m.test(prose)) throw new CoachError('invalid', 'Incomplete diagram or activity.');
  return prose;
}

export function checkFigures(markdown: string): string {
  proseOf(markdown);
  return markdown;
}

export function checkSheet(markdown: string): string {
  const prose = proseOf(markdown, 2);
  if (!prose.trim()) throw new CoachError('invalid', 'The summary came back empty. Try again.');
  if (words(prose) > 400 || prose.split(/\r?\n\s*\r?\n/).some((p) => words(p) > 90)) {
    throw new CoachError('invalid', 'The summary is too dense for a revision sheet. Try again.');
  }
  return markdown;
}
