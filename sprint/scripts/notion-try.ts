/**
 * A try with a real account, before anything is built on what Notion answers. Keeps only pages whose title holds the
 * word searched for. Usage: npx tsx scripts/notion-try.ts [title]
 */
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createNotion } from '../server/notion';

const wanted = process.argv[2] ?? 'Essai Kibo';
const dir = join(homedir(), '.cache/kibo-essai-notion');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const report: string[] = [];
const note = (line: string) => (console.log(line), report.push(line));
const save = () => writeFileSync(join(dir, 'report.txt'), report.join('\n'), { mode: 0o600 });

const notion = createNotion(join(dir, 'notion.json'));
try {
  if (!notion.connected()) {
    const { url } = await notion.connect();
    console.log(`Approve Kibo in the browser. If nothing opens, open this address:\n${url}\n`);
    execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
    for (let i = 0; i < 600 && !notion.connected(); i++) await new Promise((r) => setTimeout(r, 1000));
    if (!notion.connected()) throw new Error('No approval within 10 minutes.');
  }
  note('connected');
  for (const t of await notion.tools()) if (/search|fetch/.test(t.name)) note(`tool ${t.name} ${JSON.stringify(t.inputSchema)}`);
  const found = await notion.call('notion-search', { query: wanted, query_type: 'internal' });
  let results: { id?: string; title?: string }[] = [];
  try {
    const json = JSON.parse(found) as { results?: typeof results };
    note(`search keys ${Object.keys(json)} / result keys ${Object.keys(json.results?.[0] ?? {})}`);
    results = (json.results ?? []).filter((r) => r.title?.toLowerCase().includes(wanted.toLowerCase()));
  } catch {
    note(`search did not answer in JSON (${found.length} characters)`);
  }
  note(`pages titled like "${wanted}": ${results.length}`);
  for (const r of results.slice(0, 3)) note(`--- ${r.title}\n${await notion.call('notion-fetch', { id: r.id })}`);
} catch (e) {
  note(`failed: ${(e as Error).message}`);
} finally {
  save();
  notion.close();
  console.log(`\nReport: ${join(dir, 'report.txt')}`);
}
