import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const badgeVariants = cva(
  'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums [&_svg]:size-3 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-secondary text-secondary-foreground',
        outline: 'border border-border text-muted-foreground',
        brand: 'bg-brand/12 text-brand-text',
        success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        warning: 'bg-amber-500/14 text-amber-700 dark:text-amber-300',
        danger: 'bg-red-500/12 text-red-700 dark:text-red-300',
        info: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
        solid: 'bg-foreground text-background',
      },
    },
    defaultVariants: { variant: 'default' },
  }
)

export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}
