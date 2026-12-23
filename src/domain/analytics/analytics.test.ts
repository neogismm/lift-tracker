import { describe, expect, it } from 'vitest'
import { demoData } from '../../data/devSeed'
import { LIBRARY } from '../../data/library'
import type { Exercise, ExerciseKind, Workout, WorkoutSet } from '../types'
import { detectAllPRs, detectPRs, exerciseRecords, exerciseTrend, workoutSummary, type PersonalRecord } from './index'

const DAY = 86_400_000
let n = 0
const set = (p: Partial<WorkoutSet>): WorkoutSet => ({ id: `s${++n}`, type: 'working', done: true, ...p })

const ex = (id: string, kind: ExerciseKind, perHand = false): Exercise => ({
  id,
  name: id,
  kind,
  equipment: perHand ? 'dumbbell' : 'barbell',
  primaryMuscles: [],
  secondaryMuscles: [],
  perHand,
  isCustom: false,
})

const BENCH = ex('bench', 'weight_reps')
const DB = ex('db', 'weight_reps', true)
const PULL = ex('pull', 'bodyweight_reps')
const PLANK = ex('plank', 'duration')
const RUN = ex('run', 'distance')
const byId = new Map([BENCH, DB, PULL, PLANK, RUN].map((e) => [e.id, e]))

function wo(id: string, day: number, entries: [Exercise, WorkoutSet[]][], ended = true): Workout {
  const startedAt = day * DAY
  return {
    id,
    name: id,
    startedAt,
    endedAt: ended ? startedAt + 3600_000 : undefined,
    updatedAt: startedAt,
    exercises: entries.map(([e, sets], i) => ({ id: `${id}-${i}`, exerciseId: e.id, sets })),
  }
}

const kinds = (prs: PersonalRecord[]) => prs.map((p) => p.kind)
const pr = (prs: PersonalRecord[], kind: string) => prs.find((p) => p.kind === kind)

