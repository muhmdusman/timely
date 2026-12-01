'use client'

import type { ReactNode } from 'react'
import { PWAProvider } from '@/components/pwa/pwa-provider'
import { ThemeProvider } from '@/components/theme/theme-provider'
import { ConfirmProvider } from '@/components/ui/confirm'
import { Toaster } from '@/components/ui/toast'
import { AuthProvider } from '@/lib/auth/auth-provider'
import { PreferencesProvider } from '@/lib/preferences'

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <PWAProvider>
        <AuthProvider>
          <PreferencesProvider>
            <ConfirmProvider>
              {children}
              <Toaster />
            </ConfirmProvider>
          </PreferencesProvider>
        </AuthProvider>
      </PWAProvider>
    </ThemeProvider>
  )
}
