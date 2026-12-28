/**
 * Reads a calendar link for the student. Shared by the hosted function, the development server and
 * the desktop app, so it uses only what a Worker and Node both have.
 * A link often opens a whole calendar without a password: it is never logged nor put in an answer.
 */

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;

function isPublicIPv4(address) {
  const [a, b] = address.split('.').map(Number);
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/** Only 2000::/3 is routed on the internet; the rest is local, private or an IPv4 in disguise. */
function isPublicAddress(address) {
  return address.includes(':') ? /^[23][0-9a-f]{3}:/i.test(address) : isPublicIPv4(address);
}

function isPublicHost(hostname) {
  const host = hostname.replace(/\.$/, '');
  if (host.startsWith('[')) return isPublicAddress(host.slice(1, -1));
  if (/^\d+(\.\d+){3}$/.test(host)) return isPublicAddress(host);
  return host.includes('.') && !/\.(localhost|local|internal|lan|home\.arpa)$/i.test(host);
}

export function cleanCalendarLink(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  let url;
  try {
    url = new URL(raw.trim().replace(/^webcals?:\/\//i, 'https://'));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || !isPublicHost(url.hostname)) return null;
  return url.href;
}

/** Text of the answer, or null when it is larger than allowed. */
async function readText(response, maxBytes) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** `lookup` gives the addresses of a name, where the runtime can reach a private network. */
export async function readCalendar(raw, options = {}) {
  const { fetch: get = fetch, lookup, timeoutMs = TIMEOUT_MS, maxBytes = MAX_BYTES } = options;
  const fail = (reason) => ({ ok: false, reason });
  let link = cleanCalendarLink(raw);
  if (!link) return fail('bad-link');

  const stop = new AbortController();
  let timer;
  const tooLate = new Promise((resolve) => {
    timer = setTimeout(() => {
      resolve(fail('no-answer'));
      stop.abort();
    }, timeoutMs);
  });

  const read = async () => {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const { hostname } = new URL(link);
      if (lookup && !hostname.startsWith('[') && !(await lookup(hostname)).every(isPublicAddress)) return fail('bad-link');
      const response = await get(link, { redirect: 'manual', signal: stop.signal, headers: { accept: 'text/calendar, */*;q=0.5' } });
      const target = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (target) {
        await response.body?.cancel().catch(() => undefined);
        link = cleanCalendarLink(new URL(target, link).href);
        if (!link) return fail('bad-link');
        continue;
      }
      if ([401, 403, 404, 410].includes(response.status)) return fail('refused');
      if (!response.ok) return fail('no-answer');
      const text = await readText(response, maxBytes);
      if (text === null) return fail('too-large');
      const calendar = text.replace(/^\uFEFF/, '').trimStart();
      return /^BEGIN:VCALENDAR\b/i.test(calendar) ? { ok: true, text: calendar } : fail('not-calendar');
    }
    return fail('no-answer');
  };

  try {
    return await Promise.race([read().catch(() => fail('no-answer')), tooLate]);
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}
