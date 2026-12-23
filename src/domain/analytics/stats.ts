// Per-workout statistics for one exercise. Internal to analytics (see index.ts for the contract).
import { isWorkingSet } from '../history'
import { estimate1RM } from '../oneRepMax'
import type { Exercise, Workout, WorkoutSet } from '../types'

/** Float tolerance for comparing weights (lb → kg conversions produce long decimals). */
export const EPS = 1e-6

export interface SetRef {
  value: number
  setId: string
}

/** Everything analytics needs about one exercise in one workout (all entries of it merged). */
export interface SessionStats {
  workoutId: string
  date: number
  /** weight_reps: heaviest set with reps ≥ 1. bodyweight_reps: most added weight (0 when none).
   *  Of several sets at that weight, the one with the most reps. */
  weight?: SetRef
  /** Most reps done at `weight`. */
  weightReps?: number
  /** weight_reps: best Epley estimate (reps ≤ 15). */
  e1rm?: SetRef
  /** weight_reps: Σ weight × reps (×2 when perHand). Only when > 0. */
  volume?: number
  /** bodyweight_reps: most reps in one set (any added weight). */
  reps?: SetRef
  /** bodyweight_reps: every set as (added weight, reps), for "reps at ≥ same weight" PRs. */
  repSets: { weightKg: number; reps: number; setId: string }[]
  /** duration: longest hold. */
  duration?: SetRef
  /** distance: longest single set (m) and fastest single-set pace (s/km). */
  distance?: SetRef
  pace?: SetRef
  /** distance: session totals (for charts). */
  totalMeters?: number
  totalSeconds?: number
}

/** Done working + failure sets of `exerciseId` across all its entries in the workout. */
export function workoutWorkingSets(workout: Workout, exerciseId: string): WorkoutSet[] {
  const out: WorkoutSet[] = []
  for (const entry of workout.exercises) {
    if (entry.exerciseId !== exerciseId) continue
    for (const s of entry.sets) if (s.done && isWorkingSet(s)) out.push(s)
  }
  return out
}

const better = (cur: SetRef | undefined, value: number, setId: string, lowerIsBetter = false): SetRef =>
  !cur || (lowerIsBetter ? value < cur.value - EPS : value > cur.value + EPS) ? { value, setId } : cur

/** Stats for `exercise` in `workout`, or null when it has no usable working sets there. */
export function sessionStats(workout: Workout, exercise: Exercise): SessionStats | null {
  const sets = workoutWorkingSets(workout, exercise.id)
  if (sets.length === 0) return null
  const st: SessionStats = { workoutId: workout.id, date: workout.startedAt, repSets: [] }
  let useful = false

  switch (exercise.kind) {
    case 'weight_reps': {
      let volume = 0
      for (const s of sets) {
        const w = s.weightKg ?? 0
        const r = s.reps ?? 0
        if (!(r >= 1) || !(w > 0)) continue
        volume += w * r
        if (!st.weight || w > st.weight.value + EPS) {
          st.weight = { value: w, setId: s.id }
          st.weightReps = r
        } else if (Math.abs(w - st.weight.value) <= EPS && r > (st.weightReps ?? 0)) {
          st.weight = { value: st.weight.value, setId: s.id }
          st.weightReps = r
        }
        const e = estimate1RM(w, r)
        if (e != null) st.e1rm = better(st.e1rm, e, s.id)
      }
      if (volume > 0) st.volume = volume * (exercise.perHand ? 2 : 1)
      useful = st.weight != null
      break
    }
    case 'bodyweight_reps': {
      for (const s of sets) {
        const r = s.reps ?? 0
        if (!(r >= 1)) continue
        const w = s.weightKg ?? 0
        st.repSets.push({ weightKg: w, reps: r, setId: s.id })
        st.reps = better(st.reps, r, s.id)
        if (!st.weight || w > st.weight.value + EPS) {
          st.weight = { value: w, setId: s.id }
          st.weightReps = r
        } else if (Math.abs(w - st.weight.value) <= EPS && r > (st.weightReps ?? 0)) {
          st.weight = { value: st.weight.value, setId: s.id }
          st.weightReps = r
        }
      }
      useful = st.reps != null
      break
    }
    case 'duration': {
      for (const s of sets) if ((s.seconds ?? 0) > 0) st.duration = better(st.duration, s.seconds!, s.id)
      useful = st.duration != null
      break
    }
    case 'distance': {
      let meters = 0
      let seconds = 0
      for (const s of sets) {
        const m = s.meters ?? 0
        const sec = s.seconds ?? 0
        if (m > 0) {
          meters += m
          st.distance = better(st.distance, m, s.id)
        }
        if (sec > 0) seconds += sec
        if (m > 0 && sec > 0) st.pace = better(st.pace, sec / (m / 1000), s.id, true)
      }
      if (meters > 0) st.totalMeters = meters
      if (seconds > 0) st.totalSeconds = seconds
      useful = meters > 0 || seconds > 0
      break
    }
  }
  return useful ? st : null
}

/** Finished workouts, oldest first (ties by id, so results are deterministic). */
export function chronological(workouts: Workout[]): Workout[] {
  return workouts
    .filter((w) => w.endedAt != null)
    .sort((a, b) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
