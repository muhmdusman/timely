'use client'

import {
  Check,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Flame,
  ListChecks,
  Minus,
  NotebookPen,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { type FormEvent, useMemo, useState } from 'react'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Textarea } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { EmptyState, ProgressRing, Skeleton } from '@/components/ui/misc'
import { toast } from '@/components/ui/toast'
import { useCurrentUser } from '@/lib/auth/auth-provider'
import {
  addDays,
  type DateKey,
  formatDateLong,
  formatDateShort,
  parseDateKey,
  relativeDayLabel,
  todayKey,
} from '@/lib/date'
import { HABIT_STATUS_META, HABIT_SUGGESTIONS, habitStats } from '@/lib/habits'
import { useHabitEntries, useHabits } from '@/lib/offline/hooks'
import { deleteHabit, saveHabit, setHabitEntry } from '@/lib/offline/repo'
import type { Habit, HabitEntry, HabitStatus } from '@/lib/offline/types'
import { cn, pluralize } from '@/lib/utils'

const STATUS_STYLES: Record<HabitStatus, { active: string; cell: string; icon: typeof Check }> = {
  completed: {
    active: 'bg-emerald-500 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]',
    cell: 'bg-emerald-500',
    icon: Check,
  },
  partial: { active: 'bg-amber-400 text-amber-950', cell: 'bg-amber-400', icon: Minus },
  not: { active: 'bg-rose-500 text-white', cell: 'bg-rose-500/80', icon: X },
}

const STATUS_ORDER: HabitStatus[] = ['completed', 'partial', 'not']

interface EditorState {
  session: number
  habit: Habit | null
}

