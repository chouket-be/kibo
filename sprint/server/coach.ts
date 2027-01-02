import { type Fix, fixStamp, forgotten } from './knowledge';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COURSES, getChapter, getCourse } from '../src/data';
import type { Chapter, CourseId, CourseMeta } from '../src/types/course';
import { type AskFile, CoachError, type Runner } from './agents/types';
import { styleNoteOf } from './style';
import { profileFor, type Sent } from './learner';
import * as P from './prompts';
import { checkSheet } from './sheet';
import type { Store } from './store';

export interface Ref { courseId: CourseId; chapterId: string }
export interface Context { level?: number; daysLeft?: number; difficulty?: 'easy' | 'normal' | 'hard' }

/** Mastery of the chapter under which a question is guided, and from which it is harder: a hard course has a longer learning curve. */
const CURVE = { easy: [25, 65], normal: [40, 75], hard: [55, 85] };

/** Stands in for the exercise setting while it is on « auto ». */
function byMastery({ level = 0, difficulty = 'normal' }: Context): string {
  const [guided, harder] = CURVE[difficulty] ?? CURVE.normal;
  if (level < guided) return 'The student does not master this chapter yet: guide the question, step by step.';
  return level >= harder ? 'The student masters this chapter well: ask a harder question than usual.' : '';
}

/** What stays on the server until the answer is submitted. */
interface Exercise extends Ref {
  id: string;
  kind: P.Kind;
  question: string;
  points: number;
  criteria: { text: string; points: number }[];
  modelAnswer: string;
  hints: string[];
  helped: boolean;
  served: boolean;
  mock?: string;
  answer?: string;
  /** Written from a version of the course that has since been corrected. */
  outdated?: boolean;
  /** What the chapter said when this was written. */
  from?: string;
  /** An exercise of a course of the student's own: the sections its mark may point to. */
  sections?: Chapter['sections'];
}
/** A chapter the engine does not hold, as the window sent it. */
export interface Given { course: CourseMeta; chapter: Chapter }
export interface PublicExercise extends Ref { id: string; kind: P.Kind; question: string; points: number; hints: string[] }
export interface Mark {
  id: string;
  score: number; // 0..1
  got: number;
  points: number;
  help: boolean;
  mistake: string;
  feedback: string;
  sectionId: string;
  criteria: { text: string; points: number; got: number; comment: string }[];
  modelAnswer: string;
}

interface Exo { question: string; criteria: { text: string; points: number }[]; modelAnswer: string; finalValues: number[] }
interface Grade { awarded: { points: number; comment: string }[]; mistake: string; feedback: string; sectionId: string }

export const valuesMatch = (a: number[], b: number[]): boolean =>
  a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= Math.max(Math.abs(v) * 0.02, 1e-6));

const pub = (e: Exercise): PublicExercise => ({
  courseId: e.courseId, chapterId: e.chapterId, id: e.id, kind: e.kind, question: e.question, points: e.points, hints: e.hints,
});

export const stampOf = (ch: Pick<Chapter, 'sections'>) => createHash('sha1').update(ch.sections.map((s) => `${s.title}\n${s.markdown}`).join('\n')).digest('hex').slice(0, 16);

/** Bumped when the way a summary is asked changes: those already written are written again on request. Exercises keep their own stamp. */
const SUMMARY_VERSION = 'v2';
/** What a summary is written from. The level band of the student, when one is known, follows it. */
export const summaryStamp = (ch: Pick<Chapter, 'sections'>, note: string, fixes?: Fix[]) =>
  [SUMMARY_VERSION, stampOf(ch), note && createHash('sha1').update(note).digest('hex').slice(0, 8), fixStamp(fixes)].join(':');

/** The summary on disk while it still matches `stamp`. Whatever level it was written for: a level that moves does not rewrite it. */
export function keptSummary(file: string, stamp: string): string | undefined {
  const written = existsSync(file) && existsSync(`${file}.from`) ? readFileSync(`${file}.from`, 'utf8') : '';
  return ['', ':weak', ':fragile', ':solid'].some((end) => written === stamp + end) ? readFileSync(file, 'utf8') : undefined;
}

