import { describe, expect, it } from 'vitest'
import type { Exercise, Workout } from '../../domain/types'
import { buildShareCardData } from './cardData'

function exercise(id: string, extra: Partial<Exercise> = {}): Exercise {
  return {
    id,
    name: id.replace('lib:', ''),
    kind: 'weight_reps',
    equipment: 'barbell',
    primaryMuscles: [],
    secondaryMuscles: [],
    perHand: false,
    isCustom: false,
    ...extra,
  }
}

const bench = exercise('lib:bench', { name: 'Bench Press' })
const dumbbell = exercise('lib:curl', { name: 'Hammer Curl', equipment: 'dumbbell', perHand: true })
const unknown = exercise('lib:ghost', { name: 'Ghost' })

const startedAt = new Date(2026, 11, 5, 12).getTime()
const workout: Workout = {
  id: 'w1',
  name: ' Push day ',
  startedAt,
  endedAt: startedAt + 65 * 60_000,
  updatedAt: startedAt,
  exercises: [
    {
      id: 'e1',
      exerciseId: 'lib:bench',
      sets: [
        { id: 's1', type: 'warmup', done: true, weightKg: 40, reps: 8 },
        { id: 's2', type: 'working', done: true, weightKg: 60, reps: 8 },
        { id: 's3', type: 'working', done: true, weightKg: 60, reps: 8 },
        { id: 's4', type: 'working', done: true, weightKg: 60, reps: 7 },
      ],
    },
    {
      id: 'e2',
      exerciseId: 'lib:curl',
      sets: [{ id: 's5', type: 'working', done: true, weightKg: 12, reps: 10 }],
    },
    { id: 'e3', exerciseId: 'lib:missing', sets: [{ id: 's6', type: 'working', done: true, reps: 5 }] },
    { id: 'e4', exerciseId: 'lib:bench', sets: [{ id: 's7', type: 'warmup', done: true, weightKg: 40, reps: 8 }] },
  ],
}

const exercisesById = new Map([
  [bench.id, bench],
  [dumbbell.id, dumbbell],
  [unknown.id, unknown],
])

describe('buildShareCardData', () => {
  const data = buildShareCardData({
    workout,
    unit: 'kg',
    exercisesById,
    prs: [
      { exerciseId: 'lib:bench', kind: 'weight', value: 60, workoutId: 'w1', date: startedAt },
      { exerciseId: 'lib:bench', kind: 'e1rm', value: 76, workoutId: 'w1', date: startedAt },
      { exerciseId: 'lib:curl', kind: 'volume', value: 240, workoutId: 'w1', date: startedAt },
    ],
  })

  it('uses the trimmed name, local date and summary stats', () => {
    expect(data.title).toBe('Push day')
    expect(data.date).toBe('Sat 5 Dec 2026')
    expect(data.stats).toEqual([
      { label: 'Duration', value: '1:05:00' },
      { label: 'Sets', value: '7' },
      { label: 'Volume', value: '1,620 kg' },
    ])
  })

  it('groups PRs by exercise', () => {
    expect(data.prs).toEqual([
      { name: 'Bench Press', detail: 'Heaviest weight 60 kg · +1 more' },
      { name: 'Hammer Curl', detail: 'Most volume 240 kg' },
    ])
  })

  it('formats compact set lines in workout order and handles unknowns', () => {
    expect(data.exercises).toEqual([
      { name: 'Bench Press', sets: '60 kg × 8, 8, 7' },
      { name: 'Hammer Curl', sets: '12 kg × 10 · per hand' },
      { name: 'Unknown exercise', sets: '1 set' },
      { name: 'Bench Press', sets: '—' },
    ])
  })

  it('converts volume to the display unit', () => {
    const lb = buildShareCardData({ workout, unit: 'lb', exercisesById, prs: [] })
    expect(lb.stats[2]).toEqual({ label: 'Volume', value: '3,571 lb' })
  })
})
