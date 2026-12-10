'use client'

import { CircleCheck, Copy, Ellipsis, ListChecks, NotebookPen, Plus, Trash2, X } from 'lucide-react'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { toast } from '@/components/ui/toast'
import { useCurrentUser } from '@/lib/auth/auth-provider'
import { addDays, type DateKey, formatHour, type TimeFormat } from '@/lib/date'
import { clearEntries, copyDay, restoreEntries } from '@/lib/offline/repo'
import type { HourEntry } from '@/lib/offline/types'
import { CATEGORIES, type CategoryId, dominantCategory } from '@/lib/tags'
import { clamp, cn, pluralize } from '@/lib/utils'
import { CategoryDot } from './tag-chip'

const ROW_HEIGHT = 44
const ROW_GAP = 4

interface Segment {
  start: number
  end: number
  entry: HourEntry | null
}

function sameEntry(a: HourEntry, b: HourEntry) {
  return a.tags.join('\u0000') === b.tags.join('\u0000') && (a.details ?? '') === (b.details ?? '')
}

function buildSegments(entries: ReadonlyMap<number, HourEntry>): Segment[] {
  const segments: Segment[] = []
  for (let hour = 0; hour < 24; hour += 1) {
    const entry = entries.get(hour) ?? null
    const last = segments[segments.length - 1]
    if (entry && last?.entry && last.end === hour && sameEntry(last.entry, entry)) {
      last.end = hour + 1
      continue
    }
    segments.push({ start: hour, end: hour + 1, entry })
  }
  return segments
}

function hoursBetween(a: number, b: number) {
  const start = Math.min(a, b)
  const end = Math.max(a, b)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}

function hoursOf(segment: Segment) {
  return Array.from({ length: segment.end - segment.start }, (_, index) => segment.start + index)
}

export interface DayTimelineProps {
  date: DateKey
  entries: ReadonlyMap<number, HourEntry>
  loading: boolean
  /** Set when `date` is today. */
  now: { hour: number; minute: number } | null
  timeFormat: TimeFormat
  categoryOf: (tag: string) => CategoryId
  overrides: Record<string, CategoryId>
  onEdit: (hours: number[]) => void
}

