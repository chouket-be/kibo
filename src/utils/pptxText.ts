/**
 * Text of PowerPoint slides (.pptx), read on the device. A .pptx is a zip of XML parts: only the end of the file, its
 * list of entries and the parts that hold text are read, so the pictures and videos of a large deck stay on disk.
 */

const MAX_DIRECTORY = 8 * 1024 * 1024;

type Entry = { flags: number; method: number; size: number; offset: number };

const bad = () => new Error('unreadable pptx');

const view = async (blob: Blob) => new DataView(await blob.arrayBuffer());

/** The list of entries at the end of a zip. ZIP64 is refused: a deck is far below 4 GB. */
async function directory(file: Blob): Promise<Map<string, Entry>> {
  // The end record is 22 bytes, followed by a comment of at most 65535
  const tail = await view(file.slice(Math.max(0, file.size - 22 - 0xffff)));
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  const count = tail.getUint16(end + 10, true);
  const length = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (count === 0xffff || length > MAX_DIRECTORY || start + length > file.size) throw bad();

  const list = await view(file.slice(start, start + length));
  const entries = new Map<string, Entry>();
  for (let at = 0, i = 0; i < count; i++) {
    if (list.getUint32(at, true) !== 0x02014b50) throw bad();
    const nameLength = list.getUint16(at + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, nameLength));
    entries.set(name, {
      flags: list.getUint16(at + 8, true),
      method: list.getUint16(at + 10, true),
      size: list.getUint32(at + 20, true),
      offset: list.getUint32(at + 42, true),
    });
    at += 46 + nameLength + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
  }
  return entries;
}

/**
 * Reads entries as text, `maxBytes` of it in all: a zip bomb is stopped by the bytes that really come out, whatever
 * sizes the zip declares.
 */
function reader(file: Blob, entries: Map<string, Entry>, maxBytes: number) {
  let left = maxBytes;
  return async (name: string): Promise<string> => {
    const entry = entries.get(name);
    // Bit 0: encrypted. Method 0: stored, 8: deflated
    if (!entry || entry.flags & 1 || (entry.method !== 0 && entry.method !== 8)) throw bad();
    const header = await view(file.slice(entry.offset, entry.offset + 30));
    if (header.getUint32(0, true) !== 0x04034b50) throw bad();
    // The local header has its own name and extra lengths, not always those of the list
    const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
    if (start + entry.size > file.size) throw bad();
    const data = file.slice(start, start + entry.size);
    const stream = entry.method === 8 ? data.stream().pipeThrough(new DecompressionStream('deflate-raw')) : data.stream();
    // getReader(), not `for await`: Safari does not iterate streams
    const chunks = stream.getReader();
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await chunks.read();
      if (done) return text + decoder.decode();
      left -= value.byteLength;
      if (left < 0) {
        await chunks.cancel();
        throw bad();
      }
      text += decoder.decode(value, { stream: true });
    }
  };
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeEntities = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex: string, dec: string, name: string) =>
    name ? NAMED[name] ?? all : String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10))
  );

