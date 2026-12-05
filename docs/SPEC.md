# Lift Tracker — product spec

Personal, single-user workout tracker. Installable web app (PWA) for phone + desktop. No AI.
Core loop: **build routine → log workout with last time's numbers + a suggestion in front of you → see progress per exercise.**

## Decisions (fixed)
- Single user (the owner). Google sign-in, Firestore locked to the owner.
- Simple routines: a routine is a list of days (Push / Pull / Legs) done in rotation. No multi-week blocks.
- Exercise kinds: weight × reps, bodyweight × reps (± added/assisted), duration, distance.
- Units: kg or lb, switchable. Stored in kg always. Dumbbells logged **per hand**.
- Default prescription: 3 sets × **5–10 reps**.
- Backend: Firebase free tier (Firestore offline cache + Auth + Hosting).
- Out of scope for now: rest timer, programs library, social, AI, Apple Health, progress photos.

## Screens
| Route | Screen | Ticket |
|---|---|---|
| `/` | Today: resume active workout, next day of active routine, start empty workout, recent workouts | T4 |
| `/workout/:id` | Workout logger (live) and editor (finished workouts) | T5 |
| `/routines`, `/routines/:id` | Routine list + editor | T3 |
| `/exercises` | Library browser + custom exercises | T2 |
| `/exercises/:id` | Exercise detail: charts, PRs, history, notes, weight step | T7 |
| `/history` | Past workouts | T7 |
| `/settings` | Units, defaults, steps, account, export/import, install | T8 |

## Logging rules
- "Previous" = the same exercise's most recent **finished** session in any workout/routine
  (`getExerciseSessions` + `previousSetFor` in `src/domain/history.ts`).
- Working-set inputs start **empty with placeholders** = suggestion (from `suggestNext`) or, if none, previous values.
  Ticking a set with empty fields copies the placeholder values in. One tap logs the suggested set.
- Set types: warmup, working, drop, failure. Progression and PRs only look at working + failure sets.
- Weight fields are shown in the user's unit; per-hand exercises label it "kg / hand".
- Bodyweight exercises: weight field = added weight; negative = assistance.

## Progression engine
Implemented in `src/domain/progression` (T6) as a pure function `suggestNext(input)`. Rules, in priority order:

1. **No history** → `null` (first session sets the baseline). **Distance** exercises → `null`.
2. **Layoff**: last session > 14 days ago → same reps target, weight −10% if > 28 days else −5%, snapped *down* to step. `kind: 'layoff'`.
3. **Plateau / deload**: at the same weight, no improvement in total working reps across the last **3** sessions,
   OR any working set below `repMin` in **2** consecutive sessions → weight −10% snapped down, reps target `repMin`. `kind: 'deload'`.
4. **Hit the top** (every working set of the last session reached `repMax`, at the same weight across sets):
   - Candidate = weight + step (+ 2 steps if the last set's RPE ≤ 7).
   - If last set RPE is 10 (or set type `failure`) → `repeat` once before jumping (only if the previous session wasn't already a repeat at top).
   - **Realistic-jump check**: estimate 1RM from the best working set (Epley); `predictReps(e1rm, candidate)`.
     If predicted < `repMin` → don't jump; `add_reps` past the top (`repMax + 1`, + 2, … max `repMax + 5`) until the jump is predicted to land ≥ `repMin`.
     This handles small dumbbells where one step is +20%.
   - Otherwise → `add_weight`: candidate weight, reps target = `repMin`.
5. **In range** → `add_reps`: same weight; each set's target = its last reps + 1, capped at `repMax`; sets already at `repMax` stay.
6. **Bodyweight**: as above with reps; when the top is hit → `add_load`: add one step of weight (or remove one step of assistance — moving toward 0).
7. **Duration**: target `targetSeconds` (default 60). Below target → `add_time`: +5 s per set (cap at target). At/above target → `add_load` +1 step if weighted, else +5 s beyond.
8. Weights are computed in the user's unit and must be exact multiples of `step` (except 0). Return weights in kg.
9. `reason` is short and concrete: `"3×10 @ 60 kg last time → +2.5 kg"`, `"Stalled 3 sessions → deload 10%"`, `"12 kg would only allow ~5 reps → add reps first"`.
10. Warmup and drop sets are ignored everywhere. Multiple entries of the same exercise in one workout are separate sessions.

## PRs (T7)
weight (heaviest working set), e1RM (Epley, reps ≤ 15), reps (bodyweight, at ≥ same added weight), volume per session,
duration (longest hold), distance (longest), pace (fastest sec/km). A PR is only reported when it beats a previous value
(the first ever session is not a PR).

## Data
See `src/domain/types.ts` (source of truth) and `src/data/store.ts`.
Firestore layout (T1): `users/{uid}/meta/settings`, `users/{uid}/routines/{id}`, `users/{uid}/workouts/{id}`,
`users/{uid}/exercises/{id}` (custom), `users/{uid}/exerciseMeta/{exerciseId}`. A workout is one document with embedded exercises and sets.
