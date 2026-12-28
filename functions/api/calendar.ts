/**
 * Reads a calendar link for a signed-in student: most calendars do not let a web page read them.
 * It asks for the same setup as `sync.ts` (Cloudflare Access and STUDY_SYNC), so that a site open to
 * everyone never becomes a public relay. Nothing is stored or logged.
 */
import { readCalendar } from '../lib/calendar-reader.mjs';
import { authorize, isSameOriginMutation, json, readBoundedText, type PagesContext } from './sync';

const MAX_REQUEST_BYTES = 8 * 1024;

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const auth = authorize(context);
  if (auth instanceof Response) return auth;
  if (!isSameOriginMutation(context.request)) return json({ ok: false, error: 'Forbidden' }, 403);

  let url: unknown;
  try {
    url = (JSON.parse(await readBoundedText(context.request, MAX_REQUEST_BYTES)) as { url?: unknown } | null)?.url;
  } catch {
    url = undefined;
  }
  if (typeof url !== 'string') return json({ ok: false, error: 'Invalid request' }, 400);
  return json(await readCalendar(url));
}