const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`))?.[2];

/** The parts of the slides, in the order they are shown. Their file numbers are not that order. */
function slideNames(presentation: string, relations: string): string[] {
  const targets = new Map(
    [...relations.matchAll(/<Relationship\s[^>]*>/g)].map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')])
  );
  return [...presentation.matchAll(/<p:sldId\s[^>]*>/g)].map(([tag]) => {
    const target = targets.get(attribute(tag, 'r:id'));
    if (!target) throw bad();
    // Relative to ppt/, or absolute in the zip
    return new URL(target, 'http://zip/ppt/').pathname.slice(1);
  });
}

const TOKENS = /<(\/?)(mc:Fallback|a:fld|[ap]:txBody|a:p|a:pPr|a:buAutoNum|a:br)\b([^<>]*)>|<([am]):t(?:\s[^<>]*)?>([^<]*)<\/\4:t>/g;

const ROMAN = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'],
  [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
] as const;

function listLabel(n: number, type: string): string {
  let label = '';
  if (type.startsWith('alpha')) {
    for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) label = String.fromCharCode(65 + (i - 1) % 26) + label;
  } else if (type.startsWith('roman') && n < 4000) {
    for (const [value, glyph] of ROMAN) {
      label += glyph.repeat(Math.floor(n / value));
      n %= value;
    }
  }
  // shortcut: use decimal ordinals for native-script styles until exact glyphs are needed.
  label ||= String(n);
  if (/^(alpha|roman)Lc/.test(type)) label = label.toLowerCase();
  if (type.endsWith('ParenBoth')) return `(${label})`;
  if (type.endsWith('ParenR')) return `${label})`;
  if (type.endsWith('Period')) return `${label}.`;
  if (type.endsWith('Minus')) return `${label}-`;
  return label;
}

/** One pass over a slide; text bodies each have their own list counters. */
function slideText(xml: string): string {
  let text = '';
  let paragraph = '';
  let inParagraph = false;
  let inProperties = false;
  let level = 0;
  let type = '';
  let start = 0;
  const lists: { type: string; start: number; n: number }[] = [];
  // Left out: the same content again for older readers, and the slide number and date
  let skipping = '';
  for (const [, closing, tag, attributes, , words] of xml.matchAll(TOKENS)) {
    if (skipping) {
      if (closing && tag === skipping) skipping = '';
      continue;
    }
    const empty = attributes?.endsWith('/');
    if (!closing && !empty && (tag === 'mc:Fallback' || (tag === 'a:fld' && /^(?:slidenum|datetime)/.test(attribute(attributes, 'type') ?? '')))) {
      skipping = tag;
    } else if (tag === 'p:txBody' || tag === 'a:txBody') {
      lists.length = 0;
    } else if (tag === 'a:p' && !closing && !empty) {
      paragraph = '';
      inParagraph = true;
      inProperties = false;
      level = start = 0;
      type = '';
    } else if (tag === 'a:pPr' && inParagraph) {
      inProperties = !closing && !empty;
      if (!closing) level = Number(attribute(attributes, 'lvl')?.match(/^[0-8]$/)?.[0] ?? 0);
    } else if (tag === 'a:buAutoNum' && !closing && inProperties) {
      type = attribute(attributes, 'type') ?? 'arabicPeriod';
      const value = Number(attribute(attributes, 'startAt'));
      start = Number.isInteger(value) && value >= 1 && value <= 32767 ? value : 0;
    } else if (tag === 'a:p' && closing && inParagraph) {
      if (paragraph.trim()) {
        lists.length = Math.min(lists.length, level + 1);
        if (type) {
          let list = lists[level];
          if (!list || list.type !== type || (start && start !== list.start)) {
            list = lists[level] = { type, start: start || 1, n: (start || 1) - 1 };
          }
          text += `${listLabel(++list.n, type)} ${paragraph.trimStart()}`;
        } else {
          lists.length = Math.min(lists.length, level);
          text += paragraph;
        }
      } else text += paragraph;
      text += '\n';
      inParagraph = false;
    } else if (words !== undefined || (tag === 'a:br' && !closing)) {
      if (inParagraph) paragraph += words ?? '\n';
      else text += words ?? '\n';
    }
  }
  return decodeEntities(text).replace(/\n\s*\n/g, '\n').trim();
}

/**
 * One block `[p. n]` per slide with text, as for a PDF; `''` when no slide has any. Throws when the file cannot be
 * read or is not a .pptx. Speaker notes, and the text inside pictures, charts and SmartArt, are not taken.
 */
export async function pptxText(file: Blob, maxBytes = 64 * 1024 * 1024): Promise<string> {
  const read = reader(file, await directory(file), maxBytes);
  const names = slideNames(await read('ppt/presentation.xml'), await read('ppt/_rels/presentation.xml.rels'));
  const slides: string[] = [];
  for (const [i, name] of names.entries()) {
    const text = slideText(await read(name));
    if (text) slides.push(`[p. ${i + 1}]\n${text}`);
  }
  return slides.join('\n\n');
}
