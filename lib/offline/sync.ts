/**
 * Sync engine: pushes the outbox to Supabase and refreshes local data.
 *
 * - Pushes run one at a time per device (single flight + Web Locks across tabs).
 * - Network failures pause the queue and retry with backoff, on reconnect and
 *   when the app becomes visible again. They never count as failed attempts.
 * - Pulls never run without a valid session for the current user, because an
 *   anonymous request returns empty results and would wipe the local cache.
 */

import type { createClient } from '@/utils/supabase/client'
import { addDays, type DateKey, todayKey } from '@/lib/date'
import { onChange, requestRefresh } from './events'
import {
  completeOutboxItem,
  failOutboxItem,
  getLastSyncedAt,
  getOutbox,
  getOutboxCounts,
  reconcileEntries,
  reconcileHabitEntries,
  reconcileHabits,
  reconcileSavedTags,
  type ServerEntryRow,
  type ServerHabitEntryRow,
  type ServerHabitRow,
  setLastSyncedAt,
} from './repo'
import { registerSyncHandler } from './scheduler'
import { getSyncStatus, resetSyncStatus, setSyncStatus } from './status'
import type { OutboxItem } from './types'

/** Exactly the browser client the app creates, so generics always line up. */
type SupabaseClient = ReturnType<typeof createClient>

interface Engine {
  supabase: SupabaseClient
  userId: string
}

type FailureReason = 'network' | 'auth' | 'fatal'
type PushOutcome = { ok: true } | { ok: false; reason: FailureReason; message: string }

interface QueryResult {
  error: { message?: string; code?: string } | null
  status: number
}

let engine: Engine | null = null
let running: Promise<void> | null = null
let rerunRequested = false
let retryTimer: ReturnType<typeof setTimeout> | null = null
let retryStep = 0

const RETRY_DELAYS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000]

export function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false
}

// ---------------------------------------------------------------------------
// Error classification
// ---------------------------------------------------------------------------

const NETWORK_MESSAGE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|timeout/i

export function classifyFailure(status: number, error: { message?: string; code?: string; name?: string } | null): FailureReason {
  const message = error?.message ?? ''
  if (status === 0 || error?.name === 'AuthRetryableFetchError' || NETWORK_MESSAGE.test(message)) return 'network'
  if (status >= 500 || status === 408 || status === 429) return 'network'
  if (
    status === 401 ||
    error?.name === 'AuthSessionMissingError' ||
    error?.code === 'PGRST301' ||
    error?.code === 'PGRST302' ||
    error?.code === 'PGRST303' ||
    /jwt/i.test(message)
  ) {
    return 'auth'
  }
  return 'fatal'
}

function outcome(result: QueryResult): PushOutcome {
  if (!result.error) return { ok: true }
  return {
    ok: false,
    reason: classifyFailure(result.status, result.error),
    message: result.error.message || `Request failed (${result.status})`,
  }
}

