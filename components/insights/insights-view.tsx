'use client'

import { ArrowUpRight, CalendarRange, Download, Lightbulb, NotebookPen, Search, Tags, TrendingUp, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { EmptyState, SegmentedControl, Skeleton } from '@/components/ui/misc'
import { toast } from '@/components/ui/toast'
import { CategoryDot } from '@/components/today/tag-chip'
import { useTagCatalog } from '@/components/today/tag-catalog'
import {
  addDays,
  type DateKey,
  diffInDays,
  formatDateMedium,
  formatDateWithYear,
  formatDuration,
  formatHour,
  formatHourRange,
  formatHoursShort,
  RANGE_PRESET_LABELS,
  type RangePreset,
  resolveRange,
  todayKey,
} from '@/lib/date'
import { buildHighlights, type HighlightTone } from '@/lib/insights'
import { useEntriesInRange } from '@/lib/offline/hooks'
import type { HourEntry } from '@/lib/offline/types'
import { usePreferences } from '@/lib/preferences'
import { bucketTotals, type RhythmFilter, rhythmMatrix, summarize, tagTotals } from '@/lib/stats'
import { CATEGORIES } from '@/lib/tags'
import { cn, csvEscape, downloadFile, pluralize } from '@/lib/utils'
import { CategoryDonut, CategoryLegend, RhythmHeatmap, StackedBarChart, TopActivities } from './charts'

const PRESETS: RangePreset[] = ['today', '7d', '30d', '90d', 'year', 'all']
const EMPTY: HourEntry[] = []

function Stat({ label, value, unit, hint }: { label: string; value: string; unit?: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-card p-4 shadow-surface">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className="mt-2 flex items-baseline gap-1">
        <span className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{value}</span>
        {unit ? <span className="text-[13px] text-muted-foreground">{unit}</span> : null}
      </p>
      {hint ? <p className="mt-1.5 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

const HIGHLIGHT_ICON: Record<HighlightTone, typeof TrendingUp> = {
  positive: TrendingUp,
  warning: TriangleAlert,
  neutral: Lightbulb,
}

export function InsightsView() {
  const { preferences } = usePreferences()
  const catalog = useTagCatalog()
  const overrides = preferences.tagCategories
  const today = todayKey()

  const [preset, setPreset] = useState<RangePreset>('30d')
  const [custom, setCustom] = useState({ start: addDays(today, -13), end: today })
  const [rhythmFilter, setRhythmFilter] = useState<RhythmFilter>('productive')
  const [query, setQuery] = useState('')
  const [visibleDays, setVisibleDays] = useState(7)

  const range = useMemo(() => resolveRange(preset, custom, today), [preset, custom, today])
  const { data, loading } = useEntriesInRange(range)
  const entries = data ?? EMPTY

  const effectiveRange = useMemo(() => {
    if (range) return range
    if (!entries.length) return { start: today, end: today }
    let start = entries[0].date
    for (const entry of entries) if (entry.date < start) start = entry.date
    return { start, end: today }
  }, [range, entries, today])

  const summary = useMemo(() => summarize(entries, overrides), [entries, overrides])
  const tags = useMemo(() => tagTotals(entries, overrides), [entries, overrides])
  const buckets = useMemo(
    () => bucketTotals(entries, effectiveRange, overrides, preferences.weekStartsOn),
    [entries, effectiveRange, overrides, preferences.weekStartsOn]
  )
  const matrix = useMemo(() => rhythmMatrix(entries, overrides, rhythmFilter), [entries, overrides, rhythmFilter])
  const highlights = useMemo(() => buildHighlights(entries, overrides, range), [entries, overrides, range])

  const spanDays = diffInDays(effectiveRange.start, effectiveRange.end) + 1

  const byDay = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = needle
      ? entries.filter(
          (entry) =>
            entry.tags.some((tag) => tag.toLowerCase().includes(needle)) || (entry.details ?? '').toLowerCase().includes(needle)
        )
      : entries
    const groups = new Map<DateKey, HourEntry[]>()
    for (const entry of filtered) {
      const list = groups.get(entry.date)
      if (list) list.push(entry)
      else groups.set(entry.date, [entry])
    }
    return Array.from(groups.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, list]) => {
        const sorted = list.sort((a, b) => a.hour - b.hour)
        // Merge back-to-back hours with the same activity ("00:00 – 07:00 Sleep").
        const blocks: { key: string; start: number; end: number; tags: string[]; details: string | null }[] = []
        for (const entry of sorted) {
          const last = blocks[blocks.length - 1]
          if (last && last.end === entry.hour && last.tags.join('\u0000') === entry.tags.join('\u0000') && last.details === entry.details) {
            last.end = entry.hour + 1
          } else {
            blocks.push({ key: entry.key, start: entry.hour, end: entry.hour + 1, tags: entry.tags, details: entry.details })
          }
        }
        return { date, hours: sorted.length, blocks }
      })
  }, [entries, query])

  const exportCsv = () => {
    if (!entries.length) return
    const rows = [['date', 'hour', 'start', 'end', 'tags', 'categories', 'note']]
    for (const entry of [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour)) {
      rows.push([
        entry.date,
        String(entry.hour),
        formatHour(entry.hour, '24h'),
        formatHour(entry.hour + 1, '24h'),
        entry.tags.join('; '),
        entry.tags.map((tag) => CATEGORIES[catalog.categoryOf(tag)].label).join('; '),
        entry.details ?? '',
      ])
    }
    const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\n')
    downloadFile(`timely-${effectiveRange.start}-to-${effectiveRange.end}.csv`, csv, 'text/csv;charset=utf-8')
    toast.success('Exported CSV', { description: pluralize(entries.length, 'hour') })
  }

  const rangeLabel =
    preset === 'all'
      ? entries.length
        ? `Since ${formatDateWithYear(effectiveRange.start)}`
        : 'All time'
      : effectiveRange.start === effectiveRange.end
        ? formatDateWithYear(effectiveRange.start)
        : `${formatDateMedium(effectiveRange.start)} – ${formatDateMedium(effectiveRange.end)}`

  return (
    <PageContainer>
      <PageHeader
        title="Insights"
        description="Where your hours actually go, by category, activity and time of day."
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!entries.length}>
            <Download />
            Export CSV
          </Button>
        }
      />

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Seven options do not fit a phone; a native picker keeps all of them reachable. */}
        <NativeSelect
          aria-label="Date range"
          value={preset}
          onChange={(event) => setPreset(event.target.value as RangePreset)}
          className="sm:hidden"
        >
          {[...PRESETS, 'custom' as RangePreset].map((value) => (
            <option key={value} value={value}>
              {RANGE_PRESET_LABELS[value]}
            </option>
          ))}
        </NativeSelect>
        <div className="hidden overflow-x-auto no-scrollbar sm:block">
          <SegmentedControl
            ariaLabel="Date range"
            value={preset}
            onChange={setPreset}
            options={[
              ...PRESETS.map((value) => ({ value, label: RANGE_PRESET_LABELS[value] })),
              { value: 'custom' as RangePreset, label: 'Custom', icon: <CalendarRange /> },
            ]}
          />
        </div>
        <p className="text-[13px] text-muted-foreground tabular-nums">{rangeLabel}</p>
      </div>

      {preset === 'custom' ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:items-center animate-in duration-200 fade-in-0 slide-in-from-top-1">
          <Input
            type="date"
            aria-label="Start date"
            value={custom.start}
            max={custom.end}
            onChange={(event) => event.target.value && setCustom((value) => ({ ...value, start: event.target.value }))}
            className="h-9 px-2.5 sm:w-auto sm:px-3"
          />
          <span className="hidden text-muted-foreground sm:inline">to</span>
          <Input
            type="date"
            aria-label="End date"
            value={custom.end}
            min={custom.start}
            onChange={(event) => event.target.value && setCustom((value) => ({ ...value, end: event.target.value }))}
            className="h-9 px-2.5 sm:w-auto sm:px-3"
          />
        </div>
      ) : null}

      {loading && !data ? (
        <div className="mt-6 grid grid-cols-1 gap-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-[104px] rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      ) : !entries.length ? (
        <Card className="mt-6">
          <EmptyState
            icon={<TrendingUp />}
            title="No hours in this range yet"
            description="Insights fill in as you log. Try a longer range, or log a few hours on Today."
            action={
              <Button asChild>
                <Link href="/">
                  Go to Today
                  <ArrowUpRight />
                </Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Hours logged"
              value={formatHoursShort(summary.hours)}
              unit="h"
              hint={`${Math.round((summary.hours / (spanDays * 24)) * 100)}% of ${pluralize(spanDays, 'day')}`}
            />
            <Stat label="Days tracked" value={String(summary.days)} hint={`of ${pluralize(spanDays, 'day')} in range`} />
            <Stat
              label="Productive"
              value={`${Math.round(summary.productiveShare * 100)}`}
              unit="%"
              hint={`${formatDuration(summary.productiveHours)} total`}
            />
            <Stat
              label="Wasted"
              value={formatHoursShort(summary.wastedHours)}
              unit="h"
              hint={summary.hours ? `${Math.round((summary.wastedHours / summary.hours) * 100)}% of logged time` : undefined}
            />
          </div>

          {summary.totals.uncategorized >= 1 ? (
            <Link
              href="/settings#tags"
              className="group flex items-center gap-3 rounded-2xl bg-card p-4 text-[13px] shadow-surface transition-[background-color,scale] hover:bg-accent/60 active:scale-[0.995]"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Tags className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{formatDuration(summary.totals.uncategorized)} isn’t categorised yet</span>
                <span className="block text-muted-foreground">Give your custom tags a category to make these numbers complete.</span>
              </span>
              <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
          ) : null}

          {highlights.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {highlights.map((item, index) => {
                const Icon = HIGHLIGHT_ICON[item.tone]
                return (
                  <div
                    key={item.id}
                    className="flex gap-3 rounded-2xl bg-card p-4 shadow-surface animate-in fade-in-0 slide-in-from-bottom-1 fill-mode-both"
                    style={{ animationDelay: `${index * 60}ms` }}
                  >
                    <span
                      className={cn(
                        'flex size-8 shrink-0 items-center justify-center rounded-lg',
                        item.tone === 'positive' && 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
                        item.tone === 'warning' && 'bg-amber-500/14 text-amber-600 dark:text-amber-400',
                        item.tone === 'neutral' && 'bg-sky-500/12 text-sky-600 dark:text-sky-400'
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium">{item.title}</p>
                      <p className="mt-0.5 text-[13px] text-muted-foreground text-pretty">{item.detail}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : null}

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{buckets.unit === 'day' ? 'Daily' : buckets.unit === 'week' ? 'Weekly' : 'Monthly'} breakdown</CardTitle>
                <CardDescription>Logged hours split by category. Hover a bar for details.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <StackedBarChart buckets={buckets.buckets} unit={buckets.unit} />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Where your time goes</CardTitle>
                  <CardDescription>Hours with several tags are split evenly.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
                <CategoryDonut totals={summary.totals} />
                <CategoryLegend totals={summary.totals} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Top activities</CardTitle>
                  <CardDescription>{pluralize(tags.length, 'tag')} used in this range</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <TopActivities items={tags} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Daily rhythm</CardTitle>
                <CardDescription>When each kind of time tends to happen during your week.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <RhythmHeatmap
                matrix={matrix}
                filter={rhythmFilter}
                onFilterChange={setRhythmFilter}
                weekStartsOn={preferences.weekStartsOn}
                timeFormat={preferences.timeFormat}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center">
              <div>
                <CardTitle>Entries</CardTitle>
                <CardDescription>Every logged hour in this range, newest first.</CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Filter by tag or note"
                  aria-label="Filter entries"
                  className="h-9 pl-9"
                />
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-5">
              {byDay.length ? (
                byDay.slice(0, visibleDays).map((group) => (
                  <div key={group.date}>
                    <div className="mb-2 flex items-baseline justify-between">
                      <p className="text-[13px] font-medium">{formatDateMedium(group.date)}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">{pluralize(group.hours, 'hour')}</p>
                    </div>
                    <ul className="divide-y divide-border/70 overflow-hidden rounded-xl bg-background shadow-surface">
                      {group.blocks.map((block) => (
                        <li key={block.key} className="flex flex-col gap-1 px-3 py-2.5 text-[13px] sm:flex-row sm:items-start sm:gap-3">
                          <span className="shrink-0 pt-px text-xs text-muted-foreground tabular-nums sm:w-[92px]">
                            {block.end - block.start > 1
                              ? formatHourRange(block.start, block.end, preferences.timeFormat)
                              : formatHour(block.start, preferences.timeFormat)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap gap-x-3 gap-y-1">
                              {block.tags.map((tag) => (
                                <span key={tag} className="inline-flex items-center gap-1.5 font-medium">
                                  <CategoryDot category={catalog.categoryOf(tag)} className="size-1.5" />
                                  {tag}
                                </span>
                              ))}
                              {block.end - block.start > 1 ? (
                                <span className="text-xs text-muted-foreground tabular-nums">{block.end - block.start}h</span>
                              ) : null}
                            </div>
                            {block.details ? (
                              <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
                                <NotebookPen className="mt-px size-3 shrink-0" />
                                {block.details}
                              </p>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-[13px] text-muted-foreground">No entries match “{query}”.</p>
              )}
              {byDay.length > visibleDays ? (
                <Button variant="outline" className="justify-self-center" onClick={() => setVisibleDays((value) => value + 14)}>
                  Show more days
                </Button>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}
    </PageContainer>
  )
}
