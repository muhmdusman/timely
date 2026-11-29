import { CircleAlert } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthHeading, AuthShell } from '@/components/auth/auth-shell'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = {
  title: 'Sign-in problem',
  robots: { index: false },
}

export default async function AuthCodeErrorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const raw = params.message
  const message = typeof raw === 'string' && raw.length < 300 ? raw : null

  return (
    <AuthShell>
      <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400">
        <CircleAlert className="size-6" />
      </span>
      <AuthHeading
        title="We couldn’t sign you in"
        description={message ?? 'The sign-in link may have expired or already been used. Please try again.'}
      />
      <div className="grid gap-2">
        <Button asChild size="lg">
          <Link href="/login">Back to sign in</Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href="/forgot-password">Reset your password</Link>
        </Button>
      </div>
    </AuthShell>
  )
}
