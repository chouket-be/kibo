/**
 * What a feedback may hold, shared by the app and by the service that receives it (services/feedback).
 * The attached data is a closed list: no title, path, note, answer or error message can get through.
 */
const KINDS = ['bug', 'opinion', 'idea'] as const;
export const MAX_MESSAGE = 4000;
const MAX_ERRORS = 5;

const RANGES = ['0', '1', '2-5', '6+'] as const;
export type Range = (typeof RANGES)[number];
export const band = (n: number): Range => (n <= 0 ? '0' : n === 1 ? '1' : n <= 5 ? '2-5' : '6+');

export const SCREENS = [
  'hub', 'courses', 'course-setup', 'start', 'profile', 'review', 'errors', 'import', 'schedule', 'session',
  'course-new', 'course-edit', 'course', 'course-exam', 'course-flashcards', 'course-glossary', 'chapter', 'work',
] as const;
export const ASSISTANTS = ['claude', 'chatgpt', 'gemini', 'none'] as const;
const CHOICES = {
  platform: ['web', 'desktop'],
  os: ['linux', 'mac', 'windows', 'android', 'ios', 'other'],
  lang: ['fr', 'en'],
  screen: SCREENS,
  assistant: ASSISTANTS,
  courses: RANGES,
  projects: RANGES,
} as const;
export const ERRORS = ['limit', 'timeout', 'invalid', 'unavailable', 'signin', 'error'] as const;

export type FeedbackData = { version: string; errors: (typeof ERRORS)[number][] } & {
  [K in keyof typeof CHOICES]: (typeof CHOICES)[K][number];
};

export interface Feedback {
  kind: (typeof KINDS)[number];
  message: string;
  data?: FeedbackData;
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every((k) => keys.includes(k));
const among = (list: readonly string[], v: unknown) => typeof v === 'string' && list.includes(v);

function isData(v: unknown): v is FeedbackData {
  if (!record(v) || !only(v, ['version', 'errors', ...Object.keys(CHOICES)])) return false;
  const { version, errors } = v;
  return (
    typeof version === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version) &&
    Array.isArray(errors) && errors.length <= MAX_ERRORS && errors.every((e) => among(ERRORS, e)) &&
    Object.entries(CHOICES).every(([key, list]) => among(list, v[key]))
  );
}

/** Null for anything that is not exactly a feedback. */
export function parseFeedback(raw: unknown): Feedback | null {
  if (!record(raw) || !only(raw, ['kind', 'message', 'data'])) return null;
  const { kind, data } = raw;
  const message = typeof raw.message === 'string' ? raw.message.trim() : '';
  if (!among(KINDS, kind) || !message || message.length > MAX_MESSAGE) return null;
  if (data !== undefined && !isData(data)) return null;
  return { kind: kind as Feedback['kind'], message, ...(data ? { data } : {}) };
}