export function HabitsView() {
  const user = useCurrentUser()
  const confirm = useConfirm()
  const today = todayKey()
  const [date, setDate] = useState<DateKey>(today)
  const [windowEnd, setWindowEnd] = useState<DateKey>(today)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [noteFor, setNoteFor] = useState<{ habit: Habit; entry: HabitEntry | undefined } | null>(null)

  const habits = useHabits()
  const list = habits.data ?? []
  const historyStart = addDays(today, -89)
  const entriesQuery = useHabitEntries({
    start: historyStart < addDays(windowEnd, -6) ? historyStart : addDays(windowEnd, -6),
    end: today > windowEnd ? today : windowEnd,
  })
  const entries = entriesQuery.data

  const byHabit = useMemo(() => {
    const map = new Map<string, Map<DateKey, HabitEntry>>()
    for (const entry of entries ?? []) {
      let inner = map.get(entry.habitId)
      if (!inner) {
        inner = new Map()
        map.set(entry.habitId, inner)
      }
      inner.set(entry.date, entry)
    }
    return map
  }, [entries])

  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(windowEnd, index - 6))
  const shiftWindow = (days: number) => {
    const end = addDays(windowEnd, days)
    setWindowEnd(end)
    setDate(end > today ? today : end)
  }

  const doneOn = (day: DateKey) =>
    list.reduce((sum, habit) => {
      const status = byHabit.get(habit.id)?.get(day)?.status
      return sum + (status ? HABIT_STATUS_META[status].credit : 0)
    }, 0)

  const setStatus = async (habit: Habit, status: HabitStatus) => {
    const current = byHabit.get(habit.id)?.get(date)?.status
    const next = current === status ? null : status
    await setHabitEntry(user.id, habit.id, date, next)
    if (next !== 'completed' || date !== today) return
    const map = new Map(byHabit.get(habit.id) ?? [])
    map.set(date, { key: '', userId: user.id, habitId: habit.id, date, status: 'completed', note: null, localUpdatedAt: 0 })
    const { streak } = habitStats(habit, map, today)
    if ([3, 7, 14, 21, 30, 50, 100, 365].includes(streak)) {
      toast.success(`${streak}-day streak on “${habit.title}”`, { description: 'Nice work. Keep it going.' })
    }
  }

  const remove = async (habit: Habit) => {
    const ok = await confirm({
      title: `Delete “${habit.title}”?`,
      description: 'Its check-in history is deleted too. This cannot be undone.',
      confirmLabel: 'Delete habit',
      destructive: true,
    })
    if (!ok) return
    await deleteHabit(user.id, habit.id)
    toast(`Deleted “${habit.title}”`)
  }

  const addSuggestion = async (title: string, description: string) => {
    await saveHabit(user.id, { title, description })
    toast.success(`Added “${title}”`)
  }

  const completedToday = doneOn(date)

  return (
    <PageContainer>
      <PageHeader
        title="Habits"
        description="Small daily routines, tracked alongside your hours."
        actions={
          <Button onClick={() => setEditor({ session: Date.now(), habit: null })}>
            <Plus />
            New habit
          </Button>
        }
      />

      <Card className="mt-6 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="text-[13px] font-medium">
            {formatDateShort(weekDays[0])} – {formatDateShort(weekDays[6])}
          </p>
          <div className="flex items-center gap-0.5">
            {date !== today || windowEnd !== today ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setDate(today)
                  setWindowEnd(today)
                }}
              >
                Today
              </Button>
            ) : null}
            <Button variant="muted" size="icon-sm" aria-label="Previous 7 days" onClick={() => shiftWindow(-7)}>
              <ChevronLeft />
            </Button>
            <Button variant="muted" size="icon-sm" aria-label="Next 7 days" onClick={() => shiftWindow(7)} disabled={windowEnd >= today}>
              <ChevronRight />
            </Button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {weekDays.map((day) => {
            const selected = day === date
            const future = day > today
            const credit = doneOn(day)
            return (
              <button
                key={day}
                type="button"
                onClick={() => setDate(day)}
                disabled={future}
                aria-pressed={selected}
                aria-label={`${formatDateLong(day)}: ${credit} of ${list.length} habits`}
                className={cn(
                  'flex flex-col items-center gap-1.5 rounded-xl py-2 text-xs outline-none transition-[background-color,box-shadow,scale] active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-ring',
                  selected ? 'bg-background shadow-surface' : 'hover:bg-background/60',
                  future && 'opacity-50'
                )}
              >
                <span className="text-muted-foreground">{parseDateKey(day).toLocaleDateString('en-US', { weekday: 'narrow' })}</span>
                <ProgressRing value={credit} max={Math.max(1, list.length)} size={34} stroke={3} color="var(--cat-productive)">
                  <span className={cn('text-[12px] font-semibold tabular-nums', day === today && 'text-brand-text')}>
                    {parseDateKey(day).getDate()}
                  </span>
                </ProgressRing>
              </button>
            )
          })}
        </div>
      </Card>

      {habits.loading && !habits.data ? (
        <div className="mt-6 grid grid-cols-1 gap-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : !list.length ? (
        <Card className="mt-6">
          <EmptyState
            icon={<ListChecks />}
            title="Build routines that stick"
            description="Add a habit, then check it off each day as done, partly done or missed. Works offline too."
            action={
              <Button onClick={() => setEditor({ session: Date.now(), habit: null })}>
                <Plus />
                Create a habit
              </Button>
            }
          />
          <div className="border-t border-border/70 px-5 py-4">
            <p className="mb-2.5 text-xs font-medium text-muted-foreground">Or start with one of these</p>
            <div className="flex flex-wrap gap-1.5">
              {HABIT_SUGGESTIONS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => void addSuggestion(item.title, item.description)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] transition-[background-color,scale] hover:bg-accent active:scale-[0.96]"
                >
                  <Plus className="size-3.5 text-muted-foreground" />
                  {item.title}
                </button>
              ))}
            </div>
          </div>
        </Card>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="overflow-hidden">
            <div className="flex items-baseline justify-between gap-3 px-5 pt-4 pb-2">
              <h2 className="text-[15px] font-semibold tracking-tight">{relativeDayLabel(date, today)}</h2>
              <p className="text-[13px] text-muted-foreground tabular-nums">
                {completedToday} of {pluralize(list.length, 'habit')} done
              </p>
            </div>
            <ul className="divide-y divide-border/70">
              {list.map((habit) => {
                const map = byHabit.get(habit.id) ?? new Map<DateKey, HabitEntry>()
                const entry = map.get(date)
                const stats = habitStats(habit, map, today)
                return (
                  <li key={habit.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[14px] font-medium">{habit.title}</p>
                        {stats.streak > 0 ? (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-brand/12 px-1.5 py-0.5 text-[11px] font-semibold text-brand-text tabular-nums">
                            <Flame className="size-3" />
                            {stats.streak}
                          </span>
                        ) : null}
                      </div>
                      {habit.description ? <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{habit.description}</p> : null}
                      {entry?.note ? (
                        <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                          <NotebookPen className="size-3 shrink-0" />
                          {entry.note}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex rounded-[10px] bg-muted p-[3px]" role="group" aria-label={`${habit.title} status`}>
                        {STATUS_ORDER.map((status) => {
                          const style = STATUS_STYLES[status]
                          const Icon = style.icon
                          const active = entry?.status === status
                          return (
                            <button
                              key={status}
                              type="button"
                              aria-pressed={active}
                              onClick={() => void setStatus(habit, status)}
                              className={cn(
                                'inline-flex h-8 items-center gap-1 rounded-[7px] px-2.5 text-xs font-medium outline-none',
                                'transition-[background-color,color,box-shadow,scale] duration-150 active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring',
                                active ? style.active : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'
                              )}
                            >
                              <Icon className="size-3.5" strokeWidth={2.5} />
                              {HABIT_STATUS_META[status].short}
                            </button>
                          )
                        })}
                      </div>
                      <Menu>
                        <MenuTrigger
                          aria-label={`More actions for ${habit.title}`}
                          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-[background-color,color] hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
                        >
                          <Ellipsis className="size-4" />
                        </MenuTrigger>
                        <MenuContent align="end">
                          <MenuItem icon={<NotebookPen />} onSelect={() => setNoteFor({ habit, entry })} disabled={!entry}>
                            {entry?.note ? 'Edit note' : 'Add note'}
                          </MenuItem>
                          <MenuItem icon={<Pencil />} onSelect={() => setEditor({ session: Date.now(), habit })}>
                            Edit habit
                          </MenuItem>
                          <MenuItem icon={<Trash2 />} destructive onSelect={() => void remove(habit)}>
                            Delete
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </div>
                  </li>
                )
              })}
            </ul>
          </Card>

          <Card className="self-start">
            <div className="px-5 pt-4">
              <h2 className="text-[15px] font-semibold tracking-tight">Consistency</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">Last 14 days · completion over 30 days</p>
            </div>
            <ul className="grid grid-cols-1 gap-4 px-5 pt-4 pb-5">
              {list.map((habit) => {
                const stats = habitStats(habit, byHabit.get(habit.id) ?? new Map(), today, 14)
                return (
                  <li key={habit.id}>
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="truncate font-medium">{habit.title}</span>
                      <span className="text-muted-foreground tabular-nums">{Math.round(stats.rate * 100)}%</span>
                    </div>
                    <div className="mt-2 grid grid-cols-14 gap-[3px]" aria-hidden>
                      {stats.lastDays.map((status, index) => (
                        <span key={index} className={cn('h-4 rounded-[3px]', status ? STATUS_STYLES[status].cell : 'bg-muted')} />
                      ))}
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                      {stats.streak ? `${pluralize(stats.streak, 'day')} streak` : 'No current streak'} · best {stats.best}
                    </p>
                  </li>
                )
              })}
            </ul>
          </Card>
        </div>
      )}

      <HabitEditor
        state={editor}
        onClose={() => setEditor(null)}
        onSave={async (input) => {
          const id = await saveHabit(user.id, input)
          if (id) toast.success(input.id ? 'Habit updated' : `Added “${input.title.trim()}”`)
        }}
      />
      <NoteEditor
        target={noteFor}
        date={date}
        onClose={() => setNoteFor(null)}
        onSave={async (habit, entry, note) => {
          if (!entry) return
          await setHabitEntry(user.id, habit.id, date, entry.status, note)
        }}
      />
    </PageContainer>
  )
}

