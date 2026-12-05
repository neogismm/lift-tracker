// Short, concrete reason strings. All weights here are already in the user's unit.
import type { ExerciseKind, Unit } from '../types'
import { formatNumber } from '../units'

/** [10, 10, 10] -> "3×10", [10, 9, 8] -> "10/9/8". */
export function countsLabel(values: number[]): string {
  if (values.length === 0) return '0'
  return values.every((v) => v === values[0]) ? `${values.length}×${values[0]}` : values.join('/')
}

/** How a load reads in a sentence: "60 kg", "bodyweight", "+10 kg", "20 kg assist". */
export function loadLabel(w: number, kind: ExerciseKind, unit: Unit): string {
  const n = (v: number) => `${formatNumber(v)} ${unit}`
  if (kind === 'bodyweight_reps') {
    if (w === 0) return 'bodyweight'
    return w > 0 ? `+${n(w)}` : `${n(-w)} assist`
  }
  return n(w)
}

/** "+2.5 kg" / "−5 lb". */
export function deltaLabel(delta: number, unit: Unit): string {
  const v = formatNumber(Math.abs(delta))
  return `${delta < 0 ? '−' : '+'}${v} ${unit}`
}

/** "3×10 @ 60 kg", "3×8 @ bodyweight", "3×45 s @ 10 kg", "3×45 s". Load 0 is omitted except for bodyweight. */
export function sessionLabel(counts: number[], w: number, kind: ExerciseKind, unit: Unit): string {
  const base = kind === 'duration' ? `${countsLabel(counts)} s` : countsLabel(counts)
  if (w === 0 && kind !== 'bodyweight_reps') return base
  return `${base} @ ${loadLabel(w, kind, unit)}`
}
