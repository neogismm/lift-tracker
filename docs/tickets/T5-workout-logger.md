# T5 — Workout logger

**Goal:** the screen you use mid-set. Fast, one-handed, shows last time + the suggestion, logs a set in one tap.

## Owns
`src/pages/Workout.tsx`, `src/features/workout/**`.

## Build
Route `/workout/:id` — the workout comes from `useWorkouts()`; unknown id → "Workout not found" + link home.
Live mode when `endedAt` is undefined; **edit mode** for finished workouts (same UI, "Save" instead of "Finish", no timer, can change date/time).

1. **Header**: editable name, elapsed timer (live mode), Finish button. Menu: notes, discard workout (confirm → delete → home).
2. **Exercise cards** (one per `WorkoutExercise`):
   - Title (→ `paths.exercise`), target line ("3 × 5–10"), and the suggestion `reason` from `suggestNext` (stub returns null for now — handle it).
   - Card menu: swap exercise (`ExercisePicker`; keep sets but clear values if kind changed), move up/down, remove (confirm if it has done sets), exercise notes.
3. **Set rows** — columns depend on `exercise.kind`:
   - weight_reps: `[set badge] [previous] [weight] [reps] [✓]`, weight label "kg" or "kg / hand" (per-hand).
   - bodyweight_reps: `[badge] [previous] [+kg] [reps] [✓]` (negative = assisted, show "−10 kg assist").
   - duration: `[badge] [previous] [time m:ss] [+kg optional] [✓]`.
   - distance: `[badge] [previous] [distance km/mi] [time] [✓]`.
   - Set badge: number for working sets, "W" warmup, "D" drop, "F" failure; tap → choose type.
   - **Previous** column: from `getExerciseSessions(workouts, exerciseId, { excludeWorkoutId })[0]` + `previousSetFor(session, type, indexWithinType)`, formatted in the user's unit; tap it to copy into the row.
   - **Placeholders**: empty inputs show the suggested value for working sets (`suggestNext` with `history`, `target` from the entry, `unit`, `step` = `stepFor(...)`, `now`), else the previous value. Ticking ✓ with empty fields copies the placeholders in. Ticking a row that has nothing to copy focuses the first field instead.
   - Optional RPE per set (small control revealed per row or via a toggle; don't clutter the row).
   - Done rows are visually distinct; untick to edit. Swipe-or-menu to delete a set. "+ Add set" copies the last set's values (not done).
   - Weight inputs in display unit; store kg (`unitToKg`). Optional small −/+ step buttons when a weight field is focused.
4. **Add exercise** button at the bottom (`ExercisePicker`); new entry gets `target` from settings defaults and 3 empty working sets (1 for distance).
5. **Finish**: if there are unticked sets with values, ask "Log them / discard them"; empty unticked sets are dropped. Set `endedAt`, then show a **summary**: duration, total sets, total volume (kg × reps, ×2 for per-hand) in the user's unit, PRs from `detectPRs` (stub returns [] — show nothing then). "Done" → home.
6. Persistence: `store.saveWorkout` on every committed change (tick, blur, type change), debounced while typing. Never lose input on reload.
7. Keep the screen awake during a live workout via the Wake Lock API when available (silently ignore failures).

## Acceptance
- With `?demo`: start a Push day from Today (or create a workout via the store in a test) → previous values show for every exercise → tick sets → finish → appears in history data with `endedAt`.
- Works one-handed at 360px; number pad appears for numeric fields; nothing overflows horizontally.
- lb mode shows/stores correctly (135 lb stays 135 lb after reload).
- Tests for the pure helpers (placeholder resolution, finish cleanup, volume). `npm run check` + `npm run build` pass.
