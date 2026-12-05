import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../../domain/defaults'
import type { Equipment, Exercise, PlateConfig, Settings, Unit } from '../../domain/types'
import { displayWeight, unitToKg } from '../../domain/units'
import { buildWarmupSets } from './warmup'

function makeExercise(equipment: Equipment, perHand = false, kind: Exercise['kind'] = 'weight_reps'): Exercise {
  return {
    id: `test:${equipment}`,
    name: 'Test lift',
    kind,
    equipment,
    primaryMuscles: [],
    secondaryMuscles: [],
    perHand,
    isCustom: false,
  }
}

function settings(unit: Unit, plateConfig?: PlateConfig): Settings {
  return { ...defaultSettings(), unit, ...(plateConfig ? { plateConfig } : {}) }
}

/** Calls the generator with a display weight in `unit` and returns display weights/reps for easy assertions. */
function warmups(opts: {
  equipment: Equipment
  unit?: Unit
  weight: number
  step?: number
  perHand?: boolean
  plateConfig?: PlateConfig
  kind?: Exercise['kind']
}) {
  const unit = opts.unit ?? 'kg'
  const sets = buildWarmupSets({
    exercise: makeExercise(opts.equipment, opts.perHand, opts.kind),
    workingWeightKg: unitToKg(opts.weight, unit),
    settings: settings(unit, opts.plateConfig),
    step: opts.step ?? defaultSettings().steps[unit][opts.equipment],
  })
  return {
    sets,
    weights: sets.map((s) => displayWeight(s.weightKg!, unit)),
    reps: sets.map((s) => s.reps),
  }
}

describe('buildWarmupSets — barbell', () => {
  it('ramps empty bar × 10 → 50% × 5 → 70% × 3 → 85% × 2', () => {
    const r = warmups({ equipment: 'barbell', weight: 100, step: 2.5 })
    expect(r.weights).toEqual([20, 50, 70, 85])
    expect(r.reps).toEqual([10, 5, 3, 2])
    expect(r.sets.map((s) => s.type)).toEqual(['warmup', 'warmup', 'warmup', 'warmup'])
    expect(r.sets.every((s) => s.done === false)).toBe(true)
    expect(new Set(r.sets.map((s) => s.id)).size).toBe(r.sets.length)
  })

  it('drops the 85% set for a light working weight', () => {
    const r = warmups({ equipment: 'barbell', weight: 50, step: 2.5 })
    expect(r.weights).toEqual([20, 25, 35])
    expect(r.reps).toEqual([10, 5, 3])
  })

  it('rounds every barbell warm-up down to a loadable weight', () => {
    // 50% = 31.25 → 30, 70% = 43.75 → 42.5, 85% = 53.125 → 52.5 with the kg defaults.
    const r = warmups({ equipment: 'barbell', weight: 62.5, step: 2.5 })
    expect(r.weights).toEqual([20, 30, 42.5, 52.5])
  })

  it('uses the saved plate config for loadable rounding', () => {
    const plateConfig: PlateConfig = {
      bar: { kg: 20, lb: 45 },
      plates: { kg: [20, 10, 5], lb: [45, 35, 25, 10, 5, 2.5] },
    }
    // 50% = 50, 70% = 70, 85% = 85; with 20/10/5 plates only 80 is loadable under 85.
    const r = warmups({ equipment: 'barbell', weight: 100, step: 2.5, plateConfig })
    expect(r.weights).toEqual([20, 50, 70, 80])
  })

  it('drops a zero-weight empty bar set', () => {
    const plateConfig: PlateConfig = {
      bar: { kg: 0, lb: 45 },
      plates: { kg: [10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] },
    }
    // Empty bar = 0 (filtered); 30 kg is light, so only 50% (15) and 70% (20) remain.
    const r = warmups({ equipment: 'barbell', weight: 30, step: 2.5, plateConfig })
    expect(r.weights).toEqual([15, 20])
  })

  it('returns [] at or below the bar weight', () => {
    expect(warmups({ equipment: 'barbell', weight: 20, step: 2.5 }).sets).toEqual([])
    expect(warmups({ equipment: 'barbell', weight: 15, step: 2.5 }).sets).toEqual([])
  })

  it('returns [] when the ramp collapses into a single set', () => {
    // 22 kg: 50/70/85% all load as the empty 20 kg bar (deduped), leaving one set.
    expect(warmups({ equipment: 'barbell', weight: 22, step: 2.5 }).sets).toEqual([])
  })

  it('works in lb with the lb defaults and threshold', () => {
    const r = warmups({ equipment: 'barbell', unit: 'lb', weight: 135, step: 5 })
    expect(r.weights).toEqual([45, 65, 90, 110])
    expect(r.reps).toEqual([10, 5, 3, 2])
  })

  it('drops the 85% set below 135 lb', () => {
    const r = warmups({ equipment: 'barbell', unit: 'lb', weight: 130, step: 5 })
    expect(r.weights).toEqual([45, 65, 90])
  })
})

describe('buildWarmupSets — other equipment', () => {
  it('uses 40% × 10 → 60% × 5 → 80% × 3 rounded to the step', () => {
    const r = warmups({ equipment: 'dumbbell', weight: 20, step: 2, perHand: true })
    expect(r.weights).toEqual([8, 12, 16])
    expect(r.reps).toEqual([10, 5, 3])
    expect(r.sets[0].weightKg).toBe(unitToKg(8, 'kg'))
  })

  it('treats dumbbell weights as per hand (no halving)', () => {
    const r = warmups({ equipment: 'dumbbell', weight: 30, step: 2, perHand: true })
    expect(r.weights).toEqual([12, 18, 24])
  })

  it('works in lb for machines', () => {
    const r = warmups({ equipment: 'machine', unit: 'lb', weight: 100, step: 10 })
    expect(r.weights).toEqual([40, 60, 80])
    expect(r.sets.map((s) => s.weightKg)).toEqual([unitToKg(40, 'lb'), unitToKg(60, 'lb'), unitToKg(80, 'lb')])
  })

  it('de-dupes weights that round to the same load, keeping the higher-rep set first', () => {
    // 40% = 2, 60% = 3 → 4, 80% = 4 → 4: the 4 kg warm-up keeps the 5-rep entry.
    const r = warmups({ equipment: 'dumbbell', weight: 5, step: 2 })
    expect(r.weights).toEqual([2, 4])
    expect(r.reps).toEqual([10, 5])
  })

  it('returns [] when fewer than two distinct warm-ups fit below the working weight', () => {
    expect(warmups({ equipment: 'dumbbell', weight: 2, step: 2 }).sets).toEqual([])
    expect(warmups({ equipment: 'dumbbell', weight: 4, step: 2 }).sets).toEqual([])
  })

  it('leaves weights unsnapped when the step is 0 (bands)', () => {
    const r = warmups({ equipment: 'band', weight: 20, step: 0 })
    expect(r.weights).toEqual([8, 12, 16])
  })
})

describe('buildWarmupSets — guards', () => {
  it('returns [] for non-weight exercises and non-positive weights', () => {
    expect(warmups({ equipment: 'bodyweight', kind: 'bodyweight_reps', weight: 0 }).sets).toEqual([])
    expect(warmups({ equipment: 'dumbbell', weight: 0, step: 2 }).sets).toEqual([])
    expect(warmups({ equipment: 'dumbbell', weight: -20, step: 2 }).sets).toEqual([])
  })
})
