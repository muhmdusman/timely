/** Observable sync status for the UI (used with useSyncExternalStore). */

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'error' | 'auth'

export interface SyncStatus {
  /** Browser reports a network connection. */
  online: boolean
  phase: SyncPhase
  /** Changes waiting to be pushed. */
  pending: number
  /** Changes that failed repeatedly and need attention. */
  failed: number
  lastSyncedAt: number | null
  lastError: string | null
  /** Number of server refreshes in flight. */
  pulling: number
}

export const INITIAL_SYNC_STATUS: SyncStatus = {
  online: true,
  phase: 'idle',
  pending: 0,
  failed: 0,
  lastSyncedAt: null,
  lastError: null,
  pulling: 0,
}

let status: SyncStatus = INITIAL_SYNC_STATUS
const listeners = new Set<() => void>()

export function getSyncStatus(): SyncStatus {
  return status
}

export function getServerSyncStatus(): SyncStatus {
  return INITIAL_SYNC_STATUS
}

export function setSyncStatus(patch: Partial<SyncStatus>) {
  let changed = false
  for (const key of Object.keys(patch) as (keyof SyncStatus)[]) {
    if (status[key] !== patch[key]) {
      changed = true
      break
    }
  }
  if (!changed) return
  status = { ...status, ...patch }
  listeners.forEach((listener) => listener())
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function resetSyncStatus() {
  status = { ...INITIAL_SYNC_STATUS, online: typeof navigator === 'undefined' ? true : navigator.onLine }
  listeners.forEach((listener) => listener())
}
