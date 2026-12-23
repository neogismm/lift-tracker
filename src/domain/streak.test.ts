import { describe, expect, it } from 'vitest'
import type { Workout } from './types'
import { changeWeeklyTarget, DEFAULT_WEEKLY_TARGET, weeklyStreak } from './streak'

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime()

function workout(id: string, startedAt: number, finished = true): Workout {
  return {
    id,
    name: id,
    startedAt,
    endedAt: finished ? startedAt + 3_600_000 : undefined,
    exercises: [],
    updatedAt: startedAt,
  }
}

describe('weeklyStreak', () => {
  // 2026-11-30 is a Monday.
  const mon = at(2026, 11, 30, 12)

  it('returns zeros for no workouts', () => {
    expect(weeklyStreak([], 3, mon)).toEqual({ current: 0, best: 0, thisWeek: 0, target: 3 })
  })

  it('ignores workouts that are still in progress', () => {
    const ws = [workout('done', at(2026, 11, 23, 18)), workout('active', at(2026, 11, 30, 8), false)]
    expect(weeklyStreak(ws, 1, mon)).toEqual({ current: 1, best: 1, thisWeek: 0, target: 1 })
  })

  it('separates Sunday night from Monday morning', () => {
    // Sunday 23:30 belongs to the previous Mon–Sun week; Monday 00:30 starts the current one.
    const ws = [workout('sun', at(2026, 11, 29, 23, 30)), workout('monday', at(2026, 11, 30, 0, 30))]
    expect(weeklyStreak(ws, 1, mon)).toEqual({ current: 2, best: 2, thisWeek: 1, target: 1 })
  })

  it('counts the current week only once it meets the target', () => {
    const ws = [workout('last-mon', at(2026, 11, 23, 9)), workout('last-wed', at(2026, 11, 25, 9)), workout('this-mon', at(2026, 11, 30, 9))]
    // The current week is short of 2, so the run ends with last week.
    expect(weeklyStreak(ws, 2, mon)).toEqual({ current: 1, best: 1, thisWeek: 1, target: 2 })
    expect(weeklyStreak(ws, 3, mon)).toEqual({ current: 0, best: 0, thisWeek: 1, target: 3 })
  })

  it('stops the current streak at a gap', () => {
    const ws = [
      workout('nov30', at(2026, 11, 30, 9)),
      workout('dec1', at(2026, 12, 1, 9)),
      workout('dec7', at(2026, 12, 7, 9)),
      workout('dec21', at(2026, 12, 21, 9)),
      workout('dec28', at(2026, 12, 28, 9)),
    ]
    const now = at(2026, 12, 28, 12)
    expect(weeklyStreak(ws, 1, now)).toEqual({ current: 2, best: 2, thisWeek: 1, target: 1 })
  })

  it('keeps the best streak from an older run', () => {
    const ws = [
      workout('a', at(2026, 10, 5, 9)),
      workout('b', at(2026, 10, 12, 9)),
      workout('c', at(2026, 10, 19, 9)),
      workout('now', at(2026, 11, 30, 9)),
    ]
    expect(weeklyStreak(ws, 1, mon)).toEqual({ current: 1, best: 3, thisWeek: 1, target: 1 })
  })

  it('recomputes the streak when the target changes', () => {
    const ws = [
      // current week: 2
      workout('this-1', at(2026, 11, 30, 9)),
      workout('this-2', at(2026, 12, 2, 9)),
      // last week: 2
      workout('last-1', at(2026, 11, 24, 9)),
      workout('last-2', at(2026, 11, 26, 9)),
      // two weeks ago: 1
      workout('older-1', at(2026, 11, 17, 9)),
    ]
    expect(weeklyStreak(ws, 1, mon)).toEqual({ current: 3, best: 3, thisWeek: 2, target: 1 })
    expect(weeklyStreak(ws, 2, mon)).toEqual({ current: 2, best: 2, thisWeek: 2, target: 2 })
    expect(weeklyStreak(ws, 3, mon)).toEqual({ current: 0, best: 0, thisWeek: 2, target: 3 })
  })

  it('falls back to the default target for invalid values', () => {
    expect(weeklyStreak([], 0, mon).target).toBe(DEFAULT_WEEKLY_TARGET)
    expect(weeklyStreak([], Number.NaN, mon).target).toBe(DEFAULT_WEEKLY_TARGET)
  })

  it('crosses a DST change without breaking the week count', () => {
    // US DST starts 2026-03-08 and EU DST 2026-03-29; calendar math must not assume 7 × 24 h.
    const ws = [2, 9, 16, 23].map((day, i) => workout(`w${i}`, at(2026, 3, day, 12)))
    expect(weeklyStreak(ws, 1, at(2026, 3, 23, 12))).toEqual({ current: 4, best: 4, thisWeek: 1, target: 1 })
  })
})

describe('changing the weekly target', () => {
  // Mondays: 16, 23, 30 Nov and 7 Dec 2026. One workout in each week, a target of 1.
  const workouts = [16, 23, 30].map((d) => workout(`nov${d}`, at(2026, 11, d))).concat(workout('dec7', at(2026, 12, 7)))
  const now = at(2026, 12, 9)

  it('keeps earlier weeks on the target they were trained under', () => {
    expect(weeklyStreak(workouts, 1, now).current).toBe(4)
    const patch = changeWeeklyTarget({ weeklyTarget: 1 }, 3, now)
    expect(patch).toEqual({ weeklyTarget: 3, pastWeeklyTargets: [{ target: 1, until: '2026-12-07' }] })
    // This week is judged by the new target, so the run ends last week instead of vanishing.
    expect(weeklyStreak(workouts, 3, now, patch.pastWeeklyTargets)).toEqual({ current: 3, best: 3, thisWeek: 1, target: 3 })
  })

  it('records one change per week, and none when nothing changes', () => {
    const first = changeWeeklyTarget({ weeklyTarget: 1 }, 3, now)
    const second = changeWeeklyTarget(first, 5, at(2026, 12, 13, 23))
    expect(second).toEqual({ weeklyTarget: 5, pastWeeklyTargets: first.pastWeeklyTargets })
    const nextWeek = changeWeeklyTarget(second, 2, at(2026, 12, 14, 1))
    expect(nextWeek.pastWeeklyTargets).toEqual([{ target: 1, until: '2026-12-07' }, { target: 5, until: '2026-12-14' }])
    expect(changeWeeklyTarget({ weeklyTarget: 3 }, 3, now)).toEqual({ weeklyTarget: 3 })
  })

  it('assumes the default target for someone who never set one', () => {
    expect(changeWeeklyTarget({}, 5, now).pastWeeklyTargets).toEqual([{ target: DEFAULT_WEEKLY_TARGET, until: '2026-12-07' }])
  })

  it('ignores damaged entries', () => {
    expect(weeklyStreak(workouts, 1, now, [{ target: 9, until: 'soon' }]).current).toBe(4)
  })
})
