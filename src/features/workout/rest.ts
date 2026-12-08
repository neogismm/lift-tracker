// Rest timer rules (pure). The timer itself is wall-clock based: see useRestTimer.
import type { ExerciseMeta, SetType, Settings } from '../../domain/types'
import { formatDuration } from '../../domain/units'

export const DEFAULT_REST_SECONDS = 120

/** Choices offered in settings and the exercise menu; 0 = off. */
export const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300] as const

/** Seconds to rest after a set of this exercise; 0 = no timer. */
export function restSecondsFor(settings: Pick<Settings, 'restSeconds'>, meta?: Pick<ExerciseMeta, 'restSeconds'>): number {
  const v = meta?.restSeconds ?? settings.restSeconds ?? DEFAULT_REST_SECONDS
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0
}

/** Drop sets go straight into the next set, so they never start the timer. */
export function startsRest(type: SetType): boolean {
  return type !== 'drop'
}

/** "Off", "45 s", "2:00". */
export function formatRest(seconds: number): string {
  if (!(seconds > 0)) return 'Off'
  return seconds < 60 ? `${seconds} s` : formatDuration(seconds)
}

export interface RestState {
  /** Wall-clock end (ms epoch). */
  endsAt: number
  /** Full length in seconds, for the progress ring (grows with +15). */
  totalSeconds: number
}

/** Seconds left (never negative). */
export function restRemaining(rest: RestState, now: number): number {
  return Math.max(0, (rest.endsAt - now) / 1000)
}

/** Shift the end by `deltaSeconds`; never ends before `now`. The ring grows if the rest got longer. */
export function adjustRest(rest: RestState, deltaSeconds: number, now: number): RestState {
  const endsAt = Math.max(now, rest.endsAt + deltaSeconds * 1000)
  const remaining = (endsAt - now) / 1000
  return { endsAt, totalSeconds: Math.max(rest.totalSeconds, Math.ceil(remaining)) }
}
