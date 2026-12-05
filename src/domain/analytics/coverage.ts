// Weekly muscle coverage: "which muscles have I trained this week, and what's still missing?"
// Pure and local-time (Mon–Sun weeks). Unlike the Progress tab, an in-progress workout counts too
// (done sets only), so suggestions update live while logging.
import { isWorkingSet } from '../history'
import type { Exercise, Muscle, Workout, WorkoutExercise } from '../types'
import { MUSCLE_GROUPS, muscleGroupKey, type MuscleGroupKey } from './progress'
import { addWeeks, startOfWeek } from './weeks'

/** Default weekly working-set target per tracked muscle group (low end of the 10–20 range). */
export const DEFAULT_WEEKLY_SET_TARGET = 10

/** Groups the coverage view tracks. Forearms, lower back, hips and neck get indirect work. */
export const TRACKED_GROUPS: readonly MuscleGroupKey[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
]

export type CoverageStatus = 'untouched' | 'low' | 'done'

export interface GroupCoverage {
  key: MuscleGroupKey
  label: string
  /** Working sets this week: primary muscle = 1, secondary = ½. */
  sets: number
  target: number
  /** sets / target, capped at 1. */
  ratio: number
  status: CoverageStatus
  /** Start time of the most recent workout (any week) that trained this group, if any. */
  lastTrainedAt?: number
}

function doneWorkingSets(entry: WorkoutExercise): number {
  return entry.sets.filter((s) => s.done && isWorkingSet(s)).length
}

/** Group → amount per working set (1 primary, ½ secondary; primary wins on overlap). */
export function groupWeights(exercise: Exercise): Map<MuscleGroupKey, number> {
  const out = new Map<MuscleGroupKey, number>()
  const add = (muscle: Muscle, w: number) => {
    const key = muscleGroupKey(muscle)
    if (key) out.set(key, Math.max(out.get(key) ?? 0, w))
  }
  for (const m of exercise.secondaryMuscles) add(m, 0.5)
  for (const m of exercise.primaryMuscles) add(m, 1)
  return out
}

/**
 * Coverage of the tracked muscle groups for the week containing `now`, least-covered first
 * (ties keep MUSCLE_GROUPS order). Counts done working/failure sets of every workout started this
 * week, finished or not.
 */
export function weeklyCoverage(
  workouts: readonly Workout[],
  exercisesById: Map<string, Exercise>,
  now: number,
  target: number = DEFAULT_WEEKLY_SET_TARGET,
): GroupCoverage[] {
  const weekStart = startOfWeek(now)
  const weekEnd = addWeeks(weekStart, 1)
  const sets = new Map<MuscleGroupKey, number>()
  const last = new Map<MuscleGroupKey, number>()

  for (const w of workouts) {
    for (const entry of w.exercises) {
      const exercise = exercisesById.get(entry.exerciseId)
      if (!exercise) continue
      const n = doneWorkingSets(entry)
      if (n === 0) continue
      for (const [key, weight] of groupWeights(exercise)) {
        if (weight === 1 && w.startedAt > (last.get(key) ?? -Infinity)) last.set(key, w.startedAt)
        if (w.startedAt >= weekStart && w.startedAt < weekEnd) sets.set(key, (sets.get(key) ?? 0) + n * weight)
      }
    }
  }

  const order = new Map(MUSCLE_GROUPS.map((g, i) => [g.key, i]))
  return MUSCLE_GROUPS.filter((g) => TRACKED_GROUPS.includes(g.key))
    .map((g): GroupCoverage => {
      const s = sets.get(g.key) ?? 0
      return {
        key: g.key,
        label: g.label,
        sets: s,
        target,
        ratio: target > 0 ? Math.min(1, s / target) : 1,
        status: s === 0 ? 'untouched' : s < target ? 'low' : 'done',
        lastTrainedAt: last.get(g.key),
      }
    })
    .sort((a, b) => a.ratio - b.ratio || order.get(a.key)! - order.get(b.key)!)
}

export interface UsualExercise {
  exerciseId: string
  /** Workouts in the lookback window that logged it (done working sets). */
  sessions: number
  lastDoneAt: number
  doneThisWeek: boolean
}

/**
 * Exercises the user has actually logged in the last `lookbackWeeks` full weeks plus this week,
 * most frequent first (then most recent). With `group`, only exercises that hit it as a primary muscle.
 */
export function usualExercises(
  workouts: readonly Workout[],
  exercisesById: Map<string, Exercise>,
  now: number,
  { group, lookbackWeeks = 8 }: { group?: MuscleGroupKey; lookbackWeeks?: number } = {},
): UsualExercise[] {
  const weekStart = startOfWeek(now)
  const from = addWeeks(weekStart, -lookbackWeeks)
  const stats = new Map<string, UsualExercise>()

  for (const w of workouts) {
    if (w.startedAt < from) continue
    const seen = new Set<string>()
    for (const entry of w.exercises) {
      if (seen.has(entry.exerciseId) || doneWorkingSets(entry) === 0) continue
      const exercise = exercisesById.get(entry.exerciseId)
      if (!exercise) continue
      if (group && groupWeights(exercise).get(group) !== 1) continue
      seen.add(entry.exerciseId)
      const s = stats.get(entry.exerciseId) ?? { exerciseId: entry.exerciseId, sessions: 0, lastDoneAt: 0, doneThisWeek: false }
      s.sessions++
      s.lastDoneAt = Math.max(s.lastDoneAt, w.startedAt)
      if (w.startedAt >= weekStart) s.doneThisWeek = true
      stats.set(entry.exerciseId, s)
    }
  }
  return [...stats.values()].sort((a, b) => b.sessions - a.sessions || b.lastDoneAt - a.lastDoneAt)
}

/**
 * "Regulars" not trained yet this week: logged in at least `minSessions` workouts over the last
 * `lookbackWeeks` full weeks, but not this week. Most frequent first.
 */
export function regularsNotDoneThisWeek(
  workouts: readonly Workout[],
  exercisesById: Map<string, Exercise>,
  now: number,
  { lookbackWeeks = 4, minSessions = 2 }: { lookbackWeeks?: number; minSessions?: number } = {},
): UsualExercise[] {
  return usualExercises(workouts, exercisesById, now, { lookbackWeeks }).filter(
    (u) => !u.doneThisWeek && u.sessions >= minSessions,
  )
}
