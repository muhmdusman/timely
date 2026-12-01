'use client'

import { Check } from 'lucide-react'
import {
  type ComponentProps,
  createContext,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { cn } from '@/lib/utils'

interface MenuContextValue {
  open: boolean
  setOpen: (open: boolean, options?: { focusTrigger?: boolean }) => void
  triggerRef: RefObject<HTMLButtonElement | null>
  contentRef: RefObject<HTMLDivElement | null>
  menuId: string
  focusFirstRef: RefObject<boolean>
}

const MenuContext = createContext<MenuContextValue | null>(null)

function useMenu() {
  const context = useContext(MenuContext)
  if (!context) throw new Error('Menu components must be used inside <Menu>')
  return context
}

export function Menu({ children, className }: { children: ReactNode; className?: string }) {
  const [open, setOpenState] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const focusFirstRef = useRef(false)
  const menuId = useId()

  const setOpen = useCallback((next: boolean, options?: { focusTrigger?: boolean }) => {
    setOpenState(next)
    if (!next && options?.focusTrigger) triggerRef.current?.focus()
  }, [])

  const value = useMemo(
    () => ({ open, setOpen, triggerRef, contentRef, menuId, focusFirstRef }),
    [open, setOpen, menuId]
  )

  return (
    <MenuContext.Provider value={value}>
      <div className={cn('relative inline-flex', className)}>{children}</div>
    </MenuContext.Provider>
  )
}

export function MenuTrigger({ className, onClick, onKeyDown, ...props }: ComponentProps<'button'>) {
  const { open, setOpen, triggerRef, menuId, focusFirstRef } = useMenu()
  return (
    <button
      ref={triggerRef}
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      data-state={open ? 'open' : 'closed'}
      className={className}
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented) return
        focusFirstRef.current = event.detail === 0
        setOpen(!open)
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          focusFirstRef.current = true
          setOpen(true)
        }
      }}
      {...props}
    />
  )
}

function menuItems(node: HTMLElement | null) {
  if (!node) return []
  return Array.from(node.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])'))
}

export function MenuContent({
  children,
  className,
  align = 'end',
  side = 'bottom',
}: {
  children: ReactNode
  className?: string
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
}) {
  const { open, setOpen, triggerRef, contentRef, menuId, focusFirstRef } = useMenu()

  useEffect(() => {
    if (!open) return
    const node = contentRef.current
    if (focusFirstRef.current) menuItems(node)[0]?.focus()
    else node?.focus({ preventScroll: true })

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (node?.contains(target) || triggerRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, setOpen, triggerRef, contentRef, focusFirstRef])

  if (!open) return null

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = menuItems(contentRef.current)
    const index = items.indexOf(document.activeElement as HTMLElement)
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        items[(index + 1) % items.length]?.focus()
        break
      case 'ArrowUp':
        event.preventDefault()
        items[(index - 1 + items.length) % items.length]?.focus()
        break
      case 'Home':
        event.preventDefault()
        items[0]?.focus()
        break
      case 'End':
        event.preventDefault()
        items[items.length - 1]?.focus()
        break
      case 'Escape':
        event.preventDefault()
        event.stopPropagation()
        setOpen(false, { focusTrigger: true })
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  return (
    <div
      ref={contentRef}
      id={menuId}
      role="menu"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={cn(
        'absolute z-50 min-w-52 overflow-hidden rounded-xl bg-popover p-1 text-sm text-popover-foreground shadow-popover outline-none',
        'animate-in duration-150 fade-in-0 zoom-in-97',
        side === 'bottom' ? 'top-full mt-2 slide-in-from-top-1' : 'bottom-full mb-2 slide-in-from-bottom-1',
        align === 'end' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
        className
      )}
    >
      {children}
    </div>
  )
}

interface MenuItemProps extends Omit<ComponentProps<'button'>, 'onSelect'> {
  onSelect?: () => void
  icon?: ReactNode
  destructive?: boolean
  shortcut?: ReactNode
  /** Keep the menu open after selecting. */
  keepOpen?: boolean
}

export function MenuItem({
  onSelect,
  icon,
  destructive,
  shortcut,
  keepOpen,
  className,
  children,
  disabled,
  ...props
}: MenuItemProps) {
  const { setOpen } = useMenu()
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={() => {
        if (disabled) return
        onSelect?.()
        if (!keepOpen) setOpen(false, { focusTrigger: true })
      }}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] outline-none transition-colors',
        'focus-visible:bg-accent hover:bg-accent disabled:pointer-events-none disabled:opacity-50',
        "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
        destructive && 'text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 [&_svg]:text-destructive',
        className
      )}
      {...props}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut ? <span className="ml-auto text-xs text-muted-foreground">{shortcut}</span> : null}
    </button>
  )
}

export function MenuRadioItem({
  checked,
  onSelect,
  icon,
  children,
}: {
  checked: boolean
  onSelect: () => void
  icon?: ReactNode
  children: ReactNode
}) {
  const { setOpen } = useMenu()
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={-1}
      onClick={() => {
        onSelect()
        setOpen(false, { focusTrigger: true })
      }}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] outline-none transition-colors hover:bg-accent focus-visible:bg-accent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {checked ? <Check className="text-foreground!" /> : null}
    </button>
  )
}

export function MenuLabel({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground', className)} {...props} />
}

export function MenuSeparator({ className }: { className?: string }) {
  return <div role="separator" className={cn('-mx-1 my-1 h-px bg-border/80', className)} />
}
