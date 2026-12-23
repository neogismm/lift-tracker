// What to chart for each exercise kind, in the user's unit.
import type { ExerciseTrendPoint } from '../../domain/analytics'
import type { Exercise, Unit } from '../../domain/types'
import {
  displayWeight,
  distanceUnit,
  formatDistance,
  formatDuration,
  formatNumber,
  formatWhole,
  kgToUnit,
  metersToDisplay,
  roundForReading,
} from '../../domain/units'
import { paceInUnit } from '../history/format'

export interface Metric {
  key: string
  label: string
  /** Value in display units (what the chart plots). */
  value: (p: ExerciseTrendPoint) => number | undefined
  /** Full value with unit, for the headline and tooltip. */
  format: (v: number) => string
  /** Compact axis tick. */
  axis: (v: number) => string
  /** Signed difference, for the headline ("+2.5 kg"). */
  delta: (d: number) => string
  /** Extra tooltip line for a point, e.g. "× 8 reps". */
  detail?: (p: ExerciseTrendPoint) => string | undefined
  lowerIsBetter?: boolean
}

export interface ChartGroup {
  key: string
  title: string
  type: 'line' | 'bar'
  metrics: Metric[]
}

const sign = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '±')
const compact = (v: number) => (Math.abs(v) >= 10_000 ? `${formatNumber(v / 1000, 1)}k` : formatNumber(v, 1))

function weightMetric(
  key: string,
  label: string,
  unit: Unit,
  get: (p: ExerciseTrendPoint) => number | undefined,
  { signed = false, decimals = 2 } = {},
): Metric {
  const text = (v: number) => formatNumber(roundForReading(v, unit), decimals)
  return {
    key,
    label,
    value: (p) => {
      const kg = get(p)
      return kg == null ? undefined : kgToUnit(kg, unit)
    },
    format: (v) => `${signed && v > 0 ? '+' : ''}${text(v).replace('-', '−')} ${unit}`,
    axis: compact,
    delta: (d) => `${sign(d)}${text(Math.abs(d))} ${unit}`,
  }
}

export function chartGroups(exercise: Exercise, unit: Unit, points: ExerciseTrendPoint[]): ChartGroup[] {
  switch (exercise.kind) {
    case 'weight_reps': {
      const e1rm = weightMetric('e1rm', 'e1RM', unit, (p) => p.e1rmKg, { decimals: 1 })
      const top = {
        ...weightMetric('top', 'Top set', unit, (p) => p.topSetKg),
        detail: (p: ExerciseTrendPoint) => (p.topSetReps ? `× ${p.topSetReps} reps` : undefined),
      }
      const volume: Metric = {
        key: 'volume',
        label: 'Volume',
        value: (p) => (p.volumeKg == null ? undefined : displayWeight(p.volumeKg, unit)),
        format: (v) => `${formatWhole(v)} ${unit}`,
        axis: compact,
        delta: (d) => `${sign(d)}${formatWhole(Math.abs(d))} ${unit}`,
      }
      return [
        { key: 'strength', title: 'Strength', type: 'line', metrics: [e1rm, top] },
        { key: 'volume', title: exercise.perHand ? 'Volume (both hands)' : 'Volume', type: 'bar', metrics: [volume] },
      ]
    }
    case 'bodyweight_reps': {
      const reps: Metric = {
        key: 'reps',
        label: 'Best reps',
        value: (p) => p.bestReps,
        format: (v) => `${v} rep${v === 1 ? '' : 's'}`,
        axis: (v) => String(v),
        delta: (d) => `${sign(d)}${Math.abs(d)} rep${Math.abs(d) === 1 ? '' : 's'}`,
      }
      const metrics = [reps]
      if (points.some((p) => (p.topSetKg ?? 0) !== 0)) {
        metrics.push({
          ...weightMetric('load', 'Added weight', unit, (p) => p.topSetKg ?? 0, { signed: true }),
          detail: (p) => (p.topSetReps ? `× ${p.topSetReps} reps` : undefined),
        })
      }
      return [{ key: 'reps', title: 'Reps', type: 'line', metrics }]
    }
    case 'duration':
      return [
        {
          key: 'hold',
          title: 'Best hold',
          type: 'line',
          metrics: [
            {
              key: 'hold',
              label: 'Best hold',
              value: (p) => p.bestSeconds,
              format: formatDuration,
              axis: formatDuration,
              delta: (d) => `${sign(d)}${formatDuration(Math.abs(d))}`,
            },
          ],
        },
      ]
    case 'distance': {
      const du = distanceUnit(unit)
      const distance: Metric = {
        key: 'distance',
        label: 'Distance',
        value: (p) => (p.meters ? metersToDisplay(p.meters, unit) : undefined),
        format: (v) => `${formatNumber(v)} ${du}`,
        axis: (v) => formatNumber(v, 1),
        delta: (d) => `${sign(d)}${formatNumber(Math.abs(d))} ${du}`,
        detail: (p) => (p.seconds ? `in ${formatDuration(p.seconds)}` : undefined),
      }
      const pace: Metric = {
        key: 'pace',
        label: 'Pace',
        value: (p) => (p.meters && p.seconds ? paceInUnit(p.seconds / (p.meters / 1000), unit) : undefined),
        format: (v) => `${formatDuration(v)} /${du}`,
        axis: formatDuration,
        delta: (d) => `${sign(d)}${formatDuration(Math.abs(d))} /${du}`,
        detail: (p) => (p.meters ? formatDistance(p.meters, unit) : undefined),
        lowerIsBetter: true,
      }
      return [{ key: 'distance', title: 'Cardio', type: 'line', metrics: [distance, pace] }]
    }
  }
}
