import { describe, expect, it } from 'vitest'
import { demoData } from '../data/devSeed'
import { createLocalStore } from '../data/localStore'
import { defaultSettings } from './defaults'
import { buildExport, csvField, exportFileName, ImportError, parseImport, summarizeExport, toCsv } from './exportImport'
import type { Exercise, Workout } from './types'
import { unitToKg } from './units'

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

const emptyExport = () => buildExport(
  { settings: defaultSettings(), routines: [], workouts: [], customExercises: [], exerciseMeta: {} },
  1,
)

describe('export → wipe → import round trip', () => {
  it('restores identical data', async () => {
    const store = createLocalStore(memStorage())
    const seed = demoData(1_700_000_000_000)
    seed.customExercises = [
      {
        id: 'custom:abc',
        name: 'Landmine "press", 1-arm',
        kind: 'weight_reps',
        equipment: 'barbell',
        primaryMuscles: ['shoulders'],
        secondaryMuscles: [],
        perHand: false,
        isCustom: true,
        createdAt: 5,
        updatedAt: 6,
      },
    ]
    seed.exerciseMeta = [{ exerciseId: 'lib:Barbell_Squat', step: { kg: 5 }, notes: 'Belt on, top sets', updatedAt: 7 }]
    seed.settings = { ...seed.settings, unit: 'lb', bodyweightKg: 82.5 }
    await store.replaceAll(seed)
    store.saveExerciseMeta({ exerciseId: 'lib:Bench_Press', notes: 'Pause first rep', updatedAt: 0 })

    const before = buildExport(store.getSnapshot(), 123)
    const file = JSON.stringify(before, null, 2)

    await store.replaceAll(parseImport(JSON.stringify(emptyExport())))
    expect(store.getSnapshot().workouts).toEqual([])
    expect(store.getSnapshot().routines).toEqual([])
    expect(store.getSnapshot().exerciseMeta).toEqual({})

    await store.replaceAll(parseImport(file))
    const after = buildExport(store.getSnapshot(), 123)
    expect(after).toEqual(before)
    expect(after.workouts.length).toBeGreaterThan(10)
  })

  it('summarizes counts', () => {
    const d = demoData(1_700_000_000_000)
    const s = summarizeExport(d)
    expect(s.workouts).toBe(d.workouts.length)
    expect(s.routines).toBe(1)
    expect(s.sets).toBeGreaterThan(s.workouts)
    expect(s.firstWorkoutAt).toBeLessThan(s.lastWorkoutAt!)
    expect(summarizeExport(emptyExport()).firstWorkoutAt).toBeUndefined()
  })
})

describe('parseImport', () => {
  const err = (text: string) => {
    try {
      parseImport(text)
    } catch (e) {
      expect(e).toBeInstanceOf(ImportError)
      return (e as Error).message
    }
    throw new Error('expected parseImport to throw')
  }

  it('rejects non-exports with readable errors', () => {
    expect(err('not json')).toMatch(/not valid JSON/)
    expect(err('[]')).toMatch(/not a Lift Tracker export/)
    expect(err('{"foo":1}')).toMatch(/not a Lift Tracker export/)
    expect(err('{"version":2}')).toMatch(/Unsupported export version 2/)
    expect(err('{"version":1,"workouts":{}}')).toMatch(/^workouts: expected a list/)
    expect(err('{"workouts":[{"id":"w","startedAt":1,"exercises":[{"id":"e"}]}]}')).toBe(
      'workouts[0].exercises[0]: missing "exerciseId"',
    )
    expect(err('{"workouts":[{"id":"w"}]}')).toBe('workouts[0]: missing "startedAt"')
    expect(err('{"workouts":[{"id":"w","startedAt":1,"exercises":[{"id":"e","exerciseId":"x","sets":[{"id":"s","reps":"5"}]}]}]}')).toBe(
      'workouts[0].exercises[0].sets[0]: "reps" must be a number',
    )
    expect(err('{"workouts":[{"id":"w","startedAt":1},{"id":"w","startedAt":2}]}')).toBe('Duplicate workout id "w"')
    expect(err('{"settings":{"unit":"stone"}}')).toBe('settings: "unit" must be one of kg, lb')
  })

  it('tolerates missing optional fields and collections', () => {
    const d = parseImport(
      JSON.stringify({
        settings: { unit: 'lb', steps: { lb: { dumbbell: 2.5 } } },
        workouts: [{ id: 'w', startedAt: 10, notes: null, exercises: [{ id: 'e', exerciseId: 'lib:X', sets: [{ id: 's', weightKg: 20, reps: 8, done: true }] }] }],
        routines: [{ id: 'r', days: [{ id: 'd', exercises: [{ id: 're', exerciseId: 'lib:X' }] }] }],
        exerciseMeta: { 'lib:X': { exerciseId: 'lib:X', notes: 'n' } },
      }),
    )
    expect(d.version).toBe(1)
    expect(d.settings.unit).toBe('lb')
    expect(d.settings.defaultRepMax).toBe(10)
    expect(d.settings.steps.lb.dumbbell).toBe(2.5)
    expect(d.settings.steps.lb.barbell).toBe(5)
    expect(d.settings.steps.kg.barbell).toBe(2.5)
    expect(d.workouts[0]).toEqual({
      id: 'w',
      name: '',
      startedAt: 10,
      updatedAt: 10,
      exercises: [{ id: 'e', exerciseId: 'lib:X', sets: [{ id: 's', type: 'working', weightKg: 20, reps: 8, done: true }] }],
    })
    expect(d.routines[0]).toMatchObject({ id: 'r', name: '', createdAt: 0, days: [{ id: 'd', name: '', exercises: [{ sets: 3, repMin: 5, repMax: 10 }] }] })
    expect(d.customExercises).toEqual([])
    expect(d.exerciseMeta).toEqual([{ exerciseId: 'lib:X', notes: 'n', updatedAt: 0 }])
  })

  it('keeps unknown fields from newer versions', () => {
    const d = parseImport(JSON.stringify({ version: 1, workouts: [{ id: 'w', startedAt: 1, exercises: [], mood: 'great' }] }))
    expect((d.workouts[0] as Workout & { mood?: string }).mood).toBe('great')
  })
})

