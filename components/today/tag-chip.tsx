import { Check, X } from 'lucide-react'
import type { ComponentProps } from 'react'
import { CATEGORIES, type CategoryId } from '@/lib/tags'
import { cn } from '@/lib/utils'

export function CategoryDot({ category, className }: { category: CategoryId; className?: string }) {
  return <span aria-hidden className={cn('size-2 shrink-0 rounded-full', CATEGORIES[category].dot, className)} />
}

interface TagChipProps extends Omit<ComponentProps<'button'>, 'children'> {
  tag: string
  category: CategoryId
  selected?: boolean
}

/** Toggleable tag used in pickers. */
export function TagChip({ tag, category, selected = false, className, ...props }: TagChipProps) {
  const meta = CATEGORIES[category]
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 text-[13px] whitespace-nowrap outline-none select-none',
        'transition-[background-color,border-color,color,box-shadow,scale] duration-150 active:scale-[0.96] focus-visible:ring-[3px] focus-visible:ring-ring',
        selected
          ? cn('border-transparent font-medium text-foreground ring-1', meta.soft, meta.ring)
          : 'border-border bg-background text-foreground/85 hover:border-foreground/15 hover:bg-accent',
        className
      )}
      {...props}
    >
      {selected ? <Check className={cn('-ml-0.5 size-3.5', meta.text)} strokeWidth={2.5} /> : <CategoryDot category={category} />}
      <span className="truncate">{tag}</span>
    </button>
  )
}

/** Read-only tag label shown in lists and the timeline. */
export function TagPill({
  tag,
  category,
  onRemove,
  className,
}: {
  tag: string
  category: CategoryId
  onRemove?: () => void
  className?: string
}) {
  const meta = CATEGORIES[category]
  return (
    <span
      className={cn(
        'inline-flex h-6 max-w-full items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap text-foreground/90',
        meta.soft,
        className
      )}
    >
      <CategoryDot category={category} className="size-1.5" />
      <span className="truncate">{tag}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${tag}`}
          className="-mr-1 rounded p-0.5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </span>
  )
}
