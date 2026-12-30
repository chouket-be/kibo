import { useCallback, useEffect, useState } from 'react';
import { get } from './api';

/** Asks again every few seconds, so that a screen updates by itself. */
export function usePoll<T>(path: string, ms: number): [T | null, () => void] {
  const [data, setData] = useState<{ path: string; value: T } | null>(null);
  const read = useCallback(() => {
    get<T>(path).then((value) => setData({ path, value })).catch(() => {});
  }, [path]);
  useEffect(() => {
    read();
    const timer = window.setInterval(read, ms);
    return () => window.clearInterval(timer);
  }, [read, ms]);
  // Never the answer of another address
  return [data?.path === path ? data.value : null, read];
}
