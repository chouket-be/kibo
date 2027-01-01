import { cardKey, exerciseKey, quizKey, sectionKey, type StudyPersistedState } from '../store/state';
import type { Chapter } from '../types/course';
import type { StudyPurpose } from '../types/schedule';
import { isOpenError } from '../utils/mastery';
import { sectionForQuestion } from '../utils/sectionQuestions';

export type StepId = 'summary' | 'exercises' | 'cards' | 'recall' | 'quiz' | 'oral';

export interface SessionStep {
  id: StepId;
  /** Sections, exercises, cards or questions to work on. Empty for a talk with the assistant. */
  items: string[];
}

const ORDER: Record<StudyPurpose, StepId[]> = {
  learn: ['summary', 'exercises', 'cards', 'recall', 'quiz'],
  reinforce: ['exercises', 'quiz', 'summary', 'cards'],
  practice: ['exercises', 'cards', 'quiz'],
  review: ['cards', 'quiz', 'exercises'],
  'oral-prep': ['cards', 'oral'],
  'exam-warmup': ['cards'],
};
const EXERCISES = 3;
const QUESTIONS = 5;
const MISSED = 10;
const CARDS = 20;
const SECTIONS = 3;

/** What a session on one chapter holds, from what the student did and failed. */
export function planSession(
  chapter: Chapter,
  purpose: StudyPurpose,
  state: Pick<StudyPersistedState, 'readSections' | 'quizResults' | 'exerciseGrades' | 'sm2Cards'>,
  now: number,
  assistant: boolean
): SessionStep[] {
  const key = [chapter.courseId, chapter.id] as const;
  const redo = purpose === 'reinforce' || purpose === 'review';
  const ids = (list: { id: string }[]) => list.map((x) => x.id);

  const grade = (id: string) => state.exerciseGrades[exerciseKey(...key, id)]?.grade;
  const failed = chapter.exercises.filter((x) => grade(x.id) === 'failed');
  const helped = chapter.exercises.filter((x) => grade(x.id) === 'help');
  const fresh = chapter.exercises.filter((x) => !grade(x.id));
  const solved = chapter.exercises.filter((x) => grade(x.id) === 'alone');

  const answer = (id: string) => state.quizResults[quizKey(...key, id)];
  const missed = chapter.quiz.filter((q) => isOpenError(answer(q.id)));
  const unanswered = chapter.quiz.filter((q) => !answer(q.id));
  const answered = chapter.quiz.filter((q) => answer(q.id) && !isOpenError(answer(q.id)));

  const card = (id: string) => state.sm2Cards[cardKey(...key, id)];
  const due = chapter.flashcards.filter((c) => card(c.id) && card(c.id).due <= now);
  const unseen = chapter.flashcards.filter((c) => !card(c.id));
  const later = chapter.flashcards.filter((c) => card(c.id) && card(c.id).due > now);

  const unread = () => ids(chapter.sections.filter((s) => !state.readSections[sectionKey(...key, s.id)]));
  /** The sections the errors are about, the most hit first. */
  const weak = () => {
    const hits = new Map<string, number>();
    const hit = (id?: string) => id && hits.set(id, (hits.get(id) ?? 0) + 1);
    for (const q of missed) hit(sectionForQuestion(chapter, q));
    for (const x of failed) hit(chapter.sections.find((s) => s.exerciseIds?.includes(x.id))?.id);
    const found = ids(chapter.sections.filter((s) => hits.has(s.id))).sort((a, b) => hits.get(b)! - hits.get(a)!).slice(0, SECTIONS);
    return found.length ? found : unread();
  };

  const items: Record<StepId, () => string[]> = {
    summary: () => (purpose === 'reinforce' ? weak() : unread()),
    exercises: () =>
      ids(purpose === 'reinforce' ? [...failed, ...helped] : (redo ? [...failed, ...helped] : [...failed, ...helped, ...fresh, ...solved]).slice(0, EXERCISES)),
    cards: () => ids(redo ? due : [...due, ...unseen, ...later]).slice(0, CARDS),
    quiz: () =>
      ids(
        purpose === 'reinforce'
          ? missed.slice(0, MISSED)
          : [...missed, ...unanswered, ...answered].slice(0, Math.max(QUESTIONS, Math.min(MISSED, missed.length)))
      ),
    recall: () => [],
    oral: () => [],
  };
  const talk = (id: StepId) => id === 'recall' || id === 'oral';

  if (purpose === 'exam-warmup') {
    // Right before the exam, only what was already worked on: the first kind there is.
    const seen: [StepId, { id: string }[]][] = [
      ['cards', [...due, ...later]],
      ['summary', chapter.sections.filter((s) => state.readSections[sectionKey(...key, s.id)])],
      ['quiz', [...missed, ...answered]],
      ['exercises', [...failed, ...helped, ...solved]],
    ];
    const found = seen.find(([, list]) => list.length);
    if (found) return [{ id: found[0], items: ids(found[1]).slice(0, found[0] === 'cards' ? CARDS : MISSED) }];
    return [{ id: 'summary', items: ids(chapter.sections) }];
  }

  const steps = ORDER[purpose]
    .map((id) => ({ id, items: items[id]() }))
    // The assistant writes exercises as needed, and listens
    .filter((s) => s.items.length > 0 || (assistant && (talk(s.id) || s.id === 'exercises')));
  return steps.length ? steps : [{ id: 'summary', items: ids(chapter.sections) }];
}

