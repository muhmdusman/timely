/**
 * Local-first repository.
 *
 * The UI reads and writes only through these functions. Every write lands in
 * IndexedDB first (so it is instant and survives going offline), records a
 * change in the outbox, notifies listeners, and asks the sync engine to push.
 */

import type { DateKey, TimeFormat, WeekStart } from '@/lib/date'
import { CATEGORIES, type CategoryId, normalizeTag, tagId, uniqueTags } from '@/lib/tags'
import { notifyChange } from './events'
import { entryKey, habitEntryKey, nextSeq, outboxKey, prefsKey, savedTagKey, uuid } from './keys'
import { scheduleSync } from './scheduler'
import { ALL_STORES, readTx, type Tx, userRange, writeTx } from './storage'
import {
  type ChangeKind,
  DEFAULT_PREFERENCES,
  type Habit,
  type HabitEntry,
  type HabitStatus,
  type HourEntry,
  type OutboxItem,
  type OutboxKind,
  type OutboxOp,
  type Preferences,
  type SavedTag,
} from './types'

export const MAX_SYNC_ATTEMPTS = 3

interface EnqueueInput {
  kind: OutboxKind
  op: OutboxOp
  userId: string
  entityKey: string
  payload: Record<string, unknown>
}

async function enqueue(tx: Tx, input: EnqueueInput) {
  const key = outboxKey(input.kind, input.entityKey)
  const existing = await tx.get<OutboxItem>('outbox', key)
  const item: OutboxItem = {
    key,
    kind: input.kind,
    op: input.op,
    userId: input.userId,
    entityKey: input.entityKey,
    payload: input.payload,
    seq: existing?.seq ?? nextSeq(),
    rev: uuid(),
    queuedAt: Date.now(),
    attempts: 0,
    status: 'pending',
    lastError: null,
  }
  await tx.put('outbox', item)
}

function afterWrite(kinds: ChangeKind[]) {
  notifyChange(kinds)
  scheduleSync()
}

function sanitizeHours(hours: readonly number[]): number[] {
  return Array.from(new Set(hours.filter((hour) => Number.isInteger(hour) && hour >= 0 && hour < 24))).sort(
    (a, b) => a - b
  )
}

function cleanDetails(details: string | null | undefined): string | null {
  const value = typeof details === 'string' ? details.trim() : ''
  return value ? value.slice(0, 2000) : null
}

function sameTags(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((tag, index) => tag === b[index])
}

function cleanTagList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return uniqueTags(value.filter((tag): tag is string => typeof tag === 'string'))
}

// ---------------------------------------------------------------------------
// Hour entries
// ---------------------------------------------------------------------------

export function getEntriesInRange(userId: string, start: DateKey, end: DateKey): Promise<HourEntry[]> {
  return readTx(['entries'], (tx) =>
    tx.getAllByIndex<HourEntry>('entries', 'user_date', { lower: [userId, start], upper: [userId, end] })
  )
}

export function getEntriesForDate(userId: string, date: DateKey): Promise<HourEntry[]> {
  return getEntriesInRange(userId, date, date)
}

export function getAllEntries(userId: string): Promise<HourEntry[]> {
  return readTx(['entries'], (tx) => tx.getAllByIndex<HourEntry>('entries', 'user_date', userRange(userId)))
}

/** Logged hours per day, read from index keys only (cheap even for long ranges). */
export async function getHourCounts(userId: string, start: DateKey, end: DateKey): Promise<Record<DateKey, number>> {
  const keys = await readTx(['entries'], (tx) =>
    tx.getKeysByIndex('entries', 'user_date', { lower: [userId, start], upper: [userId, end] })
  )
  const counts: Record<DateKey, number> = {}
  for (const key of keys) {
    const date = String(key).split('|')[1]
    if (date) counts[date] = (counts[date] ?? 0) + 1
  }
  return counts
}

export interface EntrySnapshot {
  hour: number
  entry: { tags: string[]; details: string | null } | null
}

