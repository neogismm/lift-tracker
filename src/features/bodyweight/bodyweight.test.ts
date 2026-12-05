import { describe, expect, it } from 'vitest'
import type { BodyweightEntry } from '../../domain/types'
import {
  addDaysToKey,
  changeOverDays,
  dateKeyToMs,
  entriesSince,
  formatSignedChange,
  latestEntry,
  localDateKey,
  movingAverage,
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

describe('changeOverDays', () => {
  it('compares the first and last measurement in the period', () => {
    const change = changeOverDays([entry(40, 90), entry(20, 85), entry(5, 83), entry(0, 82)], 30, NOW)
    expect(change).toMatchObject({ deltaKg: -3 })
    expect(change!.from.date).toBe(daysAgoKey(20))
    expect(change!.to.date).toBe(daysAgoKey(0))
  })

  it('returns undefined without two measurements in the period', () => {
    expect(changeOverDays([entry(40, 90), entry(0, 82)], 30, NOW)).toBeUndefined()
    expect(changeOverDays([], 30, NOW)).toBeUndefined()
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
