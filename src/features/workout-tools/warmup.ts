// Pure warm-up ramp generator. All output weights are kg (WorkoutSet stores kg).
import { newId } from '../../domain/ids'
import type { Exercise, Settings, Unit, WorkoutSet } from '../../domain/types'
import { displayWeight, round, roundToStep, unitToKg } from '../../domain/units'
import { largestLoadableAtMost, resolvePlateConfig } from './plates'

export interface WarmupInput {
  exercise: Exercise
  /** First working set's weight, kg. */
  workingWeightKg: number
  settings: Settings
  /** Weight step in the user's unit. */
  step: number
}

interface RampStep {
  /** Fraction of the working weight; 0 means the empty bar. */
  fraction: number
  reps: number
}

const BARBELL_RAMP: RampStep[] = [
  { fraction: 0, reps: 10 },
  { fraction: 0.5, reps: 5 },
  { fraction: 0.7, reps: 3 },
  { fraction: 0.85, reps: 2 },
]

const OTHER_RAMP: RampStep[] = [
  { fraction: 0.4, reps: 10 },
  { fraction: 0.6, reps: 5 },
  { fraction: 0.8, reps: 3 },
]

/** Below this working weight (in the user's unit) the top 85% single-pair set is skipped. */
const LIGHT_BARBELL: Record<Unit, number> = { kg: 60, lb: 135 }

interface WeightedSet {
  weight: number
  reps: number
}

/**
 * Warm-up sets ramping to the working weight: empty bar + 50/70/85% for barbells, 40/60/80% for
 * everything else. Weights are rounded to loadable plates (barbell) or the exercise step, then
 * de-duped and kept below the working weight. Returns [] when the ramp has fewer than two sets.
 */
export function buildWarmupSets({ exercise, workingWeightKg, settings, step }: WarmupInput): WorkoutSet[] {
  if (exercise.kind !== 'weight_reps') return []
  if (!Number.isFinite(workingWeightKg) || workingWeightKg <= 0) return []

  const unit = settings.unit
  const working = displayWeight(workingWeightKg, unit)
  if (!(working > 0)) return []

  const sets =
    exercise.equipment === 'barbell'
      ? barbellRamp(working, unit, settings)
      : otherRamp(working, Math.max(0, step))

  // A single warm-up isn't a ramp: the bar alone (or a light dumbbell) has nothing to build from.
  if (sets.length < 2) return []

  return sets.map(({ weight, reps }) => ({
    id: newId(),
    type: 'warmup',
    weightKg: unitToKg(weight, unit),
    reps,
    done: false,
  }))
}

function barbellRamp(working: number, unit: Unit, settings: Settings): WeightedSet[] {
  const { bar } = resolvePlateConfig(settings.plateConfig, unit)
  if (working <= bar) return []

  const ramp = working < LIGHT_BARBELL[unit] ? BARBELL_RAMP.slice(0, -1) : BARBELL_RAMP
  const sets = ramp.map(({ fraction, reps }) => {
    const target = fraction === 0 ? bar : working * fraction
    return { weight: Math.max(bar, largestLoadableAtMost(target, unit, settings.plateConfig)), reps }
  })
  return dedupe(sets).filter((s) => s.weight > 0 && s.weight < working)
}

function otherRamp(working: number, step: number): WeightedSet[] {
  const sets = OTHER_RAMP.map(({ fraction, reps }) => ({
    weight: round(roundToStep(round(working * fraction, 4), step), 2),
    reps,
  }))
  return dedupe(sets).filter((s) => s.weight > 0 && s.weight < working)
}

/** Keeps the first set for each weight (higher reps, i.e. the earlier warm-up, wins). */
function dedupe(sets: WeightedSet[]): WeightedSet[] {
  const seen = new Set<number>()
  return sets.filter((s) => {
    if (seen.has(s.weight)) return false
    seen.add(s.weight)
    return true
  })
}