/** Saves the same tags/details for one or more hours. Returns what was there before, for undo. */
export async function saveEntries(
  userId: string,
  date: DateKey,
  hours: readonly number[],
  input: { tags: readonly string[]; details?: string | null }
): Promise<EntrySnapshot[]> {
  const tags = uniqueTags(input.tags)
  const list = sanitizeHours(hours)
  if (!tags.length || !list.length) return []
  const details = cleanDetails(input.details)
  const now = Date.now()

  const previous = await writeTx(['entries', 'outbox'], async (tx) => {
    const snapshots: EntrySnapshot[] = []
    for (const hour of list) {
      const key = entryKey(userId, date, hour)
      const existing = await tx.get<HourEntry>('entries', key)
      snapshots.push({ hour, entry: existing ? { tags: existing.tags, details: existing.details } : null })
      const entry: HourEntry = { key, userId, date, hour, tags, details, localUpdatedAt: now }
      await tx.put('entries', entry)
      await enqueue(tx, { kind: 'entry', op: 'upsert', userId, entityKey: key, payload: { date, hour, tags, details } })
    }
    return snapshots
  })

  afterWrite(['entries', 'outbox'])
  return previous
}

export async function clearEntries(userId: string, date: DateKey, hours: readonly number[]): Promise<EntrySnapshot[]> {
  const list = sanitizeHours(hours)
  if (!list.length) return []

  const previous = await writeTx(['entries', 'outbox'], async (tx) => {
    const snapshots: EntrySnapshot[] = []
    for (const hour of list) {
      const key = entryKey(userId, date, hour)
      const existing = await tx.get<HourEntry>('entries', key)
      snapshots.push({ hour, entry: existing ? { tags: existing.tags, details: existing.details } : null })
      if (existing) await tx.delete('entries', key)
      await enqueue(tx, { kind: 'entry', op: 'delete', userId, entityKey: key, payload: { date, hour } })
    }
    return snapshots
  })

  afterWrite(['entries', 'outbox'])
  return previous
}

/** Puts hours back the way a snapshot recorded them (used by Undo). */
export async function restoreEntries(userId: string, date: DateKey, snapshots: readonly EntrySnapshot[]) {
  if (!snapshots.length) return
  const now = Date.now()
  await writeTx(['entries', 'outbox'], async (tx) => {
    for (const snapshot of snapshots) {
      const key = entryKey(userId, date, snapshot.hour)
      if (snapshot.entry && snapshot.entry.tags.length) {
        const entry: HourEntry = {
          key,
          userId,
          date,
          hour: snapshot.hour,
          tags: snapshot.entry.tags,
          details: snapshot.entry.details,
          localUpdatedAt: now,
        }
        await tx.put('entries', entry)
        await enqueue(tx, {
          kind: 'entry',
          op: 'upsert',
          userId,
          entityKey: key,
          payload: { date, hour: snapshot.hour, tags: entry.tags, details: entry.details },
        })
      } else {
        await tx.delete('entries', key)
        await enqueue(tx, { kind: 'entry', op: 'delete', userId, entityKey: key, payload: { date, hour: snapshot.hour } })
      }
    }
  })
  afterWrite(['entries', 'outbox'])
}

/** Copies a day's entries onto another day. Existing hours on the target are kept unless `overwrite`. Returns the hours written. */
export async function copyDay(
  userId: string,
  from: DateKey,
  to: DateKey,
  options: { overwrite?: boolean } = {}
): Promise<number[]> {
  if (from === to) return []
  const now = Date.now()
  const copied = await writeTx(['entries', 'outbox'], async (tx) => {
    const source = await tx.getAllByIndex<HourEntry>('entries', 'user_date', { only: [userId, from] })
    const written: number[] = []
    for (const item of source) {
      const key = entryKey(userId, to, item.hour)
      const existing = await tx.get<HourEntry>('entries', key)
      if (existing && !options.overwrite) continue
      const entry: HourEntry = {
        key,
        userId,
        date: to,
        hour: item.hour,
        tags: item.tags,
        details: item.details,
        localUpdatedAt: now,
      }
      await tx.put('entries', entry)
      await enqueue(tx, {
        kind: 'entry',
        op: 'upsert',
        userId,
        entityKey: key,
        payload: { date: to, hour: item.hour, tags: item.tags, details: item.details },
      })
      written.push(item.hour)
    }
    return written.sort((a, b) => a - b)
  })
  if (copied.length) afterWrite(['entries', 'outbox'])
  return copied
}

