import { describe, expect, it } from 'vitest'
import { compact } from './chartTheme'

describe('compact', () => {
  it('shortens thousands for axis ticks', () => {
    expect(compact(0)).toBe('0')
    expect(compact(950)).toBe('950')
    expect(compact(1500)).toBe('1.5k')
    expect(compact(10_000)).toBe('10k')
    expect(compact(12_345)).toBe('12k')
    expect(compact(-1200)).toBe('-1.2k')
  })
})