function HabitEditor({
  state,
  onClose,
  onSave,
}: {
  state: EditorState | null
  onClose: () => void
  onSave: (input: { id?: string; title: string; description: string | null }) => Promise<void>
}) {
  return (
    <Dialog
      open={Boolean(state)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={state?.habit ? 'Edit habit' : 'New habit'}
      description="Keep it small and specific. You can mark it partly done on busy days."
      size="sm"
    >
      {state ? <HabitForm key={state.session} habit={state.habit} onCancel={onClose} onSave={onSave} onDone={onClose} /> : null}
    </Dialog>
  )
}

function HabitForm({
  habit,
  onCancel,
  onSave,
  onDone,
}: {
  habit: Habit | null
  onCancel: () => void
  onSave: (input: { id?: string; title: string; description: string | null }) => Promise<void>
  onDone: () => void
}) {
  const [title, setTitle] = useState(habit?.title ?? '')
  const [description, setDescription] = useState(habit?.description ?? '')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    await onSave({ id: habit?.id, title, description: description || null })
    setBusy(false)
    onDone()
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4">
      <Field label="Name" htmlFor="habit-title">
        <Input
          id="habit-title"
          data-autofocus
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Read 20 pages"
          required
        />
      </Field>
      <Field label="Details" htmlFor="habit-description" hint="Optional">
        <Textarea
          id="habit-description"
          rows={2}
          maxLength={280}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="When, where or how much"
        />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={busy} disabled={!title.trim()}>
          {habit ? 'Save changes' : 'Create habit'}
        </Button>
      </div>
    </form>
  )
}

function NoteEditor({
  target,
  date,
  onClose,
  onSave,
}: {
  target: { habit: Habit; entry: HabitEntry | undefined } | null
  date: DateKey
  onClose: () => void
  onSave: (habit: Habit, entry: HabitEntry | undefined, note: string) => Promise<void>
}) {
  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={target ? `${target.habit.title} · note` : 'Note'}
      description={formatDateLong(date)}
      size="sm"
    >
      {target ? (
        <NoteForm key={`${target.habit.id}:${date}`} initial={target.entry?.note ?? ''} onCancel={onClose} onSave={async (note) => {
          await onSave(target.habit, target.entry, note)
          onClose()
        }} />
      ) : null}
    </Dialog>
  )
}

function NoteForm({ initial, onCancel, onSave }: { initial: string; onCancel: () => void; onSave: (note: string) => Promise<void> }) {
  const [note, setNote] = useState(initial)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void onSave(note)
      }}
      className="grid grid-cols-1 gap-4"
    >
      <Textarea data-autofocus rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="How did it go?" aria-label="Note" />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save note</Button>
      </div>
    </form>
  )
}
