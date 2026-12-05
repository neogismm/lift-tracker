import type { Exercise, Workout } from '../types'
import { isWorkingSet } from '../history'

export interface WorkoutSummary {
  /** endedAt − startedAt; undefined while in progress. */
  durationMs?: number
  /** Completed sets excluding warmups. */
  sets: number
  /** Σ weight × reps over completed working/failure sets with positive load (×2 when perHand), kg. */
  volumeKg: number
  exercises: number
}

export function workoutSummary(workout: Workout, exercisesById: Map<string, Exercise>): WorkoutSummary {
  let sets = 0
  let volumeKg = 0
  let exercises = 0
  for (const entry of workout.exercises) {
    const factor = exercisesById.get(entry.exerciseId)?.perHand ? 2 : 1
    let any = false
    for (const s of entry.sets) {
      if (!s.done) continue
      if (s.type !== 'warmup') {
        sets++
        any = true
      }
      if (isWorkingSet(s) && (s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0) volumeKg += s.weightKg! * s.reps! * factor
    }
    if (any) exercises++
  }
  return {
    durationMs: workout.endedAt != null ? Math.max(0, workout.endedAt - workout.startedAt) : undefined,
    sets,
    volumeKg,
    exercises,
  }
}
