import type { Exercise } from '../../domain/types'

export { PlateCalculatorSheet } from './PlateCalculatorSheet'
export type { PlateCalculatorProps } from './PlateCalculatorSheet'
export { buildWarmupSets } from './warmup'
export type { WarmupInput } from './warmup'

/** Whether the plate calculator makes sense for this exercise. */
export function supportsPlates(exercise: Exercise): boolean {
  return exercise.kind === 'weight_reps' && exercise.equipment === 'barbell'
}
