import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../../domain/defaults'
import type { Routine, RoutineExercise } from '../../domain/types'
import {
  createRoutine,
  duplicateRoutine,
  exerciseCount,
  isValidStep,
  moveItem,
  needsActiveRoutine,
  newRoutineExercise,
  nextDayName,
  normalizeExercise,
  prescriptionLabel,
  routineFromTemplate,
  routineReducer,
  sanitizeRoutine,
  TEMPLATES,
  validatePrescription,
  withStepOverride,
  type RoutineAction,
} from './routineModel'

const settings = defaultSettings()

function rx(id: string, extra: Partial<RoutineExercise> = {}): RoutineExercise {
  return { id, exerciseId: `lib:${id}`, sets: 3, repMin: 5, repMax: 10, ...extra }
}

function sample(): Routine {
  return {
    id: 'r1',
    name: 'PPL',
    createdAt: 1,
    updatedAt: 1,
    days: [
      { id: 'd1', name: 'Push', exercises: [rx('a'), rx('b'), rx('c')] },
      { id: 'd2', name: 'Pull', exercises: [] },
      { id: 'd3', name: 'Legs', exercises: [rx('d')] },
    ],
  }
}

const reduce = (state: Routine, ...actions: RoutineAction[]) => actions.reduce(routineReducer, state)
const ids = <T extends { id: string }>(list: T[]) => list.map((x) => x.id)

describe('moveItem', () => {
  it('moves and clamps', () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3])
    expect(moveItem([1, 2, 3], 2, -2)).toEqual([3, 1, 2])
    expect(moveItem([1, 2, 3], 2, 5)).toEqual([1, 2, 3])
  })
  it('returns the same array when nothing moves', () => {
    const list = [1, 2, 3]
    expect(moveItem(list, 0, -1)).toBe(list)
    expect(moveItem(list, -1, 1)).toBe(list)
  })
})

describe('routineReducer', () => {
  it('renames the routine and days', () => {
    const s = reduce(sample(), { type: 'rename', name: 'Push Pull Legs' }, { type: 'renameDay', dayId: 'd2', name: 'Back' })
    expect(s.name).toBe('Push Pull Legs')
    expect(s.days[1].name).toBe('Back')
  })

  it('adds, removes and reorders days', () => {
    let s = reduce(sample(), { type: 'addDay', day: { id: 'd4', name: 'Arms', exercises: [] } })
    expect(ids(s.days)).toEqual(['d1', 'd2', 'd3', 'd4'])
    s = reduce(s, { type: 'moveDay', dayId: 'd4', delta: -1 }, { type: 'moveDay', dayId: 'd1', delta: 1 })
    expect(ids(s.days)).toEqual(['d2', 'd1', 'd4', 'd3'])
    s = reduce(s, { type: 'removeDay', dayId: 'd1' })
    expect(ids(s.days)).toEqual(['d2', 'd4', 'd3'])
  })

  it('adds, removes and reorders exercises within a day', () => {
    const start = sample()
    let s = reduce(start, { type: 'addExercise', dayId: 'd2', exercise: rx('e') })
    expect(ids(s.days[1].exercises)).toEqual(['e'])
    s = reduce(s, { type: 'moveExercise', dayId: 'd1', rowId: 'c', delta: -2 })
    expect(ids(s.days[0].exercises)).toEqual(['c', 'a', 'b'])
    s = reduce(s, { type: 'removeExercise', dayId: 'd1', rowId: 'a' })
    expect(ids(s.days[0].exercises)).toEqual(['c', 'b'])
    // Other days untouched (same object).
    expect(s.days[2]).toBe(start.days[2])
  })

  it('keeps identity for no-op actions (no spurious autosave)', () => {
    const s = sample()
    expect(routineReducer(s, { type: 'rename', name: 'PPL' })).toBe(s)
    expect(routineReducer(s, { type: 'moveDay', dayId: 'd1', delta: -1 })).toBe(s)
    expect(routineReducer(s, { type: 'removeDay', dayId: 'nope' })).toBe(s)
    expect(routineReducer(s, { type: 'removeExercise', dayId: 'd1', rowId: 'nope' })).toBe(s)
    expect(routineReducer(s, { type: 'updateExercise', dayId: 'd1', rowId: 'a', patch: { sets: 3 } })).toBe(s)
  })

  it('updates an exercise and enforces sets ≥ 1, repMin ≤ repMax', () => {
    let s = reduce(sample(), { type: 'updateExercise', dayId: 'd1', rowId: 'b', patch: { sets: 5, repMin: 8, repMax: 12, targetRpe: 8 } })
    expect(s.days[0].exercises[1]).toMatchObject({ sets: 5, repMin: 8, repMax: 12, targetRpe: 8 })
    s = reduce(s, { type: 'updateExercise', dayId: 'd1', rowId: 'b', patch: { sets: 0, repMin: 15 } })
    expect(s.days[0].exercises[1]).toMatchObject({ sets: 1, repMin: 15, repMax: 15 })
  })

  it('clears optional fields by deleting the key (Firestore-safe)', () => {
    let s = reduce(sample(), { type: 'updateExercise', dayId: 'd1', rowId: 'a', patch: { targetRpe: 9, notes: 'pause' } })
    s = reduce(s, { type: 'updateExercise', dayId: 'd1', rowId: 'a', patch: { targetRpe: undefined, notes: undefined } })
    const row = s.days[0].exercises[0]
    expect('targetRpe' in row).toBe(false)
    expect('notes' in row).toBe(false)
  })
})

