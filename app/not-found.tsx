import type { Metadata } from 'next'
import Link from 'next/link'
import { Logo } from '@/components/brand/logo'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = {
  title: 'Page not found',
}

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col bg-background px-6 py-8">
      <Link href="/" className="w-fit">
        <Logo />
      </Link>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <p className="text-sm font-medium text-brand-text tabular-nums">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">This page doesn’t exist</h1>
        <p className="mt-2 text-sm text-muted-foreground">The link may be old, or the page has moved.</p>
        <Button asChild size="lg" className="mt-8">
          <Link href="/">Back to Today</Link>
        </Button>
      </div>
    </main>
  )
}
