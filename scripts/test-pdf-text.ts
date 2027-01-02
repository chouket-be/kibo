import assert from 'node:assert/strict';
import { pdfText } from '../src/utils/pdfText';

// A real one-page PDF with controlled glyph positions, using the standard fonts.
function page(content: string): File {
  const cmap = `/CIDInit /ProcSet findresource begin
12 dict begin begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /BulletMap def /CMapType 2 def
1 begincodespacerange <00> <ff> endcodespacerange
5 beginbfchar <a7> <f0a7> <b6> <f0de> <4c> <f04c> <a9> <e123> <ac> <2212> endbfchar
endcmap CMapName currentdict /CMap defineresource pop end end`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 9 0 R >> >> /Contents 8 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /ToUnicode 7 0 R >>',
    `<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [i, body] of objects.entries()) {
    offsets.push(`${String(pdf.length).padStart(10, '0')} 00000 n `);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  }
  return new File([`${pdf}xref\n0 ${offsets.length}\n${offsets.join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF`], 'layout.pdf');
}

const run = (x: number, y: number, text: string, size = 12, font = 1, tracking = 0) =>
  `BT /F${font} ${size} Tf ${tracking} Tc ${x} ${y} Td (${text}) Tj ET\n`;

const tests: [string, () => Promise<void>][] = [
  ['letter spacing, but not separated cells or an initialism in prose', async () => {
    const text = await pdfText(page(run(50, 700, 'RESOURCES', 12, 1, 3) + run(50, 675, 'HTTPS://EXAMPLE.ORG/A', 12, 1, 3) +
      run(50, 625, 'Choose A B C or D.') + [50, 88, 126, 164, 202].map((x, i) => run(x, 600, 'TFCTF'[i])).join('') +
      run(50, 575, 'A A A A A B B C D C D') +
      run(50, 550, 'A B A C D E F F E D E C B B') + run(212, 550, 'A B ...', 12, 4)));
    assert.match(text, /\bRESOURCES\nHTTPS:\/\/EXAMPLE\.ORG\/A\b/);
    assert.match(text, /Choose A B C or D\.\nT F C T F\nA A A A A B B C D C D\nA B A C D E F F E D E C B B A B \.\.\./);
  }],
  ['inline exponents and subscripts retain their positions', async () => {
    const text = await pdfText(page(run(50, 700, '8\\26710') + run(73.34, 704.5, '-9', 8) + run(82, 700, ' seconds') +
      run(50, 676, '>10') + run(70.36, 680.5, '9', 8) + run(75, 676, ' instructions') +
      run(50, 652, 'L') + run(56.67, 649, '2', 8) + run(61.2, 652, ' cache') +
      run(50, 628, '\\(1-p\\)') + run(76, 632.5, 'k\\2541', 8, 3) + run(89.5, 628, 'p')));
    assert.match(text, /8·10\^-9 seconds/);
    assert.match(text, />10\^9 instructions/);
    assert.match(text, /L_2 cache/);
    assert.match(text, /\(1-p\)\^\{k−1\}p/);
  }],
  ['a small numeric stack between words reads as an inline fraction', async () => {
    const text = await pdfText(page(run(50, 700, 'It takes') + run(104, 707, '8', 8) +
      run(101, 694, '10', 8) + run(109.9, 697, '9', 5.5) + run(116, 700, ' seconds to execute.')));
    assert.match(text, /It takes 8 \/ 10\^9 seconds to execute\./);
  }],
  ['private-use characters keep their meaning, or become a bullet', async () => {
    const text = await pdfText(page(run(48, 700, '\\247', 12, 3) + run(60, 700, 'One item') +
      run(48, 680, '\\247', 12, 3) + run(60, 680, 'Another item') + run(50, 650, 'A') +
      run(62, 650, '\\266', 12, 3) + run(74, 650, 'B') + run(50, 625, 'Harder') +
      run(92, 625, 'L', 12, 3) + run(110, 625, '\\251', 12, 3)));
    assert.match(text, /• One item\n• Another item/);
    assert.match(text, /A\s+⇒\s+B/);
    assert.match(text, /Harder\s+☹\s+•/);
    assert.doesNotMatch(text, /\p{Co}/u);
  }],
  ['only prose rejoins: bullets, code and table rows keep boundaries', async () => {
    const text = await pdfText(page(run(50, 700, 'The first line of this sentence') + run(50, 686, 'continues on the second line.') +
      run(48, 645, '\\247', 12, 3) + run(60, 645, 'One longer bullet with') + run(60, 631, 'a continuation.') +
      run(48, 617, '\\247', 12, 3) + run(60, 617, 'another bullet') +
      run(50, 580, 'longish instruction', 12, 2) + run(50, 566, 'another instruction', 12, 2) +
      run(50, 530, 'protocol name') + run(260, 530, 'version') + run(50, 516, 'transport layer') + run(260, 516, 'number') +
      run(50, 485, 'Consider the following time intervals') + run(50, 471, 't = 5, window = 3')));
    assert.match(text, /The first line of this sentence continues on the second line\./);
    assert.match(text, /• One longer bullet with a continuation\.\n• another bullet/);
    assert.match(text, /longish instruction\nanother instruction/);
    assert.match(text, /protocol name\s+version\ntransport layer\s+number/);
    assert.match(text, /time intervals\nt = 5, window = 3/);
  }],
  ['backtracking across overlaid boxes and footers adds a line boundary', async () => {
    const text = await pdfText(page(run(305, 12, 'I2 can continue', 20) + run(150, 13, 'COURSE - AUTHOR', 9) +
      run(320, 400, 'Memoryless', 20) + run(45, 396, 'M/M/1/INF', 18) +
      run(50, 350, 'First animation state') + run(50, 350, 'Second animation state') +
      run(50, 285, 'The topic continues here') + run(50, 230, 'another text box')));
    assert.match(text, /I2 can continue\nCOURSE - AUTHOR/);
    assert.match(text, /Memoryless\nM\/M\/1\/INF/);
    assert.match(text, /First animation state\nSecond animation state/);
    assert.match(text, /The topic continues here\nanother text box/);
  }],
  ['aligned table cells otherwise resembling prose stay in rows', async () => {
    const text = await pdfText(page(run(50, 700, 'Name of the application') + run(325, 700, 'Name of the provider') +
      run(50, 685, 'Distributed file service') + run(325, 685, 'Central development team') +
      run(50, 670, 'Internal metrics service') + run(325, 670, 'Local support team')));
    assert.equal(text, '[p. 1]\nName of the application Name of the provider\nDistributed file service Central development team\nInternal metrics service Local support team');
  }],
  ['interleaved columns read left to right with header and footer outside', async () => {
    const text = await pdfText(page(run(145, 750, 'Heading spanning both columns', 25) +
      run(50, 700, 'Left starts with an explanation') + run(325, 698, 'Right starts with a description') +
      run(50, 685, 'of the first independent topic') + run(325, 683, 'of a completely different subject') +
      run(50, 670, 'and ends the left column.') + run(325, 668, 'and ends the right column.') +
      run(240, 40, 'Full width footer spanning the gutter', 12)));
    assert.equal(text, '[p. 1]\nHeading spanning both columns\nLeft starts with an explanation of the first independent topic and ends the left column.\nRight starts with a description of a completely different subject and ends the right column.\nFull width footer spanning the gutter');
  }],
];

for (const [name, run] of tests) {
  try { await run(); }
  catch (error) { console.error('FAIL', name, (error as Error).message); process.exitCode = 1; }
}
if (!process.exitCode) console.log(`pdf: ${tests.length} tests passed`);
