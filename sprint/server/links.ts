/** What the shape of an address says, without opening it. */
/** Links that act instead of showing: never followed, whatever the page or Gemini says. */
export const BLOCKED = /logout|signout|sign-out|deconnexion|sesskey|\/mod\/(quiz|assign|workshop|choice|feedback|forum|chat|lesson|scorm|lti)\/|submit|delete|remove|unenrol|\/enrol\/|\/user\/|\/message\/|\/grade\/|\/calendar\//i;

export const BAD_LINK = 'Colle une adresse publique qui commence par https://. Les adresses de ton ordinateur ou de ton réseau local ne sont pas acceptées.';

/** Only public web addresses: never this computer or the home network. */
export function isPublic(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !/^(localhost|0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)|\.local$/i.test(u.hostname);
  } catch {
    return false;
  }
}

/** Where a document can be fetched from as a file. */
export function exportUrl(url: string): { url: string; name?: string } {
  const doc = url.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([\w-]+)/);
  if (doc) {
    const format = doc[1] === 'document' ? 'docx' : doc[1] === 'presentation' ? 'pdf' : 'csv';
    return { url: `https://docs.google.com/${doc[1]}/d/${doc[2]}/export?format=${format}`, name: `${doc[2].slice(0, 8)}.${format}` };
  }
  const file = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/);
  if (file) return { url: `https://drive.google.com/uc?export=download&id=${file[1]}` };
  return { url };
}

/** The one document a page is about. A page listing several is not taken for one of them. */
export function fileOnPage(html: string, base: string): string | null {
  const found = new Set<string>();
  for (const [, href] of html.matchAll(/(?:href|data|src)="([^"]+\.(?:pdf|pptx|docx|ipynb)(?:\?[^"]*)?)"/gi)) {
    try {
      found.add(new URL(href.replace(/&amp;/g, '&'), base).href);
    } catch { /* not an address */ }
  }
  const [only] = found;
  return found.size === 1 && !BLOCKED.test(only) ? only : null;
}

export interface Link { href: string; text: string; section: string }

/** A Moodle address that is a page to read, never a file. */
export const MOODLE_PAGE = /\/course\/(view|section)\.php$|\/mod\/(folder|page|book)\/view\.php$/;

/** What Moodle says by the shape of its addresses: nothing of the course is left to chance. */
export function moodleLinks(links: Link[], start: string): { files: Link[]; open: Link[] } {
  const home = new URL(start);
  const files: Link[] = [], open: Link[] = [];
  for (const l of links) {
    if (BLOCKED.test(l.href)) continue;
    const u = new URL(l.href);
    if (u.hostname !== home.hostname) continue;
    if (/\/mod\/(resource|url)\/view\.php$|\/pluginfile\.php\//.test(u.pathname)) files.push(l);
    else if (/\/mod\/(folder|page|book)\/view\.php$|\/course\/section\.php$/.test(u.pathname)) open.push(l);
    else if (/\/course\/view\.php$/.test(u.pathname) && u.searchParams.has('section') && u.searchParams.get('id') === home.searchParams.get('id')) open.push(l);
  }
  return { files, open };
}
