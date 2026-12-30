import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'sprint-files-'));
process.env.SPRINT_HOME = dir;
process.env.SPRINT_DATA = join(dir, 'data');
process.env.SPRINT_DRIVE = join(dir, 'drive');
process.env.SPRINT_AGY = join(dir, 'no-agy');
after(() => rmSync(dir, { recursive: true, force: true }));

test('every file sent ends with an answer: added, already there, or refused and why', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const data = join(dir, 'data');
  createLibrary(data).saveSettings({ exams: [{ id: 'c1', code: '', title: 'Droit', date: '', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  const api = createApi(data, { run: async () => ({}) });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = async (name: string, content: string) => {
    const res = await fetch(`${url}/api/sources/upload?course=c1&name=${encodeURIComponent(name)}`, { method: 'POST', body: content });
    return [res.status, (await res.json()) as { known?: boolean; error?: string }] as const;
  };

  assert.deepEqual([(await send('Notes.DOCX', 'un'))[1].known, (await send('copie.docx', 'un'))[1].known], [false, true]);
  const [old, why] = await send('cours.doc', 'deux');
  assert.equal(old, 415);
  assert.match(why.error!, /\.docx/);
  assert.match((await send('page.pages', 'trois'))[1].error!, /PDF/);
  assert.match((await send('archive.zip', 'quatre'))[1].error!, /PDF, Word/);
  assert.match((await send('vide.pdf', ''))[1].error!, /vide/);
});
