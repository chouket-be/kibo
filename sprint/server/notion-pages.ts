/**
 * Followed Notion pages. Each is copied as Markdown into the app's data, subpages included, and the watcher takes it
 * from there like any folder. A file is only rewritten when its page changed.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Call = (name: string, args: Record<string, unknown>) => Promise<string>;

/** A followed page is kept among the folders of a course, as « notion:<id>/<title> ». */
export const followed = (folder: string): string | null => folder.match(/^notion:([0-9a-f-]+)\//i)?.[1] ?? null;
export const mirrorDir = (data: string, id: string) => join(data, 'notion', id);

const MAX_PAGES = 30;
const DEPTH = 3;
const CHILD = /<page url="([^"]*)">\n?([\s\S]*?)\n?<\/page>/g;

export function readPage(answer: string): { title: string; markdown: string; children: string[] } {
  const { title, text } = JSON.parse(answer) as { title?: string; text?: string };
  const content = String(text ?? '').match(/<content>\n?([\s\S]*)\n?<\/content>/)?.[1] ?? '';
  const children = [...content.matchAll(CHILD)].flatMap((m) => m[1].match(/[0-9a-f]{32}(?=[^0-9a-f]*(\?|$))/i)?.[0] ?? []);
  const markdown = content
    .replace(CHILD, '$2')
    .replace(/^\s*<(p|empty-block) ?\/>\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title: String(title ?? '').trim() || 'Notion', markdown, children };
}

export async function findPages(call: Call, query: string): Promise<{ id: string; title: string }[]> {
  if (!query.trim()) return [];
  const got = JSON.parse(await call('notion-search', { query: query.trim(), query_type: 'internal', page_size: 10, max_highlight_length: 0 })) as { results?: { id: string; title: string; type: string }[] };
  return (got.results ?? []).filter((r) => r.type === 'page').map(({ id, title }) => ({ id, title }));
}

const safe = (name: string) => name.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/^[. ]+/, '').trim().slice(0, 80) || 'Notion';

/** Writes nothing before every page is read: a copy half made would look like pages removed. */
export async function mirrorPage(call: Call, id: string, to: string): Promise<void> {
  const files = new Map<string, string>();
  let level = [id];
  const seen = new Set<string>();
  for (let depth = 0; depth <= DEPTH && level.length; depth++) {
    const next: string[] = [];
    for (const one of level) {
      if (seen.has(one) || seen.size >= MAX_PAGES) continue;
      seen.add(one);
      const page = readPage(await call('notion-fetch', { id: one }));
      const name = files.has(`${safe(page.title)}.md`) ? `${safe(page.title)} ${one.slice(-4)}.md` : `${safe(page.title)}.md`;
      if (page.markdown) files.set(name, `# ${page.title}\n\n${page.markdown}\n`);
      next.push(...page.children);
    }
    level = next;
  }
  mkdirSync(to, { recursive: true });
  for (const [name, text] of files) {
    const file = join(to, name);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
  }
  for (const name of readdirSync(to)) if (!files.has(name)) rmSync(join(to, name));
}
