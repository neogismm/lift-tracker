import { describe, expect, it } from 'vitest'
import type { BodyweightEntry } from '../../domain/types'
import {
  addDaysToKey,
  dateKeyToMs,
  entriesSince,
  formatBodyweight,
  formatGoalEta,
  formatSignedChange,
  goalProgress,
  groupByMonth,
  latestEntry,
  localDateKey,
  movingAverage,
  relativeDayLabel,
  trendChange,
  weeklyRate,
  yScale,
} from './bodyweight'

const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime() // Mon, Jun 15 2026, local noon
const today = localDateKey(NOW)
const daysAgoKey = (n: number) => addDaysToKey(today, -n)

const entry = (n: number, weightKg: number): BodyweightEntry => ({
  id: `bw-${daysAgoKey(n)}`,
  date: daysAgoKey(n),
  weightKg,
  updatedAt: NOW - n * 86_400_000,
})

describe('local date keys', () => {
  it('formats the local calendar day, not the UTC one', () => {
    expect(localDateKey(new Date(2026, 0, 1, 0, 5).getTime())).toBe('2026-01-01')
    expect(localDateKey(new Date(2026, 11, 31, 23, 59).getTime())).toBe('2026-12-31')
    expect(localDateKey(new Date(2026, 2, 8, 3, 0).getTime())).toBe('2026-03-08')
  })

  it('round-trips keys to local midnight', () => {
    const ms = dateKeyToMs('2026-12-05')
    const d = new Date(ms)
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 5, 0])
    expect(dateKeyToMs('nope')).toBeNaN()
  })

  it('shifts calendar days across month, year and DST boundaries', () => {
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDaysToKey('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDaysToKey('2026-03-29', 1)).toBe('2026-03-30') // European DST start
    expect(addDaysToKey('2024-02-28', 1)).toBe('2024-02-29')
  })
})

describe('latestEntry', () => {
  it('finds the newest entry regardless of order', () => {
    expect(latestEntry([entry(10, 84), entry(2, 81), entry(20, 85)])?.date).toBe(daysAgoKey(2))
    expect(latestEntry([])).toBeUndefined()
  })
})

describe('entriesSince', () => {
  it('keeps the trailing window, oldest first, and ignores future entries', () => {
    const entries = [entry(40, 90), entry(10, 84), entry(3, 82), entry(0, 81)]
    const future = { ...entry(0, 80), id: 'future', date: addDaysToKey(today, 2) }
    expect(entriesSince([...entries, future], 31, NOW).map((e) => e.date)).toEqual([
      daysAgoKey(10),
      daysAgoKey(3),
      daysAgoKey(0),
    ])
    expect(entriesSince(entries, 0, NOW).map((e) => e.date)).toEqual([daysAgoKey(0)])
  })
})

describe('trendChange', () => {
  it('compares the 7-day average at both ends of the period', () => {
    // 20 days ago: avg 85 (alone in its window). Today: avg of 83 (5 days ago) and 82 = 82.5.
    const change = trendChange([entry(40, 90), entry(20, 85), entry(5, 83), entry(0, 82)], 30, NOW)
    expect(change).toEqual({ deltaKg: -2.5, fromDate: daysAgoKey(20) })
  })

  it('covers everything with a null period', () => {
    expect(trendChange([entry(400, 90), entry(0, 80)], null, NOW)).toEqual({ deltaKg: -10, fromDate: daysAgoKey(400) })
  })

  it('returns undefined without two measurements in the period', () => {
    expect(trendChange([entry(40, 90), entry(0, 82)], 30, NOW)).toBeUndefined()
    expect(trendChange([], 30, NOW)).toBeUndefined()
  })
})

describe('weeklyRate', () => {
  it('fits a line through the last four weeks of weigh-ins', () => {
    // −0.1 kg a day, with noise that cancels out.
    const entries = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27].map((n, i) => entry(n, 80 + n * 0.1 + (i % 2 ? 0.2 : -0.2)))
    expect(weeklyRate(entries, NOW)).toBeCloseTo(-0.7, 1)
  })

  it('ignores weigh-ins outside the window', () => {
    expect(weeklyRate([entry(60, 100), entry(14, 81), entry(7, 80.5), entry(0, 80)], NOW)).toBeCloseTo(-0.5, 5)
  })

  it('needs three weigh-ins spanning at least a week', () => {
    expect(weeklyRate([entry(10, 81), entry(0, 80)], NOW)).toBeUndefined()
    expect(weeklyRate([entry(5, 81), entry(2, 80.5), entry(0, 80)], NOW)).toBeUndefined()
  })
})

