import { routeToHash } from './router';

/** Where « prepare the chapters » leads: in the browser, the first chapter, where the assistant's answer is pasted. */
export function prepareHref(course: { id: string; plannedChapters: { id: string }[] }, writtenHere: boolean): string {
  const first = course.plannedChapters[0];
  return writtenHere && first ? routeToHash({ name: 'chapter', courseId: course.id, chapterId: first.id, tab: 'study' }) : '#/import';
}
