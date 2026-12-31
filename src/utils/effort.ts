/**
 * How much work a course asks of this student. The score the agent gave each chapter is the default,
 * their results speak before it, and their own choice before both. Without any of them, nothing changes.
 */
import type { SessionStep, StepId } from '../session/steps';
import { ENOUGH, paceOf, summaryOf, type LearnerCard, type Level } from '../store/learner';
import { cardKey, type StudyPersistedState, sectionKey } from '../store/state';
import type { Chapter, CourseMeta } from '../types/course';

const FACTOR: Record<Level, number> = { easy: 0.85, normal: 1, hard: 1.25 };

/** 1 to 5, 3 being usual: 0.85 to 1.25. */
const scoreFactor = (score: number) => 1 + (score - 3) * (score < 3 ? 0.075 : 0.125);

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const scoresOf = (course: CourseMeta) => course.chapters.flatMap((c) => (c.difficulty ? [c.difficulty] : []));

export interface Difficulty {
  level: Level;
  source: 'choice' | 'results' | 'agent' | 'none';
  /** Percent right at the first try, when the results decide. */
  rate?: number;
}

/** What « auto » gives: the results when there are enough, else the agent. */
export function autoDifficulty(course: CourseMeta, card: LearnerCard): Difficulty {
  const line = summaryOf(card).find((c) => c.courseId === course.id);
  if (line && line.firstTry >= ENOUGH) {
    const rate = Math.round((100 * line.firstRight) / line.firstTry);
    return { level: rate < 60 ? 'hard' : rate > 80 ? 'easy' : 'normal', source: 'results', rate };
  }
  const scores = scoresOf(course);
  if (!scores.length) return { level: 'normal', source: 'none' };
  const score = mean(scores);
  return { level: score <= 2.4 ? 'easy' : score >= 3.6 ? 'hard' : 'normal', source: 'agent' };
}

export const courseDifficulty = (course: CourseMeta, card: LearnerCard): Difficulty =>
  card.levels[course.id] ? { level: card.levels[course.id], source: 'choice' } : autoDifficulty(course, card);

/** The courses with, on each chapter, the factor its minutes are multiplied by. */
export function withEffort(courses: CourseMeta[], card: LearnerCard): CourseMeta[] {
  const lines = summaryOf(card);
  return courses.map((course) => {
    const scores = scoresOf(course).map(scoreFactor);
    const usual = scores.length ? mean(scores) : 1;
    const { level, source } = courseDifficulty(course, card);
    const base = source === 'choice' || source === 'results' ? FACTOR[level] : usual;
    const line = lines.find((c) => c.courseId === course.id);
    const pace = Math.min(1.6, Math.max(0.7, (line && paceOf(line)) || 1));
    let changed = false;
    const chapters = course.chapters.map((chapter) => {
      // A chapter keeps its place among the others of its course
      const effort = base * ((chapter.difficulty ? scoreFactor(chapter.difficulty) : usual) / usual) * pace;
      if (Math.abs(effort - 1) < 0.001) return chapter;
      changed = true;
      return { ...chapter, effort };
    });
    return changed ? { ...course, chapters } : course;
  });
}

/** Minutes of what is left to do in a session, to the nearest five. */
export function sessionMinutes(chapter: Chapter, steps: SessionStep[], state: StudyPersistedState, now: number): number {
  const key = [chapter.courseId, chapter.id] as const;
  const unread = chapter.sections.length ? chapter.sections.filter((s) => !state.readSections[sectionKey(...key, s.id)]).length / chapter.sections.length : 1;
  const exercise = { easy: 5, medium: 10, hard: 15 };
  const usual: Record<StepId, () => number> = {
    summary: () => (chapter.estimatedMinutes ?? 45) * unread,
    exercises: () => (chapter.exercises.length ? chapter.exercises.slice(0, 3).reduce((a, x) => a + exercise[x.difficulty], 0) : 30),
    cards: () => chapter.flashcards.filter((c) => (state.sm2Cards[cardKey(...key, c.id)]?.due ?? 0) <= now).length / 3,
    quiz: () => Math.min(5, chapter.quiz.length),
    recall: () => 5,
    oral: () => 10,
  };
  const minutes = steps.filter((s) => !s.done).reduce((a, s) => a + usual[s.id](), 0) * (chapter.effort ?? 1);
  return Math.max(5, 5 * Math.round(minutes / 5));
}
