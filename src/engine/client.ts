import { useEffect, useMemo, useState } from 'react';
import { withDefaults, type StudyPersistedState } from '../store/state';
import type { CourseMeta } from '../types/course';

export interface Engine {
  /** This computer has the engine: the assistant can answer. */
  present: boolean;
  /** An assistant is signed in: what asks it something is shown. False without an engine. */
  connected: boolean;
  /** False until the desktop app has said whether it has an engine. */
  known: boolean;
  /** A voice service is connected: dictating and listening are possible. */
  voice: boolean;
  /** The assistant the student chose. */
  assistant?: string;
  courses: CourseMeta[];
  periodStart: string;
  /** What was done in the engine, to add to Tiwi's. */
  progress: StudyPersistedState | null;
}

export const NO_ENGINE: Engine = { present: false, connected: false, known: true, voice: false, courses: [], periodStart: '', progress: null };

const REFRESH_MS = 30_000;
const CHANGED = 'tiwi:engine-changed';

/** Read the engine again at once, after the student changed something in it. */
export const engineChanged = () => window.dispatchEvent(new Event(CHANGED));
const STARTING_MS = 1000;

/** Null while the engine starts; NO_ENGINE when this computer has none. */
/** Progress of the engine that cannot be read is left out: its courses still show. */
export function engineProgress(data: Partial<StudyPersistedState> | null): StudyPersistedState | null {
  try {
    return data ? withDefaults(data) : null;
  } catch {
    return null;
  }
}

async function read(): Promise<Engine | null> {
  const res = await fetch('/api/app', { cache: 'no-store' });
  if (res.status === 503) return null;
  if (!res.ok || !res.headers.get('content-type')?.includes('json')) return NO_ENGINE;
  const app = (await res.json()) as { courses: CourseMeta[]; settings: { periodStart: string; agent?: string } };
  const saved = await fetch('/api/engine/progress', { cache: 'no-store' });
  const data = saved.ok ? ((await saved.json()) as { data: Partial<StudyPersistedState> | null }).data : null;
  const status = await fetch('/api/status', { cache: 'no-store' });
  const voice = status.ok && !!((await status.json()) as { voice?: boolean }).voice;
  return { present: true, connected: true, known: true, voice, assistant: app.settings.agent ?? 'gemini', courses: app.courses, periodStart: app.settings.periodStart, progress: engineProgress(data) };
}

/** The engine of the desktop app, read again now and then: chapters are written while the window is open. */
export function useEngine(): Engine {
  const [engine, setEngine] = useState<Engine>(() => (window.atelierInstaller ? { ...NO_ENGINE, known: false } : NO_ENGINE));
  useEffect(() => {
    // The web version has no engine: nothing to ask
    if (!window.atelierInstaller) return;
    let live = true;
    let timer = 0;
    let last = '';
    const look = async () => {
      window.clearTimeout(timer);
      // A failed read keeps what is on screen
      const found = await read().catch(() => undefined);
      if (!live) return;
      // A desktop app that cannot answer must not stay blank
      if (found === undefined) setEngine((now) => (now.known ? now : NO_ENGINE));
      const text = found ? JSON.stringify(found) : '';
      if (found && text !== last) {
        last = text;
        setEngine(found);
      }
      timer = window.setTimeout(() => void look(), found === null ? STARTING_MS : REFRESH_MS);
    };
    void look();
    const back = () => void look();
    window.addEventListener('focus', back);
    window.addEventListener(CHANGED, back);
    return () => {
      live = false;
      window.clearTimeout(timer);
      window.removeEventListener('focus', back);
      window.removeEventListener(CHANGED, back);
    };
  }, []);

  // Asked apart from the rest: the engine runs the assistant's program to know, which takes a moment.
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    if (!engine.present) return;
    let live = true;
    const ask = () =>
      void fetch('/api/setup', { cache: 'no-store' })
        .then((res) => (res.ok ? (res.json() as Promise<{ signedIn: boolean }>) : null))
        // No answer changes nothing
        .then((status) => { if (live && status) setSignedOut(!status.signedIn); })
        .catch(() => undefined);
    ask();
    window.addEventListener(CHANGED, ask);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, ask);
    };
  }, [engine.present, engine.assistant]);
  return useMemo(() => ({ ...engine, connected: engine.present && !signedOut }), [engine, signedOut]);
}
