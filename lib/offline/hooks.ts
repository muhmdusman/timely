'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useAuth } from '@/lib/auth/auth-provider'
import { type DateKey, endOfMonth, parseDateKey, startOfMonth } from '@/lib/date'
import { onChange, onRefresh } from './events'
import {
  getAllEntries,
  getEntriesForDate,
  getEntriesInRange,
  getHabitEntriesInRange,
  getHabits,
  getHourCounts,
  getOutbox,
  getSavedTags,
} from './repo'
import { getServerSyncStatus, getSyncStatus, subscribeSyncStatus } from './status'
import { getStorageHealth, subscribeStorageHealth, type StorageHealth } from './storage'
import { pullEntries, pullHabitEntries, pullHabits, pullSavedTags } from './sync'
import type { ChangeKind } from './types'

interface LiveState<T> {
  key: string | null
  data: T | undefined
  loading: boolean
  error: unknown
}

export interface LiveResult<T> {
  data: T | undefined
  /** True until the first read for the current key resolves. */
  loading: boolean
  error: unknown
}

/**
 * Reads from local storage and re-reads whenever one of `kinds` changes
 * (in this tab or another one). While a new key loads, the previous data is
 * returned so views do not flash empty.
 */
export function useLiveQuery<T>(key: string | null, kinds: readonly ChangeKind[], fetcher: () => Promise<T>): LiveResult<T> {
  const fetcherRef = useRef(fetcher)
  useEffect(() => {
    fetcherRef.current = fetcher
  })
  const kindsKey = kinds.join(',')
  const [state, setState] = useState<LiveState<T>>({ key: null, data: undefined, loading: true, error: null })

  useEffect(() => {
    if (key === null) return
    let cancelled = false
    let version = 0
    const watched = kindsKey.split(',') as ChangeKind[]

    const run = () => {
      version += 1
      const current = version
      fetcherRef.current().then(
        (data) => {
          if (!cancelled && current === version) setState({ key, data, loading: false, error: null })
        },
        (error: unknown) => {
          if (cancelled || current !== version) return
          console.error('[timely] local read failed', error)
          setState((previous) => ({ ...previous, key, loading: false, error }))
        }
      )
    }

    run()
    const unsubscribe = onChange((changed) => {
      if (changed.some((kind) => watched.includes(kind))) run()
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [key, kindsKey])

  const current = state.key === key
  return {
    data: state.data,
    loading: key !== null && (!current || state.loading),
    error: current ? state.error : null,
  }
}

/** Refreshes data from the server on mount, key change, reconnect and focus. */
export function useServerRefresh(key: string | null, refresh: () => Promise<void> | void) {
  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  })
  useEffect(() => {
    if (key === null) return
    void refreshRef.current()
    return onRefresh(() => {
      void refreshRef.current()
    })
  }, [key])
}

function useUserId(): string | null {
  return useAuth().user?.id ?? null
}

export function monthRangeOf(date: DateKey) {
  const value = parseDateKey(date)
  return { start: startOfMonth(value.getFullYear(), value.getMonth()), end: endOfMonth(value.getFullYear(), value.getMonth()) }
}

export function useDayEntries(date: DateKey) {
  const userId = useUserId()
  const month = monthRangeOf(date)
  useServerRefresh(userId ? `entries:${month.start}` : null, () => pullEntries(month))
  return useLiveQuery(userId ? `day:${userId}:${date}` : null, ['entries'], () => getEntriesForDate(userId!, date))
}

export function useEntriesInRange(range: { start: DateKey; end: DateKey } | null, options: { refresh?: boolean } = {}) {
  const userId = useUserId()
  const rangeKey = range ? `${range.start}:${range.end}` : 'all'
  const refresh = options.refresh ?? true
  useServerRefresh(userId && refresh ? `entries:${rangeKey}` : null, () =>
    pullEntries(range, { maxAge: range ? 30_000 : 5 * 60_000 })
  )
  return useLiveQuery(userId ? `range:${userId}:${rangeKey}` : null, ['entries'], () =>
    range ? getEntriesInRange(userId!, range.start, range.end) : getAllEntries(userId!)
  )
}

export function useHourCounts(range: { start: DateKey; end: DateKey }, options: { refresh?: boolean } = {}) {
  const userId = useUserId()
  const refresh = options.refresh ?? true
  useServerRefresh(userId && refresh ? `entries:${range.start}:${range.end}` : null, () => pullEntries(range))
  return useLiveQuery(userId ? `counts:${userId}:${range.start}:${range.end}` : null, ['entries'], () =>
    getHourCounts(userId!, range.start, range.end)
  )
}

export function useSavedTags() {
  const userId = useUserId()
  useServerRefresh(userId ? 'tags' : null, () => pullSavedTags())
  return useLiveQuery(userId ? `tags:${userId}` : null, ['tags'], () => getSavedTags(userId!))
}

export function useHabits() {
  const userId = useUserId()
  useServerRefresh(userId ? 'habits' : null, () => pullHabits())
  return useLiveQuery(userId ? `habits:${userId}` : null, ['habits'], () => getHabits(userId!))
}

export function useHabitEntries(range: { start: DateKey; end: DateKey }) {
  const userId = useUserId()
  useServerRefresh(userId ? `habitEntries:${range.start}:${range.end}` : null, () => pullHabitEntries(range))
  return useLiveQuery(userId ? `habitEntries:${userId}:${range.start}:${range.end}` : null, ['habitEntries'], () =>
    getHabitEntriesInRange(userId!, range.start, range.end)
  )
}

export function useOutbox() {
  const userId = useUserId()
  return useLiveQuery(userId ? `outbox:${userId}` : null, ['outbox'], () => getOutbox(userId!))
}

export function useSyncStatus() {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getServerSyncStatus)
}

const SERVER_HEALTH: StorageHealth = { mode: 'pending', blocked: false, outdated: false }

export function useStorageHealth(): StorageHealth {
  return useSyncExternalStore(subscribeStorageHealth, getStorageHealth, () => SERVER_HEALTH)
}
