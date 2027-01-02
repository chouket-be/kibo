import assert from 'node:assert/strict';
import { once } from 'node:events';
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

test('unreadable calendar uploads return a calendar error without asking an assistant', async (t) => {
  // The engine reads the test's isolated paths at import time.
  const { createApi } = await import('../server/api');
  const api = createApi(join(dir, 'unreadable'), { run: async () => assert.fail('an .ics must not be sent to the assistant') });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await once(server.listen(0, '127.0.0.1'), 'listening');
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/discover/timetable?name=Examens.ICS&title=Algèbre`;
  for (const body of [
    'not a calendar',
    'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:NOT--A--DATE\r\nSUMMARY:Algebra exam\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n',
  ]) {
    const res = await fetch(url, { method: 'POST', body });
    assert.equal(res.status, 422);
    const error = await res.json();
    assert.equal(error.code, 'invalid-calendar');
    assert.doesNotMatch(error.error, /NOT--A--DATE|invalid date-time/i);
  }
});

test('a page of a weekly timetable gives its exams, matched to the courses or new', async () => {
  const { createDiscovery } = await import('../server/discover');
  const page = 'Lundi 11/01\nCM LDROI1220 Droit des contrats\nExamen LDROI1220 Droit des contrats 09:00\nExamen LECON1101 Économie 14:00';
  const scanner = { look: async () => ({ current: { title: 'Horaire', text: page, links: [] }, shot: async () => {} }) };
  let asked: { files?: unknown[]; system: string } | undefined;
  const discovery = createDiscovery(async (ask) => {
    asked = ask;
    return {
      exams: [
        { course: 0, title: 'Droit', date: '2027-01-11', time: '09:00', quote: 'Examen LDROI1220 Droit des contrats' },
        { title: 'Économie', code: 'LECON1101', date: '2027-01-12', time: '14:00', quote: 'Examen LECON1101 Économie' },
        { title: 'Inventé', date: '2027-01-13', quote: 'rien de tel sur la page' },
      ],
    };
  }, scanner as never, dir);

  const read = await discovery.timetablePage(['Droit des contrats']);
  assert.deepEqual(read.exams.map((e) => [e.course, e.date]), [[0, '2027-01-11']]);
  assert.deepEqual(read.found.map((e) => [e.title, e.code, e.date]), [['Économie', 'LECON1101', '2027-01-12']]);
  // The picture of the page goes too: in a grid, the text alone does not say which day
  assert.equal(asked!.files!.length, 1);
  assert.match(asked!.system, /weekly class timetable/);
});
