import { describe, expect, it } from 'vitest'
import type { Exercise, Muscle, Workout, WorkoutSet } from '../types'
import { regularsNotDoneThisWeek, usualExercises, weeklyCoverage } from './coverage'

/** Wed 7 Jan 2026, noon local. This week = Mon 5 – Sun 11 Jan. */
const NOW = new Date(2026, 0, 7, 12).getTime()
const day = (d: number) => new Date(2026, 0, d, 10).getTime()

let n = 0
const set = (p: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `s${++n}`, type: 'working', done: true, ...p })
const ex = (id: string, primaryMuscles: Muscle[], secondaryMuscles: Muscle[] = []): Exercise => ({
  id,
  name: id,
  kind: 'weight_reps',
  equipment: 'barbell',
  primaryMuscles,
  secondaryMuscles,
  perHand: false,
  isCustom: false,
})
const workout = (startedAt: number, entries: [string, WorkoutSet[]][], ended = true): Workout => ({
  id: `w${++n}`,
  name: 'W',
  startedAt,
  endedAt: ended ? startedAt + 3600_000 : undefined,
  exercises: entries.map(([exerciseId, sets]) => ({ id: `e${++n}`, exerciseId, sets })),
  updatedAt: startedAt,
})

const bench = ex('bench', ['chest'], ['triceps', 'shoulders'])
const squat = ex('squat', ['quadriceps'], ['glutes', 'hamstrings'])
const row = ex('row', ['middle back', 'lats'], ['biceps'])
const byId = new Map([bench, squat, row].map((e) => [e.id, e]))

describe('weeklyCoverage', () => {
  it('counts this week only, primary 1 / secondary ½, least covered first', () => {
    const ws = [
      workout(day(5), [['bench', [set(), set(), set(), set()]]]),
      workout(day(6), [['squat', [set(), set(), set({ done: false }), set({ type: 'warmup' })]]]),
      workout(day(1), [['row', [set(), set()]]]), // last week
    ]
    const c = weeklyCoverage(ws, byId, NOW)
    const get = (k: string) => c.find((g) => g.key === k)!
    expect(get('chest')).toMatchObject({ sets: 4, status: 'low' })
    expect(get('triceps').sets).toBe(2)
    expect(get('quads').sets).toBe(2)
    expect(get('glutes').sets).toBe(1)
    expect(get('back')).toMatchObject({ sets: 0, status: 'untouched', lastTrainedAt: day(1) })
    expect(c.every((g, i) => i === 0 || c[i - 1].ratio <= g.ratio)).toBe(true)
    expect(c.map((g) => g.key)).not.toContain('neck')
  })

  it('includes an in-progress workout and marks done at the target', () => {
    const ws = [workout(day(7), [['bench', Array.from({ length: 10 }, () => set())]], false)]
    expect(weeklyCoverage(ws, byId, NOW).find((g) => g.key === 'chest')).toMatchObject({ sets: 10, status: 'done', ratio: 1 })
  })

  it('counts a muscle once when listed as primary and secondary', () => {
    const both = ex('both', ['chest'], ['chest'])
    const c = weeklyCoverage([workout(day(5), [['both', [set()]]])], new Map([[both.id, both]]), NOW)
    expect(c.find((g) => g.key === 'chest')!.sets).toBe(1)
  })
})

describe('usualExercises / regularsNotDoneThisWeek', () => {
  const ws = [
    workout(day(5), [['bench', [set()]]]),
    workout(new Date(2025, 11, 29, 10).getTime(), [['bench', [set()]], ['row', [set()]]]),
    workout(new Date(2025, 11, 22, 10).getTime(), [['row', [set()]], ['squat', [set()]]]),
    workout(new Date(2025, 11, 15, 10).getTime(), [['row', [set({ done: false })]]]),
  ]

  it('ranks by sessions and filters by primary group', () => {
    expect(usualExercises(ws, byId, NOW).map((u) => u.exerciseId)).toEqual(['bench', 'row', 'squat'])
    expect(usualExercises(ws, byId, NOW, { group: 'back' }).map((u) => u.exerciseId)).toEqual(['row'])
    expect(usualExercises(ws, byId, NOW, { group: 'triceps' })).toEqual([])
  })

  it('lists regulars missing this week', () => {
    expect(regularsNotDoneThisWeek(ws, byId, NOW).map((u) => u.exerciseId)).toEqual(['row'])
  })
})
