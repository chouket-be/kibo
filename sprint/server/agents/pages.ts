/** Pages as images, for the providers that cannot open a document themselves. */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { getDocumentProxy, renderPageAsImage } from 'unpdf';
import type { AskFile } from './types';

export async function renderPages(path: string, from: number, to: number, dir: string, scale = 1.6): Promise<string[]> {
  const out = mkdtempSync(join(dir, 'pages-'));
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(path)));
  const images: string[] = [];
  for (let page = from; page <= Math.min(to, pdf.numPages); page++) {
    const image = await renderPageAsImage(pdf, page, { canvasImport: () => import('@napi-rs/canvas'), scale });
    const file = join(out, `page-${page}.png`);
    writeFileSync(file, new Uint8Array(image));
    images.push(file);
  }
  return images;
}

/** The images of what a request is about. */
export async function images(files: AskFile[], dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const { path, pages } of files) {
    const ext = extname(path).toLowerCase();
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') out.push(path);
    else if (ext === '.pdf') out.push(...(await renderPages(path, pages?.[0] ?? 1, pages?.[1] ?? 20, dir)));
    else throw new Error(`Ce fichier ne peut pas être lu par cet agent : ${ext}`);
  }
  return out;
}
