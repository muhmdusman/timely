'use client'

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/auth-provider'
import { useLiveQuery } from '@/lib/offline/hooks'
import { getPreferences, mergeRemotePreferences, updatePreferences } from '@/lib/offline/repo'
import { DEFAULT_PREFERENCES, type Preferences } from '@/lib/offline/types'
import type { CategoryId } from '@/lib/tags'

interface PreferencesContextValue {
  preferences: Preferences
  ready: boolean
  update: (patch: Partial<Omit<Preferences, 'updatedAt'>>) => Promise<void>
  setTagCategory: (tagId: string, category: CategoryId | null) => Promise<void>
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

/**
 * Week start, time format and tag categories. Stored on the device and synced
 * through the user's Supabase auth metadata (no schema change needed).
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user, metadata } = useAuth()
  const userId = user?.id ?? null
  const { data, loading } = useLiveQuery(userId ? `prefs:${userId}` : null, ['prefs'], () => getPreferences(userId!))

  useEffect(() => {
    if (!userId || !metadata) return
    void mergeRemotePreferences(userId, metadata.timely_prefs).catch((error) =>
      console.warn('[timely] could not merge preferences', error)
    )
  }, [userId, metadata])

  const update = useCallback(
    async (patch: Partial<Omit<Preferences, 'updatedAt'>>) => {
      if (!userId) return
      await updatePreferences(userId, patch)
    },
    [userId]
  )

  const preferences = data ?? DEFAULT_PREFERENCES

  const setTagCategory = useCallback(
    async (tagId: string, category: CategoryId | null) => {
      const next = { ...preferences.tagCategories }
      if (category) next[tagId] = category
      else delete next[tagId]
      await update({ tagCategories: next })
    },
    [preferences.tagCategories, update]
  )

  const value = useMemo(
    () => ({ preferences, ready: !loading, update, setTagCategory }),
    [preferences, loading, update, setTagCategory]
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext)
  if (!context) throw new Error('usePreferences must be used inside <PreferencesProvider>')
  return context
}
