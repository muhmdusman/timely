'use client'

import { Flame, Gauge, Sparkles, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '@/components/ui/card'
import { ProgressRing } from '@/components/ui/misc'
import { formatDuration, formatHoursShort } from '@/lib/date'
import type { HourEntry } from '@/lib/offline/types'
import { categoryTotals, tagTotals } from '@/lib/stats'
import { CATEGORIES, CATEGORY_ORDER, type CategoryId } from '@/lib/tags'
import { cn, pluralize } from '@/lib/utils'
import { CategoryDot } from './tag-chip'

function Kpi({
  label,
  value,
  unit,
  hint,
  icon,
  aside,
  className,
}: {
  label: string
  value: string
  unit?: string
  hint?: string
  icon?: ReactNode
  aside?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3 rounded-2xl bg-card p-4 shadow-surface', className)}>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground [&_svg]:size-3.5">
          {icon}
          {label}
        </p>
        <p className="mt-2 flex items-baseline gap-1">
          <span className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{value}</span>
          {unit ? <span className="text-[13px] text-muted-foreground">{unit}</span> : null}
        </p>
        {hint ? <p className="mt-1.5 truncate text-xs text-muted-foreground tabular-nums">{hint}</p> : null}
      </div>
      {aside}
    </div>
  )
}

export function KpiStrip({
  isToday,
  dayEntries,
  previousWeekEntries,
  streak,
  weekEntries,
  overrides,
}: {
  isToday: boolean
  dayEntries: HourEntry[]
  previousWeekEntries: HourEntry[]
  streak: { current: number; best: number; loggedToday: boolean }
  weekEntries: HourEntry[]
  overrides: Record<string, CategoryId>
}) {
  const logged = dayEntries.length
  const productive = categoryTotals(dayEntries, overrides).productive
  const averageProductive = categoryTotals(previousWeekEntries, overrides).productive / 7
  const delta = productive - averageProductive
  const weekTotals = categoryTotals(weekEntries, overrides)
  const weekHours = weekEntries.length
  const weekProductiveShare = weekHours ? weekTotals.productive / weekHours : 0

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Kpi
        label="Logged"
        value={String(logged)}
        unit="/ 24h"
        hint={logged === 24 ? 'Every hour logged' : `${24 - logged} hours open`}
        icon={<Timer />}
        aside={<ProgressRing value={logged} max={24} size={34} stroke={3.5} label={`${logged} of 24 hours logged`} className="-mt-0.5" />}
      />
      <Kpi
        label="Productive"
        value={formatHoursShort(productive)}
        unit="h"
        hint={
          previousWeekEntries.length
            ? `${delta >= 0 ? '+' : '−'}${formatHoursShort(Math.abs(delta))}h vs 7-day avg`
            : 'Tag work and study to track it'
        }
        icon={<Sparkles />}
      />
      <Kpi
        label="Streak"
        value={String(streak.current)}
        unit={streak.current === 1 ? 'day' : 'days'}
        hint={
          streak.current && !streak.loggedToday
            ? 'Log today to keep it going'
            : streak.best > streak.current
              ? `Best: ${pluralize(streak.best, 'day')}`
              : streak.current
                ? 'Your best run so far'
                : 'Log a day to start one'
        }
        icon={<Flame className={cn(streak.current && 'text-brand')} />}
      />
      <Kpi
        label="This week"
        value={formatHoursShort(weekHours)}
        unit="h"
        hint={weekHours ? `${Math.round(weekProductiveShare * 100)}% productive` : 'Nothing logged yet'}
        icon={<Gauge />}
      />
    </div>
  )
}

export function DayBreakdown({
  entries,
  overrides,
  categoryOf,
}: {
  entries: HourEntry[]
  overrides: Record<string, CategoryId>
  categoryOf: (tag: string) => CategoryId
}) {
  const totals = categoryTotals(entries, overrides)
  const logged = entries.length
  const tags = tagTotals(entries, overrides).slice(0, 5)
  const categories = CATEGORY_ORDER.filter((id) => totals[id] > 0)

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3 px-5 pt-4">
        <h2 className="text-[15px] font-semibold tracking-tight">Breakdown</h2>
        <span className="text-[13px] text-muted-foreground tabular-nums">{logged ? `${logged}h logged` : 'No hours yet'}</span>
      </div>
      <div className="px-5 pt-3 pb-5">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label="Share of the day by category">
          {categories.map((id) => (
            <span
              key={id}
              className={cn('h-full transition-[width] duration-500', CATEGORIES[id].bar)}
              style={{ width: `${(totals[id] / 24) * 100}%` }}
            />
          ))}
        </div>
        {logged ? (
          <>
            <ul className="mt-4 grid gap-2">
              {categories.map((id) => (
                <li key={id} className="flex items-center gap-2 text-[13px]">
                  <CategoryDot category={id} />
                  <span className="flex-1">{CATEGORIES[id].label}</span>
                  <span className="text-muted-foreground tabular-nums">{formatDuration(totals[id])}</span>
                  <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                    {Math.round((totals[id] / logged) * 100)}%
                  </span>
                </li>
              ))}
            </ul>
            {tags.length ? (
              <div className="mt-4 border-t border-border/70 pt-3.5">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Top activities</p>
                <ul className="grid gap-1.5">
                  {tags.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 text-[13px]">
                      <CategoryDot category={categoryOf(item.tag)} className="size-1.5" />
                      <span className="min-w-0 flex-1 truncate">{item.tag}</span>
                      <span className="text-muted-foreground tabular-nums">{formatDuration(item.hours)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <p className="mt-4 text-[13px] text-muted-foreground text-pretty">
            Log a few hours to see how this day splits between productive, necessary, idle and wasted time.
          </p>
        )}
      </div>
    </Card>
  )
}
