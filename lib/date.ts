/**
 * Date helpers that work on local calendar days.
 *
 * Every day is identified by a `DateKey` ("YYYY-MM-DD") built from local date
 * parts. We never round-trip through `toISOString()`, which shifts days for
 * users east or west of UTC.
 */

export type DateKey = string
export type WeekStart = 0 | 1
export type TimeFormat = '12h' | '24h'

const LOCALE = 'en-US'
const DAY_MS = 86_400_000

const pad = (value: number) => String(value).padStart(2, '0')

export function toDateKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function parseDateKey(key: DateKey): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, (month || 1) - 1, day || 1)
}

export function isDateKey(value: unknown): value is DateKey {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

export function todayKey(now: Date = new Date()): DateKey {
  return toDateKey(now)
}

export function addDays(key: DateKey, amount: number): DateKey {
  const date = parseDateKey(key)
  date.setDate(date.getDate() + amount)
  return toDateKey(date)
}

function utcDay(key: DateKey): number {
  const [year, month, day] = key.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/** Whole days from `from` to `to` (positive when `to` is later). DST safe. */
export function diffInDays(from: DateKey, to: DateKey): number {
  return Math.round((utcDay(to) - utcDay(from)) / DAY_MS)
}

export function eachDay(start: DateKey, end: DateKey): DateKey[] {
  const days: DateKey[] = []
  if (start > end) return days
  let cursor = start
  // Hard cap protects the UI from pathological ranges (about 11 years).
  for (let i = 0; i < 4000 && cursor <= end; i += 1) {
    days.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return days
}

export function startOfWeek(key: DateKey, weekStartsOn: WeekStart): DateKey {
  const offset = (parseDateKey(key).getDay() - weekStartsOn + 7) % 7
  return addDays(key, -offset)
}

export function startOfMonth(year: number, month: number): DateKey {
  return toDateKey(new Date(year, month, 1))
}

export function endOfMonth(year: number, month: number): DateKey {
  return toDateKey(new Date(year, month + 1, 0))
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/** Calendar cells for a month, padded with `null` so rows have 7 cells. */
export function monthGrid(year: number, month: number, weekStartsOn: WeekStart): (DateKey | null)[] {
  const lead = (new Date(year, month, 1).getDay() - weekStartsOn + 7) % 7
  const cells: (DateKey | null)[] = Array.from({ length: lead }, () => null)
  const total = daysInMonth(year, month)
  for (let day = 1; day <= total; day += 1) {
    cells.push(toDateKey(new Date(year, month, day)))
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function weekdayLabels(weekStartsOn: WeekStart, style: 'short' | 'narrow' = 'short'): string[] {
  // 7 January 2024 was a Sunday.
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(2024, 0, 7 + ((index + weekStartsOn) % 7))
    return date.toLocaleDateString(LOCALE, { weekday: style })
  })
}

export function formatHour(hour: number, format: TimeFormat = '24h'): string {
  const value = ((hour % 24) + 24) % 24
  if (format === '24h') return `${pad(value)}:00`
  const suffix = value < 12 ? 'AM' : 'PM'
  const twelve = value % 12 === 0 ? 12 : value % 12
  return `${twelve} ${suffix}`
}

/** `end` is exclusive, so a single hour is `formatHourRange(9, 10)`. */
export function formatHourRange(start: number, end: number, format: TimeFormat = '24h'): string {
  return `${formatHour(start, format)} – ${formatHour(end, format)}`
}

export function formatDuration(hours: number): string {
  const totalMinutes = Math.round(hours * 60)
  if (totalMinutes <= 0) return '0h'
  const whole = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (whole === 0) return `${minutes}m`
  return minutes === 0 ? `${whole}h` : `${whole}h ${minutes}m`
}

/** Compact hour figure for charts and KPIs: 7, 7.5, 12.3 */
export function formatHoursShort(hours: number): string {
  if (!Number.isFinite(hours)) return '0'
  const rounded = Math.round(hours * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function formatDateLong(key: DateKey): string {
  return parseDateKey(key).toLocaleDateString(LOCALE, { weekday: 'long', month: 'long', day: 'numeric' })
}

export function formatDateMedium(key: DateKey): string {
  return parseDateKey(key).toLocaleDateString(LOCALE, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function formatDateShort(key: DateKey): string {
  return parseDateKey(key).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' })
}

export function formatDateWithYear(key: DateKey): string {
  return parseDateKey(key).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatMonthYear(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' })
}

export function relativeDayLabel(key: DateKey, today: DateKey = todayKey()): string {
  const delta = diffInDays(today, key)
  if (delta === 0) return 'Today'
  if (delta === -1) return 'Yesterday'
  if (delta === 1) return 'Tomorrow'
  return formatDateMedium(key)
}

export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const seconds = Math.round((now - timestamp) / 1000)
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days}d ago`
  return new Date(timestamp).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' })
}

export function greeting(date: Date = new Date()): string {
  const hour = date.getHours()
  if (hour < 5) return 'Up late'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export type RangePreset = 'today' | '7d' | '30d' | '90d' | 'year' | 'all' | 'custom'

export interface DateRange {
  start: DateKey
  end: DateKey
}

export const RANGE_PRESET_LABELS: Record<RangePreset, string> = {
  today: 'Today',
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
  year: '12 months',
  all: 'All time',
  custom: 'Custom',
}

/** Returns `null` for "all time". */
export function resolveRange(preset: RangePreset, custom?: DateRange, today: DateKey = todayKey()): DateRange | null {
  switch (preset) {
    case 'today':
      return { start: today, end: today }
    case '7d':
      return { start: addDays(today, -6), end: today }
    case '30d':
      return { start: addDays(today, -29), end: today }
    case '90d':
      return { start: addDays(today, -89), end: today }
    case 'year':
      return { start: addDays(today, -364), end: today }
    case 'custom':
      if (custom && custom.start && custom.end) {
        return custom.start <= custom.end ? custom : { start: custom.end, end: custom.start }
      }
      return { start: today, end: today }
    case 'all':
    default:
      return null
  }
}
