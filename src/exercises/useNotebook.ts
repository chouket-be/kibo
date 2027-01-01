import { useCallback, useEffect, useRef, useState } from 'react';
import { post } from '../engine/api';

interface Pull { state: 'missing' | 'found'; pages: string[]; replaced: Record<string, string> }
const EVERY_MS = 20_000;

/** The pages of the notebook « Tiwi » written since this question was opened. */
export function useNotebook(take: (pages: string[], replaced: Record<string, string>) => void, active = true) {
  const [state, setState] = useState<Pull['state'] | null>(null);
  // A question left and opened again does not take what was written for another one meanwhile
  const since = useRef(Date.now());
  const taker = useRef(take);
  taker.current = take;
  const look = useCallback(async () => {
    const got = await post<Pull>('/api/notebook/pull', { since: since.current });
    setState(got.state);
    taker.current(got.pages, got.replaced);
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (!active) return;
    if (!first.current) since.current = Date.now();
    first.current = false;
    const quiet = () => void look().catch(() => {});
    quiet();
    const timer = window.setInterval(quiet, EVERY_MS);
    window.addEventListener('focus', quiet);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', quiet);
    };
  }, [look, active]);
  return { state, look };
}
