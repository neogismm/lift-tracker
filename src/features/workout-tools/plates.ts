// Pure plate math. Values are in the user's unit (kg or lb) — no kg conversion here.
//
// Everything is computed in integer hundredths so 2.5 / 1.25 / 45 lb never drift. Plate sizes are
// assumed unlimited in pairs. Greedy largest-first is optimal for real plate inventories (each size
// is a multiple of the next smaller one), so it also gives the closest loadable totals.
import type { PlateConfig, Unit } from '../../domain/types'
import { round } from '../../domain/units'

export const DEFAULT_PLATE_CONFIG: PlateConfig = {
  bar: { kg: 20, lb: 45 },
  plates: {
    kg: [25, 20, 15, 10, 5, 2.5, 1.25],
    lb: [45, 35, 25, 10, 5, 2.5],
  },
}

const HUNDREDTHS = 100

const toHundredths = (value: number) => Math.round(value * HUNDREDTHS)
const fromHundredths = (value: number) => round(value / HUNDREDTHS, 2)

export interface ResolvedPlateConfig {
  bar: number
  /** Largest first. May be empty when the user unchecks every plate. */
  plates: number[]
}

/** De-dupes, drops invalid sizes and sorts largest first. Keeps an explicitly empty list empty. */
export function normalizePlates(plates: readonly number[] | undefined): number[] {
  if (!Array.isArray(plates)) return []
  const sizes = plates.filter((p) => Number.isFinite(p) && p > 0).map((p) => round(p, 2))
  return [...new Set(sizes)].sort((a, b) => b - a)
}

/** Settings' plate config for one unit, falling back to the default bar/plates when unset. */
export function resolvePlateConfig(config: PlateConfig | undefined, unit: Unit): ResolvedPlateConfig {
  const savedBar = config?.bar?.[unit]
  const bar = typeof savedBar === 'number' && Number.isFinite(savedBar) && savedBar >= 0 ? savedBar : DEFAULT_PLATE_CONFIG.bar[unit]
  const savedPlates = config?.plates?.[unit]
  return {
    bar,
    plates: normalizePlates(Array.isArray(savedPlates) ? savedPlates : DEFAULT_PLATE_CONFIG.plates[unit]),
  }
}

/** A full config for both units, so saving one unit never erases the other. */
export function editablePlateConfig(config: PlateConfig | undefined): PlateConfig {
  const kg = resolvePlateConfig(config, 'kg')
  const lb = resolvePlateConfig(config, 'lb')
  return {
    bar: { kg: kg.bar, lb: lb.bar },
    plates: { kg: kg.plates, lb: lb.plates },
  }
}

/** Standard plate sizes for the unit plus any custom sizes already saved (largest first). */
export function plateSizeOptions(config: PlateConfig | undefined, unit: Unit): number[] {
  return normalizePlates([...DEFAULT_PLATE_CONFIG.plates[unit], ...resolvePlateConfig(config, unit).plates])
}

export type PlateStatus = 'below-bar' | 'exact' | 'inexact'

export interface PlateResult {
  status: PlateStatus
  /** Requested total, in the unit. */
  weight: number
  bar: number
  /** Plates per side, largest first; repeated entries are extra pairs. */
  plates: number[]
  /** Total of `plates` on one side. */
  perSide: number
  /** Achievable total for `plates` (bar + both sides). */
  total: number
  /** weight − total; 0 when exact. Also 0 when below the bar. */
  remainder: number
  /** Closest achievable total at or below the request (the bar when below it). */
  nearestBelow: number
  /** Closest achievable total above the request; undefined when no plates are selected. */
  nearestAbove?: number
}

/**
 * Plate breakdown for `weight` (total including the bar) in `unit`.
 * Below-bar requests report status 'below-bar'; everything else is exact or inexact.
 */
export function loadPlates(weight: number, unit: Unit, config: PlateConfig | undefined): PlateResult {
  const { bar, plates } = resolvePlateConfig(config, unit)
  const weightH = toHundredths(weight)
  const barH = toHundredths(bar)
  const base = { weight: fromHundredths(weightH), bar: fromHundredths(barH) }

  if (weightH < barH) {
    return {
      ...base,
      status: 'below-bar',
      plates: [],
      perSide: 0,
      total: fromHundredths(barH),
      remainder: 0,
      nearestBelow: fromHundredths(barH),
      nearestAbove: fromHundredths(barH),
    }
  }

  const sizesH = plates.map(toHundredths).filter((size) => size > 0)
  // Total must be bar + 2 × per-side. An odd hundredth means the exact weight is impossible;
  // floor the per-side target and let the remainder report it.
  const targetH = Math.floor((weightH - barH) / 2)
  let remainingH = targetH
  const chosenH: number[] = []
  for (const sizeH of sizesH) {
    while (remainingH >= sizeH) {
      chosenH.push(sizeH)
      remainingH -= sizeH
    }
  }

  const perSideH = targetH - remainingH
  const totalH = barH + 2 * perSideH
  const remainderH = weightH - totalH
  const smallestH = sizesH.length > 0 ? sizesH[sizesH.length - 1] : undefined
  const exact = remainderH === 0

  return {
    ...base,
    status: exact ? 'exact' : 'inexact',
    plates: chosenH.map(fromHundredths),
    perSide: fromHundredths(perSideH),
    total: fromHundredths(totalH),
    remainder: fromHundredths(remainderH),
    nearestBelow: fromHundredths(totalH),
    nearestAbove:
      exact || smallestH === undefined ? (exact ? fromHundredths(totalH) : undefined) : fromHundredths(totalH + 2 * smallestH),
  }
}

/**
 * Largest total loadable with the config that is ≤ `weight`. Never less than the bar.
 * Used for warm-ups, which must stay below the working weight.
 */
export function largestLoadableAtMost(weight: number, unit: Unit, config: PlateConfig | undefined): number {
  const result = loadPlates(weight, unit, config)
  return Math.max(result.bar, result.total)
}
