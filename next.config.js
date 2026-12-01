const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

/**
 * One id per build, shared by Next.js and the service worker precache, so the
 * cached HTML always matches the cached JavaScript of the same deployment.
 */
const BUILD_ID = (process.env.WORKERS_CI_COMMIT_SHA || '').slice(0, 12) || crypto.randomBytes(8).toString('hex')

/**
 * App screens are static, client-rendered shells, so the same HTML works for
 * every user. Precaching them lets the installed app open any screen offline,
 * including ones the user never visited while online.
 * ("/" and "/_offline" are added by next-pwa itself.)
 */
const PRECACHED_ROUTES = ['/stats', '/habits', '/settings', '/attendance', '/login', '/signup', '/forgot-password']

/** Public files the app needs offline. Large marketing images are left out on purpose. */
const PRECACHED_PUBLIC = [
  'manifest.json',
  'brand/logo-mark.png',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
  'favicon_io/favicon.ico',
  'favicon_io/favicon-16x16.png',
  'favicon_io/favicon-32x32.png',
]

function fileRevision(relativePath) {
  const file = path.join(__dirname, 'public', relativePath)
  if (!fs.existsSync(file)) return null
  return crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex')
}

const additionalManifestEntries = [
  ...PRECACHED_PUBLIC.map((file) => ({ url: `/${file}`, revision: fileRevision(file) })).filter((entry) => entry.revision),
  ...PRECACHED_ROUTES.map((url) => ({ url, revision: BUILD_ID })),
]

const runtimeCaching = [
  {
    // Pages that are not precached (for example after a deploy adds a route).
    urlPattern: ({ sameOrigin, request, url }) =>
      sameOrigin && request.destination === 'document' && !url.pathname.startsWith('/auth/') && !url.pathname.startsWith('/api/'),
    handler: 'NetworkFirst',
    options: {
      cacheName: 'app-pages',
      networkTimeoutSeconds: 4,
      expiration: { maxEntries: 32, maxAgeSeconds: 7 * 24 * 60 * 60 },
    },
  },
  {
    urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/_next/static/'),
    handler: 'CacheFirst',
    options: {
      cacheName: 'next-static-assets',
      expiration: { maxEntries: 128, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
  {
    urlPattern: ({ sameOrigin, request }) =>
      sameOrigin && ['style', 'script', 'worker', 'font', 'image'].includes(request.destination),
    handler: 'StaleWhileRevalidate',
    options: {
      cacheName: 'app-static-assets',
      expiration: { maxEntries: 128, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
]

const withPWA = require('next-pwa')({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  // next-pwa only injects its register script into the Pages Router bundle.
  // The App Router app registers /sw.js itself (components/pwa/pwa-provider.tsx).
  register: false,
  // Never force a reload when the connection comes back; the sync engine handles it.
  reloadOnOnline: false,
  cacheOnFrontEndNav: false,
  // Wait for the user to accept updates so open tabs keep matching assets.
  skipWaiting: false,
  clientsClaim: true,
  cacheStartUrl: true,
  dynamicStartUrl: false,
  fallbacks: { document: '/_offline' },
  additionalManifestEntries,
  // Let precached pages match URLs that carry harmless query parameters.
  ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^next$/, /^reason$/, /^message$/, /^source$/],
  runtimeCaching,
  buildExcludes: [/middleware-manifest\.json$/, /app-build-manifest\.json$/],
})

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  generateBuildId: async () => BUILD_ID,
  async redirects() {
    return [
      { source: '/tracker', destination: '/habits', permanent: false },
      { source: '/tracker-new', destination: '/habits', permanent: false },
    ]
  },
}

module.exports = withPWA(nextConfig)
