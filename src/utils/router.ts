import { COURSES } from '../data';
import { isStep, type SetupStep } from '../store/setup';
import { ChapterTab, CourseId } from '../types/course';

export type Route =
  | { name: 'hub' }
  | { name: 'review' }
  | { name: 'errors' }
  | { name: 'import' }
  | { name: 'schedule'; date?: string }
  | { name: 'session' }
  | { name: 'course-new'; title?: string; fromSetup?: true }
  | { name: 'setup'; step?: SetupStep }
  | { name: 'course-edit'; courseId: CourseId }
  | { name: 'course'; courseId: CourseId }
  | { name: 'course-exam'; courseId: CourseId }
  | { name: 'course-flashcards'; courseId: CourseId }
  | { name: 'course-glossary'; courseId: CourseId }
  | { name: 'chapter'; courseId: CourseId; chapterId: string; tab: ChapterTab; section?: string };

const VALID_COURSES = new Set<string>(COURSES.map((c) => c.id));
const VALID_TABS = new Set<string>(['study', 'flashcards', 'quiz', 'exercises', 'sims', 'labs', 'glossary', 'notes']);

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function parseHash(hash: string, validCourseIds?: Set<string>): Route {
  const clean = hash.replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '');
  if (!clean) return { name: 'hub' };

  const parts = clean.split('/');
  if (parts[0] === 'review') return { name: 'review' };
  if (parts[0] === 'errors') return { name: 'errors' };
  if (parts[0] === 'import') return { name: 'import' };
  if (parts[0] === 'session') return { name: 'session' };
  if (parts[0] === 'setup') return { name: 'setup', ...(isStep(Number(parts[1])) ? { step: Number(parts[1]) as SetupStep } : {}) };
  if (parts[0] === 'add-course') {
    const title = /[?&]title=([^&]*)/.exec(hash)?.[1];
    return { name: 'course-new', ...(/[?&]setup(&|$)/.test(hash) ? { fromSetup: true } : {}), ...(title ? { title: decode(title) } : {}) };
  }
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
    case 'course-new': {
      const query = [route.fromSetup && 'setup', route.title && `title=${encodeURIComponent(route.title)}`].filter(Boolean).join('&');
      return `#/add-course${query ? `?${query}` : ''}`;
    }
    case 'setup':
      return route.step ? `#/setup/${route.step}` : '#/setup';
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
  }
}
