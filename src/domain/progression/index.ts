// CONTRACT (owned by ticket T6 — progression engine). Signature is fixed; T6 implements.
// Rules are specified in docs/SPEC.md#progression-engine.
import type { ExerciseSession } from '../history'
import type { Exercise, Unit } from '../types'
import { suggest } from './engine'

export interface ProgressionTarget {
  sets: number
  repMin: number
  repMax: number
  targetSeconds?: number
  targetRpe?: number
}

export interface SuggestInput {
  exercise: Exercise
  target: ProgressionTarget
  /** Most recent first. Finished workouts only; never includes the workout being logged. */
  history: ExerciseSession[]
  /** User's display unit. Suggested weights must be whole multiples of `step` in this unit. */
  unit: Unit
  /** Weight step in `unit` (see units.stepFor). */
  step: number
  /** ms epoch, injected for testability. */
  now: number
}

export type SuggestionKind =
  | 'add_reps' // same weight, more reps
  | 'add_weight' // heavier, reps reset to bottom of range
  | 'repeat' // same as last time
  | 'deload' // plateau → lighter
  | 'layoff' // long break → lighter
  | 'add_time' // duration exercises
  | 'add_load' // bodyweight/duration: start adding weight or reduce assistance

export interface SuggestedSet {
  /** Always KG (convert from `unit` before returning). */
  weightKg?: number
  reps?: number
  seconds?: number
}

export interface Suggestion {
  kind: SuggestionKind
  /** One entry per working set (length === target.sets). */
  sets: SuggestedSet[]
  /** Short human explanation shown in the UI, e.g. "3×10 hit last time → +2.5 kg". */
  reason: string
}

/** Null = no suggestion (first time doing the exercise, or distance exercises). */
export function suggestNext(input: SuggestInput): Suggestion | null {
  return suggest(input)
}
