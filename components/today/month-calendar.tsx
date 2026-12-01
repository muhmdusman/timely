'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  type DateKey,
  formatDateLong,
  formatMonthYear,
  monthGrid,
  parseDateKey,
  weekdayLabels,
  type WeekStart,
} from '@/lib/date'
import { cn } from '@/lib/utils'

export function heatClass(count: number) {
  if (!count) return 'bg-muted/70 text-foreground/75 hover:bg-muted'
  if (count < 7) return 'bg-brand/12 text-foreground hover:bg-brand/18'
  if (count < 13) return 'bg-brand/24 text-foreground hover:bg-brand/30'
  if (count < 19) return 'bg-brand/40 text-foreground hover:bg-brand/48'
  return 'bg-brand/70 text-white hover:bg-brand/78 dark:text-white'
}

export const HEAT_LEGEND = ['bg-muted', 'bg-brand/12', 'bg-brand/24', 'bg-brand/40', 'bg-brand/70']

export function MonthCalendar({
  year,
  month,
  onMonthChange,
  selected,
  onSelect,
  counts,
  weekStartsOn,
  today,
}: {
  year: number
  month: number
  onMonthChange: (year: number, month: number) => void
  selected: DateKey
  onSelect: (date: DateKey) => void
  counts: Record<DateKey, number>
  weekStartsOn: WeekStart
  today: DateKey
}) {
  const cells = monthGrid(year, month, weekStartsOn)
  const labels = weekdayLabels(weekStartsOn, 'narrow')
  const todayDate = parseDateKey(today)
  const isCurrentMonth = todayDate.getFullYear() === year && todayDate.getMonth() === month
  const loggedDays = cells.filter((cell) => cell && counts[cell]).length

  const shift = (delta: number) => {
    const next = new Date(year, month + delta, 1)
    onMonthChange(next.getFullYear(), next.getMonth())
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <h2 className="pl-1 text-[15px] font-semibold tracking-tight">{formatMonthYear(year, month)}</h2>
        <div className="flex items-center gap-0.5">
          {!isCurrentMonth ? (
            <Button variant="ghost" size="xs" onClick={() => onMonthChange(todayDate.getFullYear(), todayDate.getMonth())}>
              Today
            </Button>
          ) : null}
          <Button variant="muted" size="icon-sm" onClick={() => shift(-1)} aria-label="Previous month">
            <ChevronLeft />
          </Button>
          <Button variant="muted" size="icon-sm" onClick={() => shift(1)} aria-label="Next month">
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="px-4 pt-3 pb-4">
        <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-[11px] font-medium text-muted-foreground" aria-hidden>
          {labels.map((label, index) => (
            <span key={index}>{label}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1" role="grid" aria-label={formatMonthYear(year, month)}>
          {cells.map((cell, index) => {
            if (!cell) return <span key={`empty-${index}`} aria-hidden />
            const count = counts[cell] ?? 0
            const isSelected = cell === selected
            const isToday = cell === today
            const isFuture = cell > today
            return (
              <button
                key={cell}
                type="button"
                onClick={() => onSelect(cell)}
                aria-label={`${formatDateLong(cell)}: ${count} hours logged`}
                aria-current={isToday ? 'date' : undefined}
                aria-pressed={isSelected}
                className={cn(
                  'relative flex aspect-square items-center justify-center rounded-lg text-[13px] font-medium tabular-nums outline-none',
                  'transition-[background-color,box-shadow,scale] duration-150 active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring',
                  heatClass(count),
                  isFuture && 'opacity-45',
                  isSelected && 'ring-2 ring-foreground ring-offset-2 ring-offset-card',
                  isToday && !count && 'font-semibold text-brand-text'
                )}
              >
                {Number(cell.slice(8))}
                {isToday ? (
                  <span aria-hidden className={cn('absolute bottom-1 size-1 rounded-full', count >= 19 ? 'bg-white' : 'bg-brand')} />
                ) : null}
              </button>
            )
          })}
        </div>
        <div className="mt-3.5 flex items-center justify-between text-xs text-muted-foreground">
          <span className="tabular-nums">{loggedDays ? `${loggedDays} days logged` : 'No days logged'}</span>
          <span className="flex items-center gap-1" aria-hidden>
            Less
            {HEAT_LEGEND.map((className) => (
              <span key={className} className={cn('size-2.5 rounded-[3px]', className)} />
            ))}
            More
          </span>
        </div>
      </div>
    </Card>
  )
}