// ---------------------------------------------------------------------------
// Saved tags
// ---------------------------------------------------------------------------

export async function getSavedTags(userId: string): Promise<SavedTag[]> {
  const rows = await readTx(['tags'], (tx) => tx.getAllByIndex<SavedTag>('tags', 'userId', { only: userId }))
  return rows.sort((a, b) => a.createdAt - b.createdAt || a.tag.localeCompare(b.tag))
}

export async function addSavedTag(userId: string, raw: string): Promise<string | null> {
  const tag = normalizeTag(raw)
  if (!tag) return null
  const key = savedTagKey(userId, tag)
  const now = Date.now()
  const stored = await writeTx(['tags', 'outbox'], async (tx) => {
    const existing = await tx.get<SavedTag>('tags', key)
    const value = existing?.tag ?? tag
    const row: SavedTag = { key, userId, tag: value, createdAt: existing?.createdAt ?? now, localUpdatedAt: now }
    await tx.put('tags', row)
    await enqueue(tx, { kind: 'tag', op: 'upsert', userId, entityKey: key, payload: { tag: value } })
    return value
  })
  afterWrite(['tags', 'outbox'])
  return stored
}

export async function removeSavedTag(userId: string, raw: string) {
  const tag = normalizeTag(raw)
  if (!tag) return
  const key = savedTagKey(userId, tag)
  await writeTx(['tags', 'outbox'], async (tx) => {
    const existing = await tx.get<SavedTag>('tags', key)
    await tx.delete('tags', key)
    await enqueue(tx, { kind: 'tag', op: 'delete', userId, entityKey: key, payload: { tag: existing?.tag ?? tag } })
  })
  afterWrite(['tags', 'outbox'])
}

// ---------------------------------------------------------------------------
// Habits
// ---------------------------------------------------------------------------

export async function getHabits(userId: string): Promise<Habit[]> {
  const rows = await readTx(['habits'], (tx) => tx.getAllByIndex<Habit>('habits', 'userId', { only: userId }))
  return rows.sort((a, b) => a.createdAt - b.createdAt || a.title.localeCompare(b.title))
}

export async function saveHabit(
  userId: string,
  input: { id?: string; title: string; description?: string | null }
): Promise<string | null> {
  const title = input.title.trim().replace(/\s+/g, ' ').slice(0, 80)
  if (!title) return null
  const description = cleanDetails(input.description)?.slice(0, 280) ?? null
  const id = input.id ?? uuid()
  const now = Date.now()
  await writeTx(['habits', 'outbox'], async (tx) => {
    const existing = await tx.get<Habit>('habits', id)
    const habit: Habit = { id, userId, title, description, createdAt: existing?.createdAt ?? now, localUpdatedAt: now }
    await tx.put('habits', habit)
    await enqueue(tx, { kind: 'habit', op: 'upsert', userId, entityKey: id, payload: { id, title, description } })
  })
  afterWrite(['habits', 'outbox'])
  return id
}

export async function deleteHabit(userId: string, habitId: string) {
  await writeTx(['habits', 'habit_entries', 'outbox'], async (tx) => {
    await tx.delete('habits', habitId)
    const entryKeys = await tx.getKeysByIndex('habit_entries', 'habitId', { only: habitId })
    for (const key of entryKeys) await tx.delete('habit_entries', key)
    const queued = await tx.getAllByIndex<OutboxItem>('outbox', 'userId', { only: userId })
    for (const item of queued) {
      if (item.kind === 'habitEntry' && item.payload.habitId === habitId) await tx.delete('outbox', item.key)
    }
    await enqueue(tx, { kind: 'habit', op: 'delete', userId, entityKey: habitId, payload: { id: habitId } })
  })
  afterWrite(['habits', 'habitEntries', 'outbox'])
}

