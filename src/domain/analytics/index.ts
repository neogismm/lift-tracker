// CONTRACT (owned by ticket T7 — analytics). Signatures are fixed; T7 implements.
import type { Exercise, Workout } from '../types'

export type PRKind =
  | 'weight' // heaviest working-set weight (weight_reps)
  | 'e1rm' // best estimated 1RM (weight_reps)
  | 'reps' // most reps in one set (bodyweight_reps; at same-or-heavier added weight)
  | 'volume' // most total volume for the exercise in one workout
  | 'duration' // longest hold (duration)
  | 'distance' // longest distance (distance)
  | 'pace' // fastest pace, sec per km (distance)

export interface PersonalRecord {
  exerciseId: string
  kind: PRKind
  /** kg for weight/e1rm/volume, count for reps, seconds for duration/pace, meters for distance. */
  value: number
  /** Previous best, if there was one. */
  previous?: number
  workoutId: string
  setId?: string
  date: number
}

export interface ExerciseTrendPoint {
  workoutId: string
  date: number
  /** weight_reps: best e1RM of the session (kg). */
  e1rmKg?: number
  /** weight_reps: heaviest working set (kg) and its reps. */
  topSetKg?: number
  topSetReps?: number
  /** Sum of weight × reps over working sets (×2 when perHand), kg. */
  volumeKg?: number
  /** bodyweight_reps: best reps in a set. */
  bestReps?: number
  /** duration: longest hold. */
  bestSeconds?: number
  /** distance */
  meters?: number
  seconds?: number
}

/** PRs set in `workout`, compared against all earlier finished workouts. */
export function detectPRs(
  _workout: Workout,
  _allWorkouts: Workout[],
  _exercisesById: Map<string, Exercise>,
): PersonalRecord[] {
  return [] // TODO(T7)
}

/** One point per finished session of the exercise, oldest first (for charts). */
export function exerciseTrend(_workouts: Workout[], _exercise: Exercise): ExerciseTrendPoint[] {
  return [] // TODO(T7)
}

/** Current all-time bests for the exercise. */
export function exerciseRecords(_workouts: Workout[], _exercise: Exercise): PersonalRecord[] {
  return [] // TODO(T7)
}
