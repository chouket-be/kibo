import { renderInlineHtml } from '../components/RichContent';

const COLOUR = /\{(orange|red|blue|green|purple|pink|brown|grey|gray|yellow):\s*((?:[^{}]|\{[^{}]*\})*)\}/gi;

const inline = (s: string) =>
  // No links: a page is only text
  renderInlineHtml(s.replace(/\]\(/g, '] ('))
    .replace(/\+\+(.+?)\+\+/g, '<u>$1</u>')
    .replace(/\[\?([^\][<>]{0,60})\]/g, '<mark>$1?</mark>');

/** One line of a transcription: colours, underlining, unsure words and formulas, as on the page. */
export function renderLine(line: string): { html: string; kind: string; indent: number } {
  const indent = line.length - line.trimStart().length;
  let text = line.trim(), kind = '';
  const title = /^#{1,4}\s+/.exec(text);
  if (title) (kind = 'title'), (text = text.slice(title[0].length));
  else if (/^\[Drawing:/i.test(text)) kind = 'drawing';
  let html = '', at = 0;
  for (const m of text.matchAll(COLOUR)) {
    html += inline(text.slice(at, m.index)) + ` <span class="kb-pen-${m[1].toLowerCase()}">${inline(m[2])}</span> `;
    at = m.index + m[0].length;
  }
  return { html: html + inline(text.slice(at)), kind, indent };
}
