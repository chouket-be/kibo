/** Large files of the student's session, written straight to disk. */
import { createWriteStream, rmSync, statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAX_FILE = 3 * 1024 ** 3;
/** Left free on the disk, whatever the file. */
const SPARE = 2 * 1024 ** 3;

/**
 * `cookie` holds only the cookies of the address asked: they never go elsewhere, since a redirection
 * is not followed. A redirection or a refusal means the student has to sign in.
 */
export async function stream(url: string, cookie: string, file: string, ask: typeof fetch = fetch): Promise<{ path: string } | 'signin' | null> {
  const res = await ask(url, { headers: { cookie }, redirect: 'manual' });
  if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) return 'signin';
  const size = Number(res.headers.get('content-length') ?? 0);
  const disk = statfsSync(dirname(file));
  if (!res.ok || !res.body || size > MAX_FILE || disk.bavail * disk.bsize < size + SPARE) {
    await res.body?.cancel();
    return null;
  }
  try {
    await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(file));
  } catch (e) {
    rmSync(file, { force: true });
    throw e;
  }
  return { path: file };
}
