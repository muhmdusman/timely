'use client'

import {
  Check,
  Copy,
  Database,
  Download,
  FileBraces,
  Github,
  HardDrive,
  LogOut,
  MessageSquare,
  Monitor,
  MonitorDown,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { usePWA } from '@/components/pwa/pwa-provider'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { useShellActions } from '@/components/shell/shell-actions'
import { describeSync } from '@/components/shell/sync-indicator'
import { useSignOut } from '@/components/shell/use-sign-out'
import { useTheme } from '@/components/theme/theme-provider'
import { CategoryDot } from '@/components/today/tag-chip'
import { useTagCatalog } from '@/components/today/tag-catalog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm'
import { Input, NativeSelect } from '@/components/ui/input'
import { Avatar, SegmentedControl } from '@/components/ui/misc'
import { toast } from '@/components/ui/toast'
import { useCurrentUser } from '@/lib/auth/auth-provider'
import { APP_VERSION, GITHUB_URL } from '@/lib/config'
import { formatDateWithYear, formatHour, formatRelativeTime, toDateKey } from '@/lib/date'
import { useNow, useOnline } from '@/lib/hooks/use-online'
import { useStorageHealth, useSyncStatus } from '@/lib/offline/hooks'
import {
  addSavedTag,
  clearLocalUserData,
  getAllEntries,
  getHabitEntriesInRange,
  getHabits,
  getOutboxCounts,
  getSavedTags,
  removeSavedTag,
  retryFailedItems,
} from '@/lib/offline/repo'
import { pullEntries, syncNow, warmCache } from '@/lib/offline/sync'
import { usePreferences } from '@/lib/preferences'
import { CATEGORIES, CATEGORY_ORDER, type CategoryId, isBuiltInTag, normalizeTag, resolveCategory, TAG_MAX_LENGTH, tagId } from '@/lib/tags'
import { cn, csvEscape, downloadFile, pluralize } from '@/lib/utils'

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="mb-3">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p> : null}
      </div>
      <Card className="divide-y divide-border/70 px-5">{children}</Card>
    </section>
  )
}

function Row({ label, description, children, className }: { label: ReactNode; description?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between', className)}>
      <div className="min-w-0">
        <p className="text-[14px] font-medium">{label}</p>
        {description ? <p className="mt-0.5 text-[13px] text-muted-foreground text-pretty">{description}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  )
}

function formatBytes(bytes: number | undefined) {
  if (!bytes) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}

const SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'tags', label: 'Tags & categories' },
  { id: 'sync', label: 'Offline & sync' },
  { id: 'data', label: 'Your data' },
  { id: 'about', label: 'About' },
]

export function SettingsView() {
  return (
    <PageContainer className="max-w-5xl">
      <PageHeader title="Settings" description="Personalise Timely and manage your data on this device." />
      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-8 grid gap-0.5">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-lg px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="grid min-w-0 grid-cols-1 gap-10">
          <ProfileSection />
          <AppearanceSection />
          <TagsSection />
          <SyncSection />
          <DataSection />
          <AboutSection />
        </div>
      </div>
    </PageContainer>
  )
}

function ProfileSection() {
  const user = useCurrentUser()
  const { signOut, busy } = useSignOut()
  const [copied, setCopied] = useState(false)

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(user.id)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('Could not copy to the clipboard')
    }
  }

  return (
    <Section id="profile" title="Profile" description="Your Timely account.">
      <div className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
        <Avatar src={user.avatarUrl} name={user.name ?? user.email} className="size-14 text-base" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold tracking-tight">{user.name ?? user.email?.split('@')[0]}</p>
          <p className="truncate text-[13px] text-muted-foreground">{user.email}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {user.provider ? <Badge variant="outline">{user.provider === 'google' ? 'Google' : user.provider === 'email' ? 'Email' : user.provider}</Badge> : null}
            {user.createdAt ? <Badge variant="outline">Member since {formatDateWithYear(toDateKey(new Date(user.createdAt)))}</Badge> : null}
          </div>
        </div>
        <Button variant="outline" onClick={() => void signOut()} loading={busy}>
          {busy ? null : <LogOut />}
          Sign out
        </Button>
      </div>
      <Row label="User ID" description="Share this if you report a problem.">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <code className="min-w-0 truncate rounded-md bg-muted px-2 py-1 font-mono text-xs sm:max-w-[220px]">{user.id}</code>
          <Button variant="ghost" size="icon-sm" onClick={() => void copyId()} aria-label="Copy user ID" className="shrink-0">
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
      </Row>
    </Section>
  )
}

