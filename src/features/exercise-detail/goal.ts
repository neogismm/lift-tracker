// Pure strength-goal helpers: target/next-best comparison, achieved check and projection.
// No React here so the maths is cheap to test.
import { getExerciseSessions, isWorkingSet } from '../../domain/history'
import { estimate1RM } from '../../domain/oneRepMax'
import type { ExerciseGoal, Workout, WorkoutSet } from '../../domain/types'

/** Recent sessions used for "current best" and the projection fit. */
export const RECENT_GOAL_SESSIONS = 8
/** Projections further out than this are not useful ("more than 2 years"). */
export const MAX_PROJECTION_DAYS = 730

const DAY_MS = 86_400_000
/** Float tolerance for lb → kg conversions. */
const EPS = 1e-6

/** Goal e1RM in kg. Reps outside Epley's reliable range fall back to the bar weight. */
export function goalTargetE1rm(goal: ExerciseGoal): number {
  return estimate1RM(goal.weightKg, goal.reps) ?? goal.weightKg
}

/** True when a completed working set hits at least the goal weight for at least the goal reps. */
export function setMeetsGoal(set: WorkoutSet, goal: ExerciseGoal): boolean {
  if (!set.done || !isWorkingSet(set)) return false
  return (set.weightKg ?? 0) >= goal.weightKg - EPS && (set.reps ?? 0) >= goal.reps
}

/** Best completed set from the most recent sessions, with its Epley estimate. */
export interface GoalBestSet {
  weightKg: number
  reps: number
  e1rmKg: number
  date: number
}

export interface GoalStatus {
  targetE1rmKg: number
  best?: GoalBestSet
  /** 0–100, clamped. */
  progress: number
  achieved: boolean
  /** Date of the earliest qualifying session (epoch ms). */
  achievedAt?: number
}

/** 0–100, rounded and clamped. Missing/zero values read as 0. */
export function goalProgressPercent(bestE1rmKg: number | undefined, targetE1rmKg: number): number {
  if (bestE1rmKg == null || !(bestE1rmKg > 0) || !(targetE1rmKg > 0)) return 0
  return Math.max(0, Math.min(100, Math.round((bestE1rmKg / targetE1rmKg) * 100)))
}

/**
 * Progress for one goal. The best e1RM is taken from the last `RECENT_GOAL_SESSIONS` sessions;
 * the achieved check looks at every finished session, so an old qualifying set still counts.
 */
export function goalStatus(workouts: Workout[], exerciseId: string, goal: ExerciseGoal): GoalStatus {
  const targetE1rmKg = goalTargetE1rm(goal)
  // Newest first.
  const sessions = getExerciseSessions(workouts, exerciseId)
  let best: GoalBestSet | undefined
  let achievedAt: number | undefined

  for (let i = 0; i < sessions.length; i++) {
    const session = sessions[i]
    for (const set of session.sets) {
      if (!set.done || !isWorkingSet(set)) continue
      if (setMeetsGoal(set, goal)) achievedAt = session.date // keeps the oldest qualifying date
      if (i >= RECENT_GOAL_SESSIONS) continue
      const e1rmKg = estimate1RM(set.weightKg ?? 0, set.reps ?? 0)
      if (e1rmKg != null && (!best || e1rmKg > best.e1rmKg + EPS)) {
        best = { weightKg: set.weightKg ?? 0, reps: set.reps ?? 0, e1rmKg, date: session.date }
      }
    }
  }

  return { targetE1rmKg, best, progress: goalProgressPercent(best?.e1rmKg, targetE1rmKg), achieved: achievedAt != null, achievedAt }
}

// ---------- projection ----------

export interface TrendSample {
  /** Epoch ms. */
  date: number
  /** Best e1RM of that session, kg. */
  e1rmKg: number
}

export interface TrendFit {
  /** kg per day. */
  slopePerDay: number
  /** Fitted e1RM at `t0`, kg. */
  intercept: number
  t0: number
}

/** Keep the most recent samples, oldest first. */
function recentSamples(samples: TrendSample[]): TrendSample[] {
  return samples
    .filter((s) => Number.isFinite(s.date) && Number.isFinite(s.e1rmKg) && s.e1rmKg > 0)
    .sort((a, b) => a.date - b.date)
    .slice(-RECENT_GOAL_SESSIONS)
}

/**
 * Least-squares fit of e1RM against time over the most recent sessions.
 * Returns null with fewer than two samples or when every sample shares a date.
 */
export function linearFit(samples: TrendSample[]): TrendFit | null {
  const recent = recentSamples(samples)
  if (recent.length < 2) return null
  const t0 = recent[0].date
  const xs = recent.map((s) => (s.date - t0) / DAY_MS)
  const ys = recent.map((s) => s.e1rmKg)
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length
  let numerator = 0
  let denominator = 0
  for (let i = 0; i < xs.length; i++) {
    numerator += (xs[i] - meanX) * (ys[i] - meanY)
    denominator += (xs[i] - meanX) ** 2
  }
  if (!(denominator > 0)) return null
  const slopePerDay = numerator / denominator
  return { slopePerDay, intercept: meanY - slopePerDay * meanX, t0 }
}

export type GoalProjection =
  | { kind: 'projected'; date: number }
  | { kind: 'not-trending' }
  | { kind: 'too-far' }
  | { kind: 'insufficient' }

/**
 * When the fitted e1RM line reaches `targetE1rmKg`.
 * Non-positive slopes are reported separately; dates beyond `MAX_PROJECTION_DAYS` are capped,
 * and a target already met by the trend resolves to `now`.
 */
export function projectGoalDate(samples: TrendSample[], targetE1rmKg: number, now: number): GoalProjection {
  const fit = linearFit(samples)
  if (!fit || !(targetE1rmKg > 0)) return { kind: 'insufficient' }
  if (!(fit.slopePerDay > 0)) return { kind: 'not-trending' }
  const days = (targetE1rmKg - fit.intercept) / fit.slopePerDay
  const date = fit.t0 + days * DAY_MS
  if (date <= now) return { kind: 'projected', date: now }
  if (date > now + MAX_PROJECTION_DAYS * DAY_MS) return { kind: 'too-far' }
  return { kind: 'projected', date }
}
