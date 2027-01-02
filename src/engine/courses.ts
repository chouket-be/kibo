import type { TermConfig } from '../term.config';
import type { CourseMeta } from '../types/course';
import { isTbaExamDate } from '../utils/scheduleEngine';

const COLORS = [1, 2, 3, 4, 5, 6].map((n) => `var(--course-${n})`);

/**
 * The courses the engine prepared, after the student's own, each with a color of Tiwi. Shown only, never saved.
 * The sample gives way to them.
 */
export function addEngineCourses(mine: CourseMeta[], engine: CourseMeta[], isCustom: boolean): CourseMeta[] {
  if (!engine.length) return mine;
  const theirs = new Map(engine.map((c) => [c.id, c]));
  const kept = (isCustom ? mine : []).map((c) => {
    const under = c.ofEngine ? theirs.get(c.id) : undefined;
    return under ? withTyped(under, c) : c;
  });
  const ids = new Set(kept.map((c) => c.id));
  const used = new Set(kept.map((c) => c.colorVar));
  const added = engine
    .filter((c) => !ids.has(c.id))
    .map((c, i) => {
      const color = COLORS.find((x) => !used.has(x)) ?? COLORS[i % COLORS.length];
      used.add(color);
      return { ...c, colorVar: color, softColorVar: color.replace(')', '-soft)') };
    });
  return [...kept, ...added];
}

/** The course of the engine with the chapters the student typed: theirs is shown where both wrote one. */
function withTyped(engine: CourseMeta, typed: CourseMeta): CourseMeta {
  const chapters = new Set(typed.chapters.map((ch) => ch.id));
  const planned = new Map(typed.plannedChapters.map((p) => [p.id, p]));
  const outlined = new Set(engine.plannedChapters.map((p) => p.id));
  return {
    ...engine,
    colorVar: typed.colorVar,
    softColorVar: typed.softColorVar,
    plannedChapters: [
      ...engine.plannedChapters.map((p) => (planned.has(p.id) ? { ...p, selfStudy: true } : p)),
      ...typed.plannedChapters.filter((p) => !outlined.has(p.id)),
    ].sort((a, b) => a.num - b.num),
    chapters: [...engine.chapters.filter((ch) => !chapters.has(ch.id)), ...typed.chapters].sort((a, b) => a.num - b.num),
  };
}

/** The study period must reach the exams of the engine. The progress key stays. */
export function engineTerm(term: TermConfig, engine: CourseMeta[], periodStart: string, isCustom: boolean): TermConfig {
  // Change the displayed default, not the contents of an imported workspace.
  if (term.appName === 'Kibo') term = { ...term, appName: 'Tiwi' };
  const exams = engine.filter((c) => !isTbaExamDate(c.exam.dateIso)).map((c) => c.exam.dateIso.slice(0, 10)).sort();
  const last = exams[exams.length - 1];
  if (!last) return term;
  const from = periodStart || term.period.start;
  const start = isCustom && term.period.start < from ? term.period.start : from;
  const end = isCustom && term.period.end > last ? term.period.end : last;
  return {
    ...term,
    ...(isCustom ? {} : { sessionTitle: term.appName }),
    period: { ...term.period, start, end },
  };
}
