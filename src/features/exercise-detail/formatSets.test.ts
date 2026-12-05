import { describe, expect, it } from 'vitest'
import type { Exercise, ExerciseKind, WorkoutSet } from '../../domain/types'
import { formatSets } from './formatSets'

const ex = (kind: ExerciseKind): Exercise => ({
  id: 'x',
  name: 'x',
  kind,
  equipment: 'barbell',
  primaryMuscles: [],
  secondaryMuscles: [],
  perHand: false,
  isCustom: false,
})
let n = 0
const set = (p: Partial<WorkoutSet>): WorkoutSet => ({ id: `s${++n}`, type: 'working', done: true, ...p })

describe('formatSets', () => {
  it('groups consecutive sets at the same weight and skips warmups', () => {
    const sets = [
      set({ type: 'warmup', weightKg: 30, reps: 8 }),
      set({ weightKg: 60, reps: 8 }),
      set({ weightKg: 60, reps: 8 }),
      set({ weightKg: 62.5, reps: 7 }),
      set({ type: 'drop', weightKg: 40, reps: 12 }),
    ]
    expect(formatSets(sets, ex('weight_reps'), 'kg')).toBe('60 kg × 8, 8 · 62.5 kg × 7 · drop 40 kg × 12')
  })

  it('bodyweight shows BW or signed load', () => {
    const sets = [set({ reps: 10 }), set({ reps: 9 }), set({ weightKg: 10, reps: 6 }), set({ weightKg: -20, reps: 8 })]
    expect(formatSets(sets, ex('bodyweight_reps'), 'kg')).toBe('BW × 10, 9 · +10 kg × 6 · −20 kg × 8')
  })

  it('duration and distance', () => {
    expect(formatSets([set({ seconds: 60 }), set({ seconds: 45 })], ex('duration'), 'kg')).toBe('1:00, 0:45')
    expect(formatSets([set({ meters: 5000, seconds: 1500 })], ex('distance'), 'kg')).toBe('5 km in 25:00 (5:00 /km)')
  })

  it('converts to lb', () => {
    expect(formatSets([set({ weightKg: 45.359237, reps: 5 })], ex('weight_reps'), 'lb')).toBe('100 lb × 5')
  })
})
