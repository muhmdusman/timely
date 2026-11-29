'use client'

import { X } from 'lucide-react'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Button } from './button'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let scrollLocks = 0

function lockScroll() {
  scrollLocks += 1
  if (scrollLocks > 1) return
  const scrollbar = window.innerWidth - document.documentElement.clientWidth
  document.body.style.overflow = 'hidden'
  if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`
}

function unlockScroll() {
  scrollLocks = Math.max(0, scrollLocks - 1)
  if (scrollLocks > 0) return
  document.body.style.overflow = ''
  document.body.style.paddingRight = ''
}

type Phase = 'open' | 'closing' | 'closed'

const SIZES = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-2xl',
} as const

export interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  size?: keyof typeof SIZES
  /** Element to focus when opened (desktop only; phones focus the panel to avoid popping the keyboard). */
  initialFocus?: RefObject<HTMLElement | null>
  /** Closing on overlay click / Escape. Defaults to true. */
  dismissible?: boolean
  className?: string
  bodyClassName?: string
  headerAside?: ReactNode
}

/**
 * Accessible modal. Renders as a bottom sheet on phones and a centred dialog
 * from the `sm` breakpoint. Traps focus, restores it on close, locks page
 * scroll and plays enter/exit animations.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'md',
  initialFocus,
  dismissible = true,
  className,
  bodyClassName,
  headerAside,
}: DialogProps) {
  const [phase, setPhase] = useState<Phase>(open ? 'open' : 'closed')
  const [previousOpen, setPreviousOpen] = useState(open)
  const contentRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  if (open !== previousOpen) {
    setPreviousOpen(open)
    setPhase(open ? 'open' : 'closing')
  }

  // Fallback in case `animationend` never fires (reduced motion, hidden tab).
  useEffect(() => {
    if (phase !== 'closing') return
    const timer = setTimeout(() => setPhase('closed'), 260)
    return () => clearTimeout(timer)
  }, [phase])

  const isOpen = phase === 'open'

  useEffect(() => {
    if (!isOpen) return
    lockScroll()
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const node = contentRef.current
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const target = coarse
      ? node
      : (initialFocus?.current ?? node?.querySelector<HTMLElement>('[data-autofocus]') ?? node)
    requestAnimationFrame(() => target?.focus({ preventScroll: true }))
    return () => {
      unlockScroll()
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [isOpen, initialFocus])

  if (phase === 'closed' || typeof document === 'undefined') return null

  const close = () => onOpenChange(false)

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (dismissible) close()
      return
    }
    if (event.key !== 'Tab') return
    const node = contentRef.current
    if (!node) return
    const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => element.offsetParent !== null || element === document.activeElement
    )
    if (!items.length) {
      event.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50" data-state={phase}>
      <div
        aria-hidden
        data-state={phase}
        onClick={dismissible ? close : undefined}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px] duration-200 data-[state=closing]:animate-out data-[state=closing]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 dark:bg-black/60"
      />
      <div className="pointer-events-none absolute inset-0 flex items-end justify-center sm:items-center sm:p-6">
        <div
          ref={contentRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          tabIndex={-1}
          data-state={phase}
          onKeyDown={onKeyDown}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && phase === 'closing') setPhase('closed')
          }}
          className={cn(
            'pointer-events-auto relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[22px] bg-popover text-popover-foreground shadow-popover outline-none sm:max-h-[min(88dvh,760px)] sm:rounded-2xl',
            'duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] data-[state=closing]:animate-out data-[state=open]:animate-in',
            'max-sm:data-[state=closing]:slide-out-to-bottom max-sm:data-[state=open]:slide-in-from-bottom',
            'sm:data-[state=closing]:fade-out-0 sm:data-[state=closing]:zoom-out-97 sm:data-[state=open]:fade-in-0 sm:data-[state=open]:zoom-in-97',
            SIZES[size],
            className
          )}
        >
          <div aria-hidden className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-foreground/15 sm:hidden" />
          <header className="flex shrink-0 items-start gap-3 px-5 pt-4 sm:px-6 sm:pt-5">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-base font-semibold tracking-tight text-balance">
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className="mt-1 text-[13px] text-muted-foreground">
                  {description}
                </p>
              ) : null}
            </div>
            {headerAside}
            <Button variant="muted" size="icon-sm" onClick={close} aria-label="Close" className="-mt-1 -mr-2">
              <X />
            </Button>
          </header>
          <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6', bodyClassName)}>
            {children}
          </div>
          {footer ? (
            <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 bg-card/70 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-end sm:px-6 sm:pb-3">
              {footer}
            </footer>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  )
}
