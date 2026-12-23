import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '../../components/ui'
import type { ExerciseTrendPoint } from '../../domain/analytics'
import type { Exercise, ExerciseGoal, Unit } from '../../domain/types'
import { displayWeight } from '../../domain/units'
import { formatDate, formatShortDate } from '../history/format'
import { ACCENT, axisProps, GRID, lineLabel, MUTED } from '../progress/chartTheme'
import { useToday } from '../today/useNow'
import { goalTargetE1rm } from './goal'
import { chartGroups, type ChartGroup, type Metric } from './metrics'
import { Segmented } from './Segmented'

const DAY = 86_400_000
const RANGES = [
  { value: '1M', label: '1M', days: 31 },
  { value: '3M', label: '3M', days: 92 },
  { value: '6M', label: '6M', days: 183 },
  { value: '1Y', label: '1Y', days: 366 },
  { value: 'All', label: 'All', days: Infinity },
] as const
type RangeKey = (typeof RANGES)[number]['value']

interface Datum {
  date: number
  value: number
  point: ExerciseTrendPoint
}

export function ExerciseCharts({
  exercise,
  unit,
  points,
  goal,
}: {
  exercise: Exercise
  unit: Unit
  points: ExerciseTrendPoint[]
  goal?: ExerciseGoal
}) {
  const [range, setRange] = useState<RangeKey>('3M')
  const now = useToday()
  const groups = useMemo(() => chartGroups(exercise, unit, points), [exercise, unit, points])
  const goalE1rm = useMemo(
    () => (goal && exercise.kind === 'weight_reps' ? displayWeight(goalTargetE1rm(goal), unit) : undefined),
    [goal, exercise.kind, unit],
  )
  const inRange = useMemo(() => {
    const days = RANGES.find((r) => r.value === range)!.days
    if (days === Infinity) return points
    const cutoff = now - days * DAY
    return points.filter((p) => p.date >= cutoff)
  }, [points, range, now])

  if (points.length === 0) {
    return (
      <Card>
        <h2 className="font-semibold">Progress</h2>
        <p className="mt-1 text-sm text-muted">No sessions yet. Charts appear once you’ve logged this exercise in a finished workout.</p>
      </Card>
    )
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="px-1 font-semibold">Progress</h2>
        <Segmented ariaLabel="Chart range" options={RANGES.map((r) => ({ value: r.value, label: r.label }))} value={range} onChange={setRange} />
      </div>
      {groups.map((g) => (
        <ChartCard key={g.key} group={g} data={inRange} goalE1rm={g.key === 'strength' ? goalE1rm : undefined} />
      ))}
    </section>
  )
}

function ChartCard({ group, data: points, goalE1rm }: { group: ChartGroup; data: ExerciseTrendPoint[]; goalE1rm?: number }) {
  const [metricKey, setMetricKey] = useState(group.metrics[0].key)
  const metric = group.metrics.find((m) => m.key === metricKey) ?? group.metrics[0]
  const data = useMemo<Datum[]>(
    () =>
      points.flatMap((p) => {
        const value = metric.value(p)
        return value == null || !Number.isFinite(value) ? [] : [{ date: p.date, value, point: p }]
      }),
    [points, metric],
  )
  const reference = metric.key === 'e1rm' ? goalE1rm : undefined
  const last = data[data.length - 1]
  const delta = data.length >= 2 ? last.value - data[0].value : undefined
  const deltaText = delta != null ? metric.delta(delta) : ''
  const improved = delta != null && (metric.lowerIsBetter ? delta < 0 : delta > 0)

  return (
    <Card className="px-3 pb-2 pt-3">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
        <h3 className="text-sm font-medium text-muted">{group.title}</h3>
        {group.metrics.length > 1 && (
          <Segmented
            ariaLabel={`${group.title} metric`}
            options={group.metrics.map((m) => ({ value: m.key, label: m.label }))}
            value={metric.key}
            onChange={setMetricKey}
          />
        )}
      </div>
      {metric.key === 'e1rm' && (
        <p className="px-1 pb-1.5 text-xs text-muted">e1RM: the most you could lift once, estimated from your best set.</p>
      )}
      {last ? (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2 px-1">
            <span className="text-2xl font-semibold tabular-nums">{metric.format(last.value)}</span>
            {/[1-9]/.test(deltaText) && (
              <span className={`text-sm tabular-nums ${improved ? 'text-success' : 'text-muted'}`}>{deltaText}</span>
            )}
          </div>
          <div className="mt-2 -ml-1">
            <TrendChart name={`${metric.label} per workout`} type={group.type} metric={metric} data={data} reference={reference} />
          </div>
        </>
      ) : (
        <p className="px-1 py-8 text-center text-sm text-muted">No {metric.label.toLowerCase()} data in this range.</p>
      )}
    </Card>
  )
}

