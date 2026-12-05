# T3 — Routine builder

**Goal:** create and edit simple routines (days in rotation) quickly on a phone.

## Owns
`src/pages/Routines.tsx`, `src/pages/RoutineEdit.tsx`, `src/features/routines/**`.

## Build
1. **Routines list** `/routines`: all routines (archived hidden behind a toggle), each showing days and exercise count; the active routine (`settings.activeRoutineId`) is badged.
   Actions: New routine, Set active (`store.updateSettings({ activeRoutineId })`), Duplicate, Archive/unarchive, Delete (confirm; workouts keep their data).
   Show "Next: <day>" for the active routine using `nextRoutineDay` from `src/domain/rotation.ts`.
2. **Routine editor** `/routines/:id` (`id = 'new'` creates one; navigate to the real id after first save):
   - Rename routine; add / rename / delete / reorder days (up/down buttons are fine; drag optional).
   - Per day: add exercises via `ExercisePicker`, remove, reorder.
   - Per exercise row: sets (stepper), rep range min–max (defaults from settings: 3 × 5–10), for `duration` kind a target seconds field instead of reps, for `distance` kind just sets (no reps), optional target RPE, notes.
   - Weight step override for the exercise (writes `ExerciseMeta.step[settings.unit]` via `store.saveExerciseMeta`), showing the default from `stepFor`.
   - Autosave (debounced) — no explicit save button needed; show "Saved".
   - Validation: repMin ≤ repMax, sets ≥ 1.
   - First-routine creation should be fast: offer a quick template picker ("Push/Pull/Legs", "Upper/Lower", "Full body A/B", "Blank") that pre-creates named empty days.
3. If there's no active routine, creating the first routine sets it active.

## Acceptance
- Build a 3-day PPL with 5 exercises per day in under ~2 minutes on a 360px-wide screen.
- Changes persist across reload (local store) and in `?demo` data the existing routine opens and edits correctly.
- Component test(s) for the editor's core reducer/helpers. `npm run check` + `npm run build` pass.
