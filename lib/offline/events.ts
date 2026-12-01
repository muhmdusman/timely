/**
 * Change notifications for local data.
 *
 * Every write emits the kinds of data it touched. Hooks listen and re-read
 * from IndexedDB. A BroadcastChannel forwards the same events to other tabs so
 * every open window stays in sync without polling.
 */

import type { ChangeKind } from './types'

type ChangeListener = (kinds: ChangeKind[]) => void
type RefreshListener = () => void

const changeListeners = new Set<ChangeListener>()
const refreshListeners = new Set<RefreshListener>()

let channel: BroadcastChannel | null | undefined

function getChannel(): BroadcastChannel | null {
  if (channel !== undefined) return channel
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    channel = null
    return channel
  }
  channel = new BroadcastChannel('timely-data')
  channel.onmessage = (event: MessageEvent) => {
    const data = event.data as { type?: string; kinds?: ChangeKind[] } | null
    if (data?.type === 'change' && Array.isArray(data.kinds)) {
      changeListeners.forEach((listener) => listener(data.kinds as ChangeKind[]))
    }
  }
  return channel
}

export function notifyChange(kinds: ChangeKind[]) {
  changeListeners.forEach((listener) => listener(kinds))
  try {
    getChannel()?.postMessage({ type: 'change', kinds })
  } catch {
    // Channel closed; other tabs will catch up on their next read.
  }
}

export function onChange(listener: ChangeListener): () => void {
  getChannel()
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

/** Ask mounted views to re-fetch from the server (throttled by the pullers). */
export function requestRefresh() {
  refreshListeners.forEach((listener) => listener())
}

export function onRefresh(listener: RefreshListener): () => void {
  refreshListeners.add(listener)
  return () => refreshListeners.delete(listener)
}
