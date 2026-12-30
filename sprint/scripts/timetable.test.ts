import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'sprint-timetable-'));
process.env.SPRINT_HOME = dir;
process.env.SPRINT_DATA = join(dir, 'data');
process.env.SPRINT_AGY = join(dir, 'no-agy');
after(() => rmSync(dir, { recursive: true, force: true }));

test('a written timetable gives the courses when none has been typed yet', async (t) => {
  const { createApi } = await import('../server/api');
  const written = 'Lun 11/01 09h00 - 12h00 LDROI1220 Droit des contrats';
  let listed = 1;
  const api = createApi(join(dir, 'data'), {
    run: async (ask) => {
      if (!ask.schema) return written;
      return { exams: Array.from({ length: listed }, () => ({ title: 'Droit des contrats', code: 'LDROI1220', date: '2027-01-11', time: '09:00', minutes: 180, quote: written })) };
    },
  });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = async () => (await fetch(`${url}/api/discover/timetable?name=horaire.png`, { method: 'POST', body: 'PNG' })).json();

  const [exam] = (await send()).found;
  assert.deepEqual([exam.title, exam.code, exam.date, exam.time, exam.minutes], ['Droit des contrats', 'LDROI1220', '2027-01-11', '09:00', 180]);

  // The timetable of a whole faculty is not one student's: their courses are asked first
  listed = 40;
  assert.match((await send()).error, /Ajoute d’abord tes cours/);
});
