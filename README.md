# Timely

<p align="center">
  <img src="public/header-logo.png" alt="Timely logo" width="250" height="100" />
</p>

<p align="center">
  <strong>Know where your hours actually go.</strong>
</p>

<p align="center">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=06131f" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" />
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Auth%20%2B%20Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=073b2f" />
  <img alt="PWA" src="https://img.shields.io/badge/PWA-offline_first-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-111827?style=for-the-badge" />
</p>

<p align="center">
  <img src="public/screenshots/today-wide.png" alt="Today screen with the hour timeline, calendar heatmap and daily breakdown" width="860" />
</p>

## Why this exists

It is easy to lose time without noticing. An hour disappears while scrolling, sitting idle, or hanging out longer than planned, and by the evening it is hard to say where the day went.

Timely makes each hour visible. You log the day hour by hour, tag what you did, add notes when you want, and see where your time was **productive, necessary, idle or wasted**. The goal is awareness, not guilt.

## Features

- **Hour-by-hour timeline.** Click an hour to log it, drag across several to log a block at once, or long-press on a phone to select hours. Consecutive hours merge into one block ("Sleep · 7h").
- **One-tap "Right now" logging** with your most used tags, plus a nudge for the unlogged hours just before now.
- **Undo** for every save, clear and copy. Copy the previous day onto today in one click.
- **Tags with categories.** Built-in tags come pre-sorted into productive, necessary, idle and wasted. Your own tags can be assigned a category in Settings.
- **Insights.** Hours logged, productive share, wasted time, daily/weekly/monthly breakdown chart, category donut, top activities, a weekday × hour rhythm heatmap, plain-language highlights, a searchable entry list and CSV export.
- **Habits.** Create habits and mark each day as done, partly done or missed, with notes, streaks and 30-day completion.
- **Offline-first.** Everything saves on the device first and syncs in the background. See [docs/pwa.md](docs/pwa.md).
- **Installable PWA** with an update prompt, app shortcuts, maskable icons and install screenshots.
- **Accounts.** Google sign-in, email and password, password reset.
- **Light and dark themes**, 12/24-hour time, Sunday or Monday week start.
- **Your data is yours.** Export hours as CSV or a full JSON backup.
- **Admin attendance helper** at `/attendance` (visible to admin emails only).

<p align="center">
  <img src="public/screenshots/insights-wide.png" alt="Insights in dark mode" width="560" />
  <img src="public/screenshots/today-narrow.png" alt="Today on a phone" width="150" />
  <img src="public/screenshots/habits-narrow.png" alt="Habits on a phone" width="150" />
</p>

## How offline sync works

1. Every screen reads from IndexedDB on the device, so it opens instantly and works without a connection.
2. Every change is written to IndexedDB together with an entry in an outbox.
3. The sync engine pushes the outbox to Supabase when online, retries with backoff, and never reloads the page.
4. Data is refreshed from Supabase for the ranges you look at, and the last 120 days are downloaded in the background.
5. A sync pill in the sidebar (or the top bar on phones) shows Synced, Syncing, Offline with the number of pending changes, or problems that need attention.

The full design, the list of offline bugs fixed in v2, and a testing checklist are in [docs/pwa.md](docs/pwa.md).

## Tech stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16 App Router (webpack build) |
| UI | React 19, TypeScript, Tailwind CSS 4, lucide icons, Geist font |
| Design system | Own shadcn-style primitives in `components/ui` (dialog/sheet, menu, toast, segmented control, …) |
| Auth and database | Supabase Auth + Postgres with row level security |
| Offline | IndexedDB repository + outbox sync engine (`lib/offline`), Workbox via `next-pwa` |
| Deployment | OpenNext for Cloudflare Workers, Wrangler |

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Today: timeline, quick log, calendar heatmap, daily breakdown |
| `/stats` | Insights |
| `/habits` | Habits and daily check-ins (`/tracker` and `/tracker-new` redirect here) |
| `/settings` | Profile, appearance, tags and categories, offline and sync, data export |
| `/attendance` | Admin-only attendance helper |
| `/login`, `/signup`, `/forgot-password`, `/reset-password` | Accounts |
| `/auth/callback` | Supabase OAuth and email link callback |
| `/_offline` | Fallback for pages that were never cached |

## Local development

Requirements: Node.js 20+, npm, and a Supabase project.

```bash
npm install
npm run dev
```

Create `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

# Optional
NEXT_PUBLIC_SITE_URL=https://your-domain.example   # absolute URLs for social previews
NEXT_PUBLIC_ADMIN_EMAILS=you@example.com          # comma separated, unlocks /attendance
NEXT_PUBLIC_WEB3FORMS_KEY=your_web3forms_key       # feedback form
```

The service worker only runs in production builds:

```bash
npm run build
npm start
```

## Database

Run the SQL in `supabase_sql/` in the Supabase SQL editor:

1. `supabase-schema.sql`: `hour_entries` and `user_predefined_tags`
2. `supabase-tracker-schema.sql`: `tracker_items` and `tracker_entries` for habits
3. Optional, for databases created before v2: `2026-11-habits-one-check-in-per-day.sql` removes duplicate habit check-ins and adds a unique index

Preferences (week start, time format, tag categories) are stored in the user's `user_metadata`, so they need no table. For email sign-up and password reset, add `<your-domain>/auth/callback` to the Supabase Auth redirect URLs.

## Deployment

The app deploys to Cloudflare Workers through OpenNext:

```bash
npm run deploy
```

See [docs/deployment.md](docs/deployment.md) for Workers Builds settings and troubleshooting.

## Project structure

```text
app/                 Routes: (app) screens, (auth) screens, auth callback, offline fallback
components/ui/       Design system primitives
components/shell/    App shell: sidebar, mobile nav, sync status, account menu, dialogs
components/today/    Timeline, hour editor, quick log, calendar, summaries
components/insights/ Insights screen and charts
components/habits/   Habits screen
components/settings/ Settings screen
components/auth/     Sign-in screens
components/pwa/      Service worker registration, install dialog, offline fallback
lib/offline/         IndexedDB storage, repository, sync engine, hooks
lib/                 Auth, preferences, dates, tags, stats, insights
public/              Manifest, icons, screenshots, logo
supabase_sql/        Database schema and migrations
docs/                Deployment and offline/PWA guides
```

## Graphify

This repo includes a Graphify knowledge graph in `graphify-out/`. After code changes, refresh it with:

```bash
graphify update .
```

## License

[MIT](LICENSE)