describe('detectPRs — weight_reps', () => {
  const w1 = wo('w1', 1, [[BENCH, [set({ type: 'warmup', weightKg: 40, reps: 8 }), set({ weightKg: 60, reps: 8 }), set({ weightKg: 60, reps: 8 })]]])

  it('first-ever session is not a PR', () => {
    expect(detectPRs(w1, [w1], byId)).toEqual([])
  })

  it('reports weight, e1RM and volume when they go up', () => {
    const w2 = wo('w2', 2, [[BENCH, [set({ weightKg: 62.5, reps: 8 }), set({ weightKg: 62.5, reps: 8 })]]])
    const prs = detectPRs(w2, [w1, w2], byId)
    expect(kinds(prs)).toEqual(['weight', 'e1rm', 'volume'])
    expect(pr(prs, 'weight')).toMatchObject({ value: 62.5, previous: 60, workoutId: 'w2', exerciseId: 'bench', date: 2 * DAY })
    expect(pr(prs, 'weight')!.setId).toBe(w2.exercises[0].sets[0].id)
    expect(pr(prs, 'e1rm')!.value).toBeCloseTo(62.5 * (1 + 8 / 30))
    expect(pr(prs, 'volume')).toMatchObject({ value: 1000, previous: 960 })
  })

  it('more reps at the same weight → e1RM + volume, not weight', () => {
    const w2 = wo('w2', 2, [[BENCH, [set({ weightKg: 60, reps: 9 }), set({ weightKg: 60, reps: 8 })]]])
    expect(kinds(detectPRs(w2, [w1, w2], byId))).toEqual(['e1rm', 'volume'])
  })

  it('ties are not PRs', () => {
    const w2 = wo('w2', 2, [[BENCH, [set({ weightKg: 60, reps: 8 }), set({ weightKg: 60, reps: 8 })]]])
    expect(detectPRs(w2, [w1, w2], byId)).toEqual([])
  })

  it('ignores warmup, drop and unfinished sets', () => {
    const w2 = wo('w2', 2, [
      [
        BENCH,
        [
          set({ type: 'warmup', weightKg: 100, reps: 5 }),
          set({ type: 'drop', weightKg: 100, reps: 5 }),
          set({ weightKg: 100, reps: 5, done: false }),
          set({ weightKg: 50, reps: 5 }),
        ],
      ],
    ])
    expect(detectPRs(w2, [w1, w2], byId)).toEqual([])
  })

  it('counts failure sets as working sets', () => {
    const w2 = wo('w2', 2, [[BENCH, [set({ type: 'failure', weightKg: 65, reps: 3 })]]])
    expect(kinds(detectPRs(w2, [w1, w2], byId))).toEqual(['weight'])
  })

  it('e1RM only counts sets of ≤ 15 reps', () => {
    const w2 = wo('w2', 2, [[BENCH, [set({ weightKg: 50, reps: 30 })]]]) // Epley would say 100
    const prs = detectPRs(w2, [w1, w2], byId)
    expect(pr(prs, 'e1rm')).toBeUndefined()
    expect(pr(prs, 'volume')).toMatchObject({ value: 1500 })
  })

  it('only compares against earlier finished workouts', () => {
    const later = wo('w3', 3, [[BENCH, [set({ weightKg: 100, reps: 5 })]]])
    const active = wo('w0', 0, [[BENCH, [set({ weightKg: 200, reps: 5 })]]], false)
    const w2 = wo('w2', 2, [[BENCH, [set({ weightKg: 62.5, reps: 8 })]]])
    expect(kinds(detectPRs(w2, [later, w2, active, w1], byId))).toContain('weight')
  })

  it('works for an in-progress workout and merges duplicate entries', () => {
    const w2 = wo(
      'w2',
      2,
      [
        [BENCH, [set({ weightKg: 60, reps: 8 })]],
        [BENCH, [set({ weightKg: 60, reps: 8 }), set({ weightKg: 20, reps: 10 })]],
      ],
      false,
    )
    const prs = detectPRs(w2, [w1, w2], byId)
    expect(kinds(prs)).toEqual(['volume'])
    expect(pr(prs, 'volume')!.value).toBe(1160)
  })

  it('doubles volume for per-hand exercises', () => {
    const d1 = wo('d1', 1, [[DB, [set({ weightKg: 20, reps: 10 })]]])
    const d2 = wo('d2', 2, [[DB, [set({ weightKg: 20, reps: 10 }), set({ weightKg: 20, reps: 5 })]]])
    expect(pr(detectPRs(d2, [d1, d2], byId), 'volume')).toMatchObject({ value: 600, previous: 400 })
    expect(exerciseTrend([d1, d2], DB).map((p) => p.volumeKg)).toEqual([400, 600])
  })

  it('skips unknown exercises', () => {
    const ghost = ex('ghost', 'weight_reps')
    const a = wo('a', 1, [[ghost, [set({ weightKg: 10, reps: 5 })]]])
    const b = wo('b', 2, [[ghost, [set({ weightKg: 20, reps: 5 })]]])
    expect(detectPRs(b, [a, b], byId)).toEqual([])
  })
})

describe('detectPRs — bodyweight reps', () => {
  const p1 = wo('p1', 1, [[PULL, [set({ reps: 8 }), set({ reps: 7 })]]])

  it('more reps at bodyweight is a reps PR', () => {
    const p2 = wo('p2', 2, [[PULL, [set({ reps: 10 }), set({ reps: 9 })]]])
    const prs = detectPRs(p2, [p1, p2], byId)
    expect(kinds(prs)).toEqual(['reps'])
    expect(prs[0]).toMatchObject({ value: 10, previous: 8, setId: p2.exercises[0].sets[0].id })
  })

  it('reps only count against sets at the same or heavier added weight', () => {
    const p2 = wo('p2', 2, [[PULL, [set({ weightKg: 10, reps: 12 })]]])
    const p3 = wo('p3', 3, [[PULL, [set({ reps: 11 })]]]) // bodyweight: beats 8, but 12 @ +10 counts too
    const p4 = wo('p4', 4, [[PULL, [set({ weightKg: 10, reps: 13 })]]])
    const all = [p1, p2, p3, p4]
    // p2: first time with +10 → no comparable reps, but heaviest added weight is a PR.
    expect(detectPRs(p2, all, byId).map((p) => [p.kind, p.value, p.previous])).toEqual([['weight', 10, 0]])
    expect(detectPRs(p3, all, byId)).toEqual([])
    expect(detectPRs(p4, all, byId).map((p) => [p.kind, p.value, p.previous])).toEqual([['reps', 13, 12]])
  })

  it('less assistance is not a reps PR against easier sets; assistance is never a weight PR', () => {
    const a1 = wo('a1', 1, [[PULL, [set({ weightKg: -30, reps: 10 })]]])
    const a2 = wo('a2', 2, [[PULL, [set({ weightKg: -20, reps: 8 })]]])
    const a3 = wo('a3', 3, [[PULL, [set({ weightKg: -30, reps: 11 })]]])
    const all = [a1, a2, a3]
    expect(detectPRs(a2, all, byId)).toEqual([])
    expect(detectPRs(a3, all, byId).map((p) => [p.kind, p.value, p.previous])).toEqual([['reps', 11, 10]])
    expect(kinds(exerciseRecords(all, PULL))).toEqual(['reps'])
  })
})

