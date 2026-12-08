// How a set's values read in a row: "50 kg × 8", "+10 kg × 8", "12 reps", "1:30", "2.5 km · 12:30".
import type { ExerciseKind, SetType, Unit } from '../../domain/types'
import { distanceUnit, formatDuration, formatNumber, metersToDisplay } from '../../domain/units'
import { fmtAddedWeight, fmtWeight, type SetValues, type ValueField } from './logic'

export interface ValuePart {
  /** Which field this number edits (tapping it opens the sheet on that field). */
  field: ValueField
  text: string
  suffix?: string
}

export interface SetDisplay {
  parts: ValuePart[]
  /** Joins the parts: "×" or "·". */
  sep: string
}

const DASH = '–'

export function setDisplay(values: SetValues, kind: ExerciseKind, unit: Unit): SetDisplay {
  const { weightKg, reps, seconds, meters } = values
  switch (kind) {
    case 'weight_reps':
      return {
        sep: '×',
        parts: [
          { field: 'weightKg', text: weightKg != null ? fmtWeight(weightKg, unit) : DASH, suffix: unit },
          { field: 'reps', text: reps != null ? String(reps) : DASH },
        ],
      }
    case 'bodyweight_reps': {
      const added = weightKg != null && fmtAddedWeight(weightKg, unit) !== 'BW'
      if (!added) return { sep: '×', parts: [{ field: 'reps', text: reps != null ? String(reps) : DASH, suffix: 'reps' }] }
      return {
        sep: '×',
        parts: [
          { field: 'weightKg', text: fmtAddedWeight(weightKg, unit), suffix: unit },
          { field: 'reps', text: reps != null ? String(reps) : DASH },
        ],
      }
    }
    case 'duration': {
      const time: ValuePart = { field: 'seconds', text: seconds != null ? formatDuration(seconds) : DASH }
      if (!weightKg) return { sep: '·', parts: [time] }
      return { sep: '·', parts: [time, { field: 'weightKg', text: fmtAddedWeight(weightKg, unit), suffix: unit }] }
    }
    case 'distance':
      return {
        sep: '·',
        parts: [
          { field: 'meters', text: meters != null ? formatNumber(metersToDisplay(meters, unit)) : DASH, suffix: distanceUnit(unit) },
          { field: 'seconds', text: seconds != null ? formatDuration(seconds) : DASH },
        ],
      }
  }
}

/** Plain-text version for labels: "50 kg × 8". */
export function setDisplayText(values: SetValues, kind: ExerciseKind, unit: Unit): string {
  const d = setDisplay(values, kind, unit)
  return d.parts.map((p) => (p.suffix ? `${p.text} ${p.suffix}` : p.text)).join(` ${d.sep} `)
}

/** "set 2", "warm-up set" — for button labels. */
export function setName(badge: string, type: SetType): string {
  if (type === 'warmup') return 'warm-up set'
  if (type === 'drop') return 'drop set'
  if (type === 'failure') return 'failure set'
  return `set ${badge}`
}
