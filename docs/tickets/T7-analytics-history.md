# T7 — Analytics, history, exercise detail

**Goal:** see progress: PRs, per-exercise charts, and a browsable history.

## Owns
`src/domain/analytics/**` (signatures in `index.ts` frozen; internals in sibling files), `src/pages/History.tsx`, `src/pages/ExerciseDetail.tsx`, `src/features/history/**`, `src/features/exercise-detail/**`.
Recharts is installed — use it for charts.

## Build
1. **Analytics** (pure, tested): `detectPRs`, `exerciseTrend`, `exerciseRecords` per `docs/SPEC.md#prs-t7` and the doc comments in `analytics/index.ts`.
   Working + failure sets only; volume ×2 for `perHand`; e1RM only for reps ≤ 15; first-ever session is not a PR; ties are not PRs.
2. **History** `/history`: finished workouts newest first, grouped by month (or week). Row: name, date, duration, sets, volume (user's unit), PR count badge (via `detectPRs` against all workouts — memoize).
   A compact month calendar strip/heatmap showing training days is welcome. Tap → `paths.workout(id)` (edit mode is T5's). Empty state.
3. **Exercise detail** `/exercises/:id` (id is decoded by `useParams`):
   - Header: name, muscles, equipment, kind, images (lazy), instructions via `getExerciseInstructions(id)` (collapsible).
   - Charts by kind — weight_reps: e1RM + top set weight (toggle) and volume; bodyweight: best reps (and added weight); duration: best hold; distance: distance + pace.
     Range selector 1M / 3M / 6M / 1Y / All. Values in the user's unit. Readable on a 360px screen; tooltips on tap.
   - Records card from `exerciseRecords` (best weight, e1RM, reps, etc. with dates).
   - Session list (newest first): date, sets as "60 kg × 8, 8, 7" style; tap → workout.
   - Notes + weight-step override editor (writes `ExerciseMeta` via `store.saveExerciseMeta`).
   - Unknown id → not found state.

## Acceptance
- With `?demo`: Bench shows a rising e1RM line over ~8 weeks; History lists 24 workouts; PR badges appear on sessions where weight/reps went up.
- Unit tests for analytics covering each PR kind, perHand volume, ties, first session. `npm run check` + `npm run build` pass.
