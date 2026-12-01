import { type NextRequest } from 'next/server'
import { updateSession } from '@/utils/supabase/middleware'

export async function proxy(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Refresh the Supabase session on page and route requests only. Skip:
     * - Next.js build output and image optimisation
     * - the service worker, Workbox runtime and its fallback helpers
     * - the web app manifest and any static file with an extension
     */
    '/((?!_next/static|_next/image|sw\\.js|workbox-.*\\.js|fallback-.*\\.js|worker-.*\\.js|manifest\\.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|txt|xml|webmanifest|html)$).*)',
  ],
}
