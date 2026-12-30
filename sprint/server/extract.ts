import { MEDIA } from './media';
import { strFromU8, unzipSync } from 'fflate';
import { extractText, getDocumentProxy } from 'unpdf';

const PAGES = ['pdf', 'pptx', 'docx', 'txt', 'md', 'html', 'csv', 'ipynb', 'png', 'jpg', 'jpeg'];
/** Everything a course can be made of. */
export const DOCUMENTS = [...PAGES, ...MEDIA];
export const extensionOf = (name: string): string => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

export interface Extracted {
  pages: string[];
  /** True when the pages have to be looked at: slides full of drawings, scans, photos. */
  look: boolean;
}

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(#\d+|\w+);/g, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(Number(e.slice(1))) : entities[e] ?? m));

/** Text of an Office file: its XML parts, one line per paragraph. */
function office(bytes: Uint8Array, part: RegExp): string[] {
  const files = unzipSync(bytes, { filter: (f) => part.test(f.name) });
  const num = (n: string) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0);
  return Object.keys(files)
    .sort((a, b) => num(a) - num(b))
    .map((name) =>
      // The words and the ends of lines are picked out: everything else in the file is layout
      decode([...strFromU8(files[name]).matchAll(/<(?:a|w):t(?: [^>]*)?>([^<]*)<\/(?:a|w):t>|<\/(?:a|w):p>|<w:tab\/>/g)].map((m) => m[1] ?? (m[0] === '<w:tab/>' ? '\t' : '\n')).join('')).trim()
    );
}

export async function extract(name: string, bytes: Buffer): Promise<Extracted> {
  const ext = extensionOf(name);
  if (ext === 'pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: false });
    const average = text.reduce((a, p) => a + words(p), 0) / Math.max(1, text.length);
    return { pages: text, look: average < 180 };
  }
  if (ext === 'pptx') return { pages: office(bytes, /^ppt\/slides\/slide\d+\.xml$/), look: false };
  if (ext === 'docx') return { pages: office(bytes, /^word\/document\.xml$/), look: false };
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') return { pages: [''], look: true };
  let text = bytes.toString('utf8');
  if (ext === 'ipynb') {
    const nb = JSON.parse(text) as { cells?: { source?: string | string[] }[] };
    text = (nb.cells ?? []).map((c) => [c.source ?? ''].flat().join('')).join('\n\n');
  }
  if (ext === 'html') text = decode(text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ''));
  return { pages: [text], look: false };
}
