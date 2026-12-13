<h1 align="center">
  <img src="public/icon.svg" width="72" height="72" alt=""><br>
  Lift Tracker
</h1>

<p align="center">
  Log workouts offline and get weight and rep targets for your next session.
</p>

<p align="center">
  <strong><a href="https://lift-tracker.smara.fyi">Open app</a></strong> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <a href="docs/screenshots/today.png"><img src="docs/screenshots/today.png" width="32%" alt="Today shows three workouts completed this week and working sets by muscle group"></a>
  <a href="docs/screenshots/workout.png"><img src="docs/screenshots/workout.png" width="32%" alt="A Push workout with a suggested bench press set, last session’s reps and a running rest timer"></a>
  <a href="docs/screenshots/progress.png"><img src="docs/screenshots/progress.png" width="32%" alt="Progress shows a bodyweight trend, an eight-week streak and workouts per week"></a>
</p>

## Your next workout

In the demo above, the last bench press session was **7, 7 and 6 reps at 62.5 kg**. For a target
of three sets of 5–10 reps, Lift Tracker suggests **8, 8 and 7** at the same weight. Tap **+1 rep**
to see why, then log the suggestion or edit the set to match what you lifted.

Once you hit 10 reps on all three sets, Lift Tracker estimates how many reps you could do at
the next weight. The [progression rules](src/domain/progression/engine.ts) also account for
max-effort sets, stalls and time away.

- **Plan the week.** Follow a rotating routine or start an empty workout. Tap a muscle group on
  **Today** to see which exercises you usually do for it.
- **Log a session.** Choose from 896 built-in exercises or add your own. Track weights in kg or lb,
  bodyweight movements, timed holds and distance. Generate warm-up sets, calculate plates per side
  and set a rest timer for each exercise.
- **Review progress.** Revisit sessions in **History**, compare weekly training volume and
  track personal records. Set a strength goal and follow your estimated one-rep max over time.

## On your phone

Lift Tracker is a progressive web app (PWA). [Open it](https://lift-tracker.smara.fyi) and sign
in with Google while online. After the first sync, you can log workouts offline. Changes sync
across devices when you reconnect.

To install the app, go to **Settings → Install app**. On iPhone, use **Share → Add to Home Screen**
in Safari.

**Friends** works online only. Accepted friends can see your finished workouts and custom
exercises. Your notes, in-progress sessions, routines, bodyweight entries and goals stay private.

**Settings → Data** lets you download a JSON backup or a CSV with one row per logged set.
**Import JSON replaces your current data.** Export a backup first.

## Run locally

Run these commands from the repository root. The setup was tested with Node.js 26 and npm 11.

```sh
npm ci
VITE_STORE=local npm run dev
```

Open the URL Vite prints (usually [localhost:5173](http://localhost:5173/)). A fresh clone
stores data in the browser’s `localStorage` and needs no account or backend. `VITE_STORE=local`
keeps that mode active even if you have Supabase settings in `.env.local`.

### Try the demo

> [!WARNING]
> Opening `/?demo` **replaces all local Lift Tracker data at that address**. Use a fresh browser
> profile or export a backup first.

Open `/?demo` on the local dev server to load the [sample history](src/data/devSeed.ts) shown
above. It includes a Push Pull Legs routine, 24 workouts and about eight weeks of weigh-ins.
On **Today**, scroll down and tap **Start Push** to try the bench press example.

### Test sync and Friends locally

With Docker running, start the local Supabase stack and print its API URL and publishable key.

```sh
npx supabase start
npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY)='
```

Using [`.env.example`](.env.example) as a template, set these values in `.env.local`.

| Variable | Value from the local stack |
| --- | --- |
| `VITE_SUPABASE_URL` | `API_URL` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` |

Leave `VITE_STORE` and `VITE_CANONICAL_HOST` unset. Restart with `npm run dev` and use
**Dev sign-in → Create account** with an email and password. Keep `.env.local`, database
credentials and personal exports out of Git.

## Development

The app uses React, TypeScript, Vite, Tailwind CSS and Recharts. The [screens](src/pages/)
and [feature components](src/features/) read through [hooks](src/data/hooks.ts) and write
through a shared [store](src/data/store.ts). [Training logic](src/domain/) runs independently
of React.

In cloud mode, the [sync engine](src/data/syncEngine.ts) saves changes to IndexedDB and queues
writes for Supabase Postgres. Realtime events trigger a pull for changes from other devices.
[Friends](src/data/social.ts) uses separate online requests and bypasses the offline queue.

| Command | Purpose |
| --- | --- |
| `npm run check` | Run TypeScript, Oxlint and the Vitest app suite |
| `npm run test:watch` | Rerun tests as files change |
| `npm run test:db` | Test sync, access rules, reporting and Friends against local Supabase |
| `npm run build` | Typecheck and build the installable app in `dist/` |
| `npm run preview` | Serve the build locally to test the service worker and offline loading |
| `npm run db -- --help` | List database query, export and import commands |

See the [database guide](docs/database.md) for migrations and reporting, and the
[repository guide](AGENTS.md) for contribution and release steps. The [release script](scripts/deploy.sh)
(`npm run deploy`) bumps the version, publishes to Firebase Hosting and creates a release commit and tag.

The built-in exercise library, instructions and photos come from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db) via the [library builder](scripts/build-library.mjs).
