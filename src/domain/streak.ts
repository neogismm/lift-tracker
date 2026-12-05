// Stub — Today/navigation ticket implements. Pure, no React.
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

export function weeklyStreak(_workouts: Workout[], target: number, _now: number): StreakInfo {
  return { current: 0, best: 0, thisWeek: 0, target }
}
