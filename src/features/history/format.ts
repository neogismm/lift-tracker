// Display helpers shared by History and Exercise detail.
import type { PersonalRecord, PRKind } from '../../domain/analytics'
import { displayWeight, distanceUnit, formatDistance, formatDuration, formatNumber, formatWhole, readableWeight } from '../../domain/units'
import type { ExerciseKind, Unit, WorkoutSet } from '../../domain/types'

const sameYear = (ms: number) => new Date(ms).getFullYear() === new Date().getFullYear()

/** "Thu, Dec 3" (+ year when not this year). */
export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: sameYear(ms) ? undefined : 'numeric',
  })
}

/** "Dec 3" (+ year when not this year). */
export function formatShortDate(ms: number, withYear = !sameYear(ms)): string {
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: withYear ? '2-digit' : undefined })
}

/** "December 2026" */
export function formatMonth(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

/** 3_900_000 → "1h 5m", 2_700_000 → "45m" */
export function formatElapsed(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 60) return `${min} min`
  return min % 60 === 0 ? `${min / 60}h` : `${Math.floor(min / 60)}h ${min % 60}m`
}

/** Whole numbers with thousands separators: 12345.6 kg → "12,346 kg". */
export function formatVolume(kg: number, unit: Unit): string {
  return `${formatWhole(displayWeight(kg, unit))} ${unit}`
}

/** "60 kg", "+10 kg" (signed for bodyweight added/assisted load). */
export function formatLoad(kg: number, unit: Unit, signed = false, decimals = 2): string {
  const v = formatNumber(readableWeight(kg, unit), decimals)
  return `${signed && kg > 0 ? '+' : ''}${v.replace('-', '−')} ${unit}`
}

/** Pace in seconds per display distance unit (km or mi). */
export function paceInUnit(secPerKm: number, unit: Unit): number {
  return unit === 'kg' ? secPerKm : secPerKm * KM_PER_MI
}

const KM_PER_MI = 1.609344

export function formatPace(secPerKm: number, unit: Unit): string {
  return `${formatDuration(paceInUnit(secPerKm, unit))} /${distanceUnit(unit)}`
}

export const PR_LABEL: Record<PRKind, string> = {
  weight: 'Heaviest',
  e1rm: 'Best e1RM',
  reps: 'Most reps',
  volume: 'Most volume',
  duration: 'Longest hold',
  distance: 'Longest distance',
  pace: 'Fastest pace',
}

export function recordLabel(r: PersonalRecord, kind?: ExerciseKind): string {
  return r.kind === 'weight' && kind === 'bodyweight_reps' ? 'Most added weight' : PR_LABEL[r.kind]
}

export const PR_SHORT: Record<PRKind, string> = {
  weight: 'Weight',
  e1rm: 'e1RM',
  reps: 'Reps',
  volume: 'Volume',
  duration: 'Hold',
  distance: 'Distance',
  pace: 'Pace',
}

/** Main value of a record, in the user's unit. `set` adds context (reps / load) when known. */
export function formatRecordValue(r: PersonalRecord, unit: Unit, set?: WorkoutSet, kind?: ExerciseKind): string {
  switch (r.kind) {
    case 'weight': {
      const load = formatLoad(r.value, unit, kind === 'bodyweight_reps')
      return set?.reps ? `${load} × ${set.reps}` : load
    }
    case 'e1rm':
      return formatLoad(r.value, unit, false, 1)
    case 'volume':
      return formatVolume(r.value, unit)
    case 'reps':
      return set?.weightKg ? `${r.value} @ ${formatLoad(set.weightKg, unit, true)}` : `${r.value} reps`
    case 'duration':
      return formatDuration(r.value)
    case 'distance':
      return formatDistance(r.value, unit)
    case 'pace':
      return formatPace(r.value, unit)
  }
}
