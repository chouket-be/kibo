import type { StudyPersistedState } from '../store/state';
import type { CourseMeta } from '../types/course';
import type { DailySchedule, ScheduleBlock } from '../types/schedule';
import { warmupActivityKey } from './activity';
import { dateOf } from './mastery';
import type { StudyPlan } from './planner';
import { routeToHash } from './router';
import { lessonKey } from './scheduleEngine';
import { isSelfStudy } from './selfStudy';

/** Where a planned block leads: its study session, or the course when Tiwi holds no chapter for it. */
export function studyTarget(block: ScheduleBlock, course: CourseMeta, date?: string) {
  const chapter = course.chapters.find((ch) => ch.id === block.chapterId);
  if (!chapter) return { href: routeToHash({ name: 'course', courseId: course.id }), authored: false, work: false };
  const chapterHref = routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'study' });
  // Nothing to work on in Tiwi: the chapter itself, for the notes
  if (isSelfStudy(chapter)) return { href: chapterHref, authored: true, work: false };
  const href = routeToHash({ name: 'work', courseId: course.id, chapterId: chapter.id, purpose: block.purpose ?? 'learn', ...(date ? { date } : {}) });
  return { href, authored: true, work: true, chapterHref };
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
    const worked = activity[key]?.[day.date] > 0 || activity[warmupActivityKey(key)]?.[day.date] > 0
      || (note?.text.trim() && dateOf(note.at) === day.date);
    if (!worked && !day.feedback?.lessons[key]) continue;
    lessons.set(key, {
      key, courseId, chapterId: chapter.id, chapterNum: chapter.num, title: chapter.title,
      done: !day.feedback?.excluded?.includes(key), planned: false,
    });
  }
  return Array.from(lessons.values());
}
