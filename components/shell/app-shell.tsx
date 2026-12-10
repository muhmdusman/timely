'use client'

import { MonitorDown, RotateCw, Sparkles, TriangleAlert, WifiOff } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useState } from 'react'
import { Logo, LogoMark } from '@/components/brand/logo'
import { usePWA } from '@/components/pwa/pwa-provider'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/misc'
import { useAuth } from '@/lib/auth/auth-provider'
import { useOnline } from '@/lib/hooks/use-online'
import { useStorageHealth } from '@/lib/offline/hooks'
import { startSyncEngine } from '@/lib/offline/sync'
import { cn } from '@/lib/utils'
import { createClient } from '@/utils/supabase/client'
import { isActivePath, NAV_ITEMS } from './nav-items'
import { ShellActionsProvider, useShellActions } from './shell-actions'
import { SyncIndicator } from './sync-indicator'
import { UserMenu } from './user-menu'

/** Starts the sync engine for the signed-in user (also while offline). */
function SyncEngine({ userId, status }: { userId: string; status: string }) {
  useEffect(() => {
    return startSyncEngine(createClient(), userId)
  }, [userId, status])
  return null
}

const INSTALL_DISMISS_KEY = 'timely.install-dismissed-until'

function useNavItems() {
  const { isAdmin } = useAuth()
  return NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin)
}

function Sidebar() {
  const pathname = usePathname()
  const items = useNavItems()
  const { openSync, openInstall } = useShellActions()
  const { canInstall, isInstalled, updateAvailable, applyUpdate } = usePWA()
  const [installDismissed, setInstallDismissed] = useState(() => {
    try {
      const until = Number(window.localStorage.getItem(INSTALL_DISMISS_KEY) ?? 0)
      return until > Date.now()
    } catch {
      return false
    }
  })
  const dismissInstall = () => {
    setInstallDismissed(true)
    try {
      window.localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now() + 14 * 24 * 60 * 60 * 1000))
    } catch {
      // ignore
    }
  }

  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col px-3 pt-4 pb-3 md:flex">
      <div className="flex h-9 items-center justify-between pr-1 pl-2">
        <Link href="/" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
        </Link>
      </div>

      <nav aria-label="Main" className="mt-6 grid grid-cols-1 gap-0.5">
        {items.map((item) => {
          const active = isActivePath(pathname, item.href)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-medium text-sidebar-foreground/80 outline-none transition-[background-color,color]',
                'hover:bg-sidebar-accent/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                'aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-foreground'
              )}
            >
              <Icon className="size-[18px] text-muted-foreground transition-colors group-aria-[current=page]:text-brand" />
              {item.label}
            </Link>
          )
        })}
      </nav>

      <div className="mt-auto grid grid-cols-1 gap-2">
        {updateAvailable ? (
          <button
            type="button"
            onClick={applyUpdate}
            className="flex items-center gap-2.5 rounded-xl bg-background p-3 text-left text-[13px] shadow-surface transition-[scale] active:scale-[0.98]"
          >
            <Sparkles className="size-4 text-brand" />
            <span className="flex-1">
              <span className="block font-medium">Update ready</span>
              <span className="text-muted-foreground">Reload to get the latest</span>
            </span>
          </button>
        ) : !isInstalled && !installDismissed ? (
          <div className="relative rounded-xl bg-background p-3 shadow-surface">
            <div className="flex items-center gap-2 text-[13px] font-medium">
              <MonitorDown className="size-4 text-brand" />
              Install the app
            </div>
            <p className="mt-1 text-xs text-muted-foreground text-pretty">Opens instantly and works offline.</p>
            <div className="mt-2.5 flex gap-1.5">
              <Button size="xs" onClick={openInstall}>
                {canInstall ? 'Install' : 'How to install'}
              </Button>
              <Button size="xs" variant="ghost" onClick={dismissInstall}>
                Later
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between px-1">
          <SyncIndicator onClick={openSync} className="-ml-1" />
        </div>
        <UserMenu variant="sidebar" />
      </div>
    </aside>
  )
}

function MobileHeader() {
  const { openSync } = useShellActions()
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border/60 bg-background/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 md:hidden">
      <div className="flex h-14 items-center">
        <Link href="/" aria-label="Timely home" className="rounded-md">
          <Logo markClassName="size-6" />
        </Link>
      </div>
      <div className="flex items-center gap-1.5">
        <SyncIndicator onClick={openSync} />
        <UserMenu variant="compact" />
      </div>
    </header>
  )
}