/** When an item of a step was last worked on. Sections have no date: the session records those read. */
function workedAt(step: StepId, chapter: Chapter, state: StudyPersistedState, id: string): number {
  const key = [chapter.courseId, chapter.id] as const;
  if (step === 'exercises') return state.exerciseGrades[exerciseKey(...key, id)]?.at ?? 0;
  if (step === 'quiz') return state.quizResults[quizKey(...key, id)]?.lastAnswered ?? 0;
  return state.sm2Cards[cardKey(...key, id)]?.lastReviewed ?? 0;
}

/** The items of a step worked on since the session started. */
export const workedItems = (step: SessionStep, chapter: Chapter, state: StudyPersistedState, since: number, read: string[]): string[] =>
  step.items.filter((id) => (step.id === 'summary' ? read.includes(id) : workedAt(step.id, chapter, state, id) >= since));

/** Exercises written by the assistant and marked since the session started. */
export const markedSince = (chapter: Chapter, state: StudyPersistedState, since: number): number =>
  Object.entries(state.attempts ?? {}).filter(([k, a]) => k.startsWith(`${chapter.courseId}:${chapter.id}:`) && a.at >= since).length;

export function stepDone(step: SessionStep, chapter: Chapter, state: StudyPersistedState, since: number, read: string[]): boolean {
  if (step.items.length) return workedItems(step, chapter, state, since, read).length === step.items.length;
  return step.id === 'exercises' && markedSince(chapter, state, since) > 0;
}

/** Without what the student set aside since the session started. A step with nothing left goes. */
export function stillThere(steps: SessionStep[], chapter: Chapter, assistant = false): SessionStep[] {
  const lists: Partial<Record<StepId, { id: string }[]>> = { summary: chapter.sections, exercises: chapter.exercises, quiz: chapter.quiz, cards: chapter.flashcards };
  return steps.flatMap((step) => {
    const items = step.items.filter((id) => lists[step.id]?.some((x) => x.id === id));
    // The assistant writes exercises as needed
    return step.items.length && !items.length && !(assistant && step.id === 'exercises') ? [] : [{ ...step, items }];
  });
}

/** The step asked for, or the next one left when everything in it was set aside. None: the session is over. */
export function stepShown(all: SessionStep[], left: SessionStep[], wanted?: string): SessionStep | undefined {
  const from = all.findIndex((s) => s.id === wanted);
  if (from < 0) return left[0];
  return all.slice(from).flatMap((s) => left.filter((l) => l.id === s.id))[0];
}

export function stepAfter(steps: SessionStep[], current: StepId): SessionStep | undefined {
  return steps[steps.findIndex((s) => s.id === current) + 1];
}
