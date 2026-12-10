'use client'

import { useState } from 'react'
import { SegmentedControl } from '@/components/ui/misc'
import { CategoryDot } from '@/components/today/tag-chip'
import {
  type DateKey,
  formatDateMedium,
  formatDateShort,
  formatDuration,
  formatHour,
  formatHoursShort,
  parseDateKey,
  type TimeFormat,
  weekdayLabels,
  type WeekStart,
} from '@/lib/date'
import type { BucketTotals, BucketUnit, CategoryTotals, RhythmFilter, TagTotal } from '@/lib/stats'
import { CATEGORIES, CATEGORY_ORDER } from '@/lib/tags'
import { cn } from '@/lib/utils'

function bucketLabel(bucket: BucketTotals, unit: BucketUnit) {
  if (unit === 'day') return formatDateMedium(bucket.key)
  if (unit === 'week') return `Week of ${formatDateShort(bucket.key)}`
  return parseDateKey(bucket.key).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

function axisLabel(bucket: BucketTotals, unit: BucketUnit) {
  const date = parseDateKey(bucket.key)
  if (unit === 'month') return date.toLocaleDateString('en-US', { month: 'short' })
  return unit === 'week' ? formatDateShort(bucket.key) : String(date.getDate())
}

function niceMax(value: number, unit: BucketUnit) {
  if (unit === 'day') return 24
  const step = unit === 'week' ? 24 : 120
  return Math.max(step, Math.ceil(value / step) * step)
}

/** Stacked bars of logged hours per day/week/month, coloured by category. */
export function StackedBarChart({ buckets, unit }: { buckets: BucketTotals[]; unit: BucketUnit }) {
  const max = niceMax(Math.max(0, ...buckets.map((bucket) => bucket.total)), unit)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(max * ratio))
  const labelEvery = Math.max(1, Math.ceil(buckets.length / (unit === 'day' ? 10 : 8)))

  return (
    <div className="flex gap-2">
      <div className="flex h-52 flex-col-reverse justify-between pb-0 text-[10px] text-muted-foreground tabular-nums" aria-hidden>
        {ticks.map((tick) => (
          <span key={tick} className="-my-1.5 leading-3">
            {tick}h
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-52">
          <div className="pointer-events-none absolute inset-0 flex flex-col-reverse justify-between" aria-hidden>
            {ticks.map((tick) => (
              <span key={tick} className="h-px w-full bg-border/70" />
            ))}
          </div>
          <div className={cn('relative flex h-full items-end', buckets.length > 60 ? 'gap-px' : 'gap-[3px]')}>
            {buckets.map((bucket, index) => {
              const parts = CATEGORY_ORDER.filter((id) => bucket.byCategory[id] > 0)
              const align = index < buckets.length / 3 ? 'left-0' : index > (buckets.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'
              return (
                <button
                  key={bucket.key}
                  type="button"
                  className="group/bar relative flex h-full min-w-0 flex-1 flex-col justify-end outline-none"
                  aria-label={`${bucketLabel(bucket, unit)}: ${formatDuration(bucket.total)} logged`}
                >
                  <span className="flex w-full flex-col-reverse overflow-hidden rounded-[4px] transition-opacity group-hover/bar:opacity-85" style={{ height: `${(bucket.total / max) * 100}%` }}>
                    {parts.map((id) => (
                      <span key={id} className={cn('w-full', CATEGORIES[id].bar)} style={{ height: `${(bucket.byCategory[id] / bucket.total) * 100}%` }} />
                    ))}
                  </span>
                  {!bucket.total ? <span className="h-[3px] w-full rounded-full bg-muted" /> : null}
                  <span
                    role="tooltip"
                    className={cn(
                      'pointer-events-none absolute bottom-full z-20 mb-2 w-44 rounded-lg bg-popover p-2.5 text-left text-xs text-popover-foreground opacity-0 shadow-popover transition-opacity duration-150',
                      'group-hover/bar:opacity-100 group-focus-visible/bar:opacity-100',
                      align
                    )}
                  >
                    <span className="block font-medium">{bucketLabel(bucket, unit)}</span>
                    <span className="mt-0.5 block text-muted-foreground tabular-nums">{formatDuration(bucket.total)} logged</span>
                    {parts.length ? (
                      <span className="mt-2 grid gap-1">
                        {parts.map((id) => (
                          <span key={id} className="flex items-center gap-1.5">
                            <CategoryDot category={id} className="size-1.5" />
                            <span className="flex-1">{CATEGORIES[id].label}</span>
                            <span className="tabular-nums">{formatHoursShort(bucket.byCategory[id])}h</span>
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="mt-2 flex text-[10px] text-muted-foreground tabular-nums" aria-hidden>
          {buckets.map((bucket, index) => (
            <span key={bucket.key} className="min-w-0 flex-1 truncate text-center">
              {index % labelEvery === 0 ? axisLabel(bucket, unit) : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Ring chart of time per category. */
export function CategoryDonut({ totals, size = 148 }: { totals: CategoryTotals; size?: number }) {
  const stroke = 16
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const total = CATEGORY_ORDER.reduce((sum, id) => sum + totals[id], 0)
  const gap = total > 0 ? 2.5 : 0
  const parts = CATEGORY_ORDER.filter((id) => totals[id] > 0)
  const segments = parts.reduce<{ id: (typeof parts)[number]; length: number; offset: number }[]>((acc, id) => {
    const previous = acc[acc.length - 1]
    const offset = previous ? previous.offset + previous.length + gap : 0
    acc.push({ id, length: Math.max(0, (totals[id] / total) * circumference - gap), offset })
    return acc
  }, [])

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label="Time by category">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-muted" />
        {segments.map((segment) => (
          <circle
            key={segment.id}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={CATEGORIES[segment.id].color}
            strokeWidth={stroke}
            strokeDasharray={`${segment.length} ${circumference}`}
            strokeDashoffset={-segment.offset}
            className="transition-[stroke-dasharray] duration-700"
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tracking-tight tabular-nums">{formatHoursShort(total)}</span>
        <span className="text-xs text-muted-foreground">hours</span>
      </div>
    </div>
  )
}

export function CategoryLegend({ totals }: { totals: CategoryTotals }) {
  const total = CATEGORY_ORDER.reduce((sum, id) => sum + totals[id], 0)
  return (
    <ul className="grid w-full min-w-0 grid-cols-1 gap-2.5">
      {CATEGORY_ORDER.filter((id) => totals[id] > 0 || id !== 'uncategorized').map((id) => (
        <li key={id} className="flex items-center gap-2.5 text-[13px]">
          <CategoryDot category={id} className="size-2.5 rounded-[4px]" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{CATEGORIES[id].label}</span>
            <span className="block truncate text-xs text-muted-foreground">{CATEGORIES[id].description}</span>
          </span>
          <span className="text-right tabular-nums">
            <span className="block font-medium">{formatDuration(totals[id])}</span>
            <span className="block text-xs text-muted-foreground">{total ? Math.round((totals[id] / total) * 100) : 0}%</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function TopActivities({ items, limit = 8 }: { items: TagTotal[]; limit?: number }) {
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? items : items.slice(0, limit)
  const top = items[0]?.hours ?? 0
  return (
    <div>
      <ul className="grid grid-cols-1 gap-2.5">
        {visible.map((item) => (
          <li key={item.id} className="grid grid-cols-1 gap-1.5">
            <div className="flex items-center gap-2 text-[13px]">
              <CategoryDot category={item.category} className="size-1.5" />
              <span className="min-w-0 flex-1 truncate font-medium">{item.tag}</span>
              <span className="text-muted-foreground tabular-nums">{formatDuration(item.hours)}</span>
              <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{Math.round(item.share * 100)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn('h-full rounded-full transition-[width] duration-700', CATEGORIES[item.category].bar)}
                style={{ width: `${top ? (item.hours / top) * 100 : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      {items.length > limit ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {expanded ? 'Show less' : `Show all ${items.length}`}
        </button>
      ) : null}
    </div>
  )
}

const RHYTHM_OPTIONS: { value: RhythmFilter; label: string }[] = [
  { value: 'all', label: 'Logged' },
  { value: 'productive', label: 'Productive' },
  { value: 'idle', label: 'Idle' },
  { value: 'wasted', label: 'Wasted' },
]

/** Weekday × hour heatmap. */
export function RhythmHeatmap({
  matrix,
  filter,
  onFilterChange,
  weekStartsOn,
  timeFormat,
}: {
  matrix: { values: number[][]; max: number }
  filter: RhythmFilter
  onFilterChange: (filter: RhythmFilter) => void
  weekStartsOn: WeekStart
  timeFormat: TimeFormat
}) {
  const labels = weekdayLabels(weekStartsOn, 'short')
  const order = Array.from({ length: 7 }, (_, index) => (index + weekStartsOn) % 7)
  const color = filter === 'all' ? 'var(--brand)' : CATEGORIES[filter].color

  return (
    <div>
      <SegmentedControl ariaLabel="Heatmap category" size="sm" value={filter} onChange={onFilterChange} options={RHYTHM_OPTIONS} />
      <div className="mt-4 overflow-x-auto no-scrollbar">
        <div className="min-w-[520px]">
          <div className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] gap-[3px]">
            <span />
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour} className="text-center text-[10px] text-muted-foreground tabular-nums">
                {hour % 6 === 0 ? formatHour(hour, timeFormat).replace(':00', '') : ''}
              </span>
            ))}
            {order.map((weekday, row) => (
              <div key={weekday} className="contents">
                <span className="self-center text-[11px] text-muted-foreground">{labels[row]}</span>
                {matrix.values[weekday].map((value, hour) => {
                  const intensity = matrix.max ? value / matrix.max : 0
                  return (
                    <span
                      key={hour}
                      title={`${labels[row]} ${formatHour(hour, timeFormat)}: ${formatHoursShort(value)}h`}
                      className="aspect-square rounded-[3px] bg-muted"
                      style={
                        intensity
                          ? { backgroundColor: `color-mix(in oklab, ${color} ${Math.round(18 + intensity * 82)}%, transparent)` }
                          : undefined
                      }
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Darker cells mean more {filter === 'all' ? 'logged' : CATEGORIES[filter].label.toLowerCase()} time at that hour.
      </p>
    </div>
  )
}

export function dayLabel(date: DateKey) {
  return formatDateMedium(date)
}
