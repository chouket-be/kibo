import { TERM_CONFIG as BUILTIN_TERM } from '../term.config';
import type { Chapter, CourseMeta, ExamInfo, PlannedChapter } from '../types/course';
import { known } from '../utils/examTime';
import { splitLesson } from '../utils/lessonText';
import { addDays, isTbaExamDate, type ScheduleLang } from '../utils/scheduleEngine';
import { fingerprint, type Catalog } from './catalog';

/** What the course form shows. Empty text means "not known yet". */
export interface CourseDraft {
  code: string;
  title: string;
  /** `YYYY-MM-DD` */
  date: string;
  /** `HH:MM` */
  time: string;
  professor: string;
  room: string;
  format: ExamInfo['format'];
  /** `id` is missing for a chapter added in the form. */
  chapters: { id?: string; title: string }[];
}

const COLORS = [1, 2, 3, 4, 5, 6];
const CODE_LENGTH = 24;
const TBA = 'TBA';

/** A long name keeps whole words, and always the first one. */
const shortName = (title: string) => {
  const name = title.trim();
  return name.length <= CODE_LENGTH ? name : `${/^(?:.{0,23}[^\s](?=\s)|\S+)/.exec(name)![0]}${/\s/.test(name) ? '…' : ''}`;
};

/** Tags need a code: the name stands in when the student gives none. */
const codeFor = (code: string, title: string) => code.trim() || shortName(title);

/** Names were cut at 24 characters, mid-word: a code saved that way is still not one the student typed. */
const isNameCode = (code: string, title: string) =>
  code === shortName(title) || code === title.trim().slice(0, CODE_LENGTH).trim();

const examDate = (exam: ExamInfo) => (isTbaExamDate(exam.dateIso) ? '' : exam.dateIso.trim().slice(0, 10));
const clocks = (exam: ExamInfo): string[] =>
  exam.examDay
    ? [exam.examDay.timeStart, exam.examDay.timeEnd]
    : (exam.timeLabel?.match(/\b\d{1,2}:\d{2}\b/g) ?? []).map((x) => x.padStart(5, '0'));
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export function draftOf(course: CourseMeta): CourseDraft {
  return {
    code: isNameCode(course.code, course.title) ? '' : course.code,
    title: course.title,
    date: examDate(course.exam),
    time: clocks(course.exam)[0] ?? '',
    professor: known(course.professor),
    room: known(course.exam.room),
    format: course.exam.format,
    chapters: course.plannedChapters.map(({ id, title }) => ({ id, title })),
  };
}

/** Chapters with content cannot be dropped from the form: the smallest number that keeps them all. */
export function minChapters(course: CourseMeta): number {
  const written = new Set(course.chapters.map((ch) => ch.id));
  return Math.max(1, course.plannedChapters.reduce((min, p, i) => (written.has(p.id) ? i + 1 : min), 0));
}

/** New date and time, keeping the length of an exam that had one. */
function moveExam(exam: ExamInfo, date: string, time: string, lang: ScheduleLang): ExamInfo {
  const { examDay, ...rest } = exam;
  if (!date) return { ...rest, dateIso: TBA, dateLabel: TBA, timeLabel: TBA };
  const [start, end] = clocks(exam);
  const last = time && start && end ? minutes(time) + minutes(end) - minutes(start) : 0;
  const newEnd = last > minutes(time || '00:00') && last < 24 * 60 ? clock(last) : '';
  return {
    ...rest,
    dateIso: `${date}T${time || '00:00'}:00`,
    dateLabel: new Intl.DateTimeFormat(lang === 'fr' ? 'fr-BE' : 'en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`)),
    timeLabel: !time ? TBA : newEnd ? `${time} – ${newEnd}` : time,
    ...(examDay && newEnd ? { examDay: { ...examDay, timeStart: time, timeEnd: newEnd } } : {}),
  };
}

const byExam = (courses: CourseMeta[]) =>
  [...courses].sort((a, b) => (examDate(a.exam) || '9999').localeCompare(examDate(b.exam) || '9999'));

function newChapters(titles: string[], existing: PlannedChapter[]): PlannedChapter[] {
  const ids = new Set(existing.map((p) => p.id));
  let num = existing.reduce((max, p) => Math.max(max, p.num), 0);
  return titles.map((title) => {
    do num++;
    while (ids.has(`ch${String(num).padStart(2, '0')}`));
    return { id: `ch${String(num).padStart(2, '0')}`, num, title: title.trim(), sourceLabel: '', description: '', selfStudy: true };
  });
}

function newId(base: string, courses: CourseMeta[]): string {
  const slug =
    base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, CODE_LENGTH).replace(/^-+|-+$/g, '') ||
    'course';
  let id = slug;
  for (let n = 2; courses.some((c) => c.id === id); n++) id = `${slug}-${n}`;
  return id;
}

