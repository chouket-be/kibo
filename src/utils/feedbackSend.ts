import { band, ERRORS, parseFeedback, SCREENS, ASSISTANTS, type Feedback, type FeedbackData } from './feedback';

export const FEEDBACK_URL = 'https://retours.chouket.be/';

export function systemOf(agent: string): FeedbackData['os'] {
  // A phone names the desktop system it descends from: it is asked first
  if (/iPhone|iPad|iPod/.test(agent)) return 'ios';
  if (/Android/.test(agent)) return 'android';
  if (/Windows/.test(agent)) return 'windows';
  if (/Macintosh|Mac OS X/.test(agent)) return 'mac';
  return /Linux/.test(agent) ? 'linux' : 'other';
}

const among = <T extends string>(list: readonly T[], value: unknown, other: T): T => (list.includes(value as T) ? (value as T) : other);

/** The data the student may join: anything unknown is replaced, never passed on. */
export function collectData(found: {
  version: string; desktop: boolean; agent: string; lang: 'fr' | 'en'; from: string | undefined;
  assistant: string | undefined; courses: number; projects: number; errors: string[];
}): FeedbackData {
  return {
    version: found.version,
    platform: found.desktop ? 'desktop' : 'web',
    os: systemOf(found.agent),
    lang: found.lang,
    screen: among(SCREENS, found.from, 'hub'),
    assistant: among(ASSISTANTS, found.assistant, 'none'),
    courses: band(found.courses),
    projects: band(found.projects),
    errors: found.errors.map((code) => among(ERRORS, code, 'error')),
  };
}

/** `busy`: too many messages for now. `failed`: not sent, the student keeps the text. */
export async function sendFeedback(feedback: Feedback, send: typeof fetch = fetch): Promise<'sent' | 'busy' | 'failed'> {
  if (!parseFeedback(feedback)) return 'failed';
  try {
    const res = await send(FEEDBACK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(feedback), credentials: 'omit' });
    return res.ok ? 'sent' : res.status === 429 ? 'busy' : 'failed';
  } catch {
    return 'failed';
  }
}
