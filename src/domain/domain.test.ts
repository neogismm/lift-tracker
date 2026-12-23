import { describe, expect, it } from 'vitest'
import { createLocalStore } from '../data/localStore'
import { findActiveWorkout, getExerciseSessions, previousSetFor, workingSets } from './history'
import { estimate1RM, predictReps } from './oneRepMax'
import type { Workout, WorkoutSet } from './types'
import { displayWeight, floorToStep, formatDuration, formatWeight, formatWhole, roundToStep, unitToKg } from './units'

describe('units', () => {
  it('round-trips lb through kg without visible drift', () => {
    expect(displayWeight(unitToKg(135, 'lb'), 'lb')).toBe(135)
    expect(displayWeight(unitToKg(45, 'lb'), 'lb')).toBe(45)
    expect(formatWeight(unitToKg(62.5, 'kg'), 'kg')).toBe('62.5 kg')
  })
  it('snaps to steps', () => {
    expect(roundToStep(61.3, 2.5)).toBe(62.5)
    expect(roundToStep(61.2, 2.5)).toBe(60)
    expect(floorToStep(62.4, 2.5)).toBe(60)
    expect(floorToStep(62.5, 2.5)).toBe(62.5)
    expect(roundToStep(13, 0)).toBe(13)
  })
  it('formats durations', () => {
    expect(formatDuration(75)).toBe('1:15')
    expect(formatDuration(3725)).toBe('1:02:05')
  })
})

describe('oneRepMax', () => {
  it('estimates with Epley', () => {
    expect(estimate1RM(100, 1)).toBe(100)
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 1)
    expect(estimate1RM(100, 20)).toBeNull()
    expect(estimate1RM(0, 5)).toBeNull()
  })
  it('predicts reps at a heavier weight', () => {
    const e = estimate1RM(10, 12)! // 14
    expect(predictReps(e, 12)).toBe(5)
    expect(predictReps(e, 10)).toBe(12)
  })
})

const set = (p: Partial<WorkoutSet>): WorkoutSet => ({ id: Math.random().toString(), type: 'working', done: true, ...p })
const workout = (id: string, startedAt: number, sets: WorkoutSet[], ended = true, exerciseId = 'lib:Barbell_Squat'): Workout => ({
  id,
  name: id,
  startedAt,
  endedAt: ended ? startedAt + 3600_000 : undefined,
  updatedAt: startedAt,
  exercises: [{ id: `${id}-e`, exerciseId, sets }],
})

describe('history', () => {
  const ws = [
    workout('w1', 1000, [set({ type: 'warmup', weightKg: 40, reps: 5 }), set({ weightKg: 100, reps: 5 }), set({ weightKg: 100, reps: 4 })]),
    workout('w2', 2000, [set({ weightKg: 102.5, reps: 5 }), set({ weightKg: 102.5, reps: 5, done: false })]),
    workout('w3', 3000, [set({ weightKg: 105, reps: 5 })], false), // in progress
    workout('w4', 2500, [set({ weightKg: 50, reps: 10 })], true, 'lib:Leg_Press'),
  ]
  it('returns finished sessions newest first with done sets only', () => {
    const s = getExerciseSessions(ws, 'lib:Barbell_Squat')
    expect(s.map((x) => x.workoutId)).toEqual(['w2', 'w1'])
    expect(s[0].sets).toHaveLength(1)
    expect(getExerciseSessions(ws, 'lib:Barbell_Squat', { excludeWorkoutId: 'w2' }).map((x) => x.workoutId)).toEqual(['w1'])
  })
  it('finds previous set by position within type', () => {
    const [, w1] = getExerciseSessions(ws, 'lib:Barbell_Squat')
    expect(previousSetFor(w1, 'working', 1)?.reps).toBe(4)
    expect(previousSetFor(w1, 'working', 5)?.reps).toBe(4)
    expect(previousSetFor(w1, 'warmup', 0)?.weightKg).toBe(40)
    expect(workingSets(w1.sets)).toHaveLength(2)
  })
  it('finds the active workout', () => {
    expect(findActiveWorkout(ws)?.id).toBe('w3')
  })
})

describe('localStore', () => {
  function memStorage(): Storage {
    const m = new Map<string, string>()
    return {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
      clear: () => m.clear(),
      key: (i) => [...m.keys()][i] ?? null,
      get length() {
        return m.size
      },
    }
  }
  it('persists, sorts and notifies', () => {
    const storage = memStorage()
    const s = createLocalStore(storage)
    let calls = 0
    s.subscribe(() => calls++)
    s.saveWorkout(workout('a', 1, []))
    s.saveWorkout(workout('b', 2, []))
    s.updateSettings({ unit: 'lb' })
    expect(calls).toBe(3)
    expect(s.getSnapshot().workouts.map((w) => w.id)).toEqual(['b', 'a'])
    const reloaded = createLocalStore(storage)
    expect(reloaded.getSnapshot().settings.unit).toBe('lb')
    expect(reloaded.getSnapshot().workouts).toHaveLength(2)
    expect(reloaded.getSnapshot().settings.defaultRepMin).toBe(5)
  })
})

describe('demo seed + rotation', async () => {
  const { demoData } = await import('../data/devSeed')
  const { nextRoutineDay } = await import('./rotation')
  const { getLibraryExercise } = await import('../data/library')
  it('references only library exercises and rotates days', () => {
    const d = demoData(1_700_000_000_000)
    for (const w of d.workouts) for (const e of w.exercises) expect(getLibraryExercise(e.exerciseId), e.exerciseId).toBeDefined()
    const r = d.routines[0]
    // 24 sessions → last done was day index 2 (Legs) → next is Push
    expect(nextRoutineDay(r, d.workouts)?.name).toBe('Push')
    expect(nextRoutineDay(r, [])?.name).toBe('Push')
  })
})

describe('weights for reading', () => {
  it('rounds converted pounds but keeps quarter steps', () => {
    expect(formatWeight(75, 'lb')).toBe('165.3 lb')
    expect(formatWeight(unitToKg(137.5, 'lb'), 'lb')).toBe('137.5 lb')
    expect(formatWeight(unitToKg(1.25, 'lb'), 'lb')).toBe('1.25 lb')
    expect(formatWeight(61.25, 'kg')).toBe('61.25 kg')
  })

  it('writes thousands the same way on every phone', () => {
    expect(formatWhole(12345.6)).toBe('12,346')
  })
})
