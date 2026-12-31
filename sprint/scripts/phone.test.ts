import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createPhone, lanAddress } from '../server/phone';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const got: string[] = [];
const phone = createPhone(async (name) => (got.push(name), { pages: [`page-${got.length}`] }), { host: () => '127.0.0.1' });
after(() => phone.close());
const send = (url: string, name: string, bytes: Buffer = PNG) => fetch(`${url}?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Uint8Array(bytes) });

test('a photo sent to the address shown arrives, and only there', async () => {
  const s = await phone.open('Réseaux <b>', 'fr');
  assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/p\/[\w-]{20,}$/);
  assert.match(s.qr, /^data:image\/svg\+xml,/);

  const page = await (await fetch(s.url)).text();
  assert.match(page, /Envoie ta page/);
  assert.match(page, /Réseaux &#60;b&#62;/);

  assert.equal((await send(s.url, 'photo.png')).status, 200);
  assert.deepEqual(phone.look(s.id), { open: true, items: [{ pages: ['page-1'] }] });

  const wrong = s.url.replace(/.{4}$/, 'aaaa');
  assert.equal((await fetch(wrong)).status, 404);
  assert.equal((await send(wrong, 'photo.png')).status, 404);
  assert.equal((await fetch(new URL('/api/status', s.url))).status, 404);
  assert.equal(got.length, 1);
});

test('only images and PDF files are taken', async () => {
  const s = await phone.open('', 'en');
  const before = got.length;
  assert.equal((await send(s.url, 'notes.docx')).status, 415);
  assert.equal((await send(s.url, 'faux.png', Buffer.from('<html>'))).status, 415);
  assert.equal((await send(s.url, 'faux.pdf')).status, 415);
  assert.equal(got.length, before);
});

test('closing the panel, asking again or waiting too long ends the address', async () => {
  const first = await phone.open('', 'fr');
  const second = await phone.open('', 'fr');
  await assert.rejects(fetch(first.url), 'the earlier address is gone');
  phone.close(second.id);
  await assert.rejects(fetch(second.url));
  assert.equal(phone.look(second.id).open, false);

  const short = createPhone(async () => ({}), { host: () => '127.0.0.1', ttl: 30 });
  const s = await short.open('', 'fr');
  await new Promise((r) => setTimeout(r, 120));
  await assert.rejects(fetch(s.url));
  assert.equal(short.look(s.id).open, false);
});

test('two requests at once leave one address only', async () => {
  const [a, b] = await Promise.all([phone.open('', 'fr'), phone.open('', 'fr')]);
  const answers = await Promise.all([a, b].map((s) => fetch(s.url).then((r) => r.status, () => 0)));
  assert.deepEqual(answers.sort(), [0, 200]);
});

test('without a local network, it says so', async () => {
  await assert.rejects(createPhone(async () => ({}), { host: () => null }).open('', 'fr'), /réseau/);
});

test('the address of the Wi-Fi is chosen, not one of a virtual network', () => {
  const v4 = (address: string, internal = false) => [{ family: 'IPv4', address, internal }];
  assert.equal(lanAddress({ lo: v4('127.0.0.1', true), docker0: v4('172.17.0.1'), tailscale0: v4('100.101.2.3'), 'br-1a2b': v4('172.18.0.1'), wlp2s0: v4('192.168.1.24') }), '192.168.1.24');
  assert.equal(lanAddress({ 'vEthernet (WSL)': v4('172.20.0.1'), 'Wi-Fi': v4('10.3.4.5') }), '10.3.4.5');
  // Some universities give public addresses
  assert.equal(lanAddress({ en0: v4('130.104.1.2') }), '130.104.1.2');
  assert.equal(lanAddress({ lo: v4('127.0.0.1', true), en0: v4('169.254.1.2') }), null);
});
