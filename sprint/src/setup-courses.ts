import { setCourses } from './data';
import { slotsBetween, TERM_CONFIG } from './term.config';
import type { CourseMeta } from './types/course';
import type { Settings } from './types/setup';

/** The same preparation on the server and in the window. */
export function applyCourses(courses: CourseMeta[], settings: Pick<Settings, 'day' | 'periodStart'>): void {
  setCourses(courses);
  const last = courses.map((c) => c.exam.dateIso.slice(0, 10)).sort().pop();
  TERM_CONFIG.period = { start: settings.periodStart, end: last ?? settings.periodStart, label: 'Blocus' };
  const slots = slotsBetween(settings.day.start, settings.day.end);
  TERM_CONFIG.slots = slots.length ? slots : undefined;
}
