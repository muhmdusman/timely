import { addDays, type DateKey, diffInDays, toDateKey } from './date'
import type { Habit, HabitEntry, HabitStatus } from './offline/types'

export const HABIT_STATUS_META: Record<HabitStatus, { label: string; short: string; credit: number }> = {
  completed: { label: 'Done', short: 'Done', credit: 1 },
  partial: { label: 'Partly done', short: 'Partly', credit: 0.5 },
  not: { label: 'Missed', short: 'Missed', credit: 0 },
}

export const HABIT_SUGGESTIONS = [
  { title: 'Exercise', description: '30 minutes of movement' },
  { title: 'Read', description: '20 pages or 20 minutes' },
  { title: 'Meditate', description: '10 quiet minutes' },
  { title: 'Drink water', description: '8 glasses' },
  { title: 'No phone after 10pm', description: 'Wind down screen-free' },
  { title: 'Journal', description: 'Three lines about the day' },
]

export interface HabitStats {
  /** Consecutive days (ending today, or yesterday if today is open) marked done or partly done. */
  streak: number
  best: number
  /** Credit over the last 30 days (or since the habit was created), 0..1. */
  rate: number
  lastDays: (HabitStatus | null)[]
}

export function habitStats(habit: Habit, byDate: ReadonlyMap<DateKey, HabitEntry>, today: DateKey, lastDaysCount = 7): HabitStats {
  const kept = (date: DateKey) => {
    const status = byDate.get(date)?.status
    return status === 'completed' || status === 'partial'
  }

  let streak = 0
  let cursor = kept(today) ? today : addDays(today, -1)
  while (kept(cursor) && streak < 3650) {
    streak += 1
    cursor = addDays(cursor, -1)
  }

  const dates = Array.from(byDate.keys()).sort()
  let best = 0
  let run = 0
  let previous: DateKey | null = null
  for (const date of dates) {
    if (!kept(date)) {
      run = 0
      previous = date
      continue
    }
    run = previous && kept(previous) && diffInDays(previous, date) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    previous = date
  }

  const created = habit.createdAt ? toDateKey(new Date(habit.createdAt)) : addDays(today, -29)
  const windowStart = created > addDays(today, -29) ? created : addDays(today, -29)
  const windowDays = Math.max(1, diffInDays(windowStart, today) + 1)
  let credit = 0
  for (let i = 0; i < windowDays; i += 1) {
    const status = byDate.get(addDays(windowStart, i))?.status
    if (status) credit += HABIT_STATUS_META[status].credit
  }

  const lastDays = Array.from({ length: lastDaysCount }, (_, index) => {
    const date = addDays(today, index - lastDaysCount + 1)
    return byDate.get(date)?.status ?? null
  })

  return { streak, best: Math.max(best, streak), rate: Math.min(1, credit / windowDays), lastDays }
}
