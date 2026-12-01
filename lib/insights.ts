import { type DateKey, diffInDays, formatDateMedium, formatDuration } from './date'
import { categoryTotals, type EntryLike, forEachTagShare, tagTotals } from './stats'
import { type CategoryOverrides, resolveCategory } from './tags'

export type HighlightTone = 'positive' | 'warning' | 'neutral'

export interface Highlight {
  id: string
  tone: HighlightTone
  title: string
  detail: string
}

const BLOCKS = [
  { label: 'Nights', start: 0, end: 6 },
  { label: 'Mornings', start: 6, end: 12 },
  { label: 'Afternoons', start: 12, end: 18 },
  { label: 'Evenings', start: 18, end: 24 },
]

/** Plain-language observations about a range of entries. */
export function buildHighlights(
  entries: readonly EntryLike[],
  overrides: CategoryOverrides,
  range: { start: DateKey; end: DateKey } | null
): Highlight[] {
  if (!entries.length) return []
  const highlights: Highlight[] = []
  const totals = categoryTotals(entries, overrides)
  const logged = entries.length

  // Best productive day
  const productiveByDay = new Map<DateKey, number>()
  for (const entry of entries) {
    forEachTagShare(entry, (tag, share) => {
      if (resolveCategory(tag, overrides) === 'productive') {
        productiveByDay.set(entry.date, (productiveByDay.get(entry.date) ?? 0) + share)
      }
    })
  }
  const bestDay = Array.from(productiveByDay.entries()).sort((a, b) => b[1] - a[1])[0]
  if (bestDay && bestDay[1] >= 1 && productiveByDay.size > 1) {
    highlights.push({
      id: 'best-day',
      tone: 'positive',
      title: `Best day: ${formatDateMedium(bestDay[0])}`,
      detail: `${formatDuration(bestDay[1])} of productive time, your highest in this range.`,
    })
  }

  // Most productive block of the day
  const blockTotals = BLOCKS.map((block) => ({ ...block, hours: 0 }))
  for (const entry of entries) {
    const block = blockTotals.find((item) => entry.hour >= item.start && entry.hour < item.end)
    if (!block) continue
    forEachTagShare(entry, (tag, share) => {
      if (resolveCategory(tag, overrides) === 'productive') block.hours += share
    })
  }
  const topBlock = [...blockTotals].sort((a, b) => b.hours - a.hours)[0]
  if (topBlock && totals.productive >= 3 && topBlock.hours / totals.productive >= 0.4) {
    highlights.push({
      id: 'best-block',
      tone: 'positive',
      title: `${topBlock.label} are your focus time`,
      detail: `${Math.round((topBlock.hours / totals.productive) * 100)}% of your productive hours happen between ${String(topBlock.start).padStart(2, '0')}:00 and ${String(topBlock.end % 24).padStart(2, '0')}:00.`,
    })
  }

  // Biggest time sink
  const wastedTag = tagTotals(entries, overrides).find((item) => item.category === 'wasted')
  if (wastedTag && wastedTag.hours >= 1) {
    highlights.push({
      id: 'time-sink',
      tone: 'warning',
      title: `${wastedTag.tag} took ${formatDuration(wastedTag.hours)}`,
      detail: `That is ${Math.round((wastedTag.hours / logged) * 100)}% of the time you logged. Worth a closer look.`,
    })
  }

  // Consistency
  if (range) {
    const days = diffInDays(range.start, range.end) + 1
    const tracked = new Set(entries.map((entry) => entry.date)).size
    if (days >= 7) {
      const ratio = tracked / days
      highlights.push({
        id: 'consistency',
        tone: ratio >= 0.7 ? 'positive' : 'neutral',
        title: `Logged ${tracked} of ${days} days`,
        detail:
          ratio >= 0.7
            ? 'Great consistency. Patterns get clearer the more days you log.'
            : 'Logging most days makes these insights far more accurate.',
      })
    }
  }

  return highlights.slice(0, 4)
}
