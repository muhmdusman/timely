'use client'

/**
 * Auth state that survives being offline.
 *
 * Supabase drops `getSession()` to `null` when the access token has expired
 * and the refresh request cannot reach the network, even though the refresh
 * token is still stored. The old app treated that as "signed out", so it
 * stopped working after about an hour offline. Here we keep a small identity
 * snapshot from the last good session and run in an "offline" state until
 * the session can be refreshed again.
 */

import type { Session, User } from '@supabase/supabase-js'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { isAdminEmail } from '@/lib/config'
import { clearLocalUserData } from '@/lib/offline/repo'
import { stopSyncEngine } from '@/lib/offline/sync'
import { createClient } from '@/utils/supabase/client'

export type AuthStatus = 'loading' | 'authenticated' | 'offline' | 'unauthenticated'

export interface AuthUser {
  id: string
  email: string | null
  name: string | null
  avatarUrl: string | null
  provider: string | null
  createdAt: string | null
}

interface AuthState {
  status: AuthStatus
  user: AuthUser | null
  /** user_metadata from Supabase. Null while offline. */
  metadata: Record<string, unknown> | null
  /** The stored session was rejected (not a network problem). */
  sessionExpired: boolean
}

interface AuthContextValue extends AuthState {
  isAdmin: boolean
  signOut: () => Promise<void>
  /** Ends a broken session but keeps local data, so queued changes sync after signing in again. */
  reauthenticate: () => Promise<void>
  revalidate: () => Promise<void>
}

const IDENTITY_KEY = 'timely.identity.v1'

const AuthContext = createContext<AuthContextValue | null>(null)

function toAuthUser(user: User): AuthUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
  return {
    id: user.id,
    email: user.email ?? null,
    name: text(meta.full_name) ?? text(meta.name),
    avatarUrl: text(meta.avatar_url) ?? text(meta.picture),
    provider: typeof user.app_metadata?.provider === 'string' ? user.app_metadata.provider : null,
    createdAt: user.created_at ?? null,
  }
}

function saveIdentity(user: AuthUser) {
  try {
    window.localStorage.setItem(IDENTITY_KEY, JSON.stringify({ ...user, savedAt: Date.now() }))
  } catch {
    // Private mode without storage: offline start will not be possible.
  }
}

function loadIdentity(): AuthUser | null {
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<AuthUser>
    if (typeof value.id !== 'string' || !value.id) return null
    return {
      id: value.id,
      email: value.email ?? null,
      name: value.name ?? null,
      avatarUrl: value.avatarUrl ?? null,
      provider: value.provider ?? null,
      createdAt: value.createdAt ?? null,
    }
  } catch {
    return null
  }
}

function clearIdentity() {
  try {
    window.localStorage.removeItem(IDENTITY_KEY)
  } catch {
    // ignore
  }
}

function isRetryable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const value = error as { name?: string; status?: number; message?: string }
  return (
    value.name === 'AuthRetryableFetchError' ||
    value.status === 0 ||
    /failed to fetch|network|load failed/i.test(value.message ?? '')
  )
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Created lazily: this provider also renders during server prerender, where
  // the browser client (and its cookie storage) must not be constructed.
  const clientRef = useRef<ReturnType<typeof createClient> | null>(null)
  const getClient = useCallback(() => (clientRef.current ??= createClient()), [])
  const [state, setState] = useState<AuthState>({
    status: 'loading',
    user: null,
    metadata: null,
    sessionExpired: false,
  })
  const stateRef = useRef(state)
  const explicitSignOut = useRef(false)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  const applySession = useCallback((session: Session) => {
    const user = toAuthUser(session.user)
    explicitSignOut.current = false
    saveIdentity(user)
    setState({
      status: 'authenticated',
      user,
      metadata: (session.user.user_metadata ?? {}) as Record<string, unknown>,
      sessionExpired: false,
    })
  }, [])

  const resolve = useCallback(async () => {
    let session: Session | null = null
    let retryable = false
    try {
      const { data, error } = await getClient().auth.getSession()
      session = data.session
      retryable = isRetryable(error)
    } catch (error) {
      retryable = isRetryable(error) || !navigator.onLine
    }

    if (session?.user) {
      applySession(session)
      if (navigator.onLine) {
        // Pull fresh metadata (for example preferences saved on another device).
        getClient()
          .auth.getUser()
          .then(({ data }) => {
            const fresh = data.user
            if (!fresh) return
            setState((previous) =>
              previous.user?.id === fresh.id
                ? {
                    ...previous,
                    user: toAuthUser(fresh),
                    metadata: (fresh.user_metadata ?? {}) as Record<string, unknown>,
                  }
                : previous
            )
          })
          .catch(() => undefined)
      }
      return
    }

    const snapshot = loadIdentity()
    if (snapshot && (retryable || !navigator.onLine)) {
      setState({ status: 'offline', user: snapshot, metadata: null, sessionExpired: false })
      return
    }
    setState({ status: 'unauthenticated', user: null, metadata: null, sessionExpired: Boolean(snapshot) })
  }, [getClient, applySession])

  useEffect(() => {
    void resolve()

    const {
      data: { subscription },
    } = getClient().auth.onAuthStateChange((event, session) => {
      // Never await Supabase calls inside this callback (it runs inside the auth lock).
      if (event === 'INITIAL_SESSION') return
      if (session?.user && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED')) {
        applySession(session)
        return
      }
      if (event === 'SIGNED_OUT') {
        if (explicitSignOut.current) {
          setState({ status: 'unauthenticated', user: null, metadata: null, sessionExpired: false })
          return
        }
        const snapshot = loadIdentity()
        if (snapshot && !navigator.onLine) {
          setState({ status: 'offline', user: snapshot, metadata: null, sessionExpired: false })
          return
        }
        setState({ status: 'unauthenticated', user: null, metadata: null, sessionExpired: Boolean(snapshot) })
      }
    })

    const retryWhenOnline = () => {
      if (stateRef.current.status === 'offline' && navigator.onLine) void resolve()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') retryWhenOnline()
    }
    window.addEventListener('online', retryWhenOnline)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      subscription.unsubscribe()
      window.removeEventListener('online', retryWhenOnline)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [getClient, resolve, applySession])

  /** Signs out on this device and removes its local copy of the user's data. */
  const signOut = useCallback(async () => {
    const userId = stateRef.current.user?.id
    explicitSignOut.current = true
    const { error } = await getClient().auth.signOut({ scope: 'local' })
    if (error && !/session/i.test(error.message)) {
      explicitSignOut.current = false
      throw error
    }
    stopSyncEngine()
    if (userId) await clearLocalUserData(userId).catch(() => undefined)
    clearIdentity()
    setState({ status: 'unauthenticated', user: null, metadata: null, sessionExpired: false })
  }, [getClient])

  const reauthenticate = useCallback(async () => {
    explicitSignOut.current = false
    stopSyncEngine()
    await getClient().auth.signOut({ scope: 'local' }).catch(() => undefined)
    setState({ status: 'unauthenticated', user: null, metadata: null, sessionExpired: true })
  }, [getClient])

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, isAdmin: isAdminEmail(state.user?.email), signOut, reauthenticate, revalidate: resolve }),
    [state, signOut, reauthenticate, resolve]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}

/** For screens rendered inside the app shell, where a user is guaranteed. */
export function useCurrentUser(): AuthUser {
  const { user } = useAuth()
  if (!user) throw new Error('useCurrentUser requires a signed-in user')
  return user
}
