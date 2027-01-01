import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { getChapter, getCourse } from '../src/data';
import type { CourseId } from '../src/types/course';
import { CoachError, type Runner } from './agents/types';
import { fixStamp } from './knowledge';
import { stampOf, type Ref } from './coach';
import { type Profile, profileFor, type Rating, RATINGS, type Sent } from './learner';
import * as P from './prompts';
import type { Store } from './store';

interface Entry {
  id: string;
  courseId: CourseId;
  chapterId: string;
  at: number;
  level: number;
  label: string;
  band: Profile['band'];
  script: string;
  /** False while only the script exists: the voice has not been recorded. */
  ready: boolean;
  feedback?: Rating;
  outdated?: boolean;
  /** What the student had corrected or forgotten when the script was written. */
  memory?: string;
  from?: string;
}
export type Version = Pick<Entry, 'id' | 'at' | 'level' | 'label' | 'band' | 'feedback'>;
export interface Status {
  stage: 'idle' | 'writing' | 'speaking' | 'ready' | 'error';
  error?: string;
  level: number;
  label: string;
  band: Profile['band'];
  minutes: number;
  chars: number;
  /** ElevenLabs credits left; null when it cannot be read. */
  credits: number | null;
  latest?: Version;
}

export interface Voice {
  narrate: (text: string) => Promise<Buffer>;
  credits: () => Promise<number | null>;
}

const MAX_CHARS = 9000;
const TAGS = ['[curious]', '[thoughtful]', '[pause]'];
const ID = /^[a-z0-9-]+-ch\d{2}-\d+$/;

