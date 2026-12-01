import { CalendarClock, ChartColumn, WifiOff } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Logo, LogoMark } from '@/components/brand/logo'
import { APP_TAGLINE } from '@/lib/config'

const DEMO_DAY = [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.35, 0.6, 0.95, 0.95, 0.8, 0.95, 0.45, 0.7, 0.95, 0.85, 0.55, 0.3, 0.65, 0.4, 0.25, 0.5, 0.2, 0.1]

const FEATURES = [
  { icon: CalendarClock, title: 'Hour by hour', text: 'Log a whole morning in one drag, or one tap for right now.' },
  { icon: ChartColumn, title: 'Honest insights', text: 'See productive, necessary, idle and wasted time at a glance.' },
  { icon: WifiOff, title: 'Works offline', text: 'Everything saves on your device and syncs when you’re back.' },
]

/** Split layout for sign-in screens: brand story on the left, form on the right. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-[#141414] p-10 text-white lg:flex lg:flex-col">
        <div aria-hidden className="pointer-events-none absolute -top-40 -right-32 size-[520px] rounded-full bg-[radial-gradient(circle,rgba(242,92,42,0.42),transparent_65%)]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-48 -left-24 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(242,92,42,0.16),transparent_70%)]" />
        <Link href="/" className="relative inline-flex w-fit items-center gap-2">
          <LogoMark className="size-8" />
          <span className="text-lg font-semibold tracking-tight">Timely</span>
        </Link>

        <div className="relative mt-auto max-w-md">
          <h1 className="text-[40px] leading-[1.05] font-semibold tracking-tight text-balance">{APP_TAGLINE}</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-white/65 text-pretty">
            Timely makes every hour of your day visible, so you can spot the time that slips away and protect the time that matters.
          </p>

          <div className="mt-10 rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10 backdrop-blur-sm">
            <div className="flex items-center justify-between text-xs text-white/55">
              <span>Today</span>
              <span className="tabular-nums">16 of 24 hours logged</span>
            </div>
            <div className="mt-3 grid grid-cols-12 gap-1.5" aria-hidden>
              {DEMO_DAY.map((value, index) => (
                <span key={index} className="aspect-square rounded-[5px]" style={{ backgroundColor: `rgba(242, 92, 42, ${0.12 + value * 0.8})` }} />
              ))}
            </div>
          </div>

          <ul className="mt-10 grid gap-5">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="flex gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10">
                  <feature.icon className="size-4 text-[#ff8a5c]" />
                </span>
                <span>
                  <span className="block text-[14px] font-medium">{feature.title}</span>
                  <span className="block text-[13px] text-white/55">{feature.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative mt-12 text-xs text-white/40">Free and open source · Your data stays yours</p>
      </aside>

      <main className="flex flex-col px-5 py-8 sm:px-10">
        <div className="lg:hidden">
          <Link href="/" className="inline-flex">
            <Logo />
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  )
}

export function AuthHeading({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="mb-7">
      <h2 className="text-2xl font-semibold tracking-tight text-balance">{title}</h2>
      {description ? <p className="mt-1.5 text-sm text-muted-foreground text-pretty">{description}</p> : null}
    </div>
  )
}
