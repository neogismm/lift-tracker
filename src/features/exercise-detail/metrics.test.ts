import { describe, expect, it } from 'vitest'
import type { ExerciseTrendPoint } from '../../domain/analytics'
import type { Exercise } from '../../domain/types'
import { unitToKg } from '../../domain/units'
import { formatLoad } from '../history/format'
import { chartGroups } from './metrics'

const bench: Exercise = {
  id: 'bench',
  name: 'Bench Press',
  kind: 'weight_reps',
  equipment: 'barbell',
  primaryMuscles: ['chest'],
  secondaryMuscles: [],
} as unknown as Exercise
const dips = { ...bench, id: 'dips', kind: 'bodyweight_reps' } as Exercise
const point = (p: Partial<ExerciseTrendPoint>) => ({ workoutId: 'w', date: 0, ...p }) as ExerciseTrendPoint
const metric = (exercise: Exercise, key: string, unit: 'kg' | 'lb', points: ExerciseTrendPoint[] = []) =>
  chartGroups(exercise, unit, points)
    .flatMap((g) => g.metrics)
    .find((m) => m.key === key)!

describe('chart weights', () => {
  it('keeps quarter-pound and small-plate steps, and reads other pounds with one decimal', () => {
    const lb = metric(bench, 'top', 'lb')
    const at = (kg: number) => lb.value(point({ topSetKg: kg }))!
    expect(lb.format(at(unitToKg(132.25, 'lb')))).toBe('132.25 lb')
    expect(lb.format(at(75))).toBe('165.3 lb')
    expect(lb.delta(at(unitToKg(132.25, 'lb')) - at(unitToKg(131, 'lb')))).toBe('+1.25 lb')

    const kg = metric(bench, 'top', 'kg')
    expect(kg.format(61.25)).toBe('61.25 kg')
    expect(kg.delta(-1.25)).toBe('−1.25 kg')
  })

  it('signs added weight', () => {
    const p = point({ topSetKg: unitToKg(1.25, 'lb'), topSetReps: 8, bestReps: 8 })
    const load = metric(dips, 'load', 'lb', [p])
    expect(load.format(load.value(p)!)).toBe('+1.25 lb')
    expect(load.format(-10)).toBe('−10 lb')
  })

  it('shows an estimated 1RM the way the records and sessions do', () => {
    for (const unit of ['kg', 'lb'] as const) {
      const m = metric(bench, 'e1rm', unit)
      for (const kg of [75, 79.16666, 101.3, 74.955]) {
        expect(m.format(m.value(point({ e1rmKg: kg }))!)).toBe(formatLoad(kg, unit, false, 1))
      }
    }
  })
})
