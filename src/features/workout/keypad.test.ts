import { describe, expect, it } from 'vitest'
import { unitToKg } from '../../domain/units'
import { setDisplayText } from './display'
import { commitText, fieldRules, pressKey, stepText, toText, toggleSign, type FieldText, type Key } from './keypad'

const weight = fieldRules('weightKg', 'weight_reps')
const reps = fieldRules('reps', 'weight_reps')
const time = fieldRules('seconds', 'duration')

function typeKeys(start: FieldText, keys: Key[], rules = weight): string {
  return keys.reduce((v, k) => pressKey(v, k, rules), start).text
}

describe('keypad', () => {
  it('replaces a fresh value, then appends', () => {
    expect(typeKeys({ text: '60', fresh: true }, ['7', '2', '.', '5'])).toBe('72.5')
    expect(typeKeys({ text: '60', fresh: false }, ['5'])).toBe('605')
  })

  it('delete on a fresh value clears it', () => {
    expect(typeKeys({ text: '60', fresh: true }, ['del'])).toBe('')
    expect(typeKeys({ text: '60', fresh: false }, ['del'])).toBe('6')
  })

  it('only allows keys that make sense for the field', () => {
    expect(typeKeys({ text: '', fresh: false }, ['.', '5'])).toBe('0.5')
    expect(typeKeys({ text: '2.5', fresh: false }, ['.'])).toBe('2.5')
    expect(typeKeys({ text: '8', fresh: false }, ['.'], reps)).toBe('8')
    expect(typeKeys({ text: '', fresh: false }, ['1', ':', ':', '3', '0'], time)).toBe('1:30')
    expect(typeKeys({ text: '0', fresh: false }, ['7'], reps)).toBe('7')
  })

  it('flips the sign for assisted bodyweight', () => {
    expect(toggleSign({ text: '10', fresh: true }).text).toBe('-10')
    expect(toggleSign({ text: '-10', fresh: false }).text).toBe('10')
    expect(commitText('weightKg', '-10', 'kg', fieldRules('weightKg', 'bodyweight_reps'))).toBe(-10)
    expect(commitText('weightKg', '-10', 'kg', weight)).toBeNull()
  })

  it('converts between display text and stored values', () => {
    expect(toText('weightKg', unitToKg(135, 'lb'), 'lb')).toBe('135')
    expect(commitText('weightKg', '135', 'lb', weight)).toBeCloseTo(unitToKg(135, 'lb'), 6)
    expect(commitText('reps', '', 'kg', reps)).toBeUndefined()
    expect(commitText('reps', '8.5', 'kg', reps)).toBeNull()
    expect(commitText('seconds', '1:30', 'kg', time)).toBe(90)
    expect(toText('seconds', 90, 'kg')).toBe('1:30')
  })

  it('steps by the exercise step and never below zero', () => {
    expect(stepText('weightKg', '60', 1, 2.5, weight)).toBe('62.5')
    expect(stepText('weightKg', '', 1, 2.5, weight)).toBe('2.5')
    expect(stepText('weightKg', '1', -1, 2.5, weight)).toBe('0')
    expect(stepText('reps', '8', -1, 1, reps)).toBe('7')
    expect(stepText('seconds', '0:55', 1, 5, time)).toBe('1:00')
  })
})

describe('setDisplayText', () => {
  it('reads like a logbook line', () => {
    expect(setDisplayText({ weightKg: 50, reps: 8 }, 'weight_reps', 'kg')).toBe('50 kg × 8')
    expect(setDisplayText({ reps: 10 }, 'bodyweight_reps', 'kg')).toBe('10 reps')
    expect(setDisplayText({ weightKg: 10, reps: 8 }, 'bodyweight_reps', 'kg')).toBe('+10 kg × 8')
    expect(setDisplayText({ seconds: 90 }, 'duration', 'kg')).toBe('1:30')
    expect(setDisplayText({ meters: 2500, seconds: 750 }, 'distance', 'kg')).toBe('2.5 km · 12:30')
  })
})