export function getHabitEntriesInRange(userId: string, start: DateKey, end: DateKey): Promise<HabitEntry[]> {
  return readTx(['habit_entries'], (tx) =>
    tx.getAllByIndex<HabitEntry>('habit_entries', 'user_date', { lower: [userId, start], upper: [userId, end] })
  )
}

/** Sets or clears (`status === null`) a habit check-in. */
export async function setHabitEntry(
  userId: string,
  habitId: string,
  date: DateKey,
  status: HabitStatus | null,
  note?: string | null
) {
  const key = habitEntryKey(userId, habitId, date)
  const now = Date.now()
  await writeTx(['habit_entries', 'outbox'], async (tx) => {
    if (status === null) {
      await tx.delete('habit_entries', key)
      await enqueue(tx, { kind: 'habitEntry', op: 'delete', userId, entityKey: key, payload: { habitId, date } })
      return
    }
    const existing = await tx.get<HabitEntry>('habit_entries', key)
    const value = note === undefined ? (existing?.note ?? null) : cleanDetails(note)
    const entry: HabitEntry = { key, userId, habitId, date, status, note: value, localUpdatedAt: now }
    await tx.put('habit_entries', entry)
    await enqueue(tx, {
      kind: 'habitEntry',
      op: 'upsert',
      userId,
      entityKey: key,
      payload: { habitId, date, status, note: value },
    })
  })
  afterWrite(['habitEntries', 'outbox'])
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

interface PrefsRecord {
  key: string
  userId: string
  value: Preferences
}

export function parsePreferences(value: unknown): Preferences | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const tagCategories: Record<string, CategoryId> = {}
  if (raw.tagCategories && typeof raw.tagCategories === 'object') {
    for (const [id, category] of Object.entries(raw.tagCategories as Record<string, unknown>)) {
      if (typeof category === 'string' && category in CATEGORIES) tagCategories[tagId(id)] = category as CategoryId
    }
  }
  return {
    weekStartsOn: (raw.weekStartsOn === 1 ? 1 : raw.weekStartsOn === 0 ? 0 : DEFAULT_PREFERENCES.weekStartsOn) as WeekStart,
    timeFormat: (raw.timeFormat === '12h' ? '12h' : raw.timeFormat === '24h' ? '24h' : DEFAULT_PREFERENCES.timeFormat) as TimeFormat,
    tagCategories,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  }
}

export async function getPreferences(userId: string): Promise<Preferences> {
  const record = await readTx(['meta'], (tx) => tx.get<PrefsRecord>('meta', prefsKey(userId)))
  return parsePreferences(record?.value) ?? { ...DEFAULT_PREFERENCES, tagCategories: {} }
}

export async function updatePreferences(
  userId: string,
  patch: Partial<Omit<Preferences, 'updatedAt'>>
): Promise<Preferences> {
  const next = await writeTx(['meta', 'outbox'], async (tx) => {
    const record = await tx.get<PrefsRecord>('meta', prefsKey(userId))
    const current = parsePreferences(record?.value) ?? { ...DEFAULT_PREFERENCES, tagCategories: {} }
    const value: Preferences = {
      ...current,
      ...patch,
      tagCategories: patch.tagCategories ?? current.tagCategories,
      updatedAt: Math.max(Date.now(), current.updatedAt + 1),
    }
    const row: PrefsRecord = { key: prefsKey(userId), userId, value }
    await tx.put('meta', row)
    await enqueue(tx, { kind: 'prefs', op: 'upsert', userId, entityKey: prefsKey(userId), payload: { ...value } })
    return value
  })
  afterWrite(['prefs', 'outbox'])
  return next
}

