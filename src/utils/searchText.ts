/** Lesson and exercise text as the search reads it: words only, no Markdown, slide or block markers. */
export const plainText = (markdown: string): string =>
  markdown
    .replace(/^\s*(```|~~~)[^\n]*$/gm, ' ') // fences, ```slides included
    .replace(/^\s*:::[\w-]*[ \t]*/gm, ' ') // :::def Title → Title
    .replace(/^\s*(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, ' ')
    .replace(/^[ \t]*\|?[ \t:|-]*-{3}[ \t:|-]*$/gm, ' ') // table rules and dividers
    .replace(/\[p\. \d+\]/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`$|]|\*\*|__|(?<![\p{L}\p{N}])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\p{N}])/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The words around the first of the terms found in the text. */
export function snippet(text: string, terms: string[]): string {
  const lower = text.toLowerCase();
  const found = terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0);
  const at = found.length ? Math.min(...found) : 0;
  const from = at > 30 ? text.indexOf(' ', at - 30) + 1 : 0;
  return `${from ? '…' : ''}${text.slice(from, at + 70)}${at + 70 < text.length ? '…' : ''}`;
}
