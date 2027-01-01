import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import type { Ask } from '../server/agents/types';
import { createExtra } from '../server/extra-routes';
import { createHandwriting } from '../server/handwriting';
import { createStore } from '../server/store';

const dir = mkdtempSync(join(tmpdir(), 'sprint-hand-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const picture = (w = 40, h = 40) => {
  const c = createCanvas(w, h);
  c.getContext('2d').fillRect(0, 0, w / 2, h / 2);
  return c.toBuffer('image/png');
};

function setup(name: string) {
  const store = createStore(join(dir, name));
  const asks: Ask[] = [];
  const run = async (ask: Ask) => (asks.push(ask), ask.schema ? { mistakes: [{ expected: 'main', read: 'mam' }] } : 'un deux');
  return { store, asks, run };
}

test('one text per page, read at once, with no sheet copied first', async () => {
  const { store, asks, run } = setup('read');
  const hand = createHandwriting(store, run);
  const ids = [store.saveImage(picture())!.id, store.saveImage(picture())!.id];
  assert.deepEqual(await hand.transcribe(ids), ['un deux', 'un deux']);
  assert.equal(asks[0].files!.length, 1);
  await assert.rejects(hand.transcribe(['absent.png']), /page/i);
});

test('a missing middle page rejects the whole batch before reading any page', async () => {
  const { store, asks, run } = setup('missing');
  const hand = createHandwriting(store, run);
  const first = store.saveImage(picture())!.id;
  const last = store.saveImage(picture(60))!.id;
  await assert.rejects(hand.transcribe([first, 'absent.png', last]), /page 2/i);
  assert.equal(asks.length, 0);
});

test('what the student corrects is given to the next reading', async () => {
  const { store, asks, run } = setup('learn');
  const hand = createHandwriting(store, run);
  await hand.correction('mam', 'main');
  await hand.transcribe([store.saveImage(picture())!.id]);
  assert.match(asks.at(-1)!.system, /main -> mam/);
  asks.length = 0;
  await hand.correction('same', ' same ');
  assert.equal(asks.length, 0, 'nothing corrected, nothing asked');
});

test('the two sheets: four readings of the first choose how to read, then it is shown as an example', async () => {
  const { store, asks, run } = setup('sheets');
  const hand = createHandwriting(store, run);
  const first = hand.status().sheet!.id;
  await hand.sheet([store.saveImage(picture(80, 80))!.id]);
  assert.equal(asks.filter((a) => !a.schema).length, 4);
  assert.notEqual(hand.status().sheet!.id, first);
  await hand.sheet([store.saveImage(picture())!.id]);
  assert.equal(hand.status().sheet, null);
  assert.equal(hand.status().scores.length, 2);
  asks.length = 0;
  await hand.transcribe([store.saveImage(picture())!.id]);
  assert.equal(asks[0].files!.length >= 2, true, 'the known page comes first');
  assert.match(asks[0].prompt, /<known>/);
  await assert.rejects(hand.sheet([store.saveImage(picture())!.id]), /feuille/i);
});

test('the window sends a photo or a document and gets back a page or its text', async (t) => {
  const { store, run } = setup('http');
  const extra = createExtra(store, run);
  const server = createServer((req, res) => void extra.raw(req, res, new URL(req.url!, 'http://localhost')).then((taken) => taken || res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const add = async (name: string, bytes: Buffer | string) => {
    const res = await fetch(`${url}/api/pages/add?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Uint8Array(Buffer.from(bytes)) });
    return { status: res.status, ...((await res.json()) as { pages?: string[]; text?: string; error?: string }) };
  };

  const photo = await add('copie.jpg', picture(5000, 1000));
  assert.equal(photo.pages!.length, 1);
  const served = await fetch(`${url}/api/pages/image/${photo.pages![0]}`);
  assert.match(served.headers.get('content-type')!, /image\//);
  const { loadImage } = await import('@napi-rs/canvas');
  assert.equal((await loadImage(Buffer.from(await served.arrayBuffer()))).width, 2400, 'a large photo is reduced');

  assert.equal((await add('notes.md', '# Offre\nune réponse tapée')).text, '# Offre\nune réponse tapée');
  assert.equal((await add('programme.exe', 'MZ')).status, 415);
  assert.equal((await add('fausse.png', 'pas une image')).status, 415);
  assert.equal((await fetch(`${url}/api/pages/image/..%2Fsettings.json`)).status, 404);
});
