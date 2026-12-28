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

interface PagesContext {
  request: Request;
  env: Env;
}

interface SyncUser {
  email: string;
  key: string;
}

interface SyncStatePayload {
  version: 1;
  updatedAt?: number;
  [key: string]: unknown;
}

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB safety cap (KV limit is 25 MiB)

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function getAuthenticatedUser(request: Request): SyncUser | null {
  const email = request.headers.get('Cf-Access-Authenticated-User-Email')?.trim();
  if (!email) return null;
  return { email, key: `study-state:${email.toLowerCase()}` };
}

function authorize(context: PagesContext): { kv: KVNamespace; user: SyncUser } | Response {
  if (!context.env.STUDY_SYNC) {
    return json({ ok: false, configured: false }, 501);
  }
  const user = getAuthenticatedUser(context.request);
  if (!user) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  return { kv: context.env.STUDY_SYNC, user };
}

function isValidStatePayload(value: unknown): value is SyncStatePayload {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>).version === 1
  );
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const auth = authorize(context);
  if (auth instanceof Response) return auth;

  try {
    const raw = await auth.kv.get(auth.user.key);
    const data = raw ? (JSON.parse(raw) as unknown) : null;
    return json({ ok: true, user: auth.user.email, data });
  } catch (err) {
    console.error('[sync:get] failed to read KV', err);
    return json({ ok: false, error: 'Failed to read synced state' }, 500);
  }
}

export async function onRequestPut(context: PagesContext): Promise<Response> {
  const auth = authorize(context);
  if (auth instanceof Response) return auth;

  const contentLength = Number(context.request.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_PAYLOAD_BYTES) {
    return json({ ok: false, error: 'Payload too large' }, 413);
  }

  let body: unknown;
  try {
    const rawBody = await context.request.text();
    if (rawBody.length > MAX_PAYLOAD_BYTES) {
      return json({ ok: false, error: 'Payload too large' }, 413);
    }
    body = JSON.parse(rawBody) as unknown;
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  const candidate =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>).state
      : undefined;

  if (!isValidStatePayload(candidate)) {
    return json({ ok: false, error: 'Invalid state payload (expected version: 1)' }, 400);
  }

  const updatedAt =
    typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
      ? candidate.updatedAt
      : Date.now();
  const record: SyncStatePayload = { ...candidate, updatedAt };

  try {
    await auth.kv.put(auth.user.key, JSON.stringify(record));
    return json({ ok: true, user: auth.user.email, updatedAt });
  } catch (err) {
    console.error('[sync:put] failed to write KV', err);
    return json({ ok: false, error: 'Failed to save synced state' }, 500);
  }
}
