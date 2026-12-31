/** Puts the pages beside the app, prints only them, and takes them away. True when a file was saved. */
export async function printAsPdf(name: string, html: string): Promise<boolean> {
  document.querySelector('.kb-print')?.remove();
  const pages = document.createElement('div');
  pages.className = 'kb-print';
  pages.innerHTML = html;
  document.body.append(pages);

  // Paper is light, whatever the screen
  const root = document.documentElement, theme = root.getAttribute('data-cq-theme'), title = document.title;
  const done = () => {
    pages.remove();
    document.body.classList.remove('kb-printing');
    if (theme) root.setAttribute('data-cq-theme', theme);
    else root.removeAttribute('data-cq-theme');
    document.title = title;
  };
  root.setAttribute('data-cq-theme', 'light');
  document.body.classList.add('kb-printing');
  // The browser proposes the title as the name of the file
  document.title = name;

  await Promise.all([document.fonts.ready, ...Array.from(pages.querySelectorAll('img'), (img) => img.decode().catch(() => {}))]);

  const save = window.atelierInstaller?.savePdf;
  if (save) {
    try {
      return (await save(name)).ok;
    } finally {
      done();
    }
  }
  // Some browsers return before the dialog is closed: the pages stay until it is
  window.addEventListener('afterprint', done, { once: true });
  window.print();
  return false;
}
