// Column layout and per-field input behaviour for set rows.
import type { ExerciseKind, Unit } from '../../domain/types'
import { displayToMeters, displayWeight, formatDuration, formatNumber, metersToDisplay, unitToKg } from '../../domain/units'
import { parseDecimal, parseInteger, parseTime, type ValueField as Field } from './logic'

/** Grid template per kind: [badge] [previous] [field 1] [field 2] [✓]. */
export const ROW_GRID: Record<ExerciseKind, string> = {
  weight_reps: 'grid-cols-[2.25rem_minmax(0,1fr)_4.25rem_3.5rem_2.75rem]',
  bodyweight_reps: 'grid-cols-[2.25rem_minmax(0,1fr)_4.25rem_3.5rem_2.75rem]',
  duration: 'grid-cols-[2.25rem_minmax(0,1fr)_4.25rem_3.5rem_2.75rem]',
  distance: 'grid-cols-[2.25rem_minmax(0,1fr)_4rem_4.25rem_2.75rem]',
}

export function columnLabels(kind: ExerciseKind, unit: Unit, perHand: boolean): [string, string] {
  switch (kind) {
    case 'weight_reps':
      return [perHand ? `${unit} / hand` : unit, 'Reps']
    case 'bodyweight_reps':
      return [`+${unit}`, 'Reps']
    case 'duration':
      return ['Time', `+${unit}`]
    case 'distance':
      return [unit === 'kg' ? 'km' : 'mi', 'Time']
  }
}

export interface FieldSpec {
  format: (v: number) => string
  parse: (text: string) => number | null
  inputMode: 'decimal' | 'numeric'
  label: string
}

export function fieldSpec(field: Field, unit: Unit): FieldSpec {
  switch (field) {
    case 'weightKg':
      return {
        format: (kg) => formatNumber(displayWeight(kg, unit)),
        parse: (t) => {
          const n = parseDecimal(t)
          return n == null ? null : unitToKg(n, unit)
        },
        inputMode: 'decimal',
        label: `Weight (${unit})`,
      }
    case 'reps':
      return { format: String, parse: parseInteger, inputMode: 'numeric', label: 'Reps' }
    case 'seconds':
      return { format: formatDuration, parse: parseTime, inputMode: 'numeric', label: 'Time (m:ss)' }
    case 'meters':
      return {
        format: (m) => formatNumber(metersToDisplay(m, unit)),
        parse: (t) => {
          const n = parseDecimal(t)
          return n == null || n < 0 ? null : displayToMeters(n, unit)
        },
        inputMode: 'decimal',
        label: `Distance (${unit === 'kg' ? 'km' : 'mi'})`,
      }
  }
}

export function placeholderText(field: Field, v: number | undefined, unit: Unit): string {
  if (v == null) return ''
  return fieldSpec(field, unit).format(v)
}

