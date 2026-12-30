/** Turns a link of a course into the documents it stands for, wherever it leads. */
import { unzipSync } from 'fflate';
import type { Page } from 'playwright-core';
import { DOCUMENTS, extensionOf } from './extract';
import { exportUrl, fileOnPage, isPublic } from './links';

export interface Reply { status: number; headers: Record<string, string>; body: () => Promise<Buffer>; text: () => Promise<string> }
/** One request, redirections not followed: each address is looked at before it is asked. */
export type Get = (url: string) => Promise<Reply>;
/** Only the student can lift this: signing in, or asking the owner for access. */
export interface Need { need: 'signin' | 'access'; site: string }
/** A document in memory, or already written to disk when it can be large. */
export type Taken = { name: string; bytes: Buffer } | { name: string; path: string };
/** `null`: there is something there, but it could not be taken. */
export type Got = Taken[] | 'dead' | Need | null;
/** Writes a file of the student's own session to disk. */
export type Big = (url: string) => Promise<{ path: string } | 'signin' | null>;

type Seen = (url: string) => void;

const MAX_HOPS = 8;
/** Above this, an answer is written to disk as it arrives. */
export const LARGE = 64 * 1024 ** 2;
const MAX_ARCHIVE = 200 * 1024 ** 2;
const MAX_IN_ARCHIVE = 100;
const MAX_ENTRY = 50 * 1024 ** 2;
/** From a repository: what is read to study, not what makes it run. */
const READABLE = ['pdf', 'pptx', 'docx', 'ipynb', 'md', 'txt'];
const TECHNICAL = /(^|\/)(\.|node_modules\/|vendor\/|(license|licence|contributing|changelog|code_of_conduct)(\.|$)|(requirements|cmakelists)\.txt$)/i;

export const isVideo = (url: string): boolean => /^https:\/\/((www|m)\.)?youtube\.com\/watch\?.*v=|^https:\/\/youtu\.be\/[\w-]+/i.test(url);

