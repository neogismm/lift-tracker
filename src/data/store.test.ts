import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../domain/defaults'
import type { BodyweightEntry } from '../domain/types'
import {
  bodyweightIdFor,
  bodyweightSettingsPatch,
  newestBodyweight,
  normalizeBodyweight,
  sortBodyweight,
  withBodyweightSettings,
} from './store'

const entry = (date: string, weightKg: number, id: string = bodyweightIdFor(date)): BodyweightEntry => ({
  id,
  date,
  weightKg,
  updatedAt: 1,
})

describe('bodyweight id', () => {
  it('is deterministic per calendar day', () => {
    expect(bodyweightIdFor('2026-12-05')).toBe('bw-2026-12-05')
    expect(bodyweightIdFor('2026-12-05')).toBe(bodyweightIdFor('2026-12-05'))
  })
})

describe('sortBodyweight / newestBodyweight', () => {
  it('sorts newest first without mutating the input', () => {
    const input = [entry('2026-01-02', 80), entry('2026-01-04', 82), entry('2026-01-03', 81)]
    expect(sortBodyweight(input).map((e) => e.date)).toEqual(['2026-01-04', '2026-01-03', '2026-01-02'])
    expect(input.map((e) => e.date)).toEqual(['2026-01-02', '2026-01-04', '2026-01-03'])
  })

  it('finds the newest entry in unsorted data', () => {
    expect(newestBodyweight([entry('2026-01-02', 80), entry('2026-03-01', 78), entry('2026-02-01', 79)])?.date).toBe('2026-03-01')
    expect(newestBodyweight([])).toBeUndefined()
  })
})

describe('normalizeBodyweight', () => {
  it('gives import data deterministic ids, one entry per date, newest first', () => {
    const normalized = normalizeBodyweight([
      entry('2026-01-02', 80, 'caller-a'),
      { ...entry('2026-01-02', 80.5, 'caller-b'), updatedAt: 2 },
      entry('2026-01-04', 79, 'caller-c'),
    ])
    expect(normalized).toEqual([
      expect.objectContaining({ id: 'bw-2026-01-04', date: '2026-01-04', weightKg: 79 }),
      expect.objectContaining({ id: 'bw-2026-01-02', date: '2026-01-02', weightKg: 80.5, updatedAt: 2 }),
    ])
  })
})

describe('settings sync', () => {
  it('keeps bodyweightKg equal to the newest entry', () => {
    const settings = { ...defaultSettings(), bodyweightKg: 70 }
    const entries = [entry('2026-01-01', 80), entry('2026-02-01', 78.5)]
    expect(bodyweightSettingsPatch(settings, entries)).toEqual({ bodyweightKg: 78.5 })
    expect(bodyweightSettingsPatch({ ...settings, bodyweightKg: 78.5 }, entries)).toBeNull()
  })

  it('leaves bodyweightKg alone when the log is empty', () => {
    const settings = { ...defaultSettings(), bodyweightKg: 80 }
    expect(bodyweightSettingsPatch(settings, [])).toBeNull()
    expect(bodyweightSettingsPatch(defaultSettings(), [])).toBeNull()
  })

  it('returns the same settings object when already in sync', () => {
    const settings = { ...defaultSettings(), bodyweightKg: 80 }
    expect(withBodyweightSettings(settings, [entry('2026-01-01', 80)], 123)).toBe(settings)
    expect(withBodyweightSettings(settings, [], 123)).toBe(settings)
  })

  it('applies the patch and stamps updatedAt', () => {
    const settings = { ...defaultSettings(), bodyweightKg: 80, updatedAt: 1 }
    const updated = withBodyweightSettings(settings, [entry('2026-01-01', 81)], 123)
    expect(updated).toMatchObject({ bodyweightKg: 81, updatedAt: 123 })
    expect(settings.bodyweightKg).toBe(80)
  })
})
