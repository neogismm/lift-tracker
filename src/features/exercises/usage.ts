import type { Routine, Workout } from '../../domain/types'

/** Distinct exercise ids from the most recent workouts (newest first, in-progress included). */
export function recentExerciseIds(workouts: Workout[], limit = 8): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const sorted = [...workouts].sort((a, b) => b.startedAt - a.startedAt)
  for (const w of sorted) {
    for (const we of w.exercises) {
      if (seen.has(we.exerciseId)) continue
      seen.add(we.exerciseId)
      out.push(we.exerciseId)
      if (out.length >= limit) return out
    }
  }
  return out
}

export interface ExerciseUsage {
  /** Routines with at least one day using the exercise. */
  routines: Routine[]
  /** Number of workouts (finished or in progress) that logged it. */
  workouts: number
}

export function exerciseUsage(exerciseId: string, routines: Routine[], workouts: Workout[]): ExerciseUsage {
  return {
    routines: routines.filter((r) => r.days.some((d) => d.exercises.some((x) => x.exerciseId === exerciseId))),
    workouts: workouts.filter((w) => w.exercises.some((x) => x.exerciseId === exerciseId)).length,
  }
}

/** The routine with every reference to the exercise removed (routines are templates, not history). */
export function withoutExercise(routine: Routine, exerciseId: string): Routine {
  return {
    ...routine,
    days: routine.days.map((d) => ({ ...d, exercises: d.exercises.filter((x) => x.exerciseId !== exerciseId) })),
  }
}
