import { describe, expect, it } from 'vitest'
import type { PersonalRecord } from '../../domain/analytics'
import {
  collapseLines,
  describePRs,
  fittingCount,
  formatSetCount,
  formatShareDate,
  formatShareVolume,
  groupPRs,
  groupThousands,
  shareFileName,
  truncateText,
  wrapText,
} from './text'

const measure = (text: string) => text.length * 10

describe('wrapText', () => {
  it('wraps greedily on words', () => {
    expect(wrapText('Bench press and rows', 110, measure)).toEqual(['Bench press', 'and rows'])
  })

  it('keeps explicit newlines and blank paragraphs', () => {
    expect(wrapText('Push\n\nPull day', 200, measure)).toEqual(['Push', '', 'Pull day'])
  })

  it('does not split words that are wider than the line', () => {
    expect(wrapText('a bb ccccccccccc', 50, measure)).toEqual(['a bb', 'ccccccccccc'])
  })

  it('returns an empty list for empty text', () => {
    expect(wrapText('', 100, measure)).toEqual([''])
  })
})

describe('truncateText', () => {
  it('leaves fitting text alone', () => {
    expect(truncateText('Bench', 50, measure)).toBe('Bench')
    expect(truncateText('Bench', 80, measure)).toBe('Bench')
  })

  it('cuts to the widest prefix that fits with an ellipsis', () => {
    expect(truncateText('Bench press', 60, measure)).toBe('Bench…')
    expect(truncateText('abcdef', 25, measure)).toBe('a…')
  })

  it('supports a custom ellipsis', () => {
    expect(truncateText('Bench press', 65, measure, '..')).toBe('Benc..')
  })
})

describe('collapseLines / fittingCount', () => {
  it('marks the last line when content was cut', () => {
    expect(collapseLines(['a', 'b', 'c'], 2)).toEqual(['a', 'b…'])
    expect(collapseLines(['a'], 2)).toEqual(['a'])
    expect(collapseLines(['a'], 0)).toEqual([])
  })

  it('counts complete items that fit before the first overflow', () => {
    expect(fittingCount([100, 100, 100], 250)).toBe(2)
    expect(fittingCount([100, 300, 100], 250)).toBe(1)
    expect(fittingCount([], 250)).toBe(0)
  })
})

describe('PR formatting', () => {
  const pr = (exerciseId: string, kind: PersonalRecord['kind'], value: number): PersonalRecord => ({
    exerciseId,
    kind,
    value,
    workoutId: 'w',
    date: 1,
  })

  it('groups PRs by exercise in first-appearance order', () => {
    const groups = groupPRs([
      pr('lib:bench', 'weight', 100),
      pr('lib:row', 'reps', 8),
      pr('lib:bench', 'e1rm', 120),
    ])
    expect(groups.map((g) => g.exerciseId)).toEqual(['lib:bench', 'lib:row'])
    expect(groups[0].records.map((r) => r.kind)).toEqual(['weight', 'e1rm'])
  })

  it('describes records with PR labels and the unit-aware values', () => {
    expect(describePRs([pr('lib:bench', 'weight', 100), pr('lib:bench', 'e1rm', 120)], 'kg')).toBe(
      'Heaviest weight 100 kg · Best est. 1RM 120 kg',
    )
    expect(describePRs([pr('lib:row', 'reps', 12), pr('lib:plank', 'duration', 75)], 'kg')).toBe(
      'Most reps 12 reps · Longest hold 1:15',
    )
  })
})

describe('share formatting', () => {
  it('formats local dates without locale surprises', () => {
    expect(formatShareDate(new Date(2026, 11, 5, 12).getTime())).toBe('Sat 5 Dec 2026')
    expect(formatShareDate(new Date(2027, 0, 1, 0).getTime())).toBe('Fri 1 Jan 2027')
  })

  it('groups thousands deterministically', () => {
    expect(groupThousands(0)).toBe('0')
    expect(groupThousands(999)).toBe('999')
    expect(groupThousands(12500)).toBe('12,500')
    expect(groupThousands(1234567.6)).toBe('1,234,568')
    expect(groupThousands(-4200)).toBe('4,200')
  })

  it('formats volume in the display unit', () => {
    expect(formatShareVolume(100, 'kg')).toBe('100 kg')
    expect(formatShareVolume(100, 'lb')).toBe('220 lb')
    expect(formatShareVolume(12345.6, 'kg')).toBe('12,346 kg')
  })

  it('pluralises set counts', () => {
    expect(formatSetCount(1)).toBe('1 set')
    expect(formatSetCount(4)).toBe('4 sets')
  })

  it('builds a safe download filename', () => {
    const startedAt = new Date(2026, 11, 5, 12).getTime()
    expect(shareFileName({ name: 'Push Day!', startedAt })).toBe('lift-tracker-2026-12-05-push-day.png')
    expect(shareFileName({ name: '  ', startedAt })).toBe('lift-tracker-2026-12-05.png')
    expect(shareFileName({ name: 'Ä Ö/Ü', startedAt })).toBe('lift-tracker-2026-12-05.png')
  })
})
