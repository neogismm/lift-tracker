import { describe, expect, it } from 'vitest'
import type { Exercise, ExerciseKind, Muscle, Workout, WorkoutSet } from '../types'
import { MUSCLES } from '../types'
import {
  MUSCLE_GROUPS,
  PROGRESS_RANGES,
  muscleGroupKey,
  muscleGroupSets,
  muscleGroupWeekStats,
  prExerciseCount,
  rangeWeeks,
  rangeWeekStarts,
  recentPRs,
  topLifts,
  weeklyVolume,
  weeklyWorkoutCounts,
  workoutsInRange,
  type MuscleGroupStats,
  type PersonalRecord,
} from './index'
import { recentWeekStarts, startOfWeek } from './weeks'

/** Wed 7 Jan 2026, noon local. The 4W range is 15 Dec – 11 Jan (Mon–Sun weeks). */
const NOW = new Date(2026, 0, 7, 12).getTime()

let n = 0
const set = (p: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `s${++n}`, type: 'working', done: true, ...p })

const ex = (
  id: string,
  kind: ExerciseKind = 'weight_reps',
  primaryMuscles: Muscle[] = [],
  secondaryMuscles: Muscle[] = [],
  perHand = false,
): Exercise => ({
  id,
  name: id,
  kind,
  equipment: perHand ? 'dumbbell' : 'barbell',
  primaryMuscles,
  secondaryMuscles,
  perHand,
  isCustom: false,
})

const BENCH = ex('bench', 'weight_reps', ['chest'], ['shoulders', 'triceps'])
const DB = ex('db', 'weight_reps', ['chest'], [], true)
const ROW = ex('row', 'weight_reps', ['lats'], ['middle back'])
const SQUAT = ex('squat', 'weight_reps', ['quadriceps'], ['glutes'])
const CURL = ex('curl', 'weight_reps', ['biceps'])
const PULL = ex('pull', 'bodyweight_reps', ['lats'], ['biceps'])
const byId = new Map([BENCH, DB, ROW, SQUAT, CURL, PULL].map((e) => [e.id, e]))

function wo(id: string, startedAt: number, entries: [Exercise, WorkoutSet[]][], ended = true): Workout {
  return {
    id,
    name: id,
    startedAt,
    endedAt: ended ? startedAt + 3600_000 : undefined,
    updatedAt: startedAt,
    exercises: entries.map(([e, sets], i) => ({ id: `${id}-${i}`, exerciseId: e.id, sets })),
  }
}

const local = (year: number, month: number, day: number, hour = 18) => new Date(year, month, day, hour).getTime()

describe('weeks', () => {
  it('starts weeks on local Monday midnight', () => {
    const monday = new Date(2026, 0, 5).getTime()
    expect(startOfWeek(new Date(2026, 0, 7, 12).getTime())).toBe(monday) // Wednesday
    expect(startOfWeek(monday)).toBe(monday)
    expect(startOfWeek(new Date(2026, 0, 4, 23, 59).getTime())).toBe(new Date(2025, 11, 29).getTime()) // Sunday
  })

  it('lists recent week starts oldest first, ending with the current week', () => {
    expect(recentWeekStarts(NOW, 4)).toEqual([
      new Date(2025, 11, 15).getTime(),
      new Date(2025, 11, 22).getTime(),
      new Date(2025, 11, 29).getTime(),
      new Date(2026, 0, 5).getTime(),
    ])
    expect(recentWeekStarts(NOW, 0)).toEqual([])
  })

  it('has a week count for every range', () => {
    expect(PROGRESS_RANGES.map((r) => [r.value, rangeWeeks(r.value)])).toEqual([
      ['4W', 4],
      ['12W', 12],
      ['6M', 26],
      ['1Y', 52],
    ])
    expect(rangeWeekStarts('4W', NOW)).toHaveLength(4)
  })
})

describe('prExerciseCount', () => {
  const pr = (exerciseId: string, kind: PersonalRecord['kind']): PersonalRecord => ({
    exerciseId,
    kind,
    value: 1,
    workoutId: 'w',
    date: 0,
  })

  it('counts exercises with a non-volume PR, not PR kinds', () => {
    expect(prExerciseCount([pr('bench', 'weight'), pr('bench', 'e1rm'), pr('bench', 'volume'), pr('pull', 'reps')])).toBe(2)
  })

  it('ignores volume-only exercises', () => {
    expect(prExerciseCount([pr('bench', 'volume'), pr('row', 'volume')])).toBe(0)
    expect(prExerciseCount([])).toBe(0)
  })
})

