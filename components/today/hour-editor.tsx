'use client'

import { CloudOff, Plus, Search, Trash2 } from 'lucide-react'
import { type KeyboardEvent as ReactKeyboardEvent, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Kbd, Switch } from '@/components/ui/misc'
import { toast } from '@/components/ui/toast'
import { useCurrentUser } from '@/lib/auth/auth-provider'
import { type DateKey, formatDateLong, formatHour, formatHourRange, type TimeFormat } from '@/lib/date'
import { useOnline } from '@/lib/hooks/use-online'
import { addSavedTag, clearEntries, restoreEntries, saveEntries } from '@/lib/offline/repo'
import type { HourEntry } from '@/lib/offline/types'
import { usePreferences } from '@/lib/preferences'
import { CATEGORIES, CATEGORY_ORDER, normalizeTag, TAG_MAX_LENGTH, tagId, uniqueTags } from '@/lib/tags'
import { cn, pluralize } from '@/lib/utils'
import { type CatalogTag, useTagCatalog } from './tag-catalog'
import { TagChip, TagPill } from './tag-chip'

export interface HourEditorRequest {
  /** Changes on every open so the form starts fresh. */
  session: number
  date: DateKey
  hours: number[]
}

function isContiguous(hours: readonly number[]) {
  return hours.every((hour, index) => index === 0 || hour === hours[index - 1] + 1)
}

function describeHours(hours: readonly number[], format: TimeFormat) {
  if (!hours.length) return ''
  if (hours.length === 1) return formatHourRange(hours[0], hours[0] + 1, format)
  if (isContiguous(hours)) return `${formatHourRange(hours[0], hours[hours.length - 1] + 1, format)} · ${hours.length} hours`
  return pluralize(hours.length, 'hour')
}

export function HourEditor({
  request,
  onClose,
  entries,
}: {
  request: HourEditorRequest | null
  onClose: () => void
  entries: ReadonlyMap<number, HourEntry>
}) {
  const [open, setOpen] = useState(false)
  const [lastSession, setLastSession] = useState<number | null>(null)
  const [liveHours, setLiveHours] = useState<number[]>([])
  if (request && request.session !== lastSession) {
    setLastSession(request.session)
    setLiveHours(request.hours)
    setOpen(true)
  }
  const { preferences } = usePreferences()
  const hours = liveHours.length ? liveHours : (request?.hours ?? [])

  const close = () => {
    setOpen(false)
    onClose()
  }

  return (
    <Dialog
      open={open && Boolean(request)}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title={describeHours(hours, preferences.timeFormat) || 'Log time'}
      description={request ? formatDateLong(request.date) : undefined}
      size="lg"
      bodyClassName="pb-0"
    >
      {request ? (
        <EditorForm key={request.session} request={request} entries={entries} onDone={close} onHoursChange={setLiveHours} />
      ) : null}
    </Dialog>
  )
}