function MobileTabBar() {
  const pathname = usePathname()
  const items = useNavItems().filter((item) => !item.adminOnly)
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-4">
        {items.map((item) => {
          const active = isActivePath(pathname, item.href)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className="group relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors aria-[current=page]:text-foreground"
            >
              <span className="flex h-7 w-12 items-center justify-center rounded-full transition-[background-color,scale] group-active:scale-[0.92] group-aria-[current=page]:bg-brand/12">
                <Icon className="size-5 transition-colors group-aria-[current=page]:text-brand" />
              </span>
              {item.shortLabel ?? item.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

function StatusBanners() {
  const health = useStorageHealth()
  const online = useOnline()
  const { status } = useAuth()

  if (health.outdated) {
    return (
      <Banner tone="warning" icon={<RotateCw />}>
        A newer version of Timely is open in another tab.
        <button type="button" onClick={() => window.location.reload()} className="ml-1 font-medium underline underline-offset-4">
          Reload
        </button>
      </Banner>
    )
  }
  if (health.blocked) {
    return (
      <Banner tone="warning" icon={<TriangleAlert />}>
        Close other Timely tabs to finish updating local storage.
      </Banner>
    )
  }
  if (!online || status === 'offline') {
    return (
      <Banner tone="muted" icon={<WifiOff />}>
        You’re offline. Everything you log is saved here and syncs when you reconnect.
      </Banner>
    )
  }
  if (health.mode === 'memory') {
    return (
      <Banner tone="muted" icon={<TriangleAlert />}>
        This browser blocks offline storage, so changes sync directly and won’t be available offline.
      </Banner>
    )
  }
  return null
}

function Banner({ tone, icon, children }: { tone: 'warning' | 'muted'; icon: ReactNode; children: ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-center justify-center gap-2 px-4 py-2 text-center text-[13px] [&_svg]:size-3.5 [&_svg]:shrink-0',
        tone === 'warning' ? 'bg-amber-500/12 text-amber-800 dark:text-amber-200' : 'bg-muted text-muted-foreground',
        'md:rounded-t-2xl'
      )}
    >
      {icon}
      <span>{children}</span>
    </div>
  )
}

function ShellSkeleton() {
  return (
    <div className="min-h-dvh bg-canvas md:flex" aria-busy="true" aria-label="Loading Timely">
      <div className="hidden h-dvh w-[248px] shrink-0 flex-col px-5 pt-5 md:flex">
        <div className="flex items-center gap-2">
          <LogoMark />
          <Skeleton className="h-4 w-16" />
        </div>
        <div className="mt-8 grid gap-2.5">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-7 w-40" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col md:py-2 md:pr-2">
        <div className="flex h-14 items-center border-b border-border/60 bg-background px-4 md:hidden">
          <LogoMark className="size-6" />
        </div>
        <div className="flex-1 bg-background md:rounded-2xl md:shadow-surface">
          <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 md:pt-9 lg:px-8">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-3 h-8 w-64" />
            <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-24 rounded-2xl" />
              ))}
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <Skeleton className="h-[420px] rounded-2xl" />
              <Skeleton className="hidden h-[340px] rounded-2xl lg:block" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { status, user, sessionExpired } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (status !== 'unauthenticated') return
    const params = new URLSearchParams()
    if (sessionExpired) params.set('reason', 'expired')
    if (pathname && pathname !== '/') params.set('next', pathname)
    const query = params.toString()
    router.replace(query ? `/login?${query}` : '/login')
  }, [status, sessionExpired, pathname, router])

  if (status === 'loading' || status === 'unauthenticated' || !user) return <ShellSkeleton />

  return (
    <ShellActionsProvider>
      <SyncEngine userId={user.id} status={status} />
      <div className="min-h-dvh bg-canvas md:flex">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm shadow-popover focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col md:py-2 md:pr-2">
          <MobileHeader />
          <main
            id="main"
            className="relative flex-1 bg-background pb-[calc(4rem+env(safe-area-inset-bottom))] md:rounded-2xl md:pb-0 md:shadow-surface"
          >
            <StatusBanners />
            {children}
          </main>
        </div>
        <MobileTabBar />
      </div>
    </ShellActionsProvider>
  )
}
