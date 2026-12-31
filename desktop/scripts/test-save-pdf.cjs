const test = require('node:test');
const assert = require('node:assert/strict');
const { savePdf, pdfName } = require('../save-pdf.cjs');

test('a title becomes a file name that stays in its folder', () => {
  assert.equal(pdfName('RES101 : TCP/IP ?'), 'RES101 TCP IP.pdf');
  assert.equal(pdfName('../../etc'), 'etc.pdf');
  assert.equal(pdfName(undefined), 'Kibo.pdf');
});

const fake = (filePath) => {
  const got = {};
  return {
    got,
    contents: { printToPDF: async (options) => ((got.options = options), Buffer.from('%PDF-')) },
    ask: async (defaultPath) => ((got.proposed = defaultPath), filePath ? { canceled: false, filePath } : { canceled: true }),
    write: async (path, data) => (got.written = [path, String(data)]),
  };
};

test('the page is printed to the file the student chose', async () => {
  const f = fake('/home/x/cours.pdf');
  assert.deepEqual(await savePdf({ ...f, dir: '/home/x', name: 'Cours' }), { ok: true });
  assert.equal(f.got.proposed, '/home/x/Cours.pdf');
  assert.deepEqual(f.got.written, ['/home/x/cours.pdf', '%PDF-']);
  assert.deepEqual(f.got.options, { printBackground: true, preferCSSPageSize: true });
});

test('nothing is printed when the student closes the dialog', async () => {
  const f = fake(null);
  assert.deepEqual(await savePdf({ ...f, dir: '/home/x', name: 'Cours' }), { ok: false });
  assert.equal(f.got.options, undefined);
});
