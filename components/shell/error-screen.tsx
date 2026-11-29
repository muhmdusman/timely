'use client'

import { RotateCw, TriangleAlert } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'

/** Friendly fallback for render errors. Local data is untouched, so a retry is always safe. */
export function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  useEffect(() => {
    console.error('[timely] screen crashed', error)
  }, [error])

  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center px-6 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-500/14 text-amber-600 dark:text-amber-400">
        <TriangleAlert className="size-5" />
      </span>
      <h1 className="mt-5 text-xl font-semibold tracking-tight">Something went wrong on this screen</h1>
      <p className="mt-2 text-sm text-muted-foreground text-pretty">
        Your hours are safe. They are stored on this device and in your account. Try again, or reload the app.
      </p>
      {error.digest ? <p className="mt-3 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
      <div className="mt-6 flex gap-2">
        {reset ? (
          <Button variant="outline" onClick={reset}>
            Try again
          </Button>
        ) : null}
        <Button onClick={() => window.location.reload()}>
          <RotateCw />
          Reload
        </Button>
      </div>
    </div>
  )
}
