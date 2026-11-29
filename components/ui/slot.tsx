import { Children, cloneElement, isValidElement, type HTMLAttributes, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type AnyProps = Record<string, unknown>

/**
 * Minimal `asChild` helper: merges props onto the single child element.
 * Event handlers from both are called (child first), class names are merged.
 */
export function Slot({ children, ...slotProps }: HTMLAttributes<HTMLElement> & { children?: ReactNode }) {
  const child = Children.only(children)
  if (!isValidElement(child)) return null
  const childProps = child.props as AnyProps
  const merged: AnyProps = { ...slotProps, ...childProps }

  for (const [key, value] of Object.entries(slotProps)) {
    const childValue = childProps[key]
    if (/^on[A-Z]/.test(key) && typeof value === 'function' && typeof childValue === 'function') {
      merged[key] = (...args: unknown[]) => {
        ;(childValue as (...a: unknown[]) => void)(...args)
        ;(value as (...a: unknown[]) => void)(...args)
      }
    }
  }

  merged.className = cn(slotProps.className, childProps.className as string | undefined)
  if (slotProps.style || childProps.style) {
    merged.style = { ...(slotProps.style as object), ...(childProps.style as object) }
  }

  return cloneElement(child as ReactElement<AnyProps>, merged)
}
