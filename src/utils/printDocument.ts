/**
 * The pages of a PDF: the text as it is read on screen, without anything to touch. Every answer and solution waits at
 * the end.
 */
import { mixed, renderBlock } from '../components/blocks';
import { renderInlineHtml, renderRichHtml, renderWithFigures } from '../components/RichContent';
import { figuresFor } from '../figures';
import type { Figure } from '../figures/draw';
import { fmt, type Lang } from '../i18n';
import type { fr } from '../i18n/fr';
import type { Chapter, CourseMeta, QuizQuestion } from '../types/course';

export type PaperLabels = typeof fr.paper;
export interface PaperSection { title?: string; markdown: string; keyPoints?: string[]; figures?: Figure[]; breaks?: boolean }
export interface PaperChapter {
  kicker: string;
  title: string;
  lead?: string;
  sections: PaperSection[];
  exercises?: { statement: string; solution: string }[];
  quiz?: QuizQuestion[];
}

/** A chapter as it is read: `styled` holds the restyled text of its sections, when there is one. */
export const chapterPaper = (course: CourseMeta, ch: Chapter, styled: Record<string, string> | null | undefined, short: string): PaperChapter => ({
  kicker: `${course.code} · ${short} ${String(ch.num).padStart(2, '0')}`,
  title: ch.title,
  lead: ch.summary,
  sections: ch.sections.map((s) => ({ title: s.title, markdown: styled?.[s.id] ?? s.markdown, keyPoints: s.keyPoints, figures: figuresFor(course.id, ch.id, s.id), ...(ch.handWritten ? { breaks: true } : {}) })),
  exercises: ch.exercises,
  quiz: ch.quiz,
});

const letter = (i: number) => String.fromCharCode(65 + i);

/** An answer to give at the end; returns its number. */
type Keep = (kind: 'answer' | 'exercise' | 'quiz', markdown: string) => number;

/** The interactive blocks of a restyled text, as they can be done with a pen. */
function paperBlocks(markdown: string, keep: Keep, t: PaperLabels): string {
  // As loose as the screen: any line ends, indented, ~~~, spaces around the fence
  const blocks = /^([ \t]*)(```|~~~)[ \t]*(?:tiwi|kibo)-(reveal|order|curve)[ \t]*\n([\s\S]*?)\n[ \t]*\2[ \t]*$/gm;
  return markdown.replace(/\r\n?/g, '\n').replace(blocks, (fence, indent: string, _mark, kind: string, body: string) => {
    // What does not hold up on screen stays text here too
    if (!renderBlock(kind, body, (s) => s, (s) => s)) return fence;
    const d = JSON.parse(body) as { q?: string; a?: string; steps?: string[] };
    const placed = (s: string) => s.replace(/^/gm, indent);
    if (kind === 'curve') return placed('```tiwi-curve\n' + JSON.stringify({ ...d, slider: false }) + '\n```');
    const n = keep('answer', kind === 'reveal' ? d.a! : d.steps!.join(' → '));
    const asked = kind === 'reveal' ? `**${d.q}**` : [d.q ? `**${d.q}**` : '', mixed(d.steps!).map((i) => `☐ ${d.steps![i]}`).join('  \n')].filter(Boolean).join('\n\n');
    return placed(`${asked}\n\n*${fmt(t.later, { n })}*`);
  });
}

const answerOf = (q: QuizQuestion, t: PaperLabels): string => {
  const given =
    q.type === 'mcq' ? [q.answer].flat().map((i) => `${letter(i)}. ${q.options[i]}`).join(', ') : q.type === 'tf' ? (q.answer ? t.true : t.false) : q.answer;
  return [given, q.explain].filter(Boolean).join('\n\n');
};

export function printDocument(chapters: PaperChapter[], lang: Lang, t: PaperLabels, extra: { formulas?: string } = {}): string {
  const answers: { label: string; markdown: string }[] = [];
  const count = { answer: 0, exercise: 0, quiz: 0 };
  const keep: Keep = (kind, markdown) => {
    const n = ++count[kind];
    answers.push({ label: fmt(t[kind], { n }), markdown });
    return n;
  };
  const rich = (markdown: string, figures: Figure[] = [], breaks = false) =>
    // A picture left for later would be missing from the page
    renderWithFigures(paperBlocks(markdown, keep, t), figures, undefined, lang, breaks).replace(/ loading="lazy"/g, '');

  const parts = chapters.map((ch) => {
    const sections = ch.sections.map((s) => {
      const points = s.keyPoints?.length
        ? `<div class="tiwi-callout tiwi-note"><div class="tiwi-callout-label">${t.keyPoints}</div><ul>${s.keyPoints.map((p) => `<li>${renderInlineHtml(p)}</li>`).join('')}</ul></div>`
        : '';
      return `${s.title ? `<h2>${renderInlineHtml(s.title)}</h2>` : ''}${rich(s.markdown, s.figures, s.breaks)}${points}`;
    });
    const exercises = (ch.exercises ?? []).map((e) => `<div class="kb-paper-item"><h3>${fmt(t.exercise, { n: keep('exercise', e.solution) })}</h3>${rich(e.statement)}</div>`);
    const quiz = (ch.quiz ?? []).map((q) => {
      const n = keep('quiz', answerOf(q, t));
      const options = q.type === 'mcq' ? q.options.map((o, i) => `${letter(i)}. ${o}`) : q.type === 'tf' ? [`☐ ${t.true}`, `☐ ${t.false}`] : [];
      return `<div class="kb-paper-item"><h3>${fmt(t.quiz, { n })}</h3>${rich([q.q, options.join('  \n')].filter(Boolean).join('\n\n'))}</div>`;
    });
    return `<article class="kb-paper-chapter"><header>${ch.kicker ? `<p class="kb-caption">${renderInlineHtml(ch.kicker)}</p>` : ''}<h1>${renderInlineHtml(ch.title)}</h1>${ch.lead ? `<p class="kb-caption">${renderInlineHtml(ch.lead)}</p>` : ''}</header>${sections.join('')}${exercises.length ? `<h2>${t.exercises}</h2>${exercises.join('')}` : ''}${quiz.length ? `<h2>${t.quizzes}</h2>${quiz.join('')}` : ''}</article>`;
  });

  const formulas = extra.formulas?.trim() ? `<section class="kb-paper-part"><h2>${t.formulas}</h2>${renderRichHtml(extra.formulas, lang)}</section>` : '';
  const end = answers.length
    ? `<section class="kb-paper-answers"><h2>${t.answers}</h2>${Array.from(answers, (a) => `<div class="kb-paper-item"><h3>${a.label}</h3>${rich(a.markdown)}</div>`).join('')}</section>`
    : '';
  return `<div class="rich-content tiwi-syllabus tiwi-lesson">${parts.join('')}${formulas}${end}</div>`;
}
