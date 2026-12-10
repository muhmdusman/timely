'use client'

import { ArrowLeft, CircleAlert, Info, MailCheck, WifiOff } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth/auth-provider'
import { useOnline } from '@/lib/hooks/use-online'
import { cn } from '@/lib/utils'
import { createClient } from '@/utils/supabase/client'
import { AuthHeading } from './auth-shell'

/** Only allow same-site relative redirects. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  return value
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[18px]">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

function Notice({ tone, children }: { tone: 'info' | 'error' | 'warning'; children: ReactNode }) {
  const Icon = tone === 'error' ? CircleAlert : tone === 'warning' ? WifiOff : Info
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'mb-5 flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13px]',
        tone === 'error' && 'bg-red-500/10 text-red-700 dark:text-red-300',
        tone === 'warning' && 'bg-amber-500/12 text-amber-800 dark:text-amber-200',
        tone === 'info' && 'bg-sky-500/10 text-sky-800 dark:text-sky-200'
      )}
    >
      <Icon className="mt-px size-4 shrink-0" />
      <span className="text-pretty">{children}</span>
    </div>
  )
}

function Divider() {
  return (
    <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

function friendlyAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'That email and password don’t match. Try again or reset your password.'
  if (/email not confirmed/i.test(message)) return 'Please confirm your email first. Check your inbox for the link.'
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Wait a minute and try again.'
  if (/failed to fetch|network/i.test(message)) return 'Can’t reach the server. Check your connection.'
  if (/already registered|already exists/i.test(message)) return 'An account with this email already exists. Sign in instead.'
  return message
}

function useGoogleSignIn(next: string) {
  const [busy, setBusy] = useState(false)
  const start = async () => {
    setBusy(true)
    const supabase = createClient()
    // Let any pending check of an old, expired session finish first. If that
    // check fails it clears auth storage, which would also delete the PKCE code
    // verifier signInWithOAuth is about to save and break the callback.
    await supabase.auth.getSession().catch(() => undefined)
    const callback = new URL('/auth/callback', window.location.origin)
    if (next !== '/') callback.searchParams.set('next', next)
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callback.toString() } })
    if (error) {
      setBusy(false)
      toast.error('Google sign-in failed', { description: friendlyAuthError(error.message) })
    }
  }
  return { start, busy }
}

/** Sends signed-in users onward; offline users with a saved session go straight to the app. */
function useRedirectWhenSignedIn(next: string) {
  const { status } = useAuth()
  const router = useRouter()
  useEffect(() => {
    if (status === 'authenticated' || status === 'offline') router.replace(next)
  }, [status, next, router])
  return status
}

export function LoginForm() {
  const params = useSearchParams()
  const router = useRouter()
  const online = useOnline()
  const next = safeNext(params.get('next'))
  const status = useRedirectWhenSignedIn(next)
  const google = useGoogleSignIn(next)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(params.get('error'))
  const [busy, setBusy] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)

  const reason = params.get('reason')
  const message = params.get('message')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setUnconfirmed(false)
    const { error: signInError } = await createClient().auth.signInWithPassword({ email: email.trim(), password })
    if (signInError) {
      setBusy(false)
      setUnconfirmed(/email not confirmed/i.test(signInError.message))
      setError(friendlyAuthError(signInError.message))
      return
    }
    router.replace(next)
  }

  const resend = async () => {
    const { error: resendError } = await createClient().auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    if (resendError) toast.error('Could not resend', { description: friendlyAuthError(resendError.message) })
    else toast.success('Confirmation email sent', { description: `Check ${email.trim()}` })
  }

  const disabled = !online || status === 'loading'

  return (
    <div className="animate-in duration-300 fade-in-0 slide-in-from-bottom-2">
      <AuthHeading title="Welcome back" description="Sign in to pick up where you left off." />
      {!online ? <Notice tone="warning">You’re offline. Connect to the internet to sign in.</Notice> : null}
      {reason === 'expired' ? (
        <Notice tone="info">Your session expired. Sign in again; changes saved on this device will sync.</Notice>
      ) : null}
      {message ? <Notice tone="info">{message}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <Button variant="outline" size="lg" className="w-full" onClick={() => void google.start()} loading={google.busy} disabled={disabled}>
        {google.busy ? null : <GoogleIcon />}
        Continue with Google
      </Button>

      <Divider />

      <form onSubmit={submit} className="grid gap-4">
        <Field label="Email" htmlFor="login-email">
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <Field
          label="Password"
          htmlFor="login-password"
          action={
            <Link href="/forgot-password" className="text-[13px] text-muted-foreground transition-colors hover:text-foreground">
              Forgot password?
            </Link>
          }
        >
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {unconfirmed ? (
          <button type="button" onClick={() => void resend()} className="w-fit text-[13px] font-medium underline underline-offset-4">
            Resend confirmation email
          </button>
        ) : null}
        <Button type="submit" size="lg" className="mt-1 w-full" loading={busy} disabled={disabled}>
          Sign in
        </Button>
      </form>

      <p className="mt-8 text-center text-[13px] text-muted-foreground">
        New to Timely?{' '}
        <Link href={next === '/' ? '/signup' : `/signup?next=${encodeURIComponent(next)}`} className="font-medium text-foreground underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  )
}

function passwordHint(password: string) {
  if (!password) return 'At least 8 characters.'
  let score = 0
  if (password.length >= 8) score += 1
  if (password.length >= 12) score += 1
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1
  return ['Too short', 'Weak', 'Okay', 'Good', 'Strong'][score]
}

export function SignupForm() {
  const params = useSearchParams()
  const router = useRouter()
  const online = useOnline()
  const next = safeNext(params.get('next'))
  const status = useRedirectWhenSignedIn(next)
  const google = useGoogleSignIn(next)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.')
      return
    }
    setBusy(true)
    setError(null)
    const { data, error: signUpError } = await createClient().auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: name.trim() ? { full_name: name.trim() } : undefined,
      },
    })
    setBusy(false)
    if (signUpError) {
      setError(friendlyAuthError(signUpError.message))
      return
    }
    if (data.session) {
      router.replace(next)
      return
    }
    setSentTo(email.trim())
  }

  if (sentTo) {
    return (
      <div className="animate-in duration-300 fade-in-0 slide-in-from-bottom-2">
        <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
          <MailCheck className="size-6" />
        </span>
        <AuthHeading title="Check your inbox" description={<>We sent a confirmation link to <span className="font-medium text-foreground">{sentTo}</span>. Open it to finish creating your account.</>} />
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">
            <ArrowLeft />
            Back to sign in
          </Link>
        </Button>
      </div>
    )
  }

  const disabled = !online || status === 'loading'

  return (
    <div className="animate-in duration-300 fade-in-0 slide-in-from-bottom-2">
      <AuthHeading title="Create your account" description="Start tracking where your hours go. Free, and it works offline." />
      {!online ? <Notice tone="warning">You’re offline. Connect to the internet to create an account.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <Button variant="outline" size="lg" className="w-full" onClick={() => void google.start()} loading={google.busy} disabled={disabled}>
        {google.busy ? null : <GoogleIcon />}
        Sign up with Google
      </Button>

      <Divider />

      <form onSubmit={submit} className="grid gap-4">
        <Field label="Name" htmlFor="signup-name">
          <Input id="signup-name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" />
        </Field>
        <Field label="Email" htmlFor="signup-email">
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <Field label="Password" htmlFor="signup-password" hint={passwordHint(password)}>
          <Input
            id="signup-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Button type="submit" size="lg" className="mt-1 w-full" loading={busy} disabled={disabled}>
          Create account
        </Button>
      </form>

      <p className="mt-8 text-center text-[13px] text-muted-foreground">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  )
}

