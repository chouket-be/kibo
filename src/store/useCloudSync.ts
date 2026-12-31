import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeStates } from './merge';
import { isNewer } from './migrations';
import { withDefaults, type StudyPersistedState, type SyncStatus } from './state';

interface SyncGetResponse {
  ok?: boolean;
  user?: string;
  data?: Partial<StudyPersistedState> | null;
  warning?: string;
}

interface SyncPutResponse {
  ok?: boolean;
  user?: string;
  updatedAt?: number;
  error?: string;
  data?: Partial<StudyPersistedState> | null;
}

const SYNC_DEBOUNCE_MS = 1500;
const SYNC_RETRY_MS = 15_000;

/** No sync function on this host (404), sync not set up (501) or progress too large (413): asking again is useless. */
export const isSyncUnavailable = (status: number) => status === 404 || status === 501 || status === 413;

/**
 * Synchronizes persisted study state with `/api/sync` (Cloudflare Pages Function + KV).
 * Falls back gracefully to local-only mode when offline or unconfigured.
 */
export function useCloudSync(
  state: StudyPersistedState,
  setRawState: React.Dispatch<React.SetStateAction<StudyPersistedState>>,
  storageKey: string,
  isLoaded: boolean
): { syncStatus: SyncStatus; syncUser: string | null; syncNow: () => Promise<void>; syncOff: boolean; syncIsNewer: boolean } {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncUser, setSyncUser] = useState<string | null>(null);
  const [syncIsNewer, setSyncIsNewer] = useState(false);
  const cloudReadyRef = useRef(false);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const syncingRef = useRef<Promise<void> | null>(null);
  const lastSyncedRef = useRef(0);
  const hasLocalChangesRef = useRef(false);
  const permanentErrorRef = useRef(false);
  const prevObservedUpdatedAtRef = useRef(state.updatedAt);
  const activeKeyRef = useRef(storageKey);
  const epochRef = useRef(0);

  // Reset sync bookkeeping whenever the active term storage namespace changes.
  useEffect(() => {
    if (activeKeyRef.current !== storageKey) {
      activeKeyRef.current = storageKey;
      epochRef.current += 1;
      syncingRef.current = null;
      cloudReadyRef.current = false;
      lastSyncedRef.current = 0;
      hasLocalChangesRef.current = false;
      permanentErrorRef.current = false;
      prevObservedUpdatedAtRef.current = latestStateRef.current.updatedAt;
      setSyncStatus('idle');
      setSyncUser(null);
      setSyncIsNewer(false);
    }
  }, [storageKey]);

  // Track local edits independently of monotonic updatedAt so remote clock skew cannot freeze pushes.
  useEffect(() => {
    if (!isLoaded) {
      prevObservedUpdatedAtRef.current = state.updatedAt;
      return;
    }
    if (state.updatedAt !== prevObservedUpdatedAtRef.current) {
      prevObservedUpdatedAtRef.current = state.updatedAt;
      hasLocalChangesRef.current = true;
    }
  }, [state.updatedAt, isLoaded]);

  const syncOnce = useCallback(async () => {
    if (!isLoaded || permanentErrorRef.current) return;
    const myKey = storageKey;
    const myEpoch = epochRef.current;
    const endpoint = `/api/sync?key=${encodeURIComponent(myKey)}`;
    const isStale = () => epochRef.current !== myEpoch || activeKeyRef.current !== myKey;
    // Saved online by a later Kibo: say so, and stop asking until this one is updated
    const newerOnline = (data: unknown) => {
      if (!data || !isNewer(data)) return false;
      permanentErrorRef.current = true;
      setSyncIsNewer(true);
      setSyncStatus('local');
      return true;
    };

    setSyncStatus('syncing');
    try {
      const res = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' });
      if (isStale()) return;

      // The desktop app and some static hosts answer an unknown path with their page.
      if (isSyncUnavailable(res.status) || (res.ok && !res.headers.get('content-type')?.includes('json'))) {
        permanentErrorRef.current = true;
        setSyncStatus('local');
        return;
      }

      const json = (await res.json()) as SyncGetResponse;
      if (isStale()) return;
      if (!res.ok || !json.ok) throw new Error('sync refused');

      if (newerOnline(json.data)) return;

      cloudReadyRef.current = true;
      setSyncUser(json.user ?? null);

      const local = latestStateRef.current;
      const localUpdatedAt = local.updatedAt;
      const remote = json.data ? withDefaults(json.data) : null;
      lastSyncedRef.current = remote ? remote.updatedAt : 0;

      const merged = remote
        ? mergeStates(local, remote)
        : { state: local, localChanged: false, remoteChanged: local.updatedAt > 0 };

      let syncedUpdatedAt = merged.state.updatedAt;

      // Re-merge against the latest React state so answers given in flight are preserved.
      if (remote) {
        prevObservedUpdatedAtRef.current = Math.max(prevObservedUpdatedAtRef.current, syncedUpdatedAt);
        setRawState((prev) => (isStale() ? prev : mergeStates(prev, remote).state));
      }

      const pushState = (stateToPush: StudyPersistedState, baseUpdatedAt: number) =>
        fetch(endpoint, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ state: stateToPush, baseUpdatedAt }),
        });

      if (merged.remoteChanged || hasLocalChangesRef.current) {
        let put = await pushState(merged.state, lastSyncedRef.current);
        if (isStale()) return;

        if (isSyncUnavailable(put.status)) {
          permanentErrorRef.current = true;
          setSyncStatus('local');
          return;
        }

        if (put.status === 409) {
          const conflict = (await put.json().catch(() => null)) as SyncPutResponse | null;
          if (isStale() || newerOnline(conflict?.data)) return;
          const conflictRemote = conflict?.data ? withDefaults(conflict.data) : null;
          if (conflictRemote) {
            const remerged = mergeStates(latestStateRef.current, conflictRemote);
            lastSyncedRef.current = conflictRemote.updatedAt;
            syncedUpdatedAt = remerged.state.updatedAt;
            prevObservedUpdatedAtRef.current = Math.max(prevObservedUpdatedAtRef.current, syncedUpdatedAt);
            setRawState((prev) => (isStale() ? prev : mergeStates(prev, conflictRemote).state));
            put = await pushState(remerged.state, lastSyncedRef.current);
            if (isStale()) return;
            if (isSyncUnavailable(put.status)) {
              permanentErrorRef.current = true;
              setSyncStatus('local');
              return;
            }
          }
        }

        if (!put.ok) throw new Error('sync refused');
        const putJson = (await put.json().catch(() => null)) as SyncPutResponse | null;
        if (isStale()) return;
        if (typeof putJson?.updatedAt === 'number' && Number.isFinite(putJson.updatedAt)) {
          syncedUpdatedAt = Math.max(syncedUpdatedAt, putJson.updatedAt);
        }
      }

      lastSyncedRef.current = syncedUpdatedAt;
      prevObservedUpdatedAtRef.current = syncedUpdatedAt;
      const currentUpdatedAt = latestStateRef.current.updatedAt;
      if (currentUpdatedAt === localUpdatedAt || (merged.localChanged && currentUpdatedAt === syncedUpdatedAt)) {
        hasLocalChangesRef.current = false;
      }
      setSyncStatus('synced');
    } catch {
      if (!isStale()) setSyncStatus('local');
    }
  }, [isLoaded, storageKey, setRawState]);

  const syncNow = useCallback(async () => {
    if (!isLoaded || permanentErrorRef.current) return;
    if (syncingRef.current) return syncingRef.current;
    const myEpoch = epochRef.current;
    const run = syncOnce().finally(() => {
      if (epochRef.current === myEpoch) syncingRef.current = null;
    });
    syncingRef.current = run;
    return run;
  }, [isLoaded, syncOnce]);

  // Initial sync once catalog is loaded, and re-sync when the tab becomes visible or the network returns.
  useEffect(() => {
    if (!isLoaded) return;
    void syncNow();
    const back = () => {
      if (!permanentErrorRef.current) void syncNow();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [isLoaded, storageKey, syncNow]);

  // Debounced push after local changes; retries slower while in local-only mode (unless permanently disabled).
  useEffect(() => {
    if (!isLoaded || permanentErrorRef.current || syncStatus === 'syncing') return;
    const shouldRetry = syncStatus === 'local';
    const hasPendingPush = hasLocalChangesRef.current || state.updatedAt > lastSyncedRef.current;
    if (!shouldRetry && !hasPendingPush) return;
    const delay = shouldRetry ? SYNC_RETRY_MS : SYNC_DEBOUNCE_MS;
    const id = window.setTimeout(() => void syncNow(), delay);
    return () => window.clearTimeout(id);
  }, [isLoaded, state.updatedAt, syncStatus, syncNow]);

  // Read at render: every change of this mark comes with a change of status.
  return { syncStatus, syncUser, syncNow, syncOff: permanentErrorRef.current, syncIsNewer };
}
