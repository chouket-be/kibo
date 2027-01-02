import { noteError } from '../utils/recentErrors';

class EngineRequestError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export function engineErrorMessage(error: unknown, labels: { engineConnection: string; calendarUnreadable: string }): string {
  if (error instanceof EngineRequestError) {
    if (error.code === 'connection') return labels.engineConnection;
    if (error.code === 'invalid-calendar') return labels.calendarUnreadable;
  }
  return (error as Error).message;
}

/** The engine, through Tiwi's own server (desktop/engine-proxy.cjs). */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init).catch((error: Error) => {
    throw new EngineRequestError(error.message, 'connection');
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) {
    noteError(data.code);
    throw new EngineRequestError(data.error ?? `${res.status}`, data.code);
  }
  return data;
}

export const get = <T>(path: string) => call<T>(path, { cache: 'no-store' });
export const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const sendFile = <T>(path: string, file: Blob) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });

export async function speak(text: string): Promise<void> {
  const res = await fetch('/api/voice/tts', { method: 'POST', body: JSON.stringify({ text }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `${res.status}`);
  await new Audio(URL.createObjectURL(await res.blob())).play();
}

/** A big file, with how much of it has been sent. */
export const upload = <T>(path: string, file: File, onShare: (share: number) => void) =>
  new Promise<T>((done, fail) => {
    const x = new XMLHttpRequest();
    x.open('POST', path);
    x.upload.onprogress = (e) => e.lengthComputable && onShare(e.loaded / e.total);
    x.onload = () => {
      const data = JSON.parse(x.responseText || '{}') as T & { error?: string };
      if (x.status < 300) done(data);
      else fail(new Error(data.error ?? `${x.status}`));
    };
    x.onerror = () => fail(new Error(file.name));
    x.send(file);
  });
