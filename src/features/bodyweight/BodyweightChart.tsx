import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import type { Unit } from '../../domain/types'
import { displayWeight, formatNumber, readableWeight } from '../../domain/units'
import { ACCENT, axisProps, GRID, lineLabel, MUTED } from '../progress/chartTheme'
import { usePrefersReducedMotion } from '../progress/usePrefersReducedMotion'
import { useToday } from '../today/useNow'
import { dateKeyToMs, formatAxisDate, formatBodyweight, formatEntryDate, localDateKey, yScale, type AveragePoint } from './bodyweight'

const TEXT = '#fafafa'
const BG = '#09090b'
const DAY = 86_400_000

interface Datum {
  date: string
  time: number
  average: number
  raw: number
  point: AveragePoint
}

/**
 * Every weigh-in as a faint dot, the 7-day average as the line, and the goal as a dashed rule.
 * `points` is already cut to the chosen range. Lazy-loaded (Recharts is heavy).
 */
export function BodyweightChart({ points, unit, goalKg }: { points: AveragePoint[]; unit: Unit; goalKg?: number }) {
  const animate = !usePrefersReducedMotion()
  const now = useToday()
  const data = useMemo<Datum[]>(
    () =>
      points.map((p) => ({
        date: p.date,
        time: dateKeyToMs(p.date) + DAY / 2,
        average: displayWeight(p.averageKg, unit),
        raw: displayWeight(p.rawKg, unit),
        point: p,
      })),
    [points, unit],
  )
  if (data.length === 0) return null

  const goal = goalKg != null ? displayWeight(goalKg, unit) : undefined
  const values = data.flatMap((d) => [d.raw, d.average])
  if (goal != null) values.push(goal)
  const { lo, hi, ticks } = yScale(Math.min(...values) - 0.2, Math.max(...values) + 0.2)
  const single = data.length === 1

  return (
    <div className="-ml-1">
      <LineChart aria-label="Bodyweight trend" responsive style={{ width: '100%', height: 200 }} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
        <XAxis
          {...axisProps}
          dataKey="time"
          type="number"
          scale="time"
          domain={single ? [data[0].time - 3 * DAY, data[0].time + 3 * DAY] : ['dataMin', 'dataMax']}
          tickFormatter={(ms: number) => formatAxisDate(localDateKey(ms), now)}
          minTickGap={28}
          padding={{ left: 8, right: 8 }}
        />
        <YAxis {...axisProps} width="auto" domain={[lo, hi]} ticks={ticks} tickFormatter={(v: number) => formatNumber(v, 1)} />
        {goal != null && (
          <ReferenceLine
            y={goal}
            stroke={TEXT}
            strokeOpacity={0.45}
            strokeDasharray="5 4"
            label={{ value: 'Goal', position: 'insideTopLeft', ...lineLabel }}
          />
        )}
        <Tooltip
          cursor={{ stroke: GRID }}
          isAnimationActive={false}
          content={({ active, payload }) => <ChartTooltip active={active} datum={payload?.[0]?.payload as Datum | undefined} unit={unit} />}
        />
        <Line
          dataKey="raw"
          stroke="transparent"
          strokeWidth={0}
          dot={{ r: 2.5, fill: MUTED, fillOpacity: 0.55, strokeWidth: 0 }}
          activeDot={{ r: 4, fill: TEXT, stroke: BG, strokeWidth: 2 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="average"
          type="monotone"
          stroke={ACCENT}
          strokeWidth={2.5}
          dot={single ? { r: 3, fill: ACCENT, strokeWidth: 0 } : false}
          activeDot={{ r: 5, fill: ACCENT, stroke: BG, strokeWidth: 2 }}
          isAnimationActive={animate}
          animationDuration={450}
          animationEasing="ease-out"
        />
      </LineChart>
    </div>
  )
}

function ChartTooltip({ active, datum, unit }: { active?: boolean; datum?: Datum; unit: Unit }) {
  if (!active || !datum) return null
  return (
    <div role="status" className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-muted">{formatEntryDate(datum.date)}</div>
      <div className="font-semibold tabular-nums">
        {formatBodyweight(datum.point.rawKg, unit)} {unit}
        <span className="font-normal text-muted"> weighed</span>
      </div>
      <div className="text-muted tabular-nums">
        <span className="text-accent">{formatNumber(readableWeight(datum.point.averageKg, unit), 1)}</span> {unit} 7-day avg
      </div>
    </div>
  )
}