describe('toCsv', () => {
  const ex = (p: Partial<Exercise>): Exercise => ({
    id: 'lib:X',
    name: 'X',
    kind: 'weight_reps',
    equipment: 'barbell',
    primaryMuscles: [],
    secondaryMuscles: [],
    perHand: false,
    isCustom: false,
    ...p,
  })
  const byId = new Map<string, Exercise>([
    ['lib:Bench', ex({ id: 'lib:Bench', name: 'Bench Press' })],
    ['lib:DB', ex({ id: 'lib:DB', name: 'Dumbbell Curl', equipment: 'dumbbell', perHand: true })],
    ['lib:Run', ex({ id: 'lib:Run', name: 'Run', kind: 'distance', equipment: 'other' })],
  ])
  const t1 = new Date(2026, 0, 5, 18, 30).getTime()
  const t0 = new Date(2026, 0, 3, 7, 5).getTime()
  const workouts: Workout[] = [
    {
      id: 'w2',
      name: 'Push, heavy',
      startedAt: t1,
      endedAt: t1 + 1,
      updatedAt: t1,
      notes: 'Felt "strong"\nslept 8h',
      exercises: [
        {
          id: 'e1',
          exerciseId: 'lib:Bench',
          notes: 'Elbows in, pause',
          sets: [
            { id: 'a', type: 'warmup', weightKg: 40, reps: 8, done: true },
            { id: 'b', type: 'working', weightKg: 60, reps: 10, rpe: 8, done: true },
            { id: 'c', type: 'working', weightKg: 60, reps: 9, done: false },
          ],
        },
        { id: 'e2', exerciseId: 'lib:DB', sets: [{ id: 'd', type: 'working', weightKg: 12, reps: 12, done: true }] },
      ],
    },
    {
      id: 'w1',
      name: 'Cardio',
      startedAt: t0,
      endedAt: t0 + 1,
      updatedAt: t0,
      exercises: [
        { id: 'e3', exerciseId: 'lib:Run', sets: [{ id: 'e', type: 'working', meters: 5000, seconds: 1500, done: true }] },
        { id: 'e4', exerciseId: 'lib:Gone', sets: [{ id: 'f', type: 'failure', reps: 3, done: true }] },
      ],
    },
  ]

  it('writes one row per done set, oldest first, with proper quoting (kg)', () => {
    expect(toCsv(workouts, byId, 'kg').split('\r\n')).toEqual([
      'Date,Workout,Exercise,Set,Type,Weight (kg),Per hand,Reps,RPE,Seconds,Distance (km),Notes,Workout notes',
      '2026-01-03 07:05,Cardio,Run,1,working,,,,,1500,5,,',
      '2026-01-03 07:05,Cardio,lib:Gone,1,failure,,,3,,,,,',
      '2026-01-05 18:30,"Push, heavy",Bench Press,1,warmup,40,,8,,,,"Elbows in, pause","Felt ""strong""\nslept 8h"',
      '2026-01-05 18:30,"Push, heavy",Bench Press,2,working,60,,10,8,,,"Elbows in, pause","Felt ""strong""\nslept 8h"',
      '2026-01-05 18:30,"Push, heavy",Dumbbell Curl,1,working,12,yes,12,,,,,"Felt ""strong""\nslept 8h"',
      '',
    ])
  })

  it('converts to lb / miles', () => {
    const w: Workout[] = [
      {
        id: 'w',
        name: 'W',
        startedAt: t0,
        updatedAt: t0,
        exercises: [
          { id: 'e', exerciseId: 'lib:Bench', sets: [{ id: 's', type: 'working', weightKg: unitToKg(135, 'lb'), reps: 5, done: true }] },
          { id: 'r', exerciseId: 'lib:Run', sets: [{ id: 't', type: 'working', meters: 1609.344, done: true }] },
        ],
      },
    ]
    const lines = toCsv(w, byId, 'lb').split('\r\n')
    expect(lines[0]).toContain('Weight (lb)')
    expect(lines[0]).toContain('Distance (mi)')
    expect(lines[1]).toBe('2026-01-03 07:05,W,Bench Press,1,working,135,,5,,,,,')
    expect(lines[2]).toBe('2026-01-03 07:05,W,Run,1,working,,,,,,1,,')
  })

  it('quotes fields only when needed', () => {
    expect(csvField('plain')).toBe('plain')
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('line\r\nbreak')).toBe('"line\r\nbreak"')
    expect(csvField(' padded')).toBe('" padded"')
    expect(csvField(-2.5)).toBe('-2.5')
    expect(csvField(undefined)).toBe('')
  })

  it('names files by date', () => {
    expect(exportFileName('csv', new Date(2026, 11, 5, 9).getTime())).toBe('lift-tracker-2026-12-05.csv')
  })
})
