import { existsSync, readFileSync } from 'node:fs';
import { forgotten } from './knowledge';
import { type StudyPersistedState, withDefaults } from '../src/store/state';
import type { Chapter } from '../src/types/course';
import { chapterMastery, isOpenError, levelLabel } from '../src/utils/mastery';
import type { Store } from './store';

export const RATINGS = {
  clear: 'it was clear',
  dense: 'it was too dense: fewer notions, slower',
  basic: 'it was too basic: go further',
  analogies: 'they want more analogies',
} as const;
export type Rating = keyof typeof RATINGS;

export type Band = 'weak' | 'fragile' | 'solid';
const LENGTH: Record<Band, { minutes: number; chars: number }> = {
  weak: { minutes: 8, chars: 8000 },
  fragile: { minutes: 5, chars: 5000 },
  solid: { minutes: 3, chars: 3000 },
};

export interface LogLine {
  at: string;
  type: string;
  key?: string;
  id?: string;
  question?: string;
  mistake?: string;
  feedback?: string;
  text?: string;
  message?: string;
}

export interface Profile { level: number; label: string; band: Band; minutes: number; chars: number; text: string }

export interface Records {
  ch: Chapter;
  state: StudyPersistedState;
  /** Memory note the coach keeps on this chapter. */
  note: string;
  /** What the student asked to forget, wherever else it was recorded. */
  gone?: (text: string) => boolean;
  log: LogLine[];
  exercises: Record<string, { courseId: string; chapterId: string }>;
  /** What the student said of earlier audios, oldest first. */
  feedback: { key: string; rating: Rating }[];
  now: number;
  /** The level the window shows: it computes it its own way. */
  shown?: { level: number; started: boolean };
}

/** What the window knows of one chapter. The engine's own copy of the progress never hears of it. */
export interface Sent { level: number; started: boolean; state: Partial<StudyPersistedState> }

const MAPS = ['readSections', 'quizResults', 'sm2Cards', 'highlights', 'dayFeedbacks'] as const;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Undefined when this is not what a window sends: the request then goes on without it. */
export function readSent(raw: unknown): Sent | undefined {
  if (!isObject(raw) || typeof raw.level !== 'number' || !Number.isFinite(raw.level) || !isObject(raw.state)) return undefined;
  const sent = raw.state;
  const state = Object.fromEntries(
    MAPS.flatMap((f) => (isObject(sent[f]) ? [[f, Object.fromEntries(Object.entries(sent[f]).filter(([, v]) => v !== null && (typeof v === 'object' || typeof v === 'boolean')))]] : []))
  ) as Partial<StudyPersistedState>;
  return { level: Math.round(Math.min(100, Math.max(0, raw.level))), started: raw.started === true, state };
}

export function readLog(store: Store): LogLine[] {
  if (!existsSync(store.file('log.jsonl'))) return [];
  return readFileSync(store.file('log.jsonl'), 'utf8').split('\n').flatMap((l) => {
    try {
      return [JSON.parse(l) as LogLine];
    } catch {
      return [];
    }
  });
}

/** The profile of one chapter: from the records of the window when it sent them, else from the engine's progress. */
export function profileFor(store: Store, ch: Chapter, sent?: Sent, feedback: Records['feedback'] = [], now = Date.now()): Profile {
  const saved = withDefaults(store.readJson('progress.json', {}));
  return learnerProfile({
    ch,
    // A fresh start of the engine still sets aside the older lines of its log
    state: sent ? { ...withDefaults(sent.state), resetAt: saved.resetAt } : saved,
    shown: sent,
    // With what the student corrected or asked to forget
    note: store.asked(`${ch.courseId}:${ch.id}`, 1500),
    gone: forgotten(store.fixes()[`${ch.courseId}:${ch.id}`] ?? []),
    log: readLog(store),
    exercises: store.readJson('exercises.json', {}),
    feedback,
    now,
  });
}

const cut = (s: string | undefined, n = 200) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** What the sessions say about one chapter. Code picks the facts; Claude only phrases them. */
export function learnerProfile({ ch, state, note, log, exercises, feedback, now, shown, gone = () => false }: Records): Profile {
  const key = `${ch.courseId}:${ch.id}`;
  const mastery = shown ?? chapterMastery(ch, state, now);
  const { label } = levelLabel(mastery);
  const band: Band = !mastery.started || mastery.level < 40 ? 'weak' : mastery.level < 65 ? 'fragile' : 'solid';

  // Nothing from before the last fresh start: it is not evidence any more
  const lines = log.filter((l) => Date.parse(l.at) >= (state.resetAt ?? 0));
  const mine = (type: string[]) => lines.filter((l) => type.includes(l.type) && l.key === key);
  const rating = Object.keys(state.dayFeedbacks).sort().map((d) => state.dayFeedbacks[d].lessons[key]?.score).filter((s) => s !== undefined).at(-1);

  const parts: [title: string, items: string[]][] = [
    ['Quiz questions missed and not yet repaired', ch.quiz.filter((q) => isOpenError(state.quizResults[`${key}:${q.id}`])).map((q) => cut(q.q))],
    ['Flashcards forgotten before', ch.flashcards.filter((c) => state.sm2Cards[`${key}:${c.id}`]?.lapses).map((c) => `${cut(c.q)} (right answer: ${cut(c.a)})`)],
    ['Last marked exercises', mine(['answer', 'contest']).slice(-5).map((l) => `${cut(l.question, 150)} → mistake: ${l.mistake}. ${cut(l.feedback, 300)}`)],
    ['Hints they needed', lines.filter((l) => l.type === 'hint' && l.id && exercises[l.id] && `${exercises[l.id].courseId}:${exercises[l.id].chapterId}` === key).slice(-5).map((l) => cut(l.text))],
    ['Questions they asked the coach', mine(['chat']).slice(-5).map((l) => cut(l.message))],
    ['Passages they marked', Object.entries(state.highlights).filter(([k]) => k.startsWith(`${key}:`)).slice(-8).map(([, h]) => `"${cut(h.quote)}"${h.note ? ` (their note: ${cut(h.note)})` : ''}`)],
    ['How they rate their own understanding', rating === undefined ? [] : [`${rating} out of 100`]],
    ['What they said of earlier audios', [...feedback.filter((f) => f.key !== key).slice(-5), ...feedback.filter((f) => f.key === key).slice(-1)].map((f) => `${f.key === key ? 'on this chapter' : 'on another chapter'}: ${RATINGS[f.rating]}`)],
  ];
  const kept = parts.map(([title, items]): [string, string[]] => [title, items.filter((i) => !gone(i))]);
  // Added after the filter: already cleaned, and what the student said must stay whole
  if (note.trim()) kept.splice(-1, 0, ['Memory note of the coach', [note.replace(/\s+/g, ' ').trim()]]);
  const found = kept.filter(([, items]) => items.length).map(([title, items]) => `${title}:\n${items.map((i) => `- ${i}`).join('\n')}`);
  const read = ch.sections.filter((s) => state.readSections[`${key}:${s.id}`]).length;
  const text = [
    `Level on this chapter: ${mastery.level}/100 (${label}). Sections read: ${read} of ${ch.sections.length}.`,
    ...(found.length ? found : ['There are no results yet on this chapter: do not invent weaknesses.']),
  ].join('\n\n');

  return { level: mastery.level, label, band, ...LENGTH[band], text };
}
