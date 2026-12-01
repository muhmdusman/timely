import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/logo-mark.png"
      alt=""
      width={256}
      height={256}
      draggable={false}
      className={cn('size-7 shrink-0 select-none', className)}
    />
  )
}

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark className={markClassName} />
      <span className="text-[17px] font-semibold tracking-tight text-foreground">Timely</span>
    </span>
  )
}
