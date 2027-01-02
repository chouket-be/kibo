import type { BestMoment, BusyEvent, PersonalScheduleConfig, SchedulePreset, TermConfig } from '../term.config';
import type { Chapter, CourseMeta } from '../types/course';
import { checkStandalone } from './standalone';
import { checkSectionRefs } from './sectionQuestions';
import { IMPORTED } from './lessonText';
import { getSimulator } from '../simulators/registry';
import { en, type TranslationDict } from '../i18n/en';
import { fr } from '../i18n/fr';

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
    }
  | {
      kind: 'schedule-bundle';
      personalSchedule: PersonalScheduleConfig;
    };

export type ImportDiagnostics = { errors: string[]; issue?: 'syntax' | 'emptyCourses' | 'format' };
export type ValidationResult = { ok: true; bundle: ImportBundle } | ({ ok: false } & ImportDiagnostics);

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_PRESETS = new Set<SchedulePreset>(['blocus', 'early', 'semester']);
const VALID_LOCATIONS = new Set(['campus', 'home', 'other']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function validatePersonalSchedule(ps: unknown, errors: string[]): PersonalScheduleConfig | undefined {
  if (!isPlainObject(ps)) {
    errors.push('personalSchedule must be an object.');
    return undefined;
  }
  const commuteMin = typeof ps.commuteMin === 'number' && Number.isFinite(ps.commuteMin) ? ps.commuteMin : NaN;
  if (!Number.isFinite(commuteMin) || commuteMin < 0 || commuteMin > 240) {
    errors.push('personalSchedule.commuteMin must be a number between 0 and 240.');
  }
  const dayStart = typeof ps.dayStart === 'string' ? ps.dayStart.trim() : '';
  const dayEnd = typeof ps.dayEnd === 'string' ? ps.dayEnd.trim() : '';
  if (!TIME_RE.test(dayStart) || !TIME_RE.test(dayEnd) || dayStart >= dayEnd) {
    errors.push('personalSchedule.dayStart and dayEnd must be HH:MM with dayStart < dayEnd.');
  }

  let blockMin: number | undefined;
  if (ps.blockMin !== undefined) {
    if (typeof ps.blockMin === 'number' && Number.isFinite(ps.blockMin) && ps.blockMin >= 30 && ps.blockMin <= 180) {
      blockMin = ps.blockMin;
    } else {
      errors.push('personalSchedule.blockMin must be between 30 and 180.');
    }
  }

  let breakMin: number | undefined;
  if (ps.breakMin !== undefined) {
    if (typeof ps.breakMin === 'number' && Number.isFinite(ps.breakMin) && ps.breakMin >= 0 && ps.breakMin <= 60) {
      breakMin = ps.breakMin;
    } else {
      errors.push('personalSchedule.breakMin must be between 0 and 60.');
    }
  }

  let maxDailyStudyMin: number | undefined;
  if (ps.maxDailyStudyMin !== undefined) {
    if (
      typeof ps.maxDailyStudyMin === 'number' &&
      Number.isFinite(ps.maxDailyStudyMin) &&
      ps.maxDailyStudyMin >= 30 &&
      ps.maxDailyStudyMin <= 900
    ) {
      maxDailyStudyMin = ps.maxDailyStudyMin;
    } else {
      errors.push('personalSchedule.maxDailyStudyMin must be between 30 and 900.');
    }
  }

  let bestMoment: BestMoment | undefined;
  if (ps.bestMoment !== undefined) {
    if (ps.bestMoment === 'morning' || ps.bestMoment === 'afternoon' || ps.bestMoment === 'evening') {
      bestMoment = ps.bestMoment;
    } else {
      errors.push('personalSchedule.bestMoment must be "morning", "afternoon", or "evening".');
    }
  }

  let restWeekdays: number[] | undefined;
  if (ps.restWeekdays !== undefined) {
    if (
      Array.isArray(ps.restWeekdays) &&
      ps.restWeekdays.every((d) => typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 7)
    ) {
      restWeekdays = ps.restWeekdays as number[];
    } else {
      errors.push('personalSchedule.restWeekdays must be an array of ISO weekdays (1=Mon..7=Sun).');
    }
  }

  let meals: { start: string; end: string; title: string }[] | undefined;
  if (ps.meals !== undefined) {
    if (!Array.isArray(ps.meals)) {
      errors.push('personalSchedule.meals must be an array.');
    } else {
      meals = [];
      for (const m of ps.meals) {
        if (
          !isPlainObject(m) ||
          typeof m.start !== 'string' ||
          typeof m.end !== 'string' ||
          !TIME_RE.test(m.start) ||
          !TIME_RE.test(m.end) ||
          m.start >= m.end ||
          typeof m.title !== 'string' ||
          !m.title.trim()
        ) {
          errors.push('Each meal must have valid HH:MM start < end and a non-empty title.');
        } else {
          meals.push({ start: m.start, end: m.end, title: m.title.trim() });
        }
      }
    }
  }

  const busyEvents: BusyEvent[] = [];
  if (!Array.isArray(ps.busyEvents)) {
    errors.push('personalSchedule.busyEvents must be an array.');
  } else {
    ps.busyEvents.forEach((ev, idx) => {
      if (!isPlainObject(ev)) {
        errors.push(`busyEvents[${idx}] must be an object.`);
        return;
      }
      const validDay =
        (typeof ev.day === 'number' && Number.isInteger(ev.day) && ev.day >= 1 && ev.day <= 7) ||
        (typeof ev.day === 'string' && isValidCalendarDate(ev.day));
      if (!validDay) errors.push(`busyEvents[${idx}].day must be 1..7 (ISO weekday) or YYYY-MM-DD.`);
      const start = typeof ev.start === 'string' ? ev.start.trim() : '';
      const end = typeof ev.end === 'string' ? ev.end.trim() : '';
      if (!TIME_RE.test(start) || !TIME_RE.test(end) || start >= end) {
        errors.push(`busyEvents[${idx}] must have valid HH:MM start < end.`);
      }
      if (typeof ev.title !== 'string' || !ev.title.trim()) {
        errors.push(`busyEvents[${idx}].title is required.`);
      }
      if (ev.location !== undefined && (typeof ev.location !== 'string' || !VALID_LOCATIONS.has(ev.location))) {
        errors.push(`busyEvents[${idx}].location must be "campus", "home", or "other".`);
      }
      if (ev.campus !== undefined && typeof ev.campus !== 'string') {
        errors.push(`busyEvents[${idx}].campus must be a string.`);
      }
      if (validDay && TIME_RE.test(start) && TIME_RE.test(end) && start < end && typeof ev.title === 'string' && ev.title.trim()) {
        busyEvents.push({
          day: ev.day as number | string,
          start,
          end,
          title: ev.title.trim(),
          location: (ev.location as BusyEvent['location']) ?? 'campus',
          ...(typeof ev.campus === 'string' && ev.campus.trim() ? { campus: ev.campus.trim() } : {}),
        });
      }
    });
  }

  let commuteByCampus: Record<string, number> | undefined;
  if (ps.commuteByCampus !== undefined) {
    if (!isPlainObject(ps.commuteByCampus)) {
      errors.push('personalSchedule.commuteByCampus must be an object mapping campus names to minutes.');
    } else {
      commuteByCampus = {};
      for (const [k, v] of Object.entries(ps.commuteByCampus)) {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 240) {
          errors.push(`commuteByCampus["${k}"] must be a number between 0 and 240.`);
        } else {
          commuteByCampus[k] = Math.round(v);
        }
      }
    }
  }

  let campusTransfers: Record<string, number> | undefined;
  if (ps.campusTransfers !== undefined) {
    if (!isPlainObject(ps.campusTransfers)) {
      errors.push('personalSchedule.campusTransfers must be an object mapping "A->B" to minutes.');
    } else {
      campusTransfers = {};
      for (const [k, v] of Object.entries(ps.campusTransfers)) {
        if (!k.includes('->') || typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 240) {
          errors.push(`campusTransfers["${k}"] must use "CampusA->CampusB" and a value between 0 and 240.`);
        } else {
          campusTransfers[k] = Math.round(v);
        }
      }
    }
  }

  let transitionMin: number | undefined;
  if (ps.transitionMin !== undefined) {
    if (typeof ps.transitionMin === 'number' && Number.isFinite(ps.transitionMin) && ps.transitionMin >= 0 && ps.transitionMin <= 30) {
      transitionMin = Math.round(ps.transitionMin);
    } else {
      errors.push('personalSchedule.transitionMin must be between 0 and 30.');
    }
  }

  if (errors.length) return undefined;
  return {
    commuteMin: Math.round(commuteMin),
    ...(commuteByCampus ? { commuteByCampus } : {}),
    ...(campusTransfers ? { campusTransfers } : {}),
    ...(transitionMin !== undefined ? { transitionMin } : {}),
    dayStart,
    dayEnd,
    ...(meals ? { meals } : {}),
    ...(blockMin !== undefined ? { blockMin } : {}),
    ...(breakMin !== undefined ? { breakMin } : {}),
    ...(maxDailyStudyMin !== undefined ? { maxDailyStudyMin } : {}),
    ...(bestMoment ? { bestMoment } : {}),
    ...(restWeekdays ? { restWeekdays } : {}),
    busyEvents,
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasUnsafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 25) return true;
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasUnsafeKeys(item, depth + 1));
  for (const key of Object.keys(value)) {
    if (UNSAFE_KEYS.has(key)) return true;
    if (hasUnsafeKeys((value as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

export function checkMathBalance(text: string, label: string, errors: string[]) {
  // A `$` in the text of a file is only a `$`
  const cleaned = text.replace(IMPORTED, '').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]+`/g, '');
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
  // A student may note "see slide 3" to themselves.
  if (ch.handWritten !== true) checkStandalone(ch, prefix, errors);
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
  if (!Array.isArray(ch.sources) || ch.sources.some((source) => typeof source !== 'string')) {
    errors.push(`[${prefix}] "sources" must be an array of strings.`);
  }
  const ids = ch.simulatorIds;
  if (ids !== undefined && (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !getSimulator(id)) || new Set(ids).size !== ids.length)) {
    errors.push(`[${prefix}] "simulatorIds" must contain unique, installed simulator IDs.`);
  }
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
  checkSectionRefs(ch, prefix, errors);

  for (const s of sections) {
    if (!isPlainObject(s) || typeof s.markdown !== 'string' || !s.markdown.trim()) {
      errors.push(`[${prefix}:sections] Each section needs non-empty "markdown".`);
    } else {
      checkMathBalance(s.markdown, `${prefix}:section:${String(s.id ?? '?')}`, errors);
    }
  }
  for (const g of glossary) {
    if (
      !isPlainObject(g) ||
      typeof g.term !== 'string' ||
      !g.term.trim() ||
      typeof g.def !== 'string' ||
      !g.def.trim()
    ) {
      errors.push(`[${prefix}:glossary] Each glossary item needs non-empty "term" and "def".`);
    }
  }
  for (const fc of flashcards) {
    if (
      !isPlainObject(fc) ||
      typeof fc.q !== 'string' ||
      !fc.q.trim() ||
      typeof fc.a !== 'string' ||
      !fc.a.trim()
    ) {
      errors.push(`[${prefix}:flashcards] Each flashcard needs non-empty "q" and "a".`);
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
      if (!Array.isArray(q.options) || q.options.length < 2 || !q.options.every((opt) => typeof opt === 'string')) {
        errors.push(`[${ql}] MCQ needs at least 2 string options.`);
      } else {
        const indices = Array.isArray(q.answer) ? q.answer : [q.answer];
        if (!indices.length) errors.push(`[${ql}] MCQ answer cannot be empty.`);
        const seen = new Set<number>();
        for (const idx of indices) {
          if (!Number.isInteger(idx) || (idx as number) < 0 || (idx as number) >= q.options.length) {
            errors.push(`[${ql}] MCQ answer index ${String(idx)} out of range [0..${q.options.length - 1}].`);
          } else if (seen.has(idx as number)) {
            errors.push(`[${ql}] MCQ answer contains duplicate index ${String(idx)}.`);
          } else {
            seen.add(idx as number);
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
    } else if (ex.hints !== undefined && (!Array.isArray(ex.hints) || !ex.hints.every((h) => typeof h === 'string'))) {
      errors.push(`[${prefix}:ex:${String(ex.id ?? '?')}] "hints" must be an array of strings.`);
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
  // The student names their own chapters freely.
  const fromAgent = planned.filter((p) => !(isPlainObject(p) && p.selfStudy === true));
  checkStandalone([c.professorAdviceMarkdown, c.formulaSheetMarkdown, fromAgent], id, errors);
  const chapters = Array.isArray(c.chapters) ? c.chapters : [];
  if (!Array.isArray(c.plannedChapters)) errors.push(`[${id}] "plannedChapters" must be an array.`);
  if (!Array.isArray(c.chapters)) errors.push(`[${id}] "chapters" must be an array.`);
  assertUnique(planned, `${id}:plannedChapters`, errors);
  assertUnique(chapters, `${id}:chapters`, errors);
  for (const p of planned) {
    if (
      !isPlainObject(p) ||
      typeof p.title !== 'string' ||
      !p.title.trim() ||
      typeof p.description !== 'string'
    ) {
      errors.push(`[${id}:plannedChapters] Each planned chapter needs non-empty "title" and string "description".`);
    }
  }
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
      isValidCalendarDate(term.period.start) &&
      typeof term.period.end === 'string' &&
      isValidCalendarDate(term.period.end) &&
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
  if (term.chapterWeights !== undefined) {
    if (!isPlainObject(term.chapterWeights)) {
      errors.push('term.chapterWeights must be an object mapping course IDs to chapter weight maps.');
    } else {
      const chapterWeights: Record<string, Record<string, number>> = {};
      for (const [courseId, weights] of Object.entries(term.chapterWeights)) {
        if (!isPlainObject(weights)) {
          errors.push(`term.chapterWeights["${courseId}"] must be an object mapping chapter IDs to numbers.`);
          continue;
        }
        const courseWeights: Record<string, number> = {};
        for (const [chapterId, weight] of Object.entries(weights)) {
          if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) {
            errors.push(`term.chapterWeights["${courseId}"]["${chapterId}"] must be a finite number >= 0.`);
          } else {
            courseWeights[chapterId] = weight;
          }
        }
        chapterWeights[courseId] = courseWeights;
      }
      out.chapterWeights = chapterWeights;
    }
  }
  if (term.personalSchedule !== undefined) {
    const ps = validatePersonalSchedule(term.personalSchedule, errors);
    if (ps) out.personalSchedule = ps;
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

export const PASTED_REQUEST = en.web.pastedRequest;

/** The raw validator detail is kept for copying, not shown to the student. */
export function importDiagnosticMessage({ errors, issue }: ImportDiagnostics, t: TranslationDict): string | undefined {
  if (errors.includes(PASTED_REQUEST)) return t.web.pastedRequest;
  return issue && t.importView.issues[issue];
}

const requestStarts = [
  ...[en, fr].flatMap(({ importView }) => [importView.promptSchedule, importView.promptSkeleton, importView.promptChapter, importView.errPromptPrefix]
    .map((prompt) => prompt.split('\n', 1)[0])),
  'Help me prepare my courses in Tiwi,',
  'Tu m’aides à préparer mes cours dans Tiwi,',
  'Mark my answer to this exercise.',
  'Corrige ma réponse à cet exercice.',
  'Tiwi cannot read your answer. Fix this',
  'Tiwi ne peut pas lire ta réponse. Corrige ceci',
  'Here is a chapter of my course.',
  'Voici un chapitre de mon cours.',
  '# Personalized Exam Synthesis Pack — ',
];

const matchesText = (value: unknown, pattern: RegExp) => typeof value === 'string' && pattern.test(value.trim());
const someObject = (value: unknown, matches: (obj: Record<string, unknown>) => boolean) =>
  Array.isArray(value) && value.some((obj) => isPlainObject(obj) && matches(obj));

function hasExampleChapter(chapter: Record<string, unknown>): boolean {
  return matchesText(chapter.id, /^\{targetId\}$/)
    || matchesText(chapter.summary, /^(Concise 1-2 sentence summary\.|Résumé concis en 1 à 2 phrases\.)$/i)
    || someObject(chapter.sections, (section) => matchesText(section.title, /^(Section Title|Titre de la section)$/i)
      || matchesText(section.markdown, /^(Complete study text with \*\*bold\*\*|Texte d’étude complet avec \*\*gras\*\*)/i))
    || someObject(chapter.glossary, (term) => matchesText(term.def, /^(Precise definition|Définition précise)\.$/i))
    || someObject(chapter.flashcards, (card) => matchesText(card.a, /^(Crisp answer|Réponse claire)\.$/i))
    || someObject(chapter.quiz, (question) => matchesText(question.explain, /^(Why A is correct, and why B\/C\/D fail|Pourquoi A est juste, et pourquoi B\/C\/D sont faux|Exact justification|Justification exacte|Key points graded|Points attendus à la correction)\.$/i))
    || someObject(chapter.exercises, (exercise) => matchesText(exercise.solution, /^(Complete step-by-step derivation with units|Résolution complète étape par étape avec unités)\.$/i));
}

function hasExampleValues(data: unknown): boolean {
  if (!isPlainObject(data)) return false;
  if (data.kind === 'chapter-bundle') {
    return matchesText(data.courseId, /^\{courseId\}$/) || (isPlainObject(data.chapter) && hasExampleChapter(data.chapter));
  }
  if (data.kind === 'schedule-bundle' && isPlainObject(data.personalSchedule)) {
    return someObject(data.personalSchedule.busyEvents, (event) => event.day === 1 && (
      (event.campus === 'ULB Solbosch' && event.start === '09:00' && event.end === '11:00' && matchesText(event.title, /^ALGO301 (Lecture|Cours)$/i))
      || (event.campus === 'ULB Erasme' && event.start === '14:00' && event.end === '16:00' && matchesText(event.title, /^BIO201 (Lab|Labo)$/i))
    ));
  }
  if ('score' in data && matchesText(data.feedback, /^(?:\.\.\.|…)$/)) return true;
  return someObject(data.courses, (course) => matchesText(course.title, /^(Course (Name|Title)|Nom du cours|Titre du cours)$/i)
    || someObject(course.plannedChapters, (chapter) => matchesText(chapter.title, /^(Chapter Title|Titre du chapitre|Lecture 0 Title|Titre cours 0)$/i)
      || matchesText(chapter.description, /^(One sentence about it|Une phrase sur le contenu|Short summary|Court résumé)$/i))
    || someObject(course.chapters, hasExampleChapter));
}

/** Read the assistant's JSON, not Tiwi's request or its filled-in example. */
export function parseAssistantJson(raw: string): unknown {
  const trimmed = raw.trimStart();
  if (requestStarts.some((start) => trimmed.startsWith(start))) throw new Error(PASTED_REQUEST);
  const extracted = extractJsonPayload(trimmed);
  // An unfilled chapter template's unquoted chapter number isn't JSON yet.
  if (/"num"\s*:\s*\{targetNum\}/.test(extracted)) throw new Error(PASTED_REQUEST);
  const parsed: unknown = JSON.parse(extracted);
  if (hasExampleValues(parsed)) throw new Error(PASTED_REQUEST);
  return parsed;
}

export interface ImportOptions {
  /** Workspaces and full backups may have no courses; standalone course imports may not. */
  allowEmptyCourses?: boolean;
}

export function validateImportJson(rawText: string, options: ImportOptions = {}): ValidationResult {
  return validateBundle(rawText, options);
}

/** Pasted or imported answers must not import Tiwi's examples; saved workspaces need only schema validation. */
export function validateAssistantImport(rawText: string, options: ImportOptions = {}): ValidationResult {
  return validateBundle(rawText, options, parseAssistantJson);
}

function validateBundle(rawText: string, options: ImportOptions, parse?: (raw: string) => unknown): ValidationResult {
  let parsed: unknown;
  try {
    parsed = parse ? parse(rawText) : JSON.parse(extractJsonPayload(rawText));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'parse error';
    if (message === PASTED_REQUEST) return { ok: false, errors: [message] };
    return { ok: false, issue: 'syntax', errors: [`Invalid JSON syntax: ${message}`] };
  }

  if (hasUnsafeKeys(parsed)) {
    return { ok: false, issue: 'format', errors: ['Payload contains forbidden keys (__proto__, constructor, or prototype).'] };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, issue: 'format', errors: ['Root JSON value must be an object.'] };
  }

  const errors: string[] = [];

  if (parsed.kind === 'schedule-bundle') {
    const ps = validatePersonalSchedule(parsed.personalSchedule, errors);
    if (errors.length || !ps) return { ok: false, issue: 'format', errors };
    return {
      ok: true,
      bundle: {
        kind: 'schedule-bundle',
        personalSchedule: ps,
      },
    };
  }

  if (parsed.kind === 'chapter-bundle') {
    const courseId = typeof parsed.courseId === 'string' ? parsed.courseId.trim() : '';
    if (!courseId || !/^[a-z0-9-]+$/.test(courseId)) {
      errors.push('chapter-bundle requires a valid lowercase "courseId".');
    } else {
      validateChapter(parsed.chapter, courseId, errors);
    }
    if (errors.length) return { ok: false, issue: 'format', errors };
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
    if (!Array.isArray(parsed.courses) || (parsed.courses.length === 0 && !options.allowEmptyCourses)) {
      errors.push('term-bundle requires a non-empty "courses" array.');
      return { ok: false, issue: 'emptyCourses', errors };
    }
    assertUnique(parsed.courses, 'courses', errors);
    for (const c of parsed.courses) validateCourse(c, errors);
    if (errors.length) return { ok: false, issue: 'format', errors };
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
    issue: 'format',
    errors: ['Expected kind "term-bundle", "chapter-bundle", or "schedule-bundle".'],
  };
}
