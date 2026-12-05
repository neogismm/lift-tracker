# Agent guide — Lift Tracker

Read `docs/SPEC.md` first, then your ticket in `docs/tickets/`.

## Stack
React 19 + TypeScript 7 + Vite 8, react-router 8 (`createBrowserRouter`, imports from `'react-router'`),
Tailwind 4 (tokens in `src/index.css`: `bg-bg bg-surface bg-surface-2 border-border text-muted bg-accent text-accent-ink text-danger`),
Recharts 3, Firebase 13, Vitest 5, vite-plugin-pwa. Dark UI only, mobile-first, max width `max-w-2xl`.

## Commands
- `npm install` (first time in a worktree)
- `npm run dev -- --port <your port>` — ports: T1 5181, T2 5182, T3 5183, T4 5184, T5 5185, T6 5186, T7 5187, T8 5188
- Open `http://localhost:<port>/?demo` once to load ~8 weeks of demo history (dev + local store only; replaces local data).
- `npm run check` — typecheck + lint + tests. **Must pass before you finish.** Also run `npm run build`.

## Architecture
- `src/domain/` — pure TS, no React. Types (`types.ts`), units, 1RM, history helpers, rotation, progression (T6), analytics (T7).
- `src/data/` — `Store` interface (`store.ts`), local + Firestore implementations, React hooks (`hooks.ts`), exercise library.
- `src/components/` — shared UI primitives (`ui.tsx`), `Layout`, `ExercisePicker`.
- `src/pages/` — one file per route. `src/features/<name>/` — components/helpers for one feature.
- UI reads data only through hooks in `src/data/hooks.ts` and writes only through `store.*`. Never import Firebase outside T1's files.
- Writes are fire-and-forget (offline-first). Don't await them; don't write on every keystroke (commit on blur / debounce ~400 ms).
- Weights are stored in **kg**. Convert at the UI edge with `src/domain/units.ts` (`displayWeight`, `unitToKg`, `formatWeight`, `stepFor`).
- Links: use `paths` from `src/paths.ts` (exercise ids contain `:`; route params must be `decodeURIComponent`ed — `useParams` already decodes).
- Without `.env.local` the app uses the localStorage store with no login — that is the normal dev mode for every ticket except T1.

## Parallel-work rules (important)
Several agents work at the same time, each in its own git worktree/branch. To keep merges clean:
1. **Only edit files your ticket owns.** Each ticket lists them. Create new files inside your own folders.
2. **Contracts are frozen**: `src/domain/types.ts`, `src/data/store.ts`, `src/data/hooks.ts`, `src/components/ui.tsx`, `src/paths.ts`,
   `src/App.tsx`, and the exported signatures of stub modules (`progression`, `analytics`, `ExercisePicker`, `useAuth`, `library/index.ts`).
   If you truly need a change: only **additive, optional** fields/exports, keep it minimal, and list it under "Contract changes" in your final report.
3. Code against stubs, not against other tickets' unfinished work. Stubs return empty/null — your UI must handle that gracefully.
4. Don't add npm dependencies unless your ticket allows it (package-lock conflicts). Prefer writing small helpers.
5. Don't reformat files you don't own.
6. When done: `npm run check` and `npm run build` pass → commit on your branch with a clear message → final report:
   what was built, how you verified it, contract changes, known gaps. Don't merge into `main` yourself — the coordinator merges.

## UX bar
- Thumb-friendly: tap targets ≥ 40px, number pad for numbers (`NumberInput`), no hover-only affordances.
- Works at 360px width without horizontal scroll and on desktop.
- Empty states for no data. Confirm destructive actions.
