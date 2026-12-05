import { describe, expect, it } from 'vitest'
import type { ExerciseSession } from '../../domain/history'
import { defaultSettings } from '../../domain/defaults'
import type { Exercise, ExerciseKind, Workout, WorkoutSet } from '../../domain/types'
import { exercisePreview, previewsForDay, targetFromRoutineExercise } from './nextDay'

const NOW = new Date(2026, 11, 5, 12).getTime()

function exercise(kind: ExerciseKind, equipment: Exercise['equipment'] = 'barbell'): Exercise {
  return {
    id: `lib:${kind}`,
    name: kind,
    kind,
    equipment,
    primaryMuscles: [],
    secondaryMuscles: [],
    perHand: false,
    isCustom: false,
  }
}

function set(id: string, values: Omit<WorkoutSet, 'id' | 'type' | 'done'> & Partial<WorkoutSet>): WorkoutSet {
  return { id, type: 'working', done: true, ...values }
}

function session(date: number, sets: WorkoutSet[]): ExerciseSession {
  return {
    workoutId: `w-${date}`,
    date,
    entry: { id: `e-${date}`, exerciseId: 'x', sets },
    sets,
  }
}

const settings = defaultSettings()
const base = { unit: settings.unit, step: 2.5, now: NOW }

describe('exercisePreview', () => {
  it('shows the first-time target when there is no history', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }
    expect(exercisePreview({ re, exercise: exercise('weight_reps'), history: [], ...base })).toEqual({ next: '3 × 5–10' })
  })

  it('shows last reps and the add-reps suggestion', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }
    const history = [session(NOW - 86_400_000, [set('1', { weightKg: 62.5, reps: 7 }), set('2', { weightKg: 62.5, reps: 7 }), set('3', { weightKg: 62.5, reps: 6 })])]
    expect(exercisePreview({ re, exercise: exercise('weight_reps'), history, ...base })).toEqual({
      last: '62.5 × 7·7·6',
      next: '8·8·7',
    })
  })

  it('ignores warmup sets when picking last time and the top weight', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }
    const history = [
      session(NOW - 86_400_000, [
        set('w', { type: 'warmup', weightKg: 30, reps: 10 }),
        set('1', { weightKg: 62.5, reps: 7 }),
        set('2', { weightKg: 62.5, reps: 7 }),
        set('3', { weightKg: 62.5, reps: 6 }),
      ]),
    ]
    const preview = exercisePreview({ re, exercise: exercise('weight_reps'), history, ...base })
    expect(preview.last).toBe('62.5 × 7·7·6')
  })

  it('condenses a load increase to a delta', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }
    const history = [session(NOW - 86_400_000, [set('1', { weightKg: 60, reps: 10 }), set('2', { weightKg: 60, reps: 10 }), set('3', { weightKg: 60, reps: 10 })])]
    expect(exercisePreview({ re, exercise: exercise('weight_reps'), history, ...base })).toEqual({
      last: '60 × 10·10·10',
      next: '+2.5 kg',
    })
  })

  it('shows bodyweight and added-weight suggestions', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }
    const pullups = exercise('bodyweight_reps', 'bodyweight')
    const inRange = [session(NOW - 86_400_000, [set('1', { reps: 8 }), set('2', { reps: 8 }), set('3', { reps: 7 })])]
    expect(exercisePreview({ re, exercise: pullups, history: inRange, ...base })).toEqual({
      last: 'BW × 8·8·7',
      next: '9·9·8',
    })

    const atTop = [session(NOW - 86_400_000, [set('1', { reps: 10 }), set('2', { reps: 10 }), set('3', { reps: 10 })])]
    expect(exercisePreview({ re, exercise: pullups, history: atTop, ...base })).toEqual({
      last: 'BW × 10·10·10',
      next: '+2.5 kg',
    })
  })

  it('shows seconds for duration exercises', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 0, repMax: 0, targetSeconds: 60 }
    const history = [session(NOW - 86_400_000, [set('1', { seconds: 45 }), set('2', { seconds: 45 }), set('3', { seconds: 45 })])]
    expect(exercisePreview({ re, exercise: exercise('duration', 'bodyweight'), history, ...base })).toEqual({
      last: '45·45·45 s',
      next: '50·50·50 s',
    })
  })

  it('shows distance and time, with no suggestion', () => {
    const re = { id: 're', exerciseId: 'x', sets: 1, repMin: 0, repMax: 0 }
    const history = [session(NOW - 86_400_000, [set('1', { meters: 3000, seconds: 1080 })])]
    expect(exercisePreview({ re, exercise: exercise('distance', 'machine'), history, ...base })).toEqual({
      last: '3 km · 18:00',
    })
  })

  it('converts weights to the display unit', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }
    const history = [session(NOW - 86_400_000, [set('1', { weightKg: 60, reps: 8 }), set('2', { weightKg: 60, reps: 8 })])]
    const preview = exercisePreview({ re, exercise: exercise('weight_reps'), history, unit: 'lb', step: 5, now: NOW })
    expect(preview.last).toBe('132.28 × 8·8')
  })

  it('shows an absolute weight when last time was off the step grid', () => {
    const re = { id: 're', exerciseId: 'x', sets: 3, repMin: 5, repMax: 10 }
    const history = [session(NOW - 86_400_000, [set('1', { weightKg: 60, reps: 10 }), set('2', { weightKg: 60, reps: 10 }), set('3', { weightKg: 60, reps: 10 })])]
    // 60 kg is 132.28 lb, which is not a multiple of the 5 lb step: "+2.72 lb" would be odd.
    expect(exercisePreview({ re, exercise: exercise('weight_reps'), history, unit: 'lb', step: 5, now: NOW }).next).toBe('135 lb')
  })
})

describe('previewsForDay', () => {
  it('keys previews by routine exercise id and skips unknown exercises', () => {
    const bench = exercise('weight_reps')
    const sets = [set('1', { weightKg: 60, reps: 8 }), set('2', { weightKg: 60, reps: 8 })]
    const workout: Workout = {
      id: 'w',
      name: 'Push',
      startedAt: NOW - 86_400_000,
      endedAt: NOW - 86_400_000 + 3_600_000,
      exercises: [{ id: 'e', exerciseId: bench.id, sets }],
      updatedAt: 0,
    }
    const day = {
      id: 'd',
      name: 'Push',
      exercises: [
        { id: 're-bench', exerciseId: bench.id, sets: 3, repMin: 5, repMax: 10 },
        { id: 're-missing', exerciseId: 'lib:gone', sets: 3, repMin: 5, repMax: 10 },
      ],
    }
    const previews = previewsForDay({
      day,
      exercisesById: new Map([[bench.id, bench]]),
      workouts: [workout],
      settings,
      exerciseMeta: {},
      now: NOW,
    })
    expect(previews.get('re-bench')?.last).toBe('60 × 8·8')
    expect(previews.has('re-missing')).toBe(false)
  })
})

describe('targetFromRoutineExercise', () => {
  it('normalizes sets and keeps seconds/RPE', () => {
    expect(targetFromRoutineExercise({ id: 're', exerciseId: 'x', sets: 0, repMin: 5, repMax: 10, targetSeconds: 60, targetRpe: 8 })).toEqual({
      sets: 1,
      repMin: 5,
      repMax: 10,
      targetSeconds: 60,
      targetRpe: 8,
    })
  })
})
