import { describe, expect, it } from 'vitest'
import type { ExerciseGoal, Workout, WorkoutSet } from '../../domain/types'
import {
  goalProgressPercent,
  goalStatus,
  goalTargetE1rm,
  linearFit,
  projectGoalDate,
  setMeetsGoal,
} from './goal'

const DAY = 86_400_000
const EXERCISE_ID = 'lib:Bench_Press'
const GOAL: ExerciseGoal = { weightKg: 100, reps: 1, createdAt: 0 }

let nextId = 0
function set(patch: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: `s${nextId++}`, type: 'working', done: true, ...patch }
}

function workout(date: number, sets: WorkoutSet[], exerciseId = EXERCISE_ID): Workout {
  return {
    id: `w${date}`,
    name: 'Test',
    startedAt: date,
    endedAt: date + 1,
    updatedAt: date,
    exercises: [{ id: `e${date}`, exerciseId, sets }],
  }
}

describe('goalTargetE1rm', () => {
  it('uses Epley for the goal weight × reps', () => {
    expect(goalTargetE1rm({ weightKg: 100, reps: 1, createdAt: 0 })).toBe(100)
    expect(goalTargetE1rm({ weightKg: 100, reps: 5, createdAt: 0 })).toBeCloseTo(116.67, 2)
  })

  it('falls back to the weight when reps are beyond the reliable range', () => {
    expect(goalTargetE1rm({ weightKg: 80, reps: 20, createdAt: 0 })).toBe(80)
  })
})

describe('setMeetsGoal', () => {
  it('needs the goal weight for at least the goal reps', () => {
    expect(setMeetsGoal(set({ weightKg: 100, reps: 1 }), GOAL)).toBe(true)
    expect(setMeetsGoal(set({ weightKg: 110, reps: 3 }), GOAL)).toBe(true)
    expect(setMeetsGoal(set({ weightKg: 100, reps: 0 }), GOAL)).toBe(false)
    expect(setMeetsGoal(set({ weightKg: 99.9, reps: 1 }), GOAL)).toBe(false)
  })

  it('ignores warm-ups and unfinished sets', () => {
    expect(setMeetsGoal(set({ type: 'warmup', weightKg: 100, reps: 5 }), GOAL)).toBe(false)
    expect(setMeetsGoal(set({ done: false, weightKg: 100, reps: 5 }), GOAL)).toBe(false)
  })

  it('tolerates lb → kg float noise', () => {
    expect(setMeetsGoal(set({ weightKg: 99.999999, reps: 1 }), GOAL)).toBe(true)
  })
})

describe('goalProgressPercent', () => {
  it('clamps and rounds', () => {
    expect(goalProgressPercent(95, 100)).toBe(95)
    expect(goalProgressPercent(110, 100)).toBe(100)
    expect(goalProgressPercent(2, 3)).toBe(67)
    expect(goalProgressPercent(undefined, 100)).toBe(0)
    expect(goalProgressPercent(50, 0)).toBe(0)
  })
})

