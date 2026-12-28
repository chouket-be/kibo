import type { SchedulePreset, TermConfig } from '../term.config';
import type { Chapter, CourseMeta } from '../types/course';

export type ImportBundle =
  | {
      kind: 'term-bundle';
      term?: Partial<TermConfig>;
      courses: CourseMeta[];
    }
  | {
      kind: 'chapter-bundle';
      courseId: string;
      chapter: Chapter;
    };

export type ValidationResult =
  | { ok: true; bundle: ImportBundle }
  | { ok: false; errors: string[] };

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_PRESETS = new Set<SchedulePreset>(['blocus', 'early', 'semester']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasUnsafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 25 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasUnsafeKeys(item, depth + 1));
  for (const key of Object.keys(value)) {
    if (UNSAFE_KEYS.has(key)) return true;
    if (hasUnsafeKeys((value as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

function checkMathBalance(text: string, label: string, errors: string[]) {
  const cleaned = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]+`/g, '');
  const displayMatches = cleaned.match(/\$\$/g) ?? [];
  if (displayMatches.length % 2 !== 0) {
    errors.push(`[${label}] Unbalanced $$ display math delimiters (${displayMatches.length} occurrences).`);
  }
  const withoutDisplay = cleaned.replace(/\$\$/g, '');
  const inlineMatches = withoutDisplay.match(/(?<!\\)\$/g) ?? [];
  if (inlineMatches.length % 2 !== 0) {
    errors.push(`[${label}] Unbalanced $ inline math delimiters (${inlineMatches.length} occurrences).`);
  }
}

function assertUnique(items: unknown[], label: string, errors: string[]) {
  const seen = new Set<string>();
  for (const item of items) {
    const id = isPlainObject(item) && typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) {
      errors.push(`[${label}] Missing or empty "id".`);
      continue;
    }
    if (seen.has(id)) errors.push(`[${label}] Duplicate id "${id}".`);
    seen.add(id);
  }
}

function validateChapter(ch: unknown, expectedCourseId: string, errors: string[]): ch is Chapter {
  if (!isPlainObject(ch)) {
    errors.push(`[${expectedCourseId}] Chapter must be an object.`);
    return false;
  }
  const id = typeof ch.id === 'string' ? ch.id.trim() : '';
  const prefix = `${expectedCourseId}/${id || '?'}`;
  if (!id) errors.push(`[${prefix}] Chapter "id" is required.`);
  if (typeof ch.courseId !== 'string' || ch.courseId !== expectedCourseId) {
    errors.push(`[${prefix}] Chapter "courseId" must equal "${expectedCourseId}".`);
  }
  if (typeof ch.num !== 'number' || !Number.isFinite(ch.num)) {
    errors.push(`[${prefix}] Chapter "num" must be a number.`);
  }
  if (typeof ch.title !== 'string' || !ch.title.trim()) {
    errors.push(`[${prefix}] Chapter "title" is required.`);
  }
  if (!Array.isArray(ch.sources)) errors.push(`[${prefix}] "sources" must be an array of strings.`);
  if (typeof ch.summary !== 'string') errors.push(`[${prefix}] "summary" must be a string.`);

  const sections = Array.isArray(ch.sections) ? ch.sections : [];
  const glossary = Array.isArray(ch.glossary) ? ch.glossary : [];
  const flashcards = Array.isArray(ch.flashcards) ? ch.flashcards : [];
  const quiz = Array.isArray(ch.quiz) ? ch.quiz : [];
  const exercises = Array.isArray(ch.exercises) ? ch.exercises : [];

  if (!Array.isArray(ch.sections)) errors.push(`[${prefix}] "sections" must be an array.`);
  if (!Array.isArray(ch.glossary)) errors.push(`[${prefix}] "glossary" must be an array.`);
  if (!Array.isArray(ch.flashcards)) errors.push(`[${prefix}] "flashcards" must be an array.`);
  if (!Array.isArray(ch.quiz)) errors.push(`[${prefix}] "quiz" must be an array.`);
  if (!Array.isArray(ch.exercises)) errors.push(`[${prefix}] "exercises" must be an array.`);

  assertUnique(sections, `${prefix}:sections`, errors);
  assertUnique(glossary, `${prefix}:glossary`, errors);
  assertUnique(flashcards, `${prefix}:flashcards`, errors);
  assertUnique(quiz, `${prefix}:quiz`, errors);
  assertUnique(exercises, `${prefix}:exercises`, errors);

  for (const s of sections) {
    if (!isPlainObject(s) || typeof s.markdown !== 'string' || !s.markdown.trim()) {
      errors.push(`[${prefix}:sections] Each section needs non-empty "markdown".`);
    } else {
      checkMathBalance(s.markdown, `${prefix}:section:${String(s.id ?? '?')}`, errors);
    }
  }
  for (const q of quiz) {
    if (!isPlainObject(q)) {
      errors.push(`[${prefix}:quiz] Each quiz item must be an object.`);
      continue;
    }
    const ql = `${prefix}:quiz:${String(q.id ?? '?')}`;
    if (typeof q.q !== 'string' || !q.q.trim()) errors.push(`[${ql}] Missing question text "q".`);
    if (typeof q.explain !== 'string' || !q.explain.trim()) errors.push(`[${ql}] Missing "explain".`);
    if (typeof q.q === 'string') checkMathBalance(q.q, `${ql}:q`, errors);
    if (typeof q.explain === 'string') checkMathBalance(q.explain, `${ql}:explain`, errors);
    if (q.type === 'mcq') {
      if (!Array.isArray(q.options) || q.options.length < 2) {
        errors.push(`[${ql}] MCQ needs at least 2 options.`);
      } else {
        const indices = Array.isArray(q.answer) ? q.answer : [q.answer];
        if (!indices.length) errors.push(`[${ql}] MCQ answer cannot be empty.`);
        for (const idx of indices) {
          if (!Number.isInteger(idx) || (idx as number) < 0 || (idx as number) >= q.options.length) {
            errors.push(`[${ql}] MCQ answer index ${String(idx)} out of range [0..${q.options.length - 1}].`);
          }
        }
      }
    } else if (q.type === 'tf') {
      if (typeof q.answer !== 'boolean') errors.push(`[${ql}] True/False answer must be boolean.`);
    } else if (q.type === 'short') {
      if (typeof q.answer !== 'string' || !q.answer.trim()) errors.push(`[${ql}] Short answer must be non-empty string.`);
    } else {
      errors.push(`[${ql}] Unknown quiz type "${String(q.type)}" (expected "mcq", "tf", or "short").`);
    }
  }
  for (const ex of exercises) {
    if (!isPlainObject(ex) || typeof ex.statement !== 'string' || typeof ex.solution !== 'string') {
      errors.push(`[${prefix}:exercises] Each exercise needs "statement" and "solution".`);
    } else {
      checkMathBalance(ex.statement, `${prefix}:ex:${String(ex.id ?? '?')}:statement`, errors);
      checkMathBalance(ex.solution, `${prefix}:ex:${String(ex.id ?? '?')}:solution`, errors);
    }
  }
  return errors.length === 0;
}

function validateCourse(c: unknown, errors: string[]): c is CourseMeta {
  if (!isPlainObject(c)) {
    errors.push('Each course must be an object.');
    return false;
  }
  const id = typeof c.id === 'string' ? c.id.trim() : '';
  if (!id || !/^[a-z0-9-]+$/.test(id)) {
    errors.push(`Invalid course "id": "${id}" (use lowercase letters, numbers, and hyphens).`);
    return false;
  }
  for (const field of ['code', 'title', 'shortTitle', 'professor', 'colorVar', 'softColorVar', 'professorAdviceMarkdown']) {
    if (typeof c[field] !== 'string') errors.push(`[${id}] Course field "${field}" must be a string.`);
  }
  if (!isPlainObject(c.exam)) {
    errors.push(`[${id}] Course "exam" object is required.`);
  } else {
    const e = c.exam;
    if (typeof e.dateIso !== 'string') errors.push(`[${id}] exam.dateIso must be an ISO string or "TBA".`);
    if (e.format !== 'Written' && e.format !== 'Oral') {
      errors.push(`[${id}] exam.format must be "Written" or "Oral".`);
    }
  }
  const planned = Array.isArray(c.plannedChapters) ? c.plannedChapters : [];
  const chapters = Array.isArray(c.chapters) ? c.chapters : [];
  if (!Array.isArray(c.plannedChapters)) errors.push(`[${id}] "plannedChapters" must be an array.`);
  if (!Array.isArray(c.chapters)) errors.push(`[${id}] "chapters" must be an array.`);
  assertUnique(planned, `${id}:plannedChapters`, errors);
  assertUnique(chapters, `${id}:chapters`, errors);
  for (const ch of chapters) validateChapter(ch, id, errors);
  return errors.length === 0;
}

function validateTermPartial(term: unknown, errors: string[]): Partial<TermConfig> | undefined {
  if (term === undefined) return undefined;
  if (!isPlainObject(term)) {
    errors.push('"term" must be an object.');
    return undefined;
  }
  const out: Partial<TermConfig> = {};
  for (const k of ['appName', 'termBadge', 'sessionTitle', 'sessionSubtitle', 'storageKey'] as const) {
    if (term[k] !== undefined) {
      if (typeof term[k] === 'string' && term[k].trim()) out[k] = term[k].trim();
      else errors.push(`term.${k} must be a non-empty string.`);
    }
  }
  if (term.schedulePreset !== undefined) {
    if (typeof term.schedulePreset === 'string' && VALID_PRESETS.has(term.schedulePreset as SchedulePreset)) {
      out.schedulePreset = term.schedulePreset as SchedulePreset;
    } else {
      errors.push('term.schedulePreset must be "blocus", "early", or "semester".');
    }
  }
  if (term.period !== undefined) {
    if (
      isPlainObject(term.period) &&
      typeof term.period.start === 'string' &&
      DATE_RE.test(term.period.start) &&
      typeof term.period.end === 'string' &&
      DATE_RE.test(term.period.end) &&
      term.period.start <= term.period.end
    ) {
      out.period = {
        start: term.period.start,
        end: term.period.end,
        label: typeof term.period.label === 'string' && term.period.label.trim() ? term.period.label.trim() : 'Study schedule',
      };
    } else {
      errors.push('term.period must have valid YYYY-MM-DD start <= end.');
    }
  }
  return out;
}

/** Extracts raw JSON from prose or Markdown ```json fences produced by chat AIs. */
export function extractJsonPayload(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  if (trimmed.startsWith('{')) return trimmed;
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1).trim();
  }
  return trimmed;
}

export function validateImportJson(rawText: string): ValidationResult {
  const extracted = extractJsonPayload(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(extracted);
  } catch (err) {
    return { ok: false, errors: [`Invalid JSON syntax: ${err instanceof Error ? err.message : 'parse error'}`] };
  }

  if (hasUnsafeKeys(parsed)) {
    return { ok: false, errors: ['Payload contains forbidden keys (__proto__, constructor, or prototype).'] };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, errors: ['Root JSON value must be an object.'] };
  }

  const errors: string[] = [];

  if (parsed.kind === 'chapter-bundle') {
    const courseId = typeof parsed.courseId === 'string' ? parsed.courseId.trim() : '';
    if (!courseId || !/^[a-z0-9-]+$/.test(courseId)) {
      errors.push('chapter-bundle requires a valid lowercase "courseId".');
    } else {
      validateChapter(parsed.chapter, courseId, errors);
    }
    if (errors.length) return { ok: false, errors };
    return {
      ok: true,
      bundle: {
        kind: 'chapter-bundle',
        courseId,
        chapter: parsed.chapter as Chapter,
      },
    };
  }

  if (parsed.kind === 'term-bundle' || Array.isArray(parsed.courses)) {
    const term = validateTermPartial(parsed.term, errors);
    if (!Array.isArray(parsed.courses) || parsed.courses.length === 0) {
      errors.push('term-bundle requires a non-empty "courses" array.');
    } else {
      assertUnique(parsed.courses, 'courses', errors);
      for (const c of parsed.courses) validateCourse(c, errors);
    }
    if (errors.length) return { ok: false, errors };
    return {
      ok: true,
      bundle: {
        kind: 'term-bundle',
        ...(term ? { term } : {}),
        courses: parsed.courses as CourseMeta[],
      },
    };
  }

  return {
    ok: false,
    errors: ['Expected { "kind": "term-bundle", "courses": [...] } or { "kind": "chapter-bundle", "courseId": "...", "chapter": { ... } }.'],
  };
}
