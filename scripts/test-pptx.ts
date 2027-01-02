import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { pptxText } from '../src/utils/pptxText';

type Part = { name: string; data: string; stored?: boolean; declared?: number };

/** A zip as PowerPoint writes it; the CRC is left at 0, which the reader does not check. */
function zip(parts: Part[]): Blob {
  const files: Buffer[] = [];
  const list: Buffer[] = [];
  let offset = 0;
  for (const { name, data, stored, declared } of parts) {
    const raw = Buffer.from(data);
    const body = stored ? raw : deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(declared ?? raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(stored ? 0 : 8, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(declared ?? raw.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    files.push(local, Buffer.from(name), body);
    list.push(entry, Buffer.from(name));
    offset += 30 + name.length + body.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Blob([new Uint8Array(Buffer.concat([...files, directory, end]))]);
}

const paragraph = (text: string) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`;

/** A deck whose slides are shown in the order given, each slide under its own file name. */
function deck(slides: Part[]): Part[] {
  const ids = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('');
  // Absolute for the first target, relative for the others: both are allowed
  const relations = slides
    .map(({ name }, i) => `<Relationship Target="${i ? name.replace('ppt/', '') : `/${name}`}" Id="rId${i + 2}"/>`)
    .join('');
  return [
    { name: 'ppt/presentation.xml', data: `<p:presentation><p:sldMasterIdLst><p:sldMasterId id="1" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${ids}</p:sldIdLst></p:presentation>` },
    { name: 'ppt/_rels/presentation.xml.rels', data: `<Relationships>${relations}</Relationships>`, stored: true },
    ...slides,
  ];
}

const slide = (n: number, body: string, stored = false): Part => ({ name: `ppt/slides/slide${n}.xml`, data: `<p:sld>${body}</p:sld>`, stored });

const tests: [string, () => Promise<void>][] = [
  ['slides follow the presentation, not their file numbers', async () => {
    const text = await pptxText(zip(deck([slide(2, paragraph('Second file')), slide(3, ''), slide(1, paragraph('First file'), true)])));
    assert.equal(text, '[p. 1]\nSecond file\n\n[p. 3]\nFirst file');
  }],
  ['lines, entities, equations; no slide number, date or fallback', async () => {
    const body =
      '<a:p><a:pPr><a:tabLst><a:tab pos="0"/></a:tabLst></a:pPr><a:r><a:t>R&amp;D &#x2019;&#233; &lt;p&gt;</a:t></a:r><a:br/><a:r><a:t xml:space="preserve">next </a:t></a:r></a:p>' +
      '<a:p><a:fld id="{1}" type="slidenum"><a:rPr/><a:t>7</a:t></a:fld><a:fld id="{2}" type="datetime1"><a:t>1/1/2027</a:t></a:fld></a:p>' +
      '<mc:AlternateContent><mc:Choice><a:p><m:oMath><m:r><m:t>x=1</m:t></m:r></m:oMath></a:p></mc:Choice><mc:Fallback><a:p><a:r><a:t>twice</a:t></a:r></a:p></mc:Fallback></mc:AlternateContent>';
    assert.equal(await pptxText(zip(deck([slide(1, body)]))), '[p. 1]\nR&D ’é <p>\nnext \nx=1');
  }],
  ['numbering follows the style, restart, indent and text body', async () => {
    const auto = (text: string, type = 'arabicPeriod', level = 0, start?: number) =>
      `<a:p><a:pPr lvl="${level}"><a:buAutoNum type="${type}"${start === undefined ? '' : ` startAt="${start}"`}/></a:pPr><a:r><a:t>${text}</a:t></a:r></a:p>`;
    const body = `<p:txBody>${auto('Parent', 'arabicPeriod', 0, 3)}${auto('Child', 'alphaLcParenR', 1, 2)}${
      auto('Next child', 'alphaLcParenR', 1, 2)}${auto('Next parent')}${auto('New child', 'alphaLcParenR', 1)}${
      auto('Explicit restart', 'arabicPeriod', 0, 10)}${auto('', 'arabicPeriod')}${auto('Continued')}${
      paragraph('Not a list')}${auto('New list')}</p:txBody><p:txBody>${auto('Other box', 'romanUcParenBoth', 0, 4)}${
      auto('Same box', 'romanUcParenBoth')}${auto('Label', 'arabicPlain', 0, 16006)}</p:txBody>`;
    assert.equal(await pptxText(zip(deck([slide(1, body), slide(2, `<p:txBody>${auto('New slide')}</p:txBody>`)]))),
      '[p. 1]\n3. Parent\nb) Child\nc) Next child\n4. Next parent\na) New child\n10. Explicit restart\n11. Continued\nNot a list\n1. New list\n(IV) Other box\n(V) Same box\n16006 Label\n\n[p. 2]\n1. New slide');
  }],
  ['a deck of pictures gives no text', async () => {
    assert.equal(await pptxText(zip(deck([slide(1, '<p:pic/>')]))), '');
  }],
  ['other files are refused', async () => {
    const whole = new Uint8Array(await zip(deck([slide(1, paragraph('a'))])).arrayBuffer());
    const noise = new Uint8Array(100_000).map((_, i) => (i * 31) % 251);
    for (const file of [
      zip([{ name: 'word/document.xml', data: paragraph('a') }]),
      new Blob([noise]),
      new Blob([]),
      new Blob([whole.slice(0, whole.length - 10)]),
      new Blob([whole.slice(50)]),
    ]) await assert.rejects(pptxText(file));
  }],
  ['a zip bomb is stopped, whatever size it declares', async () => {
    for (const stored of [false, true]) {
      const bomb = { ...slide(1, ' '.repeat(1_000_000), stored), declared: 10 };
      await assert.rejects(pptxText(zip(deck([bomb])), 100_000));
    }
    // The limit is for the whole deck, not for each slide
    const many = [1, 2, 3].map((n) => slide(n, ' '.repeat(40_000)));
    await assert.rejects(pptxText(zip(deck(many)), 100_000));
  }],
];

for (const [name, run] of tests) {
  try {
    await run();
  } catch (err) {
    console.error('FAIL', name, (err as Error).message);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log(`pptx: ${tests.length} tests passed`);
