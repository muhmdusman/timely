import type { DateKey, TimeFormat, WeekStart } from '@/lib/date'
import type { CategoryId } from '@/lib/tags'

/** One logged hour. Mirrors a row of `hour_entries`. */
export interface HourEntry {
  key: string
  userId: string
  date: DateKey
  hour: number
  tags: string[]
  details: string | null
  /** Local clock time of the last local edit. 0 for rows that came from the server. */
  localUpdatedAt: number
}

/** A reusable tag. Mirrors a row of `user_predefined_tags`. */
export interface SavedTag {
  key: string
  userId: string
  tag: string
  createdAt: number
  localUpdatedAt: number
}

/** A habit. Mirrors a row of `tracker_items`. */
export interface Habit {
  id: string
  userId: string
  title: string
  description: string | null
  createdAt: number
  localUpdatedAt: number
}

export type HabitStatus = 'completed' | 'partial' | 'not'

/** A habit check-in for one day. Mirrors a row of `tracker_entries`. */
export interface HabitEntry {
  key: string
  userId: string
  habitId: string
  date: DateKey
  status: HabitStatus
  note: string | null
  localUpdatedAt: number
}

export interface Preferences {
  weekStartsOn: WeekStart
  timeFormat: TimeFormat
  /** tagId -> category */
  tagCategories: Record<string, CategoryId>
  /** Wall clock time of the last change, used for last-write-wins across devices */
  updatedAt: number
}

export const DEFAULT_PREFERENCES: Preferences = {
  weekStartsOn: 0,
  timeFormat: '24h',
  tagCategories: {},
  updatedAt: 0,
}

export type OutboxKind = 'entry' | 'tag' | 'habit' | 'habitEntry' | 'prefs'
export type OutboxOp = 'upsert' | 'delete'

/**
 * A change waiting to be pushed to Supabase. There is at most one item per
 * entity: a newer edit replaces the queued one but keeps its position.
 */
export interface OutboxItem {
  key: string
  kind: OutboxKind
  op: OutboxOp
  userId: string
  entityKey: string
  payload: Record<string, unknown>
  /** Ordering key. Kept from the first queued change so dependencies stay in order. */
  seq: number
  /** Changes on every edit. Used to avoid dropping an edit made while a push was in flight. */
  rev: string
  queuedAt: number
  attempts: number
  status: 'pending' | 'failed'
  lastError: string | null
}

export type ChangeKind = 'entries' | 'tags' | 'habits' | 'habitEntries' | 'prefs' | 'outbox'

export type StorageMode = 'indexeddb' | 'memory'