export function ForgotPasswordForm() {
  const online = useOnline()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error: resetError } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    })
    setBusy(false)
    if (resetError) setError(friendlyAuthError(resetError.message))
    else setSent(true)
  }

  return (
    <div className="animate-in duration-300 fade-in-0 slide-in-from-bottom-2">
      <AuthHeading
        title={sent ? 'Check your inbox' : 'Reset your password'}
        description={
          sent ? (
            <>If an account exists for <span className="font-medium text-foreground">{email.trim()}</span>, a reset link is on its way.</>
          ) : (
            'Enter your email and we’ll send you a link to choose a new password.'
          )
        }
      />
      {!online ? <Notice tone="warning">You’re offline. Connect to the internet to reset your password.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!sent ? (
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Email" htmlFor="forgot-email">
            <Input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!online}>
            Send reset link
          </Button>
        </form>
      ) : null}
      <Button asChild variant="ghost" className="mt-6 w-full">
        <Link href="/login">
          <ArrowLeft />
          Back to sign in
        </Link>
      </Button>
    </div>
  )
}

export function ResetPasswordForm() {
  const router = useRouter()
  const { status } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mismatch = useMemo(() => confirmation.length > 0 && confirmation !== password, [confirmation, password])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (password.length < 8) {
      setError('Use at least 8 characters.')
      return
    }
    if (password !== confirmation) {
      setError('The passwords don’t match.')
      return
    }
    setBusy(true)
    setError(null)
    const { error: updateError } = await createClient().auth.updateUser({ password })
    setBusy(false)
    if (updateError) {
      setError(friendlyAuthError(updateError.message))
      return
    }
    toast.success('Password updated', { description: 'You’re signed in.' })
    router.replace('/')
  }

  if (status === 'loading') return null

  if (status !== 'authenticated') {
    return (
      <div>
        <AuthHeading title="This link has expired" description="Password reset links work once and expire after a short time. Request a new one." />
        <Button asChild className="w-full" size="lg">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="animate-in duration-300 fade-in-0 slide-in-from-bottom-2">
      <AuthHeading title="Choose a new password" description="Use something you don’t use anywhere else." />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <form onSubmit={submit} className="grid gap-4">
        <Field label="New password" htmlFor="reset-password" hint={passwordHint(password)}>
          <Input id="reset-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
        </Field>
        <Field label="Confirm password" htmlFor="reset-confirm" error={mismatch ? 'Passwords don’t match yet.' : undefined}>
          <Input id="reset-confirm" type="password" autoComplete="new-password" required value={confirmation} aria-invalid={mismatch || undefined} onChange={(event) => setConfirmation(event.target.value)} />
        </Field>
        <Button type="submit" size="lg" className="mt-1 w-full" loading={busy}>
          Update password
        </Button>
      </form>
    </div>
  )
}
