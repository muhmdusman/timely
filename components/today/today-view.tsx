'use client'

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/lib/auth/auth-provider'
import {
  addDays,
  type DateKey,
  endOfMonth,
  formatDateLong,
  greeting,
  isDateKey,
  parseDateKey,
  relativeDayLabel,
  startOfMonth,
  startOfWeek,
  toDateKey,
} from '@/lib/date'
import { useNow } from '@/lib/hooks/use-online'
import { useDayEntries, useEntriesInRange, useHourCounts } from '@/lib/offline/hooks'
import type { HourEntry } from '@/lib/offline/types'
import { usePreferences } from '@/lib/preferences'
import { computeStreaks, frequentTags } from '@/lib/stats'
import { BUILT_IN_TAGS, tagId } from '@/lib/tags'
import { firstName, isTypingTarget } from '@/lib/utils'
import { DayBreakdown, KpiStrip } from './day-summary'
import { DayTimeline } from './day-timeline'
import { HourEditor, type HourEditorRequest } from './hour-editor'
import { MonthCalendar } from './month-calendar'
import { NowCard } from './now-card'
import { useTagCatalog } from './tag-catalog'

const EMPTY: HourEntry[] = []

export function TodayView() {
  const user = useCurrentUser()
  const { preferences } = usePreferences()
  const catalog = useTagCatalog()
  const now = useNow(30_000)
  const today = toDateKey(now)

  const [date, setDate] = useState<DateKey>(today)
  const [view, setView] = useState(() => ({ year: now.getFullYear(), month: now.getMonth() }))
  const [editor, setEditor] = useState<HourEditorRequest | null>(null)
  const datePickerRef = useRef<HTMLInputElement>(null)

  const isToday = date === today
  const overrides = preferences.tagCategories

  const selectDate = useCallback((next: DateKey) => {
    setDate(next)
    const value = parseDateKey(next)
    setView({ year: value.getFullYear(), month: value.getMonth() })
  }, [])

  const day = useDayEntries(date)
  const dayEntries = day.data ?? EMPTY
  const dayMap = useMemo(() => new Map(dayEntries.map((entry) => [entry.hour, entry])), [dayEntries])

  const recent = useEntriesInRange({ start: addDays(today, -29), end: today }, { refresh: false })
  const recentEntries = recent.data ?? EMPTY
  const weekStart = startOfWeek(date, preferences.weekStartsOn)
  const week = useEntriesInRange({ start: weekStart, end: addDays(weekStart, 6) }, { refresh: false })
  const monthCounts = useHourCounts({ start: startOfMonth(view.year, view.month), end: endOfMonth(view.year, view.month) })
  const history = useHourCounts({ start: addDays(today, -730), end: today }, { refresh: false })

  const streak = useMemo(() => computeStreaks(Object.keys(history.data ?? {}), today), [history.data, today])

  const previousWeekEntries = useMemo(() => {
    const start = addDays(date, -7)
    const end = addDays(date, -1)
    return recentEntries.filter((entry) => entry.date >= start && entry.date <= end)
  }, [recentEntries, date])

  const quickTags = useMemo(() => {
    const frequent = frequentTags(recentEntries, 6)
    const ids = new Set(frequent.map(tagId))
    for (const item of BUILT_IN_TAGS) {
      if (frequent.length >= 6) break
      if (!ids.has(tagId(item.name))) frequent.push(item.name)
    }
    return frequent
  }, [recentEntries])

  const openEditor = useCallback(
    (hours: number[]) => {
      if (!hours.length) return
      setEditor({ session: Date.now(), date, hours: [...hours].sort((a, b) => a - b) })
    },
    [date]
  )

  // Keyboard: ← → change day, T jumps to today, N logs the current hour.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target) || document.querySelector('[aria-modal="true"]')) return
      if (event.key === 'ArrowLeft') selectDate(addDays(date, -1))
      else if (event.key === 'ArrowRight') selectDate(addDays(date, 1))
      else if (event.key.toLowerCase() === 't') selectDate(today)
      else if (event.key.toLowerCase() === 'n' && isToday) openEditor([now.getHours()])
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [date, today, isToday, now, openEditor, selectDate])

  const openPicker = () => {
    const input = datePickerRef.current
    if (!input) return
    try {
      input.showPicker()
    } catch {
      input.focus()
      input.click()
    }
  }

  const name = firstName(user.name, user.email)

  return (
    <PageContainer>
      <PageHeader
        eyebrow={formatDateLong(today)}
        title={name ? `${greeting(now)}, ${name}` : greeting(now)}
        description={isToday ? 'Log your hours as you go. Everything saves instantly, even offline.' : `Viewing ${formatDateLong(date)}`}
        actions={
          <div className="flex items-center gap-1 rounded-xl bg-card p-1 shadow-surface">
            <Button variant="ghost" size="icon-sm" onClick={() => selectDate(addDays(date, -1))} aria-label="Previous day">
              <ChevronLeft />
            </Button>
            <div className="relative">
              <Button variant="ghost" size="sm" onClick={openPicker} className="min-w-32 tabular-nums">
                <CalendarDays />
                {relativeDayLabel(date, today)}
              </Button>
              <input
                ref={datePickerRef}
                type="date"
                tabIndex={-1}
                aria-hidden
                value={date}
                onChange={(event) => {
                  if (isDateKey(event.target.value)) selectDate(event.target.value)
                }}
                className="pointer-events-none absolute inset-0 opacity-0"
              />
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => selectDate(addDays(date, 1))} aria-label="Next day">
              <ChevronRight />
            </Button>
            {!isToday ? (
              <Button variant="secondary" size="sm" onClick={() => selectDate(today)}>
                Today
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 grid-cols-1 content-start gap-6">
          {isToday ? (
            <NowCard
              date={date}
              hour={now.getHours()}
              minute={now.getMinutes()}
              entries={dayMap}
              quickTags={quickTags}
              categoryOf={catalog.categoryOf}
              timeFormat={preferences.timeFormat}
              onOpenEditor={openEditor}
            />
          ) : null}
          <KpiStrip
            dayEntries={dayEntries}
            previousWeekEntries={previousWeekEntries}
            streak={streak}
            weekEntries={week.data ?? EMPTY}
            overrides={overrides}
          />
          <DayTimeline
            key={date}
            date={date}
            entries={dayMap}
            loading={day.loading}
            now={isToday ? { hour: now.getHours(), minute: now.getMinutes() } : null}
            timeFormat={preferences.timeFormat}
            categoryOf={catalog.categoryOf}
            overrides={overrides}
            onEdit={openEditor}
          />
        </div>

        <div className="grid min-w-0 grid-cols-1 content-start gap-6 lg:sticky lg:top-6 lg:self-start">
          <MonthCalendar
            year={view.year}
            month={view.month}
            onMonthChange={(year, month) => setView({ year, month })}
            selected={date}
            onSelect={selectDate}
            counts={monthCounts.data ?? {}}
            weekStartsOn={preferences.weekStartsOn}
            today={today}
          />
          <DayBreakdown entries={dayEntries} overrides={overrides} categoryOf={catalog.categoryOf} />
          <p className="hidden text-center text-xs text-muted-foreground lg:block">
            Shortcuts: <span className="font-medium text-foreground/80">← →</span> change day ·{' '}
            <span className="font-medium text-foreground/80">T</span> today ·{' '}
            <span className="font-medium text-foreground/80">N</span> log now
          </p>
        </div>
      </div>

      <HourEditor request={editor} entries={dayMap} onClose={() => setEditor(null)} />
    </PageContainer>
  )
}