function thrown(error: unknown): PushOutcome {
  const message = error instanceof Error ? error.message : String(error)
  return { ok: false, reason: NETWORK_MESSAGE.test(message) ? 'network' : 'fatal', message }
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

const LIKE_SPECIAL = /[\\%_*]/

async function pushItem(supabase: SupabaseClient, item: OutboxItem): Promise<PushOutcome> {
  const payload = item.payload as Record<string, unknown>
  const userId = item.userId
  try {
    switch (item.kind) {
      case 'entry': {
        if (item.op === 'upsert') {
          return outcome(
            await supabase.from('hour_entries').upsert(
              {
                user_id: userId,
                date: payload.date,
                hour: payload.hour,
                tags: payload.tags,
                details: payload.details ?? null,
              },
              { onConflict: 'user_id,date,hour' }
            )
          )
        }
        return outcome(
          await supabase
            .from('hour_entries')
            .delete()
            .eq('user_id', userId)
            .eq('date', payload.date as string)
            .eq('hour', payload.hour as number)
        )
      }

      case 'tag': {
        const tag = String(payload.tag ?? '')
        if (item.op === 'upsert') {
          return outcome(
            await supabase.from('user_predefined_tags').upsert({ user_id: userId, tag }, { onConflict: 'user_id,tag' })
          )
        }
        const exact = outcome(await supabase.from('user_predefined_tags').delete().eq('user_id', userId).eq('tag', tag))
        if (!exact.ok || LIKE_SPECIAL.test(tag)) return exact
        // Also remove case variants ("study" vs "Study") so the tag does not come back on the next pull.
        return outcome(await supabase.from('user_predefined_tags').delete().eq('user_id', userId).ilike('tag', tag))
      }

      case 'habit': {
        const id = String(payload.id ?? item.entityKey)
        if (item.op === 'upsert') {
          return outcome(
            await supabase.from('tracker_items').upsert(
              { id, user_id: userId, title: payload.title, description: payload.description ?? null },
              { onConflict: 'id' }
            )
          )
        }
        const entries = outcome(
          await supabase.from('tracker_entries').delete().eq('user_id', userId).eq('tracker_item_id', id)
        )
        if (!entries.ok) return entries
        return outcome(await supabase.from('tracker_items').delete().eq('user_id', userId).eq('id', id))
      }

      case 'habitEntry': {
        const habitId = String(payload.habitId)
        const date = String(payload.date)
        if (item.op === 'delete') {
          return outcome(
            await supabase
              .from('tracker_entries')
              .delete()
              .eq('user_id', userId)
              .eq('tracker_item_id', habitId)
              .eq('date', date)
          )
        }
        // tracker_entries may not have a unique constraint, so update first and insert when nothing matched.
        const updated = await supabase
          .from('tracker_entries')
          .update({ status: payload.status, description: payload.note ?? null })
          .eq('user_id', userId)
          .eq('tracker_item_id', habitId)
          .eq('date', date)
          .select('id')
        if (updated.error) return outcome(updated)
        if (Array.isArray(updated.data) && updated.data.length > 0) return { ok: true }
        return outcome(
          await supabase.from('tracker_entries').insert({
            user_id: userId,
            tracker_item_id: habitId,
            date,
            status: payload.status,
            description: payload.note ?? null,
          })
        )
      }

      case 'prefs': {
        const { error } = await supabase.auth.updateUser({ data: { timely_prefs: payload } })
        if (!error) return { ok: true }
        const status = typeof (error as { status?: number }).status === 'number' ? (error as { status: number }).status : 400
        return { ok: false, reason: classifyFailure(status, error), message: error.message }
      }

      default:
        return { ok: false, reason: 'fatal', message: `Unknown change type: ${String(item.kind)}` }
    }
  } catch (error) {
    return thrown(error)
  }
}

async function ensureSession(current: Engine): Promise<'ok' | 'offline' | 'auth'> {
  try {
    const { data, error } = await current.supabase.auth.getSession()
    if (data.session?.user?.id === current.userId) return 'ok'
    if (data.session) return 'auth'
    if (error && classifyFailure((error as { status?: number }).status ?? 0, error) === 'network') return 'offline'
    return isBrowserOnline() ? 'auth' : 'offline'
  } catch {
    return isBrowserOnline() ? 'auth' : 'offline'
  }
}

let lastSyncWrite = 0

/** Any successful round trip counts as "synced" for the status line. */
async function markSynced(userId: string) {
  const now = Date.now()
  if (engine?.userId === userId) setSyncStatus({ lastSyncedAt: now })
  if (now - lastSyncWrite < 30_000) return
  lastSyncWrite = now
  await setLastSyncedAt(userId, now).catch(() => undefined)
}

async function refreshCounts(userId: string) {
  try {
    const counts = await getOutboxCounts(userId)
    if (engine?.userId === userId) setSyncStatus(counts)
  } catch (error) {
    console.warn('[timely] could not read the outbox', error)
  }
}

function scheduleRetry() {
  if (retryTimer) return
  const delay = RETRY_DELAYS[Math.min(retryStep, RETRY_DELAYS.length - 1)]
  retryStep += 1
  retryTimer = setTimeout(() => {
    retryTimer = null
    void syncNow()
  }, delay)
}

function resetRetry() {
  retryStep = 0
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}

async function withSyncLock(task: () => Promise<void>) {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!locks || typeof locks.request !== 'function') {
    await task()
    return
  }
  await locks.request('timely-sync', { ifAvailable: true }, async (lock) => {
    // Another tab is already syncing the same outbox.
    if (!lock) return
    await task()
  })
}

