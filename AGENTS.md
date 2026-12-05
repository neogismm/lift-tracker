# Lift Tracker — agent guide

Personal workout tracker PWA. React 19 + TypeScript + Vite, react-router (`'react-router'`), Tailwind 4,
Recharts, Firebase (Auth + Firestore + Hosting), Vitest. Dark, mobile-first UI (`max-w-2xl`).

## Architecture
- `src/domain/` — pure TS, no React: `types.ts` (source of truth), units, 1RM, history, rotation,
  progression engine (`suggestNext`, rules in `engine.ts`), analytics (PRs, trends), export/import.
- `src/data/` — `Store` interface with localStorage + Firestore implementations, React hooks (`hooks.ts`), exercise library.
- `src/components/` — shared UI (`ui.tsx`: Button, Card, Sheet…), `Layout`, `ExercisePicker`.
- `src/pages/` — one file per route; `src/features/<name>/` — that screen's components and helpers.
- Firebase is imported only in `src/firebase.ts`, `src/data/firestoreStore.ts`, `src/auth/`.
- Colour and motion tokens (`bg-surface`, `text-muted`, `animate-rise`, …) live in `src/index.css`.

Conventions: UI reads through `src/data/hooks.ts` and writes through `store.*` (fire-and-forget, commit on blur/debounce).
Weights are stored in kg; convert at the UI edge with `src/domain/units.ts`. Build links with `src/paths.ts`.

Local dev: `npm run dev` with `VITE_STORE=local` (or no `.env.local`) uses localStorage with no login;
open `/?demo` to load demo history (replaces local data).

## Data
Synced data lives in Supabase Postgres: six document tables (`user_id, id, data jsonb, updated_at,
deleted, synced_at`) written through `apply_ops`/`pull_changes`, plus the read-only `reporting` views
for SQL. Sign-in is open (Google); RLS keeps each user to their own rows. A document is capped at
256 KB. Query with Studio or `npm run db -- sql "…"`; database tests are `npm run test:db` (needs the
local stack). See [docs/database.md](docs/database.md). Library SQL: `npm run db:gen-library`.

## Commit & deploy
1. `npm run check` (typecheck + lint + tests) and `npm run build` pass.
2. Commit on a branch (not `main`) with a clear message.
3. `npm run deploy` — builds with the Firebase config in `.env.local` and deploys hosting + Firestore rules.
4. Ask the user to check it live at https://lift-tracker-cdab0.firebaseapp.com.