describe('goalProgress', () => {
  it('estimates weeks to go when heading toward the goal', () => {
    expect(goalProgress(80, 78, -0.5)).toEqual({ status: 'toGo', remainingKg: 2, weeks: 4 })
    expect(goalProgress(70, 75, 0.25)).toEqual({ status: 'toGo', remainingKg: 5, weeks: 20 })
  })

  it('gives no estimate when moving away, holding steady or without a rate', () => {
    expect(goalProgress(80, 78, 0.3)).toEqual({ status: 'toGo', remainingKg: 2, weeks: undefined })
    expect(goalProgress(80, 78, -0.01)).toEqual({ status: 'toGo', remainingKg: 2, weeks: undefined })
    expect(goalProgress(80, 78, undefined)).toEqual({ status: 'toGo', remainingKg: 2, weeks: undefined })
  })

  it('counts being within 0.1 kg as reached', () => {
    expect(goalProgress(78.05, 78, -0.5)).toEqual({ status: 'reached' })
  })
})

describe('formatGoalEta', () => {
  it('reads in weeks, then months, and gives up past two years', () => {
    expect(formatGoalEta(0.5)).toBe('under a week')
    expect(formatGoalEta(1)).toBe('~1 week')
    expect(formatGoalEta(4.4)).toBe('~4 weeks')
    expect(formatGoalEta(26)).toBe('~6 months')
    expect(formatGoalEta(200)).toBeUndefined()
  })
})

describe('groupByMonth', () => {
  it('groups newest-first entries by calendar month and keeps their order', () => {
    const e = (date: string) => ({ id: `bw-${date}`, date, weightKg: 80, updatedAt: 0 })
    const groups = groupByMonth([e('2026-06-15'), e('2026-06-01'), e('2026-05-31'), e('2025-12-31')], NOW)
    expect(groups.map((g) => [g.key, g.entries.map((x) => x.date)])).toEqual([
      ['2026-06', ['2026-06-15', '2026-06-01']],
      ['2026-05', ['2026-05-31']],
      ['2025-12', ['2025-12-31']],
    ])
    expect(groups[0].label).not.toMatch(/2026/)
    expect(groups[2].label).toMatch(/2025/)
  })
})

describe('relativeDayLabel', () => {
  it('names today and yesterday, dates otherwise', () => {
    expect(relativeDayLabel(today, NOW)).toBe('Today')
    expect(relativeDayLabel(daysAgoKey(1), NOW)).toBe('Yesterday')
    expect(relativeDayLabel(daysAgoKey(2), NOW)).not.toMatch(/Today|Yesterday/)
  })
})

describe('formatBodyweight', () => {
  it('always shows one decimal, two only when they matter', () => {
    expect(formatBodyweight(82, 'kg')).toBe('82.0')
    expect(formatBodyweight(80.6, 'kg')).toBe('80.6')
    expect(formatBodyweight(80.55, 'kg')).toBe('80.55')
    expect(formatBodyweight(80.6, 'lb')).toBe('177.69')
  })
})

describe('yScale', () => {
  it('snaps the domain to even steps with a handful of ticks', () => {
    expect(yScale(76.8, 83.5)).toEqual({ lo: 76, hi: 84, ticks: [76, 78, 80, 82, 84] })
    expect(yScale(80.2, 80.9)).toEqual({ lo: 80, hi: 81, ticks: [80, 80.5, 81] })
  })
})

describe('movingAverage', () => {
  it('averages measurements in the trailing 7 calendar days', () => {
    const points = movingAverage([entry(8, 84), entry(1, 80), entry(4, 82)], 7)
    expect(points.map((p) => p.date)).toEqual([daysAgoKey(8), daysAgoKey(4), daysAgoKey(1)])
    expect(points.map((p) => p.averageKg)).toEqual([84, 83, 81]) // (84+82)/2 then (82+80)/2
    expect(points.map((p) => p.count)).toEqual([1, 2, 2])
    expect(points[0]).toMatchObject({ rawKg: 84 })
  })

  it('uses the raw value when nothing else falls in the window', () => {
    const points = movingAverage([entry(30, 90), entry(0, 81)], 7)
    expect(points.map((p) => p.averageKg)).toEqual([90, 81])
  })

  it('handles an empty log', () => {
    expect(movingAverage([], 7)).toEqual([])
  })
})

describe('formatSignedChange', () => {
  it('signs and rounds the change', () => {
    expect(formatSignedChange(1.24)).toBe('+1.2')
    expect(formatSignedChange(-0.44)).toBe('−0.4')
    expect(formatSignedChange(0)).toBe('0')
  })
})
