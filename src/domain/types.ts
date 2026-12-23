// Shared domain types — the source of truth for stored data (also the Firestore/export shape).

export type Unit = 'kg' | 'lb'

/** How an exercise is logged and progressed. */
export type ExerciseKind =
  | 'weight_reps' // bench press, curls. Logs weightKg + reps.
  | 'bodyweight_reps' // pull-ups, dips. Logs reps + optional weightKg (+ added, − assisted).
  | 'duration' // plank. Logs seconds + optional weightKg.
  | 'distance' // run, row. Logs meters + seconds.

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'kettlebell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'band'
  | 'other'

export const EQUIPMENT: Equipment[] = [
  'barbell',
  'dumbbell',
  'kettlebell',
  'machine',
  'cable',
  'bodyweight',
  'band',
  'other',
]

export type Muscle =
  | 'abdominals'
  | 'abductors'
  | 'adductors'
  | 'biceps'
  | 'calves'
  | 'chest'
  | 'forearms'
  | 'glutes'
  | 'hamstrings'
  | 'lats'
  | 'lower back'
  | 'middle back'
  | 'neck'
  | 'quadriceps'
  | 'shoulders'
  | 'traps'
  | 'triceps'

export const MUSCLES: Muscle[] = [
  'abdominals',
  'abductors',
  'adductors',
  'biceps',
  'calves',
  'chest',
  'forearms',
  'glutes',
  'hamstrings',
  'lats',
  'lower back',
  'middle back',
  'neck',
  'quadriceps',
  'shoulders',
  'traps',
  'triceps',
]

/** Longest name the app lets you type for an exercise, routine, day or workout. */
export const MAX_NAME_LENGTH = 80

export interface Exercise {
  /** 'lib:<free-exercise-db id>' for library exercises, 'custom:<id>' for user-created. */
  id: string
  name: string
  kind: ExerciseKind
  equipment: Equipment
  primaryMuscles: Muscle[]
  secondaryMuscles: Muscle[]
  /** True for dumbbells etc.: the logged weight is PER HAND. Volume counts it twice. */
  perHand: boolean
  isCustom: boolean
  instructions?: string[]
  /** Absolute image URLs. */
  images?: string[]
  aliases?: string[]
  /** Custom exercises only. */
  createdAt?: number
  updatedAt?: number
}

/** Per-exercise user overrides (works for library and custom exercises). */
export interface ExerciseMeta {
  exerciseId: string
  /** Weight step override per unit, e.g. { kg: 2, lb: 5 }. */
  step?: Partial<Record<Unit, number>>
  notes?: string
  /** Rest timer override in seconds (0 = no timer for this exercise). */
  restSeconds?: number
  /** Strength goal for this exercise. */
  goal?: ExerciseGoal
  updatedAt: number
}

export interface ExerciseGoal {
  weightKg: number
  reps: number
  createdAt: number
}

/** One bodyweight measurement per calendar day. */
export interface BodyweightEntry {
  id: string
  /** Local calendar date, 'YYYY-MM-DD'. */
  date: string
  weightKg: number
  updatedAt: number
}

export interface Settings {
  unit: Unit
  defaultSets: number
  defaultRepMin: number
  defaultRepMax: number
  /** Default weight step per equipment, per unit (values are in that unit). */
  steps: Record<Unit, Record<Equipment, number>>
  bodyweightKg?: number
  /** Target bodyweight, kg (Bodyweight screen). */
  bodyweightGoalKg?: number
  /** Routine shown on the Today screen. */
  activeRoutineId?: string
  /** Target workouts per week (Today ring + weekly streak). Default DEFAULT_WEEKLY_TARGET. */
  weeklyTarget?: number
  /** Targets used before the current one, oldest first, so a new target doesn't rewrite past weeks. */
  pastWeeklyTargets?: PastWeeklyTarget[]
  /** Plate calculator: bar weight and available plates per unit (values in that unit, not kg). */
  plateConfig?: PlateConfig
  /** Rest timer after a logged set, in seconds. 0 = off; unset = DEFAULT_REST_SECONDS. */
  restSeconds?: number
  /** Play a sound when a rest ends. Unset = on. */
  restSound?: boolean
  updatedAt: number
}

export interface PastWeeklyTarget {
  target: number
  /** Local date ('YYYY-MM-DD') of the Monday from which this target no longer applied. */
  until: string
}

export interface PlateConfig {
  bar: Record<Unit, number>
  /** Plate sizes you own, largest first; assume enough pairs of each. */
  plates: Record<Unit, number[]>
}

// ---------- Routines (templates) ----------

export interface Routine {
  id: string
  name: string
  days: RoutineDay[]
  archived?: boolean
  createdAt: number
  updatedAt: number
}

export interface RoutineDay {
  id: string
  name: string // "Push", "Day A"
  exercises: RoutineExercise[]
}

export interface RoutineExercise {
  /** Stable id so reorders/edits don't lose identity. */
  id: string
  exerciseId: string
  sets: number
  /** weight_reps / bodyweight_reps. */
  repMin: number
  repMax: number
  /** duration kind: target hold in seconds. */
  targetSeconds?: number
  targetRpe?: number
  notes?: string
}

// ---------- Workouts (logged sessions) ----------

export type SetType = 'warmup' | 'working' | 'drop' | 'failure'

export interface WorkoutSet {
  id: string
  type: SetType
  /**
   * Stored in KG, always. Meaning depends on exercise kind:
   * weight_reps: the load (per hand if exercise.perHand)
   * bodyweight_reps: added weight (+) or assistance (−)
   * duration: optional added weight
   */
  weightKg?: number
  reps?: number
  seconds?: number
  meters?: number
  rpe?: number
  done: boolean
  completedAt?: number
}

export interface WorkoutExercise {
  id: string
  exerciseId: string
  /** Set when the exercise came from a routine. */
  routineExerciseId?: string
  /** Target snapshot at the time of the workout (routines can change later). */
  target?: {
    sets: number
    repMin: number
    repMax: number
    targetSeconds?: number
    targetRpe?: number
  }
  notes?: string
  sets: WorkoutSet[]
}

export interface Workout {
  id: string
  name: string
  routineId?: string
  routineDayId?: string
  startedAt: number // ms epoch
  /** Undefined while the workout is in progress. */
  endedAt?: number
  notes?: string
  exercises: WorkoutExercise[]
  updatedAt: number
}

// ---------- Export / import ----------

export interface ExportData {
  version: 1
  exportedAt: number
  settings: Settings
  routines: Routine[]
  workouts: Workout[]
  customExercises: Exercise[]
  exerciseMeta: ExerciseMeta[]
  /** Optional so older export files still import. */
  bodyweight?: BodyweightEntry[]
}
