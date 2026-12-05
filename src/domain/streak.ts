// Weekly streaks. Pure, no React. Weeks are Monday–Sunday in local time.
import type { Workout } from './types'

export const DEFAULT_WEEKLY_TARGET = 3

export interface StreakInfo {
  /** Consecutive weeks (Mon–Sun, local time) that met `target`, ending with the current week if it already
   *  meets it, otherwise ending with last week. */
  current: number
  /** Longest such run ever. */
  best: number
  /** Finished workouts in the current week. */
  thisWeek: number
  target: number
}

const DAY = 86_400_000

/**
 * Local midnight of the Monday that starts the week containing `ts`.
 * Uses calendar setters (not millisecond arithmetic) so DST changes are handled.
 */
export function startOfWeek(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** Days since 1970-01-01 for the local calendar date containing `ts` (DST-safe). */
function localDayNumber(ts: number): number {
  const d = new Date(ts)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}

/** Monday-based week number: the day number of that week's Monday. Consecutive weeks differ by 7. */
function weekNumber(ts: number): number {
  return localDayNumber(startOfWeek(ts))
}

function safeTarget(target: number): number {
  return Number.isFinite(target) && target >= 1 ? Math.floor(target) : DEFAULT_WEEKLY_TARGET
}

export function weeklyStreak(workouts: Workout[], target: number, now: number): StreakInfo {
  const goal = safeTarget(target)
  const counts = new Map<number, number>()
  for (const w of workouts) {
    if (w.endedAt == null) continue
    const week = weekNumber(w.startedAt)
    counts.set(week, (counts.get(week) ?? 0) + 1)
  }

  const thisWeekKey = weekNumber(now)
  const thisWeek = counts.get(thisWeekKey) ?? 0
  const met = new Set<number>()
  for (const [week, count] of counts) if (count >= goal) met.add(week)

  // This week counts only once it reaches the target; otherwise the run ends last week.
  let current = 0
  for (let week = met.has(thisWeekKey) ? thisWeekKey : thisWeekKey - 7; met.has(week); week -= 7) current++

  // Longest run ever: consecutive week numbers (gaps of 7) that met the target.
  const weeks = [...met].sort((a, b) => a - b)
  let best = 0
  let run = 0
  let prev: number | undefined
  for (const week of weeks) {
    run = prev != null && week === prev + 7 ? run + 1 : 1
    best = Math.max(best, run)
    prev = week
  }

  return { current, best, thisWeek, target: goal }
}
