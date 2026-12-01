'use client'

import { ArrowRight, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { useCurrentUser } from '@/lib/auth/auth-provider'
import { type DateKey, formatHour, formatHourRange, type TimeFormat } from '@/lib/date'
import { restoreEntries, saveEntries } from '@/lib/offline/repo'
import type { HourEntry } from '@/lib/offline/types'
import type { CategoryId } from '@/lib/tags'
import { pluralize } from '@/lib/utils'
import { TagChip, TagPill } from './tag-chip'

const MAX_GAP_SUGGESTION = 8

/** Unlogged hours right before the current one. */
function recentGap(entries: ReadonlyMap<number, HourEntry>, currentHour: number) {
  const gap: number[] = []
  for (let hour = currentHour - 1; hour >= 0 && gap.length < MAX_GAP_SUGGESTION; hour -= 1) {
    if (entries.has(hour)) break
    gap.unshift(hour)
  }
  return gap
}

export function NowCard({
  date,
  hour,
  minute,
  entries,
  quickTags,
  categoryOf,
  timeFormat,
  onOpenEditor,
}: {
  date: DateKey
  hour: number
  minute: number
  entries: ReadonlyMap<number, HourEntry>
  quickTags: string[]
  categoryOf: (tag: string) => CategoryId
  timeFormat: TimeFormat
  onOpenEditor: (hours: number[]) => void
}) {
  const user = useCurrentUser()
  const [saving, setSaving] = useState<string | null>(null)
  const current = entries.get(hour)
  const gap = recentGap(entries, hour)
  const progress = Math.round((minute / 60) * 100)

  const quickLog = async (tag: string) => {
    setSaving(tag)
    try {
      const previous = await saveEntries(user.id, date, [hour], { tags: [tag] })
      toast.success(`Logged ${formatHour(hour, timeFormat)} as ${tag}`, {
        action: { label: 'Undo', onClick: () => void restoreEntries(user.id, date, previous) },
      })
    } finally {
      setSaving(null)
    }
  }

  return (
    <section
      aria-label="Right now"
      className="relative overflow-hidden rounded-2xl bg-card p-4 shadow-surface sm:p-5 animate-in duration-300 fade-in-0 slide-in-from-bottom-1"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-brand/10 blur-3xl dark:bg-brand/15"
      />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand/60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-brand" />
            </span>
            Right now
          </p>
          <p className="mt-1 text-xl font-semibold tracking-tight tabular-nums">{formatHourRange(hour, hour + 1, timeFormat)}</p>
        </div>
        <div className="w-28 pt-1.5 text-right">
          <div className="h-1.5 overflow-hidden rounded-full bg-foreground/8" aria-hidden>
            <div className="h-full rounded-full bg-brand transition-[width] duration-700" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">{60 - minute} min left</p>
        </div>
      </div>

      <div className="relative mt-4">
        {current ? (
          <div className="flex flex-wrap items-center gap-2">
            {current.tags.map((tag) => (
              <TagPill key={tag} tag={tag} category={categoryOf(tag)} className="h-7 text-[13px]" />
            ))}
            <Button variant="ghost" size="sm" onClick={() => onOpenEditor([hour])} className="ml-auto">
              <Pencil />
              Edit
            </Button>
          </div>
        ) : (
          <>
            <p className="mb-2.5 text-[13px] text-muted-foreground">What are you doing? One tap logs this hour.</p>
            <div className="flex flex-wrap gap-1.5">
              {quickTags.map((tag) => (
                <TagChip
                  key={tag}
                  tag={tag}
                  category={categoryOf(tag)}
                  disabled={saving !== null}
                  onClick={() => void quickLog(tag)}
                  className={saving === tag ? 'opacity-60' : undefined}
                />
              ))}
              <button
                type="button"
                onClick={() => onOpenEditor([hour])}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-foreground/25 px-3 text-[13px] text-muted-foreground transition-[background-color,color,scale] hover:bg-accent hover:text-foreground active:scale-[0.96]"
              >
                <Plus className="size-3.5" />
                More
              </button>
            </div>
          </>
        )}

        {gap.length ? (
          <button
            type="button"
            onClick={() => onOpenEditor(gap)}
            className="group mt-4 flex w-full items-center gap-3 rounded-xl bg-background/70 px-3 py-2.5 text-left text-[13px] shadow-surface transition-[background-color,scale] hover:bg-background active:scale-[0.99]"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/14 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300">
              {gap.length}
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{formatHourRange(gap[0], gap[gap.length - 1] + 1, timeFormat)}</span>{' '}
              <span className="text-muted-foreground">{gap.length === 1 ? 'isn’t logged yet' : `${pluralize(gap.length, 'hour')} not logged yet`}</span>
            </span>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </button>
        ) : null}
      </div>
    </section>
  )
}
