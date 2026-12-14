// Analytics: PRs, trends, records. Internals live in sibling files.
// PR rules: only completed working + failure sets count; a PR must strictly beat a
// previous value (first-ever session and ties are not PRs). Several entries of the same exercise in one
// workout are merged (volume summed, bests maxed). Exercises missing from `exercisesById` are skipped.
import type { Exercise, Workout } from '../types'
import { currentRecords, detectWorkoutPRs } from './records'
import { trendPoints } from './trend'

export { detectAllPRs, PR_KIND_ORDER } from './records'
export { workoutSummary, type WorkoutSummary } from './summary'
export {
  DEFAULT_WEEKLY_SET_TARGET,
  MUSCLE_GROUPS,
  PROGRESS_RANGES,
  TRACKED_GROUPS,
  groupWeights,
  muscleGroupKey,
  muscleGroupSets,
  muscleGroupWeekStats,
  prExerciseCount,
  rangeWeekStarts,
  rangeWeeks,
  recentPRs,
  topLifts,
  weeklyVolume,
  weeklyWorkoutCounts,
  workoutsInRange,
  type MuscleGroup,
  type MuscleGroupKey,
  type MuscleGroupStats,
  type MuscleGroupWeekStats,
  type MuscleSets,
  type ProgressRange,
  type RecentPR,
  type TopLift,
  type TopLiftPoint,
  type WeekCount,
  type WeekVolume,
} from './progress'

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
  workout: Workout,
  allWorkouts: Workout[],
  exercisesById: Map<string, Exercise>,
): PersonalRecord[] {
  return detectWorkoutPRs(workout, allWorkouts, exercisesById)
}

/** One point per finished session of the exercise, oldest first (for charts). */
export function exerciseTrend(workouts: Workout[], exercise: Exercise): ExerciseTrendPoint[] {
  return trendPoints(workouts, exercise)
}

/** Current all-time bests for the exercise. */
export function exerciseRecords(workouts: Workout[], exercise: Exercise): PersonalRecord[] {
  return currentRecords(workouts, exercise)
}

export {
  regularsNotDoneThisWeek,
  usualExercises,
  weeklyCoverage,
  type CoverageStatus,
  type GroupCoverage,
  type UsualExercise,
} from './coverage'