describe('normalizeExercise', () => {
  it('clamps and rounds', () => {
    expect(normalizeExercise(rx('a', { sets: 99, repMin: 3.4, repMax: 2, targetRpe: 8.3 }))).toMatchObject({
      sets: 20,
      repMin: 3,
      repMax: 3,
      targetRpe: 8.5,
    })
    expect(normalizeExercise(rx('a', { sets: Number.NaN }))).toMatchObject({ sets: 1 })
  })
})

describe('validatePrescription', () => {
  it('accepts the defaults', () => {
    expect(validatePrescription({ sets: 3, repMin: 5, repMax: 10 }, 'weight_reps')).toEqual({})
  })
  it('flags min > max, empty and fractional reps', () => {
    expect(validatePrescription({ sets: 3, repMin: 12, repMax: 10 }, 'weight_reps').reps).toMatch(/≤/)
    expect(validatePrescription({ sets: 3, repMin: undefined, repMax: 10 }, 'bodyweight_reps').reps).toBeDefined()
    expect(validatePrescription({ sets: 3, repMin: 5.5, repMax: 10 }, 'weight_reps').reps).toBeDefined()
  })
  it('flags sets < 1', () => {
    expect(validatePrescription({ sets: 0, repMin: 5, repMax: 10 }, 'weight_reps').sets).toBeDefined()
  })
  it('ignores reps for duration/distance but requires target seconds for duration', () => {
    expect(validatePrescription({ sets: 3, repMin: 0, repMax: 0, targetSeconds: 60 }, 'duration')).toEqual({})
    expect(validatePrescription({ sets: 3, repMin: 0, repMax: 0 }, 'duration').targetSeconds).toBeDefined()
    expect(validatePrescription({ sets: 1, repMin: 0, repMax: 0 }, 'distance')).toEqual({})
  })
  it('checks RPE range and half steps', () => {
    expect(validatePrescription({ sets: 3, repMin: 5, repMax: 10, targetRpe: 8.5 }, 'weight_reps')).toEqual({})
    expect(validatePrescription({ sets: 3, repMin: 5, repMax: 10, targetRpe: 11 }, 'weight_reps').targetRpe).toBeDefined()
    expect(validatePrescription({ sets: 3, repMin: 5, repMax: 10, targetRpe: 8.3 }, 'weight_reps').targetRpe).toBeDefined()
  })
})

