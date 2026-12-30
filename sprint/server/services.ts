import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import type { Store } from './store';

/* ---------- Voice (ElevenLabs) ---------- */

/** A voice every ElevenLabs account has. */
const NARRATOR = 'JBFqnCBsd6RMkjVDRZzb';

/** The key file is written by the student; its content only goes to ElevenLabs. */
const voiceKey = (store: Store): string | null =>
  existsSync(store.file('elevenlabs.key')) ? readFileSync(store.file('elevenlabs.key'), 'utf8').trim() || null : null;
export const hasVoice = (store: Store): boolean => voiceKey(store) !== null;

export async function speechToText(store: Store, audio: Buffer, type: string): Promise<string> {
  const key = voiceKey(store);
  if (!key) throw new Error('ElevenLabs n’est pas connecté.');
  const form = new FormData();
  form.append('model_id', 'scribe_v2');
  form.append('file', new Blob([new Uint8Array(audio)], { type }), 'answer.webm');
  const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: form, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`ElevenLabs a refusé l’enregistrement (${res.status}).`);
  return ((await res.json()) as { text?: string }).text ?? '';
}

export async function textToSpeech(store: Store, text: string): Promise<Buffer> {
  const key = voiceKey(store);
  if (!key) throw new Error('ElevenLabs n’est pas connecté.');
  const res = await fetch('https://api.elevenlabs.io/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ text: text.replace(/[$\\*_#`{}]/g, '').slice(0, 1200), model_id: 'eleven_flash_v2_5' }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`ElevenLabs a refusé de lire (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/** A whole chapter summary in one call, with the expressive model. */
export async function narrate(store: Store, text: string): Promise<Buffer> {
  const key = voiceKey(store);
  if (!key) throw new Error('ElevenLabs n’est pas connecté.');
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${NARRATOR}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: 'eleven_v4', voice_settings: { stability: 0.5 } }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) throw new Error(`ElevenLabs a refusé de lire (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/** Characters left this month; null when the key may not read it. */
export async function creditsLeft(store: Store): Promise<number | null> {
  const key = voiceKey(store);
  if (!key) return null;
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { character_count?: number; character_limit?: number };
    return j.character_count === undefined || j.character_limit === undefined ? null : Math.max(0, j.character_limit - j.character_count);
  } catch {
    return null;
  }
}

/* ---------- Sending a recording ---------- */

/** With byte ranges: an iPhone plays nothing without them. */
export function sendAudio(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, path: string) {
  const size = statSync(path).size;
  const head = { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (!range || (!range[1] && !range[2])) {
    res.writeHead(200, { ...head, 'content-length': size });
    return createReadStream(path).pipe(res);
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  if (start > end) return res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
  res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
  return createReadStream(path, { start, end }).pipe(res);
}

export const MAX_UPLOAD = 100 * 1024 * 1024;
export async function body(req: import('node:http').IncomingMessage, max = MAX_UPLOAD): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  // Read to the end even when too big: stopping early cuts the connection before the answer,
  // and the window then says the server is gone.
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size <= max) chunks.push(c as Buffer);
  }
  if (size > max) throw new Error(`Fichier trop lourd : ${Math.round(size / 1048576)} Mo, la limite est ${Math.round(max / 1048576)} Mo.`);
  return Buffer.concat(chunks);
}

