'use client'

import { ErrorScreen } from '@/components/shell/error-screen'
import './globals.css'

/** Last-resort boundary for errors in the root layout. Must render its own <html>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="bg-background font-sans text-foreground antialiased">
        <ErrorScreen error={error} reset={reset} />
      </body>
    </html>
  )
}
