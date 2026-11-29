'use client'

import {
  Children,
  cloneElement,
  type ComponentProps,
  isValidElement,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
  useId,
  useRef,
  useState,
} from 'react'
import { clamp, cn, initials as getInitials } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Tooltip (CSS only; shows on hover and on keyboard focus)
// ---------------------------------------------------------------------------

export function Tooltip({
  content,
  children,
  side = 'top',
  className,
}: {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'bottom' | 'right'
  className?: string
}) {
  const id = useId()
  const child = Children.only(children)
  return (
    <span className={cn('group/tooltip relative inline-flex', className)}>
      {isValidElement(child)
        ? cloneElement(child as ReactElement<Record<string, unknown>>, { 'aria-describedby': id })
        : child}
      <span
        role="tooltip"
        id={id}
        className={cn(
          'pointer-events-none absolute z-50 w-max max-w-56 rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background opacity-0 shadow-md',
          'transition-[opacity,translate] duration-150 group-hover/tooltip:opacity-100 group-has-[:focus-visible]/tooltip:opacity-100',
          side === 'top' && 'bottom-full left-1/2 mb-2 -translate-x-1/2 translate-y-0.5 group-hover/tooltip:translate-y-0',
          side === 'bottom' && 'top-full left-1/2 mt-2 -translate-x-1/2 -translate-y-0.5 group-hover/tooltip:translate-y-0',
          side === 'right' && 'top-1/2 left-full ml-2 -translate-y-1/2'
        )}
      >
        {content}
      </span>
    </span>
  )
}

// ---------------------------------------------------------------------------
// Segmented control (radio group)
// ---------------------------------------------------------------------------

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  title?: string
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className,
  size = 'default',
  stretch = false,
}: {
  value: T
  onChange: (value: T) => void
  options: SegmentOption<T>[]
  ariaLabel: string
  className?: string
  size?: 'sm' | 'default'
  stretch?: boolean
}) {
  const groupRef = useRef<HTMLDivElement>(null)

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const index = options.findIndex((option) => option.value === value)
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
    const next = options[(index + delta + options.length) % options.length]
    onChange(next.value)
    requestAnimationFrame(() => {
      groupRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus()
    })
  }

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn('inline-flex items-center gap-0.5 rounded-[10px] bg-muted p-[3px]', stretch && 'flex w-full', className)}
    >
      {options.map((option) => {
        const checked = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[7px] font-medium whitespace-nowrap text-muted-foreground outline-none',
              'transition-[color,background-color,box-shadow] duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
              'aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-surface [&_svg]:size-3.5',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
              stretch && 'flex-1'
            )}
          >
            {option.icon}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Switch
// ---------------------------------------------------------------------------

export function Switch({
  checked,
  onCheckedChange,
  className,
  ...props
}: Omit<ComponentProps<'button'>, 'onChange'> & { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'group/switch relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full bg-input p-0.5 outline-none transition-colors duration-200',
        'focus-visible:ring-[3px] focus-visible:ring-ring aria-checked:bg-primary disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <span className="pointer-events-none block size-5 rounded-full bg-background shadow-sm ring-1 ring-black/5 transition-transform duration-200 ease-out group-aria-checked/switch:translate-x-4" />
    </button>
  )
}

// ---------------------------------------------------------------------------
// Skeleton, Kbd, Separator
// ---------------------------------------------------------------------------

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return <div aria-hidden className={cn('animate-pulse rounded-lg bg-muted', className)} {...props} />
}

export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'pointer-events-none inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-border bg-background px-1 font-mono text-[10px] font-medium text-muted-foreground shadow-[0_1px_0_var(--border)]',
        className
      )}
      {...props}
    />
  )
}

export function Separator({ className }: { className?: string }) {
  return <div role="separator" className={cn('h-px w-full bg-border/80', className)} />
}

// ---------------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------------

export function Avatar({
  src,
  name,
  className,
}: {
  src?: string | null
  name?: string | null
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className={cn(
        'relative inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-orange-200 to-rose-300 text-[11px] font-semibold text-orange-950 ring-1 ring-black/5 dark:from-orange-400/30 dark:to-rose-400/30 dark:text-orange-100 dark:ring-white/10',
        className
      )}
    >
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{getInitials(name)}</span>
      )}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Progress ring and bar
// ---------------------------------------------------------------------------

export function ProgressRing({
  value,
  max = 1,
  size = 44,
  stroke = 4,
  color = 'var(--brand)',
  className,
  children,
  label,
}: {
  value: number
  max?: number
  size?: number
  stroke?: number
  color?: string
  className?: string
  children?: ReactNode
  label?: string
}) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = max > 0 ? clamp(value / max, 0, 1) : 0
  return (
    <div
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" className="stroke-foreground/8" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          stroke={color}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      {children ? <div className="absolute inset-0 flex items-center justify-center">{children}</div> : null}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      {icon ? (
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-background text-muted-foreground shadow-surface [&_svg]:size-5">
          {icon}
        </div>
      ) : null}
      <h3 className="text-[15px] font-semibold tracking-tight text-balance">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-[13px] text-muted-foreground text-pretty">{description}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}
