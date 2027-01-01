interface ReadPage { seen: string; text: string }

export interface Draft {
  typed: string;
  pageIds: string[];
  read: Record<string, ReadPage>;
  legacyPages?: string[];
  missingPages?: number;
  unreadable?: string[];
}

export type DraftChange = 'edit' | 'read' | 'exclude' | { uploadStartedAt: number };

export type StoredDraft = Draft | { text: string; pages: string[]; unread: number };

export const emptyDraft: Draft = { typed: '', pageIds: [], read: {} };

export function restoreDraft(draft?: StoredDraft): Draft {
  if (!draft) return emptyDraft;
  if ('typed' in draft) return draft;
  // Older drafts kept the combined text but not the IDs of unread photos.
  return { ...emptyDraft, typed: draft.text, legacyPages: draft.pages, missingPages: draft.unread };
}

export const unreadPages = (draft: Draft) => draft.pageIds.filter((id) => !draft.read[id]);
export const answerText = (draft: Draft) => [...draft.pageIds.map((id) => draft.read[id]?.text ?? ''), draft.typed]
  .filter((text) => text.trim()).join('\n\n');
export const answerPages = (draft: Draft) => [...(draft.legacyPages ?? []), ...draft.pageIds.filter((id) => draft.read[id])];

export async function readAnswerPages(ids: string[], request: (id: string) => Promise<string | undefined>) {
  // The endpoint skips missing IDs, so request each page separately to keep the transcripts aligned.
  const results = await Promise.allSettled(ids.map(request));
  return results.map((result) => result.status === 'fulfilled' ? result.value : undefined);
}

export const hasPageText = (text: unknown): text is string => typeof text === 'string' && !!text.replaceAll('[?]', '').trim();

export function acceptPageRead(draft: Draft, ids: string[], texts: (string | undefined)[]): Draft {
  let { read, unreadable } = draft;
  for (const [i, id] of ids.entries()) {
    if (read[id] || !draft.pageIds.includes(id)) continue;
    const text = texts[i];
    if (!hasPageText(text)) {
      if (!unreadable?.includes(id)) unreadable = [...(unreadable ?? []), id];
      continue;
    }
    if (read === draft.read) read = { ...read };
    read[id] = { seen: text, text };
    if (unreadable?.includes(id)) unreadable = unreadable.filter((page) => page !== id);
  }
  return read === draft.read && unreadable === draft.unreadable ? draft : { ...draft, read, unreadable };
}

export function excludeUnreadablePage(draft: Draft, id: string, confirmed: boolean): Draft {
  if (!confirmed || draft.read[id] || !draft.pageIds.includes(id) || !draft.unreadable?.includes(id)) return draft;
  return { ...draft, pageIds: draft.pageIds.filter((page) => page !== id), unreadable: draft.unreadable.filter((page) => page !== id) };
}
