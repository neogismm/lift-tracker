// Pure helpers behind the logger's "Still to hit this week" section.
import { describe, expect, it } from 'vitest'
import type { GroupCoverage } from '../../domain/analytics'
import type { Exercise, Workout, WorkoutSet } from '../../domain/types'
import {
  CHIP_LIMIT,
  chipLabel,
  groupSuggestions,
  lastDoneLabel,
  remainingGroups,
  setsLabel,
  sheetTitle,
  withLiveWorkout,
} from './coverage'

const DAY = 86_400_000
const NOW = new Date(2026, 0, 7, 12).getTime() // Wed 7 Jan 2026

const group = (patch: Partial<GroupCoverage>): GroupCoverage => ({
  key: 'chest',
  label: 'Chest',
  sets: 0,
  target: 10,
  ratio: 0,
  status: 'untouched',
  ...patch,
})

let n = 0
const set = (p: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `s${++n}`, type: 'working', done: true, ...p })
const ex = (id: string, primaryMuscles: Exercise['primaryMuscles']): Exercise => ({
  id,
  name: id,
  kind: 'weight_reps',
  equipment: 'barbell',
  primaryMuscles,
  secondaryMuscles: [],
  perHand: false,
  isCustom: false,
})
const workout = (id: string, startedAt: number, entries: [string, WorkoutSet[]][]): Workout => ({
  id,
  name: 'W',
  startedAt,
  endedAt: startedAt + 3600_000,
  updatedAt: startedAt,
  exercises: entries.map(([exerciseId, sets]) => ({ id: `e${++n}`, exerciseId, sets })),
})

describe('still-to-hit shaping', () => {
  it('keeps only groups below target, in coverage order', () => {
    const coverage = [
      group({ key: 'chest', status: 'low', sets: 2 }),
      group({ key: 'back', status: 'done', sets: 10, ratio: 1 }),
      group({ key: 'quads', status: 'untouched' }),
    ]
    expect(remainingGroups(coverage).map((g) => g.key)).toEqual(['chest', 'quads'])
  })

  it('formats half sets and the sheet title', () => {
    const g = group({ key: 'biceps', label: 'Biceps', sets: 2.5, status: 'low' })
    expect(setsLabel(g)).toBe('2.5/10')
    expect(chipLabel(g)).toBe('Biceps 2.5/10')
    expect(sheetTitle(g)).toBe('Biceps · 2.5 / 10 sets this week')
  })

  it('labels last-done dates in local calendar days', () => {
    expect(lastDoneLabel(NOW - 2 * DAY, true, NOW)).toBe('done this week')
    expect(lastDoneLabel(NOW - DAY, false, NOW)).toBe('last done 1 day ago')
    expect(lastDoneLabel(NOW - 8 * DAY, false, NOW)).toBe('last done 8 days ago')
  })

  it('swaps the live draft into the workout list', () => {
    const stored = workout('w1', NOW, [['bench', [set({ done: false })]]])
    const live = { ...stored, name: 'Live' }
    expect(withLiveWorkout([stored], live)).toEqual([live])
    const extra = workout('w2', NOW, [])
    expect(withLiveWorkout([stored], extra).map((w) => w.id)).toEqual(['w1', 'w2'])
    expect(CHIP_LIMIT).toBe(6)
  })
})

describe('groupSuggestions', () => {
  const row = ex('row', ['middle back', 'lats'])
  const pullup = ex('pullup', ['lats'])
  const bench = ex('bench', ['chest'])
  const byId = new Map([row, pullup, bench].map((e) => [e.id, e]))
  const workouts = [
    workout('w1', NOW - 2 * DAY, [
      ['row', [set()]],
      ['bench', [set()]],
    ]),
    workout('w2', NOW - 9 * DAY, [['row', [set()]], ['pullup', [set()]]]),
  ]

  it('lists usual back exercises, most frequent first, minus ones already in the workout', () => {
    expect(groupSuggestions(workouts, byId, NOW, 'back').map((u) => u.exerciseId)).toEqual(['row', 'pullup'])
    expect(groupSuggestions(workouts, byId, NOW, 'back', ['row']).map((u) => u.exerciseId)).toEqual(['pullup'])
    expect(groupSuggestions(workouts, byId, NOW, 'back', ['row', 'pullup'])).toEqual([])
  })
})