async function pushOnce(current: Engine) {
  const items = (await getOutbox(current.userId)).filter((item) => item.status === 'pending')
  if (!items.length) {
    if (!isBrowserOnline()) {
      setSyncStatus({ phase: 'offline' })
      return
    }
    const { phase, failed } = getSyncStatus()
    if (phase === 'syncing' || phase === 'offline') setSyncStatus({ phase: failed ? 'error' : 'idle' })
    return
  }

  if (!isBrowserOnline()) {
    setSyncStatus({ phase: 'offline' })
    return
  }

  setSyncStatus({ phase: 'syncing' })
  const session = await ensureSession(current)
  if (session !== 'ok') {
    setSyncStatus({
      phase: session,
      lastError: session === 'auth' ? 'Sign in again to sync your changes.' : null,
    })
    if (session === 'offline') scheduleRetry()
    return
  }

  let refreshedAuth = false
  let lastError: string | null = null

  for (const item of items) {
    if (engine !== current) return
    let result = await pushItem(current.supabase, item)

    if (!result.ok && result.reason === 'auth' && !refreshedAuth) {
      refreshedAuth = true
      const { data } = await current.supabase.auth.refreshSession()
      if (data.session?.user?.id === current.userId) result = await pushItem(current.supabase, item)
    }

    if (result.ok) {
      await completeOutboxItem(item.key, item.rev)
      continue
    }

    if (result.reason === 'network') {
      setSyncStatus({ phase: 'offline', lastError: null })
      scheduleRetry()
      return
    }

    if (result.reason === 'auth') {
      setSyncStatus({ phase: 'auth', lastError: 'Sign in again to sync your changes.' })
      return
    }

    lastError = result.message
    await failOutboxItem(item.key, item.rev, result.message)
  }

  resetRetry()
  lastSyncWrite = 0
  await markSynced(current.userId)
  const counts = await getOutboxCounts(current.userId)
  setSyncStatus({
    ...counts,
    phase: counts.failed ? 'error' : 'idle',
    lastError: counts.failed ? lastError : null,
  })
}

/** Pushes queued changes now. Concurrent calls share one run. */
export function syncNow(): Promise<void> {
  if (running) {
    rerunRequested = true
    return running
  }
  running = (async () => {
    try {
      do {
        rerunRequested = false
        const current = engine
        if (!current) return
        await withSyncLock(() => pushOnce(current))
        await refreshCounts(current.userId)
      } while (rerunRequested && engine)
    } catch (error) {
      console.error('[timely] sync failed', error)
      setSyncStatus({ phase: 'error', lastError: error instanceof Error ? error.message : String(error) })
    } finally {
      running = null
    }
  })()
  return running
}

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------

const lastPullAt = new Map<string, number>()
const pullsInFlight = new Map<string, Promise<void>>()

interface PullOptions {
  force?: boolean
  /** Minimum time between refreshes of the same data. */
  maxAge?: number
}

async function throttledPull(key: string, options: PullOptions, task: (current: Engine) => Promise<void>) {
  const current = engine
  if (!current || !isBrowserOnline()) return
  const fullKey = `${current.userId}:${key}`
  const inflight = pullsInFlight.get(fullKey)
  if (inflight) return inflight
  const maxAge = options.maxAge ?? 30_000
  if (!options.force && Date.now() - (lastPullAt.get(fullKey) ?? 0) < maxAge) return

  const promise = (async () => {
    setSyncStatus({ pulling: getSyncStatus().pulling + 1 })
    try {
      if ((await ensureSession(current)) !== 'ok') return
      await task(current)
      lastPullAt.set(fullKey, Date.now())
      await markSynced(current.userId)
    } catch (error) {
      console.warn(`[timely] refresh of ${key} failed`, error)
    } finally {
      pullsInFlight.delete(fullKey)
      setSyncStatus({ pulling: Math.max(0, getSyncStatus().pulling - 1) })
    }
  })()
  pullsInFlight.set(fullKey, promise)
  return promise
}

interface PageResult<T> {
  data: T[] | null
  error: { message?: string; code?: string } | null
  status: number
  count: number | null
}

/**
 * Reads every page of a query. The offset advances by the rows actually
 * returned and stops at the exact row count, so a project-level row cap that
 * is smaller than our page size cannot truncate the result.
 */
async function fetchAllRows<T>(page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const rows: T[] = []
  const pageSize = 1000
  for (let guard = 0; guard < 500; guard += 1) {
    const result = await page(rows.length, rows.length + pageSize - 1)
    if (result.error) {
      throw new Error(result.error.message || `Request failed (${result.status})`)
    }
    const data = result.data ?? []
    rows.push(...data)
    if (data.length === 0) break
    if (typeof result.count === 'number' && rows.length >= result.count) break
  }
  return rows
}

export function pullEntries(range: { start: DateKey; end: DateKey } | null, options: PullOptions = {}) {
  const key = range ? `entries:${range.start}:${range.end}` : 'entries:all'
  return throttledPull(key, options, async (current) => {
    const startedAt = Date.now()
    const rows = await fetchAllRows<ServerEntryRow>((from, to) => {
      let query = current.supabase
        .from('hour_entries')
        .select('date,hour,tags,details', { count: 'exact' })
        .eq('user_id', current.userId)
      if (range) query = query.gte('date', range.start).lte('date', range.end)
      return query.order('date', { ascending: true }).order('hour', { ascending: true }).range(from, to)
    })
    if (engine !== current) return
    await reconcileEntries(current.userId, range, rows, startedAt)
  })
}

