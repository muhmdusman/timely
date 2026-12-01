'use client'

import { createContext, type ReactNode, useContext, useMemo, useState } from 'react'
import { InstallDialog } from '@/components/pwa/install-dialog'
import { FeedbackDialog } from './feedback-dialog'
import { SyncDialog } from './sync-indicator'

interface ShellActions {
  openFeedback: () => void
  openSync: () => void
  openInstall: () => void
}

const ShellActionsContext = createContext<ShellActions | null>(null)

/** App-wide dialogs that can be opened from the sidebar, menus and settings. */
export function ShellActionsProvider({ children }: { children: ReactNode }) {
  const [feedback, setFeedback] = useState(false)
  const [sync, setSync] = useState(false)
  const [install, setInstall] = useState(false)

  const actions = useMemo<ShellActions>(
    () => ({
      openFeedback: () => setFeedback(true),
      openSync: () => setSync(true),
      openInstall: () => setInstall(true),
    }),
    []
  )

  return (
    <ShellActionsContext.Provider value={actions}>
      {children}
      <FeedbackDialog open={feedback} onOpenChange={setFeedback} />
      <SyncDialog open={sync} onOpenChange={setSync} />
      <InstallDialog open={install} onOpenChange={setInstall} />
    </ShellActionsContext.Provider>
  )
}

export function useShellActions(): ShellActions {
  const context = useContext(ShellActionsContext)
  if (!context) throw new Error('useShellActions must be used inside <ShellActionsProvider>')
  return context
}
