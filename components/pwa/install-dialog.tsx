'use client'

import { MonitorDown, Share, SquarePlus, WifiOff, Zap } from 'lucide-react'
import { LogoMark } from '@/components/brand/logo'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { usePWA } from './pwa-provider'

export function InstallDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { canInstall, isIOS, promptInstall, isInstalled } = usePWA()

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Install Timely"
      description="Get a full-screen app that opens instantly and works without a connection."
      size="sm"
      footer={
        canInstall ? (
          <>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Not now
            </Button>
            <Button
              onClick={async () => {
                const result = await promptInstall()
                if (result !== 'dismissed') onOpenChange(false)
              }}
            >
              <MonitorDown />
              Install
            </Button>
          </>
        ) : (
          <Button onClick={() => onOpenChange(false)}>Got it</Button>
        )
      }
    >
      <div className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-surface">
        <span className="flex size-12 items-center justify-center rounded-xl bg-background shadow-surface">
          <LogoMark className="size-8" />
        </span>
        <div>
          <p className="font-medium">Timely</p>
          <p className="text-[13px] text-muted-foreground">{isInstalled ? 'Installed on this device' : 'Hour tracker'}</p>
        </div>
      </div>

      <ul className="mt-4 grid gap-2.5 text-[13px]">
        <li className="flex items-center gap-2.5">
          <WifiOff className="size-4 text-muted-foreground" /> Log hours offline, sync later
        </li>
        <li className="flex items-center gap-2.5">
          <Zap className="size-4 text-muted-foreground" /> Opens instantly from your home screen
        </li>
      </ul>

      {!canInstall ? (
        <div className="mt-5 rounded-xl border border-border/70 p-4 text-[13px]">
          {isIOS ? (
            <ol className="grid grid-cols-1 gap-3">
              <li className="flex items-center gap-2.5">
                <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">1</span>
                Tap <Share className="size-4" aria-label="Share" /> in Safari’s toolbar
              </li>
              <li className="flex items-center gap-2.5">
                <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">2</span>
                Choose <SquarePlus className="size-4" aria-hidden /> <span className="font-medium">Add to Home Screen</span>
              </li>
            </ol>
          ) : isInstalled ? (
            <p>Timely is already installed. Open it from your home screen, dock or app launcher.</p>
          ) : (
            <p>
              Use your browser’s install option: the install icon in the address bar on Chrome and Edge, or{' '}
              <span className="font-medium">File → Add to Dock</span> in Safari on macOS.
            </p>
          )}
        </div>
      ) : null}
    </Dialog>
  )
}