/** The sample is not the student's: their first course opens a session of their own, with its own progress. */
function ownSession(today: string, date: string, lang: ScheduleLang): Catalog {
  const end = [addDays(today, 27), date].sort()[1];
  const name = lang === 'fr' ? 'Ma session' : 'My session';
  return {
    term: {
      ...BUILTIN_TERM, sessionTitle: name, sessionSubtitle: name, termBadge: name, storageKey: `tiwi:session-${today}:v1`,
      period: { ...BUILTIN_TERM.period, start: today, end },
    },
    courses: [],
    isCustom: true,
  };
}

const withEnd = (catalog: Catalog, end: string | undefined): Catalog =>
  end && end > catalog.term.period.end
    ? { ...catalog, term: { ...catalog.term, period: { ...catalog.term.period, end } } }
    : catalog;

/** `keepProgress`: courses of the desktop engine are on screen, and their progress stays under the current key. */
export function addCourse(
  current: Catalog, draft: CourseDraft, today: string, lang: ScheduleLang, periodEnd?: string, keepProgress = false
): Catalog {
  let own = current;
  if (!current.isCustom) {
    own = ownSession(today, draft.date, lang);
    if (keepProgress) own.term.storageKey = current.term.storageKey;
  }
  const desk = withEnd(own, periodEnd);
  const uses = (n: number) => desk.courses.filter((c) => c.colorVar === `var(--course-${n})`).length;
  const color = COLORS.reduce((best, n) => (uses(n) < uses(best) ? n : best));
  const title = draft.title.trim();
  const course: CourseMeta = {
    id: newId(draft.code.trim() || title, desk.courses),
    code: codeFor(draft.code, title),
    title,
    shortTitle: '',
    professor: draft.professor.trim() || TBA,
    colorVar: `var(--course-${color})`,
    softColorVar: `var(--course-${color}-soft)`,
    exam: moveExam(
      { dateIso: TBA, dateLabel: TBA, timeLabel: TBA, durationLabel: TBA, format: draft.format, room: draft.room.trim() || TBA, conditions: '', weightSummary: TBA },
      draft.date, draft.time, lang
    ),
    professorAdviceMarkdown: '',
    plannedChapters: newChapters(draft.chapters.map((c) => c.title), []),
    chapters: [],
  };
  return { ...desk, courses: byExam([...desk.courses, course]) };
}

/**
 * Applies only what the student changed between `before` and `after`: an agent may have worked on the course
 * while the form was open. Returns null when the course no longer exists.
 */
export function updateCourse(
  current: Catalog, id: string, before: CourseDraft, after: CourseDraft, lang: ScheduleLang, periodEnd?: string
): Catalog | null {
  const course = current.courses.find((c) => c.id === id);
  if (!course) return null;
  const title = after.title.trim() !== before.title ? after.title.trim() : course.title;
  const derived = !before.code && (title !== course.title || isNameCode(course.code, course.title));
  const code = after.code.trim() !== before.code || derived ? codeFor(after.code, title) : course.code;
  const shortTitle = course.shortTitle === course.code ? code : title !== course.title ? '' : course.shortTitle;

  let exam = course.exam;
  if (after.date !== before.date || after.time !== before.time) exam = moveExam(exam, after.date, after.time, lang);
  if (after.room.trim() !== before.room) exam = { ...exam, room: after.room.trim() || TBA };
  if (after.format !== before.format) exam = { ...exam, format: after.format };

  const written = new Set(course.chapters.map((ch) => ch.id));
  const opened = new Map(before.chapters.map((c) => [c.id, c.title]));
  const kept = new Map(after.chapters.filter((c) => c.id).map((c) => [c.id, c.title.trim()]));
  const renamed = (p: { id: string; title: string }) => {
    const name = kept.get(p.id);
    return name && name !== opened.get(p.id) ? name : p.title;
  };
  const planned = course.plannedChapters
    .filter((p) => kept.has(p.id) || !opened.has(p.id) || written.has(p.id))
    .map((p) => ({ ...p, title: renamed(p) }));

  const next: CourseMeta = {
    ...course, title, code, shortTitle, exam,
    professor: after.professor.trim() !== before.professor ? after.professor.trim() || TBA : course.professor,
    plannedChapters: [...planned, ...newChapters(after.chapters.filter((c) => !c.id).map((c) => c.title), planned)],
    chapters: course.chapters.map((ch) => ({ ...ch, title: renamed(ch) })),
  };
  return withEnd({ ...current, courses: byExam(current.courses.map((c) => (c.id === id ? next : c))) }, periodEnd);
}

