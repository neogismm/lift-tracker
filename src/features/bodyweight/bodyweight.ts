// Pure helpers for the bodyweight log. No React, no store access.
import type { BodyweightEntry } from '../../domain/types'

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Local calendar date key ('YYYY-MM-DD') — never UTC, so entries follow the user's day. */
export function localDateKey(ms: number = Date.now()): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** Local midnight for a 'YYYY-MM-DD' key (NaN when malformed). */
export function dateKeyToMs(key: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return NaN
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
}

/** Calendar-safe day shift: addDaysToKey('2026-03-01', -1) → '2026-02-28'. */
export function addDaysToKey(key: string, days: number): string {
  const ms = dateKeyToMs(key)
  if (Number.isNaN(ms)) return key
  const d = new Date(ms)
  d.setDate(d.getDate() + days)
  return localDateKey(d.getTime())
}

/** "Sat, Dec 5" (+ year when not this year). */
export function formatEntryDate(key: string, now: number = Date.now()): string {
  const ms = dateKeyToMs(key)
  if (Number.isNaN(ms)) return key
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear()
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  })
}

/** The most recent measurement (entries need not be sorted). */
export function latestEntry(entries: readonly BodyweightEntry[]): BodyweightEntry | undefined {
  let latest: BodyweightEntry | undefined
  for (const entry of entries) if (!latest || entry.date > latest.date) latest = entry
  return latest
}

/** Entries from the last `days` calendar days (inclusive), oldest first. */
export function entriesSince(entries: readonly BodyweightEntry[], days: number, now: number = Date.now()): BodyweightEntry[] {
  const cutoff = addDaysToKey(localDateKey(now), -days)
  const today = localDateKey(now)
  return entries.filter((e) => e.date >= cutoff && e.date <= today).sort((a, b) => a.date.localeCompare(b.date))
}

export interface BodyweightChange {
  /** Oldest measurement in the period. */
  from: BodyweightEntry
  /** Newest measurement in the period. */
  to: BodyweightEntry
  /** to − from, in kg. */
  deltaKg: number
}

/**
 * Change between the first and last measurement of the last `days` days. Undefined when fewer than
 * two measurements fall in the period (there is nothing to compare yet).
 */
export function changeOverDays(
  entries: readonly BodyweightEntry[],
  days: number,
  now: number = Date.now(),
): BodyweightChange | undefined {
  const period = entriesSince(entries, days, now)
  if (period.length < 2) return undefined
  const from = period[0]
  const to = period[period.length - 1]
  return { from, to, deltaKg: to.weightKg - from.weightKg }
}

export interface AveragePoint {
  date: string
  /** Raw measurement for that day, kg. */
  rawKg: number
  /** Mean of all measurements in the trailing `windowDays` calendar days, kg. */
  averageKg: number
  /** How many measurements the average is based on. */
  count: number
}

/**
 * Trailing moving average, one point per measurement (oldest first). Sparse logs still average
 * every measurement in the window, so a 7-day average of entries every 2–3 days is smooth.
 */
export function movingAverage(entries: readonly BodyweightEntry[], windowDays = 7): AveragePoint[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date))
  return sorted.map((entry) => {
    const start = addDaysToKey(entry.date, -(windowDays - 1))
    const window = sorted.filter((e) => e.date >= start && e.date <= entry.date)
    return {
      date: entry.date,
      rawKg: entry.weightKg,
      averageKg: window.reduce((sum, e) => sum + e.weightKg, 0) / window.length,
      count: window.length,
    }
  })
}

/** Display value of a signed change, rounded to 0.1 in the unit it is given in. */
export function formatSignedChange(delta: number): string {
  return `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${String(Math.round(Math.abs(delta) * 10) / 10)}`
}

/** '2026-12-05' → 'Dec 5' (years only when outside the current year). */
export function formatAxisDate(key: string, now: number): string {
  const ms = dateKeyToMs(key)
  if (Number.isNaN(ms)) return key
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear()
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : '2-digit',
  })
}

/** Range presets for the trend chart. */
export const BODYWEIGHT_RANGES = [
  { value: '1M', label: '1M', days: 31 },
  { value: '3M', label: '3M', days: 92 },
  { value: '1Y', label: '1Y', days: 366 },
] as const

export type BodyweightRange = (typeof BODYWEIGHT_RANGES)[number]['value']
