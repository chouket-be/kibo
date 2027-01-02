import { routeToHash } from './router';

/** Where the button of a course without chapters leads: the first chapter when it can be written here, else the import. */
export function prepareHref(course: { id: string; plannedChapters: { id: string }[] }, writtenHere: boolean): string {
  const first = course.plannedChapters[0];
  return writtenHere && first ? routeToHash({ name: 'chapter', courseId: course.id, chapterId: first.id, tab: 'study' }) : '#/import';
}
