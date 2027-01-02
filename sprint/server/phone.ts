/**
 * A page sent from the student's phone. The engine only listens on this computer; while the student asks for it, a
 * second server is opened on the local network. It serves one page under an address nobody can guess, takes images
 * and PDF files, and closes by itself. Nothing else of Tiwi is reachable through it.
 */
import { randomBytes } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { renderSVG } from 'uqr';
import { extensionOf } from './extract';
import { body } from './services';
import { sniff } from './store';

const MAX_FILE = 30 * 1024 * 1024;
const MAX_ITEMS = 20;
const TTL = 10 * 60_000;

type Nics = Record<string, { family: string | number; address: string; internal: boolean }[] | undefined>;

/** The address of this computer on the Wi-Fi or the cable, not on a virtual network of its own. */
export function lanAddress(nics: Nics = networkInterfaces()): string | null {
  const virtual = /^(lo|docker|br-|veth|virbr|tailscale|tun|tap|wg|zt|vmnet|vboxnet|utun|bridge|awdl|llw)/i;
  const found = Object.entries(nics)
    .filter(([name]) => !virtual.test(name))
    .flatMap(([name, list]) => (list ?? []).map((a) => ({ name, ...a })))
    // Neither link-local nor the range private networks such as Tailscale use
    .filter((a) => (a.family === 'IPv4' || a.family === 4) && !a.internal && !/^(169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(a.address));
  const rank = (a: { name: string; address: string }) =>
    (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address) ? 0 : 2) + (/^(wl|wi-?fi|en|eth)/i.test(a.name) ? 0 : 1);
  return found.sort((a, b) => rank(a) - rank(b))[0]?.address ?? null;
}

const WORDS = {
  fr: {
    title: 'Envoie ta page', photo: 'Prendre une photo', choose: 'Choisir une photo ou un PDF', note: 'Elle va sur ton ordinateur, par ce Wi-Fi.',
    sending: 'Envoi…', sent: 'Page envoyée', there: 'Elle est sur ton ordinateur, dans ta réponse.', again: 'Envoyer une autre page',
    refused: 'Envoie une photo (JPEG, PNG) ou un PDF de 30 Mo au plus.', lost: 'Ton ordinateur ne répond plus : affiche à nouveau le QR code.',
  },
  en: {
    title: 'Send your page', photo: 'Take a photo', choose: 'Choose a photo or a PDF', note: 'It goes to your computer, over this Wi-Fi.',
    sending: 'Sending…', sent: 'Page sent', there: 'It is on your computer, in your answer.', again: 'Send another page',
    refused: 'Send a photo (JPEG, PNG) or a PDF of 30 MB at most.', lost: 'Your computer no longer answers: show the QR code again.',
  },
};

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function page(title: string, lang: keyof typeof WORDS): string {
  const w = WORDS[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Tiwi</title><style>
:root{color-scheme:light dark;--bg:#fcf4e8;--card:#fffcf6;--ink:#06343b;--muted:#46656a;--accent:#9d4a2a;--on:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#06252b;--card:#0c333a;--ink:#f6efe2;--muted:#a9c2c5;--accent:#e08a63;--on:#06252b}}
body{margin:0;padding:24px;font:17px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--ink)}
h1{font:500 28px/1.3 Georgia,serif}p{color:var(--muted)}
label,button{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;min-height:56px;margin:12px 0;padding:0 16px;border:1px solid var(--muted);border-radius:12px;background:var(--card);color:var(--ink);font:600 17px system-ui,sans-serif}
.main{background:var(--accent);border-color:var(--accent);color:var(--on)}
label:focus-within,button:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
input{position:absolute;opacity:0;width:1px;height:1px}[hidden]{display:none}
</style></head><body>
<p>Tiwi${title ? ` · ${escape(title)}` : ''}</p>
<main id="ask"><h1>${w.title}</h1>
<label class="main">${w.photo}<input type="file" accept="image/jpeg,image/png" capture="environment"></label>
<label>${w.choose}<input type="file" accept="image/jpeg,image/png,application/pdf"></label>
<p>${w.note}</p></main>
<main id="done" hidden><h1>${w.sent}</h1><p>${w.there}</p><button type="button" class="main">${w.again}</button></main>
<p id="status" role="status"></p>
<script>
const $ = (id) => document.getElementById(id);
for (const input of document.querySelectorAll('input')) input.onchange = async () => {
  const file = input.files[0];
  if (!file) return;
  $('status').textContent = ${JSON.stringify(w.sending)};
  try {
    const res = await fetch(location.pathname + '?name=' + encodeURIComponent(file.name), { method: 'POST', body: file });
    if (!res.ok) throw res.status;
    $('status').textContent = '';
    $('ask').hidden = true;
    $('done').hidden = false;
  } catch (e) {
    $('status').textContent = e === 415 ? ${JSON.stringify(w.refused)} : ${JSON.stringify(w.lost)};
  }
  input.value = '';
};
document.querySelector('button').onclick = () => { $('done').hidden = true; $('ask').hidden = false; };
</script></body></html>`;
}

interface Session { id: string; server: Server; timer: NodeJS.Timeout; items: unknown[] }

export function createPhone(add: (name: string, bytes: Buffer) => Promise<unknown>, o: { host?: () => string | null; ttl?: number } = {}) {
  let current: Session | null = null;

  const close = (id?: string) => {
    if (!current || (id && id !== current.id)) return;
    clearTimeout(current.timer);
    current.server.close();
    current.server.closeAllConnections();
    current = null;
  };

  const reply = (res: ServerResponse, status: number, type = 'text/plain', text = '') =>
    res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }).end(text);

  return {
    close,
    /** What arrived since the panel was opened. */
    look: (id: string) => (current?.id === id ? { open: true, items: current.items } : { open: false, items: [] }),
    async open(title: string, lang: string) {
      const host = (o.host ?? lanAddress)();
      if (!host) throw new Error(lang === 'en' ? 'This computer is on no network: join the Wi-Fi your phone is on.' : 'Cet ordinateur n’est sur aucun réseau : rejoins le Wi-Fi de ton téléphone.');
      close();
      const id = randomBytes(8).toString('hex');
      const path = `/p/${randomBytes(18).toString('base64url')}`;
      const items: unknown[] = [];
      const server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://phone');
        if (url.pathname !== path) return void reply(res, 404);
        if (req.method === 'GET') return void reply(res, 200, 'text/html', page(title, lang === 'en' ? 'en' : 'fr'));
        if (req.method !== 'POST') return void reply(res, 405);
        void (async () => {
          try {
            const bytes = await body(req, MAX_FILE);
            const ext = extensionOf(url.searchParams.get('name') ?? '');
            const kind = sniff(bytes);
            const fits = ext === 'pdf' ? kind === 'pdf' : ['png', 'jpg', 'jpeg'].includes(ext) && !!kind && kind !== 'pdf';
            if (!fits || items.length >= MAX_ITEMS) return void reply(res, 415);
            items.push(await add(`page.${ext}`, bytes));
            reply(res, 200);
          } catch {
            reply(res, 415);
          }
        })();
      });
      await new Promise<void>((done, fail) => server.once('error', fail).listen(0, host, done));
      // Asked twice at once: the other request has opened one meanwhile
      close();
      const timer = setTimeout(() => close(id), o.ttl ?? TTL);
      timer.unref();
      current = { id, server, timer, items };
      const address = server.address() as { port: number };
      const url = `http://${host}:${address.port}${path}`;
      return { id, url, qr: `data:image/svg+xml,${encodeURIComponent(renderSVG(url))}` };
    },
  };
}
