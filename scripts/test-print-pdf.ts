import assert from 'node:assert/strict';
import test from 'node:test';
import { printAsPdf } from '../src/utils/printAsPdf';

test('canceling a PDF export leaves the desk dark and removes the light print pages', async () => {
  let printed: PrintElement | undefined;
  class PrintElement {
    attrs = new Map<string, string>();
    setAttribute(name: string, value: string) { this.attrs.set(name, value); }
    getAttribute(name: string) { return this.attrs.get(name); }
    removeAttribute(name: string) { this.attrs.delete(name); }
    querySelectorAll() { return []; }
    remove() { printed = undefined; }
  }

  const root = new PrintElement();
  root.setAttribute('data-cq-theme', 'dark');
  const document = {
    documentElement: root,
    title: 'Tiwi',
    querySelector: () => printed,
    createElement: () => new PrintElement(),
    fonts: { ready: Promise.resolve() },
    body: {
      classList: { add() {}, remove() {} },
      append: (pages: PrintElement) => { printed = pages; },
    },
  };
  const dialog = Promise.withResolvers<{ ok: boolean }>();
  const saving = Promise.withResolvers<void>();
  Object.assign(globalThis, {
    document,
    window: { atelierInstaller: { savePdf() { saving.resolve(); return dialog.promise; } } },
  });
  const result = printAsPdf('Chapitre', '<h1>Chapitre</h1>');
  await saving.promise;
  assert.equal(root.getAttribute('data-cq-theme'), 'dark', 'the study desk stays dark while the dialog is open');
  assert.equal(printed?.getAttribute('data-cq-theme'), 'light', 'the print pages use the light palette');
  assert.equal(document.title, 'Tiwi');
  dialog.resolve({ ok: false });
  assert.equal(await result, false);
  assert.equal(printed, undefined, 'canceling removes the printable pages');
});
