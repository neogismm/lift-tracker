# T4 — Today screen + starting workouts

**Goal:** opening the app gets you into today's workout in one tap.

## Owns
`src/pages/Home.tsx`, `src/features/today/**` (incl. `startWorkout.ts`).

## Build
1. `src/features/today/startWorkout.ts` (pure, unit-tested):
   - `workoutFromRoutineDay(routine, day, now): Workout` — name = day name, `routineId`, `routineDayId`, one `WorkoutExercise` per routine exercise with
     `routineExerciseId`, `target` snapshot `{ sets, repMin, repMax, targetSeconds, targetRpe }`, notes, and `sets` = N empty **working** sets (`done: false`, no values — the logger shows suggestions/previous as placeholders).
   - `emptyWorkout(now): Workout` — name like "Workout", no exercises.
   - Saves via `store.saveWorkout`, then navigate to `paths.workout(id)`.
2. **Today** `/`:
   - If a workout is in progress (`useActiveWorkout`): big "Resume <name> · <elapsed>" card; starting another is blocked (offer resume or discard-with-confirm).
   - Active routine card: next day (`nextRoutineDay`) with its exercise list preview and a primary **Start** button; a way to pick a different day of the routine.
   - No routines yet: friendly empty state with "Create a routine" (→ `paths.routine('new')`) and "Start empty workout".
   - "Start empty workout" secondary action.
   - This week: number of workouts done (Mon–Sun) as a small stat.
   - Recent workouts (last 5): name, date, duration, sets count → `paths.workout(id)`.
3. Greeting/date header is fine but keep it compact.

## Acceptance
- With `?demo` data: Today shows "Push" as next day, Start creates the workout with correct targets and lands on `/workout/:id`.
- In-progress workout survives reload and shows as Resume.
- Unit tests for `startWorkout.ts`. `npm run check` + `npm run build` pass.
