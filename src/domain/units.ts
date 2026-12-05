import type { Exercise, ExerciseMeta, Settings, Unit } from './types'

export const KG_PER_LB = 0.45359237

export function kgToUnit(kg: number, unit: Unit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB
}

export function unitToKg(value: number, unit: Unit): number {
  return unit === 'kg' ? value : value * KG_PER_LB
}

/** Value in `unit`, rounded to 2 decimals to remove float noise from kg<->lb conversion. */
export function displayWeight(kg: number, unit: Unit): number {
  return round(kgToUnit(kg, unit), 2)
}

export function round(value: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

/** Nearest multiple of `step`. A step <= 0 means "no snapping". */
export function roundToStep(value: number, step: number): number {
  if (!(step > 0)) return value
  return round(Math.round(value / step) * step, 4)
}

/** Largest multiple of `step` that is <= value. */
export function floorToStep(value: number, step: number): number {
  if (!(step > 0)) return value
  return round(Math.floor(round(value / step, 6)) * step, 4)
}

/** 62.5 -> "62.5", 60 -> "60", 61.2349 -> "61.23" */
export function formatNumber(value: number, maxDecimals = 2): string {
  return String(round(value, maxDecimals))
}

export function formatWeight(kg: number, unit: Unit): string {
  return `${formatNumber(displayWeight(kg, unit))} ${unit}`
}

/** Weight step for an exercise, in the user's current unit. */
export function stepFor(exercise: Exercise, settings: Settings, meta?: ExerciseMeta): number {
  return meta?.step?.[settings.unit] ?? settings.steps[settings.unit][exercise.equipment]
}

// ---------- distance / time ----------

const M_PER_MI = 1609.344

/** kg users see km, lb users see miles. */
export function distanceUnit(unit: Unit): 'km' | 'mi' {
  return unit === 'kg' ? 'km' : 'mi'
}

export function metersToDisplay(m: number, unit: Unit): number {
  return round(unit === 'kg' ? m / 1000 : m / M_PER_MI, 2)
}

export function displayToMeters(value: number, unit: Unit): number {
  return unit === 'kg' ? value * 1000 : value * M_PER_MI
}

export function formatDistance(m: number, unit: Unit): string {
  return `${formatNumber(metersToDisplay(m, unit))} ${distanceUnit(unit)}`
}

/** 75 -> "1:15", 3725 -> "1:02:05" */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}
