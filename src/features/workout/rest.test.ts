import { describe, expect, it } from 'vitest'
import { DEFAULT_REST_SECONDS, adjustRest, formatRest, restRemaining, restSecondsFor, startsRest } from './rest'

describe('rest timer rules', () => {
  it('uses the exercise override, then the setting, then the default', () => {
    expect(restSecondsFor({})).toBe(DEFAULT_REST_SECONDS)
    expect(restSecondsFor({ restSeconds: 90 })).toBe(90)
    expect(restSecondsFor({ restSeconds: 90 }, { restSeconds: 180 })).toBe(180)
    expect(restSecondsFor({ restSeconds: 90 }, { restSeconds: 0 })).toBe(0) // off for this exercise
    expect(restSecondsFor({ restSeconds: 0 })).toBe(0)
  })

  it('skips drop sets', () => {
    expect(startsRest('working')).toBe(true)
    expect(startsRest('warmup')).toBe(true)
    expect(startsRest('drop')).toBe(false)
  })

  it('adjusts from the wall clock and grows the ring', () => {
    const now = 1_000_000
    const rest = { endsAt: now + 60_000, totalSeconds: 120 }
    expect(restRemaining(rest, now)).toBe(60)
    expect(adjustRest(rest, -15, now)).toEqual({ endsAt: now + 45_000, totalSeconds: 120 })
    expect(adjustRest(rest, -90, now).endsAt).toBe(now)
    expect(adjustRest(rest, 75, now)).toEqual({ endsAt: now + 135_000, totalSeconds: 135 })
    expect(restRemaining(rest, now + 70_000)).toBe(0)
  })

  it('formats choices', () => {
    expect(formatRest(0)).toBe('Off')
    expect(formatRest(45)).toBe('45 s')
    expect(formatRest(150)).toBe('2:30')
  })
})