/** The fields of the hand-writing form, as typed. */
export interface OwnDraft {
  lesson: string;
  cards: string;
  questions: string;
  exercises: string;
  glossary: string;
}

export function ownContent(chapter: Chapter | undefined): OwnDraft {
  return {
    lesson: (chapter?.sections ?? []).map((s) => (s.heading ? `## ${s.title}\n\n${s.markdown}` : s.markdown)).join('\n\n'),
    cards: written((chapter?.flashcards ?? []).map((c) => [c.q, c.a])),
    questions: written((chapter?.quiz ?? []).map((q) => [q.q, String(q.answer)])),
    exercises: written((chapter?.exercises ?? []).map((x) => [x.statement, x.solution])),
    glossary: written((chapter?.glossary ?? []).map((g) => [g.term, g.def])),
  };
}

type Pairs = [string, string][];

/** A part that begins with a block of several lines. */
const BLOCK = /^```.*\n/;

/** As typed in the form. A question that begins with a block needs a blank line, or it would join the item above. */
const written = (items: Pairs) =>
  items.map(([q, a]) => `${BLOCK.test(q) ? '\n' : ''}${q} ::${BLOCK.test(a) ? '\n' : ' '}${a}`).join('\n').trimStart();

/** What separates the two parts. Spaces around `::` keep code such as std::vector whole. */
const PAIR_CUT = /\t|(?: |^)::(?:\s|$)/;
/** Opens a block of code: ``` first on its line or right after the separator, and not closed there. */
const OPENS = /^\s*```[^`]*$/;

/**
 * One item per line, `question :: answer`, or two columns pasted from a spreadsheet; lines of a ``` block stay in their
 * item. `lines`: where each pair starts. `twice`: the bad line repeats one. `open`: its block is never closed.
 * `joined`: the line has a separator and belongs to an item that has one already.
 */