describe('workoutsInRange + weeklyWorkoutCounts', () => {
  const inside1 = wo('a', new Date(2025, 11, 16, 18).getTime(), [[BENCH, [set()]]])
  const inside2 = wo('b', new Date(2025, 11, 29, 18).getTime(), [[BENCH, [set()]]])
  const current1 = wo('c', new Date(2026, 0, 5, 8).getTime(), [[BENCH, [set()]]])
  const current2 = wo('d', new Date(2026, 0, 6, 8).getTime(), [[BENCH, [set()]]])
  const old = wo('e', new Date(2025, 11, 1, 8).getTime(), [[BENCH, [set()]]])
  const active = wo('f', new Date(2026, 0, 6, 9).getTime(), [[BENCH, [set()]]], false)
  const all = [current1, old, inside1, current2, active, inside2]

  it('keeps finished workouts inside the range', () => {
    expect(workoutsInRange(all, '4W', NOW).map((w) => w.id).sort()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('buckets by start week, including the current partial week', () => {
    expect(weeklyWorkoutCounts(all, '4W', NOW).map((w) => w.workouts)).toEqual([1, 0, 1, 2])
  })
})

describe('muscleGroupSets', () => {
  it('counts each group once per set: primary 1, secondary ½, overlapping muscles not stacked', () => {
    const workout = wo('w', NOW, [
      [
        BENCH,
        [
          set(),
          set(),
          set(),
          set({ type: 'failure' }),
          set({ type: 'warmup' }),
          set({ done: false }),
          set({ type: 'drop' }),
        ],
      ],
      [ROW, [set(), set()]], // lats + middle back are the same "Back" group
      [PULL, [set()]],
    ])
    const data = muscleGroupSets([workout, wo('old', local(2025, 9, 1), [[BENCH, [set()]]])], byId, '4W', NOW)
    const get = (key: string) => data.groups.find((s) => s.key === key)!
    expect(data.groups.map((g) => g.key)).toEqual(MUSCLE_GROUPS.map((g) => g.key))
    expect(get('chest').thisWeek).toBe(4) // 4 working + failure sets
    expect(get('shoulders').thisWeek).toBe(2)
    expect(get('triceps').thisWeek).toBe(2)
    expect(get('back').thisWeek).toBe(3) // rows 2 + pull-ups 1: one Back set per set, not 1.5
    expect(get('biceps').thisWeek).toBe(0.5)
    expect(get('quads').thisWeek).toBe(0)
  })

  it('does not double-count a muscle listed as primary and secondary', () => {
    const weird = ex('weird', 'weight_reps', ['chest'], ['chest', 'triceps'])
    const data = muscleGroupSets([wo('w', NOW, [[weird, [set()]]])], new Map([[weird.id, weird]]), '4W', NOW)
    expect(data.groups.find((s) => s.key === 'chest')!.thisWeek).toBe(1)
    expect(data.groups.find((s) => s.key === 'triceps')!.thisWeek).toBe(0.5)
  })

  it('averages over the full weeks before the current one', () => {
    const workouts = [
      wo('w1', new Date(2025, 11, 16, 18).getTime(), [[BENCH, [set(), set()]]]),
      wo('w2', new Date(2025, 11, 23, 18).getTime(), [[BENCH, [set()]]]),
      wo('w3', NOW, [[BENCH, [set(), set(), set()]]]),
    ]
    const data = muscleGroupSets(workouts, byId, '4W', NOW)
    const chest = data.groups.find((s) => s.key === 'chest')!
    expect(data.weeksAveraged).toBe(3)
    expect(chest.weeks).toEqual([2, 1, 0, 3])
    expect(chest.avgPerWeek).toBeCloseTo(1) // (2 + 1 + 0) / 3
    expect(chest.thisWeek).toBe(3)
  })

  it('starts the window at the week of the first finished workout', () => {
    const workouts = [
      wo('first', new Date(2026, 0, 1, 18).getTime(), [[BENCH, [set(), set(), set(), set()]]]), // week of 29 Dec
      wo('current', NOW, [[BENCH, [set(), set()]]]),
    ]
    const data = muscleGroupSets(workouts, byId, '4W', NOW)
    expect(data.weekStarts).toEqual([new Date(2025, 11, 29).getTime(), new Date(2026, 0, 5).getTime()])
    expect(data.weeksAveraged).toBe(1)
    const chest = data.groups.find((s) => s.key === 'chest')!
    expect(chest.weeks).toEqual([4, 2])
    expect(chest.avgPerWeek).toBe(4) // the four empty weeks before the user started don't count
    expect(chest.thisWeek).toBe(2)
  })

  it('uses the whole range when the first workout predates it', () => {
    const workouts = [
      wo('old', local(2025, 9, 1), [[BENCH, [set()]]]),
      wo('w1', new Date(2025, 11, 16, 18).getTime(), [[BENCH, [set()]]]),
    ]
    const data = muscleGroupSets(workouts, byId, '4W', NOW)
    expect(data.weekStarts).toHaveLength(4)
    expect(data.weeksAveraged).toBe(3)
    expect(data.weekStarts[0]).toBe(new Date(2025, 11, 15).getTime())
  })

  it('counts missed weeks after the start as zero', () => {
    const workouts = [
      wo('w1', new Date(2025, 11, 16, 18).getTime(), [[BENCH, [set(), set()]]]),
      wo('current', NOW, [[BENCH, [set()]]]),
    ]
    const chest = muscleGroupSets(workouts, byId, '4W', NOW).groups.find((s) => s.key === 'chest')!
    expect(chest.weeks).toEqual([2, 0, 0, 1])
    expect(chest.avgPerWeek).toBeCloseTo(2 / 3)
  })

  it('has no full week when the first workout is this week', () => {
    const data = muscleGroupSets([wo('w', NOW, [[BENCH, [set(), set(), set()]]])], byId, '4W', NOW)
    expect(data.weekStarts).toEqual([new Date(2026, 0, 5).getTime()])
    expect(data.weeksAveraged).toBe(0)
    const chest = data.groups.find((s) => s.key === 'chest')!
    expect(chest.weeks).toEqual([3])
    expect(chest.avgPerWeek).toBe(0)
    expect(chest.thisWeek).toBe(3)
  })

  it('aligns weekStarts with the range and every group series', () => {
    const workouts = [wo('old', local(2024, 9, 1), [[BENCH, [set()]]]), wo('w', NOW, [[BENCH, [set()]]])]
    const data = muscleGroupSets(workouts, byId, '1Y', NOW)
    expect(data.weekStarts).toHaveLength(52)
    expect(data.weekStarts.at(-1)).toBe(startOfWeek(NOW))
    expect(data.weeksAveraged).toBe(51)
    for (const group of data.groups) expect(group.weeks).toHaveLength(data.weekStarts.length)
  })

  it('ignores exercises missing from the library', () => {
    const ghost = ex('ghost', 'weight_reps', ['chest'])
    const data = muscleGroupSets([wo('w', NOW, [[ghost, [set()]]])], byId, '4W', NOW)
    expect(data.groups.every((s) => s.thisWeek === 0)).toBe(true)
  })

  it('maps every muscle to exactly one readable group', () => {
    expect(new Set(MUSCLE_GROUPS.map((g) => g.key)).size).toBe(MUSCLE_GROUPS.length)
    for (const muscle of MUSCLES) expect(muscleGroupKey(muscle), muscle).toBeDefined()
    expect(MUSCLE_GROUPS.flatMap((g) => g.muscles).sort()).toEqual([...MUSCLES].sort())
  })
})

describe('muscleGroupWeekStats', () => {
  const group = (weeks: number[], thisWeek = weeks.at(-1) ?? 0): MuscleGroupStats => ({
    key: 'chest',
    label: 'Chest',
    avgPerWeek: 0,
    thisWeek,
    weeks,
  })

  it('summarises full weeks only, keeping this week separate', () => {
    expect(muscleGroupWeekStats(group([8, 10, 0, 12, 9, 15]))).toEqual({
      trainedWeeks: 4, // 8, 10, 12, 9; the 0 is missed and 15 is the current week
      weeks: 5,
      weeksAtTarget: 2, // 10, 12
      bestWeek: 12,
      thisWeek: 15,
    })
  })

  it('handles a group with no full week yet', () => {
    expect(muscleGroupWeekStats(group([4]))).toEqual({
      trainedWeeks: 0,
      weeks: 0,
      weeksAtTarget: 0,
      bestWeek: 0,
      thisWeek: 4,
    })
  })

  it('honours a custom target', () => {
    expect(muscleGroupWeekStats(group([8, 10, 12, 15]), 12).weeksAtTarget).toBe(1) // only the 12
  })
})

describe('weeklyVolume', () => {
  it('sums workout volume per week, doubling per-hand exercises', () => {
    const workouts = [
      wo('w1', new Date(2025, 11, 16, 18).getTime(), [[BENCH, [set({ weightKg: 50, reps: 10 })]]]),
      wo('w2', NOW, [
        [BENCH, [set({ weightKg: 60, reps: 10 })]],
        [DB, [set({ weightKg: 20, reps: 10 })],],
      ]),
      wo('active', NOW, [[BENCH, [set({ weightKg: 100, reps: 10 })]]], false),
    ]
    expect(weeklyVolume(workouts, byId, '4W', NOW).map((w) => w.volumeKg)).toEqual([500, 0, 0, 1000])
  })
})

describe('recentPRs', () => {
  const w1 = wo('w1', local(2025, 11, 16), [[BENCH, [set({ weightKg: 60, reps: 8 })]], [PULL, [set({ reps: 8 })]]])
  const w2 = wo('w2', local(2025, 11, 20), [
    [BENCH, [set({ weightKg: 62.5, reps: 8 })]],
    [PULL, [set({ reps: 10 })]],
  ])
  const w3 = wo('w3', local(2025, 11, 24), [[BENCH, [set({ weightKg: 40, reps: 20 })]]]) // volume-only
  const all = [w3, w2, w1]

  it('returns one row per exercise per workout with all kinds', () => {
    const rows = recentPRs(all, byId)
    // Non-volume rows first (newest of those first), then volume-only rows.
    expect(rows.map((r) => [r.workoutId, r.exerciseId, r.kinds, r.primary.kind])).toEqual([
      ['w2', 'bench', ['weight', 'e1rm', 'volume'], 'weight'],
      ['w2', 'pull', ['reps'], 'reps'],
      ['w3', 'bench', ['volume'], 'volume'],
    ])
  })

  it('prefers non-volume PRs when the limit is tight', () => {
    expect(recentPRs(all, byId, 2).map((r) => [r.workoutId, r.exerciseId])).toEqual([
      ['w2', 'bench'],
      ['w2', 'pull'],
    ])
  })

  it('ignores in-progress workouts and keeps the newest first', () => {
    const active = wo('active', local(2026, 0, 2), [[BENCH, [set({ weightKg: 100, reps: 5 })]]], false)
    const rows = recentPRs([...all, active], byId)
    expect(rows.every((r) => r.workoutId !== 'active')).toBe(true)
    expect(rows[0]).toMatchObject({ workoutId: 'w2', exerciseId: 'bench', primary: { kind: 'weight' } })

    // A newer volume-only PR must not outrank an older real lift.
    const withActive = recentPRs([...all, active], byId, 1)
    expect(withActive.map((r) => [r.workoutId, r.primary.kind])).toEqual([['w2', 'weight']])
  })

  it('returns nothing when no workout has beaten an earlier one', () => {
    expect(recentPRs([w1], byId)).toEqual([])
  })
})

describe('topLifts', () => {
  it('ranks the most-trained weight_reps exercises in range by session count', () => {
    const workouts = [
      wo('b1', local(2025, 11, 16), [[BENCH, [set({ weightKg: 60, reps: 8 })]]]),
      wo('s1', local(2025, 11, 17), [[SQUAT, [set({ weightKg: 80, reps: 5 })]]]),
      wo('b2', local(2025, 11, 22), [[BENCH, [set({ weightKg: 65, reps: 8 })]]]),
      wo('s2', local(2025, 11, 23), [[SQUAT, [set({ weightKg: 85, reps: 5 })]]]),
      wo('b3', NOW, [[BENCH, [set({ weightKg: 70, reps: 8 })]]]),
      wo('c1', new Date(2026, 0, 6, 8).getTime(), [[CURL, [set({ weightKg: 12, reps: 10 })]]]), // only one session
      wo('old', local(2025, 10, 1), [[BENCH, [set({ weightKg: 40, reps: 8 })]]]), // outside 4W
    ]
    const lifts = topLifts(workouts, byId, '4W', NOW)
    expect(lifts.map((l) => [l.exercise.id, l.sessions, l.points.length])).toEqual([
      ['bench', 3, 3],
      ['squat', 2, 2],
    ])
    expect(lifts[0].points.map((p) => Math.round(p.e1rmKg))).toEqual([76, 82, 89])
    expect(lifts[0].firstE1rmKg).toBeCloseTo(76)
    expect(lifts[0].lastE1rmKg).toBeCloseTo(70 * (1 + 8 / 30))
  })

  it('honours the limit', () => {
    const workouts = [
      wo('b1', local(2025, 11, 16), [[BENCH, [set({ weightKg: 60, reps: 8 })]]]),
      wo('b2', local(2025, 11, 22), [[BENCH, [set({ weightKg: 65, reps: 8 })]]]),
      wo('b3', local(2025, 11, 27), [[BENCH, [set({ weightKg: 70, reps: 8 })]]]),
      wo('s1', local(2025, 11, 17), [[SQUAT, [set({ weightKg: 80, reps: 5 })]]]),
      wo('s2', local(2025, 11, 23), [[SQUAT, [set({ weightKg: 85, reps: 5 })]]]),
    ]
    expect(topLifts(workouts, byId, '4W', NOW, 1).map((l) => l.exercise.id)).toEqual(['bench'])
  })
})
