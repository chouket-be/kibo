import type { Chapter, CourseMeta, PlannedChapter } from '../types/course';
import { fmt } from '../i18n';
import { parseAssistantJson, PASTED_REQUEST } from './importValidation';
import { visualInstructions } from './visualInstructions';

type Lang = 'en' | 'fr';

/** Asks for one chapter, with the text of `t.importView.promptChapter`. */
export function chapterMessage(template: string, noneYet: string, course: CourseMeta, target: Pick<PlannedChapter, 'id' | 'num' | 'title'>, lang: Lang): string {
  const written = course.chapters.map((ch) => ch.id);
  const message = fmt(template, {
    code: course.code,
    title: course.title,
    courseId: course.id,
    existingIds: written.length ? written.join(', ') : noneYet,
    targetId: target.id,
    targetNum: target.num,
    targetTitle: target.title,
  });
  return `${message}\n\n${visualInstructions}\n\n${
    lang === 'fr'
      ? 'Ajoute aussi au chapitre "difficulty" : un entier de 1 (simple) à 5 (très exigeant) pour un étudiant de ce cours.'
      : 'Also add "difficulty" to the chapter: a whole number from 1 (straightforward) to 5 (very demanding) for a student of this course.'
  }`;
}

const MISTAKES = ['none', 'concept', 'calculation', 'method', 'incomplete', 'misread', 'wording'];

export function markMessage(exercise: { statement: string; solution: string }, answer: string, lang: Lang): string {
  const format = '{"score": 7, "mistake": "method", "feedback": "..."}';
  return lang === 'fr'
    ? `Corrige ma réponse à cet exercice. Sois juste et exact, et parle-moi directement.\n\nÉnoncé :\n${exercise.statement}\n\nSolution de référence :\n${exercise.solution}\n\nMa réponse :\n${answer}\n\nRéponds uniquement avec du JSON : ${format}\n"score" de 0 à 10 ; "mistake" parmi ${MISTAKES.join(', ')} ; "feedback" : ce qui est juste, ce qui manque, et quoi revoir.`
    : `Mark my answer to this exercise. Be fair and exact, and talk to me directly.\n\nStatement:\n${exercise.statement}\n\nReference solution:\n${exercise.solution}\n\nMy answer:\n${answer}\n\nAnswer only with JSON: ${format}\n"score" from 0 to 10; "mistake" one of ${MISTAKES.join(', ')}; "feedback": what is right, what is missing, and what to review.`;
}

export function readMark(raw: string): { score: number; mistake: string; feedback: string } | { error: string } {
  try {
    const data = parseAssistantJson(raw) as Record<string, unknown> | null;
    if (typeof data?.score !== 'number' || !(data.score >= 0 && data.score <= 10)) return { error: '"score" must be a number from 0 to 10.' };
    if (typeof data.feedback !== 'string' || !data.feedback.trim()) return { error: '"feedback" is required.' };
    const mistake = typeof data.mistake === 'string' && MISTAKES.includes(data.mistake) ? data.mistake : 'none';
    return { score: data.score / 10, mistake, feedback: data.feedback };
  } catch (err) {
    return { error: err instanceof Error && err.message === PASTED_REQUEST ? PASTED_REQUEST : 'Invalid JSON.' };
  }
}

/** A talk about a chapter: nothing comes back to Tiwi. */
export function talkMessage(chapter: Chapter, kind: 'ask' | 'oral', lang: Lang): string {
  const start =
    lang === 'fr'
      ? kind === 'ask'
        ? 'Voici un chapitre de mon cours. J’ai des questions dessus : réponds à partir de ce texte, et dis-le quand tu vas au-delà. Demande-moi d’abord ce que je n’ai pas compris.'
        : 'Voici un chapitre de mon cours. Interroge-moi comme à un oral : une question à la fois, attends ma réponse, corrige-la, puis continue.'
      : kind === 'ask'
        ? 'Here is a chapter of my course. I have questions about it: answer from this text, and say when you go beyond it. First ask me what I did not understand.'
        : 'Here is a chapter of my course. Examine me as in an oral exam: one question at a time, wait for my answer, correct it, then go on.';
  return `${start}\n\n# ${chapter.title}\n\n${chapter.sections.map((s) => `## ${s.title}\n\n${s.markdown}`).join('\n\n')}`;
}