/** Merges preferences stored in the user's auth metadata (last write wins). */
export async function mergeRemotePreferences(userId: string, remote: unknown): Promise<void> {
  const remotePrefs = parsePreferences(remote)
  let changed: ChangeKind[] = []
  await writeTx(['meta', 'outbox'], async (tx) => {
    const record = await tx.get<PrefsRecord>('meta', prefsKey(userId))
    const local = parsePreferences(record?.value)
    const pending = await tx.get<OutboxItem>('outbox', outboxKey('prefs', prefsKey(userId)))
    if (pending) return
    if (remotePrefs && (!local || remotePrefs.updatedAt > local.updatedAt)) {
      const row: PrefsRecord = { key: prefsKey(userId), userId, value: remotePrefs }
      await tx.put('meta', row)
      changed = ['prefs']
      return
    }
    if (local && local.updatedAt > (remotePrefs?.updatedAt ?? 0)) {
      await enqueue(tx, { kind: 'prefs', op: 'upsert', userId, entityKey: prefsKey(userId), payload: { ...local } })
      changed = ['outbox']
    }
  })
  if (changed.length) afterWrite(changed)
}

// ---------------------------------------------------------------------------
// Outbox
// ---------------------------------------------------------------------------

export async function getOutbox(userId: string): Promise<OutboxItem[]> {
  const items = await readTx(['outbox'], (tx) => tx.getAllByIndex<OutboxItem>('outbox', 'userId', { only: userId }))
  return items.sort((a, b) => a.seq - b.seq)
}

export async function getOutboxCounts(userId: string): Promise<{ pending: number; failed: number }> {
  const items = await getOutbox(userId)
  let failed = 0
  for (const item of items) if (item.status === 'failed') failed += 1
  return { pending: items.length - failed, failed }
}

/** Removes a pushed item, unless it was edited again while the push was in flight. */
export async function completeOutboxItem(key: string, rev: string) {
  await writeTx(['outbox'], async (tx) => {
    const current = await tx.get<OutboxItem>('outbox', key)
    if (current && current.rev === rev) await tx.delete('outbox', key)
  })
}

export async function failOutboxItem(key: string, rev: string, message: string) {
  await writeTx(['outbox'], async (tx) => {
    const current = await tx.get<OutboxItem>('outbox', key)
    if (!current || current.rev !== rev) return
    const attempts = current.attempts + 1
    await tx.put('outbox', {
      ...current,
      attempts,
      status: attempts >= MAX_SYNC_ATTEMPTS ? 'failed' : 'pending',
      lastError: message.slice(0, 300),
    })
  })
}

export async function retryFailedItems(userId: string) {
  await writeTx(['outbox'], async (tx) => {
    const items = await tx.getAllByIndex<OutboxItem>('outbox', 'userId', { only: userId })
    for (const item of items) {
      if (item.status === 'failed') await tx.put('outbox', { ...item, status: 'pending', attempts: 0 })
    }
  })
  afterWrite(['outbox'])
}

/** Drops a queued change. The next pull restores the server's version. */
export async function discardOutboxItems(userId: string, keys: readonly string[]) {
  await writeTx(['outbox'], async (tx) => {
    for (const key of keys) {
      const item = await tx.get<OutboxItem>('outbox', key)
      if (item && item.userId === userId) await tx.delete('outbox', key)
    }
  })
  notifyChange(['outbox'])
}

// ---------------------------------------------------------------------------
// Server reconciliation (used by the sync engine)
// ---------------------------------------------------------------------------

export interface ServerEntryRow {
  date: string
  hour: number
  tags: unknown
  details: string | null
}

async function pendingEntityKeys(tx: Tx, userId: string, kind: OutboxKind): Promise<Set<string>> {
  const items = await tx.getAllByIndex<OutboxItem>('outbox', 'userId', { only: userId })
  return new Set(items.filter((item) => item.kind === kind).map((item) => item.entityKey))
}

/**
 * Replaces local hour entries in a range with the server's rows, keeping any
 * row that has a queued change or was edited after `fetchStartedAt`.
 */
