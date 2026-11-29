'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { useConfirm } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth/auth-provider'
import { flushOutbox } from '@/lib/offline/sync'
import { pluralize } from '@/lib/utils'

/** Signs out after pushing queued changes; warns before losing anything. */
export function useSignOut() {
  const { signOut } = useAuth()
  const confirm = useConfirm()
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  const run = useCallback(async () => {
    if (!navigator.onLine) {
      toast.warning('You’re offline', {
        description: 'Connect to the internet to sign out, so your changes can sync first.',
      })
      return
    }
    setBusy(true)
    try {
      const remaining = await flushOutbox()
      if (remaining > 0) {
        const ok = await confirm({
          title: 'Sign out with unsynced changes?',
          description: `${pluralize(remaining, 'change')} could not be synced and will be removed from this device.`,
          confirmLabel: 'Sign out anyway',
          destructive: true,
        })
        if (!ok) return
      }
      await signOut()
      router.replace('/login')
    } catch (error) {
      toast.error('Could not sign out', {
        description: error instanceof Error ? error.message : 'Please try again.',
      })
    } finally {
      setBusy(false)
    }
  }, [confirm, router, signOut])

  return { signOut: run, busy }
}