export function pullSavedTags(options: PullOptions = {}) {
  return throttledPull('tags', options, async (current) => {
    const startedAt = Date.now()
    const rows = await fetchAllRows<{ tag: string }>((from, to) =>
      current.supabase
        .from('user_predefined_tags')
        .select('tag,created_at', { count: 'exact' })
        .eq('user_id', current.userId)
        .order('created_at', { ascending: true })
        .order('tag', { ascending: true })
        .range(from, to)
    )
    if (engine !== current) return
    await reconcileSavedTags(current.userId, rows, startedAt)
  })
}

export function pullHabits(options: PullOptions = {}) {
  return throttledPull('habits', options, async (current) => {
    const startedAt = Date.now()
    const rows = await fetchAllRows<ServerHabitRow>((from, to) =>
      current.supabase
        .from('tracker_items')
        .select('id,title,description,created_at', { count: 'exact' })
        .eq('user_id', current.userId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    )
    if (engine !== current) return
    await reconcileHabits(current.userId, rows, startedAt)
  })
}

export function pullHabitEntries(range: { start: DateKey; end: DateKey }, options: PullOptions = {}) {
  return throttledPull(`habitEntries:${range.start}:${range.end}`, options, async (current) => {
    const startedAt = Date.now()
    const rows = await fetchAllRows<ServerHabitEntryRow>((from, to) =>
      current.supabase
        .from('tracker_entries')
        .select('tracker_item_id,date,status,description', { count: 'exact' })
        .eq('user_id', current.userId)
        .gte('date', range.start)
        .lte('date', range.end)
        .order('date', { ascending: true })
        .order('tracker_item_id', { ascending: true })
        .range(from, to)
    )
    if (engine !== current) return
    await reconcileHabitEntries(current.userId, range, rows, startedAt)
  })
}

/** Fills the local cache so the calendar, insights and habits work offline. */
export async function warmCache(options: PullOptions = {}) {
  const today = todayKey()
  await Promise.allSettled([
    pullSavedTags(options),
    pullHabits(options),
    pullEntries({ start: addDays(today, -120), end: today }, { maxAge: 10 * 60_000, ...options }),
  ])
  await pullHabitEntries({ start: addDays(today, -120), end: today }, { maxAge: 10 * 60_000, ...options })
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export function getActiveUserId(): string | null {
  return engine?.userId ?? null
}

export function startSyncEngine(supabase: SupabaseClient, userId: string): () => void {
  stopSyncEngine()
  const current: Engine = { supabase, userId }
  engine = current
  resetSyncStatus()
  setSyncStatus({ online: isBrowserOnline(), phase: isBrowserOnline() ? 'idle' : 'offline' })
  registerSyncHandler(() => {
    void syncNow()
  })

  void (async () => {
    const lastSyncedAt = await getLastSyncedAt(userId).catch(() => null)
    if (engine === current) setSyncStatus({ lastSyncedAt })
    await refreshCounts(userId)
  })()

  const handleOnline = () => {
    setSyncStatus({ online: true, phase: getSyncStatus().phase === 'offline' ? 'idle' : getSyncStatus().phase })
    resetRetry()
    void syncNow()
    requestRefresh()
  }
  const handleOffline = () => setSyncStatus({ online: false, phase: 'offline' })
  const handleVisibility = () => {
    if (document.visibilityState !== 'visible') return
    void syncNow()
    requestRefresh()
  }

  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  document.addEventListener('visibilitychange', handleVisibility)

  const interval = setInterval(() => {
    if (document.visibilityState === 'visible' && getSyncStatus().pending > 0 && !retryTimer) void syncNow()
  }, 60_000)

  const unsubscribe = onChange((kinds) => {
    if (kinds.includes('outbox')) void refreshCounts(userId)
  })

  void syncNow().then(() => warmCache())

  return () => {
    if (engine !== current) return
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    document.removeEventListener('visibilitychange', handleVisibility)
    clearInterval(interval)
    unsubscribe()
    stopSyncEngine()
  }
}

export function stopSyncEngine() {
  engine = null
  registerSyncHandler(null)
  resetRetry()
}

/** Pushes everything and waits; used before signing out. Returns how many changes are still queued. */
export async function flushOutbox(): Promise<number> {
  const current = engine
  if (!current) return 0
  await syncNow()
  const counts = await getOutboxCounts(current.userId)
  return counts.pending + counts.failed
}
