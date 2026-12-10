import { createServerClient } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'

/** Only allow same-site relative redirects after sign-in. */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  return value
}

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse['cookies']['set']>[2] }

/**
 * Finishes Google sign-in and email links: swaps the one-time `code` for a
 * session, using the PKCE code verifier the browser stored when it started the
 * flow.
 *
 * The session cookies are written onto the redirect response itself, and the
 * response is never cached, so the browser always receives them.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = safeNext(searchParams.get('next'))
  const providerError = searchParams.get('error_description') ?? searchParams.get('error')

  const forwardedHost = request.headers.get('x-forwarded-host')
  const base = process.env.NODE_ENV !== 'development' && forwardedHost ? `https://${forwardedHost}` : origin

  const redirect = (url: string | URL, cookies: CookieToSet[] = []) => {
    const response = NextResponse.redirect(url)
    response.headers.set('Cache-Control', 'private, no-store')
    for (const { name, value, options } of cookies) response.cookies.set(name, value, options)
    return response
  }

  const errorUrl = (message?: string | null) => {
    const url = new URL('/auth/auth-code-error', base)
    if (message) url.searchParams.set('message', message.slice(0, 200))
    return url
  }

  if (providerError) return redirect(errorUrl(providerError))
  if (!code) return redirect(errorUrl())

  const pending: CookieToSet[] = []
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        pending.push(...cookiesToSet)
      },
    },
  })

  const { error } = await supabase.auth.exchangeCodeForSession(code)
  // Even on failure, pass on cookie changes (for example the used-up code verifier being removed).
  if (error) return redirect(errorUrl(error.message), pending)

  return redirect(`${base}${next}`, pending)
}
