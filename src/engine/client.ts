import { useEffect, useState } from 'react';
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

/** Progress of the engine that cannot be read is left out: its courses still show. */
export function engineProgress(data: Partial<StudyPersistedState> | null): StudyPersistedState | null {
  try {
    return data ? withDefaults(data) : null;
  } catch {
    return null;
  }
}

/**
 * A failed or timed-out status check answers « signed out » too: only the second in a row for one assistant is believed.
 * Answers what to believe, or null while in doubt.
 */
export function signInCheck() {
  let doubted = '';
  return (id: string, signedIn: boolean): boolean | null => {
    const sure = signedIn || doubted === id;
    doubted = signedIn ? '' : id;
    return sure ? signedIn : null;
  };
}

/** The assistant last seen signed in on this device: what needs it is there before its program has answered. */
const LAST_ASSISTANT = 'tiwi:assistant';
function lastAssistant(): string | null {
  try {
    return localStorage.getItem(LAST_ASSISTANT);
  } catch {
    return null;
  }
}
function keepAssistant(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_ASSISTANT, id);
    else localStorage.removeItem(LAST_ASSISTANT);
  } catch { /* Storage is unavailable: the status check alone decides. */ }
}

/** Null while the engine starts; NO_ENGINE when this computer has none. */
async function read(): Promise<Engine | null> {
  const res = await fetch('/api/app', { cache: 'no-store' });
  if (res.status === 503) return null;
  if (res.status === 404 || (res.ok && !res.headers.get('content-type')?.includes('json'))) return NO_ENGINE;
  if (!res.ok) throw new Error(`Engine status: ${res.status}`);
  const app = (await res.json()) as { courses: CourseMeta[]; settings: { periodStart: string; agent?: string } };
  const saved = await fetch('/api/engine/progress', { cache: 'no-store' });
  const data = saved.ok ? ((await saved.json()) as { data: Partial<StudyPersistedState> | null }).data : null;
  const status = await fetch('/api/status', { cache: 'no-store' });
  const voice = status.ok && !!((await status.json()) as { voice?: boolean }).voice;
  return { present: true, connected: false, known: true, voice, assistant: app.settings.agent ?? 'gemini', courses: app.courses, periodStart: app.settings.periodStart, progress: engineProgress(data) };
}

/** The engine of the desktop app, read again now and then: chapters are written while the window is open. */
export function useEngine(): Engine {
  const [engine, setEngine] = useState<Engine>(() => (window.atelierInstaller ? { ...NO_ENGINE, known: false } : NO_ENGINE));
  useEffect(() => {
    // The web version has no engine: nothing to ask
    if (!window.atelierInstaller) return;
    let request = 0;
    let timer = 0;
    let last = '';
    const check = signInCheck();
    const look = async () => {
      const current = ++request;
      window.clearTimeout(timer);
      const found = await read().catch(() => undefined);
      if (current !== request) return;
      // A failed read cannot confirm a connection, but it does not mean the student signed out.
      if (found === undefined) setEngine((now) => now.known ? now : NO_ENGINE);
      const text = found ? JSON.stringify(found) : '';
      if (found && text !== last) {
        last = text;
        const remembered = lastAssistant();
        setEngine((now) => found.present && ((now.assistant === found.assistant && now.connected) || remembered === found.assistant) ? { ...found, connected: true } : found);
      }
      if (!found?.present) {
        timer = window.setTimeout(() => void look(), found === null ? STARTING_MS : REFRESH_MS);
        return;
      }
      // The assistant's program can take a moment to answer; the catalog need not wait.
      const status = await fetch('/api/setup', { cache: 'no-store' })
        .then((res) => res.ok ? res.json() as Promise<{ id: string; signedIn: boolean }> : null)
        .catch(() => null);
      if (current !== request) return;
      if (status && status.id === found.assistant && typeof status.signedIn === 'boolean') {
        const signedIn = check(status.id, status.signedIn);
        if (signedIn !== null) {
          keepAssistant(signedIn ? status.id : null);
          setEngine((now) => now.assistant === status.id && now.connected !== signedIn ? { ...now, connected: signedIn } : now);
        }
      }
      timer = window.setTimeout(() => void look(), REFRESH_MS);
    };
    void look();
    const back = () => void look();
    window.addEventListener('focus', back);
    window.addEventListener(CHANGED, back);
    return () => {
      request++;
      window.clearTimeout(timer);
      window.removeEventListener('focus', back);
      window.removeEventListener(CHANGED, back);
    };
  }, []);

  return engine;
}
