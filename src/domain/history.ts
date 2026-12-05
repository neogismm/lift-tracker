import type { Workout, WorkoutExercise, WorkoutSet } from './types'

/** One appearance of an exercise in a finished workout. */
export interface ExerciseSession {
  workoutId: string
  /** workout.startedAt */
  date: number
  entry: WorkoutExercise
  /** Completed sets only (all set types), in logged order. */
  sets: WorkoutSet[]
}

export function isWorkingSet(s: WorkoutSet): boolean {
  return s.type === 'working' || s.type === 'failure'
}

export function workingSets(sets: WorkoutSet[]): WorkoutSet[] {
  return sets.filter((s) => s.done && isWorkingSet(s))
}

/**
 * Past sessions of an exercise, most recent first.
 * Only finished workouts (endedAt set) with at least one completed set are included.
 */
export function getExerciseSessions(
  workouts: Workout[],
  exerciseId: string,
  opts: { excludeWorkoutId?: string; before?: number; limit?: number } = {},
): ExerciseSession[] {
  const out: ExerciseSession[] = []
  for (const w of workouts) {
    if (w.endedAt == null) continue
    if (opts.excludeWorkoutId && w.id === opts.excludeWorkoutId) continue
    if (opts.before != null && w.startedAt >= opts.before) continue
    for (const entry of w.exercises) {
      if (entry.exerciseId !== exerciseId) continue
      const sets = entry.sets.filter((s) => s.done)
      if (sets.length === 0) continue
      out.push({ workoutId: w.id, date: w.startedAt, entry, sets })
    }
  }
  out.sort((a, b) => b.date - a.date)
  return opts.limit != null ? out.slice(0, opts.limit) : out
}

/**
 * The "previous" value shown next to a set row: the set at the same position among
 * sets of the same type in the most recent session. Falls back to the last set of that type.
 */
export function previousSetFor(
  session: ExerciseSession | undefined,
  type: WorkoutSet['type'],
  indexWithinType: number,
): WorkoutSet | undefined {
  if (!session) return undefined
  const sameType = session.sets.filter((s) => s.type === type)
  return sameType[indexWithinType] ?? sameType[sameType.length - 1]
}

/** In-progress workout (no endedAt), most recently started. */
export function findActiveWorkout(workouts: Workout[]): Workout | undefined {
  return workouts
    .filter((w) => w.endedAt == null)
    .sort((a, b) => b.startedAt - a.startedAt)[0]
}
