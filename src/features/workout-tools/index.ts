// Stub — workout-tools ticket implements. Signatures are fixed; the logger already calls them.
import type { Exercise, Settings, Unit, WorkoutSet } from '../../domain/types'

export interface PlateCalculatorProps {
  open: boolean
  onClose: () => void
  /** Starting weight (kg, total bar load — per-hand never applies to barbells). Undefined = empty. */
  initialWeightKg: number | undefined
  unit: Unit
}

/** Bottom sheet: weight → plates per side, editable bar + plate inventory (saved to settings.plateConfig). */
export function PlateCalculatorSheet(_props: PlateCalculatorProps) {
  return null
}

/** Whether the plate calculator makes sense for this exercise. */
export function supportsPlates(exercise: Exercise): boolean {
  return exercise.kind === 'weight_reps' && exercise.equipment === 'barbell'
}

export interface WarmupInput {
  exercise: Exercise
  /** First working set's weight, kg. */
  workingWeightKg: number
  settings: Settings
  /** Weight step in the user's unit. */
  step: number
}

/** Warm-up sets (type 'warmup', done: false, fresh ids) ramping to the working weight. [] when none make sense. */
export function buildWarmupSets(_input: WarmupInput): WorkoutSet[] {
  return []
}
