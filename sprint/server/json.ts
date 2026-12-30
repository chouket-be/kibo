import { readFileSync, renameSync, writeFileSync } from 'node:fs';

/** A file that cannot be read is put aside before anything writes in its place. */
export function readJson<T>(path: string, fallback: T): T {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    const aside = `${path}.broken-${Date.now()}`;
    renameSync(path, aside);
    console.error(`Fichier illisible, mis de côté : ${aside}`);
    return fallback;
  }
}

/** Written whole or not at all. */
export function writeJson(path: string, value: unknown): void {
  writeFileSync(`${path}.tmp`, JSON.stringify(value));
  renameSync(`${path}.tmp`, path);
}
