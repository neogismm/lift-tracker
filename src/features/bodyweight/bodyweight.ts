// Pure helpers for the bodyweight log. No React, no store access.
import type { BodyweightEntry, Unit } from '../../domain/types'
import { displayWeight, formatNumber, readableWeight, round, unitToKg } from '../../domain/units'
import { parseDecimal } from '../workout/logic'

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

/** A weigh-in or goal in `unit`: one decimal always ("82.0", "80.6"), two only when they carry information. */
export function formatBodyweight(kg: number, unit: Unit): string {
  const v = readableWeight(kg, unit)
  return round(v, 1) === v ? v.toFixed(1) : formatNumber(v)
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

/** "Today", "Yesterday", or "Sat, Dec 5". */
export function relativeDayLabel(key: string, now: number = Date.now()): string {
  const today = localDateKey(now)
  if (key === today) return 'Today'
  if (key === addDaysToKey(today, -1)) return 'Yesterday'
  return formatEntryDate(key, now)
}

export interface TrendChange {
  /** Trend (7-day average) at the newest measurement minus the trend at the oldest one in the period, kg. */
  deltaKg: number
  /** Oldest measurement in the period. */
  fromDate: string
}

/**
 * How much the 7-day trend moved over the last `days` days (null = all time). Uses the average, not
 * single weigh-ins, so one salty dinner doesn't swing the number. Undefined with fewer than two
 * measurements in the period.
 */
export function trendChange(
  entries: readonly BodyweightEntry[],
  days: number | null,
  now: number = Date.now(),
): TrendChange | undefined {
  const points = trendInPeriod(entries, days, now)
  if (points.length < 2) return undefined
  return { deltaKg: points[points.length - 1].averageKg - points[0].averageKg, fromDate: points[0].date }
}

/** Moving-average points whose measurement falls in the last `days` days (null = all), oldest first. */
export function trendInPeriod(entries: readonly BodyweightEntry[], days: number | null, now: number = Date.now()): AveragePoint[] {
  const today = localDateKey(now)
  const cutoff = days == null ? '' : addDaysToKey(today, -days)
  return movingAverage(entries).filter((p) => p.date >= cutoff && p.date <= today)
}

/**
 * Rate of change over the last `days` days in kg per week: the least-squares slope through every
 * measurement, so it doesn't hinge on the first and last weigh-in. Undefined with fewer than three
 * measurements or when they span less than a week.
 */
export function weeklyRate(entries: readonly BodyweightEntry[], now: number = Date.now(), days = 28): number | undefined {
  const period = entriesSince(entries, days, now)
  if (period.length < 3) return undefined
  const xs = period.map((e) => Math.round(dateKeyToMs(e.date) / DAY_MS))
  if (xs[xs.length - 1] - xs[0] < 7) return undefined
  const ys = period.map((e) => e.weightKg)
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = ys.reduce((a, b) => a + b, 0) / ys.length
  let num = 0
  let den = 0
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my)
    den += (xs[i] - mx) ** 2
  }
  return den === 0 ? undefined : (num / den) * 7
}

const DAY_MS = 86_400_000
/** Below this many kg a week the weight is holding steady: no goal estimate. */
const STEADY_KG_PER_WEEK = 0.05
/** Within this many kg of the goal counts as reached. */
const GOAL_REACHED_KG = 0.1

export type GoalProgress =
  | { status: 'reached' }
  /** `weeks` is undefined when the trend isn't heading toward the goal (or is flat). */
  | { status: 'toGo'; remainingKg: number; weeks?: number }

/** Distance to the goal from `currentKg`, and how long it takes at `ratePerWeekKg` (when heading there). */
export function goalProgress(currentKg: number, goalKg: number, ratePerWeekKg: number | undefined): GoalProgress {
  const remaining = goalKg - currentKg
  if (Math.abs(remaining) < GOAL_REACHED_KG) return { status: 'reached' }
  const heading = ratePerWeekKg != null && Math.abs(ratePerWeekKg) >= STEADY_KG_PER_WEEK && Math.sign(ratePerWeekKg) === Math.sign(remaining)
  return { status: 'toGo', remainingKg: Math.abs(remaining), weeks: heading ? remaining / ratePerWeekKg : undefined }
}

/** "under a week", "~3 weeks", "~4 months"; undefined past two years (not a useful estimate). */
export function formatGoalEta(weeks: number): string | undefined {
  if (!(weeks >= 0) || weeks > 104) return undefined
  if (weeks < 1) return 'under a week'
  if (weeks < 9) return `~${Math.round(weeks)} week${Math.round(weeks) === 1 ? '' : 's'}`
  return `~${Math.round(weeks / 4.345)} months`
}

export interface MonthGroup {
  /** 'YYYY-MM'. */
  key: string
  /** "December", or "December 2025" outside the current year. */
  label: string
  entries: BodyweightEntry[]
}

/** Entries (newest first) grouped into calendar months, keeping their order. */
export function groupByMonth(entries: readonly BodyweightEntry[], now: number = Date.now()): MonthGroup[] {
  const groups: MonthGroup[] = []
  const thisYear = new Date(now).getFullYear()
  for (const entry of entries) {
    const key = entry.date.slice(0, 7)
    let group = groups[groups.length - 1]
    if (!group || group.key !== key) {
      const ms = dateKeyToMs(`${key}-01`)
      const year = new Date(ms).getFullYear()
      const label = Number.isNaN(ms)
        ? key
        : new Date(ms).toLocaleDateString(undefined, { month: 'long', year: year === thisYear ? undefined : 'numeric' })
      group = { key, label, entries: [] }
      groups.push(group)
    }
    group.entries.push(entry)
  }
  return groups
}

/** Chart y axis: Y domain on whole steps of 0.5/1/2/5/10 so there are 3–6 evenly spaced ticks. */
export function yScale(min: number, max: number): { lo: number; hi: number; ticks: number[] } {
  const span = Math.max(max - min, 1)
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => span / s <= 5) ?? 100
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100)
  return { lo, hi, ticks }
}

/** Range presets for the trend chart (`days: null` = everything). */
export const BODYWEIGHT_RANGES = [
  { value: '1M', label: '1M', days: 31 },
  { value: '3M', label: '3M', days: 92 },
  { value: '6M', label: '6M', days: 183 },
  { value: '1Y', label: '1Y', days: 366 },
  { value: 'all', label: 'All', days: null },
] as const

export type BodyweightRange = (typeof BODYWEIGHT_RANGES)[number]['value']

/** Accepted weigh-ins, kg. Anything outside is a typo (a missing decimal point, the wrong unit). */
export const MIN_BODYWEIGHT_KG = 20
export const MAX_BODYWEIGHT_KG = 500

/** Keypad text → kg, or the message to show. */
export function parseWeightText(text: string, unit: Unit): { kg: number; display: number } | { error: string } {
  const n = parseDecimal(text)
  const lo = Math.ceil(displayWeight(MIN_BODYWEIGHT_KG, unit))
  const hi = Math.floor(displayWeight(MAX_BODYWEIGHT_KG, unit))
  if (n == null) return { error: 'Enter your weight' }
  if (n < lo || n > hi) return { error: `Enter a weight between ${lo} and ${hi} ${unit}` }
  return { kg: unitToKg(n, unit), display: n }
}
