'use client'

import { RotateCw, WifiOff } from 'lucide-react'
import { Logo } from '@/components/brand/logo'
import { Button } from '@/components/ui/button'

export function OfflineFallback() {
  return (
    <main className="flex min-h-dvh flex-col bg-background px-6 py-8">
      <Logo />
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-card text-muted-foreground shadow-surface">
          <WifiOff className="size-6" />
        </span>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">You’re offline</h1>
        <p className="mt-2 text-sm text-muted-foreground text-pretty">
          This page hasn’t been saved for offline use yet. Your hours, insights and habits still work offline from the
          main screens.
        </p>
        <div className="mt-8 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
          {/* A full page load (not client routing) lets the service worker serve the cached app shell. */}
          <Button size="lg" onClick={() => window.location.assign('/')}>
            Open Today
          </Button>
          <Button variant="outline" size="lg" onClick={() => window.location.reload()}>
            <RotateCw />
            Try again
          </Button>
        </div>
      </div>
    </main>
  )
}
