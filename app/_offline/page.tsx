import type { Metadata } from 'next'
import { OfflineFallback } from '@/components/pwa/offline-fallback'

export const metadata: Metadata = {
  title: 'Offline',
  robots: { index: false },
}

/** Served by the service worker when a page that was never cached is opened offline. */
export default function OfflinePage() {
  return <OfflineFallback />
}