describe('detectPRs — duration & distance', () => {
  it('longest hold', () => {
    const a = wo('a', 1, [[PLANK, [set({ seconds: 60 }), set({ seconds: 45 })]]])
    const b = wo('b', 2, [[PLANK, [set({ seconds: 60 })]]])
    const c = wo('c', 3, [[PLANK, [set({ seconds: 75 })]]])
    const all = [a, b, c]
    expect(detectPRs(a, all, byId)).toEqual([])
    expect(detectPRs(b, all, byId)).toEqual([]) // tie
    expect(detectPRs(c, all, byId).map((p) => [p.kind, p.value, p.previous])).toEqual([['duration', 75, 60]])
  })

  it('longest distance and fastest pace (sec/km)', () => {
    const a = wo('a', 1, [[RUN, [set({ meters: 5000, seconds: 1800 })]]]) // 6:00/km
    const b = wo('b', 2, [[RUN, [set({ meters: 3000, seconds: 990 })]]]) // 5:30/km
    const c = wo('c', 3, [[RUN, [set({ meters: 6000, seconds: 2400 })]]]) // 6:40/km
    const all = [a, b, c]
    expect(detectPRs(b, all, byId).map((p) => [p.kind, p.value, p.previous])).toEqual([['pace', 330, 360]])
    expect(detectPRs(c, all, byId).map((p) => [p.kind, p.value, p.previous])).toEqual([['distance', 6000, 5000]])
    expect(exerciseRecords(all, RUN).map((p) => [p.kind, p.value, p.workoutId])).toEqual([
      ['distance', 6000, 'c'],
      ['pace', 330, 'b'],
    ])
  })
})

describe('exerciseTrend', () => {
  it('one point per finished workout, oldest first, with kind-specific fields', () => {
    const w1 = wo('w1', 1, [[BENCH, [set({ weightKg: 60, reps: 8 }), set({ weightKg: 60, reps: 10 }), set({ weightKg: 50, reps: 12 })]]])
    const w2 = wo('w2', 2, [[BENCH, [set({ type: 'warmup', weightKg: 40, reps: 5 })]]]) // warmups only → no point
    const w3 = wo('w3', 3, [[BENCH, [set({ weightKg: 70, reps: 5 })]]], false) // in progress → no point
    const w4 = wo('w4', 4, [[BENCH, [set({ weightKg: 65, reps: 5 })]]])
    const t = exerciseTrend([w4, w3, w2, w1], BENCH)
    expect(t.map((p) => p.workoutId)).toEqual(['w1', 'w4'])
    expect(t[0]).toMatchObject({ date: DAY, topSetKg: 60, topSetReps: 10, volumeKg: 1680 })
    expect(t[0].e1rmKg).toBeCloseTo(80)
    expect(t[0].bestReps).toBeUndefined()
  })

  it('bodyweight / duration / distance points', () => {
    const w = wo('w', 1, [
      [PULL, [set({ reps: 8 }), set({ weightKg: 5, reps: 6 })]],
      [PLANK, [set({ seconds: 50 }), set({ seconds: 65 })]],
      [RUN, [set({ meters: 1000, seconds: 300 }), set({ meters: 1000, seconds: 310 })]],
    ])
    expect(exerciseTrend([w], PULL)[0]).toEqual({ workoutId: 'w', date: DAY, bestReps: 8, topSetKg: 5, topSetReps: 6 })
    expect(exerciseTrend([w], PLANK)[0]).toEqual({ workoutId: 'w', date: DAY, bestSeconds: 65 })
    expect(exerciseTrend([w], RUN)[0]).toEqual({ workoutId: 'w', date: DAY, meters: 2000, seconds: 610 })
  })
})