function EditorForm({
  request,
  entries,
  onDone,
  onHoursChange,
}: {
  request: HourEditorRequest
  entries: ReadonlyMap<number, HourEntry>
  onDone: () => void
  onHoursChange: (hours: number[]) => void
}) {
  const user = useCurrentUser()
  const online = useOnline()
  const catalog = useTagCatalog()
  const { preferences } = usePreferences()
  const format = preferences.timeFormat
  const searchRef = useRef<HTMLInputElement>(null)

  const initialHours = request.hours
  const rangeMode = isContiguous(initialHours)

  const [initial] = useState(() => {
    const existing = initialHours.map((hour) => entries.get(hour)).filter((entry): entry is HourEntry => Boolean(entry))
    if (!existing.length) return { tags: [] as string[], details: '', mixed: false }
    const first = existing[0]
    const same = existing.every(
      (entry) => entry.tags.join('\u0000') === first.tags.join('\u0000') && (entry.details ?? '') === (first.details ?? '')
    )
    if (!same) return { tags: [] as string[], details: '', mixed: true }
    return { tags: first.tags, details: first.details ?? '', mixed: existing.length !== initialHours.length }
  })

  const [from, setFrom] = useState(initialHours[0] ?? 0)
  const [to, setTo] = useState((initialHours[initialHours.length - 1] ?? 0) + 1)
  const [tags, setTags] = useState<string[]>(initial.tags)
  const [details, setDetails] = useState(initial.details)
  const [query, setQuery] = useState('')
  const [rememberNew, setRememberNew] = useState(true)
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null)

  const rangeOf = (start: number, end: number) => Array.from({ length: Math.max(1, end - start) }, (_, index) => start + index)
  const hours = rangeMode ? rangeOf(from, to) : initialHours
  const existingHours = hours.filter((hour) => entries.has(hour))

  const selectedIds = new Set(tags.map(tagId))
  const normalizedQuery = normalizeTag(query)
  const queryId = normalizedQuery.toLocaleLowerCase()
  const exactMatch = queryId ? catalog.byId.get(queryId) : undefined

  const visible = (tag: CatalogTag) => !queryId || tag.id.includes(queryId)
  const newTags = uniqueTags(tags).filter((tag) => !catalog.byId.has(tagId(tag)))

  const toggle = (tag: string) => {
    const id = tagId(tag)
    setTags((current) => (current.some((item) => tagId(item) === id) ? current.filter((item) => tagId(item) !== id) : [...current, tag]))
  }

  const addQuery = () => {
    if (!normalizedQuery) return
    if (exactMatch) {
      if (!selectedIds.has(exactMatch.id)) setTags((current) => [...current, exactMatch.tag])
    } else if (!selectedIds.has(queryId)) {
      setTags((current) => [...current, normalizedQuery.slice(0, TAG_MAX_LENGTH)])
    }
    setQuery('')
    searchRef.current?.focus()
  }

  const save = async () => {
    const finalTags = uniqueTags(normalizedQuery && !selectedIds.has(queryId) ? [...tags, exactMatch?.tag ?? normalizedQuery] : tags)
    if (!finalTags.length || busy) return
    setBusy('save')
    try {
      const previous = await saveEntries(user.id, request.date, hours, { tags: finalTags, details })
      if (rememberNew) {
        for (const tag of finalTags) {
          if (!catalog.byId.has(tagId(tag))) await addSavedTag(user.id, tag)
        }
      }
      onDone()
      toast.success(hours.length === 1 ? `Logged ${formatHour(hours[0], format)}` : `Logged ${pluralize(hours.length, 'hour')}`, {
        description: finalTags.join(', '),
        action: { label: 'Undo', onClick: () => void restoreEntries(user.id, request.date, previous) },
      })
    } catch (error) {
      setBusy(null)
      toast.error('Could not save', { description: error instanceof Error ? error.message : String(error) })
    }
  }

  const clear = async () => {
    if (!existingHours.length || busy) return
    setBusy('clear')
    try {
      const previous = await clearEntries(user.id, request.date, existingHours)
      onDone()
      toast(`Cleared ${pluralize(existingHours.length, 'hour')}`, {
        action: { label: 'Undo', onClick: () => void restoreEntries(user.id, request.date, previous) },
      })
    } catch (error) {
      setBusy(null)
      toast.error('Could not clear', { description: error instanceof Error ? error.message : String(error) })
    }
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      void save()
    }
  }

  const canSave = tags.length > 0 || Boolean(normalizedQuery)
  const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform)

  return (
    <div onKeyDown={onKeyDown} className="grid grid-cols-1 gap-5">
      {rangeMode ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" htmlFor="editor-from">
            <NativeSelect
              id="editor-from"
              value={from}
              onChange={(event) => {
                const next = Number(event.target.value)
                const end = to <= next ? next + 1 : to
                setFrom(next)
                setTo(end)
                onHoursChange(rangeOf(next, end))
              }}
            >
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {formatHour(hour, format)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Until" htmlFor="editor-to">
            <NativeSelect
              id="editor-to"
              value={to}
              onChange={(event) => {
                const end = Number(event.target.value)
                setTo(end)
                onHoursChange(rangeOf(from, end))
              }}
            >
              {Array.from({ length: 24 - from }, (_, index) => from + index + 1).map((hour) => (
                <option key={hour} value={hour}>
                  {hour === 24 ? (format === '24h' ? '24:00' : 'Midnight') : formatHour(hour, format)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      ) : null}

      {initial.mixed ? (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-[13px] text-amber-800 dark:text-amber-200">
          Some of these hours already have different activities. Saving replaces them.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            data-autofocus
            value={query}
            maxLength={TAG_MAX_LENGTH}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
                event.preventDefault()
                addQuery()
              }
            }}
            placeholder="Search or add a tag"
            aria-label="Search or add a tag"
            className="pl-9"
            enterKeyHint="done"
          />
        </div>

        {tags.length ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Selected tags">
            {tags.map((tag) => (
              <TagPill key={tagId(tag)} tag={tag} category={catalog.categoryOf(tag)} onRemove={() => toggle(tag)} />
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-muted-foreground">Pick one or more activities. Shared hours are split evenly in Insights.</p>
        )}

        <div className="grid grid-cols-1 gap-3.5">
          {CATEGORY_ORDER.map((categoryId) => {
            const list = catalog.byCategory[categoryId].filter(visible)
            if (!list.length) return null
            return (
              <div key={categoryId}>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">{CATEGORIES[categoryId].label}</p>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((item) => (
                    <TagChip
                      key={item.id}
                      tag={item.tag}
                      category={item.category}
                      selected={selectedIds.has(item.id)}
                      onClick={() => toggle(item.tag)}
                    />
                  ))}
                </div>
              </div>
            )
          })}
          {normalizedQuery && !exactMatch ? (
            <button
              type="button"
              onClick={addQuery}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-full border border-dashed border-foreground/25 px-3 text-[13px] text-foreground transition-[background-color,scale] hover:bg-accent active:scale-[0.96]"
            >
              <Plus className="size-3.5" />
              Add “{normalizedQuery.slice(0, TAG_MAX_LENGTH)}”
            </button>
          ) : null}
        </div>

        {newTags.length ? (
          <label className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-[13px]">
            <span>
              Save {newTags.length === 1 ? `“${newTags[0]}”` : `${newTags.length} new tags`} for next time
            </span>
            <Switch checked={rememberNew} onCheckedChange={setRememberNew} aria-label="Save new tags for next time" />
          </label>
        ) : null}
      </div>

      <Field label="Note" htmlFor="editor-note" hint="Optional. Add context you’ll want to remember.">
        <Textarea
          id="editor-note"
          rows={2}
          maxLength={2000}
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          placeholder="What exactly were you doing?"
        />
      </Field>

      <div className="sticky bottom-0 z-10 -mx-5 mt-1 flex flex-col-reverse gap-2 border-t border-border/70 bg-popover/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:-mx-6 sm:flex-row sm:items-center sm:px-6 sm:pb-3">
        <div className="flex items-center gap-2 sm:mr-auto">
          {existingHours.length ? (
            <Button variant="destructive-ghost" size="sm" onClick={() => void clear()} loading={busy === 'clear'}>
              {busy === 'clear' ? null : <Trash2 />}
              Clear {existingHours.length > 1 ? pluralize(existingHours.length, 'hour') : 'hour'}
            </Button>
          ) : null}
          {!online ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <CloudOff className="size-3.5" /> Saves on this device, syncs later
            </span>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={onDone}>
            Cancel
          </Button>
          <Button className={cn('flex-1 sm:flex-none')} onClick={() => void save()} disabled={!canSave} loading={busy === 'save'}>
            Save
            <Kbd className="hidden border-white/20 bg-white/10 text-current shadow-none sm:inline-flex dark:border-black/10 dark:bg-black/5">
              {isMac ? '⌘↵' : 'Ctrl ↵'}
            </Kbd>
          </Button>
        </div>
      </div>
    </div>
  )
}
