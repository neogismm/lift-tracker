// Pure helpers for the Today screen.
import { DEFAULT_WEEKLY_TARGET, startOfWeek } from '../../domain/streak'
import { formatNumber } from '../../domain/units'
import type { Routine, RoutineExercise, Settings, Workout } from '../../domain/types'

const DAY = 86_400_000

export { startOfWeek }

function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Whole calendar days from `ts` to `now` (local time; DST-safe via rounding). */
function calendarDaysBetween(ts: number, now: number): number {
  return Math.round((startOfDay(now) - startOfDay(ts)) / DAY)
}

/** The user's weekly workout target, clamped to the 1–7 range the Today sheet offers. */
export function weeklyTargetOf(settings: Settings): number {
  const t = settings.weeklyTarget
  if (typeof t !== 'number' || !Number.isFinite(t)) return DEFAULT_WEEKLY_TARGET
  return Math.min(7, Math.max(1, Math.round(t)))
}

/** Finished workouts started this week (Mon–Sun, local time). */
export function workoutsThisWeek(workouts: Workout[], now: number): Workout[] {
  const from = startOfWeek(now)
  const to = new Date(from)
  to.setDate(to.getDate() + 7)
  return workouts.filter((w) => w.endedAt != null && w.startedAt >= from && w.startedAt < to.getTime())
}

/** For each weekday Mon..Sun: whether a finished workout was started that day. */
export function trainedDaysThisWeek(workouts: Workout[], now: number): boolean[] {
  const days = Array.from({ length: 7 }, () => false)
  for (const w of workoutsThisWeek(workouts, now)) days[(new Date(w.startedAt).getDay() + 6) % 7] = true
  return days
}

/** Most recent finished workouts, newest first. */
export function recentWorkouts(workouts: Workout[], limit = 5): Workout[] {
  return workouts
    .filter((w) => w.endedAt != null)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, limit)
}

/** Completed sets of any type. */
export function doneSetCount(workout: Workout): number {
  return workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0)
}

/**
 * Routine to feature on Today: the active one if it still exists and isn't archived,
 * otherwise the routine used most recently, otherwise the first one.
 */
export function pickRoutine(settings: Settings, routines: Routine[], workouts: Workout[]): Routine | undefined {
  const live = routines.filter((r) => !r.archived)
  const active = live.find((r) => r.id === settings.activeRoutineId)
  if (active) return active
  const lastUsed = [...workouts]
    .sort((a, b) => b.startedAt - a.startedAt)
    .find((w) => w.routineId && live.some((r) => r.id === w.routineId))
  return live.find((r) => r.id === lastUsed?.routineId) ?? live[0]
}

/** Most recent finished workout of a routine day. */
export function lastDoneOfDay(workouts: Workout[], routineId: string, dayId: string): Workout | undefined {
  return recentWorkouts(
    workouts.filter((w) => w.routineId === routineId && w.routineDayId === dayId),
    1,
  )[0]
}

/** "3 × 5–10", "3 × 8", "3 × 60 s", "1 set". */
export function targetLabel(re: Pick<RoutineExercise, 'sets' | 'repMin' | 'repMax' | 'targetSeconds'>): string {
  const sets = `${re.sets} ×`
  if (re.targetSeconds) return `${sets} ${formatNumber(re.targetSeconds)} s`
  if (re.repMin > 0 && re.repMax > re.repMin) return `${sets} ${re.repMin}–${re.repMax}`
  const reps = Math.max(re.repMin || 0, re.repMax || 0)
  if (reps > 0) return `${sets} ${reps}`
  return re.sets === 1 ? '1 set' : `${re.sets} sets`
}

/** "45 min", "1h 5m", "2h". */
export function formatMinutes(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

/** "Today", "Yesterday", "Mon, Nov 30", "Mon, Nov 30, 2025" (other years). */
export function formatDay(ts: number, now: number, locale?: string): string {
  const diffDays = calendarDaysBetween(ts, now)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  const sameYear = new Date(ts).getFullYear() === new Date(now).getFullYear()
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(ts)
}

/** "today", "yesterday", "3 days ago", "2 weeks ago". */
export function formatAgo(ts: number, now: number): string {
  const days = calendarDaysBetween(ts, now)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`
  return `${Math.floor(days / 30)} months ago`
}

/** By local hour; the greeting and the name of a new workout both use it. */
export function partOfDay(now: number): 'morning' | 'afternoon' | 'evening' {
  const h = new Date(now).getHours()
  if (h >= 5 && h < 12) return 'morning'
  return h >= 12 && h < 17 ? 'afternoon' : 'evening'
}

/** Short greeting for the header. */
export const greeting = (now: number) => `Good ${partOfDay(now)}`
