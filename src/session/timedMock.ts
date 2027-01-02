import { answerPages, answerText, restoreDraft, unreadPages, type Draft, type DraftChange, type StoredDraft } from '../exercises/answerDraft';
import { drawn } from '../exercises/drawn';
import type { Mark, PublicExercise } from '../exercises/types';

interface MockTiming {
  since: number;
  endsAt?: number;
}

/** A saved deadline outlives the screen and later edits to the course duration. */
export function mockSecondsLeft(timing: MockTiming, minutes: number, now = Date.now()): number {
  const end = timing.endsAt ?? timing.since + minutes * 60_000;
  return Math.max(0, Math.ceil((end - now) / 1000));
}

type Copy = { answer: string; pages?: string[] };
export interface MockSubmission {
  copy: Record<string, Copy>;
  marks: Mark[];
  run: string;
}

interface MockDrafts extends MockTiming {
  answers: Record<string, string>;
  drafts: Record<string, StoredDraft>;
  marks?: Mark[];
  submission?: MockSubmission;
}

export function amendMockDraft(mock: MockDrafts, id: string, update: (draft: Draft) => Draft, source: DraftChange, minutes: number, now = Date.now()): Draft | undefined {
  if (mock.submission || mock.marks || mock.answers[id] !== undefined) return;
  if (typeof source === 'object' && mockSecondsLeft(mock, minutes, source.uploadStartedAt) === 0) return;
  if (source === 'edit' && mockSecondsLeft(mock, minutes, now) === 0) return;
  if (source === 'exclude' && mockSecondsLeft(mock, minutes, now) > 0) return;
  const before = restoreDraft(mock.drafts[id]);
  const after = update(before);
  if (after !== before) return after;
}

/** Nothing written and nothing drawn: `prepareMock` puts a dash there. Such a copy is not marked. */
export const isBlankCopy = ({ answer, pages }: Copy): boolean => answer === '-' && !pages?.length;

export function prepareMock(
  questions: PublicExercise[],
  answers: Record<string, string>,
  sheets: Record<string, string[]>,
  drafts: Record<string, StoredDraft>,
  pending = false,
): { pending: true } | { unread: number } | { copy: MockSubmission['copy']; missingPages?: true } {
  if (pending) return { pending: true };
  const copy: MockSubmission['copy'] = {};
  let missingPages = false;
  for (const [i, { id }] of questions.entries()) {
    const draft = restoreDraft(drafts[id]);
    if (answers[id] === undefined && unreadPages(draft).length) return { unread: i };
    if (answers[id] === undefined && draft.missingPages) missingPages = true;
    const answer = answers[id] ?? answerText(draft);
    const pages = drawn(answer, answers[id] === undefined ? answerPages(draft) : sheets[id] ?? []);
    copy[id] = pages ? { answer: answer || '-', pages } : { answer: answer || '-' };
  }
  return missingPages ? { copy, missingPages: true } : { copy };
}

type Attempt = string | number | undefined;

export function mockPageWork(change: () => void) {
  const jobs = new Set<{ attempt: Attempt; question: string }>();
  return {
    begin(attempt: Attempt, question: string) {
      const job = { attempt, question };
      jobs.add(job);
      change();
      return () => {
        jobs.delete(job);
        change();
      };
    },
    pending(attempt: Attempt, question?: string) {
      for (const job of jobs) if (job.attempt === attempt && (question === undefined || job.question === question)) return true;
      return false;
    },
  };
}

type SaveStatus = 'saved' | 'conflict' | 'unavailable';
type SaveMode = 'draft' | 'deferred' | 'durable';
type MockStorage<T> = {
  load(): T | null;
  replace(expected: T | null, next: T | null): Promise<SaveStatus>;
};

/** Keep the visible exam separate from the revision used for compare-and-swap. */
export function keepMock<T extends { revision?: string }>(
  store: MockStorage<T>, revision: () => string, publish: (exam: T | null) => void, report: (status: SaveStatus) => void, initial = store.load(),
) {
  let persisted = initial;
  let current = persisted;
  let lineage = 0;
  let conflicted = false;
  let exclusive = false;
  let pending = 0;
  let refresh = false;
  let queue = Promise.resolve();
  const show = (next: T | null) => {
    current = next;
    publish(next);
  };
  const matches = (latest: T | null) =>
    latest?.revision ? latest.revision === persisted?.revision : JSON.stringify(latest) === JSON.stringify(persisted);

  const sync = () => {
    if (pending) {
      refresh = true;
      return;
    }
    refresh = false;
    const latest = store.load();
    if (matches(latest)) return;
    if (current !== persisted) {
      conflicted = true;
      report('conflict');
    } else {
      lineage++;
      persisted = latest;
      show(latest);
    }
  };

  const keep = (before: T | null, next: T | null, mode: SaveMode = 'draft'): Promise<boolean> => {
    if (before !== current || exclusive || conflicted) return Promise.resolve(false);
    const snapshot = next && { ...next, revision: revision() };
    if (mode === 'draft') show(snapshot);
    else exclusive = true;
    pending++;

    const write = queue.then(async () => {
      if (conflicted) return false;
      const result = await store.replace(persisted, snapshot);
      if (result === 'conflict' || (result === 'unavailable' && mode === 'deferred' && !matches(store.load()))) {
        conflicted = current !== persisted;
        report('conflict');
        refresh = true;
        return false;
      }
      report(result);
      if (result === 'saved') persisted = snapshot;
      if (result === 'unavailable' && mode === 'durable') return false;
      if (mode !== 'draft') show(snapshot);
      return true;
    }).finally(() => {
      if (mode !== 'draft') exclusive = false;
      pending--;
      if (!pending && refresh) sync();
    });
    queue = write.then(() => {});
    return write;
  };

  return {
    current: () => current, lineage: () => lineage, blocked: () => conflicted || exclusive, conflicted: () => conflicted,
    synced: () => !conflicted && matches(store.load()), sync, keep,
    async generate(before: T | null, create: () => Promise<T>) {
      return keep(before, await create(), 'durable');
    },
  };
}

export async function markMock(questions: PublicExercise[], submission: MockSubmission, {
  active, request, save, error,
}: {
  active: () => boolean;
  request: (q: PublicExercise, copy: Copy, index: number) => Promise<Mark>;
  save: (mark: Mark, q: PublicExercise) => Promise<boolean>;
  error: (error: unknown) => void;
}): Promise<void> {
  const marked = new Set(submission.marks.map(({ id }) => id));
  for (const [index, q] of questions.entries()) {
    if (!active()) return;
    if (marked.has(q.id) || isBlankCopy(submission.copy[q.id])) continue;
    let mark: Mark;
    try {
      mark = await request(q, submission.copy[q.id], index);
    } catch (e) {
      if (active()) error(e);
      continue;
    }
    if (!active() || !await save(mark, q)) return;
  }
}
