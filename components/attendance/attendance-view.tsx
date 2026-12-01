'use client'

import { Check, ClipboardCopy, RotateCcw, Search, ShieldAlert, UserCheck, UserX } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { EmptyState } from '@/components/ui/misc'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth/auth-provider'
import { formatDateLong, todayKey } from '@/lib/date'
import { cn } from '@/lib/utils'

const STUDENTS = [
  'ABDUL HASEEB',
  'AMNA AJMAL MALIK',
  'ATIKA NADEEM',
  'DAUD SULTAN ABBASI',
  'FAIZAN ALI',
  'FATIMA TU ZAHRA',
  'Farhan Younas',
  'HAFIZA TOOBA NOOR',
  'HAJIRA SHOUKAT',
  'IFRAH HAYAT',
  'JAWAD MUSTAFA',
  'KASHMALA SHAH NAWAZ CHEEMA',
  'Laiba Khan',
  'MAHNOOR FAISAL',
  'MAIRA AMIR',
  'MANAHIL INAM',
  'MARIA',
  'MOHAMMAD RAFAY',
  'MUHAMMAD MUHADDIS',
  'MUHAMMAD USMAN',
  'MUHAMMAD ABDULLAH NADIR',
  'MUHAMMAD EHSAN IFTIKHAR',
  'MUHAMMAD HAMZA MUSTAFA',
  'MUHAMMAD RAYYAN ADIL',
  'MUQADDAS NOOR',
  'Muhammad Haziq',
  'NABIHA MURTAZA',
  'NABILA ALI QADRI',
  'PARNIA HASSAN SHAH',
  'QATREENA IJAZ',
  'RAHIMA MARYAM',
  'RAZI UR REHMAN',
  'SAAD UMAIR',
  'SARAH RUMAN MASOOD',
  'WARDA BILAL',
  'ZAINAB ALISHA ARSHAD',
  'ZUNAIRAH KOMAIL',
]

const storageKey = (date: string) => `timely.attendance.${date}`

function loadPresent(date: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey(date))
    const value = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(value) ? value.filter((name): name is string => STUDENTS.includes(name as string)) : []
  } catch {
    return []
  }
}

/** Admin-only helper: mark who is present and copy the absent list. Stored on this device for the day. */
export function AttendanceView() {
  const { isAdmin } = useAuth()
  const date = todayKey()
  const [present, setPresent] = useState<string[]>(() => (typeof window === 'undefined' ? [] : loadPresent(date)))
  const [query, setQuery] = useState('')
  const [showAbsent, setShowAbsent] = useState(false)

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey(date), JSON.stringify(present))
    } catch {
      // Storage unavailable; marks still work for this session.
    }
  }, [present, date])

  const presentSet = useMemo(() => new Set(present), [present])
  const absent = STUDENTS.filter((name) => !presentSet.has(name))
  const filtered = STUDENTS.map((name, index) => ({ name, index })).filter(({ name }) =>
    name.toLowerCase().includes(query.trim().toLowerCase())
  )

  if (!isAdmin) {
    return (
      <PageContainer>
        <Card>
          <EmptyState
            icon={<ShieldAlert />}
            title="This page is for admins"
            description="Your account doesn’t have access to the attendance helper."
            action={
              <Button asChild>
                <Link href="/">Back to Today</Link>
              </Button>
            }
          />
        </Card>
      </PageContainer>
    )
  }

  const toggle = (name: string) => {
    setShowAbsent(false)
    setPresent((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]))
  }

  const copyAbsent = async () => {
    try {
      await navigator.clipboard.writeText(absent.join('\n'))
      toast.success(`Copied ${absent.length} names`)
    } catch {
      toast.error('Could not copy to the clipboard')
    }
  }

  return (
    <PageContainer className="max-w-4xl">
      <PageHeader
        eyebrow={formatDateLong(date)}
        title="Attendance"
        description={`Mark who is present. ${STUDENTS.length} students. Saved on this device for today.`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setPresent([...STUDENTS])}>
              <UserCheck />
              Mark all present
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPresent([])}>
              <RotateCcw />
              Reset
            </Button>
          </>
        }
      />

      <div className="mt-6 grid grid-cols-3 gap-3">
        {[
          { label: 'Present', value: present.length, className: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Absent', value: absent.length, className: 'text-rose-600 dark:text-rose-400' },
          { label: 'Total', value: STUDENTS.length, className: '' },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl bg-card p-4 shadow-surface">
            <p className="text-[13px] text-muted-foreground">{item.label}</p>
            <p className={cn('mt-1.5 text-2xl font-semibold tracking-tight tabular-nums', item.className)}>{item.value}</p>
          </div>
        ))}
      </div>

      <Card className="mt-6 overflow-hidden">
        <div className="flex flex-col gap-3 px-5 pt-4 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[15px] font-semibold tracking-tight">Students</h2>
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search names" aria-label="Search students" className="h-9 pl-9" />
          </div>
        </div>
        <ul className="grid divide-y divide-border/70 sm:grid-cols-2 sm:divide-y-0">
          {filtered.map(({ name, index }) => {
            const isPresent = presentSet.has(name)
            return (
              <li key={name}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isPresent}
                  onClick={() => toggle(name)}
                  className="flex w-full items-center gap-3 px-5 py-2.5 text-left text-[13px] transition-colors hover:bg-accent/60"
                >
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-md border transition-[background-color,border-color]',
                      isPresent ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-input bg-background'
                    )}
                  >
                    {isPresent ? <Check className="size-3.5" strokeWidth={3} /> : null}
                  </span>
                  <span className="w-6 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                  <span className={cn('min-w-0 flex-1 truncate', isPresent ? 'font-medium' : 'text-foreground/85')}>{name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </Card>

      <div className="mt-6 flex flex-wrap gap-2">
        <Button onClick={() => setShowAbsent(true)}>
          <UserX />
          Show absent list
        </Button>
      </div>

      {showAbsent ? (
        <Card className="mt-4 animate-in duration-200 fade-in-0 slide-in-from-bottom-1">
          {absent.length ? (
            <>
              <div className="flex items-center justify-between gap-3 px-5 pt-4">
                <h2 className="text-[15px] font-semibold tracking-tight">Absent ({absent.length})</h2>
                <Button variant="outline" size="sm" onClick={() => void copyAbsent()}>
                  <ClipboardCopy />
                  Copy names
                </Button>
              </div>
              <ol className="grid gap-1 px-5 pt-3 pb-5 text-[13px] sm:grid-cols-2">
                {absent.map((name, index) => (
                  <li key={name} className="flex gap-2">
                    <span className="w-6 text-muted-foreground tabular-nums">{index + 1}.</span>
                    {name}
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <EmptyState icon={<UserCheck />} title="Perfect attendance" description="Everyone is present today." />
          )}
        </Card>
      ) : null}
    </PageContainer>
  )
}
