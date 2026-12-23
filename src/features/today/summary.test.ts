import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../../domain/defaults'
import type { Routine, Workout } from '../../domain/types'
import {
  doneSetCount,
  formatAgo,
  formatDay,
  formatMinutes,
  partOfDay,
  pickRoutine,
  recentWorkouts,
  startOfWeek,
  targetLabel,
  trainedDaysThisWeek,
  weeklyTargetOf,
  workoutsThisWeek,
} from './summary'

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()

function workout(id: string, startedAt: number, extra: Partial<Workout> = {}): Workout {
  return { id, name: id, startedAt, endedAt: startedAt + 3_600_000, exercises: [], updatedAt: startedAt, ...extra }
}

const routine = (id: string, extra: Partial<Routine> = {}): Routine => ({
  id,
  name: id,
  days: [],
  createdAt: 0,
  updatedAt: 0,
  ...extra,
})

describe('week', () => {
  // 2026-12-05 is a Saturday.
  const sat = at(2026, 12, 5, 20)

  it('starts on Monday at local midnight', () => {
    expect(new Date(startOfWeek(sat)).getDay()).toBe(1)
    expect(startOfWeek(sat)).toBe(new Date(2026, 10, 30).getTime())
    // Sunday belongs to the week that started the previous Monday.
    expect(startOfWeek(at(2026, 12, 6, 23))).toBe(new Date(2026, 10, 30).getTime())
    // Monday is its own week start.
    expect(startOfWeek(at(2026, 11, 30, 0))).toBe(new Date(2026, 10, 30).getTime())
  })

  it('counts finished workouts Mon–Sun only', () => {
    const ws = [
      workout('sun-before', at(2026, 11, 29, 23)),
      workout('mon', at(2026, 11, 30, 0)),
      workout('wed', at(2026, 12, 2)),
      workout('wed2', at(2026, 12, 2, 18)),
      workout('active', at(2026, 12, 5), { endedAt: undefined }),
      workout('next-mon', at(2026, 12, 7, 6)),
    ]
    expect(workoutsThisWeek(ws, sat).map((w) => w.id)).toEqual(['mon', 'wed', 'wed2'])
    expect(trainedDaysThisWeek(ws, sat)).toEqual([true, false, true, false, false, false, false])
  })
})

describe('weeklyTargetOf', () => {
  it('defaults, rounds and clamps to 1–7', () => {
    expect(weeklyTargetOf(defaultSettings())).toBe(3)
    expect(weeklyTargetOf({ ...defaultSettings(), weeklyTarget: 5 })).toBe(5)
    expect(weeklyTargetOf({ ...defaultSettings(), weeklyTarget: 0 })).toBe(1)
    expect(weeklyTargetOf({ ...defaultSettings(), weeklyTarget: 9 })).toBe(7)
    expect(weeklyTargetOf({ ...defaultSettings(), weeklyTarget: 4.6 })).toBe(5)
    expect(weeklyTargetOf({ ...defaultSettings(), weeklyTarget: Number.NaN })).toBe(3)
  })
})

describe('recentWorkouts', () => {
  it('returns the newest finished workouts', () => {
    const ws = Array.from({ length: 8 }, (_, i) => workout(`w${i}`, i * 1000))
    ws.push(workout('active', 99_999, { endedAt: undefined }))
    expect(recentWorkouts(ws, 5).map((w) => w.id)).toEqual(['w7', 'w6', 'w5', 'w4', 'w3'])
  })
})

describe('doneSetCount', () => {
  it('counts completed sets across exercises', () => {
    const w = workout('w', 0, {
      exercises: [
        { id: 'e1', exerciseId: 'x', sets: [{ id: 's1', type: 'warmup', done: true }, { id: 's2', type: 'working', done: true }] },
        { id: 'e2', exerciseId: 'y', sets: [{ id: 's3', type: 'working', done: false }, { id: 's4', type: 'working', done: true }] },
      ],
    })
    expect(doneSetCount(w)).toBe(3)
  })
})

describe('pickRoutine', () => {
  const a = routine('a')
  const b = routine('b')
  const archived = routine('z', { archived: true })

  it('prefers the active routine', () => {
    expect(pickRoutine({ ...defaultSettings(), activeRoutineId: 'b' }, [a, b], [])).toBe(b)
  })
  it('falls back to the most recently used, then the first', () => {
    const ws = [workout('w1', 2, { routineId: 'b' }), workout('w0', 1, { routineId: 'a' })]
    expect(pickRoutine(defaultSettings(), [a, b], ws)).toBe(b)
    expect(pickRoutine({ ...defaultSettings(), activeRoutineId: 'gone' }, [a, b], [])).toBe(a)
  })
  it('skips archived routines', () => {
    expect(pickRoutine({ ...defaultSettings(), activeRoutineId: 'z' }, [archived, a], [])).toBe(a)
    expect(pickRoutine(defaultSettings(), [archived], [])).toBeUndefined()
  })
})

describe('formatting', () => {
  it('labels targets', () => {
    expect(targetLabel({ sets: 3, repMin: 5, repMax: 10 })).toBe('3 × 5–10')
    expect(targetLabel({ sets: 3, repMin: 8, repMax: 8 })).toBe('3 × 8')
    expect(targetLabel({ sets: 3, repMin: 0, repMax: 0, targetSeconds: 60 })).toBe('3 × 60 s')
    expect(targetLabel({ sets: 1, repMin: 0, repMax: 0 })).toBe('1 set')
    expect(targetLabel({ sets: 2, repMin: 0, repMax: 0 })).toBe('2 sets')
  })
  it('formats durations in minutes', () => {
    expect(formatMinutes(45 * 60_000)).toBe('45 min')
    expect(formatMinutes(65 * 60_000)).toBe('1h 5m')
    expect(formatMinutes(120 * 60_000)).toBe('2h')
    expect(formatMinutes(-5)).toBe('0 min')
  })
  it('formats days relative to now', () => {
    const now = at(2026, 12, 5, 9)
    expect(formatDay(at(2026, 12, 5, 7), now)).toBe('Today')
    expect(formatDay(at(2026, 12, 4, 23), now)).toBe('Yesterday')
    expect(formatDay(at(2026, 11, 30), now, 'en-US')).toBe('Mon, Nov 30')
    expect(formatDay(at(2025, 11, 30), now, 'en-US')).toBe('Sun, Nov 30, 2025')
    expect(formatAgo(at(2026, 12, 5, 1), now)).toBe('today')
    expect(formatAgo(at(2026, 12, 2), now)).toBe('3 days ago')
    expect(formatAgo(at(2026, 11, 14), now)).toBe('3 weeks ago')
  })
})

describe('partOfDay', () => {
  it('greets with the same part of the day that names the workout', () => {
    expect([4, 11, 12, 16, 17, 23].map((h) => partOfDay(at(2026, 12, 5, h)))).toEqual([
      'evening',
      'morning',
      'afternoon',
      'afternoon',
      'evening',
      'evening',
    ])
  })
})
