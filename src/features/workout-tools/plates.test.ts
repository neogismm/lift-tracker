import { describe, expect, it } from 'vitest'
import type { PlateConfig, Unit } from '../../domain/types'
import {
  DEFAULT_PLATE_CONFIG,
  editablePlateConfig,
  largestLoadableAtMost,
  loadPlates,
  normalizePlates,
  plateSizeOptions,
  resolvePlateConfig,
} from './plates'

/** Full config with one unit overridden; the other unit keeps defaults. */
function config(unit: Unit, bar: number, plates: number[]): PlateConfig {
  return {
    bar: { ...DEFAULT_PLATE_CONFIG.bar, [unit]: bar },
    plates: { ...DEFAULT_PLATE_CONFIG.plates, [unit]: plates },
  }
}

describe('normalizePlates', () => {
  it('sorts largest first, removes duplicates and invalid sizes', () => {
    expect(normalizePlates([2.5, 25, 10, 25, -5, 0, Number.NaN, 1.25])).toEqual([25, 10, 2.5, 1.25])
  })

  it('keeps an explicitly empty list empty', () => {
    expect(normalizePlates([])).toEqual([])
  })
})

describe('resolvePlateConfig', () => {
  it('falls back to the defaults when settings have no plate config', () => {
    expect(resolvePlateConfig(undefined, 'kg')).toEqual({ bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] })
    expect(resolvePlateConfig(undefined, 'lb')).toEqual({ bar: 45, plates: [45, 35, 25, 10, 5, 2.5] })
  })

  it('preserves an explicitly emptied plate list', () => {
    expect(resolvePlateConfig(config('kg', 15, []), 'kg')).toEqual({ bar: 15, plates: [] })
  })
})

describe('editablePlateConfig', () => {
  it('keeps both units so editing one never erases the other', () => {
    const saved = config('kg', 15, [20, 10])
    expect(editablePlateConfig(saved)).toEqual({
      bar: { kg: 15, lb: 45 },
      plates: { kg: [20, 10], lb: DEFAULT_PLATE_CONFIG.plates.lb },
    })
  })

  it('builds defaults from nothing', () => {
    expect(editablePlateConfig(undefined)).toEqual(DEFAULT_PLATE_CONFIG)
  })
})

describe('plateSizeOptions', () => {
  it('is the union of defaults and saved custom sizes, largest first', () => {
    const saved = config('kg', 20, [30, 1.25])
    expect(plateSizeOptions(saved, 'kg')).toEqual([30, 25, 20, 15, 10, 5, 2.5, 1.25])
  })
})

describe('loadPlates (kg defaults)', () => {
  it('loads an exact weight: 100 kg = bar 20 + 25 + 15 per side', () => {
    const r = loadPlates(100, 'kg', undefined)
    expect(r.status).toBe('exact')
    expect(r.plates).toEqual([25, 15])
    expect(r.perSide).toBe(40)
    expect(r.total).toBe(100)
    expect(r.remainder).toBe(0)
    expect(r.nearestBelow).toBe(100)
    expect(r.nearestAbove).toBe(100)
  })

  it('loads a single plate pair', () => {
    expect(loadPlates(60, 'kg', undefined).plates).toEqual([20])
    expect(loadPlates(70, 'kg', undefined).plates).toEqual([25])
  })

  it('reports an empty bar as exact with no plates', () => {
    const r = loadPlates(20, 'kg', undefined)
    expect(r.status).toBe('exact')
    expect(r.plates).toEqual([])
    expect(r.total).toBe(20)
  })

  it('reports the remainder and the nearest totals when a weight is not loadable', () => {
    const r = loadPlates(102, 'kg', undefined)
    expect(r.status).toBe('inexact')
    expect(r.plates).toEqual([25, 15])
    expect(r.total).toBe(100)
    expect(r.remainder).toBe(2)
    expect(r.nearestBelow).toBe(100)
    expect(r.nearestAbove).toBe(102.5)
  })

  it('handles the smallest plates without float drift', () => {
    const r = loadPlates(102.5, 'kg', undefined)
    expect(r.status).toBe('exact')
    expect(r.plates).toEqual([25, 15, 1.25])
    expect(r.perSide).toBe(41.25)
    expect(r.total).toBe(102.5)
    expect(r.remainder).toBe(0)
  })

  it('treats weights below the bar as below-bar', () => {
    const r = loadPlates(15, 'kg', undefined)
    expect(r.status).toBe('below-bar')
    expect(r.plates).toEqual([])
    expect(r.total).toBe(20)
    expect(r.nearestBelow).toBe(20)
    expect(r.nearestAbove).toBe(20)
  })

  it('handles a per-side target that is not a whole hundredth', () => {
    // 21.25 − 20 = 1.25 total, i.e. 0.625 per side — smaller than the smallest plate.
    const r = loadPlates(21.25, 'kg', undefined)
    expect(r.status).toBe('inexact')
    expect(r.plates).toEqual([])
    expect(r.total).toBe(20)
    expect(r.remainder).toBe(1.25)
    expect(r.nearestAbove).toBe(22.5)
  })

  it('reports no nearest above when every plate is unchecked', () => {
    const r = loadPlates(25, 'kg', config('kg', 20, []))
    expect(r.status).toBe('inexact')
    expect(r.total).toBe(20)
    expect(r.remainder).toBe(5)
    expect(r.nearestAbove).toBeUndefined()
  })
})

describe('loadPlates (lb defaults)', () => {
  it('loads 135 lb as bar 45 + 45 per side', () => {
    const r = loadPlates(135, 'lb', undefined)
    expect(r.status).toBe('exact')
    expect(r.plates).toEqual([45])
    expect(r.total).toBe(135)
  })

  it('loads 225 lb with two 45s per side', () => {
    const r = loadPlates(225, 'lb', undefined)
    expect(r.status).toBe('exact')
    expect(r.plates).toEqual([45, 45])
    expect(r.perSide).toBe(90)
  })

  it('reports the next 5 lb jump as the nearest above', () => {
    const r = loadPlates(226, 'lb', undefined)
    expect(r.status).toBe('inexact')
    expect(r.total).toBe(225)
    expect(r.remainder).toBe(1)
    expect(r.nearestBelow).toBe(225)
    expect(r.nearestAbove).toBe(230)
  })
})

describe('loadPlates (custom config)', () => {
  it('uses a custom bar and plate inventory', () => {
    const r = loadPlates(65, 'kg', config('kg', 15, [20, 10, 5, 2.5]))
    expect(r.status).toBe('exact')
    expect(r.plates).toEqual([20, 5])
    expect(r.total).toBe(65)
  })

  it('allows a zero bar (e.g. a plate-loaded machine)', () => {
    const r = loadPlates(20, 'kg', config('kg', 0, [10]))
    expect(r.status).toBe('exact')
    expect(r.plates).toEqual([10])
    expect(r.total).toBe(20)
  })
})

describe('largestLoadableAtMost', () => {
  it('rounds down to a loadable total and never goes below the bar', () => {
    expect(largestLoadableAtMost(62.4, 'kg', undefined)).toBe(60)
    expect(largestLoadableAtMost(63, 'kg', undefined)).toBe(62.5)
    expect(largestLoadableAtMost(65, 'kg', undefined)).toBe(65)
    expect(largestLoadableAtMost(5, 'kg', undefined)).toBe(20)
  })
})
