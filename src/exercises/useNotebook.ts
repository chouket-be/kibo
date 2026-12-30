import { useCallback, useEffect, useRef, useState } from 'react';
import { post } from '../engine/api';

interface Pull { state: 'missing' | 'found'; pages: string[]; replaced: Record<string, string> }
const EVERY_MS = 20_000;

/** The pages of the notebook « Kibo » written since this question was opened. */
export function useNotebook(take: (pages: string[], replaced: Record<string, string>) => void) {
  const [state, setState] = useState<Pull['state'] | null>(null);
  const [since] = useState(() => Date.now());
  const taker = useRef(take);
  taker.current = take;
  const look = useCallback(async () => {
    const got = await post<Pull>('/api/notebook/pull', { since });
    setState(got.state);
    taker.current(got.pages, got.replaced);
  }, [since]);
  useEffect(() => {
    const quiet = () => void look().catch(() => {});
    quiet();
    const timer = window.setInterval(quiet, EVERY_MS);
    window.addEventListener('focus', quiet);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', quiet);
    };
  }, [look]);
  return { state, look };
}