describe('goalStatus', () => {
  it('reports zero progress without sessions', () => {
    const status = goalStatus([], EXERCISE_ID, GOAL)
    expect(status).toMatchObject({ progress: 0, achieved: false })
    expect(status.best).toBeUndefined()
  })

  it('compares the goal e1RM with the best recent set', () => {
    const status = goalStatus([workout(1_000, [set({ weightKg: 90, reps: 5 })])], EXERCISE_ID, GOAL)
    expect(status.best).toMatchObject({ weightKg: 90, reps: 5 })
    expect(status.best?.e1rmKg).toBeCloseTo(105, 6)
    expect(status.progress).toBe(100) // e1RM is above the 100 kg goal, but…
    expect(status.achieved).toBe(false) // …no set actually hit 100 kg × 1
  })

  it('is achieved by a qualifying working set and keeps the earliest date', () => {
    const status = goalStatus(
      [workout(2_000, [set({ weightKg: 105, reps: 2 })]), workout(1_000, [set({ weightKg: 100, reps: 1 })])],
      EXERCISE_ID,
      GOAL,
    )
    expect(status.achieved).toBe(true)
    expect(status.achievedAt).toBe(1_000)
    expect(status.progress).toBe(100)
  })

  it('ignores warm-up and unfinished sets when checking achievement', () => {
    const status = goalStatus(
      [workout(1_000, [set({ type: 'warmup', weightKg: 120, reps: 1 }), set({ done: false, weightKg: 120, reps: 1 })])],
      EXERCISE_ID,
      GOAL,
    )
    expect(status.achieved).toBe(false)
  })

  it('only uses the last 8 sessions for the current best', () => {
    const workouts: Workout[] = []
    for (let i = 0; i < 9; i++) {
      // Oldest session is the strongest; it should not count as the "recent" best.
      workouts.push(workout(i * DAY, [set({ weightKg: i === 0 ? 200 : 50, reps: 1 })]))
    }
    const status = goalStatus(workouts, EXERCISE_ID, GOAL)
    expect(status.best?.weightKg).toBe(50)
    expect(status.achieved).toBe(true) // achievement still checks all sessions
  })

  it('skips other exercises', () => {
    const status = goalStatus([workout(1_000, [set({ weightKg: 120, reps: 1 })], 'lib:Squat')], EXERCISE_ID, GOAL)
    expect(status.best).toBeUndefined()
    expect(status.achieved).toBe(false)
  })
})

describe('linearFit', () => {
  it('fits a straight line through the last 8 samples', () => {
    const fit = linearFit([
      { date: 0, e1rmKg: 100 },
      { date: 10 * DAY, e1rmKg: 102 },
      { date: 20 * DAY, e1rmKg: 104 },
    ])
    expect(fit).not.toBeNull()
    expect(fit!.slopePerDay).toBeCloseTo(0.2, 9)
    expect(fit!.t0).toBe(0)
    expect(fit!.intercept).toBeCloseTo(100, 6)
  })

  it('needs two distinct dates', () => {
    expect(linearFit([])).toBeNull()
    expect(linearFit([{ date: 0, e1rmKg: 100 }])).toBeNull()
    expect(
      linearFit([
        { date: 0, e1rmKg: 100 },
        { date: 0, e1rmKg: 110 },
      ]),
    ).toBeNull()
  })

  it('drops invalid samples', () => {
    const fit = linearFit([
      { date: 0, e1rmKg: Number.NaN },
      { date: 0, e1rmKg: 100 },
      { date: 10 * DAY, e1rmKg: 110 },
    ])
    expect(fit?.slopePerDay).toBeCloseTo(1, 9)
  })
})

describe('projectGoalDate', () => {
  const samples = [
    { date: 0, e1rmKg: 100 },
    { date: 10 * DAY, e1rmKg: 102 },
    { date: 20 * DAY, e1rmKg: 104 },
  ]

  it('projects the date the trend reaches the target', () => {
    const projection = projectGoalDate(samples, 110, 20 * DAY)
    expect(projection).toEqual({ kind: 'projected', date: 50 * DAY })
  })

  it('reports a flat or falling trend separately', () => {
    expect(projectGoalDate([{ date: 0, e1rmKg: 100 }, { date: 10 * DAY, e1rmKg: 99 }], 110, 10 * DAY)).toEqual({
      kind: 'not-trending',
    })
    expect(projectGoalDate([{ date: 0, e1rmKg: 100 }, { date: 10 * DAY, e1rmKg: 100 }], 110, 10 * DAY)).toEqual({
      kind: 'not-trending',
    })
  })

  it('caps far-away projections', () => {
    const slow = [
      { date: 0, e1rmKg: 100 },
      { date: DAY, e1rmKg: 100.01 },
    ]
    expect(projectGoalDate(slow, 200, DAY)).toEqual({ kind: 'too-far' })
  })

  it('treats a target already met by the trend as within reach', () => {
    expect(projectGoalDate(samples, 99, 20 * DAY)).toEqual({ kind: 'projected', date: 20 * DAY })
  })

  it('needs enough data', () => {
    expect(projectGoalDate([], 110, 0)).toEqual({ kind: 'insufficient' })
    expect(projectGoalDate([{ date: 0, e1rmKg: 100 }], 110, 0)).toEqual({ kind: 'insufficient' })
  })
})