export async function reconcileEntries(
  userId: string,
  range: { start: DateKey; end: DateKey } | null,
  rows: readonly ServerEntryRow[],
  fetchStartedAt: number
) {
  const changed = await writeTx(['entries', 'outbox'], async (tx) => {
    const local = await tx.getAllByIndex<HourEntry>(
      'entries',
      'user_date',
      range ? { lower: [userId, range.start], upper: [userId, range.end] } : userRange(userId)
    )
    const localByKey = new Map(local.map((entry) => [entry.key, entry]))
    const pending = await pendingEntityKeys(tx, userId, 'entry')
    const seen = new Set<string>()
    let dirty = false

    for (const row of rows) {
      const tags = cleanTagList(row.tags)
      if (!tags.length || !Number.isInteger(row.hour)) continue
      const key = entryKey(userId, row.date, row.hour)
      seen.add(key)
      if (pending.has(key)) continue
      const existing = localByKey.get(key)
      if (existing && existing.localUpdatedAt > fetchStartedAt) continue
      const details = row.details ? String(row.details) : null
      if (existing && sameTags(existing.tags, tags) && existing.details === details) continue
      const entry: HourEntry = { key, userId, date: row.date, hour: row.hour, tags, details, localUpdatedAt: 0 }
      await tx.put('entries', entry)
      dirty = true
    }

    for (const entry of local) {
      if (seen.has(entry.key) || pending.has(entry.key) || entry.localUpdatedAt > fetchStartedAt) continue
      await tx.delete('entries', entry.key)
      dirty = true
    }
    return dirty
  })
  if (changed) notifyChange(['entries'])
}

export async function reconcileSavedTags(userId: string, rows: readonly { tag: string }[], fetchStartedAt: number) {
  const changed = await writeTx(['tags', 'outbox'], async (tx) => {
    const local = await tx.getAllByIndex<SavedTag>('tags', 'userId', { only: userId })
    const localByKey = new Map(local.map((tag) => [tag.key, tag]))
    const pending = await pendingEntityKeys(tx, userId, 'tag')
    const seen = new Set<string>()
    let dirty = false
    let order = 0

    for (const row of rows) {
      const tag = normalizeTag(String(row.tag ?? ''))
      if (!tag) continue
      const key = savedTagKey(userId, tag)
      order += 1
      if (seen.has(key)) continue
      seen.add(key)
      if (pending.has(key)) continue
      const existing = localByKey.get(key)
      if (existing && (existing.localUpdatedAt > fetchStartedAt || existing.tag === tag)) continue
      const saved: SavedTag = { key, userId, tag, createdAt: existing?.createdAt ?? order, localUpdatedAt: 0 }
      await tx.put('tags', saved)
      dirty = true
    }

    for (const tag of local) {
      if (seen.has(tag.key) || pending.has(tag.key) || tag.localUpdatedAt > fetchStartedAt) continue
      await tx.delete('tags', tag.key)
      dirty = true
    }
    return dirty
  })
  if (changed) notifyChange(['tags'])
}

export interface ServerHabitRow {
  id: string
  title: string
  description: string | null
  created_at?: string | null
}

export async function reconcileHabits(userId: string, rows: readonly ServerHabitRow[], fetchStartedAt: number) {
  const changed = await writeTx(['habits', 'habit_entries', 'outbox'], async (tx) => {
    const local = await tx.getAllByIndex<Habit>('habits', 'userId', { only: userId })
    const localById = new Map(local.map((habit) => [habit.id, habit]))
    const pending = await pendingEntityKeys(tx, userId, 'habit')
    const seen = new Set<string>()
    let dirty = false

    for (const row of rows) {
      if (!row.id || !row.title) continue
      seen.add(row.id)
      if (pending.has(row.id)) continue
      const existing = localById.get(row.id)
      if (existing && existing.localUpdatedAt > fetchStartedAt) continue
      const createdAt = row.created_at ? Date.parse(row.created_at) || 0 : 0
      const description = row.description ?? null
      if (existing && existing.title === row.title && existing.description === description) continue
      const habit: Habit = {
        id: row.id,
        userId,
        title: row.title,
        description,
        createdAt: existing?.createdAt || createdAt,
        localUpdatedAt: 0,
      }
      await tx.put('habits', habit)
      dirty = true
    }

    for (const habit of local) {
      if (seen.has(habit.id) || pending.has(habit.id) || habit.localUpdatedAt > fetchStartedAt) continue
      await tx.delete('habits', habit.id)
      const entryKeys = await tx.getKeysByIndex('habit_entries', 'habitId', { only: habit.id })
      for (const key of entryKeys) await tx.delete('habit_entries', key)
      dirty = true
    }
    return dirty
  })
  if (changed) notifyChange(['habits', 'habitEntries'])
}