describe('constructors', () => {
  it('uses settings defaults per exercise kind', () => {
    expect(newRoutineExercise({ id: 'lib:x', kind: 'weight_reps' }, settings)).toMatchObject({ exerciseId: 'lib:x', sets: 3, repMin: 5, repMax: 10 })
    expect(newRoutineExercise({ id: 'lib:x', kind: 'duration' }, settings)).toMatchObject({ sets: 3, targetSeconds: 60 })
    expect(newRoutineExercise({ id: 'lib:x', kind: 'distance' }, settings)).toMatchObject({ sets: 1, repMin: 0, repMax: 0 })
    expect(newRoutineExercise({ id: 'lib:x' }, { ...settings, defaultSets: 4, defaultRepMin: 6, defaultRepMax: 8 })).toMatchObject({
      sets: 4,
      repMin: 6,
      repMax: 8,
    })
  })

  it('creates routines from templates with named empty days', () => {
    const ppl = routineFromTemplate(TEMPLATES[0])
    expect(ppl.name).toBe('Push Pull Legs')
    expect(ppl.days.map((d) => d.name)).toEqual(['Push', 'Pull', 'Legs'])
    expect(ppl.days.every((d) => d.exercises.length === 0)).toBe(true)
    expect(new Set(ppl.days.map((d) => d.id)).size).toBe(3)
    expect(routineFromTemplate(TEMPLATES[0], '  My PPL ').name).toBe('My PPL')
  })

  it('duplicates with fresh ids and no archived flag', () => {
    const src = { ...sample(), archived: true }
    const copy = duplicateRoutine(src, 5)
    expect(copy.name).toBe('PPL (copy)')
    expect('archived' in copy).toBe(false)
    expect(copy.id).not.toBe(src.id)
    expect(copy.days.map((d) => d.name)).toEqual(['Push', 'Pull', 'Legs'])
    expect(copy.days[0].id).not.toBe('d1')
    expect(copy.days[0].exercises[0].id).not.toBe('a')
    expect(copy.days[0].exercises[0].exerciseId).toBe('lib:a')
    expect(copy.createdAt).toBe(5)
    expect(exerciseCount(copy)).toBe(4)
  })

  it('names new days with the first free number', () => {
    expect(nextDayName(createRoutine('x', ['Day 1']))).toBe('Day 2')
    expect(nextDayName(createRoutine('x', ['A', 'Day 3']))).toBe('Day 4')
  })
})

describe('sanitizeRoutine', () => {
  it('trims names and fills blanks', () => {
    const s = sanitizeRoutine({ ...sample(), name: '  ', days: [{ id: 'd', name: ' ', exercises: [] }, { id: 'e', name: ' Pull ', exercises: [] }] })
    expect(s.name).toBe('Untitled routine')
    expect(s.days.map((d) => d.name)).toEqual(['Day 1', 'Pull'])
  })
})

describe('prescriptionLabel', () => {
  it('formats per kind', () => {
    expect(prescriptionLabel(rx('a'), 'weight_reps')).toBe('3 × 5–10')
    expect(prescriptionLabel(rx('a', { repMin: 8, repMax: 8, targetRpe: 8 }), 'weight_reps')).toBe('3 × 8 @ RPE 8')
    expect(prescriptionLabel(rx('a', { targetSeconds: 45 }), 'duration')).toBe('3 × 45 s')
    expect(prescriptionLabel(rx('a', { sets: 1 }), 'distance')).toBe('1 set')
  })
})

describe('weight step override', () => {
  it('sets and clears the current unit only', () => {
    const m1 = withStepOverride(undefined, 'lib:x', 'kg', 1, 10)
    expect(m1).toEqual({ exerciseId: 'lib:x', step: { kg: 1 }, updatedAt: 10 })
    const m2 = withStepOverride({ ...m1, notes: 'n' }, 'lib:x', 'lb', 2.5, 11)
    expect(m2).toEqual({ exerciseId: 'lib:x', notes: 'n', step: { kg: 1, lb: 2.5 }, updatedAt: 11 })
    const m3 = withStepOverride(m2, 'lib:x', 'kg', undefined, 12)
    expect(m3.step).toEqual({ lb: 2.5 })
    const m4 = withStepOverride(m3, 'lib:x', 'lb', undefined, 13)
    expect('step' in m4).toBe(false)
    expect(m4.notes).toBe('n')
  })
  it('validates step values', () => {
    expect(isValidStep(undefined)).toBe(true)
    expect(isValidStep(1.25)).toBe(true)
    expect(isValidStep(0)).toBe(false)
    expect(isValidStep(-2)).toBe(false)
    expect(isValidStep(0.125)).toBe(false)
  })
})

describe('needsActiveRoutine', () => {
  it('is true with no active, a dangling id, or an archived active routine', () => {
    const r = sample()
    expect(needsActiveRoutine(settings, [r])).toBe(true)
    expect(needsActiveRoutine({ ...settings, activeRoutineId: 'gone' }, [r])).toBe(true)
    expect(needsActiveRoutine({ ...settings, activeRoutineId: 'r1' }, [{ ...r, archived: true }])).toBe(true)
    expect(needsActiveRoutine({ ...settings, activeRoutineId: 'r1' }, [r])).toBe(false)
  })
})