/** `styleNote` says how the student wants a course written; nothing when they asked for nothing. */
export function createCoach(store: Store, run: Runner, summaryDir: string, styleNote: (courseId: CourseId, chapterId: string) => string = (c, ch) => styleNoteOf(store, c, ch), wish: () => string = () => '') {
  const bank = () => store.readJson<Record<string, Exercise>>('exercises.json', {});
  const put = (e: Exercise) => store.writeJson('exercises.json', { ...bank(), [e.id]: e });
  const get = (id: string): Exercise => {
    const e = bank()[id];
    if (!e) throw new CoachError('invalid', 'This exercise no longer exists.');
    return e;
  };
  const chapterOf = (r: Ref, given?: Given): [CourseMeta, Chapter] => {
    const ch = getChapter(r.courseId, r.chapterId);
    if (ch) return [getCourse(r.courseId), ch];
    // Its identifiers name files
    if (given && given.chapter.id === r.chapterId && [r.courseId, r.chapterId].every((id) => /^[\w-]+$/.test(id))) return [given.course, given.chapter];
    throw new CoachError('invalid', 'Unknown chapter.');
  };
  const keyOf = (r: Ref) => `${r.courseId}:${r.chapterId}`;

  const writing = new Map<string, Promise<string>>();
  /** What was last asked for each file: an older writing that ends later does not replace it. */
  const latest = new Map<string, string>();
  /** `force` writes a new summary; `refresh` only updates an existing one; `kept` never writes. */
  async function summary(r: Ref, sent?: Sent, given?: Given, { force = false, refresh = false, kept = false } = {}): Promise<string> {
    const [course, ch] = chapterOf(r, given);
    const note = styleNote(r.courseId, r.chapterId);
    const f = join(summaryDir, `${r.courseId}-${r.chapterId}.md`), stamp = summaryStamp(ch, note, store.fixes()[keyOf(r)]);
    const saved = !force || kept ? keptSummary(f, stamp) : undefined;
    if (kept || saved !== undefined) return saved ?? '';
    if (refresh && !existsSync(f)) return '';
    // Nothing to adapt to before the first work on the chapter
    const profile = sent?.started ? profileFor(store, ch, sent) : undefined;
    const ask = P.summaryAsk(course, ch, profile);
    const system = note ? `${ask.system}\n\n${note}` : ask.system;
    // One writing for one state of the chapter: reopening it meanwhile, with a level that moved, waits for the same one
    const key = `${f}:${stamp}`;
    latest.set(f, key);
    if (!writing.has(key))
      writing.set(
        key,
        (run({ model: P.MODELS.summary, ...ask, system, timeoutMs: 400_000, meter: 'summary' }) as Promise<string>)
          .then((raw) => {
            const text = checkSheet(raw);
            if (latest.get(f) === key) {
              writeFileSync(f, text);
              writeFileSync(`${f}.from`, profile ? `${stamp}:${profile.band}` : stamp);
            }
            return text;
          })
          .finally(() => {
            writing.delete(key);
            if (latest.get(f) === key) latest.delete(f);
          })
      );
    return writing.get(key)!;
  }

  async function write(r: Ref, ctx: Context, mock?: string, forced?: P.Kind): Promise<Exercise> {
    const [course, ch] = chapterOf(r);
    const mine = Object.values(bank()).filter((e) => keyOf(e) === keyOf(r));
    const numeric = ch.exercises.some((x) => /[0-9].*=|calcul|compute/i.test(x.statement));
    const cycle: P.Kind[] = numeric ? ['calculation', 'application', 'choice', 'explanation'] : ['explanation', 'choice', 'application', 'explanation'];
    const kind = forced ?? cycle[mine.length % cycle.length];
    const section = ch.sections[mine.length % ch.sections.length];
    for (let tries = 0; tries < 2; tries++) {
      const x = (await run({
        model: P.MODELS.exercise,
        schema: P.exerciseSchema,
        ...P.exerciseAsk({
          course, ch, kind, section, note: store.asked(keyOf(r)), wish: mock ? '' : wish() || byMastery(ctx), level: ctx.level ?? 0, daysLeft: ctx.daysLeft ?? 10,
          previous: mine.slice(-8).map((e) => e.question.slice(0, 100)),
        }),
      })) as Exo;
      const points = x.criteria?.reduce((a, c) => a + c.points, 0);
      if (!x.question || !points || points <= 0) continue;
      if (x.finalValues?.length) {
        // A second solving that does not see the first one must find the same numbers
        const again = (await run({ model: P.MODELS.solve, schema: P.solveSchema, ...P.solveAsk(x.question) })) as { finalValues: number[] };
        if (!valuesMatch(x.finalValues, again.finalValues)) {
          store.log('discarded', { key: keyOf(r), question: x.question, first: x.finalValues, second: again.finalValues });
          continue;
        }
      }
      const e: Exercise = {
        ...r, id: randomUUID().slice(0, 12), kind, question: x.question, points, criteria: x.criteria, modelAnswer: x.modelAnswer,
        hints: [], helped: false, served: false, mock, from: stampOf(ch),
      };
      put(e);
      return e;
    }
    throw new CoachError('invalid', 'Could not write a reliable exercise. Try again.');
  }

  /** A question is only asked while its chapter says what it said when the question was written. */
  const current = (e: Exercise) => !e.outdated && (e.from === stampOf(chapterOf(e)[1]) || (e.served && !e.from));
  /** The course was corrected: what was written from it before is no longer to be trusted. */
  const retire = (r: Ref) => store.writeJson('exercises.json', Object.fromEntries(Object.entries(bank()).map(([id, e]) => [id, keyOf(e) === keyOf(r) ? { ...e, outdated: true } : e])));

  const preparing = new Map<string, Promise<unknown>>();
  /** Writes one exercise ahead so that the next click does not wait. */
  function prepare(r: Ref, ctx: Context) {
    const key = keyOf(r);
    if (preparing.has(key) || Object.values(bank()).some((e) => keyOf(e) === key && !e.served && !e.mock && current(e))) return;
    preparing.set(key, write(r, ctx).catch((e) => store.log('error', { where: 'prepare', message: String(e) })).finally(() => preparing.delete(key)));
  }

  async function next(r: Ref, ctx: Context): Promise<PublicExercise> {
    await preparing.get(keyOf(r));
    const open = Object.values(bank()).filter((e) => keyOf(e) === keyOf(r) && !e.mock && e.answer === undefined && current(e));
    // An exercise already shown and not answered comes back first
    const e = open.find((x) => x.served) ?? open[0] ?? (await write(r, ctx));
    if (!e.served) {
      e.served = true;
      put(e);
      store.log('question', { id: e.id, key: keyOf(e), question: e.question });
    }
    return pub(e);
  }

  const ownId = (r: Ref, statement: string) => `own-${createHash('sha1').update(`${keyOf(r)}\n${statement}`).digest('hex').slice(0, 12)}`;

  /** An exercise of the course itself, to be marked against its solution like one the assistant wrote. */
  function own(r: Ref, chapter: Chapter, exerciseId: string, helped: boolean): { id: string } {
    const x = chapter.exercises.find((e) => e.id === exerciseId);
    if (!x || chapter.id !== r.chapterId || ![r.courseId, r.chapterId].every((id) => /^[\w-]+$/.test(id))) throw new CoachError('invalid', 'Unknown exercise.');
    const id = ownId(r, x.statement);
    const open = bank()[id];
    // Help asked in the chat before the answer was sent still counts
    if (open && open.answer === undefined) helped ||= open.helped;
    put({
      courseId: r.courseId, chapterId: r.chapterId, id, kind: 'application', question: x.statement, points: 10,
      criteria: [{ text: 'A correct and complete answer, with its reasoning', points: 10 }], modelAnswer: x.solution,
      // `mock` keeps it out of the exercises the assistant proposes
      hints: [], helped, served: true, mock: 'own', sections: chapter.sections,
    });
    return { id };
  }

  async function skip(id: string) {
    const e = get(id);
    e.answer = '';
    put(e);
    store.log('skipped', { id });
  }

  async function hint(id: string): Promise<string> {
    const e = get(id);
    const text = (await run({ model: P.MODELS.hint, ...P.hintAsk(e.question, e.modelAnswer, e.hints) })) as string;
    const fresh = get(id);
    fresh.hints.push(text);
    fresh.helped = true;
    put(fresh);
    store.log('hint', { id, text });
    return text;
  }

  /** Coach messages about an open exercise make it count as helped. */
  function markHelped(id: string) {
    const e = bank()[id];
    if (e && e.answer === undefined && !e.helped) put({ ...e, helped: true });
  }

  async function grade(id: string, answer: string, objection?: string, files?: AskFile[], lang: 'fr' | 'en' = 'en'): Promise<Mark> {
    const e = get(id);
    const ch = e.sections ? ({ sections: e.sections } as Chapter) : chapterOf(e)[1];
    const g = (await run({
      model: objection ? P.MODELS.contest : P.MODELS.grade,
      schema: P.gradeSchema,
      ...(files && { files }),
      ...P.gradeAsk({ ch, question: e.question, criteria: e.criteria, modelAnswer: e.modelAnswer, answer, objection }),
    })) as Grade;
    if (!Array.isArray(g.awarded) || g.awarded.length !== e.criteria.length) {
      throw new CoachError('invalid', lang === 'fr' ? 'La correction est incomplète. Réessaie.' : 'The marking was incomplete. Submit again.');
    }
    const criteria = e.criteria.map((c, i) => ({ ...c, got: Math.min(c.points, Math.max(0, g.awarded[i].points)), comment: g.awarded[i].comment }));
    const got = criteria.reduce((a, c) => a + c.got, 0);
    const mark: Mark = {
      id, got, points: e.points, score: got / e.points, help: e.helped, mistake: g.mistake, feedback: g.feedback,
      sectionId: ch.sections.some((s) => s.id === g.sectionId) ? g.sectionId : '', criteria, modelAnswer: e.modelAnswer,
    };
    put({ ...get(id), answer, served: true });
    store.log(objection ? 'contest' : 'answer', { id, key: keyOf(e), question: e.question, answer, objection, got, points: e.points, help: e.helped, mistake: g.mistake, feedback: g.feedback });
    const event = `Question: ${e.question.slice(0, 300)}\nAnswer: ${answer.slice(0, 600)}\nMark ${got}/${e.points} (${g.mistake}${e.helped ? ', with help' : ''}). ${g.feedback}`;
    void (run({ model: P.MODELS.note, ...P.noteAsk(store.asked(keyOf(e)), event) }) as Promise<string>)
      .then((n) => store.setNote(keyOf(e), n))
      .catch((err) => store.log('error', { where: 'note', message: String(err) }));
    return mark;
  }

  async function chat(o: {
    mode: P.ChatMode; ref?: Ref; message: string; history: { who: 'me' | 'coach'; text: string }[]; exerciseId?: string; screen?: string;
    /** With a course of the student's own: its text. */
    course?: CourseMeta; chapter?: Chapter;
  }): Promise<string> {
    let head = `Courses: ${COURSES.map((c) => `${c.code} on ${c.exam.dateIso.slice(0, 10)}`).join(', ')}.`;
    let context = '';
    let text = '';
    let exerciseId = o.exerciseId;
    if (o.ref) {
      const [course, ch] = chapterOf(o.ref, o.course && o.chapter ? { course: o.course, chapter: o.chapter } : undefined);
      // An exercise of the course itself enters the bank when the assistant is first asked about it
      const x = exerciseId && !bank()[exerciseId] ? ch.exercises.find((e) => e.id === exerciseId) : undefined;
      if (x) {
        const id = ownId(o.ref, x.statement);
        if (!bank()[id] || o.mode === 'hints-only') own(o.ref, ch, x.id, o.mode === 'hints-only');
        exerciseId = id;
      }
      head = P.chapterHead(course, ch);
      // Drawings say nothing as code, and cost a lot of the request
      text = ch.sections.map((s) => `## ${s.title}\n${s.markdown.replace(/<svg[\s\S]*?<\/svg>/g, '')}`).join('\n\n').slice(0, 60_000);
      context = `${P.keyPointsOf(ch)}\n\nWhat the student gets wrong: ${store.asked(keyOf(o.ref)) || 'nothing recorded'}`;
      const others = course.plannedChapters.filter((c) => c.id !== ch.id).map((c) => `${c.num}. ${c.title}`);
      if (others.length) context += `\n\nThe other chapters of the course (titles only): ${others.join(' ; ')}`;
    }
    if (exerciseId) {
      const e = bank()[exerciseId];
      if (e) context += `\n\nExercise on screen: ${e.question}${e.answer !== undefined ? `\nStudent answer: ${e.answer}\nModel answer: ${e.modelAnswer}` : ''}`;
      if (o.mode === 'hints-only') markHelped(exerciseId);
    }
    if (o.screen) context += `\n\nStudent situation: ${o.screen}`;
    // An earlier turn must not bring back what was forgotten since
    const gone = Object.values(store.fixes()).map(forgotten);
    const history = o.history.slice(-8).filter((m) => ![m.text, ...m.text.split(/\n|(?<=[.!?])\s+/)].some((t) => gone.some((g) => g(t)))).map((m) => `${m.who === 'me' ? 'Student' : 'You'}: ${m.text}`).join('\n');
    const reply = (await run({
      model: P.MODELS.chat,
      system: P.chatSystem(o.mode, head, context, text),
      prompt: `${history ? `<history>\n${history}\n</history>\n` : ''}Student: ${o.message}`,
    })) as string;
    store.log('chat', { mode: o.mode, key: o.ref ? keyOf(o.ref) : '', message: o.message, reply });
    return reply;
  }

  /** A mock exam: new questions over several chapters, written two at a time. One writing per course: a screen that comes back is handed the same one. */
  const mocking = new Map<CourseId, { written: number; questions?: Promise<PublicExercise[]> }>();

  function mock(courseId: CourseId, chapterIds: string[], count: number): Promise<PublicExercise[]> {
    const running = mocking.get(courseId);
    if (running) return running.questions!;
    const job: { written: number; questions?: Promise<PublicExercise[]> } = { written: 0 };
    mocking.set(courseId, job);
    return (job.questions = (async () => {
      const id = randomUUID().slice(0, 8);
      const out: Exercise[] = [];
      const jobs = Array.from({ length: count }, (_, i) => chapterIds[i % chapterIds.length]);
      for (let i = 0; i < jobs.length; i += 2) {
        const done = await Promise.allSettled(jobs.slice(i, i + 2).map((chapterId) =>
          write({ courseId, chapterId }, { level: 70 }, id).finally(() => job.written++)));
        for (const d of done) if (d.status === 'fulfilled') out.push(d.value);
      }
      if (!out.length) throw new CoachError('unavailable', 'No question could be written.');
      store.log('mock', { id, courseId, questions: out.length });
      return out.map(pub);
    })().finally(() => mocking.delete(courseId)));
  }

  /** How many questions of the mock exam being written are done; null when none is being written. */
  const mockWritten = (courseId: CourseId) => mocking.get(courseId)?.written ?? null;

  /** An exercise the student doubted: taken out of what is asked, and put back corrected when it could be. */
  function amend(id: string, fixed: Pick<Exercise, 'question' | 'modelAnswer' | 'criteria'> | null) {
    const old = get(id);
    put({ ...old, outdated: true });
    if (fixed) put({ ...old, ...fixed, id: randomUUID().slice(0, 12), points: fixed.criteria.reduce((a, c) => a + c.points, 0), hints: [], helped: false, served: false, answer: undefined, outdated: false });
  }
  const item = (id: string): Exercise | undefined => bank()[id];

  return { retire, summary, next, prepare, skip, hint, own, grade, chat, mock, mockWritten, markHelped, amend, item };
}
export type Coach = ReturnType<typeof createCoach>;
