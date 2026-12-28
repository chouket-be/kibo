import type { StudyPersistedState } from '../store/state';
import type { ChapterTab, CourseMeta } from '../types/course';
import type { DailySchedule, ScheduleBlock, StudyPurpose } from '../types/schedule';
import { dateOf } from './mastery';
import type { StudyPlan } from './planner';
import { routeToHash } from './router';
import { lessonKey } from './scheduleEngine';

const startTab: Record<StudyPurpose, ChapterTab> = {
  learn: 'study', practice: 'exercises', reinforce: 'quiz', review: 'flashcards',
  'oral-prep': 'study', 'exam-warmup': 'flashcards',
};

export function studyTarget(block: ScheduleBlock, course: CourseMeta) {
  const chapter = course.chapters.find((ch) => ch.id === block.chapterId);
  if (!chapter) return { href: routeToHash({ name: 'course', courseId: course.id }), authored: false };
  let tab = block.purpose ? startTab[block.purpose] : 'study';
  if ((tab === 'exercises' && !chapter.exercises.length) ||
      (tab === 'quiz' && !chapter.quiz.length) ||
      (tab === 'flashcards' && !chapter.flashcards.length)) {
    tab = chapter.quiz.length ? 'quiz' : chapter.exercises.length ? 'exercises' : chapter.flashcards.length ? 'flashcards' : 'study';
  }
  return { href: routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab }), authored: true };
}

interface CheckinLesson {
  key: string;
  courseId: string;
  chapterId: string;
  chapterNum?: number;
  title: string;
  done: boolean;
  planned: boolean;
}

export function checkinLessons(
  day: DailySchedule,
  chapters: StudyPlan['chapters'],
  { activity, chapterNotes }: Pick<StudyPersistedState, 'activity' | 'chapterNotes'>
) {
  const lessons = new Map<string, CheckinLesson>();
  for (const b of day.blocks) {
    if (b.kind !== 'study' || !b.courseId || !b.chapterId) continue;
    const key = lessonKey(b.courseId, b.chapterId);
    if (!lessons.has(key) || b.done) {
      lessons.set(key, { key, courseId: b.courseId, chapterId: b.chapterId, chapterNum: b.chapterNum, title: b.title, done: !!b.done, planned: true });
    }
  }
  // Only current catalog entries may be shown, even if an old import left activity behind.
  for (const { key, courseId, chapter } of chapters) {
    if (lessons.has(key)) continue;
    const note = chapterNotes[key];
    const worked = activity[key]?.[day.date] > 0 || (note?.text.trim() && dateOf(note.at) === day.date);
    if (!worked && !day.feedback?.lessons[key]) continue;
    lessons.set(key, {
      key, courseId, chapterId: chapter.id, chapterNum: chapter.num, title: chapter.title,
      done: !day.feedback?.excluded?.includes(key), planned: false,
    });
  }
  return Array.from(lessons.values());
}
