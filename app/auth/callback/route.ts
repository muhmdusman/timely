import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'

/** Only allow same-site relative redirects after sign-in. */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  return value
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = safeNext(searchParams.get('next'))
  const providerError = searchParams.get('error_description') ?? searchParams.get('error')

  const errorUrl = (message?: string | null) => {
    const url = new URL('/auth/auth-code-error', origin)
    if (message) url.searchParams.set('message', message.slice(0, 200))
    return NextResponse.redirect(url)
  }

  if (providerError) return errorUrl(providerError)
  if (!code) return errorUrl()

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) return errorUrl(error.message)

  const forwardedHost = request.headers.get('x-forwarded-host')
  const isLocalEnv = process.env.NODE_ENV === 'development'
  if (!isLocalEnv && forwardedHost) {
    return NextResponse.redirect(`https://${forwardedHost}${next}`)
  }
  return NextResponse.redirect(`${origin}${next}`)
}