/** Checked before any credit is spent: everything in it will be read aloud. */
export function checkScript(raw: string): { script: string; problem?: string } {
  const script = raw
    .replace(/\[[^\]\n]*\]/g, (tag) => (TAGS.includes(tag) ? tag : ''))
    .replace(/[*`]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  const problem = /[$\\#|]/.test(script)
    ? 'it contains LaTeX, a heading or a table, which cannot be read aloud'
    : script.length > MAX_CHARS
      ? `it is ${script.length} characters long, over ${MAX_CHARS}`
      : script.length < 500
        ? 'it is too short'
        : undefined;
  return { script, problem };
}

export function createAudio(store: Store, { run, narrate, credits }: { run: Runner } & Voice) {
  mkdirSync(store.file('audio'), { recursive: true });
  const index = () => store.readJson<Record<string, Entry>>('audio.json', {});
  const put = (e: Entry) => store.writeJson('audio.json', { ...index(), [e.id]: e });
  const keyOf = (r: Ref) => `${r.courseId}:${r.chapterId}`;
  const memoryOf = (r: Ref) => fixStamp(store.fixes()[keyOf(r)]);
  const current = (e: Entry) => {
    const ch = getChapter(e.courseId, e.chapterId);
    return !!ch && !e.outdated && (e.memory ?? '') === memoryOf(e) && (!e.from || e.from === stampOf(ch));
  };
  const versions = (r: Ref) => Object.values(index()).filter((e) => keyOf(e) === keyOf(r) && current(e)).sort((a, b) => a.at - b.at);
  const jobs = new Map<string, { stage: 'writing' | 'speaking' | 'error'; error?: string }>();

  const chapterOf = (r: Ref) => {
    const course = getCourse(r.courseId), ch = getChapter(r.courseId, r.chapterId);
    if (!ch) throw new CoachError('invalid', 'Unknown chapter.');
    return { course, ch };
  };

  const profileOf = (r: Ref, sent?: Sent): Profile =>
    profileFor(store, chapterOf(r).ch, sent, Object.values(index()).flatMap((e) => (e.feedback ? [{ key: keyOf(e), rating: e.feedback }] : [])));

  const enough = async (chars: number) => {
    const left = await credits();
    if (left !== null && left < chars) throw new CoachError('invalid', `Not enough ElevenLabs credits: about ${chars} needed, ${left} left.`);
  };

  async function write(r: Ref, profile: Profile, memory: string): Promise<Entry> {
    const { course, ch } = chapterOf(r);
    let problem: string | undefined;
    for (let tries = 0; tries < 2; tries++) {
      const x = (await run({ model: P.MODELS.audio, schema: P.audioSchema, ...P.audioAsk(course, ch, profile, problem), timeoutMs: 400_000 })) as { script?: string };
      const checked = checkScript(x.script ?? '');
      problem = checked.problem;
      if (problem) {
        store.log('discarded', { key: keyOf(r), audio: problem });
        continue;
      }
      const at = Date.now();
      const e: Entry = {
        id: `${r.courseId}-${r.chapterId}-${at}`, courseId: r.courseId, chapterId: r.chapterId, at,
        level: profile.level, label: profile.label, band: profile.band, script: checked.script, ready: false, memory, from: stampOf(ch),
      };
      put(e);
      return e;
    }
    throw new CoachError('invalid', `Could not write a script that can be read aloud: ${problem}. Try again.`);
  }

  const path = (id: string) => store.file(`audio/${id}.mp3`);

  async function produce(r: Ref, profile: Profile, memory: string, job: { stage: string }) {
    // A script whose recording failed is used again, unless the level has changed since
    const draft = versions(r).filter((e) => !e.ready && e.band === profile.band).at(-1);
    const e = draft ?? (await write(r, profile, memory));
    job.stage = 'speaking';
    await enough(e.script.length);
    if (!current(e)) throw new CoachError('invalid', 'The chapter or your corrections have changed. Try again.');
    // Never retried by itself: a second call is a second charge
    const bytes = await narrate(e.script);
    writeFileSync(`${path(e.id)}.tmp`, bytes);
    renameSync(`${path(e.id)}.tmp`, path(e.id));
    put({ ...e, ready: true });
    store.log('audio', { id: e.id, key: keyOf(e), chars: e.script.length });
  }

  async function status(r: Ref, sent?: Sent): Promise<Status> {
    const profile = profileOf(r, sent);
    const job = jobs.get(keyOf(r));
    const e = versions(r).filter((x) => x.ready).at(-1);
    const latest = e && { id: e.id, at: e.at, level: e.level, label: e.label, band: e.band, feedback: e.feedback };
    const { level, label, band, minutes, chars } = profile;
    return {
      stage: job?.stage ?? (latest ? 'ready' : 'idle'), error: job?.error, level, label, band, minutes, chars, latest,
      // The balance is only shown before a generation: no call to ElevenLabs while one is running
      credits: job && job.stage !== 'error' ? null : await credits(),
    };
  }

  async function start(r: Ref, sent?: Sent): Promise<Status> {
    const key = keyOf(r);
    const running = jobs.get(key);
    if (!running || running.stage === 'error') {
      const profile = profileOf(r, sent), memory = memoryOf(r);
      const job: { stage: 'writing' | 'speaking' | 'error'; error?: string } = { stage: 'writing' };
      // Taken before the first await: a second click finds it
      jobs.set(key, job);
      try {
        await enough(profile.chars);
      } catch (e) {
        jobs.delete(key);
        throw e;
      }
      void produce(r, profile, memory, job)
        .then(() => jobs.delete(key))
        .catch((e: Error) => {
          job.stage = 'error';
          job.error = e.message;
          store.log('error', { where: 'audio', message: e.message });
        });
    }
    return status(r, sent);
  }

  function feedback(id: string, rating: Rating) {
    const e = index()[id];
    if (!e || !Object.hasOwn(RATINGS, rating)) throw new CoachError('invalid', 'Unknown audio or rating.');
    put({ ...e, feedback: rating });
  }

  return {
    /** Recordings made before the course was corrected are no longer offered. */
    retire: (r: Ref) => versions(r).forEach((e) => put({ ...e, outdated: true })),
    status,
    start,
    feedback,
    /** Path of a recorded file, or null: the id comes from a web address. */
    file: (id: string): string | null => (ID.test(id) && existsSync(path(id)) ? path(id) : null),
    /** The newest recording of each chapter, newest first. */
    list: () => {
      const newest = new Map<string, Entry>();
      for (const e of Object.values(index()).filter((x) => x.ready && current(x)).sort((a, b) => a.at - b.at)) newest.set(keyOf(e), e);
      return [...newest.values()]
        .sort((a, b) => b.at - a.at)
        .map((e) => ({ id: e.id, at: e.at, label: e.label, title: `${getCourse(e.courseId).code} · ${getChapter(e.courseId, e.chapterId)?.title ?? e.chapterId}` }));
    },
  };
}
export type Audio = ReturnType<typeof createAudio>;
