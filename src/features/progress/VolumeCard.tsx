import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '../../components/ui'
import type { WeekVolume } from '../../domain/analytics'
import type { Unit } from '../../domain/types'
import { displayWeight } from '../../domain/units'
import { formatShortDate, formatVolume } from '../history/format'
import { ACCENT, axisProps, compact, GRID } from './chartTheme'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

interface Datum {
  start: number
  value: number
  week: WeekVolume
}

/** Total weekly training volume in the user's unit (per-hand exercises doubled). */
export function VolumeCard({ weeks: range, unit }: { weeks: WeekVolume[]; unit: Unit }) {
  // Weeks before the first workout are not training weeks: they would drag the average down.
  const first = range.findIndex((w) => w.volumeKg > 0)
  const weeks = first < 0 ? range : range.slice(Math.min(first, Math.max(0, range.length - 8)))
  const reduced = usePrefersReducedMotion()
  const data: Datum[] = weeks.map((w) => ({ start: w.start, value: Math.round(displayWeight(w.volumeKg, unit)), week: w }))
  const totalKg = weeks.reduce((sum, w) => sum + w.volumeKg, 0)
  const trainedWeeks = range.length - Math.max(0, first)
  const avgKg = trainedWeeks > 0 ? totalKg / trainedWeeks : 0

  return (
    <Card className="px-3 pb-2 pt-3">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="font-semibold">Volume</h2>
        <span className="text-sm font-semibold tabular-nums">{formatVolume(totalKg, unit)}</span>
      </div>
      <p className="mt-0.5 px-1 text-xs text-muted">
        {trainedWeeks} {trainedWeeks === 1 ? 'week' : 'weeks'} · {formatVolume(avgKg, unit)} avg / week
      </p>
      <div className="mt-2 -ml-1">
        <BarChart aria-label="Volume per week" responsive style={{ width: '100%', height: 160 }} data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
          <XAxis
            {...axisProps}
            dataKey="start"
            tickFormatter={(d: number) => formatShortDate(d, false)}
            minTickGap={24}
          />
          <YAxis {...axisProps} width="auto" tickFormatter={compact} allowDecimals={false} tickCount={4} />
          <Tooltip
            isAnimationActive={false}
            cursor={{ fill: GRID, fillOpacity: 0.35, stroke: 'none' }}
            content={({ active, payload }) => <VolumeTooltip active={active} datum={payload?.[0]?.payload as Datum | undefined} unit={unit} />}
          />
          <Bar
            dataKey="value"
            fill={ACCENT}
            radius={[3, 3, 0, 0]}
            maxBarSize={28}
            isAnimationActive={!reduced}
            animationDuration={450}
            animationEasing="ease-out"
          />
        </BarChart>
      </div>
    </Card>
  )
}

function VolumeTooltip({ active, datum, unit }: { active?: boolean; datum?: Datum; unit: Unit }) {
  if (!active || !datum) return null
  return (
    <div role="status" className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-muted">Week of {formatShortDate(datum.start, false)}</div>
      <div className="font-semibold tabular-nums">{formatVolume(datum.week.volumeKg, unit)}</div>
    </div>
  )
}
