import { addDays, type DateKey, diffInDays, parseDateKey, startOfWeek, toDateKey, type WeekStart } from './date'
import {
  CATEGORY_ORDER,
  type CategoryId,
  type CategoryOverrides,
  normalizeTag,
  resolveCategory,
  tagId,
} from './tags'

export interface EntryLike {
  date: DateKey
  hour: number
  tags: string[]
  details?: string | null
}

export type CategoryTotals = Record<CategoryId, number>

export function emptyTotals(): CategoryTotals {
  return { productive: 0, necessary: 0, idle: 0, wasted: 0, uncategorized: 0 }
}

/**
 * An hour with several tags is split equally between them. This keeps the
 * behaviour of the original statistics page.
 */
export function forEachTagShare(entry: EntryLike, visit: (tag: string, share: number) => void) {
  const tags = entry.tags.map(normalizeTag).filter(Boolean)
  if (!tags.length) return
  const share = 1 / tags.length
  for (const tag of tags) visit(tag, share)
}

export function categoryTotals(entries: readonly EntryLike[], overrides: CategoryOverrides): CategoryTotals {
  const totals = emptyTotals()
  for (const entry of entries) {
    forEachTagShare(entry, (tag, share) => {
      totals[resolveCategory(tag, overrides)] += share
    })
  }
  return totals
}

export interface TagTotal {
  id: string
  tag: string
  hours: number
  share: number
  category: CategoryId
}

export function tagTotals(entries: readonly EntryLike[], overrides: CategoryOverrides): TagTotal[] {
  const byId = new Map<string, { tag: string; hours: number }>()
  let total = 0
  for (const entry of entries) {
    forEachTagShare(entry, (tag, share) => {
      const id = tagId(tag)
      const current = byId.get(id)
      if (current) current.hours += share
      else byId.set(id, { tag, hours: share })
      total += share
    })
  }
  return Array.from(byId.entries())
    .map(([id, value]) => ({
      id,
      tag: value.tag,
      hours: value.hours,
      share: total > 0 ? value.hours / total : 0,
      category: resolveCategory(value.tag, overrides),
    }))
    .sort((a, b) => b.hours - a.hours || a.tag.localeCompare(b.tag))
}

export interface BucketTotals {
  /** First day of the bucket */
  key: DateKey
  /** Last day of the bucket (same as key for daily buckets) */
  end: DateKey
  total: number
  byCategory: CategoryTotals
  days: number
}

export type BucketUnit = 'day' | 'week' | 'month'

function monthStart(date: DateKey): DateKey {
  return `${date.slice(0, 7)}-01`
}

function nextMonthStart(date: DateKey): DateKey {
  const value = parseDateKey(date)
  return toDateKey(new Date(value.getFullYear(), value.getMonth() + 1, 1))
}

/** Daily buckets for short ranges, weekly for a few months, monthly beyond that. */
export function bucketTotals(
  entries: readonly EntryLike[],
  range: { start: DateKey; end: DateKey },
  overrides: CategoryOverrides,
  weekStartsOn: WeekStart
): { unit: BucketUnit; buckets: BucketTotals[] } {
  const span = diffInDays(range.start, range.end) + 1
  const unit: BucketUnit = span > 400 ? 'month' : span > 45 ? 'week' : 'day'
  const buckets = new Map<DateKey, BucketTotals>()

  const bucketKey = (date: DateKey) =>
    unit === 'day' ? date : unit === 'week' ? startOfWeek(date, weekStartsOn) : monthStart(date)

  let cursor = bucketKey(range.start)
  for (let i = 0; i < 800 && cursor <= range.end; i += 1) {
    const next = unit === 'day' ? addDays(cursor, 1) : unit === 'week' ? addDays(cursor, 7) : nextMonthStart(cursor)
    const end = addDays(next, -1)
    const clippedStart = cursor < range.start ? range.start : cursor
    const clippedEnd = end > range.end ? range.end : end
    buckets.set(cursor, {
      key: cursor,
      end,
      total: 0,
      byCategory: emptyTotals(),
      days: diffInDays(clippedStart, clippedEnd) + 1,
    })
    cursor = next
  }

  for (const entry of entries) {
    if (entry.date < range.start || entry.date > range.end) continue
    const bucket = buckets.get(bucketKey(entry.date))
    if (!bucket) continue
    forEachTagShare(entry, (tag, share) => {
      bucket.byCategory[resolveCategory(tag, overrides)] += share
      bucket.total += share
    })
  }

  return { unit, buckets: Array.from(buckets.values()) }
}

