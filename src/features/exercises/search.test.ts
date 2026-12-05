import { describe, expect, it } from 'vitest'
import { LIBRARY } from '../../data/library'
import type { Exercise, Workout } from '../../domain/types'
import { buildSearchIndex, EMPTY_FILTER, normalize, searchExercises, type ExerciseFilter } from './search'
import { exerciseUsage, recentExerciseIds, withoutExercise } from './usage'

const index = buildSearchIndex(LIBRARY)
const search = (query: string, f: Partial<ExerciseFilter> = {}) => searchExercises(index, { ...EMPTY_FILTER, query, ...f })
const names = (query: string, n = 5, f: Partial<ExerciseFilter> = {}) => search(query, f).slice(0, n).map((e) => e.name)

describe('normalize', () => {
  it('ignores case, accents and punctuation', () => {
    expect(normalize("  Farmer's Walk (Dumbbell)")).toBe('farmers walk dumbbell')
    expect(normalize('Pull-Up')).toBe('pull up')
    expect(normalize('Crème')).toBe('creme')
  })
})

describe('searchExercises', () => {
  it('finds shorthands', () => {
    expect(names('rdl', 2)).toEqual(['Romanian Deadlift (Barbell)', 'Romanian Deadlift (Dumbbell)'])
    expect(names('ohp', 1)).toEqual(['Overhead Press (Barbell)'])
    expect(names('bench', 1)).toEqual(['Bench Press (Barbell)'])
    expect(names('dl', 1)).toEqual(['Deadlift (Barbell)'])
    expect(names('squat', 1)).toEqual(['Squat (Barbell)'])
    expect(names('skullcrusher', 3)).toContain('Lying Triceps Press (EZ Bar)')
    expect(names('pulldown', 1)).toEqual(['Lat Pulldown (Cable)'])
  })

  it('is punctuation- and spacing-insensitive', () => {
    for (const q of ['pull up', 'pullup', 'Pull-Up', 'PULL-UPS']) expect(names(q, 1), q).toEqual(['Pull-Up'])
    expect(names('pushup', 1)).toEqual(['Push-Up'])
  })

  it('matches multi-word queries in any order, with shorthand equipment', () => {
    expect(names('incline db press', 1)).toEqual(['Incline Bench Press (Dumbbell)'])
    expect(names('press incline dumbbell', 1)).toEqual(['Incline Bench Press (Dumbbell)'])
    expect(names('curls', 3)).toEqual(expect.arrayContaining(['Biceps Curl (Barbell)']))
  })

  it('only matches at word starts', () => {
    expect(search('row').some((e) => e.name.startsWith('Narrow'))).toBe(false)
  })

  it('combines search with filters', () => {
    const dumbbellPress = search('press', { equipment: ['dumbbell'] })
    expect(dumbbellPress.length).toBeGreaterThan(3)
    expect(dumbbellPress.every((e) => e.equipment === 'dumbbell')).toBe(true)

    const chestCable = search('', { muscles: ['chest'], equipment: ['cable'] })
    expect(chestCable.length).toBeGreaterThan(0)
    expect(chestCable.every((e) => e.equipment === 'cable' && e.primaryMuscles.includes('chest'))).toBe(true)

    const custom: Exercise = {
      id: 'custom:1', name: 'Zercher Carry', kind: 'duration', equipment: 'barbell', primaryMuscles: ['abdominals'],
      secondaryMuscles: [], perHand: false, isCustom: true,
    }
    const withCustom = buildSearchIndex([...LIBRARY, custom])
    expect(searchExercises(withCustom, { ...EMPTY_FILTER, customOnly: true })).toEqual([custom])
    expect(searchExercises(withCustom, { ...EMPTY_FILTER, query: 'zercher' })[0]).toBe(custom)
  })

  it('keeps input order without a query and returns nothing for gibberish', () => {
    expect(search('').length).toBe(LIBRARY.length)
    expect(search('qqqzzz')).toEqual([])
  })
})

describe('usage helpers', () => {
  const workout = (id: string, startedAt: number, ids: string[]): Workout => ({
    id, name: id, startedAt, endedAt: startedAt + 1, updatedAt: startedAt,
    exercises: ids.map((exerciseId, i) => ({ id: `${id}${i}`, exerciseId, sets: [] })),
  })
  const workouts = [workout('a', 1, ['x', 'y']), workout('b', 3, ['z', 'x']), workout('c', 2, ['w'])]

  it('lists recent exercises newest first without duplicates', () => {
    expect(recentExerciseIds(workouts)).toEqual(['z', 'x', 'w', 'y'])
    expect(recentExerciseIds(workouts, 2)).toEqual(['z', 'x'])
  })

  it('counts usage and strips an exercise from a routine', () => {
    const routine = {
      id: 'r', name: 'R', createdAt: 0, updatedAt: 0,
      days: [{ id: 'd', name: 'D', exercises: [{ id: '1', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }, { id: '2', exerciseId: 'y', sets: 3, repMin: 5, repMax: 10 }] }],
    }
    expect(exerciseUsage('x', [routine], workouts)).toEqual({ routines: [routine], workouts: 2 })
    expect(exerciseUsage('q', [routine], workouts)).toEqual({ routines: [], workouts: 0 })
    expect(withoutExercise(routine, 'x').days[0].exercises.map((e) => e.exerciseId)).toEqual(['y'])
  })
})
