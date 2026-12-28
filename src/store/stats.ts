import type { Chapter, CourseMeta } from '../types/course';
import { cardKey, exerciseKey, quizKey, sectionKey, type StudyPersistedState } from './state';

export interface ChapterStats {
  sectionsRead: number;
  sectionsTotal: number;
  quizCorrect: number;
  quizTotal: number;
  exercisesDone: number;
  exercisesTotal: number;
  cardsDue: number;
  cardsSeen: number;
  cardsTotal: number;
  pct: number;
}

export interface CourseStats {
  authoredCount: number;
  plannedCount: number;
  masteredChapters: number;
  pct: number;
  cardsDue: number;
  cardsTotal: number;
  quizCorrect: number;
  quizTotal: number;
  exercisesDone: number;
  exercisesTotal: number;
}

type ProgressSlices = Pick<StudyPersistedState, 'readSections' | 'quizResults' | 'exercisesDone' | 'sm2Cards'>;

export function computeChapterStats(chapter: Chapter, state: ProgressSlices, now = Date.now()): ChapterStats {
  const sectionsRead = chapter.sections.filter(
    (s) => state.readSections[sectionKey(chapter.courseId, chapter.id, s.id)]
  ).length;
  const quizCorrect = chapter.quiz.filter(
    (q) => state.quizResults[quizKey(chapter.courseId, chapter.id, q.id)]?.correct
  ).length;
  const exercisesDone = chapter.exercises.filter(
    (e) => state.exercisesDone[exerciseKey(chapter.courseId, chapter.id, e.id)]
  ).length;

  let cardsDue = 0;
  let cardsSeen = 0;
  for (const c of chapter.flashcards) {
    const sm2 = state.sm2Cards[cardKey(chapter.courseId, chapter.id, c.id)];
    if (sm2) {
      cardsSeen++;
      if (sm2.due <= now) cardsDue++;
    } else {
      cardsDue++;
    }
  }

  const totalItems = chapter.sections.length + chapter.quiz.length + chapter.exercises.length;
  const doneItems = sectionsRead + quizCorrect + exercisesDone;
  const pct = totalItems === 0 ? 0 : Math.round((doneItems / totalItems) * 100);

  return {
    sectionsRead,
    sectionsTotal: chapter.sections.length,
    quizCorrect,
    quizTotal: chapter.quiz.length,
    exercisesDone,
    exercisesTotal: chapter.exercises.length,
    cardsDue,
    cardsSeen,
    cardsTotal: chapter.flashcards.length,
    pct,
  };
}

export function computeCourseStats(course: CourseMeta, state: ProgressSlices, now = Date.now()): CourseStats {
  let cardsDue = 0;
  let cardsTotal = 0;
  let quizCorrect = 0;
  let quizTotal = 0;
  let exercisesDone = 0;
  let exercisesTotal = 0;
  let masteredChapters = 0;
  let pctSum = 0;

  for (const ch of course.chapters) {
    const st = computeChapterStats(ch, state, now);
    cardsDue += st.cardsDue;
    cardsTotal += st.cardsTotal;
    quizCorrect += st.quizCorrect;
    quizTotal += st.quizTotal;
    exercisesDone += st.exercisesDone;
    exercisesTotal += st.exercisesTotal;
    pctSum += st.pct;
    if (st.pct >= 85) masteredChapters++;
  }

  const pct = course.chapters.length ? Math.round(pctSum / course.chapters.length) : 0;
  return {
    authoredCount: course.chapters.length,
    plannedCount: course.plannedChapters.length,
    masteredChapters,
    pct,
    cardsDue,
    cardsTotal,
    quizCorrect,
    quizTotal,
    exercisesDone,
    exercisesTotal,
  };
}

export function collectDueCardKeys(
  chapters: Chapter[],
  sm2Cards: StudyPersistedState['sm2Cards'],
  now = Date.now()
): string[] {
  const due: string[] = [];
  for (const ch of chapters) {
    for (const c of ch.flashcards) {
      const k = cardKey(ch.courseId, ch.id, c.id);
      const sm2 = sm2Cards[k];
      if (!sm2 || sm2.due <= now) due.push(k);
    }
  }
  return due;
}
