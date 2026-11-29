'use client'

import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert, X } from 'lucide-react'
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { cn } from '@/lib/utils'

type ToastType = 'default' | 'success' | 'error' | 'info' | 'warning' | 'loading'

interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastOptions {
  id?: string
  description?: ReactNode
  action?: ToastAction
  /** Milliseconds. `Infinity` keeps it until dismissed. */
  duration?: number
}

interface ToastRecord extends ToastOptions {
  id: string
  type: ToastType
  title: ReactNode
  closing: boolean
  version: number
}

const EMPTY: ToastRecord[] = []
let toasts: ToastRecord[] = EMPTY
let counter = 0
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

function upsert(record: Omit<ToastRecord, 'closing' | 'version'>) {
  const index = toasts.findIndex((item) => item.id === record.id)
  if (index >= 0) {
    toasts = toasts.map((item, i) =>
      i === index ? { ...item, ...record, closing: false, version: item.version + 1 } : item
    )
  } else {
    toasts = [...toasts, { ...record, closing: false, version: 0 }].slice(-4)
  }
  emit()
}

export function dismissToast(id: string) {
  if (!toasts.some((item) => item.id === id && !item.closing)) return
  toasts = toasts.map((item) => (item.id === id ? { ...item, closing: true } : item))
  emit()
  setTimeout(() => {
    toasts = toasts.filter((item) => item.id !== id || !item.closing)
    emit()
  }, 200)
}

function create(type: ToastType) {
  return (title: ReactNode, options: ToastOptions = {}) => {
    counter += 1
    const id = options.id ?? `toast-${counter}`
    upsert({ ...options, id, type, title })
    return id
  }
}

export const toast = Object.assign(create('default'), {
  success: create('success'),
  error: create('error'),
  info: create('info'),
  warning: create('warning'),
  loading: create('loading'),
  dismiss: dismissToast,
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const ICONS: Record<ToastType, ReactNode> = {
  default: null,
  success: <CircleCheck className="size-[18px] text-emerald-600 dark:text-emerald-400" />,
  error: <CircleAlert className="size-[18px] text-destructive" />,
  info: <Info className="size-[18px] text-sky-600 dark:text-sky-400" />,
  warning: <TriangleAlert className="size-[18px] text-amber-600 dark:text-amber-400" />,
  loading: <LoaderCircle className="size-[18px] animate-spin text-muted-foreground" />,
}

function ToastItem({ item }: { item: ToastRecord }) {
  const [hovered, setHovered] = useState(false)
  const duration = item.duration ?? (item.type === 'loading' ? Infinity : item.action ? 6500 : 4200)

  useEffect(() => {
    if (hovered || item.closing || !Number.isFinite(duration)) return
    const timer = setTimeout(() => dismissToast(item.id), duration)
    return () => clearTimeout(timer)
  }, [hovered, item.closing, item.id, item.version, duration])

  return (
    <div
      role={item.type === 'error' ? 'alert' : 'status'}
      data-state={item.closing ? 'closing' : 'open'}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      className={cn(
        'pointer-events-auto flex w-full items-start gap-3 rounded-xl bg-popover py-3 pr-2.5 pl-3.5 text-sm text-popover-foreground shadow-popover sm:w-[360px]',
        'duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 max-sm:data-[state=open]:slide-in-from-top-2 sm:data-[state=open]:slide-in-from-bottom-2',
        'data-[state=closing]:animate-out data-[state=closing]:fade-out-0 data-[state=closing]:zoom-out-95'
      )}
    >
      {ICONS[item.type] ? <span className="mt-px shrink-0">{ICONS[item.type]}</span> : null}
      <div className="min-w-0 flex-1 py-px">
        <p className="leading-5 font-medium text-pretty">{item.title}</p>
        {item.description ? <div className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{item.description}</div> : null}
      </div>
      {item.action ? (
        <button
          type="button"
          onClick={() => {
            item.action?.onClick()
            dismissToast(item.id)
          }}
          className="shrink-0 rounded-md bg-foreground px-2.5 py-1 text-[13px] font-medium text-background transition-[opacity,scale] hover:opacity-90 active:scale-[0.96]"
        >
          {item.action.label}
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => dismissToast(item.id)}
        className="-my-0.5 shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

export function Toaster() {
  const items = useSyncExternalStore(subscribe, () => toasts, () => EMPTY)
  return (
    <section
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:inset-x-auto sm:top-auto sm:right-0 sm:bottom-0 sm:items-end sm:p-5"
    >
      {items.map((item) => (
        <ToastItem key={item.id} item={item} />
      ))}
    </section>
  )
}
