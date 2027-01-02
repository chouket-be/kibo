import { correct, forgotten, knownLines, withoutFixed } from './knowledge';
import { chmodSync, createWriteStream, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { applyCourses } from '../src/setup-courses';
import type { CourseId } from '../src/types/course';
import type { ExamSetup, OutlineChapter, Settings, WizardStep, PrepareState } from '../src/types/setup';
import { createAudio, type Voice } from './audio';
import { copyWindow, keepWindow, savedSession, syncSession } from './backup';
import { createScanner } from './browser';
import { CalendarReadError, createCalendar, type Fetch, isCalendar, type Read } from './calendar';
import { createCoach, keptSummary, summaryStamp } from './coach';
import { createDiscovery } from './discover';
import { createExtra, pageFiles } from './extra-routes';
import { detectClouds, detectDrive, exportToDrive, listFolders, localFolder } from './drive';
import { createGoogle } from './rclone';
import { createProvider } from './agents';
import { createReport, type Item } from './report';
import type { Provider } from './agents/types';
import { refusal } from '../src/utils/formats';
import { extensionOf } from './extract';
import { MEDIA } from './media';
import { type Ask, CoachError, type Quota, type Runner } from './agents/types';
import { readSent } from './learner';
import { createLibrary, type Library } from './library';
import { BAD_LINK, isPublic } from './links';
import { HOME } from './paths';
import { createPreparer, GENERATOR_VERSION, nearestFirst } from './prepare';
import { body, creditsLeft, hasVoice, narrate, sendAudio, speechToText, textToSpeech } from './services';
import { checks } from './setup';
import { createStore, type Store } from './store';
import { createNotion } from './notion';
import { followed, mirrorDir, mirrorPage } from './notion-pages';
import { styleNoteOf } from './style';
import { createWatcher, RESERVE } from './watch';

const MAX_FILE = 3 * 1024 ** 3;
const HOSTS = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

/** A Drive document draws nothing: a figure leaves its caption, an interactive block leaves nothing, so no answer shows. */
const captions = (markdown: string) =>
  markdown.replace(/^```(?:tiwi|kibo)-(\w+)[^\n]*\n([\s\S]*?)^```[^\n]*$/gm, (_, kind: string, body: string) => {
    if (!['flow', 'timeline', 'curve', 'dots', 'markov'].includes(kind)) return '';
    try {
      const { caption } = JSON.parse(body) as { caption?: unknown };
      return typeof caption === 'string' && caption ? `_Figure : ${caption}_` : '';
    } catch {
      return '';
    }
  });

/** What goes to the Drive for one course: summaries, corrected exercises and weak points. */
export function driveFiles(library: Library, store: Store, summaries: string) {
  const bank = store.readJson<Record<string, { courseId: string; chapterId: string; question: string; modelAnswer: string; answer?: string; outdated?: boolean }>>('exercises.json', {});
  const fixes = store.fixes();
  return library.courses().map((c) => {
    const titles = new Map(c.chapters.map((ch) => [ch.id, `${ch.num}. ${ch.title}`]));
    const files: Record<string, string> = {};
    const text = [...titles].flatMap(([id, title]) => {
      const f = join(summaries, `${c.id}-${id}.md`);
      if (!existsSync(f)) return [];
      const ch = c.chapters.find((x) => x.id === id)!;
      const kept = keptSummary(f, summaryStamp(ch, styleNoteOf(store, c.id, id), fixes[`${c.id}:${id}`]));
      return [`# ${title}\n\n${kept === undefined ? '_Ce résumé n’est plus à jour : ouvre son résumé dans Tiwi pour le mettre à jour._' : captions(kept).replace(/^:::.*$/gm, '')}`];
    });
    if (text.length) files.Résumés = text.join('\n\n');
    const answered = Object.values(bank).filter((e) => e.courseId === c.id && e.answer);
    const done = answered.filter((e) => !e.outdated);
    // Written even when emptied, so that the Drive does not keep a correction that is no longer true
    if (answered.length)
      files['Exercices corrigés'] = done
        .map((e) => `## ${titles.get(e.chapterId) ?? e.chapterId}\n\n${e.question}\n\n**Ma réponse :** ${e.answer}\n\n**Correction :** ${e.modelAnswer}`)
        .join('\n\n---\n\n') || 'Le cours a été corrigé : les anciennes corrections ont été retirées.';
    const weak = [...titles].flatMap(([id, title]) => {
      const note = store.note(`${c.id}:${id}`), mine = fixes[`${c.id}:${id}`] ?? [];
      const text = [...mine.flatMap((f) => (f.now ? [`- ${f.now}`] : [])), withoutFixed(note, mine)].filter(Boolean).join('\n');
      return text ? [`## ${title}\n\n${text}`] : [];
    });
    // Written even when emptied, so that the Drive does not keep what was forgotten
    if (weak.length || [...titles.keys()].some((id) => fixes[`${c.id}:${id}`]?.length)) files['Points faibles'] = weak.join('\n\n') || 'Rien à signaler.';
    files.Examen = `# ${c.title}\n\n${c.exam.dateLabel}, ${c.exam.timeLabel}\n${c.exam.format === 'Oral' ? 'Oral' : 'Écrit'}${c.exam.conditions ? ` — ${c.exam.conditions}` : ''}\n`;
    return { code: c.code, files };
  });
}

export function createApi(data: string, options: { run?: Runner; quota?: () => Promise<Quota | null>; voice?: Voice; onQuit?: () => void; settleMs?: number; fetch?: Fetch } = {}) {
  const store = createStore(data);
  const library = createLibrary(data);
  const summaries = join(data, 'summaries');
  mkdirSync(summaries, { recursive: true });
  mkdirSync(join(data, 'work'), { recursive: true });
  const work = realpathSync(join(data, 'work'));
  // The provider the student chose, built once: it can change at any time from the window
  const providers = new Map<string, Provider>();
  const provider = (id = library.settings().agent ?? 'gemini') => providers.get(id) ?? providers.set(id, createProvider(id, data)).get(id)!;
  /** A recording goes to Gemini when the chosen provider cannot listen. */
  const hears = async () => provider().listens || (await provider('gemini').status()).signedIn;
  const answer: Runner =
    options.run ??
    (async (ask) => {
      const used = ask.files?.some((f) => MEDIA.includes(extensionOf(f.path))) && !provider().listens ? provider('gemini') : provider();
      try {
        return await used.run(ask);
      } catch (e) {
        // A program that was never installed is nobody signed in, not a breakdown
        if (e instanceof CoachError && e.code === 'unavailable' && !(await used.status()).installed) throw new CoachError('signin', 'Aucun assistant n’est connecté.');
        throw e;
      }
    });
  const agentId = () => library.settings().agent ?? 'gemini';
  /** A stand-in for the agents has no account to ask. */
  const readQuota = options.quota ?? (options.run ? async () => null : () => provider().quota());
  /** Read at most once a minute: the bar asks often, and asking starts a program. */
  let seen: { at: number; agent: string; value: Promise<Quota | null> } | null = null;
  const usage = () => {
    if (!seen || seen.agent !== agentId() || Date.now() - seen.at > 60_000) seen = { at: Date.now(), agent: agentId(), value: readQuota().catch(() => null) };
    return seen.value;
  };
  /** shortcut: requests that run together are counted in each other's share; an average over ten evens it out. */
  async function measure(kind: NonNullable<Ask['meter']> | 'question', before: Promise<Quota | null>, count = 1) {
    const [from, to] = [(await before)?.window, (await readQuota().catch(() => null))?.window];
    seen = null;
    // A window that opened again meanwhile says nothing
    if (from != null && to != null && from >= to) store.log('cost', { agent: agentId(), kind, percent: (from - to) / count });
  }
  /** The part of the five-hour window one request of each kind took lately; null before any was measured. */
  function costs() {
    const log = store.file('log.jsonl');
    const lines = (existsSync(log) ? readFileSync(log, 'utf8').split('\n') : [])
      .filter((l) => l.includes('"type":"cost"'))
      .map((l) => JSON.parse(l) as { agent: string; kind: string; percent: number })
      .filter((l) => l.agent === agentId());
    const mean = (kind: string) => {
      const last = lines.filter((l) => l.kind === kind).slice(-10);
      return last.length ? last.reduce((sum, l) => sum + l.percent, 0) / last.length : null;
    };
    return { summary: mean('summary'), chapter: mean('chapter'), question: mean('question') };
  }
  /** Timed, to know where the waiting goes. Neither a title nor a file name is written. */
  const runner: Runner = async (ask) => {
    const started = Date.now();
    const properties = (ask.schema as { properties?: object } | undefined)?.properties ?? {};
    const kind = ask.files?.length ? 'reading' : 'chapters' in properties ? 'plan' : 'sections' in properties ? 'writing' : 'other';
    const note = (result: string) => store.log('request', { agent: agentId(), model: ask.model, kind, pages: ask.files?.[0]?.pages, ms: Date.now() - started, result });
    // Read beside the request, not before it: the student does not wait for the meter
    const before = ask.meter ? readQuota().catch(() => null) : null;
    try {
      const out = await answer(ask);
      note('ok');
      if (before) void measure(ask.meter!, before);
      return out;
    } catch (e) {
      note(e instanceof CoachError ? e.code : 'error');
      throw e;
    }
  };

  /** How long each kind of request takes, from what the log kept. */
  function durations(lines: string[]) {
    const kinds = new Map<string, { ms: number[]; failed: number }>();
    for (const line of lines.filter((l) => l.includes('"type":"request"'))) {
      const { kind, ms, result } = JSON.parse(line) as { kind: string; ms: number; result: string };
      const k = kinds.get(kind) ?? kinds.set(kind, { ms: [], failed: 0 }).get(kind)!;
      k.ms.push(ms);
      if (result !== 'ok') k.failed++;
    }
    return Object.fromEntries([...kinds].map(([kind, k]) => [kind, { count: k.ms.length, failed: k.failed, medianSeconds: Math.round(k.ms.sort((a, b) => a - b)[Math.floor(k.ms.length / 2)] / 1000) }]));
  }
  const reload = () => applyCourses(library.courses(), library.settings());
  reload();
  const WISHES = { easier: 'The student asks for easier questions than usual.', harder: 'The student asks for harder questions than usual.' };
  const coach = createCoach(store, runner, summaries, undefined, () => WISHES[library.settings().difficulty!] ?? '');

  /** What the assistant noted about each chapter, as the student may read and correct it. */
  function knowledge() {
    const log = store.file('log.jsonl');
    const marked = (existsSync(log) ? readFileSync(log, 'utf8').split('\n') : [])
      .filter((l) => l.includes('"type":"answer"'))
      .map((l) => (JSON.parse(l) as { key: string }).key);
    const fixes = store.fixes();
    return {
      courses: library.courses().flatMap((c) => {
        const chapters = c.chapters.flatMap((ch) => {
          const key = `${c.id}:${ch.id}`;
          const lines = knownLines(store.note(key), fixes[key] ?? []);
          return lines.length ? [{ key, title: ch.title, answers: marked.filter((k) => k === key).length, lines }] : [];
        });
        return chapters.length ? [{ title: c.title, chapters }] : [];
      }),
    };
  }
  const notion = createNotion(join(data, 'notion.json'));
  const extra = createExtra(store, runner, notion);
  /** The followed Notion pages, copied again. A page that cannot be read keeps its last copy. */
  const mirror = async (folders: string[]) => {
    const left: string[] = [];
    for (const folder of folders) {
      const id = followed(folder);
      if (!id) continue;
      try {
        await mirrorPage(notion.call, id, mirrorDir(data, id));
      } catch (e) {
        left.push(`${folder.slice(folder.indexOf('/') + 1)} : ${(e as Error).message}`);
      }
    }
    return left;
  };
  const audio = createAudio(store, { run: runner, ...(options.voice ?? { narrate: (text) => narrate(store, text), credits: () => creditsLeft(store) }) });
  const preparer = createPreparer(library, runner, work, (courseId, chapterId, revised) => {
    if (revised) {
      coach.retire({ courseId, chapterId });
      audio.retire({ courseId, chapterId });
    }
    reload();
    void sync();
  }, () => provider().resetTime(), options.run ? undefined : hears);
  const scanner = createScanner(library, runner);
  const report = createReport({ library, run: runner, coach, onChange: reload });
  let unplanned: PrepareState['errors'] = [];
  const clearPlanFailure = (courseId: string) => { unplanned = unplanned.filter((error) => error.courseId !== courseId); };
  const watcher = createWatcher({ library, preparer, quota: async () => (await readQuota())?.window ?? null, before: sync, mirror, onChange: reload, onPlanned: clearPlanFailure });
  const failed = (e: Error) => store.log('error', { where: 'watch', message: e.message });
  const watch = () => void watcher.scan().catch(failed);
  /** Two looks a moment apart: a file still being copied moves between them. */
  const check = () => void watcher.scan().then(() => new Promise((r) => setTimeout(r, options.settleMs ?? 5000))).then(watcher.scan).catch(failed);
  /** The course pages already downloaded from, looked at again with no window. */
  let looking = 0;
  const signedOut = new Map<string, string>();
  async function checkWeb(exams = library.settings().exams, signed = false) {
    const courses = exams.filter((e) => library.map(e.id).length).flatMap((e) => e.links.map((link) => ({ courseId: e.id, link })));
    if (!courses.length) return;
    looking++;
    try {
      const found = await scanner.refresh(courses, signed);
      for (const c of found) {
        if (c.stage === 'signin') signedOut.set(c.courseId, c.link);
        else if (c.stage === 'done') signedOut.delete(c.courseId);
        else store.log('error', { where: 'web', message: c.error });
      }
      if (found.some((c) => c.files.length)) {
        await watcher.arrived(found);
        reload();
      }
    } finally {
      looking--;
    }
  }
  const watching = () => ({
    ...watcher.state(),
    web: {
      checking: looking > 0,
      signedOut: library.settings().exams.flatMap((e) => (signedOut.has(e.id) ? [{ courseId: e.id, course: e.title, link: signedOut.get(e.id)! }] : [])),
    },
  });

  /** One update after the other: the course pages first, so that a chapter is not written twice. */
  let updating: Promise<unknown> = Promise.resolve(), updates = 0;
  /** A rewrite can be put off: it is not started on what is left for studying. */
  async function spare() {
    const left = (await readQuota())?.window ?? null;
    if (left !== null && left < RESERVE) throw new CoachError('limit', 'Ton quota est presque épuisé : réessaie plus tard.');
  }

  /** The sheet of one chapter written again; its questions and what the student did with them stay. */
  async function regenerate(courseId: string, chapterId: string) {
    examOf(courseId);
    if (!library.outline(courseId).chapters.some((c) => c.id === chapterId) || !library.hasChapter(courseId, chapterId)) throw new CoachError('invalid', 'Chapitre inconnu.');
    await spare();
    void preparer.rewrite([`${courseId}/${chapterId}`]);
    return preparing();
  }

  /** One course: all its chapters are written again. Every course: those an older generator wrote. */
  async function update(courseId?: string) {
    const exams = courseId === undefined ? library.settings().exams : [examOf(courseId)];
    const keys = exams.flatMap((e) =>
      library.outline(e.id).chapters.filter((c) => {
        const written = c.include ? library.written(e.id, c.id)?.chapter : undefined;
        return written && (courseId !== undefined || (written.generator ?? 0) < GENERATOR_VERSION);
      }).map((c) => `${e.id}/${c.id}`));
    if (keys.length) await spare();
    updates++;
    updating = updating
      .then(() => checkWeb(exams).catch(failed))
      .then(() => void preparer.rewrite(keys))
      .catch(failed)
      .finally(() => updates--);
    return preparing();
  }
  const discovery = createDiscovery(runner, scanner, work);
  const calendar = createCalendar(library, { fetch: options.fetch });

  /** Gemini is only asked when no event of the calendar says it is an exam. Without it, the calendar is still taken. */
  const received = async (read: Read, titles: string[]) => ({
    page: read.page,
    calendar: calendar.view(),
    exams: read.text && titles.length
      ? await discovery.timetableText(read.text, titles).catch((e) => {
          if (e instanceof CoachError) return [];
          throw e;
        })
      : [],
  });

  const google = createGoogle(data, () => {
    library.saveSettings({ drive: google.mirror });
    reload();
    void sync();
  });

  /** `asked`: the student pressed the button, and is told when the copy could not be made. */
  async function copySession(asked: boolean) {
    const root = library.settings().drive ?? null;
    if (!root || !existsSync(root)) {
      if (asked) throw new CoachError('invalid', 'Le dossier de ta sauvegarde est introuvable. Vérifie qu’il est bien connecté.');
      return;
    }
    const cloud = root === google.mirror;
    try {
      // Nothing is written over a Drive that could not be read first
      if (cloud) await google.pull();
      // A new device only takes a saved session when the student asks for it
      if (library.settings().exams.length) {
        if (syncSession(data, root).received) reload();
      }
      copyWindow(data, root);
      exportToDrive(root, driveFiles(library, store, summaries));
      if (cloud) await google.push();
    } catch (e) {
      store.log('error', { where: 'drive', message: (e as Error).message });
      if (asked) throw new CoachError('unavailable', `La copie n’a pas pu être faite : ${(e as Error).message}`);
    }
  }

  /** One copy at a time. A folder of this computer is copied at once, without waiting for a turn. */
  let copying: Promise<unknown> = Promise.resolve();
  /** The copy not started yet: it takes everything changed until it does, so one is enough. */
  let waiting: { turn: Promise<void>; asked: boolean } | null = null;
  function sync(asked = false): Promise<void> {
    if (library.settings().drive !== google.mirror) return copySession(asked);
    if (waiting && (waiting.asked || !asked)) return asked ? waiting.turn : waiting.turn.catch(() => {});
    const turn = copying.then(() => {
      waiting = null;
      return copySession(asked);
    });
    waiting = { turn, asked };
    copying = turn.catch(() => {});
    return turn;
  }

  /** A few seconds after a change, and every few minutes for what another device did. */
  let later: NodeJS.Timeout | undefined;
  const syncSoon = () => {
    clearTimeout(later);
    later = setTimeout(() => void sync(), 5000);
    later.unref();
  };
  setInterval(() => void sync(), 60_000).unref();

  const examOf = (id: string): ExamSetup => {
    const e = library.settings().exams.find((x) => x.id === id);
    if (!e) throw new CoachError('invalid', 'Cours inconnu.');
    return e;
  };
  const driveRoot = () => {
    const root = library.settings().drive ?? detectDrive();
    if (!root) throw new CoachError('invalid', 'Google Drive n’est pas encore connecté.');
    return root;
  };

  /** Copies the chosen Drive folders into the course, then asks for its chapters. */
  async function outline(courseId: string, redo: boolean) {
    const exam = examOf(courseId);
    const root = exam.folders.some((f) => !isAbsolute(f) && !followed(f)) ? driveRoot() : null;
    const result = await watcher.exclusive(async () => {
      await mirror(exam.folders);
      if (exam.folders.length) watcher.take(exam, root);
      return preparer.outline(exam, redo);
    });
    return { ...result, chapters: result.chapters.map((c) => ({ ...c, state: library.isCurrent(courseId, c) ? 'ready' : 'todo' })) };
  }

  /** From the list of courses to the first chapters, without another question: nearest exam first. */
  let beginning: Promise<void> | null = null;
  function begin(courseId?: string) {
    beginning ??= (async () => {
      for (const exam of [...library.settings().exams].sort(nearestFirst)) {
        if (courseId && exam.id !== courseId) continue;
        clearPlanFailure(exam.id);
        // Cheap when nothing is new: the assistant is only asked about files not yet in a chapter
        if (!(library.sources(exam.id).length || exam.folders.length)) continue;
        try {
          // A spent account is waited for: it would refuse the next courses too
          for (;;) {
            try {
              await outline(exam.id, false);
              break;
            } catch (e) {
              if (!(e instanceof CoachError && e.code === 'limit')) throw e;
              await preparer.pause();
            }
          }
          reload();
          // Written as soon as there is one plan: the student waits for one chapter, not for every course
          preparer.start();
        } catch (e) {
          store.log('error', { where: 'start', message: (e as Error).message });
          unplanned.push({ courseId: exam.id, title: exam.title, message: (e as Error).message });
        }
      }
      if (preparer.missing().length) preparer.start();
    })().finally(() => (beginning = null));
  }
  const preparing = (courses = library.courses(), exams = library.settings().exams): PrepareState => {
    const p = preparer.state();
    const coverage = courses.flatMap((course) => [...new Map(course.chapters.map((chapter) => [chapter.id, {
      courseId: course.id, course: course.title, chapterId: chapter.id, title: chapter.title, coverage: chapter.sourceCoverage,
      outdated: (chapter.generator ?? 0) < GENERATOR_VERSION,
    }])).values()]);
    const known = new Set(exams.map((exam) => exam.id));
    return {
      ...p,
      running: p.running || !!beginning || updates > 0,
      errors: [...unplanned, ...p.errors].filter((error) => !error.courseId || known.has(error.courseId)),
      coverage,
    };
  };

  /** The student asks: what had failed is tried once more, as after signing in again. */
  function restart() {
    if (!beginning && !preparer.state().running) {
      preparer.retry();
      begin();
    }
    return preparing();
  }

  const voiceKey = store.file('elevenlabs.key');
  async function connectVoice(key: string) {
    const res = await fetch('https://api.elevenlabs.io/v1/user', { headers: { 'xi-api-key': key.trim() }, signal: AbortSignal.timeout(15_000) });
    // A key limited to speech may not read the account: only a refused key is rejected
    if (res.status === 401 && !/missing_permissions/.test(await res.text())) throw new CoachError('invalid', 'ElevenLabs refuse cette clé.');
    writeFileSync(voiceKey, key.trim(), { mode: 0o600 });
    chmodSync(voiceKey, 0o600);
  }

  async function diagnostic(): Promise<string> {
    const c = await checks();
    const lines = existsSync(store.file('log.jsonl')) ? readFileSync(store.file('log.jsonl'), 'utf8').split('\n') : [];
    const log = lines.filter((l) => l.includes('"type":"error"')).slice(-15);
    const p = preparer.state();
    return [JSON.stringify({ ...c, drive: !!c.drive, quota: await provider().quota() }), JSON.stringify({ step: library.settings().step, done: p.done, total: p.total, errors: p.errors }), JSON.stringify({ durations: durations(lines) }), ...log]
      .join('\n')
      .replace(/[\w.+-]+@[\w.-]+/g, '<adresse>')
      .replace(/\/(Users|home)\/[^/"\s]+/g, '~');
  }

  const app = () => {
    const settings = library.settings();
    const courses = library.courses();
    return { settings, courses, prepare: preparing(courses, settings.exams), voice: hasVoice(store) };
  };

  type Body = Record<string, any>;
  const routes: Record<string, (b: Body, url: URL) => unknown> = {
    ...extra.routes,
    'GET /api/app': () => app(),
    'GET /api/learner': () => knowledge(),
    'POST /api/learner/correct': (b) => {
      const key = String(b.key);
      if (!/^[\w-]+:[\w-]+$/.test(key) || typeof b.was !== 'string') throw new CoachError('invalid', 'Demande incomplète.');
      const fixes = correct(store.fixes()[key] ?? [], b.was, typeof b.now === 'string' ? b.now : null);
      store.saveFixes(key, fixes);
      // Forgotten lines are deleted from the note itself; corrected ones stay, their correction takes its heading from them
      const note = store.note(key), gone = forgotten(fixes);
      const left = note.split('\n').filter((l) => !gone(l)).join('\n');
      if (left !== note) store.setNote(key, left);
      syncSoon();
      return knowledge();
    },
    'GET /api/status': () => ({ voice: hasVoice(store) }),
    'POST /api/settings': (b) => {
      const patch: Partial<Settings> = {};
      if (b.step) patch.step = b.step as WizardStep;
      if (b.exams) {
        patch.exams = b.exams as ExamSetup[];
        const current = library.settings().exams;
        const had = new Set(current.flatMap((e) => e.folders));
        for (const exam of patch.exams) {
          // A refused link from an older Tiwi must not block editing unrelated fields.
          for (const link of exam.links) {
            if (typeof link !== 'string' || (!isPublic(link) && !current.find((e) => e.id === exam.id)?.links.includes(link))) {
              throw new CoachError('invalid', BAD_LINK);
            }
          }
          for (const f of exam.folders) if (isAbsolute(f) && !had.has(f)) localFolder(f, data);
        }
      }
      if (b.difficulty !== undefined) patch.difficulty = b.difficulty === 'easier' || b.difficulty === 'harder' ? b.difficulty : undefined;
      if (b.webCheck !== undefined) patch.webCheck = b.webCheck !== false;
      if (b.agent) patch.agent = String(b.agent);
      const changed = !!patch.agent && patch.agent !== library.settings().agent;
      if (b.day) patch.day = b.day as Settings['day'];
      if (b.drive !== undefined) patch.drive = b.drive ? detectDrive() : null;
      if (b.drive === false) google.forget();
      // Without Google's app (Linux has none), the student points to a folder kept in sync by other means
      if (b.folder) {
        const folder = resolve(String(b.folder).replace(/^~(?=$|[/\\])/, HOME));
        if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new CoachError('invalid', 'Ce dossier n’existe pas sur cet ordinateur.');
        patch.drive = folder;
      }
      const next = library.saveSettings(patch);
      reload();
      // The limit was the former agent's
      if (changed) preparer.wake();
      return next;
    },
    'GET /api/checks': () => checks(),
    'GET /api/quota': async () => ({ ...((await usage()) ?? { window: null, week: null, missing: false }), agent: agentId(), cost: costs() }),
    'GET /api/setup': async () => ({ id: provider().id, ...provider().state(), ...(await provider().status()) }),
    'POST /api/setup/install': () => (provider().install(), { ok: true }),
    'POST /api/setup/signin': () => (provider().signin(), { ok: true }),
    'POST /api/setup/code': (b) => (provider().code(String(b.code)), { ok: true }),
    'GET /api/drive': () => ({
      detected: detectDrive(), connected: library.settings().drive, os: process.platform, clouds: detectClouds(),
      google: process.platform === 'linux' ? { ...google.state(), connected: library.settings().drive === google.mirror } : null,
    }),
    'POST /api/drive/google': () => (google.connect(), { ok: true }),
    'GET /api/watch': () => watching(),
    'POST /api/update': (b) => update(b.courseId === undefined ? undefined : String(b.courseId)),
    'POST /api/regenerate': (b) => regenerate(String(b.courseId), String(b.chapterId)),
    // The student has signed in again in the window Tiwi opened
    'POST /api/web/signed': () => (void checkWeb(library.settings().exams.filter((e) => signedOut.has(e.id)), true).catch(failed), { ok: true }),
    'POST /api/watch/check': () => (check(), watcher.state()),
    'POST /api/watch/seen': () => (watcher.seen(), { ok: true }),
    'POST /api/google/open': async (b) => {
      const [first] = watcher.googlePending(examOf(String(b.courseId)).id, b.refresh === true);
      if (!first) throw new CoachError('invalid', 'Aucun document à récupérer.');
      await scanner.open([{ courseId: String(b.courseId), link: first.url }]);
      return { ok: true };
    },
    'POST /api/google/fetch': async (b) => {
      const id = examOf(String(b.courseId)).id;
      const result = await watcher.exclusive(async () => {
        const targets = new Map(watcher.googlePending(id, b.refresh === true).map((d) => [d.url, d.mtime]));
        if (!targets.size) throw new CoachError('invalid', 'Aucun document à récupérer.');
        const got = await scanner.fetch(id, [...targets.keys()]);
        let fetched = 0;
        for (const { url, file } of got) {
          const mtime = targets.get(url);
          if (file && mtime !== undefined && watcher.googleFetched(id, url, file.id, mtime)) fetched++;
        }
        return { fetched, missed: targets.size - fetched };
      });
      if (result.fetched) watch();
      return result;
    },
    'GET /api/drive/folders': (_b, url) => ({ folders: listFolders(driveRoot(), url.searchParams.get('path') ?? '') }),
    'GET /api/folders': (_b, url) => {
      const path = url.searchParams.get('path') ?? '';
      const folder = path ? join(HOME, path) : '';
      if (folder) localFolder(folder, data);
      const allowed = (name: string) => {
        try {
          localFolder(join(HOME, path, name), data);
          return true;
        } catch {
          return false;
        }
      };
      return { folder, folders: listFolders(HOME, path).filter(allowed) };
    },
    'POST /api/drive/export': async () => (await sync(true), { ok: true }),
    'GET /api/drive/session': () => {
      const root = library.settings().drive;
      return { session: root ? savedSession(root) : null };
    },
    'POST /api/drive/restore': async () => {
      if (library.settings().drive === google.mirror) await sync(true);
      syncSession(data, driveRoot());
      reload();
      return { ok: true };
    },
    'GET /api/sources': (_b, url) => {
      const id = url.searchParams.get('course') ?? '';
      return { files: library.sources(id), links: library.links(id) };
    },
    'POST /api/sources/remove': (b) => (library.removeSource(String(b.courseId), String(b.id)), { ok: true }),
    'POST /api/scan/open': async (b) => (await scanner.open((b.courses as { courseId: string; link: string }[]).map((c) => ({ courseId: examOf(String(c.courseId)).id, link: String(c.link) }))), scanner.state()),
    'POST /api/scan/start': () => (scanner.scan(), scanner.state()),
    'POST /api/scan/gesture': async (b) => {
      if (!['open', 'done', 'skip'].includes(b.action)) throw new CoachError('invalid', 'Geste inconnu.');
      await scanner.gesture(String(b.site), b.action);
      return scanner.state();
    },
    'POST /api/scan/cancel': async () => (await scanner.close(), { ok: true }),
    'GET /api/scan': () => scanner.state(),
    'POST /api/discover/open': async (b) => (await scanner.open([{ courseId: '', link: String(b.link) }]), { ok: true }),
    'POST /api/discover/start': () => (discovery.start(), discovery.state()),
    'POST /api/discover/dates': (b) => (discovery.dates(((b.links ?? []) as unknown[]).map(String)), discovery.state()),
    'GET /api/discover': () => discovery.state(),
    'GET /api/calendar': () => calendar.view(),
    'POST /api/calendar/link': async (b) => received(await calendar.link(String(b.link)), (b.titles ?? []) as string[]),
    'POST /api/calendar/forget': () => (calendar.forget(), calendar.view()),
    'POST /api/calendar/change': (b) => {
      calendar.answer(String(b.id), !!b.apply);
      reload();
      syncSoon();
      return calendar.view();
    },
    'POST /api/discover/timetable-page': async (b) => discovery.timetablePage((b.titles ?? []) as string[]),
    'POST /api/outline': async (b) => outline(String(b.courseId), !!b.redo),
    'POST /api/outline/save': (b) => {
      const id = examOf(String(b.courseId)).id;
      // Only what the student may change: the order, the titles and the choice
      const chapters = (b.outline.chapters as OutlineChapter[]).map(({ id, title, description, files, include }) => ({ id, title, description, files, include }));
      library.saveOutline(id, { ...library.outline(id), chapters });
      reload();
      return { ok: true };
    },
    'POST /api/start': () => {
      library.saveSettings({ step: 'done' });
      reload();
      return restart();
    },
    'POST /api/prepare': () => restart(),
    'POST /api/prepare/retry': (b) => {
      if (b.failures !== true) preparer.wake();
      else if (!beginning && !preparer.state().running) {
        const courseId = b.courseId === undefined ? undefined : examOf(String(b.courseId)).id;
        preparer.retry(courseId);
        if (unplanned.some((error) => !courseId || error.courseId === courseId)) begin(courseId);
      }
      return preparing();
    },
    'GET /api/prepare': () => preparing(),
    'POST /api/connectors/voice': async (b) => (await connectVoice(String(b.key)), { ok: true }),
    'POST /api/connectors/voice/remove': () => (rmSync(voiceKey, { force: true }), { ok: true }),
    'GET /api/diagnostic': async () => ({ text: await diagnostic() }),
    'POST /api/quit': () => (setTimeout(() => options.onQuit?.(), 200), { ok: true }),

    'GET /api/sync': () => (void sync(), { ok: true, user: 'sprint', data: store.readJson('progress.json', null) }),
    'PUT /api/sync': (b) => {
      if (b.state?.version !== 1) throw new CoachError('invalid', 'Fichier de progression illisible.');
      const kept = store.readJson<{ resetAt?: number } | null>('progress.json', null)?.resetAt ?? 0;
      if ((b.state.resetAt ?? 0) >= kept) store.saveProgress(b.state);
      syncSoon();
      return { ok: true };
    },
    'GET /api/audio': (_b, url) => audio.status({ courseId: url.searchParams.get('courseId') as CourseId, chapterId: url.searchParams.get('chapterId') ?? '' }),
    'POST /api/audio/status': (b) => audio.status(b.ref, readSent(b.learner)),
    'POST /api/audio': (b) => audio.start(b.ref, readSent(b.learner)),
    'POST /api/audio/feedback': (b) => (audio.feedback(String(b.id), b.rating), { ok: true }),
    'POST /api/summary': async (b) => {
      // A course of the student's own comes with its text
      const given = b.course && b.chapter ? { course: b.course, chapter: b.chapter } : undefined;
      if (b.kept === true) return { markdown: await coach.summary(b.ref, undefined, given, { kept: true }) };
      const passive = b.passive === true;
      // Nobody asked: nothing is taken from what is left for studying
      if (passive && ((await usage())?.window ?? 100) < RESERVE) return { markdown: '' };
      const markdown = await coach.summary(b.ref, readSent(b.learner), given, { force: b.force === true, refresh: passive });
      void sync();
      return { markdown };
    },
    'POST /api/report': (b) => report.check({ ...(b as unknown as Item), note: String(b.note ?? '') }),
    'POST /api/report/remove': (b) => (report.remove(b as unknown as Item), { ok: true }),
    'POST /api/exercise/next': (b) => coach.next(b.ref, b.context ?? {}),
    'POST /api/exercise/prepare': (b) => (coach.prepare(b.ref, b.context ?? {}), { ok: true }),
    'POST /api/exercise/skip': async (b) => (await coach.skip(b.id), { ok: true }),
    'POST /api/exercise/hint': async (b) => ({ hint: await coach.hint(b.id) }),
    'POST /api/exercise/own': (b) => coach.own(b.ref, b.chapter, String(b.exercise), !!b.helped),
    'POST /api/exercise/submit': async (b) => {
      const mark = await coach.grade(b.id, String(b.answer), b.objection, pageFiles(store, b.pages), b.lang === 'fr' ? 'fr' : 'en');
      void sync();
      return mark;
    },
    'POST /api/chat': async (b) => ({ reply: await coach.chat(b as Parameters<typeof coach.chat>[0]) }),
    'GET /api/mock': (_b, url) => ({ written: coach.mockWritten((url.searchParams.get('course') ?? '') as CourseId) }),
    'POST /api/mock': async (b) => {
      // A screen that joins a writing already under way measures nothing
      const before = coach.mockWritten(b.courseId) === null ? readQuota().catch(() => null) : null;
      const questions = await coach.mock(b.courseId, b.chapterIds, b.count);
      if (before) void measure('question', before, questions.length);
      return { questions };
    },
  };

  const json = (res: ServerResponse, status: number, value: unknown) =>
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(value));

  async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return next();
    // Only this computer, and never a request sent by another web page
    if (!HOSTS.test(req.headers.host ?? '') || (req.headers.origin && !HOSTS.test(req.headers.origin.replace(/^https?:\/\//, ''))))
      return json(res, 403, { error: 'Accès refusé' });
    try {
      if (req.method === 'GET' && url.pathname.startsWith('/api/audio/file/')) {
        const file = audio.file(url.pathname.slice('/api/audio/file/'.length));
        return file ? sendAudio(req, res, file) : json(res, 404, { error: 'Introuvable' });
      }
      if (await extra.raw(req, res, url)) return;
      if (req.method === 'POST' && url.pathname === '/api/sources/upload') {
        const course = examOf(url.searchParams.get('course') ?? '').id;
        // Straight to disk: a lecture video does not fit in memory
        const part = join(work, `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        let size = 0;
        await pipeline(req, async function* (source) {
          for await (const c of source) {
            if ((size += (c as Buffer).length) > MAX_FILE) throw new CoachError('invalid', 'Fichier trop lourd : la limite est 3 Go.');
            yield c;
          }
        }, createWriteStream(part));
        const name = url.searchParams.get('name') ?? '';
        const had = new Set(library.sources(course).map((s) => s.id));
        let file;
        try {
          file = library.addSourceFile(course, name, part, 'upload');
        } finally {
          rmSync(part, { force: true });
        }
        if (file) return json(res, 200, { ...file, known: had.has(file.id) });
        return json(res, 415, { error: size ? refusal(name) : 'Ce fichier est vide.' });
      }
      if (req.method === 'POST' && url.pathname === '/api/discover/timetable') {
        const bytes = await body(req);
        const titles = url.searchParams.getAll('title');
        const text = bytes.toString('utf8');
        const name = url.searchParams.get('name') ?? '';
        if (/\.ics$/i.test(name) || isCalendar(text)) return json(res, 200, await received(calendar.file(text), titles));
        if (!titles.length) return json(res, 200, { found: await discovery.timetableCourses(name, bytes) });
        return json(res, 200, { exams: await discovery.timetableFile(name, bytes, titles) });
      }
      if (req.method === 'POST' && url.pathname === '/api/voice/stt')
        return json(res, 200, { text: await speechToText(store, await body(req), req.headers['content-type'] ?? 'audio/webm') });
      if (req.method === 'POST' && url.pathname === '/api/backup') {
        // Read apart from the other requests: a backup with its courses passes their limit
        const bytes = await body(req);
        const version = (JSON.parse(bytes.toString('utf8')) as { version?: unknown } | null)?.version;
        if (typeof version !== 'number') throw new CoachError('invalid', 'Sauvegarde illisible.');
        keepWindow(data, bytes);
        syncSoon();
        return json(res, 200, { ok: true });
      }
      const raw = req.method === 'GET' ? '' : (await body(req, 4 * 1024 * 1024)).toString('utf8');
      const sent = raw ? JSON.parse(raw) : {};
      if (req.method === 'POST' && url.pathname === '/api/voice/tts')
        return res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(await textToSpeech(store, String(sent.text)));
      const route = routes[`${req.method} ${url.pathname}`];
      if (!route) return json(res, 404, { error: 'Introuvable' });
      return json(res, 200, await route(sent, url));
    } catch (e) {
      const code = e instanceof CalendarReadError ? 'invalid-calendar' : e instanceof CoachError ? e.code : 'error';
      store.log('error', { where: url.pathname, code, message: (e as Error).message });
      return json(res, code === 'invalid-calendar' ? 422 : code === 'limit' ? 429 : 500, { error: (e as Error).message, code });
    }
  }

  /** After a restart, the chapters still missing are written without being asked. */
  void sync();
  check();
  setInterval(watch, 5 * 60_000).unref();
  void calendar.refresh();
  setInterval(() => void calendar.refresh(), 3_600_000).unref();
  if (library.settings().step === 'done') {
    begin();
    if (library.settings().webCheck !== false) void checkWeb().catch(failed);
  }

  return { handle, store, library, scanner };
}