function TrendChart({
  name,
  type,
  metric,
  data,
  reference,
}: {
  name: string
  type: 'line' | 'bar'
  metric: Metric
  data: Datum[]
  reference?: number
}) {
  const style = { width: '100%', height: 190 }
  const margin = { top: 6, right: 10, bottom: 0, left: 0 }
  // Make sure a goal line above/below the session data still fits in the plot.
  const yDomain: [number | 'auto', number | 'auto'] = useMemo(() => {
    if (reference == null || data.length === 0) return ['auto', 'auto']
    let min = reference
    let max = reference
    for (const d of data) {
      if (d.value < min) min = d.value
      if (d.value > max) max = d.value
    }
    if (min === max) {
      min -= 1
      max += 1
    }
    const pad = (max - min) * 0.06
    return [min - pad, max + pad]
  }, [data, reference])
  const tooltip = (
    <Tooltip
      cursor={type === 'bar' ? { fill: GRID, fillOpacity: 0.35, stroke: 'none' } : { stroke: GRID }}
      isAnimationActive={false}
      content={({ active, payload }) => <ChartTooltip active={active} datum={payload?.[0]?.payload as Datum | undefined} metric={metric} />}
    />
  )
  const yAxis = (
    <YAxis
      {...axisProps}
      width="auto"
      tickFormatter={metric.axis}
      domain={type === 'bar' ? [0, 'auto'] : yDomain}
      reversed={metric.lowerIsBetter}
      allowDecimals
      tickCount={5}
    />
  )
  const grid = <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />

  if (type === 'bar') {
    return (
      <BarChart aria-label={name} responsive style={style} data={data} margin={margin}>
        {grid}
        <XAxis {...axisProps} dataKey="date" tickFormatter={(d: number) => formatShortDate(d, false)} minTickGap={24} />
        {yAxis}
        {tooltip}
        <Bar
          dataKey="value"
          fill={ACCENT}
          radius={[3, 3, 0, 0]}
          maxBarSize={28}
          isAnimationActive
          animationDuration={450}
          animationEasing="ease-out"
        />
      </BarChart>
    )
  }

  const single = data.length === 1
  return (
    <LineChart aria-label={name} responsive style={style} data={data} margin={margin}>
      {grid}
      <XAxis
        {...axisProps}
        dataKey="date"
        type="number"
        scale="time"
        domain={single ? [data[0].date - 3 * DAY, data[0].date + 3 * DAY] : ['dataMin', 'dataMax']}
        tickFormatter={(d: number) => formatShortDate(d, false)}
        minTickGap={28}
        padding={{ left: 8, right: 8 }}
      />
      {yAxis}
      {tooltip}
      {reference != null && (
        <ReferenceLine
          y={reference}
          stroke={MUTED}
          strokeWidth={1.5}
          strokeDasharray="4 4"
          ifOverflow="extendDomain"
          label={{ value: 'Goal e1RM', position: 'insideTopRight', ...lineLabel }}
        />
      )}
      <Line
        dataKey="value"
        type="monotone"
        stroke={ACCENT}
        strokeWidth={2}
        dot={data.length <= 40 ? { r: 3, fill: ACCENT, strokeWidth: 0 } : false}
        activeDot={{ r: 5, fill: ACCENT, stroke: '#09090b', strokeWidth: 2 }}
        isAnimationActive
        animationDuration={450}
        animationEasing="ease-out"
      />
    </LineChart>
  )
}

function ChartTooltip({ active, datum, metric }: { active?: boolean; datum?: Datum; metric: Metric }) {
  if (!active || !datum) return null
  const detail = metric.detail?.(datum.point)
  return (
    <div role="status" className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-muted">{formatDate(datum.date)}</div>
      <div className="font-semibold tabular-nums">
        {metric.format(datum.value)}
        {detail && <span className="font-normal text-muted"> {detail}</span>}
      </div>
    </div>
  )
}
