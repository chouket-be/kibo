import { CourseId } from '../types/course';
import { Figure } from './draw';

/** Optional inline SVG diagrams, keyed by courseId. */
export const FIGURES: Record<CourseId, Figure[]> = {};

export function figuresFor(courseId: CourseId, chapterId: string, sectionId: string): Figure[] {
  return (FIGURES[courseId] ?? []).filter((f) => f.key === `${chapterId}/${sectionId}`);
}

const FENCE = /```[\s\S]*?```/g;

/** Replaces each figure's anchor in the Markdown by a token; `missing` lists figures without an anchor. */
export function placeFigures(markdown: string, figs: Figure[]): { markdown: string; missing: Figure[] } {
  const missing: Figure[] = [];
  let md = markdown;
  figs.forEach((f, i) => {
    const token = `\n\n\uE010${i}\uE011\n\n`;
    if (f.drop) {
      const block = (md.match(FENCE) ?? []).find((b) => b.includes(f.drop!));
      if (block) md = md.replace(block, () => token);
      else missing.push(f);
    } else if (!f.at) {
      md = token + md;
    } else {
      const lines = md.split('\n');
      const k = lines.findIndex((l) => /^###+ /.test(l) && l.replace(/^#+ /, '').startsWith(f.at));
      if (k < 0) missing.push(f);
      else {
        lines[k] += token;
        md = lines.join('\n');
      }
    }
  });
  return { markdown: md, missing };
}
