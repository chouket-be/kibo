import { COURSES } from '../data';
import type { StepId } from '../session/steps';
import { ChapterTab, CourseId } from '../types/course';
import type { StudyPurpose } from '../types/schedule';

export type Route =
  | { name: 'hub' }
  | { name: 'courses' }
  | { name: 'course-setup'; setupId: string }
  | { name: 'start' }
  | { name: 'profile' }
  | { name: 'feedback'; from?: string }
  | { name: 'review' }
  | { name: 'errors' }
  | { name: 'import' }
  | { name: 'schedule'; date?: string }
  | { name: 'session' }
  | { name: 'course-new' }
  | { name: 'course-edit'; courseId: CourseId }
  | { name: 'course'; courseId: CourseId }
  | { name: 'course-exam'; courseId: CourseId }
  | { name: 'course-flashcards'; courseId: CourseId }
  | { name: 'course-glossary'; courseId: CourseId }
  | { name: 'chapter'; courseId: CourseId; chapterId: string; tab: ChapterTab; section?: string }
  /** A study session on one chapter: its programme, one of its steps, or its summary. `date`: the day it is planned. */
  | { name: 'work'; courseId: CourseId; chapterId: string; purpose: StudyPurpose; step?: StepId | 'done'; date?: string };

const VALID_COURSES = new Set<string>(COURSES.map((c) => c.id));
const PURPOSES = new Set<string>(['learn', 'practice', 'reinforce', 'review', 'oral-prep', 'exam-warmup']);
const STEPS = new Set<string>(['summary', 'exercises', 'cards', 'recall', 'quiz', 'oral', 'done']);
const VALID_TABS = new Set<string>(['study', 'flashcards', 'quiz', 'exercises', 'sims', 'labs', 'glossary', 'notes']);

export function parseHash(hash: string, validCourseIds?: Set<string>): Route {
  const clean = hash.replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '');
  if (!clean) return { name: 'hub' };

  const parts = clean.split('/');
  if (parts[0] === 'courses') return { name: 'courses' };
  if (parts[0] === 'setup' && parts[1]) return { name: 'course-setup', setupId: parts[1] };
  if (parts[0] === 'start') return { name: 'start' };
  if (parts[0] === 'profile') return { name: 'profile' };
  if (parts[0] === 'feedback') return parts[1] ? { name: 'feedback', from: parts[1] } : { name: 'feedback' };
  if (parts[0] === 'review') return { name: 'review' };
  if (parts[0] === 'errors') return { name: 'errors' };
  if (parts[0] === 'import') return { name: 'import' };
  if (parts[0] === 'session') return { name: 'session' };
  if (parts[0] === 'add-course') return { name: 'course-new' };
  if (parts[0] === 'schedule') {
    const date = parts[1] && /^\d{4}-\d{2}-\d{2}$/.test(parts[1]) ? parts[1] : undefined;
    return { name: 'schedule', date };
  }

  const allowed = validCourseIds ?? VALID_COURSES;
  if (parts[0] === 'course' && parts[1] && allowed.has(parts[1])) {
    const courseId = parts[1] as CourseId;
    if (!parts[2]) return { name: 'course', courseId };
    if (parts[2] === 'edit') return { name: 'course-edit', courseId };
    if (parts[2] === 'exam') return { name: 'course-exam', courseId };
    if (parts[2] === 'flashcards') return { name: 'course-flashcards', courseId };
    if (parts[2] === 'glossary') return { name: 'course-glossary', courseId };
    if (parts[3] === 'session' && PURPOSES.has(parts[4])) {
      const step = STEPS.has(parts[5]) ? (parts[5] as StepId | 'done') : undefined;
      const date = /[?&]d=(\d{4}-\d{2}-\d{2})/.exec(hash)?.[1];
      return { name: 'work', courseId, chapterId: parts[2], purpose: parts[4] as StudyPurpose, ...(step ? { step } : {}), ...(date ? { date } : {}) };
    }
    const tab = (parts[3] && VALID_TABS.has(parts[3]) ? parts[3] : 'study') as ChapterTab;
    const section = /[?&]s=([\w-]+)/.exec(hash)?.[1];
    return { name: 'chapter', courseId, chapterId: parts[2], tab, ...(section ? { section } : {}) };
  }

  return { name: 'hub' };
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'hub':
      return '#/';
    case 'courses':
      return '#/courses';
    case 'course-setup':
      return `#/setup/${route.setupId}`;
    case 'start':
      return '#/start';
    case 'profile':
      return '#/profile';
    case 'feedback':
      return route.from ? `#/feedback/${route.from}` : '#/feedback';
    case 'review':
      return '#/review';
    case 'errors':
      return '#/errors';
    case 'import':
      return '#/import';
    case 'schedule':
      return route.date ? `#/schedule/${route.date}` : '#/schedule';
    case 'session':
      return '#/session';
    case 'course-new':
      return '#/add-course';
    case 'course-edit':
      return `#/course/${route.courseId}/edit`;
    case 'course':
      return `#/course/${route.courseId}`;
    case 'course-exam':
      return `#/course/${route.courseId}/exam`;
    case 'course-flashcards':
      return `#/course/${route.courseId}/flashcards`;
    case 'course-glossary':
      return `#/course/${route.courseId}/glossary`;
    case 'chapter':
      return `#/course/${route.courseId}/${route.chapterId}/${route.tab}${route.section ? `?s=${route.section}` : ''}`;
    case 'work':
      return `#/course/${route.courseId}/${route.chapterId}/session/${route.purpose}${route.step ? `/${route.step}` : ''}${route.date ? `?d=${route.date}` : ''}`;
  }
}
