/** What the later steps add to the engine, so that `api.ts` does not move for each of them. */
import { join } from 'node:path';
import type { AskFile } from './agents/types';
import type { Store } from './store';

/** The pages sent with an answer, as files of the request. Only names the store itself gave are taken. */
export function pageFiles(store: Store, pages: unknown): AskFile[] | undefined {
  const files = (Array.isArray(pages) ? pages : []).filter((id): id is string => typeof id === 'string' && !!store.image(id));
  return files.length ? files.map((id) => ({ path: store.file(join('images', id)) })) : undefined;
}