interface Repo { archive: string; inside: string }
/** What a GitHub address stands for: a file to take alone, or an archive and the folder wanted in it. */
function github(url: string): { file: string } | Repo | null {
  const m = url.match(/^https:\/\/(?:www\.)?(?:github\.com|colab\.research\.google\.com\/github)\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(tree|blob)\/([^/?#]+)(?:\/([^?#]*))?)?\/?(?:[?#].*)?$/i);
  if (!m) return null;
  const [, owner, name, kind, ref, path = ''] = m;
  if (kind === 'blob') return { file: `https://raw.githubusercontent.com/${owner}/${name}/${ref}/${path}` };
  return { archive: `https://codeload.github.com/${owner}/${name}/zip/${ref ?? 'HEAD'}`, inside: path && `${decodeURIComponent(path).replace(/\/$/, '')}/` };
}

/** The address that holds the file itself, when the one given only shows it. */
function direct(url: string): { url: string; name?: string } {
  const colab = url.match(/^https:\/\/colab\.research\.google\.com\/drive\/([\w-]+)/);
  if (colab) return { url: `https://drive.google.com/uc?export=download&id=${colab[1]}`, name: `${colab[1].slice(0, 8)}.ipynb` };
  const arxiv = url.match(/^https:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\/([\w./-]+?)(?:\.pdf)?(?:[?#].*)?$/);
  if (arxiv) return { url: `https://arxiv.org/pdf/${arxiv[1]}`, name: `arxiv-${arxiv[1].replace('/', '-')}.pdf` };
  return exportUrl(url);
}

const SHAREPOINT = /\.sharepoint\.com$/i;
const GITLAB = /^(forge\.uclouvain\.be|gitlab\..+)$/i;
const host = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

/** What a GitLab address stands for, the university's forge included. */
function gitlab(url: string): { file: string } | Repo | null {
  const { origin, hostname, pathname } = new URL(url);
  if (!GITLAB.test(hostname)) return null;
  const [project, rest = ''] = pathname.replace(/\/$/, '').split('/-/');
  if (project.split('/').length < 3) return null;
  const [kind, ref, ...path] = rest.split('/');
  if (kind === 'blob') return { file: `${origin}${project}/-/raw/${ref}/${path.join('/')}` };
  if (kind && kind !== 'tree') return null;
  const name = project.split('/').pop();
  return { archive: `${origin}${project}/-/archive/${ref || 'HEAD'}/${name}-${ref || 'HEAD'}.zip`, inside: path.length ? `${decodeURIComponent(path.join('/'))}/` : '' };
}

/** A redirection towards a sign-in or a refusal, seen from the site that sent it. */
function barred(next: string, from: string): Need | null {
  const site = host(from);
  if (/\/AccessDenied\.aspx/i.test(next)) return { need: 'access', site };
  if (SHAREPOINT.test(site) && host(next) === 'login.microsoftonline.com') return { need: 'signin', site };
  if (GITLAB.test(site) && /\/users\/sign_in/.test(next)) return { need: 'signin', site };
  return null;
}

/** True for the sites whose links are material whatever Gemini says of them. */
export const recognised = (url: string): boolean => isVideo(url) || SHAREPOINT.test(host(url)) || GITLAB.test(host(url)) || !!github(url) || direct(url).url !== url;

const address = (href: string, base: string): string | null => {
  try {
    return new URL(href.replace(/&amp;/g, '&'), base).href;
  } catch {
    return null;
  }
};

/** Where a page about a file says the file is. */
function onPage(html: string, base: string): string | null {
  const announced = html.match(/<meta[^>]+name="citation_pdf_url"[^>]+content="([^"]+)"/i)?.[1] ?? html.match(/class="urlworkaround"[\s\S]{0,300}?href="([^"]+)"/i)?.[1];
  return announced ? address(announced, base) : fileOnPage(html, base);
}

export function createFetcher(get: Get, watch: (url: string) => Promise<Got>, big: Big) {
  async function repository(repo: Repo, seen: Seen): Promise<Got> {
    const reply = await follow(repo.archive, seen);
    if (!reply || reply === 'dead' || 'need' in reply) return reply;
    if (Number(reply.reply.headers['content-length'] ?? 0) > LARGE) return null;
    const zip = await reply.reply.body();
    if (zip.length > MAX_ARCHIVE) return null;
    let kept = 0;
    // The archive holds one folder named after the repository: it is left out of the names
    const under = (path: string) => path.slice(path.indexOf('/') + 1);
    const files = unzipSync(zip, {
      filter: (f) => {
        const path = under(f.name);
        const wanted = path.startsWith(repo.inside) && READABLE.includes(extensionOf(path)) && !TECHNICAL.test(path) && f.originalSize <= MAX_ENTRY && kept < MAX_IN_ARCHIVE;
        if (wanted) kept++;
        return wanted;
      },
    });
    const out = Object.entries(files).map(([path, bytes]) => ({ name: under(path).replace(/\//g, '-'), bytes: Buffer.from(bytes) }));
    return out.length ? out : null;
  }

  /** Redirections one by one: none may lead to this computer or the home network. */
  async function follow(url: string, seen: Seen): Promise<{ url: string; reply: Reply } | Need | 'dead' | null> {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      if (!isPublic(url)) return null;
      seen(url);
      const reply = await get(url).catch((e: Error) => (/ENOTFOUND|ERR_NAME_NOT_RESOLVED/.test(e.message) ? ('gone' as const) : null));
      if (reply === 'gone') return 'dead';
      if (!reply) return null;
      if (reply.status === 404 || reply.status === 410) return 'dead';
      if ((reply.status === 401 || reply.status === 403) && SHAREPOINT.test(host(url))) return { need: 'signin', site: host(url) };
      const next = reply.status >= 300 && reply.status < 400 && reply.headers.location ? address(reply.headers.location, url) : null;
      if (!next) return reply.status >= 200 && reply.status < 300 ? { url, reply } : null;
      const need = barred(next, url);
      if (need) return need;
      // A redirection may land on a site that has its own way
      if (recognised(next) && host(next) !== host(url)) return { url: next, reply };
      url = next;
    }
    return null;
  }

  async function onDisk(url: string, name: string): Promise<Taken | Need | null> {
    const out = await big(url).catch(() => null);
    if (out === 'signin') return { need: 'signin', site: host(url) };
    return out && { name, path: out.path };
  }

  /** A shared file or folder of SharePoint. The sharing link itself is what opens it to the student. */
  async function sharepoint(link: string, seen: Seen): Promise<Got> {
    const found = await follow(link, seen);
    if (!found || found === 'dead' || 'need' in found) return found;
    const { origin, searchParams } = new URL(found.url);
    const id = searchParams.get('id');
    const site = id?.match(/^\/(personal|sites|teams)\/[^/]+/)?.[0];
    if (!id || !site) return null;
    const download = (path: string) => `${origin}${site}/_layouts/15/download.aspx?SourceUrl=${encodeURIComponent(path)}`;

    const wanted: { path: string; name: string }[] = [];
    if (DOCUMENTS.includes(extensionOf(id))) wanted.push({ path: id, name: id.split('/').pop()! });
    else {
      type Item = { Name: string; ServerRelativeUrl: string };
      const list = async (folder: string, what: 'Files' | 'Folders'): Promise<Item[]> => {
        const at = `${origin}${site}/_api/web/GetFolderByServerRelativePath(decodedurl=@u)/${what}?@u='${encodeURIComponent(folder.replace(/'/g, "''"))}'`;
        const answer = await follow(at, () => {});
        if (!answer || answer === 'dead' || 'need' in answer) return [];
        return (JSON.parse(await answer.reply.text()) as { value: Item[] }).value;
      };
      const walk = async (folder: string, under: string, depth: number) => {
        for (const f of await list(folder, 'Files'))
          if (READABLE.includes(extensionOf(f.Name)) && !TECHNICAL.test(f.Name) && wanted.length < MAX_IN_ARCHIVE) wanted.push({ path: f.ServerRelativeUrl, name: `${under}${f.Name}` });
        if (depth < 2) for (const d of await list(folder, 'Folders')) if (d.Name !== 'Forms') await walk(d.ServerRelativeUrl, `${under}${d.Name}-`, depth + 1);
      };
      await walk(id, '', 0);
    }
    const out = await Promise.all(wanted.map((w) => onDisk(download(w.path), w.name)));
    const taken = out.filter((o): o is Taken => !!o && !('need' in o));
    return taken.length ? taken : (out.find((o): o is Need => !!o && 'need' in o) ?? null);
  }

  async function fetch(link: string, depth: number, seen: Seen): Promise<Got> {
    seen(link);
    if (!isPublic(link)) return null;
    if (isVideo(link)) return watch(link);
    if (SHAREPOINT.test(host(link))) return sharepoint(link, seen);
    const repo = github(link) ?? gitlab(link);
    if (repo && 'archive' in repo) return repository(repo, seen);
    const target = repo ? { url: repo.file, name: undefined } : direct(link);
    const found = await follow(target.url, seen);
    if (!found || found === 'dead' || 'need' in found) return found;
    const { url, reply } = found;
    if (reply.status >= 300) return depth < 3 ? fetch(url, depth + 1, seen) : null;
    const large = Number(reply.headers['content-length'] ?? 0) > LARGE;
    if ((reply.headers['content-type'] ?? '').startsWith('text/html')) {
      if (large) return null;
      // Many sites show a page about the file: the file is one or two clicks further
      const next = depth < 2 ? onPage(await reply.text(), url) : null;
      return next && next !== link ? fetch(next, depth + 1, seen) : null;
    }
    const named = reply.headers['content-disposition']?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)?.[1];
    let name = named ?? new URL(url).pathname.split('/').pop() ?? '';
    try {
      name = decodeURIComponent(name);
    } catch { /* kept as written */ }
    if (!DOCUMENTS.includes(extensionOf(name))) name = target.name ?? '';
    if (!name) return null;
    name = name.replace(/^[0-9a-f]{32}_/i, '');
    if (!large) return [{ name, bytes: await reply.body() }];
    const out = await onDisk(url, name);
    return !out || 'need' in out ? out : [out];
  }

  /** `seen` is told each address on the way, the last one last. */
  return (url: string, onlyFile = false, seen: Seen = () => {}) => fetch(url.replace(/^http:/i, 'https:'), onlyFile ? 2 : 0, seen);
}

const clock = (time: string) => {
  const parts = time.split(':').map(Number);
  while (parts.length < 3) parts.unshift(0);
  return parts.map((n) => String(n).padStart(2, '0')).join(':');
};

/** What is said in a video, read in the panel the site itself offers. No video is downloaded. */
export async function transcript(page: Page, url: string): Promise<Got> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(3000);
  // The cookie question covers the page: the answer that shares the least
  await page.getByText(/^(reject all|tout refuser|alles afwijzen)$/i).last().click({ timeout: 4000 }).catch(() => {});
  await page.locator('#description-inline-expander #expand').first().click({ timeout: 10_000 }).catch(() => {});
  await page.locator('ytd-video-description-transcript-section-renderer button:visible').first().click({ timeout: 10_000 }).catch(() => {});
  await page.waitForSelector('ytd-transcript-segment-renderer, transcript-segment-view-model', { timeout: 15_000 }).catch(() => {});
  const lines = await page.evaluate(() =>
    // The time and the words are read apart: beside them sits the time spelled out in the reader's language
    [...document.querySelectorAll('transcript-segment-view-model, ytd-transcript-segment-renderer')].flatMap((e) => {
      const time = e.querySelector('[class$="SegmentViewModelTimestamp"], .segment-timestamp')?.textContent?.trim();
      const text = e.querySelector('span[role="text"], .segment-text')?.textContent?.replace(/\s+/g, ' ').trim();
      return time && text ? [{ time, text }] : [];
    })
  );
  if (!lines.length) return null;
  const title = (await page.title()).replace(/ - YouTube$/, '').trim() || 'video';
  const text = `${title}\n${url}\n\n${lines.map((l) => `[${clock(l.time)}] ${l.text}`).join('\n')}`;
  return [{ name: `${title.slice(0, 80)}.txt`, bytes: Buffer.from(text) }];
}
