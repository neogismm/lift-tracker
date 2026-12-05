import { describe, expect, it } from 'vitest'
import { initialsFor } from './initials'

describe('initialsFor', () => {
  it('uses the first letters of the first two words', () => {
    expect(initialsFor('Bench Press (Barbell)')).toBe('BP')
    expect(initialsFor('Bent Over Barbell Row')).toBe('BO')
  })

  it('falls back to the first two letters of a single word', () => {
    expect(initialsFor('Pullups')).toBe('PU')
    expect(initialsFor('Plank')).toBe('PL')
  })

  it('handles punctuation and empty names', () => {
    expect(initialsFor('3/4 Sit-Up')).toBe('34')
    expect(initialsFor('(Dumbbell)')).toBe('?')
  })
})