export interface ServerHabitEntryRow {
  tracker_item_id: string
  date: string
  status: string
  description: string | null
}

const HABIT_STATUSES: HabitStatus[] = ['completed', 'partial', 'not']

export async function reconcileHabitEntries(
  userId: string,
  range: { start: DateKey; end: DateKey },
  rows: readonly ServerHabitEntryRow[],
  fetchStartedAt: number
) {
  const changed = await writeTx(['habit_entries', 'outbox'], async (tx) => {
    const local = await tx.getAllByIndex<HabitEntry>('habit_entries', 'user_date', {
      lower: [userId, range.start],
      upper: [userId, range.end],
    })
    const localByKey = new Map(local.map((entry) => [entry.key, entry]))
    const pending = await pendingEntityKeys(tx, userId, 'habitEntry')
    const seen = new Set<string>()
    let dirty = false

    for (const row of rows) {
      if (!row.tracker_item_id || !HABIT_STATUSES.includes(row.status as HabitStatus)) continue
      const key = habitEntryKey(userId, row.tracker_item_id, row.date)
      if (seen.has(key)) continue
      seen.add(key)
      if (pending.has(key)) continue
      const existing = localByKey.get(key)
      if (existing && existing.localUpdatedAt > fetchStartedAt) continue
      const note = row.description ?? null
      if (existing && existing.status === row.status && existing.note === note) continue
      const entry: HabitEntry = {
        key,
        userId,
        habitId: row.tracker_item_id,
        date: row.date,
        status: row.status as HabitStatus,
        note,
        localUpdatedAt: 0,
      }
      await tx.put('habit_entries', entry)
      dirty = true
    }

    for (const entry of local) {
      if (seen.has(entry.key) || pending.has(entry.key) || entry.localUpdatedAt > fetchStartedAt) continue
      await tx.delete('habit_entries', entry.key)
      dirty = true
    }
    return dirty
  })
  if (changed) notifyChange(['habitEntries'])
}

// ---------------------------------------------------------------------------
// Sync bookkeeping and maintenance
// ---------------------------------------------------------------------------

interface SyncMetaRecord {
  key: string
  userId: string
  lastSyncedAt: number
}

const syncMetaKey = (userId: string) => `sync|${userId}`

export async function getLastSyncedAt(userId: string): Promise<number | null> {
  const record = await readTx(['meta'], (tx) => tx.get<SyncMetaRecord>('meta', syncMetaKey(userId)))
  return record?.lastSyncedAt ?? null
}

export async function setLastSyncedAt(userId: string, timestamp: number) {
  await writeTx(['meta'], async (tx) => {
    const record: SyncMetaRecord = { key: syncMetaKey(userId), userId, lastSyncedAt: timestamp }
    await tx.put('meta', record)
  })
}

/** Removes everything stored for a user on this device. */
export async function clearLocalUserData(userId: string) {
  await writeTx(ALL_STORES, async (tx) => {
    for (const key of await tx.getKeysByIndex('entries', 'user_date', userRange(userId))) await tx.delete('entries', key)
    for (const key of await tx.getKeysByIndex('habit_entries', 'user_date', userRange(userId))) {
      await tx.delete('habit_entries', key)
    }
    for (const store of ['tags', 'habits', 'outbox', 'meta'] as const) {
      for (const key of await tx.getKeysByIndex(store, 'userId', { only: userId })) await tx.delete(store, key)
    }
  })
  notifyChange(['entries', 'tags', 'habits', 'habitEntries', 'prefs', 'outbox'])
}