function AppearanceSection() {
  const { theme, setTheme } = useTheme()
  const { preferences, update } = usePreferences()
  return (
    <Section id="appearance" title="Appearance" description="These sync to your other devices, except the theme.">
      <Row label="Theme" description="Follow your system or pick one.">
        <SegmentedControl
          ariaLabel="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'light', label: 'Light', icon: <Sun /> },
            { value: 'dark', label: 'Dark', icon: <Moon /> },
            { value: 'system', label: 'System', icon: <Monitor /> },
          ]}
        />
      </Row>
      <Row label="Time format" description={`Hours look like ${formatHour(14, preferences.timeFormat)}.`}>
        <SegmentedControl
          ariaLabel="Time format"
          value={preferences.timeFormat}
          onChange={(timeFormat) => void update({ timeFormat })}
          options={[
            { value: '24h', label: '24-hour' },
            { value: '12h', label: '12-hour' },
          ]}
        />
      </Row>
      <Row label="Week starts on" description="Used by the calendar, habits and weekly totals.">
        <SegmentedControl
          ariaLabel="Week starts on"
          value={String(preferences.weekStartsOn) as '0' | '1'}
          onChange={(value) => void update({ weekStartsOn: value === '1' ? 1 : 0 })}
          options={[
            { value: '0', label: 'Sunday' },
            { value: '1', label: 'Monday' },
          ]}
        />
      </Row>
    </Section>
  )
}

