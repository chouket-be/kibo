import assert from 'node:assert/strict';
import { renderRichHtml } from '../src/components/RichContent';
import { ownContent, writeOwnChapter } from '../src/store/catalogEdit';
import type { Catalog } from '../src/store/catalog';
import type { Chapter } from '../src/types/course';
import { checkMathBalance } from '../src/utils/importValidation';
import { importedBlock, splitLesson } from '../src/utils/lessonText';
import { pptxText } from '../src/utils/pptxText';
import { openAsBlob, existsSync } from 'node:fs';

// What real slides and PDFs hold, and Markdown would change
const literal = [
  '[p. 1]', '{ /* packet */', 'if (a < b) *drop* it; _x_ __y__', 'A block above a lone dash', '-', '===', '# not a title', '## not a section',
  '> 5 ms', 'services:', '  web:', '    - "80:80"', '- item', 'a line after it', '1. one', 'cost $5, then $x$ and $$', '| a | b |', '|---|---|',
  '    indented', ':::def', 'x', ':::', '~~~', '```tiwi-flow', '````', '<img src=x onerror=alert(1)> &amp;', '[link](javascript:alert(1))',
].join('\n');

const shown = (text: string) => {
  const html = renderRichHtml(importedBlock('a.pdf', text).replace('## a.pdf\n\n', ''), 'fr', true);
  const inside = html.match(/^<div class="kb-imported">([\s\S]*)<\/div>\s*$/)?.[1];
  assert.ok(inside !== undefined && !inside.includes('<'), `not one literal block: ${html.slice(0, 200)}`);
  return inside.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
};
assert.equal(shown(literal), literal, 'every character and line as read');

const errors: string[] = [];
checkMathBalance(`${importedBlock('a.pdf', `${literal}\n$`)}\n\nand $y$`, '', errors);
assert.deepEqual(errors, [], 'no formula in the text of a file');
checkMathBalance(`${importedBlock('a.pdf', 'x')}\n\nlone $`, '', errors);
assert.equal(errors.length, 1, 'what is typed around it is still checked');

// What a chapter saved before shows as before
assert.equal(renderRichHtml('a \\$5\n\\# b', 'fr', true), '<p>a $5<br># b</p>\n');

assert.deepEqual(splitLesson('intro\n## One\n\n  code\n```\n## in code\n```\n## Empty\n## Two\n:::def\n## in a callout\n:::\n## Last'), [
  { title: undefined, markdown: 'intro' },
  { title: 'One', markdown: '  code\n```\n## in code\n```\n\n## Empty' },
  { title: 'Two', markdown: ':::def\n## in a callout\n:::\n\n## Last' },
]);

const catalog: Catalog = {
  isCustom: true,
  term: {} as Catalog['term'],
  courses: [{ id: 'c', chapters: [], plannedChapters: [{ id: 'ch01', num: 1, title: 'T', sourceLabel: '', description: '' }] } as unknown as Catalog['courses'][number]],
};
const save = (from: Catalog, lesson: string): [Catalog, Chapter] => {
  const next = writeOwnChapter(from, 'c', 'ch01', {
    lessonTitle: 'Mon cours', explain: '', exerciseTitle: '', lesson, cards: [], questions: [], exercises: [], glossary: [],
  })!;
  return [next, next.courses[0].chapters[0]];
};

// A lesson saved before, then slides added to it
const [old, before] = save(catalog, 'Typed by me');
const deck = '/tmp/tiwi-essai.Hc5pgN/net/9-TraffControl.pptx';
// A real course when it is there, the same traps otherwise
const slides = existsSync(deck) ? await pptxText(await openAsBlob(deck)) : literal;
const lesson = [ownContent(before).lesson, importedBlock('9-TraffControl.pptx', slides), importedBlock('traps.pdf', literal)].join('\n\n');
const [, after] = save(old, lesson);
assert.deepEqual(after.sections.map((s) => [s.title, !!s.heading]), [['Mon cours', false], ['9-TraffControl.pptx', true], ['traps.pdf', true]]);
assert.equal(after.sections[0].id, 'own', 'what was read stays read');
assert.equal(new Set(after.sections.map((s) => s.id)).size, 3);
assert.equal(ownContent(after).lesson, lesson, 'editing gives the lesson back');
assert.deepEqual(save(old, ownContent(after).lesson)[1].sections, after.sections);

const html = renderRichHtml(after.sections[1].markdown, 'en', true);
assert.doesNotMatch(html, /<(em|strong|h\d|ul|ol|li|table|pre|code)\b|katex/, 'slides are not read as Markdown');
assert.equal(shown(slides), slides.replace(/\r\n?/g, '\n'));

const [, imported] = save(catalog, [importedBlock('a.pdf', 'one'), importedBlock('a.pdf', 'two')].join('\n\n'));
assert.equal(imported.sections[0].id, 'own');
assert.match(imported.sections[1].id, /^own-s-/);

// A section moved up by removing the one above it keeps what was read of it; so does a dollar per section
{
  const two = save(catalog, '## a.pdf\ncost \\$5\n\n## b.pdf\ntext')[0];
  const b = two.courses[0].chapters[0].sections[1].id;
  assert.equal(save(two, '## b.pdf\ntext')[1].sections[0].id, b);
  assert.deepEqual(save(two, 'intro\n\n## a.pdf\ncost \\$5\n\n## b.pdf\ntext')[1].sections.map((s) => s.id).slice(1), ['own', b]);
}
console.log(`lesson text: passed${existsSync(deck) ? ' (with 9-TraffControl)' : ''}`);
