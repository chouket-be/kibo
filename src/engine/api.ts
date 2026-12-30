/** The engine, through Kibo's own server (desktop/engine-proxy.cjs). */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `${res.status}`);
  return data;
}

export const get = <T>(path: string) => call<T>(path, { cache: 'no-store' });
export const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const sendFile = <T>(path: string, file: Blob) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });

export async function speak(text: string): Promise<void> {
  const res = await fetch('/api/voice/tts', { method: 'POST', body: JSON.stringify({ text }) });
  if (res.ok) await new Audio(URL.createObjectURL(await res.blob())).play();
}
