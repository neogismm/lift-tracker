import { describe, expect, it, vi } from 'vitest'
import type { Routine, Workout } from '../../domain/types'
import { getRest, setRest } from '../workout/restStore'
import { beginWorkout, emptyWorkout, emptyWorkoutName, workoutFromPast, workoutFromRoutineDay } from './startWorkout'

const routine: Routine = {
  id: 'r1',
  name: 'PPL',
  createdAt: 0,
  updatedAt: 0,
  days: [
    {
      id: 'd1',
      name: 'Push',
      exercises: [
        { id: 're1', exerciseId: 'lib:Bench', sets: 3, repMin: 5, repMax: 10, targetRpe: 8, notes: 'Pause first rep' },
        { id: 're2', exerciseId: 'lib:Plank', sets: 2, repMin: 0, repMax: 0, targetSeconds: 60 },
        { id: 're3', exerciseId: 'lib:Run', sets: 1, repMin: 0, repMax: 0 },
      ],
    },
    { id: 'd2', name: '  ', exercises: [] },
  ],
}

describe('workoutFromRoutineDay', () => {
  const now = 1_700_000_000_000
  const w = workoutFromRoutineDay(routine, routine.days[0], now)

  it('names the workout after the day and links it to the routine', () => {
    expect(w.name).toBe('Push')
    expect(w.routineId).toBe('r1')
    expect(w.routineDayId).toBe('d1')
    expect(w.startedAt).toBe(now)
    expect(w.updatedAt).toBe(now)
    expect(w.endedAt).toBeUndefined()
    expect(w.id).toBeTruthy()
  })

  it('creates one entry per routine exercise with a target snapshot', () => {
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['lib:Bench', 'lib:Plank', 'lib:Run'])
    expect(w.exercises.map((e) => e.routineExerciseId)).toEqual(['re1', 're2', 're3'])
    expect(w.exercises[0].target).toEqual({ sets: 3, repMin: 5, repMax: 10, targetRpe: 8 })
    expect(w.exercises[1].target).toEqual({ sets: 2, repMin: 0, repMax: 0, targetSeconds: 60 })
    expect(w.exercises[0].notes).toBe('Pause first rep')
    expect('notes' in w.exercises[1]).toBe(false)
  })

  it('omits undefined keys (Firestore-safe)', () => {
    const hasUndefined = (v: unknown): boolean =>
      v !== null && typeof v === 'object' && Object.values(v).some((x) => x === undefined || hasUndefined(x))
    expect(hasUndefined(w)).toBe(false)
  })

  it('adds N empty, not-done working sets', () => {
    expect(w.exercises.map((e) => e.sets.length)).toEqual([3, 2, 1])
    for (const s of w.exercises.flatMap((e) => e.sets)) {
      expect(s).toEqual({ id: expect.any(String), type: 'working', done: false })
    }
    const ids = w.exercises.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('snapshots the target so later routine edits do not leak in', () => {
    const r = structuredClone(routine)
    const w2 = workoutFromRoutineDay(r, r.days[0], now)
    r.days[0].exercises[0].repMax = 12
    expect(w2.exercises[0].target?.repMax).toBe(10)
  })

  it('always gives at least one set', () => {
    const r = structuredClone(routine)
    r.days[0].exercises[0].sets = 0
    expect(workoutFromRoutineDay(r, r.days[0], now).exercises[0].sets).toHaveLength(1)
  })

  it('falls back to the routine name for an unnamed day', () => {
    const w2 = workoutFromRoutineDay(routine, routine.days[1], now)
    expect(w2.name).toBe('PPL')
    expect(w2.exercises).toEqual([])
  })

  it('gives each started workout a fresh id', () => {
    expect(workoutFromRoutineDay(routine, routine.days[0], now).id).not.toBe(w.id)
  })
})

describe('emptyWorkout', () => {
  it('is an in-progress workout with no exercises', () => {
    const now = new Date(2026, 11, 5, 18, 30).getTime()
    const w = emptyWorkout(now)
    expect(w.name).toBe('Evening workout')
    expect(w.exercises).toEqual([])
    expect(w.startedAt).toBe(now)
    expect(w.endedAt).toBeUndefined()
    expect(w.routineId).toBeUndefined()
  })

  it('names by time of day', () => {
    expect(emptyWorkoutName(new Date(2026, 0, 1, 7).getTime())).toBe('Morning workout')
    expect(emptyWorkoutName(new Date(2026, 0, 1, 13).getTime())).toBe('Afternoon workout')
    expect(emptyWorkoutName(new Date(2026, 0, 1, 2).getTime())).toBe('Evening workout')
  })
})

describe('beginWorkout', () => {
  it('saves then navigates to the workout', () => {
    const calls: string[] = []
    const store = { saveWorkout: vi.fn(() => calls.push('save')), deleteWorkout: vi.fn() }
    const navigate = vi.fn(() => calls.push('nav'))
    const w = emptyWorkout(0)
    beginWorkout(store, w, navigate)
    expect(store.saveWorkout).toHaveBeenCalledWith(w)
    expect(store.deleteWorkout).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith(`/workout/${encodeURIComponent(w.id)}`)
    expect(calls).toEqual(['save', 'nav'])
  })

  it('discards the replaced in-progress workout first', () => {
    const store = { saveWorkout: vi.fn(), deleteWorkout: vi.fn() }
    beginWorkout(store, emptyWorkout(0), vi.fn(), 'old')
    expect(store.deleteWorkout).toHaveBeenCalledWith('old')
  })

  it('ends the rest of the replaced workout', () => {
    setRest('old', { endsAt: Date.now() + 60_000, totalSeconds: 60 })
    beginWorkout({ saveWorkout: vi.fn(), deleteWorkout: vi.fn() }, emptyWorkout(0), vi.fn(), 'old')
    expect(getRest('old')).toBeNull()
  })
})

describe('workoutFromPast', () => {
  const now = new Date(2026, 11, 9, 18, 0).getTime()
  const past: Workout = {
    id: 'old',
    name: 'Push',
    routineId: 'r1',
    routineDayId: 'd1',
    startedAt: 1,
    endedAt: 2,
    updatedAt: 2,
    notes: 'Tired',
    exercises: [
      {
        id: 'e1',
        exerciseId: 'lib:Bench',
        routineExerciseId: 're1',
        target: { sets: 3, repMin: 5, repMax: 10 },
        notes: 'Left shoulder',
        sets: [
          { id: 's1', type: 'warmup', done: true, weightKg: 40, reps: 8 },
          { id: 's2', type: 'working', done: true, weightKg: 60, reps: 8, rpe: 8, completedAt: 1 },
        ],
      },
    ],
  }

  it('repeats exercises, targets and set types with empty sets', () => {
    const w = workoutFromPast(past, [routine], now)
    expect(w).toMatchObject({ name: 'Push', routineId: 'r1', routineDayId: 'd1', startedAt: now })
    expect(w.id).not.toBe('old')
    expect('endedAt' in w || 'notes' in w).toBe(false)
    expect(w.exercises).toEqual([
      {
        id: expect.any(String),
        exerciseId: 'lib:Bench',
        routineExerciseId: 're1',
        target: { sets: 3, repMin: 5, repMax: 10 },
        sets: [
          { id: expect.any(String), type: 'warmup', done: false },
          { id: expect.any(String), type: 'working', done: false },
        ],
      },
    ])
  })

  it('drops the routine link when that day is gone, and renames an automatic name', () => {
    const w = workoutFromPast({ ...past, name: 'Morning workout' }, [], now)
    expect(w.name).toBe('Evening workout')
    expect('routineId' in w || 'routineDayId' in w || 'routineExerciseId' in w.exercises[0]).toBe(false)
  })
})
