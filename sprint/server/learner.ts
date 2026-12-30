import type { StudyPersistedState } from '../src/store/state';
import type { Chapter } from '../src/types/course';
import { chapterMastery, isOpenError, levelLabel } from '../src/utils/mastery';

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
  log: LogLine[];
  exercises: Record<string, { courseId: string; chapterId: string }>;
  /** What the student said of earlier audios, oldest first. */
  feedback: { key: string; rating: Rating }[];
  now: number;
}

const cut = (s: string | undefined, n = 200) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** What the sessions say about one chapter. Code picks the facts; Claude only phrases them. */
export function learnerProfile({ ch, state, note, log, exercises, feedback, now }: Records): Profile {
  const key = `${ch.courseId}:${ch.id}`;
  const mastery = chapterMastery(ch, state, now);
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
    ['Memory note of the coach', note.trim() ? [cut(note, 1500)] : []],
    ['What they said of earlier audios', [...feedback.filter((f) => f.key !== key).slice(-5), ...feedback.filter((f) => f.key === key).slice(-1)].map((f) => `${f.key === key ? 'on this chapter' : 'on another chapter'}: ${RATINGS[f.rating]}`)],
  ];
  const found = parts.filter(([, items]) => items.length).map(([title, items]) => `${title}:\n${items.map((i) => `- ${i}`).join('\n')}`);
  const read = ch.sections.filter((s) => state.readSections[`${key}:${s.id}`]).length;
  const text = [
    `Level on this chapter: ${mastery.level}/100 (${label}). Sections read: ${read} of ${ch.sections.length}.`,
    ...(found.length ? found : ['There are no results yet on this chapter: do not invent weaknesses.']),
  ].join('\n\n');

  return { level: mastery.level, label, band, ...LENGTH[band], text };
}
