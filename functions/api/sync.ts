/**
 * Cloudflare Pages Function backing cross-device progress sync for Atelier.
 *
 * Authentication relies on Cloudflare Access injecting
 * `Cf-Access-Authenticated-User-Email` after verifying the user's session.
 * State is stored per user in the `STUDY_SYNC` KV namespace.
 */

interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface Env {
  STUDY_SYNC?: KVNamespace;
}

export interface PagesContext {
  request: Request;
  env: Env;
}

interface SyncUser {
  email: string;
  key: string;
}

interface SyncStatePayload {
  version: number;
  updatedAt?: number;
  readSections?: Record<string, unknown>;
  quizResults?: Record<string, unknown>;
  exercisesDone?: Record<string, unknown>;
  sm2Cards?: Record<string, unknown>;
  dayFeedbacks?: Record<string, unknown>;
  dayModes?: Record<string, unknown>;
  exerciseGrades?: Record<string, unknown>;
  hidden?: Record<string, unknown>;
  activity?: Record<string, unknown>;
  dayPlans?: Record<string, unknown>;
  pins?: Record<string, unknown>;
  highlights?: Record<string, unknown>;
  chapterNotes?: Record<string, unknown>;
  attempts?: Record<string, unknown>;
  stamps?: Record<string, unknown>;
  reading?: Record<string, unknown>;
  lastVisited?: Record<string, unknown> | null;
  theme?: 'light' | 'sepia' | 'dark' | 'system';
  focusMode?: boolean;
  readingFont?: 'sans' | 'serif';
}

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB safety cap (KV limit is 25 MiB)
const MAX_CLOCK_SKEW_MS = 60_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SYNC_KEY_RE = /^[a-zA-Z0-9:._-]{1,120}$/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const MAP_STATE_FIELDS = [
  'readSections',
  'quizResults',
  'exercisesDone',
  'sm2Cards',
  'dayFeedbacks',
  'dayModes',
  'exerciseGrades',
  'activity',
  'attempts',
  'dayPlans',
  'pins',
  'highlights',
  'chapterNotes',
  'hidden',
  'stamps',
] as const;

const ALLOWED_STATE_KEYS = new Set<string>([
  'version',
  'updatedAt',
  ...MAP_STATE_FIELDS,
  'reading',
  'lastVisited',
  'theme',
  'focusMode',
  'readingFont',
]);

const VALID_THEMES = new Set(['light', 'sepia', 'dark', 'system']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

export function parseSyncKey(request: Request): string | Response {
  let raw: string | null = null;
  try {
    raw = new URL(request.url).searchParams.get('key');
  } catch {
    return json({ ok: false, error: 'Invalid request URL' }, 400);
  }
  if (raw === null || raw === '') return 'default';
  if (!SYNC_KEY_RE.test(raw)) {
    return json({ ok: false, error: 'Invalid sync key' }, 400);
  }
  return raw;
}

function getAuthenticatedUser(request: Request, syncKey: string): SyncUser | null {
  const email = request.headers.get('Cf-Access-Authenticated-User-Email')?.trim();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return { email, key: `study-state:${email.toLowerCase()}:${syncKey}` };
}

export function isSameOriginMutation(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  if (!secFetchSite && !origin) return false;
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }
  if (origin) {
    try {
      return origin === new URL(request.url).origin;
    } catch {
      return false;
    }
  }
  return true;
}

function hasUnsafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 20) return true;
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeKeys(item, depth + 1));
  }
  for (const key of Object.keys(value)) {
    if (UNSAFE_KEYS.has(key)) return true;
    if (hasUnsafeKeys((value as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

export function authorize(context: PagesContext): { kv: KVNamespace; user: SyncUser } | Response {
  if (!context.env.STUDY_SYNC) {
    return json({ ok: false, configured: false }, 501);
  }
  const syncKey = parseSyncKey(context.request);
  if (syncKey instanceof Response) return syncKey;
  const user = getAuthenticatedUser(context.request, syncKey);
  if (!user) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  return { kv: context.env.STUDY_SYNC, user };
}

/** The number of the format of a save. The server does not convert: it only compares. */
const isVersion = (value: unknown): boolean => Number.isInteger(value) && (value as number) >= 1;

export function isValidStatePayload(value: unknown): value is SyncStatePayload {
  if (!isPlainObject(value) || !isVersion(value.version)) return false;
  for (const key of Object.keys(value)) {
    if (!ALLOWED_STATE_KEYS.has(key)) return false;
  }
  for (const field of MAP_STATE_FIELDS) {
    if (field in value && !isPlainObject(value[field])) return false;
  }
  if ('updatedAt' in value && (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt))) {
    return false;
  }
  if ('reading' in value && !isPlainObject(value.reading)) return false;
  if ('lastVisited' in value && value.lastVisited !== null && !isPlainObject(value.lastVisited)) return false;
  if ('theme' in value && (typeof value.theme !== 'string' || !VALID_THEMES.has(value.theme))) return false;
  if ('focusMode' in value && typeof value.focusMode !== 'boolean') return false;
  if ('readingFont' in value && value.readingFont !== 'sans' && value.readingFont !== 'serif') return false;
  return true;
}

function parseStoredState(raw: string | null): { data: SyncStatePayload | null; corrupted: boolean } {
  if (!raw) return { data: null, corrupted: false };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isPlainObject(parsed) || !isVersion(parsed.version)) {
      return { data: null, corrupted: true };
    }
    return { data: parsed as unknown as SyncStatePayload, corrupted: false };
  } catch {
    return { data: null, corrupted: true };
  }
}

export async function readBoundedText(request: Request, maxBytes: number): Promise<string | 'too_large'> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return 'too_large';
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const auth = authorize(context);
  if (auth instanceof Response) return auth;

  try {
    const raw = await auth.kv.get(auth.user.key);
    const parsed = parseStoredState(raw);
    if (parsed.corrupted) {
      return json({ ok: true, user: auth.user.email, data: null, warning: 'corrupted_remote' });
    }
    return json({ ok: true, user: auth.user.email, data: parsed.data });
  } catch (err) {
    console.error('[sync:get] failed to read KV', err);
    return json({ ok: false, error: 'Failed to read synced state' }, 500);
  }
}

export async function onRequestPut(context: PagesContext): Promise<Response> {
  const auth = authorize(context);
  if (auth instanceof Response) return auth;

  if (!isSameOriginMutation(context.request)) {
    return json({ ok: false, error: 'Forbidden' }, 403);
  }

  const contentLength = Number(context.request.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_PAYLOAD_BYTES) {
    return json({ ok: false, error: 'Payload too large' }, 413);
  }

  let body: unknown;
  try {
    const rawBody = await readBoundedText(context.request, MAX_PAYLOAD_BYTES);
    if (rawBody === 'too_large') {
      return json({ ok: false, error: 'Payload too large' }, 413);
    }
    body = JSON.parse(rawBody) as unknown;
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  if (hasUnsafeKeys(body)) {
    return json({ ok: false, error: 'Invalid payload keys' }, 400);
  }

  const candidate =
    isPlainObject(body) ? body.state : undefined;

  if (!isValidStatePayload(candidate)) {
    return json({ ok: false, error: 'Invalid state payload' }, 400);
  }

  const rawBaseUpdatedAt = isPlainObject(body) ? body.baseUpdatedAt : undefined;
  const baseUpdatedAt =
    typeof rawBaseUpdatedAt === 'number' && Number.isFinite(rawBaseUpdatedAt)
      ? rawBaseUpdatedAt
      : undefined;

  const now = Date.now();
  const updatedAt =
    typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
      ? Math.min(candidate.updatedAt, now + MAX_CLOCK_SKEW_MS)
      : now;
  const record: SyncStatePayload = { ...candidate, updatedAt };

  try {
    const existing = parseStoredState(await auth.kv.get(auth.user.key));
    // A device that has not updated yet must not replace what a newer one saved.
    if (existing.data && existing.data.version > candidate.version) {
      return json({ ok: false, error: 'newer_version', data: existing.data }, 409);
    }
    if (baseUpdatedAt !== undefined) {
      const remoteUpdatedAt =
        typeof existing.data?.updatedAt === 'number' && Number.isFinite(existing.data.updatedAt)
          ? existing.data.updatedAt
          : 0;
      if (existing.data && remoteUpdatedAt > baseUpdatedAt) {
        return json({ ok: false, error: 'conflict', data: existing.data }, 409);
      }
    }

    await auth.kv.put(auth.user.key, JSON.stringify(record));
    return json({ ok: true, user: auth.user.email, updatedAt });
  } catch (err) {
    console.error('[sync:put] failed to write KV', err);
    return json({ ok: false, error: 'Failed to save synced state' }, 500);
  }
}