describe('exerciseRecords', () => {
  it('returns current bests with where/when they were set; earliest wins ties', () => {
    const w1 = wo('w1', 1, [[BENCH, [set({ weightKg: 100, reps: 3 })]]])
    const w2 = wo('w2', 2, [[BENCH, [set({ weightKg: 90, reps: 8 }), set({ weightKg: 90, reps: 8 })]]])
    const w3 = wo('w3', 3, [[BENCH, [set({ weightKg: 100, reps: 3 })]]])
    const recs = exerciseRecords([w3, w2, w1], BENCH)
    expect(recs.map((r) => [r.kind, r.workoutId, r.previous && Math.round(r.previous)])).toEqual([
      ['weight', 'w1', undefined],
      ['e1rm', 'w2', 110],
      ['volume', 'w2', 300],
    ])
    expect(recs[1].value).toBeCloseTo(114)
    expect(exerciseRecords([], BENCH)).toEqual([])
  })
})

describe('detectAllPRs', () => {
  it('matches detectPRs for every workout (demo data)', () => {
    const data = demoData(Date.UTC(2026, 11, 1))
    const lib = new Map(LIBRARY.map((e) => [e.id, e]))
    const all = detectAllPRs(data.workouts, lib)
    expect(all.size).toBe(24)
    let total = 0
    for (const w of data.workouts) {
      const single = detectPRs(w, data.workouts, lib)
      expect(all.get(w.id)).toEqual(single)
      total += single.length
    }
    expect(total).toBeGreaterThan(20)
    expect(all.get(data.workouts[0].id)).toEqual([]) // first session of everything
  })

  it('workouts starting at the same time are not earlier than each other', () => {
    const a = wo('a', 1, [[BENCH, [set({ weightKg: 60, reps: 5 })]]])
    const b = wo('b', 1, [[BENCH, [set({ weightKg: 70, reps: 5 })]]])
    const all = detectAllPRs([a, b], byId)
    expect(all.get('b')).toEqual([])
    expect(detectPRs(b, [a, b], byId)).toEqual([])
  })
})

describe('demo acceptance', () => {
  it('bench e1RM rises over the demo period', () => {
    const data = demoData(Date.UTC(2026, 11, 1))
    const bench = LIBRARY.find((e) => e.id === 'lib:Barbell_Bench_Press_-_Medium_Grip')!
    const t = exerciseTrend(data.workouts, bench)
    expect(t.length).toBe(8)
    expect(t[t.length - 1].e1rmKg!).toBeGreaterThan(t[0].e1rmKg!)
  })
})

describe('workoutSummary', () => {
  it('counts non-warmup sets and working volume (per-hand doubled)', () => {
    const w = wo('w', 1, [
      [BENCH, [set({ type: 'warmup', weightKg: 40, reps: 5 }), set({ weightKg: 60, reps: 5 }), set({ type: 'drop', weightKg: 40, reps: 8 })]],
      [DB, [set({ weightKg: 10, reps: 10 }), set({ weightKg: 10, reps: 10, done: false })]],
      [PULL, [set({ reps: 10 })]],
    ])
    expect(workoutSummary(w, byId)).toEqual({ durationMs: 3600_000, sets: 4, volumeKg: 500, exercises: 3 })
  })
})

describe('the heaviest weight in Records', () => {
  it('shows the most reps done with it, without a new PR', () => {
    const first = wo('a', 1, [[BENCH, [set({ weightKg: 82.5, reps: 5 })]]])
    const later = wo('b', 2, [[BENCH, [set({ weightKg: 82.5, reps: 7 })]]])
    const fewer = wo('c', 3, [[BENCH, [set({ weightKg: 82.5, reps: 6 })]]])
    const all = [first, later, fewer]
    expect(pr(exerciseRecords(all, BENCH), 'weight')).toMatchObject({ value: 82.5, workoutId: 'b' })
    expect(kinds(detectPRs(later, all, byId))).not.toContain('weight')
  })
})
