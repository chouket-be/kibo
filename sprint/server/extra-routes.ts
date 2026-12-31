/** What the later steps add to the engine, so that `api.ts` does not move for each of them. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, relative, sep } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { refusal } from '../src/utils/formats';
import { renderPages } from './agents/pages';
import type { AskFile, Runner } from './agents/types';
import { detectClouds, localFolder, obsidianVaults } from './drive';
import { extensionOf, extract } from './extract';
import { createHandwriting } from './handwriting';
import { createNotebook } from './notebook';
import { createNotion } from './notion';
import { findPages } from './notion-pages';
import { createLibrary } from './library';
import { HOME } from './paths';
import { createPhone } from './phone';
import { createStyles } from './style';
import { body } from './services';
import { sniff, type Store } from './store';

const MAX_FILE = 30 * 1024 * 1024;
const MAX_PAGES = 10;
/** Enough to read small handwriting, small enough for every agent. */
const MAX_SIDE = 2400;
const TYPED = ['docx', 'pptx', 'txt', 'md', 'html', 'csv', 'ipynb'];

/** The pages sent with an answer, as files of the request. Only names the store itself gave are taken. */
export function pageFiles(store: Store, pages: unknown): AskFile[] | undefined {
  const files = (Array.isArray(pages) ? pages : []).filter((id): id is string => typeof id === 'string' && !!store.image(id));
  return files.length ? files.map((id) => ({ path: store.file(join('images', id)) })) : undefined;
}

async function reduced(bytes: Buffer): Promise<Buffer> {
  const image = await loadImage(bytes);
  const ratio = MAX_SIDE / Math.max(image.width, image.height);
  if (ratio >= 1) return bytes;
  const canvas = createCanvas(Math.round(image.width * ratio), Math.round(image.height * ratio));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toBuffer('image/jpeg', 90);
}

class Refused extends Error {}

/** A file added to an answer: pages to be read, or the text of a typed document. */
async function add(store: Store, name: string, bytes: Buffer): Promise<{ pages: string[] } | { text: string }> {
  const ext = extensionOf(name);
  if (ext === 'pdf' && sniff(bytes) === 'pdf') {
    const found = await extract(name, bytes);
    if (!found.look) return { text: found.pages.join('\n\n').trim() };
    const dir = mkdtempSync(store.file('pdf-'));
    try {
      writeFileSync(join(dir, 'in.pdf'), bytes);
      const images = await renderPages(join(dir, 'in.pdf'), 1, MAX_PAGES, dir, 2.5);
      const pages = [];
      for (const image of images) pages.push(store.saveImage(await reduced(readFileSync(image)))!.id);
      return { pages };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const kind = sniff(bytes);
  if ((ext === 'png' || ext === 'jpg' || ext === 'jpeg') && kind && kind !== 'pdf') return { pages: [store.saveImage(await reduced(bytes))!.id] };
  if (TYPED.includes(ext)) {
    const text = (await extract(name, bytes)).pages.join('\n\n').trim();
    if (text) return { text };
  }
  throw new Refused(ext === 'heic' ? 'Les photos HEIC ne sont pas lues : envoie-la en JPEG.' : refusal(name));
}

/** The places a course may follow without browsing for them. */
function places(data: string) {
  const allowed = (path: string) => {
    try {
      localFolder(path, data);
      return true;
    } catch {
      return false;
    }
  };
  return {
    clouds: detectClouds().filter((c) => allowed(c.path)).map((c) => ({ name: c.name, path: relative(HOME, c.path).split(sep).join('/') })),
    vaults: obsidianVaults().filter((v) => allowed(v.path)),
  };
}

export function createExtra(store: Store, run: Runner, notion = createNotion(join(store.dir, 'notion.json'))) {
  const writing = createHandwriting(store, run);
  const notebook = createNotebook(store);
  const styles = createStyles(store, createLibrary(store.dir), run);
  const phone = createPhone((name, bytes) => add(store, name, bytes));
  const view = (b: Record<string, unknown>) => styles.view(String(b.courseId), String(b.chapterId));
  const ids = (pages: unknown) => (Array.isArray(pages) ? pages.map(String) : []);
  const json = (res: ServerResponse, status: number, value: unknown) =>
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(value));

  return {
    routes: {
      'POST /api/pages/read': async (b: Record<string, unknown>) => ({ pages: await writing.transcribe(ids(b.pages)) }),
      'POST /api/pages/correction': async (b: Record<string, unknown>) => (await writing.correction(String(b.read), String(b.text)), { ok: true }),
      'GET /api/writing': () => writing.status(),
      'POST /api/phone/open': (b: Record<string, unknown>) => phone.open(String(b.title ?? '').slice(0, 120), String(b.lang)),
      'GET /api/phone': (_b: Record<string, unknown>, url: URL) => phone.look(url.searchParams.get('id') ?? ''),
      'POST /api/phone/close': (b: Record<string, unknown>) => (phone.close(String(b.id)), { ok: true }),
      'GET /api/folders/places': () => places(store.dir),
      'GET /api/notion': () => ({ connected: notion.connected() }),
      'POST /api/notion/connect': () => notion.connect(),
      'POST /api/notion/disconnect': () => (notion.disconnect(), { ok: true }),
      'GET /api/notion/search': async (_b: Record<string, unknown>, url: URL) => ({ pages: await findPages(notion.call, url.searchParams.get('q') ?? '') }),
      'POST /api/style': view,
      'POST /api/style/apply': (b: Record<string, unknown>) => (styles.apply(String(b.courseId), b.whole ? undefined : String(b.chapterId), b.style), view(b)),
      'POST /api/style/restore': (b: Record<string, unknown>) => (styles.restore(String(b.courseId), String(b.chapterId)), view(b)),
      'POST /api/notebook/pull': (b: Record<string, unknown>) => notebook.pull(Number(b.since) || Date.now()),
      'POST /api/writing/sheet': async (b: Record<string, unknown>) => ({ ...(await writing.sheet(ids(b.pages))), status: writing.status() }),
    },
    /** Files go in and out as they are, not as JSON. True when the request was one of these. */
    async raw(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
      if (req.method === 'GET' && url.pathname.startsWith('/api/pages/image/')) {
        const image = store.image(url.pathname.slice('/api/pages/image/'.length));
        if (image) res.writeHead(200, { 'content-type': image.mediaType, 'x-content-type-options': 'nosniff' }).end(image.bytes);
        else json(res, 404, { error: 'Introuvable' });
        return true;
      }
      if (req.method !== 'POST' || url.pathname !== '/api/pages/add') return false;
      try {
        json(res, 200, await add(store, url.searchParams.get('name') ?? '', await body(req, MAX_FILE)));
      } catch (e) {
        store.log('error', { where: url.pathname, message: (e as Error).message });
        json(res, e instanceof Refused ? 415 : 500, { error: (e as Error).message });
      }
      return true;
    },
  };
}
