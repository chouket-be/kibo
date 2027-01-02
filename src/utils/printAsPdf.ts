/** Puts the pages beside the app, prints only them, and takes them away. True when a file was saved. */
export async function printAsPdf(name: string, html: string): Promise<boolean> {
  document.querySelector('.kb-print')?.remove();
  const pages = document.createElement('div');
  pages.className = 'kb-print';
  pages.setAttribute('data-cq-theme', 'light');
  pages.innerHTML = html;
  document.body.append(pages);

  const done = () => {
    pages.remove();
    document.body.classList.remove('kb-printing');
  };
  document.body.classList.add('kb-printing');

  await Promise.all([document.fonts.ready, ...Array.from(pages.querySelectorAll('img'), (img) => img.decode().catch(() => {}))]);

  const save = window.atelierInstaller?.savePdf;
  if (save) {
    try {
      return (await save(name)).ok;
    } finally {
      done();
    }
  }
  // The browser proposes the title as the file name; the native dialog gets it separately.
  const title = document.title;
  document.title = name;
  // Some browsers return before the dialog is closed: the pages stay until it is.
  window.addEventListener('afterprint', () => {
    done();
    document.title = title;
  }, { once: true });
  window.print();
  return false;
}
