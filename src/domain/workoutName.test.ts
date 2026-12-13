import { describe, expect, it } from 'vitest'
import type { Exercise, Muscle, SetType, Workout } from './types'
import { isAutoName, suggestWorkoutNames, workoutMuscleShares } from './workoutName'

function ex(id: string, primary: Muscle[]): Exercise {
  return { id, name: id, kind: 'weight_reps', equipment: 'machine', primaryMuscles: primary, secondaryMuscles: [], perHand: false, isCustom: false }
}

const EXERCISES = [
  ex('squat', ['quadriceps']),
  ex('curl-legs', ['hamstrings']),
  ex('ohp', ['shoulders']),
  ex('rear-delt', ['shoulders']),
  ex('raise', ['abdominals']),
  ex('bench', ['chest']),
  ex('biceps', ['biceps']),
  ex('wrist', ['forearms']),
  ex('row', ['middle back']),
  ex('pulldown', ['lats']),
  ex('pushdown', ['triceps']),
]
const byId = new Map(EXERCISES.map((e) => [e.id, e]))

let n = 0
/** A finished workout: [exerciseId, done working sets] per entry. */
function workout(entries: [string, number][], extra: Partial<Workout> = {}): Workout {
  n++
  return {
    id: `w${n}`,
    name: 'Evening workout',
    startedAt: n * 1000,
    endedAt: n * 1000 + 500,
    updatedAt: n * 1000,
    exercises: entries.map(([exerciseId, sets], i) => ({
      id: `e${i}`,
      exerciseId,
      sets: Array.from({ length: sets }, (_, j) => ({ id: `s${j}`, type: 'working' as SetType, done: true })),
    })),
    ...extra,
  }
}

describe('isAutoName', () => {
  it('matches the names the app gives, not chosen ones', () => {
    for (const name of ['Evening workout', 'morning workout', 'Afternoon workout', 'Workout', '', '  ']) expect(isAutoName(name)).toBe(true)
    for (const name of ['Push', 'Leg day', 'Evening workout 2', 'Chest & Biceps']) expect(isAutoName(name)).toBe(false)
  })
})

describe('suggestWorkoutNames', () => {
  // These mirror real sessions logged as "Evening workout".
  it('legs with a little shoulders and core', () => {
    const w = workout([['squat', 6], ['curl-legs', 3], ['ohp', 2], ['raise', 2]])
    expect(suggestWorkoutNames(w, byId)).toEqual(['Legs', 'Lower body', 'Leg day'])
  })

  it('chest with biceps and forearms', () => {
    const w = workout([['bench', 12], ['biceps', 4], ['wrist', 2]])
    expect(suggestWorkoutNames(w, byId)).toEqual(['Chest & Biceps', 'Upper body', 'Chest day'])
  })

  it('back, shoulders and triceps', () => {
    const w = workout([['rear-delt', 6], ['row', 6], ['pulldown', 4], ['pushdown', 6]])
    expect(suggestWorkoutNames(w, byId)).toEqual(['Back & Shoulders', 'Upper body', 'Back, Shoulders & Triceps'])
  })

  it('legs plus a bit of everything merges biceps and triceps into arms', () => {
    const w = workout([['squat', 5], ['curl-legs', 3], ['bench', 2], ['biceps', 3], ['pushdown', 3]])
    expect(workoutMuscleShares(w, byId).map((s) => s.key)).toEqual(['legs', 'arms', 'chest'])
    expect(suggestWorkoutNames(w, byId)).toEqual(['Legs & Arms', 'Full body'])
  })

  it('names push and pull days', () => {
    expect(suggestWorkoutNames(workout([['bench', 6], ['ohp', 3], ['pushdown', 3]]), byId)).toContain('Push')
    expect(suggestWorkoutNames(workout([['row', 6], ['pulldown', 3], ['biceps', 3]]), byId)).toContain('Pull')
  })

  it('offers an earlier name for the same muscles first', () => {
    const before = workout([['bench', 10], ['biceps', 4]], { name: 'Chest A' })
    const older = workout([['bench', 9], ['biceps', 5]], { name: 'Old chest', startedAt: 0 })
    const auto = workout([['bench', 10], ['biceps', 4]])
    const w = workout([['bench', 12], ['biceps', 4], ['wrist', 2]])
    expect(suggestWorkoutNames(w, byId, [older, before, auto, w])[0]).toBe('Chest A')
  })

  it('ignores warmups, unticked sets and unknown exercises', () => {
    const w = workout([['bench', 3], ['missing', 10]])
    w.exercises[0].sets.push({ id: 'wu', type: 'warmup', done: true }, { id: 'open', type: 'working', done: false })
    expect(workoutMuscleShares(w, byId)).toEqual([{ key: 'chest', label: 'Chest', sets: 3, share: 1 }])
    expect(suggestWorkoutNames(workout([['missing', 3]]), byId)).toEqual([])
  })
})