export function DayTimeline({ date, entries, loading, now, timeFormat, categoryOf, overrides, onEdit }: DayTimelineProps) {
  const user = useCurrentUser()
  const confirm = useConfirm()
  const segments = useMemo(() => buildSegments(entries), [entries])
  const logged = entries.size

  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [drag, setDrag] = useState<{ start: number; current: number } | null>(null)
  const [focusIndex, setFocusIndex] = useState(0)
  const anchor = useRef<number | null>(null)
  const suppressClick = useRef(false)
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const activeIndex = Math.min(focusIndex, segments.length - 1)
  const dragHours = drag ? hoursBetween(drag.start, drag.current) : null
  const highlighted = new Set(selectMode ? selected : (dragHours ?? []))

  // Finish a mouse drag ("paint" several hours) wherever the pointer is released.
  useEffect(() => {
    if (!drag) return
    const finish = () => {
      const range = hoursBetween(drag.start, drag.current)
      setDrag(null)
      if (range.length > 1) {
        suppressClick.current = true
        onEdit(range)
      }
    }
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    return () => {
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
  }, [drag, onEdit])

  useEffect(() => () => {
    if (longPress.current) clearTimeout(longPress.current)
  }, [])

  const hourFromPointer = (event: ReactPointerEvent) => {
    const element = (event.target as HTMLElement).closest<HTMLElement>('[data-seg-start]')
    if (!element) return null
    const start = Number(element.dataset.segStart)
    const end = Number(element.dataset.segEnd)
    const rect = element.getBoundingClientRect()
    const ratio = (event.clientY - rect.top) / Math.max(1, rect.height)
    return clamp(start + Math.floor(ratio * (end - start)), start, end - 1)
  }

  const exitSelect = () => {
    setSelectMode(false)
    setSelected([])
    anchor.current = null
  }

  const toggleSegment = (segment: Segment, extend: boolean) => {
    const hours = hoursOf(segment)
    setSelected((current) => {
      if (extend && anchor.current !== null) {
        return Array.from(new Set([...current, ...hoursBetween(anchor.current, segment.start)])).sort((a, b) => a - b)
      }
      const allSelected = hours.every((hour) => current.includes(hour))
      return allSelected
        ? current.filter((hour) => !hours.includes(hour))
        : Array.from(new Set([...current, ...hours])).sort((a, b) => a - b)
    })
    anchor.current = segment.start
  }

  const onSegmentClick = (segment: Segment, shiftKey: boolean) => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    if (loading) return
    if (selectMode) {
      toggleSegment(segment, shiftKey)
      return
    }
    if (shiftKey && anchor.current !== null) {
      onEdit(hoursBetween(anchor.current, segment.end - 1))
      return
    }
    anchor.current = segment.start
    onEdit(hoursOf(segment))
  }

  const onPointerDown = (event: ReactPointerEvent, segment: Segment) => {
    if (loading) return
    if (event.pointerType === 'mouse') {
      if (event.button !== 0 || selectMode || event.shiftKey) return
      const hour = hourFromPointer(event) ?? segment.start
      setDrag({ start: hour, current: hour })
      return
    }
    // Touch: long-press enters multi-select.
    if (longPress.current) clearTimeout(longPress.current)
    longPress.current = setTimeout(() => {
      longPress.current = null
      suppressClick.current = true
      setSelectMode(true)
      setSelected(hoursOf(segment))
      anchor.current = segment.start
      navigator.vibrate?.(12)
    }, 450)
  }

  const cancelLongPress = () => {
    if (longPress.current) {
      clearTimeout(longPress.current)
      longPress.current = null
    }
  }

  const onListPointerMove = (event: ReactPointerEvent) => {
    if (!drag) return
    const hour = hourFromPointer(event)
    if (hour !== null && hour !== drag.current) setDrag({ start: drag.start, current: hour })
  }

  const onListKeyDown = (event: ReactKeyboardEvent) => {
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[data-seg-start]') ?? [])
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (index < 0) return
    let next = index
    if (event.key === 'ArrowDown') next = Math.min(buttons.length - 1, index + 1)
    else if (event.key === 'ArrowUp') next = Math.max(0, index - 1)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = buttons.length - 1
    else if (event.key === 'Escape' && selectMode) {
      exitSelect()
      return
    } else return
    event.preventDefault()
    setFocusIndex(next)
    buttons[next]?.focus()
  }

  const copyPrevious = async () => {
    const written = await copyDay(user.id, addDays(date, -1), date)
    if (!written.length) {
      toast.info('Nothing to copy', { description: 'The previous day has no free hours to copy into this one.' })
      return
    }
    toast.success(`Copied ${pluralize(written.length, 'hour')} from the previous day`, {
      action: { label: 'Undo', onClick: () => void clearEntries(user.id, date, written) },
    })
  }

  const clearDay = async () => {
    const hours = Array.from(entries.keys())
    if (!hours.length) return
    const ok = await confirm({
      title: 'Clear this day?',
      description: `This removes ${pluralize(hours.length, 'logged hour')}. You can undo right after.`,
      confirmLabel: 'Clear day',
      destructive: true,
    })
    if (!ok) return
    const previous = await clearEntries(user.id, date, hours)
    toast(`Cleared ${pluralize(hours.length, 'hour')}`, {
      action: { label: 'Undo', onClick: () => void restoreEntries(user.id, date, previous) },
    })
  }

  const clearSelected = async () => {
    const hours = selected.filter((hour) => entries.has(hour))
    exitSelect()
    if (!hours.length) return
    const previous = await clearEntries(user.id, date, hours)
    toast(`Cleared ${pluralize(hours.length, 'hour')}`, {
      action: { label: 'Undo', onClick: () => void restoreEntries(user.id, date, previous) },
    })
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight">Timeline</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">
            {logged ? `${logged} of 24 hours logged` : 'Nothing logged yet'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant={selectMode ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
            aria-pressed={selectMode}
          >
            {selectMode ? <X /> : <ListChecks />}
            {selectMode ? 'Cancel' : 'Select'}
          </Button>
          <Menu>
            <MenuTrigger
              aria-label="Day actions"
              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-[background-color,color,scale] hover:bg-accent hover:text-foreground active:scale-[0.96] data-[state=open]:bg-accent"
            >
              <Ellipsis className="size-4" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem icon={<Copy />} onSelect={() => void copyPrevious()}>
                Copy previous day
              </MenuItem>
              <MenuItem icon={<Trash2 />} destructive disabled={!logged} onSelect={() => void clearDay()}>
                Clear day
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>

      {!logged && !loading ? (
        <p className="mx-5 mb-3 rounded-lg bg-muted/70 px-3 py-2 text-[13px] text-muted-foreground">
          <span className="hidden sm:inline">Click an hour to log it, or drag across several hours to log them together.</span>
          <span className="sm:hidden">Tap an hour to log it. Long-press to select several.</span>
        </p>
      ) : null}

      <div
        ref={listRef}
        role="list"
        aria-label="Hours of the day"
        aria-busy={loading || undefined}
        onPointerMove={onListPointerMove}
        onKeyDown={onListKeyDown}
        className={cn(
          'grid grid-cols-1 gap-1 px-3 pb-4 transition-opacity duration-200 select-none sm:px-4',
          loading && 'pointer-events-none opacity-60',
          drag && 'cursor-ns-resize'
        )}
      >
        {segments.map((segment, index) => {
          const length = segment.end - segment.start
          const entry = segment.entry
          const category = entry ? dominantCategory(entry.tags, overrides) : null
          const meta = category ? CATEGORIES[category] : null
          const containsNow = now !== null && now.hour >= segment.start && now.hour < segment.end
          const isPast = now !== null && segment.end <= now.hour
          const isSelected = hoursOf(segment).some((hour) => highlighted.has(hour))
          const height = length * ROW_HEIGHT + (length - 1) * ROW_GAP

          return (
            <div key={segment.start} role="listitem" className="grid grid-cols-[48px_minmax(0,1fr)] gap-2.5 sm:grid-cols-[56px_minmax(0,1fr)]">
              <div className="py-1.5 text-right text-xs tabular-nums" style={{ minHeight: height }}>
                <span className={cn('font-medium text-muted-foreground', containsNow && 'text-brand-text')}>
                  {formatHour(segment.start, timeFormat)}
                </span>
              </div>
              <button
                type="button"
                data-seg-start={segment.start}
                data-seg-end={segment.end}
                tabIndex={index === activeIndex ? 0 : -1}
                onFocus={() => setFocusIndex(index)}
                onClick={(event) => onSegmentClick(segment, event.shiftKey)}
                onPointerDown={(event) => onPointerDown(event, segment)}
                onPointerUp={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onContextMenu={(event) => event.preventDefault()}
                aria-label={
                  entry
                    ? `${formatHour(segment.start, timeFormat)} to ${formatHour(segment.end, timeFormat)}: ${entry.tags.join(', ')}`
                    : `Log ${formatHour(segment.start, timeFormat)}`
                }
                aria-pressed={selectMode ? isSelected : undefined}
                style={{ minHeight: height }}
                className={cn(
                  'group relative flex w-full items-start gap-2 overflow-hidden rounded-xl text-left outline-none [-webkit-touch-callout:none]',
                  'transition-[background-color,box-shadow,opacity,scale] duration-150 focus-visible:ring-[3px] focus-visible:ring-ring active:scale-[0.99]',
                  entry
                    ? cn('py-2 pr-3 pl-4', meta?.soft, 'hover:brightness-[0.98] dark:hover:brightness-110')
                    : 'border border-dashed border-border px-3 py-2.5 hover:border-foreground/20 hover:bg-accent/60',
                  !entry && isPast && 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--muted)_6px_7px)]',
                  containsNow && 'ring-1 ring-brand/50',
                  isSelected && 'ring-2 ring-foreground/80'
                )}
              >
                {entry && meta ? (
                  <>
                    <span aria-hidden className={cn('absolute inset-y-2 left-1.5 w-[3px] rounded-full', meta.bar)} />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {entry.tags.map((tag) => (
                          <span key={tag} className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-foreground">
                            <CategoryDot category={categoryOf(tag)} className="size-1.5" />
                            <span className="truncate">{tag}</span>
                          </span>
                        ))}
                        {length > 1 ? <span className="text-xs text-muted-foreground tabular-nums">{length}h</span> : null}
                      </span>
                      {entry.details ? (
                        <span className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
                          <NotebookPen className="mt-px size-3 shrink-0" />
                          <span className={cn(length > 1 ? 'line-clamp-3' : 'truncate')}>{entry.details}</span>
                        </span>
                      ) : null}
                    </span>
                  </>
                ) : (
                  <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground/0 transition-colors group-hover:text-muted-foreground group-focus-visible:text-muted-foreground max-sm:text-muted-foreground/45">
                    <Plus className="size-3.5" />
                    Log
                  </span>
                )}
                {selectMode && isSelected ? (
                  <CircleCheck className="absolute top-2 right-2 size-4 text-foreground" />
                ) : null}
                {containsNow && now ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 flex items-center"
                    style={{ top: `${((now.hour - segment.start + now.minute / 60) / length) * 100}%` }}
                  >
                    <span className="-ml-1 size-2 rounded-full bg-brand" />
                    <span className="h-px flex-1 bg-brand/60" />
                  </span>
                ) : null}
              </button>
            </div>
          )
        })}
      </div>

      {selectMode ? (
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 pb-4 md:bottom-4">
          <div className="flex items-center gap-1 rounded-full bg-foreground p-1 pl-4 text-background shadow-popover animate-in duration-200 fade-in-0 slide-in-from-bottom-2">
            <span className="mr-2 text-[13px] tabular-nums">{selected.length ? `${pluralize(selected.length, 'hour')} selected` : 'Select hours'}</span>
            <button
              type="button"
              disabled={!selected.length}
              onClick={() => {
                const hours = [...selected]
                exitSelect()
                onEdit(hours)
              }}
              className="h-8 rounded-full bg-background px-3.5 text-[13px] font-medium text-foreground transition-[opacity,scale] active:scale-[0.96] disabled:opacity-40"
            >
              Log
            </button>
            <button
              type="button"
              disabled={!selected.some((hour) => entries.has(hour))}
              onClick={() => void clearSelected()}
              className="h-8 rounded-full px-3 text-[13px] font-medium transition-[background-color,opacity] hover:bg-background/10 disabled:opacity-40"
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}
    </Card>
  )
}
