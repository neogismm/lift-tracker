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

/**
 * Weight for reading. Pounds that were entered in kg come out as 165.35; anything but a multiple of ¼ lb
 * is shown with one decimal. Use `displayWeight` for values that get edited or calculated with.
 */
export function readableWeight(kg: number, unit: Unit): number {
  return roundForReading(kgToUnit(kg, unit), unit)
}

/** `readableWeight` for a value (not rounded yet) that is already in `unit`. */
export function roundForReading(value: number, unit: Unit): number {
  const v = round(value, 2)
  return unit === 'kg' || Math.abs(v * 4 - Math.round(v * 4)) < 0.05 ? v : round(value, 1)
}

export function formatWeight(kg: number, unit: Unit): string {
  return `${formatNumber(readableWeight(kg, unit))} ${unit}`
}

/** 12345.6 -> "12,346" (the app is in English, so not the phone's separators next to "82.5"). */
export function formatWhole(value: number): string {
  return Math.round(value).toLocaleString('en-US')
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
