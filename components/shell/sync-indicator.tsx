'use client'

import {
  CircleAlert,
  CloudCheck,
  CloudOff,
  CloudUpload,
  KeyRound,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm'
import { Dialog } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth/auth-provider'
import { formatDateShort, formatHourRange, formatRelativeTime, type TimeFormat } from '@/lib/date'
import { useNow, useOnline } from '@/lib/hooks/use-online'
import { useOutbox, useSyncStatus } from '@/lib/offline/hooks'
import { discardOutboxItems, retryFailedItems } from '@/lib/offline/repo'
import type { SyncStatus } from '@/lib/offline/status'
import { syncNow } from '@/lib/offline/sync'
import type { OutboxItem } from '@/lib/offline/types'
import { usePreferences } from '@/lib/preferences'
import { cn, pluralize } from '@/lib/utils'

type Tone = 'success' | 'muted' | 'info' | 'warning' | 'danger'

export interface SyncSummary {
  tone: Tone
  icon: LucideIcon
  label: string
  headline: string
  detail: string
  spinning: boolean
}

export function describeSync(status: SyncStatus, online: boolean): SyncSummary {
  const { pending, failed, phase } = status
  const queued = pending + failed
  if (!online || phase === 'offline') {
    return {
      tone: 'warning',
      icon: CloudOff,
      label: queued ? `Offline · ${queued}` : 'Offline',
      headline: online ? 'Can’t reach Timely right now' : 'You’re offline',
      detail: queued
        ? `${pluralize(queued, 'change')} saved on this device. They sync automatically when the connection is back.`
        : 'Everything you log is saved on this device and syncs when you reconnect.',
      spinning: false,
    }
  }
  if (phase === 'auth') {
    return {
      tone: 'danger',
      icon: KeyRound,
      label: 'Sign in to sync',
      headline: 'Your session needs a refresh',
      detail: queued
        ? `Sign in again to sync ${pluralize(queued, 'change')}. They stay safe on this device until then.`
        : 'Sign in again to keep syncing across devices.',
      spinning: false,
    }
  }
  if (phase === 'syncing') {
    return {
      tone: 'info',
      icon: RefreshCw,
      label: 'Syncing',
      headline: 'Syncing your changes',
      detail: queued ? `Uploading ${pluralize(queued, 'change')}…` : 'Checking for updates…',
      spinning: true,
    }
  }
  if (failed) {
    return {
      tone: 'danger',
      icon: CircleAlert,
      label: `${failed} not synced`,
      headline: `${pluralize(failed, 'change')} couldn’t sync`,
      detail: status.lastError
        ? `The server rejected ${failed === 1 ? 'it' : 'them'}: ${status.lastError}`
        : 'Retry, or discard to restore the version saved in the cloud.',
      spinning: false,
    }
  }
  if (pending) {
    return {
      tone: 'muted',
      icon: CloudUpload,
      label: `${pending} pending`,
      headline: 'Waiting to sync',
      detail: `${pluralize(pending, 'change')} will upload in a moment.`,
      spinning: false,
    }
  }
  return {
    tone: 'success',
    icon: CloudCheck,
    label: 'Synced',
    headline: 'Everything is synced',
    detail: 'Your hours are backed up and available on all your devices.',
    spinning: false,
  }
}

const TONE_CLASSES: Record<Tone, string> = {
  success: 'text-emerald-700 dark:text-emerald-300 [&_svg]:text-emerald-600 dark:[&_svg]:text-emerald-400',
  muted: 'text-muted-foreground',
  info: 'text-sky-700 dark:text-sky-300',
  warning: 'bg-amber-500/12 text-amber-800 dark:text-amber-200',
  danger: 'bg-red-500/10 text-red-700 dark:text-red-300',
}

export function SyncIndicator({ onClick, className }: { onClick: () => void; className?: string }) {
  const status = useSyncStatus()
  const online = useOnline()
  const summary = describeSync(status, online)
  const Icon = summary.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Sync status: ${summary.headline}`}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium tabular-nums transition-[background-color,scale] hover:bg-accent active:scale-[0.96]',
        TONE_CLASSES[summary.tone],
        className
      )}
    >
      <Icon className={cn('size-3.5', summary.spinning && 'animate-spin')} aria-hidden />
      <span>{summary.label}</span>
    </button>
  )
}

function describeItem(item: OutboxItem, timeFormat: TimeFormat): string {
  const payload = item.payload as Record<string, unknown>
  switch (item.kind) {
    case 'entry': {
      const hour = Number(payload.hour)
      const when = `${formatDateShort(String(payload.date))}, ${formatHourRange(hour, hour + 1, timeFormat)}`
      return item.op === 'delete' ? `Clear ${when}` : `Log ${when}`
    }
    case 'tag':
      return item.op === 'delete' ? `Remove tag “${String(payload.tag)}”` : `Save tag “${String(payload.tag)}”`
    case 'habit':
      return item.op === 'delete' ? 'Delete a habit' : `Save habit “${String(payload.title ?? '')}”`
    case 'habitEntry':
      return `Habit check-in, ${formatDateShort(String(payload.date))}`
    case 'prefs':
      return 'Preferences'
    default:
      return 'Change'
  }
}

export function SyncDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const status = useSyncStatus()
  const online = useOnline()
  const now = useNow(30_000)
  const { user, reauthenticate } = useAuth()
  const { preferences } = usePreferences()
  const { data: items = [] } = useOutbox()
  const confirm = useConfirm()
  const summary = describeSync(status, online)
  const Icon = summary.icon
  const failedItems = items.filter((item) => item.status === 'failed')

  const discardFailed = async () => {
    if (!user || !failedItems.length) return
    const ok = await confirm({
      title: `Discard ${pluralize(failedItems.length, 'change')}?`,
      description: 'They will be removed from this device and the cloud version will be restored.',
      confirmLabel: 'Discard',
      destructive: true,
    })
    if (!ok) return
    await discardOutboxItems(user.id, failedItems.map((item) => item.key))
    toast.success('Discarded unsynced changes')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Sync"
      description="Timely saves on this device first, then syncs to your account."
      size="md"
      footer={
        <>
          {status.phase === 'auth' ? (
            <Button onClick={() => void reauthenticate()}>Sign in again</Button>
          ) : (
            <Button
              onClick={() => {
                void syncNow()
              }}
              disabled={!online || status.phase === 'syncing'}
              loading={status.phase === 'syncing'}
            >
              Sync now
            </Button>
          )}
        </>
      }
    >
      <div className="flex items-start gap-3 rounded-xl bg-card p-4 shadow-surface">
        <span
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-full bg-muted',
            summary.tone === 'success' && 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
            summary.tone === 'warning' && 'bg-amber-500/14 text-amber-600 dark:text-amber-400',
            summary.tone === 'danger' && 'bg-red-500/12 text-red-600 dark:text-red-400',
            summary.tone === 'info' && 'bg-sky-500/12 text-sky-600 dark:text-sky-400'
          )}
        >
          <Icon className={cn('size-[18px]', summary.spinning && 'animate-spin')} />
        </span>
        <div className="min-w-0">
          <p className="font-medium">{summary.headline}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground text-pretty">{summary.detail}</p>
          <p className="mt-2 text-xs text-muted-foreground tabular-nums">
            {status.lastSyncedAt ? `Last synced ${formatRelativeTime(status.lastSyncedAt, now.getTime())}` : 'Not synced yet on this device'}
          </p>
        </div>
      </div>

      {items.length ? (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-medium">Queued changes</p>
            <div className="flex gap-1">
              {failedItems.length ? (
                <>
                  <Button variant="ghost" size="xs" onClick={() => user && void retryFailedItems(user.id).then(() => syncNow())}>
                    Retry failed
                  </Button>
                  <Button variant="destructive-ghost" size="xs" onClick={() => void discardFailed()}>
                    Discard failed
                  </Button>
                </>
              ) : null}
            </div>
          </div>
          <ul className="max-h-64 divide-y divide-border/70 overflow-y-auto rounded-xl border border-border/70">
            {items.slice(0, 60).map((item) => (
              <li key={item.key} className="flex items-start gap-3 px-3 py-2.5 text-[13px]">
                <div className="min-w-0 flex-1">
                  <p className="truncate">{describeItem(item, preferences.timeFormat)}</p>
                  {item.lastError ? <p className="mt-0.5 truncate text-xs text-destructive">{item.lastError}</p> : null}
                </div>
                <Badge variant={item.status === 'failed' ? 'danger' : 'outline'}>
                  {item.status === 'failed' ? 'Failed' : item.attempts ? `Retry ${item.attempts}` : 'Pending'}
                </Badge>
              </li>
            ))}
          </ul>
          {items.length > 60 ? (
            <p className="mt-2 text-xs text-muted-foreground">and {items.length - 60} more</p>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  )
}