function TagsSection() {
  const user = useCurrentUser()
  const catalog = useTagCatalog()
  const { preferences, setTagCategory } = usePreferences()
  const confirm = useConfirm()
  const [name, setName] = useState('')
  const [category, setCategory] = useState<CategoryId>('productive')

  const add = async (event: FormEvent) => {
    event.preventDefault()
    const tag = normalizeTag(name)
    if (!tag) return
    const saved = await addSavedTag(user.id, tag.slice(0, TAG_MAX_LENGTH))
    if (!saved) return
    if (resolveCategory(saved, preferences.tagCategories) !== category) await setTagCategory(tagId(saved), category)
    setName('')
    toast.success(`Saved “${saved}”`)
  }

  const remove = async (tag: string) => {
    const ok = await confirm({
      title: `Remove “${tag}” from your tags?`,
      description: 'Hours you already logged with it keep the tag.',
      confirmLabel: 'Remove',
      destructive: true,
    })
    if (!ok) return
    await removeSavedTag(user.id, tag)
    toast(`Removed “${tag}”`)
  }

  return (
    <Section
      id="tags"
      title="Tags & categories"
      description="Every tag belongs to a category. Categories power the productive / wasted split in Insights."
    >
      <form onSubmit={add} className="flex flex-col gap-2 py-4 sm:flex-row">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={TAG_MAX_LENGTH}
          placeholder="New tag, e.g. Gym"
          aria-label="New tag name"
          className="sm:flex-1"
        />
        <NativeSelect value={category} onChange={(event) => setCategory(event.target.value as CategoryId)} aria-label="Category for the new tag" className="sm:w-44">
          {CATEGORY_ORDER.map((id) => (
            <option key={id} value={id}>
              {CATEGORIES[id].label}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" disabled={!normalizeTag(name)}>
          <Plus />
          Add tag
        </Button>
      </form>
      <ul className="divide-y divide-border/70">
        {catalog.tags.map((item) => (
          <li key={item.id} className="flex items-center gap-2 py-2.5 sm:gap-3">
            <CategoryDot category={item.category} />
            <span className="min-w-0 flex-1 truncate text-[14px]">{item.tag}</span>
            {item.builtIn ? <Badge variant="outline" className="hidden sm:inline-flex">Built-in</Badge> : null}
            <NativeSelect
              value={item.category}
              onChange={(event) => void setTagCategory(item.id, event.target.value as CategoryId)}
              aria-label={`Category for ${item.tag}`}
              className="h-8 w-[7.5rem] shrink-0 pl-2.5 text-[13px] sm:w-36 sm:pl-3 sm:text-[13px]"
            >
              {CATEGORY_ORDER.map((id) => (
                <option key={id} value={id}>
                  {CATEGORIES[id].label}
                </option>
              ))}
            </NativeSelect>
            {item.saved && !isBuiltInTag(item.tag) ? (
              <Button variant="muted" size="icon-sm" onClick={() => void remove(item.tag)} aria-label={`Remove ${item.tag}`}>
                <Trash2 />
              </Button>
            ) : (
              <span className="hidden size-8 shrink-0 sm:block" aria-hidden />
            )}
          </li>
        ))}
      </ul>
    </Section>
  )
}

function SyncSection() {
  const user = useCurrentUser()
  const status = useSyncStatus()
  const online = useOnline()
  const health = useStorageHealth()
  const now = useNow(30_000)
  const confirm = useConfirm()
  const { openSync } = useShellActions()
  const summary = describeSync(status, online)
  const [storage, setStorage] = useState<{ usage?: number; quota?: number; persisted?: boolean } | null>(null)
  const [storageVersion, setStorageVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const api = navigator.storage
      if (!api) return
      const [estimate, persisted] = await Promise.all([
        api.estimate?.().catch(() => undefined),
        api.persisted?.().catch(() => undefined),
      ])
      if (!cancelled) setStorage({ usage: estimate?.usage, quota: estimate?.quota, persisted })
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [storageVersion])

  const persist = async () => {
    const granted = await navigator.storage?.persist?.().catch(() => false)
    setStorageVersion((value) => value + 1)
    if (granted) toast.success('Storage is now persistent', { description: 'The browser won’t clear Timely’s offline data to save space.' })
    else toast.info('The browser declined', { description: 'Installing Timely as an app usually allows persistent storage.' })
  }

  const clearDevice = async () => {
    const counts = await getOutboxCounts(user.id)
    const queued = counts.pending + counts.failed
    const ok = await confirm({
      title: 'Clear Timely data on this device?',
      description: queued
        ? `${pluralize(queued, 'change')} haven’t synced yet and will be lost. Everything else is re-downloaded from your account.`
        : 'Your data stays in your account and is downloaded again when you’re online.',
      confirmLabel: 'Clear device data',
      destructive: true,
    })
    if (!ok) return
    await clearLocalUserData(user.id)
    setStorageVersion((value) => value + 1)
    toast.success('Cleared local data')
    if (navigator.onLine) void warmCache({ force: true })
  }

  return (
    <Section id="sync" title="Offline & sync" description="Timely saves on this device first and syncs in the background.">
      <Row label={summary.headline} description={summary.detail}>
        <Button variant="outline" size="sm" onClick={openSync}>
          Details
        </Button>
        <Button size="sm" onClick={() => void syncNow()} disabled={!online} loading={status.phase === 'syncing'}>
          {status.phase === 'syncing' ? null : <RefreshCw />}
          Sync now
        </Button>
      </Row>
      <Row
        label="Last synced"
        description={status.lastSyncedAt ? formatRelativeTime(status.lastSyncedAt, now.getTime()) : 'Not synced from this device yet'}
      >
        {status.failed ? (
          <Button variant="outline" size="sm" onClick={() => void retryFailedItems(user.id).then(() => syncNow())}>
            Retry {pluralize(status.failed, 'failed change')}
          </Button>
        ) : (
          <Badge variant={status.pending ? 'warning' : 'success'}>{status.pending ? `${status.pending} pending` : 'Up to date'}</Badge>
        )}
      </Row>
      <Row
        label="Storage on this device"
        description={
          health.mode === 'memory'
            ? 'Offline storage is blocked in this browser mode, so data lives only in this tab.'
            : storage?.usage !== undefined
              ? `${formatBytes(storage.usage)} used${storage.persisted ? ' · persistent' : ' · may be cleared by the browser when space is low'}`
              : 'IndexedDB'
        }
      >
        {storage?.persisted ? (
          <Badge variant="success">
            <ShieldCheck />
            Persistent
          </Badge>
        ) : health.mode !== 'memory' ? (
          <Button variant="outline" size="sm" onClick={() => void persist()}>
            <HardDrive />
            Keep data on this device
          </Button>
        ) : null}
      </Row>
      <Row label="Clear data on this device" description="Removes the offline copy. Your account keeps everything that has synced.">
        <Button variant="destructive-ghost" size="sm" onClick={() => void clearDevice()}>
          <Trash2 />
          Clear
        </Button>
      </Row>
    </Section>
  )
}

function DataSection() {
  const user = useCurrentUser()
  const online = useOnline()
  const catalog = useTagCatalog()
  const { preferences } = usePreferences()
  const [busy, setBusy] = useState<'csv' | 'json' | null>(null)

  const collect = async () => {
    if (online) await pullEntries(null, { force: true })
    return getAllEntries(user.id)
  }

  const exportCsv = async () => {
    setBusy('csv')
    try {
      const entries = (await collect()).sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour)
      const rows = [['date', 'hour', 'start', 'end', 'tags', 'categories', 'note']]
      for (const entry of entries) {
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
      downloadFile(`timely-hours-${toDateKey(new Date())}.csv`, rows.map((row) => row.map(csvEscape).join(',')).join('\n'), 'text/csv;charset=utf-8')
      toast.success('Exported your hours', { description: pluralize(entries.length, 'hour') })
    } finally {
      setBusy(null)
    }
  }

  const exportJson = async () => {
    setBusy('json')
    try {
      const [entries, tags, habits] = await Promise.all([collect(), getSavedTags(user.id), getHabits(user.id)])
      const habitEntries = await getHabitEntriesInRange(user.id, '0000-01-01', '9999-12-31')
      const backup = {
        app: 'timely',
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        user: { id: user.id, email: user.email },
        preferences,
        hours: entries.map(({ date, hour, tags: entryTags, details }) => ({ date, hour, tags: entryTags, details })),
        savedTags: tags.map((tag) => tag.tag),
        habits: habits.map(({ id, title, description }) => ({ id, title, description })),
        habitCheckIns: habitEntries.map(({ habitId, date, status, note }) => ({ habitId, date, status, note })),
      }
      downloadFile(`timely-backup-${toDateKey(new Date())}.json`, JSON.stringify(backup, null, 2), 'application/json')
      toast.success('Downloaded a full backup')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section id="data" title="Your data" description="Your data is yours. Export it any time, even offline.">
      <Row label="Hours as CSV" description="Opens in Excel, Numbers or Google Sheets.">
        <Button variant="outline" size="sm" onClick={() => void exportCsv()} loading={busy === 'csv'}>
          {busy === 'csv' ? null : <Download />}
          Download CSV
        </Button>
      </Row>
      <Row label="Full backup" description="Hours, tags, habits and preferences as JSON.">
        <Button variant="outline" size="sm" onClick={() => void exportJson()} loading={busy === 'json'}>
          {busy === 'json' ? null : <FileBraces />}
          Download JSON
        </Button>
      </Row>
      {!online ? (
        <Row label="Offline export" description="You’re offline, so exports include what’s stored on this device." className="text-muted-foreground">
          <Database className="size-4 text-muted-foreground" />
        </Row>
      ) : null}
    </Section>
  )
}

function AboutSection() {
  const { canInstall, isInstalled, updateAvailable, applyUpdate } = usePWA()
  const { openFeedback, openInstall } = useShellActions()
  return (
    <Section id="about" title="About" description="Open source and built to respect your time.">
      <Row label="App" description={isInstalled ? 'Installed on this device' : 'Install for a full-screen app that works offline.'}>
        {updateAvailable ? (
          <Button size="sm" onClick={applyUpdate}>
            Update now
          </Button>
        ) : isInstalled ? (
          <Badge variant="success">Installed</Badge>
        ) : (
          <Button variant="outline" size="sm" onClick={openInstall}>
            <MonitorDown />
            {canInstall ? 'Install' : 'How to install'}
          </Button>
        )}
      </Row>
      <Row label="Feedback" description="Found a bug or have an idea? It goes straight to the maker.">
        <Button variant="outline" size="sm" onClick={openFeedback}>
          <MessageSquare />
          Send feedback
        </Button>
      </Row>
      <Row label="Source code" description="MIT licensed. Stars and contributions welcome.">
        <Button variant="outline" size="sm" asChild>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            <Github />
            GitHub
          </a>
        </Button>
      </Row>
      <Row label="Version" description={`Timely ${APP_VERSION}`} />
    </Section>
  )
}
