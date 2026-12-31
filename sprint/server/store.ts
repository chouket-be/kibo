import { type Fix, guidance } from './knowledge';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readJson as read } from './json';

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf' };

/** Type of an uploaded file from its first bytes; anything else is refused. */
export function sniff(b: Buffer): 'png' | 'jpg' | 'pdf' | null {
  if (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  return null;
}

/** Everything the sprint keeps on disk, under one folder. */
export function createStore(dir: string) {
  for (const sub of ['images', 'notes', 'backup']) mkdirSync(join(dir, sub), { recursive: true });
  const file = (name: string) => join(dir, name);
  const readJson = <T>(name: string, fallback: T): T => read(file(name), fallback);
  const writeJson = (name: string, value: unknown) => {
    writeFileSync(file(`${name}.tmp`), JSON.stringify(value));
    renameSync(file(`${name}.tmp`), file(name));
  };

  return {
    dir,
    file,
    readJson,
    writeJson,
    log(type: string, data: object) {
      appendFileSync(file('log.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), type, ...data })}\n`);
    },
    /** One dated copy of the progress per day. */
    saveProgress(state: unknown) {
      const today = new Date().toISOString().slice(0, 10);
      const copy = join(dir, 'backup', `progress-${today}.json`);
      if (existsSync(file('progress.json')) && !existsSync(copy)) copyFileSync(file('progress.json'), copy);
      writeJson('progress.json', state);
    },
    saveImage(bytes: Buffer): { id: string } | null {
      const ext = sniff(bytes);
      if (!ext) return null;
      const id = `${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
      writeFileSync(join(dir, 'images', id), bytes);
      return { id };
    },
    image(id: string): { mediaType: string; bytes: Buffer } | null {
      if (!/^[\w-]+\.(png|jpg|pdf)$/.test(id) || !existsSync(join(dir, 'images', id))) return null;
      return { mediaType: TYPES[id.split('.')[1]], bytes: readFileSync(join(dir, 'images', id)) };
    },
    /** Takes pages out of the inbox once they have been used elsewhere. */
    archive(ids: string[]) {
      mkdirSync(join(dir, 'used'), { recursive: true });
      for (const id of ids) if (this.image(id)) renameSync(join(dir, 'images', id), join(dir, 'used', id));
    },
    /** Images received after a given time, oldest first (what the iPad sent). */
    imagesSince(ms: number): string[] {
      return readdirSync(join(dir, 'images'))
        .filter((f) => statSync(join(dir, 'images', f)).mtimeMs > ms)
        .sort();
    },
    /** What the student answered to what the assistant knows, by chapter. */
    fixes(): Record<string, Fix[]> {
      return readJson<Record<string, Fix[]>>('learner.json', {});
    },
    saveFixes(key: string, fixes: Fix[]) {
      writeJson('learner.json', { ...readJson('learner.json', {}), [key]: fixes });
    },
    /** The note with the student's corrections: what goes into a request. */
    asked(key: string, max?: number): string {
      return guidance(this.note(key), this.fixes()[key] ?? [], max);
    },
    note(key: string): string {
      const f = join(dir, 'notes', `${key.replace(/[^\w-]/g, '_')}.md`);
      return existsSync(f) ? readFileSync(f, 'utf8') : '';
    },
    setNote(key: string, text: string) {
      writeFileSync(join(dir, 'notes', `${key.replace(/[^\w-]/g, '_')}.md`), text.slice(0, 2500));
    },
  };
}
export type Store = ReturnType<typeof createStore>;
