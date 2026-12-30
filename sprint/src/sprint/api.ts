import type { Mark, PublicExercise, Ref } from '../../server/coach';

export type { Mark, PublicExercise, Ref };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init).catch(() => {
    throw new Error('Kibo ne répond plus. Ferme la fenêtre et rouvre l’application.');
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
  return data as T;
}

export const get = <T>(path: string) => call<T>(path);
export const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const sendFile = <T>(path: string, file: Blob) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });

/** A big file, with how much of it has been sent. */
export const upload = <T>(path: string, file: File, onShare: (share: number) => void) =>
  new Promise<T>((done, fail) => {
    const x = new XMLHttpRequest();
    x.open('POST', path);
    x.upload.onprogress = (e) => e.lengthComputable && onShare(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? done(JSON.parse(x.responseText || '{}') as T) : fail(new Error((JSON.parse(x.responseText || '{}') as { error?: string }).error ?? `Erreur ${x.status}`)));
    x.onerror = () => fail(new Error('Kibo ne répond plus. Ferme la fenêtre et rouvre l’application.'));
    x.send(file);
  });

export async function speak(text: string): Promise<void> {
  const res = await fetch('/api/voice/tts', { method: 'POST', body: JSON.stringify({ text }) });
  if (!res.ok) return;
  await new Audio(URL.createObjectURL(await res.blob())).play();
}
