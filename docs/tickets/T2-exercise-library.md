# T2 — Exercise library, picker, custom exercises

**Goal:** a complete, clean, searchable exercise library you can pick from anywhere, plus your own custom exercises.

## Owns
`scripts/build-library.mjs` (new), `src/data/library/**`, `src/components/ExercisePicker.tsx` (keep props), `src/pages/Exercises.tsx`, `src/features/exercises/**`.

## Build
1. **Library generator** `scripts/build-library.mjs`: downloads `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json` (public domain) and writes `src/data/library/exercises.json` (+ a separate instructions file if you lazy-load them).
   - IDs: `lib:<free-exercise-db id>` — the 35 ids in the current seed **must keep working** (demo data uses them).
   - Map equipment → our `Equipment` (`e-z curl bar`→barbell, `body only`→bodyweight, `kettlebells`→kettlebell, `bands`→band, medicine/exercise ball, foam roll, null → other).
   - Map kind: `cardio` → distance (treadmill/rowing/bike/elliptical) else duration; `stretching` → duration; holds like Plank → duration;
     body-only rep exercises (pull-ups, dips, push-ups, leg raises…) → bodyweight_reps; everything else weight_reps. Drop foam-roll entries.
   - `perHand: true` for dumbbell exercises (and single kettlebell work where it makes sense).
   - Clean names ("Barbell Bench Press - Medium Grip" → "Bench Press (Barbell)" style is fine as long as it's consistent), add `aliases` for common shorthands (bench, ohp, rdl, dl, squat, pulldown, skullcrusher…).
   - Add popular gym exercises missing from the dataset as `lib:extra_<slug>` entries (e.g. pec deck, hack squat, Bulgarian split squat, cable lateral raise, machine chest press, Smith machine variants, assisted pull-up machine) — check first, avoid duplicates.
   - Keep the main bundle small: core fields in `exercises.json`; instructions lazily loaded via `getExerciseInstructions()` (dynamic import). Images stay as absolute URLs.
2. **ExercisePicker** (same props): search over name + aliases (case/punctuation-insensitive, multi-word), filter chips by muscle and equipment, "Recent" section (exercises from the last workouts, via `useWorkouts`), "Create custom exercise" entry that opens the custom form and selects the result. Fast with ~900 items on a phone.
3. **Exercises page** `/exercises`: same search + filters, list grouped or sorted by name, custom exercises marked, tap → `paths.exercise(id)` (detail page is T7). "New exercise" button.
4. **Custom exercise form** (`src/features/exercises/`): name, kind, equipment, primary/secondary muscles, per-hand toggle; create / edit / delete (confirm; warn if used in routines or workouts — keep historical workouts intact). Saved with `store.saveCustomExercise`, id `custom:<newId()>`.

## Acceptance
- ~850+ exercises, seed ids still resolve (test it), no duplicate ids, every entry has a valid kind/equipment/muscles (unit test over the JSON).
- Typing "rdl" or "ohp" finds the right lifts. Filters combine with search.
- Custom exercise appears in picker and library immediately; editing renames it everywhere.
- `npm run check` + `npm run build` pass; report main bundle size before/after.
