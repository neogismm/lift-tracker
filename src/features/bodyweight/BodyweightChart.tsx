import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'
import type { BodyweightEntry, Unit } from '../../domain/types'
import { displayWeight, formatNumber } from '../../domain/units'
import {
  BODYWEIGHT_RANGES,
  entriesSince,
  formatAxisDate,
  formatEntryDate,
  localDateKey,
  movingAverage,
  type BodyweightRange,
} from './bodyweight'

// Mirrors the tokens in src/index.css (SVG attributes can't use Tailwind classes).
const ACCENT = '#a3e635'
const MUTED = '#a1a1aa'
const GRID = '#3f3f46'
const DAY = 86_400_000

interface Datum {
  date: string
  time: number
  average: number
  raw: number
  count: number
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const axisProps = {
  stroke: MUTED,
  tick: { fontSize: 11, fill: MUTED },
  tickLine: false,
  axisLine: false,
} as const

/** 7-day moving average of the log, with 1M / 3M / 1Y ranges. Lazy-loaded (Recharts is heavy). */
export function BodyweightChart({ entries, unit }: { entries: BodyweightEntry[]; unit: Unit }) {
  const [range, setRange] = useState<BodyweightRange>('3M')
  const [now] = useState(() => Date.now())
  const [animate] = useState(() => !prefersReducedMotion())
  const all = useMemo(() => movingAverage(entries), [entries])
  const days = BODYWEIGHT_RANGES.find((r) => r.value === range)!.days
  const data = useMemo<Datum[]>(() => {
    const since = new Set(entriesSince(entries, days, now).map((e) => e.date))
    return all
      .filter((p) => since.has(p.date))
      .map((p) => ({
        date: p.date,
        time: new Date(`${p.date}T12:00:00`).getTime(),
        average: displayWeight(p.averageKg, unit),
        raw: displayWeight(p.rawKg, unit),
        count: p.count,
      }))
  }, [all, days, entries, now, unit])

  if (data.length === 0) {
    return (
      <div className="space-y-2">
        <RangePicker value={range} onChange={setRange} />
        <p className="py-8 text-center text-sm text-muted">No entries in this range.</p>
      </div>
    )
  }

  const single = data.length === 1
  const last = data[data.length - 1]
  return (
    <div className="space-y-1">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-muted">7-day average</h3>
        <RangePicker value={range} onChange={setRange} />
      </div>
      <div className="-ml-1">
        <LineChart responsive style={{ width: '100%', height: 180 }} data={data} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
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
          <YAxis
            {...axisProps}
            width={40}
            domain={['auto', 'auto']}
            tickFormatter={(v: number) => formatNumber(v, 1)}
            allowDecimals
            tickCount={4}
          />
          <Tooltip
            cursor={{ stroke: GRID }}
            isAnimationActive={false}
            content={({ active, payload }) => <ChartTooltip active={active} datum={payload?.[0]?.payload as Datum | undefined} unit={unit} />}
          />
          <Line
            dataKey="average"
            type="monotone"
            stroke={ACCENT}
            strokeWidth={2}
            dot={data.length <= 40 ? { r: 2.5, fill: ACCENT, strokeWidth: 0 } : false}
            activeDot={{ r: 5, fill: ACCENT, stroke: '#09090b', strokeWidth: 2 }}
            isAnimationActive={animate}
            animationDuration={450}
            animationEasing="ease-out"
          />
        </LineChart>
      </div>
      <p className="px-1 text-xs text-muted">
        {last.count === 1 ? 'Based on 1 entry' : `Average of the last ${last.count} entries`}: {formatNumber(last.average, 1)}{' '}
        {unit}
      </p>
    </div>
  )
}

function RangePicker({ value, onChange }: { value: BodyweightRange; onChange: (value: BodyweightRange) => void }) {
  return (
    <div role="group" aria-label="Chart range" className="flex rounded-lg bg-surface-2 p-0.5">
      {BODYWEIGHT_RANGES.map((range) => {
        const active = range.value === value
        return (
          <button
            key={range.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(range.value)}
            className={`h-10 w-11 rounded-md text-xs font-medium transition-colors ${
              active ? 'bg-accent text-accent-ink' : 'text-muted active:bg-border'
            }`}
          >
            {range.label}
          </button>
        )
      })}
    </div>
  )
}

function ChartTooltip({ active, datum, unit }: { active?: boolean; datum?: Datum; unit: Unit }) {
  if (!active || !datum) return null
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-muted">{formatEntryDate(datum.date)}</div>
      <div className="font-semibold tabular-nums">
        {formatNumber(datum.average)} {unit}
        <span className="font-normal text-muted"> avg</span>
      </div>
      <div className="text-muted tabular-nums">
        {formatNumber(datum.raw)} {unit} logged
      </div>
    </div>
  )
}
