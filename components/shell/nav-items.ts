import { CalendarClock, ChartColumn, ClipboardCheck, ListChecks, Settings, type LucideIcon } from 'lucide-react'

export interface NavItem {
  href: string
  label: string
  shortLabel?: string
  icon: LucideIcon
  adminOnly?: boolean
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Today', icon: CalendarClock },
  { href: '/stats', label: 'Insights', icon: ChartColumn },
  { href: '/habits', label: 'Habits', icon: ListChecks },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/attendance', label: 'Attendance', icon: ClipboardCheck, adminOnly: true },
]

export function isActivePath(pathname: string | null, href: string) {
  if (!pathname) return false
  if (href === '/') return pathname === '/'
  return pathname === href || pathname.startsWith(`${href}/`)
}
