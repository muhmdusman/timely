# Offline & PWA guide

Timely is local-first. Every screen reads from IndexedDB on the device, every change is written there first, and a sync engine pushes changes to Supabase in the background. The service worker keeps the app itself available offline.

## What works offline

| Feature | Offline behaviour |
| --- | --- |
| Opening the app | All app screens are precached at install time, including ones never visited online |
| Today, calendar, timeline | Reads the local copy (the last 120 days are downloaded in the background) |
| Logging, editing, clearing hours | Saved instantly on the device, queued for sync |
| Saved tags and categories | Saved on the device, queued for sync |
| Habits and check-ins | Saved on the device, queued for sync |
| Insights and CSV/JSON export | Computed from the local copy |
| Sign in, sign up, feedback | Need a connection (the UI says so) |

When the connection comes back, queued changes sync automatically. The page is never force-reloaded.

## Bugs fixed in v2

These were the causes of the old "offline mode" problems:

1. **The service worker was never registered.** `next-pwa` 5.x injects its register script into the Pages Router `main.js` bundle. App Router pages only load `main-app.js`, so `/sw.js` never registered and nothing was cached. The app now registers the worker itself in `components/pwa/pwa-provider.tsx`.
2. **Forced reload when the connection returned.** `next-pwa` defaults to `reloadOnOnline: true`, which reloads the page on the `online` event and throws away anything being typed. It is now disabled.
3. **"Offline Login Required" after about an hour offline.** When the access token expires and the refresh request cannot reach the network, Supabase's `getSession()` returns `null` even though the refresh token is still stored. The auth provider now keeps a small identity snapshot from the last good session and runs in an offline state until the session can be refreshed (`lib/auth/auth-provider.tsx`).
4. **Broken local cache keys.** The old cache store had a unique index on `[user_id, date, hour]` but rows were written with different ids (server UUIDs, `pending-…`, `user-date-hour`). Writes then failed with `ConstraintError`, which aborted whole transactions, left stale data offline and stopped the UI from refreshing after an offline edit. Entries are now keyed deterministically by `user|date|hour`.
5. **Partial offline data.** Only days the user had opened online were cached, so the month view and stats were mostly empty offline. Visible ranges are refreshed from the server and the last 120 days are downloaded in the background.
6. **Screens failing offline.** Stats and Settings called `getUser()` (a network request) and redirected to `/login` when it failed. All screens now use the shared offline-aware auth state.
7. **Duplicate and lost queued changes.** Each offline save added another queue row, and a sync could drop an edit made while a request was in flight. The outbox now holds one item per entity and removes it only if it was not edited again during the push.

## How it fits together

| Piece | File | Role |
| --- | --- | --- |
| Local storage | `lib/offline/storage.ts` | IndexedDB schema v3, migration of v1/v2 data, in-memory fallback when IndexedDB is blocked |
| Repository | `lib/offline/repo.ts` | All reads and writes. Each write updates the entity and the outbox in one transaction |
| Sync engine | `lib/offline/sync.ts` | Pushes the outbox, refreshes data from Supabase, retries with backoff |
| Change events | `lib/offline/events.ts` | Notifies views (and other tabs through `BroadcastChannel`) when data changes |
| React hooks | `lib/offline/hooks.ts` | `useDayEntries`, `useEntriesInRange`, `useHabits`, `useSyncStatus`, … |
| Auth | `lib/auth/auth-provider.tsx` | Session state that survives offline starts |
| Preferences | `lib/preferences.tsx` | Week start, time format and tag categories, synced through `user_metadata.timely_prefs` |
| Service worker | `next.config.js` + `components/pwa/pwa-provider.tsx` | Precache, runtime caching, registration and update prompts |

### Sync rules

- **Push:** one sync at a time per device (single flight plus the Web Locks API across tabs). Items are pushed in the order they were first queued, so a habit is created before its check-ins.
- **Network errors** pause the queue and retry after 5 s, 15 s, 30 s, 1 min, 2 min, then every 5 min. The queue also retries on reconnect and when the app becomes visible. Network errors never count as failed attempts.
- **Expired sessions** trigger one `refreshSession()` and a retry. If the session is gone for good, the user is sent to sign in and queued changes stay on the device until they do.
- **Rejected changes** (for example a missing table) are retried three times, then marked as failed. They no longer block other changes and can be retried or discarded from the sync dialog or Settings.
- **Pull:** refreshing a range replaces the local rows with the server rows, except rows that have a queued change or were edited locally after the request started. Pulls only run with a valid session for the same user, because an anonymous request returns no rows and would otherwise wipe the local copy.
- **Conflicts:** last write wins. A change made on this device overwrites the server row when it syncs.

### Migration of existing offline data

The database name `ghanto-hisaab-offline` is unchanged. Opening v2 upgrades the schema from version 2 to 3 and copies the old caches and pending queues into the new stores, so anything saved offline with the old app still syncs.

## Service worker

Configured in `next.config.js` (`next-pwa` with Workbox):

- `register: false`, `reloadOnOnline: false`, `skipWaiting: false`, `clientsClaim: true`
- Precached: `/`, `/stats`, `/habits`, `/settings`, `/attendance`, `/login`, `/signup`, `/forgot-password`, `/_offline`, the build's JS/CSS/fonts and the app icons. HTML revisions use the build id, so each deploy refreshes them together with the scripts they reference.
- Runtime caching: `NetworkFirst` for other pages (except `/auth/*`), `CacheFirst` for `/_next/static/*`, `StaleWhileRevalidate` for other same-origin assets.
- `/_offline` is the fallback for pages that were never cached.

**Updates:** a new worker waits until the user clicks **Reload** in the "A new version of Timely is ready" toast (or the sidebar), so open tabs never mix old pages with new scripts.

**Install:** Chrome, Edge and Android use the native prompt from the sidebar card, the account menu or Settings. iOS shows Share → Add to Home Screen instructions. The manifest includes maskable icons, shortcuts (Log time, Insights, Habits) and screenshots for the richer install sheet.

## Testing checklist

PWA behaviour only runs in production builds (`npm run build && npm start`).

1. Open the app online once and wait for the "Ready to work offline" toast.
2. In DevTools → Application → Service workers, confirm `/sw.js` is activated.
3. Switch DevTools Network to **Offline** and reload: the app opens, data is shown, the sync pill says **Offline**.
4. Log a few hours, edit a tag, check off a habit. The pill shows the pending count.
5. Go back online: the pill shows **Syncing**, then **Synced**, without a page reload. Check the rows in Supabase.
6. Deploy a change, reopen the app, and confirm the update toast appears.

### Troubleshooting

- **The app opens an old version:** a waiting worker is ready. Use **Reload** in the update toast or sidebar.
- **"Close other Timely tabs to finish updating":** an older tab still has the v2 database open. Closing it lets the upgrade finish.
- **Changes stay pending:** open the sync dialog from the pill to see each queued change and its last error.