export type RhythmFilter = CategoryId | 'all'

/** 7 x 24 matrix indexed by JS weekday (0 = Sunday) and hour. */
export function rhythmMatrix(
  entries: readonly EntryLike[],
  overrides: CategoryOverrides,
  filter: RhythmFilter
): { values: number[][]; max: number } {
  const values = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0))
  let max = 0
  for (const entry of entries) {
    const weekday = parseDateKey(entry.date).getDay()
    let amount = 0
    if (filter === 'all') {
      amount = entry.tags.length ? 1 : 0
    } else {
      forEachTagShare(entry, (tag, share) => {
        if (resolveCategory(tag, overrides) === filter) amount += share
      })
    }
    if (!amount) continue
    values[weekday][entry.hour] += amount
    if (values[weekday][entry.hour] > max) max = values[weekday][entry.hour]
  }
  return { values, max }
}

export interface Summary {
  hours: number
  days: number
  avgPerTrackedDay: number
  productiveHours: number
  productiveShare: number
  wastedHours: number
  topCategory: CategoryId | null
  totals: CategoryTotals
}

export function summarize(entries: readonly EntryLike[], overrides: CategoryOverrides): Summary {
  const totals = categoryTotals(entries, overrides)
  const days = new Set(entries.map((entry) => entry.date)).size
  const hours = entries.length
  const tagged = CATEGORY_ORDER.reduce((sum, id) => sum + totals[id], 0)
  let topCategory: CategoryId | null = null
  for (const id of CATEGORY_ORDER) {
    if (totals[id] > 0 && (topCategory === null || totals[id] > totals[topCategory])) topCategory = id
  }
  return {
    hours,
    days,
    avgPerTrackedDay: days ? hours / days : 0,
    productiveHours: totals.productive,
    productiveShare: tagged ? totals.productive / tagged : 0,
    wastedHours: totals.wasted,
    topCategory,
    totals,
  }
}

export interface Streaks {
  current: number
  best: number
  loggedToday: boolean
}

/** A day counts once it has at least one logged hour. */
export function computeStreaks(dates: Iterable<DateKey>, today: DateKey): Streaks {
  const set = new Set(dates)
  const loggedToday = set.has(today)
  let current = 0
  let cursor = loggedToday ? today : addDays(today, -1)
  while (set.has(cursor) && current < 5000) {
    current += 1
    cursor = addDays(cursor, -1)
  }

  const sorted = Array.from(set).sort()
  let best = 0
  let run = 0
  let previous: DateKey | null = null
  for (const date of sorted) {
    run = previous && diffInDays(previous, date) === 1 ? run + 1 : 1
    if (run > best) best = run
    previous = date
  }
  return { current, best: Math.max(best, current), loggedToday }
}

/** Most used tags, most frequent first. */
export function frequentTags(entries: readonly EntryLike[], limit: number): string[] {
  const counts = new Map<string, { tag: string; count: number; last: string }>()
  for (const entry of entries) {
    for (const raw of entry.tags) {
      const tag = normalizeTag(raw)
      if (!tag) continue
      const id = tag.toLocaleLowerCase()
      const current = counts.get(id)
      if (current) {
        current.count += 1
        if (entry.date > current.last) current.last = entry.date
      } else {
        counts.set(id, { tag, count: 1, last: entry.date })
      }
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit)
    .map((item) => item.tag)
}
