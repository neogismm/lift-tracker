# Lift Tracker — agent guide

Workout tracker PWA for anyone with a Google account. React 19 + TypeScript + Vite, react-router (`'react-router'`),
Tailwind 4, Recharts, Supabase (Auth + Postgres + Realtime), Firebase Hosting, Vitest. Dark, mobile-first UI (`max-w-2xl`).

## Architecture
- `src/domain/` — pure TS, no React: `types.ts` (source of truth), units, 1RM, history, rotation,
  progression engine (`suggestNext`, rules in `engine.ts`), analytics (PRs, trends), export/import.
  `routineDraft/` drafts a routine from logged workouts (rules only, no AI; offered on the Routines tab, never on Today),
  using the finer muscle areas in `muscleAreas.ts` (derived from exercise names, never stored).
- `src/data/` — `Store` interface (localStorage, or Supabase via `syncedStore.ts` + `syncEngine.ts`: IndexedDB cache,
  offline outbox, pull/realtime), React hooks (`hooks.ts`), exercise library.
- Friends (cloud only, online only — no cache/outbox): `src/data/supabaseSocial.ts` wraps the social RPCs,
  `src/data/social.ts` holds hooks/actions, `src/domain/social.ts` the types. Friends see each other's finished
  workouts (notes stripped server-side) and custom exercises; nothing else.
- `src/components/` — shared UI (`ui.tsx`: Button, Card, Sheet…), `Layout`, `ExercisePicker`.
- `src/pages/` — one file per route; `src/features/<name>/` — that screen's components and helpers.
- `src/update/` — keeps the installed app on the latest deploy: checked before the first render and after
  ≥ 10 min away (the service worker is in prompt mode; this decides when to switch). Reloads wait for `store.whenSaved()`.
- `@supabase/supabase-js` is imported only in `src/supabase.ts`, `src/data/supabase*.ts`, `src/auth/`.
  `src/auth/session.ts` is the one source of "who is signed in" (it stays signed in offline).
- Colour and motion tokens (`bg-surface`, `text-muted`, `animate-rise`, …) live in `src/index.css`.

Conventions: UI reads through `src/data/hooks.ts` and writes through `store.*` (fire-and-forget, commit on blur/debounce).
Weights are stored in kg; convert at the UI edge with `src/domain/units.ts`. Build links with `src/paths.ts`.

Local dev: `npm run dev` with `VITE_STORE=local` uses localStorage with no login; open `/?demo` to load demo
history (replaces local data). Against the local stack: start it as described in
[docs/database.md](docs/database.md#local-development) (never a plain `npx supabase start`: it opens the
database to the whole network; stop the stack when you're done), then run dev with
`VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` from `npx supabase status -o env` (process env overrides
`.env.local`, which holds the production config) and use the dev email/password form.

## Fast tooling
- Checks: `npm run verify` runs the same as `npm run check && npm run build` (typecheck, lint, tests, a build), but
  at the same time and without touching `dist/`. Don't start a second one, or a build, while it runs.
- Worktrees: in one that has no `node_modules`, run `sh scripts/worktree.sh modules` instead of `npm install`
  (seconds, hardlinked from the main checkout; never edit files inside `node_modules`). `add <path> <branch>`
  creates one, `remove <path>` deletes one; it refuses if files or commits would be lost.
- Browser scripts: import `openApp` and `settled` from `scripts/browser.mjs`. Wait for content with a locator,
  never `waitForTimeout`. `node scripts/browser.mjs` prints where Playwright, Chromium and ffmpeg are;
  never search the disk (`find /`) for them.

## Data
Synced data lives in Supabase Postgres: six document tables (`user_id, id, data jsonb, updated_at,
deleted, synced_at`) written through `apply_ops`/`pull_changes`, plus the read-only `reporting` views
for SQL. Sign-in is open (Google); RLS keeps each user to their own rows. A document is capped at
256 KB. Query with Studio or `npm run db -- sql "…"`; database tests are `npm run test:db` (needs the
local stack). See [docs/database.md](docs/database.md). Library SQL: `npm run db:gen-library`.
Daily backups run in the private repo `neogismm/lift-tracker-backups`.

This repository is public: never commit `.env*` files (except `.env.example`), connection strings,
the Supabase project ref, database dumps, exports or real user data, and never add a workflow that
uploads data.

## Commit & deploy
Skip deployments, version bumps and tags for docs-only changes.

1. `npm run verify` (typecheck + lint + tests + build) passes.
2. Commit on a branch (not `main`) and use [Ape Commit](.agents/skills/ape-commit/SKILL.md) to format the message.
   Commit only once the user has approved the finished change; keep iterations uncommitted.
3. Schema changes: new file in `supabase/migrations/`, test locally, then `npx supabase db push --remote`
   (the CLI reads the token from `~/.supabase/access-token` (mode 600) or `SUPABASE_ACCESS_TOKEN`; if
   `npx supabase migration list --remote` works, don't ask for it; never use `supabase login`/`logout`, which
   move it into the kernel keyring that is wiped on reboot or delete the file). `npm run deploy` — bumps the version (v1.0.N, N counts deploys), builds with
   the Supabase config in `.env.local`, deploys Firebase Hosting, then commits `Release vX.Y.Z` + tag. Push with
   `git push --follow-tags`.
4. Ask the user to check it live at https://lift-tracker.smara.fyi.
