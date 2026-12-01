'use client'

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { toast } from '@/components/ui/toast'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type InstallResult = 'accepted' | 'dismissed' | 'unavailable'

interface PWAContextValue {
  /** The browser offered a native install prompt. */
  canInstall: boolean
  /** Running as an installed app. */
  isInstalled: boolean
  /** iOS Safari: installation is manual (Share → Add to Home Screen). */
  isIOS: boolean
  promptInstall: () => Promise<InstallResult>
  updateAvailable: boolean
  applyUpdate: () => void
}

const PWAContext = createContext<PWAContextValue | null>(null)

const UPDATE_TOAST_ID = 'pwa-update'

function subscribeDisplayMode(listener: () => void) {
  const media = window.matchMedia('(display-mode: standalone)')
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}

function readInstalled() {
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

function readIOS() {
  const ua = navigator.userAgent
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

const noopSubscribe = () => () => undefined

export function PWAProvider({ children }: { children: ReactNode }) {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null)
  const reloadRequested = useRef(false)
  const isInstalled = useSyncExternalStore(subscribeDisplayMode, readInstalled, () => false)
  const isIOS = useSyncExternalStore(noopSubscribe, readIOS, () => false)

  const applyUpdate = useCallback(() => {
    reloadRequested.current = true
    if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' })
    else window.location.reload()
  }, [waitingWorker])

  // Install prompt
  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstallEvent(null)
      toast.success('Timely is installed', { description: 'Open it from your home screen or dock.' })
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  // Service worker registration and updates. next-pwa only injects its
  // register script into the Pages Router bundle, so an App Router app has to
  // register the worker itself.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return

    let registration: ServiceWorkerRegistration | null = null
    let cancelled = false
    const hadController = Boolean(navigator.serviceWorker.controller)

    const watch = (worker: ServiceWorker | null) => {
      if (!worker) return
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          setWaitingWorker(worker)
        }
        if (worker.state === 'activated' && !hadController) {
          toast.success('Ready to work offline', {
            description: 'Timely now opens and saves your hours without a connection.',
          })
        }
      })
    }

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (cancelled) return
        registration = reg
        if (reg.waiting && navigator.serviceWorker.controller) setWaitingWorker(reg.waiting)
        watch(reg.installing)
        reg.addEventListener('updatefound', () => watch(reg.installing))
      })
      .catch((error) => console.warn('[timely] service worker registration failed', error))

    const checkForUpdate = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      registration?.update().catch(() => undefined)
    }
    const interval = setInterval(checkForUpdate, 30 * 60_000)
    document.addEventListener('visibilitychange', checkForUpdate)
    window.addEventListener('online', checkForUpdate)

    let reloading = false
    const onControllerChange = () => {
      // The first install also changes the controller; only reload when the user asked for it.
      if (!reloadRequested.current || reloading) return
      reloading = true
      window.location.reload()
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    return () => {
      cancelled = true
      clearInterval(interval)
      document.removeEventListener('visibilitychange', checkForUpdate)
      window.removeEventListener('online', checkForUpdate)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])

  useEffect(() => {
    if (!waitingWorker) return
    toast.info('A new version of Timely is ready', {
      id: UPDATE_TOAST_ID,
      description: 'Reload to update. Your data is saved.',
      duration: Infinity,
      action: { label: 'Reload', onClick: applyUpdate },
    })
  }, [waitingWorker, applyUpdate])

  const promptInstall = useCallback(async (): Promise<InstallResult> => {
    if (!installEvent) return 'unavailable'
    await installEvent.prompt()
    const choice = await installEvent.userChoice
    setInstallEvent(null)
    return choice.outcome
  }, [installEvent])

  const value = useMemo<PWAContextValue>(
    () => ({
      canInstall: Boolean(installEvent) && !isInstalled,
      isInstalled,
      isIOS,
      promptInstall,
      updateAvailable: Boolean(waitingWorker),
      applyUpdate,
    }),
    [installEvent, isInstalled, isIOS, promptInstall, waitingWorker, applyUpdate]
  )

  return <PWAContext.Provider value={value}>{children}</PWAContext.Provider>
}

export function usePWA(): PWAContextValue {
  const context = useContext(PWAContext)
  if (!context) throw new Error('usePWA must be used inside <PWAProvider>')
  return context
}
