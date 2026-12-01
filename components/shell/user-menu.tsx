'use client'

import { ChevronsUpDown, Github, LogOut, MessageSquare, Monitor, MonitorDown, Moon, Settings, Sun } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { usePWA } from '@/components/pwa/pwa-provider'
import { useTheme } from '@/components/theme/theme-provider'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { Avatar } from '@/components/ui/misc'
import { useAuth } from '@/lib/auth/auth-provider'
import { GITHUB_URL } from '@/lib/config'
import { cn } from '@/lib/utils'
import { useShellActions } from './shell-actions'
import { useSignOut } from './use-sign-out'

export function UserMenu({ variant }: { variant: 'sidebar' | 'compact' }) {
  const { user } = useAuth()
  const { theme, setTheme } = useTheme()
  const { canInstall, isInstalled } = usePWA()
  const { openFeedback, openInstall } = useShellActions()
  const { signOut } = useSignOut()
  const router = useRouter()

  if (!user) return null
  const displayName = user.name ?? user.email?.split('@')[0] ?? 'Account'

  return (
    <Menu className={variant === 'sidebar' ? 'w-full' : undefined}>
      <MenuTrigger
        aria-label="Account menu"
        className={cn(
          'outline-none transition-[background-color,scale] focus-visible:ring-2 focus-visible:ring-ring',
          variant === 'sidebar'
            ? 'flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-sidebar-accent/70 data-[state=open]:bg-sidebar-accent'
            : 'rounded-full active:scale-[0.96]'
        )}
      >
        <Avatar src={user.avatarUrl} name={user.name ?? user.email} />
        {variant === 'sidebar' ? (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-medium">{displayName}</span>
              <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          </>
        ) : null}
      </MenuTrigger>
      <MenuContent
        side={variant === 'sidebar' ? 'top' : 'bottom'}
        align={variant === 'sidebar' ? 'start' : 'end'}
        className={variant === 'sidebar' ? 'w-[calc(100%+0.5rem)]' : 'w-64'}
      >
        <MenuLabel className="pb-2">
          <span className="block truncate text-[13px] font-medium text-foreground">{displayName}</span>
          <span className="block truncate font-normal">{user.email}</span>
        </MenuLabel>
        <MenuSeparator />
        <MenuLabel>Theme</MenuLabel>
        <MenuRadioItem checked={theme === 'light'} onSelect={() => setTheme('light')} icon={<Sun />}>
          Light
        </MenuRadioItem>
        <MenuRadioItem checked={theme === 'dark'} onSelect={() => setTheme('dark')} icon={<Moon />}>
          Dark
        </MenuRadioItem>
        <MenuRadioItem checked={theme === 'system'} onSelect={() => setTheme('system')} icon={<Monitor />}>
          System
        </MenuRadioItem>
        <MenuSeparator />
        <MenuItem icon={<Settings />} onSelect={() => router.push('/settings')}>
          Settings
        </MenuItem>
        <MenuItem icon={<MessageSquare />} onSelect={openFeedback}>
          Send feedback
        </MenuItem>
        {canInstall || !isInstalled ? (
          <MenuItem icon={<MonitorDown />} onSelect={openInstall}>
            Install app
          </MenuItem>
        ) : null}
        <MenuItem icon={<Github />} onSelect={() => window.open(GITHUB_URL, '_blank', 'noopener,noreferrer')}>
          GitHub
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<LogOut />} destructive onSelect={() => void signOut()}>
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
