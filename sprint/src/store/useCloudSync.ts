import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeStates } from './merge';
import { withDefaults, type StudyPersistedState, type SyncStatus } from './state';

interface SyncGetResponse {
  ok?: boolean;
  user?: string;
  data?: Partial<StudyPersistedState> | null;
}

const SYNC_DEBOUNCE_MS = 1500;
const SYNC_RETRY_MS = 15_000;

/**
 * Synchronizes persisted study state with `/api/sync` (Cloudflare Pages Function + KV).
 * Falls back gracefully to local-only mode when offline or unconfigured.
 */
export function useCloudSync(
  state: StudyPersistedState,
  setRawState: React.Dispatch<React.SetStateAction<StudyPersistedState>>
): { syncStatus: SyncStatus; syncUser: string | null; syncNow: () => Promise<void> } {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncUser, setSyncUser] = useState<string | null>(null);
  const cloudReadyRef = useRef(false);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const syncingRef = useRef<Promise<void> | null>(null);
  const lastSyncedRef = useRef(0);

  const syncOnce = useCallback(async () => {
    setSyncStatus('syncing');
    try {
      const res = await fetch('/api/sync', { credentials: 'same-origin', cache: 'no-store' });
      const json = (await res.json()) as SyncGetResponse;
      if (!res.ok || !json.ok) throw new Error('sync refused');

      cloudReadyRef.current = true;
      setSyncUser(json.user ?? null);

      const local = latestStateRef.current;
      const remote = json.data ? withDefaults(json.data) : null;
      const merged = remote
        ? mergeStates(local, remote)
        : { state: local, localChanged: false, remoteChanged: local.updatedAt > 0 };

      // Re-merge against the latest React state so answers given in flight are preserved.
      if (remote) setRawState((prev) => mergeStates(prev, remote).state);

      if (merged.remoteChanged) {
        const put = await fetch('/api/sync', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ state: merged.state }),
        });
        if (!put.ok) throw new Error('sync refused');
      }

      lastSyncedRef.current = merged.state.updatedAt;
      setSyncStatus('synced');
    } catch {
      setSyncStatus('local');
    }
  }, [setRawState]);

  const syncNow = useCallback(async () => {
    if (syncingRef.current) return syncingRef.current;
    const run = syncOnce().finally(() => {
      syncingRef.current = null;
    });
    syncingRef.current = run;
    return run;
  }, [syncOnce]);

  // Initial sync and re-sync when the tab becomes visible or the network returns.
  useEffect(() => {
    void syncNow();
    const back = () => {
      if (cloudReadyRef.current) void syncNow();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [syncNow]);

  // Debounced push after local changes; retries slower while in local-only mode.
  useEffect(() => {
    if (!cloudReadyRef.current || syncStatus === 'syncing' || state.updatedAt <= lastSyncedRef.current) return;
    const delay = syncStatus === 'local' ? SYNC_RETRY_MS : SYNC_DEBOUNCE_MS;
    const id = window.setTimeout(() => void syncNow(), delay);
    return () => window.clearTimeout(id);
  }, [state.updatedAt, syncStatus, syncNow]);

  return { syncStatus, syncUser, syncNow };
}
