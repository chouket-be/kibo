/**
 * The lesson a student writes, as one Markdown text: what comes from a file sits in a ```slides block, shown as it is,
 * and each `## ` line starts a section.
 */

/** A block of text taken from a file, the fence included; its second group is the text. Unclosed, it runs to the end. */
export const IMPORTED = /^(`{3,})slides[ \t]*\r?\n([\s\S]*?)(?:^\1`*[ \t]*$|(?![\s\S]))/gm;

/** The text of a file under its name. Nothing in it can close the fence, which is longer than any it holds. */
export function importedBlock(name: string, text: string): string {
  const longest = (text.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 0);
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `## ${name.trim()}\n\n${fence}slides\n${text.replace(/\r\n?/g, '\n')}\n${fence}`;
}

/**
 * Cuts a lesson at its `## ` lines, outside code blocks and callouts. A heading with nothing under it stays in the
 * text: a section cannot be empty.
 */
export function splitLesson(lesson: string): { title?: string; markdown: string }[] {
  const parts: { title?: string; lines: string[] }[] = [{ lines: [] }];
  // The mark that closes the block the line is in
  let fence = '';
  for (const line of lesson.split('\n')) {
    if (fence) {
      const end = line.trim();
      if (end.startsWith(fence) && !end.replaceAll(fence[0], '')) fence = '';
    } else if (/^## +\S/.test(line)) {
      parts.push({ title: line.slice(3).trim(), lines: [] });
      continue;
    } else {
      fence = line.match(/^ {0,3}(`{3,}|~{3,}|:::(?=def|theorem|algo|example|intuition|warn|exam|code|note|tip))/)?.[1] ?? '';
    }
    parts[parts.length - 1].lines.push(line);
  }

  const sections: { title?: string; markdown: string }[] = [];
  for (const { title, lines } of parts) {
    // Blank lines only: the indentation of the first line is kept
    const markdown = lines.join('\n').replace(/^(?:\s*\n)+/, '').trimEnd();
    if (markdown) sections.push({ title, markdown });
    else if (title) {
      const before = sections[sections.length - 1];
      if (before) before.markdown += `\n\n## ${title}`;
      else sections.push({ markdown: `## ${title}` });
    }
  }
  return sections;
}
