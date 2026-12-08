// Text editing for the set sheet's on-screen keypad (pure). Text is in display units
// (kg/lb, km/mi, m:ss); `commitText` converts it back to the stored value.
import type { ExerciseKind, Unit } from '../../domain/types'
import { displayToMeters, displayWeight, formatDuration, formatNumber, metersToDisplay, round, unitToKg } from '../../domain/units'
import { parseDecimal, parseInteger, parseTime, type ValueField } from './logic'

export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | ':' | 'del'

export interface FieldText {
  text: string
  /** Shown "selected": the next digit replaces the text instead of appending. */
  fresh: boolean
}

export interface FieldRules {
  /** "." key (weights, distances). */
  decimal: boolean
  /** ":" key (times). */
  time: boolean
  /** Can go below zero (assisted bodyweight). */
  negative: boolean
}

const MAX_LEN = 8

export function fieldRules(field: ValueField, kind: ExerciseKind): FieldRules {
  return {
    decimal: field === 'weightKg' || field === 'meters',
    time: field === 'seconds',
    negative: field === 'weightKg' && kind === 'bodyweight_reps',
  }
}

/** Apply one key press. */
export function pressKey(value: FieldText, key: Key, rules: FieldRules): FieldText {
  const text = value.fresh ? '' : value.text
  if (key === 'del') return { text: value.fresh ? '' : text.slice(0, -1), fresh: false }
  if (key === '.') {
    if (!rules.decimal || text.includes('.')) return { text, fresh: false }
    return { text: text === '' || text === '-' ? `${text}0.` : `${text}.`, fresh: false }
  }
  if (key === ':') {
    if (!rules.time || text === '' || text.split(':').length >= 3 || text.endsWith(':')) return { text, fresh: false }
    return { text: `${text}:`, fresh: false }
  }
  if (text.replace('-', '').length >= MAX_LEN) return { text, fresh: false }
  // No leading zeros on whole numbers ("07"), but keep "0." and times like "0:45".
  const next = text === '0' ? key : text === '-0' ? `-${key}` : `${text}${key}`
  return { text: next, fresh: false }
}

/** Flip the sign (assisted ↔ added weight). */
export function toggleSign(value: FieldText): FieldText {
  const text = value.text.startsWith('-') ? value.text.slice(1) : value.text === '' || value.text === '0' ? '-' : `-${value.text}`
  return { text, fresh: false }
}

/** Stored value → keypad text. */
export function toText(field: ValueField, value: number | undefined, unit: Unit): string {
  if (value == null) return ''
  switch (field) {
    case 'weightKg':
      return formatNumber(displayWeight(value, unit))
    case 'reps':
      return String(value)
    case 'seconds':
      return formatDuration(value)
    case 'meters':
      return formatNumber(metersToDisplay(value, unit))
  }
}

/**
 * Keypad text → stored value. `undefined` = empty (field cleared), `null` = not a valid value.
 */
export function commitText(field: ValueField, text: string, unit: Unit, rules: FieldRules): number | undefined | null {
  const t = text.trim()
  if (t === '' || t === '-') return undefined
  switch (field) {
    case 'weightKg': {
      const n = parseDecimal(t)
      if (n == null || (n < 0 && !rules.negative)) return null
      return unitToKg(n, unit)
    }
    case 'reps':
      return parseInteger(t)
    case 'seconds':
      return parseTime(t)
    case 'meters': {
      const n = parseDecimal(t)
      return n == null || n < 0 ? null : displayToMeters(n, unit)
    }
  }
}

/** Step size for the ± buttons, in display units. `weightStep` is the exercise's step (0 = none). */
export function stepSize(field: ValueField, weightStep: number): number {
  switch (field) {
    case 'weightKg':
      return weightStep > 0 ? weightStep : 1
    case 'reps':
      return 1
    case 'seconds':
      return 5
    case 'meters':
      return 0.1
  }
}

/** Text after pressing − (dir −1) or + (dir 1). Empty text counts as 0. */
export function stepText(field: ValueField, text: string, dir: -1 | 1, step: number, rules: FieldRules): string {
  if (field === 'seconds') {
    const s = parseTime(text) ?? 0
    return formatDuration(Math.max(0, s + dir * step))
  }
  const current = field === 'reps' ? (parseInteger(text) ?? 0) : (parseDecimal(text) ?? 0)
  let next = round(current + dir * step, 2)
  if (next < 0 && !rules.negative) next = 0
  return formatNumber(next)
}