export function parsePairs(
  text: string
): { pairs: Pairs; lines?: number[]; badLine?: number; twice?: boolean; open?: boolean; joined?: boolean } {
  const items: { line: number; text: string; cut?: [number, number]; code?: boolean }[] = [];
  let open = false;
  let blank = false;
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    const inside = open;
    // Where the separator may be: anywhere, or after the end of a block
    let from = 0;
    if (inside) {
      const end = /^\s*```(?![`\w])/.exec(line);
      if (!end) {
        // A second opening: the first block was never closed
        if (/^\s*```\w/.test(line)) break;
        items[items.length - 1].text += `\n${line}`;
        continue;
      }
      open = false;
      from = end[0].length;
    } else if (!line.trim()) {
      blank = true;
      continue;
    }
    const last = items[items.length - 1];
    const fence = !inside && OPENS.test(line);
    // A block right under an item, or under one still without an answer, is part of it; so is what follows its code
    const answered = !!last?.cut && !!last.text.slice(last.cut[1]).trim();
    if (inside || (last && (fence ? !blank || !answered : last.code && !last.cut))) last.text += `\n${line}`;
    else items.push({ line: i + 1, text: line });
    blank = false;
    const item = items[items.length - 1];
    const rest = line.slice(from);
    const cut = fence ? null : PAIR_CUT.exec(rest);
    // What follows would be lost inside the answer above
    if (cut && item.cut && item.line !== i + 1) return { pairs: [], badLine: i + 1, joined: true };
    if (cut) {
      const at = item.text.length - rest.length + cut.index;
      item.cut = [at, at + cut[0].length];
    }
    open = OPENS.test(cut ? rest.slice(cut.index + cut[0].length) : inside ? '' : line);
    if (open) item.code = true;
  }
  if (open) return { pairs: [], badLine: items[items.length - 1].line, open: true };

  const pairs = new Map<string, string>();
  const lines: number[] = [];
  for (const { line, text: item, cut } of items) {
    const q = cut ? item.slice(0, cut[0]).trim() : '';
    const a = cut ? item.slice(cut[1]).trim() : '';
    if (!q || !a) return { pairs: [], badLine: line };
    // One would silently take the other's place
    if (pairs.has(q)) return { pairs: [], badLine: line, twice: true };
    pairs.set(q, a);
    lines.push(line);
  }
  return { pairs: [...pairs], lines };
}

/** Minutes to read a lesson written by hand, at 180 words a minute; 0 without one. */
export const readingMinutes = (chapter: Chapter): number =>
  Math.ceil(chapter.sections.reduce((n, s) => n + (s.markdown.match(/\S+/g)?.length ?? 0), 0) / 180);

/**
 * Saves what the student typed as a chapter. Item ids follow the question, so that progress survives a
 * reorder or a corrected answer. Returns null for a chapter that is gone or was not written by hand.
 */
export function writeOwnChapter(
  current: Catalog,
  courseId: string,
  chapterId: string,
  text: {
    lessonTitle: string;
    explain: string;
    /** `{n}` is the number of the exercise. */
    exerciseTitle: string;
    lesson: string;
    cards: Pairs;
    questions: Pairs;
    exercises: Pairs;
    glossary: Pairs;
  }
): Catalog | null {
  const course = current.courses.find((c) => c.id === courseId);
  const planned = course?.plannedChapters.find((p) => p.id === chapterId);
  const before = course?.chapters.find((c) => c.id === chapterId);
  if (!course || !planned || (before && !before.handWritten)) return null;

  // A section keeps the id it had under the same heading, wherever it moved: what was read and highlighted follows.
  const old = new Map<string, string[]>();
  for (const s of before?.sections ?? []) {
    const heading = s.heading ? s.title : '';
    old.set(heading, [...(old.get(heading) ?? []), s.id]);
  }
  const split = splitLesson(text.lesson.trim());
  const kept = split.map((s) => old.get(s.title ?? '')?.shift());
  const ids = new Set<string>();
  const sections = split.map(({ title, markdown }, i) => {
    // The first one, renamed, is still the one it was
    const base = kept[i] ?? (!i && !kept.includes('own') ? 'own' : `own-s-${fingerprint(title ?? '')}`);
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    return title ? { id, title, markdown, heading: true as const } : { id, title: text.lessonTitle, markdown };
  });
  const chapter: Chapter = {
    id: chapterId, courseId, num: planned.num, title: planned.title, sources: [], summary: planned.description,
    estimatedMinutes: 90, handWritten: true,
    sections,
    glossary: text.glossary.map(([term, def]) => ({ id: `own-g-${fingerprint(term)}`, term, def })),
    flashcards: text.cards.map(([q, a]) => ({ id: `own-c-${fingerprint(q)}`, q, a })),
    quiz: text.questions.map(([q, answer]) => ({ id: `own-q-${fingerprint(q)}`, type: 'short', q, answer, explain: text.explain })),
    exercises: text.exercises.map(([statement, solution], i) => ({
      id: `own-x-${fingerprint(statement)}`, title: text.exerciseTitle.replace('{n}', String(i + 1)), source: text.explain,
      difficulty: 'medium', statement, hints: [], solution,
    })),
  };
  const empty = !sections.length && ![chapter.flashcards, chapter.quiz, chapter.exercises, chapter.glossary].some((items) => items.length);
  const next: CourseMeta = {
    ...course,
    // Emptied again, the chapter stays in the schedule
    plannedChapters: course.plannedChapters.map((p) => (p.id === chapterId ? { ...p, selfStudy: true } : p)),
    chapters: [...course.chapters.filter((c) => c.id !== chapterId), ...(empty ? [] : [chapter])].sort((a, b) => a.num - b.num),
  };
  return { ...current, courses: current.courses.map((c) => (c === course ? next : c)) };
}

/**
 * The same, for a chapter of a course of the desktop engine: only what was typed is saved, under the same ids,
 * where the engine never writes. `course` and `term` are those on screen.
 */
export function writeEngineChapter(
  current: Catalog,
  term: Catalog['term'],
  course: CourseMeta,
  chapterId: string,
  text: Parameters<typeof writeOwnChapter>[3]
): Catalog | null {
  const planned = course.plannedChapters.find((p) => p.id === chapterId);
  // Nothing of the sample goes with it, and the progress stays under its key
  const desk = current.isCustom ? current : { term: { ...term, storageKey: current.term.storageKey }, courses: [], isCustom: true };
  const mine = desk.courses.find((c) => c.id === course.id);
  if (!planned || (mine && !mine.ofEngine)) return null;
  const typed: CourseMeta = mine ?? {
    ...course, ofEngine: true, professorAdviceMarkdown: '', formulaSheetMarkdown: undefined, plannedChapters: [], chapters: [],
  };
  const plannedChapters = typed.plannedChapters.some((p) => p.id === chapterId)
    ? typed.plannedChapters
    : [...typed.plannedChapters, planned].sort((a, b) => a.num - b.num);
  const courses = [...desk.courses.filter((c) => c !== mine), { ...typed, plannedChapters }];
  return writeOwnChapter({ ...desk, courses }, course.id, chapterId, text);
}

export function removeCourse(current: Catalog, id: string): Catalog | null {
  return current.courses.some((c) => c.id === id) ? { ...current, courses: current.courses.filter((c) => c.id !== id) } : null;
}

/** The progress key never changes: every answer would seem lost. */
export function updateSession(current: Catalog, session: { name: string; start: string; end: string }): Catalog {
  const name = session.name.trim();
  const { term } = current;
  return {
    ...current,
    term: {
      ...term,
      ...(name !== term.sessionTitle ? { sessionTitle: name, termBadge: name.split('·').pop()!.trim() || name } : {}),
      period: { ...term.period, start: session.start, end: session.end },
    },
  };
}

const sameName = (a: string, b: string) => a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0;

/**
 * Adds the courses of the assistant's answer to the setup. The term is the student's own answers, never touched.
 * A course already there, by id or by name, keeps its id and what the student typed.
 * Chapters without content are studied from the student's notes until it comes.
 */
export function applySetupAnswer(current: Catalog, answer: CourseMeta[]): Catalog {
  const byNum = <T extends { num: number }>(list: T[]) => [...list].sort((a, b) => a.num - b.num);
  let courses = current.courses;
  for (const course of answer) {
    const before = courses.find((c) => c.id === course.id) ?? courses.find((c) => sameName(c.title, course.title));
    const id = before?.id ?? course.id;
    const planned = course.plannedChapters.map((p) => ({ ...p, selfStudy: true }));
    const chapters = course.chapters.map((ch) => ({ ...ch, courseId: id }));
    const left = <T extends { id: string }>(old: T[] | undefined, now: T[]) => (old ?? []).filter((x) => !now.some((y) => y.id === x.id));
    const color = COLORS[courses.length % COLORS.length];
    const next: CourseMeta = {
      ...before,
      ...course,
      id,
      ...(before
        ? {
            code: before.code,
            title: before.title,
            professor: known(before.professor) ? before.professor : course.professor,
            exam: examDate(before.exam) ? before.exam : course.exam,
            professorAdviceMarkdown: before.professorAdviceMarkdown || course.professorAdviceMarkdown,
          }
        : {}),
      colorVar: before?.colorVar ?? `var(--course-${color})`,
      softColorVar: before?.softColorVar ?? `var(--course-${color}-soft)`,
      plannedChapters: byNum([...planned, ...left(before?.plannedChapters, planned)]),
      chapters: byNum([...chapters, ...left(before?.chapters, chapters)]),
    };
    courses = before ? courses.map((c) => (c === before ? next : c)) : [...courses, next];
  }
  return { ...current, courses: byExam(courses), isCustom: true };
}

/** Without an assistant's answer, a course needs chapters to be planned: numbered ones, renamed later. */
export function fillEmptyCourses(current: Catalog, name: (n: number) => string): Catalog {
  return {
    ...current,
    courses: current.courses.map((c) =>
      c.plannedChapters.length ? c : { ...c, plannedChapters: newChapters(Array.from({ length: 8 }, (_, i) => name(i + 1)), []) }
    ),
  };
}
