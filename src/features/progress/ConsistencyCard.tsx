import { Bar, BarChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '../../components/ui'
import type { WeekCount } from '../../domain/analytics'
import type { StreakInfo } from '../../domain/streak'
import { formatShortDate } from '../history/format'
import { ACCENT, axisProps, GRID, MUTED } from './chartTheme'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

/** Workouts per week with the weekly target as a dashed line, plus current/best weekly streaks. */
export function ConsistencyCard({ weeks, streak, target }: { weeks: WeekCount[]; streak: StreakInfo; target: number }) {
  const reduced = usePrefersReducedMotion()
  const max = Math.max(4, target + 1, ...weeks.map((w) => w.workouts))
  return (
    <Card className="px-3 pb-2 pt-3">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="font-semibold">Consistency</h2>
        <span className="text-xs text-muted">workouts / week</span>
      </div>
      <div className="stat-grid mt-2 text-center">
        <Stat label="Current streak" value={streak.current} unit={streak.current === 1 ? 'week' : 'weeks'} />
        <Stat label="Best streak" value={streak.best} unit={streak.best === 1 ? 'week' : 'weeks'} />
        <Stat label="This week" value={`${streak.thisWeek}/${target}`} unit="workouts" />
      </div>
      <div className="mt-2 flex items-center gap-1.5 px-1 text-xs text-muted">
        <span className="inline-block w-4 border-t border-dashed border-muted" />
        Target {target} workouts / week
      </div>
      <div className="mt-1 -ml-1">
        <BarChart
          aria-label="Workouts per week"
          responsive
          style={{ width: '100%', height: 150 }}
          data={weeks}
          margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
        >
          <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
          <XAxis
            {...axisProps}
            dataKey="start"
            tickFormatter={(d: number) => formatShortDate(d, false)}
            minTickGap={24}
          />
          <YAxis {...axisProps} width="auto" domain={[0, max]} allowDecimals={false} tickCount={4} />
          <Tooltip
            isAnimationActive={false}
            cursor={{ fill: GRID, fillOpacity: 0.35, stroke: 'none' }}
            content={({ active, payload }) => <WeekTooltip active={active} week={payload?.[0]?.payload as WeekCount | undefined} />}
          />
          <ReferenceLine y={target} stroke={MUTED} strokeDasharray="4 4" />
          <Bar
            dataKey="workouts"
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

function Stat({ label, value, unit }: { label: string; value: number | string; unit: string }) {
  return (
    <div className="rounded-lg bg-surface-2/60 px-2 py-1.5">
      <div className="text-lg font-semibold tabular-nums">
        {value}
        <span className="ml-1 text-xs font-normal text-muted">{unit}</span>
      </div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  )
}

function WeekTooltip({ active, week }: { active?: boolean; week?: WeekCount }) {
  if (!active || !week) return null
  return (
    <div role="status" className="rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-muted">Week of {formatShortDate(week.start, false)}</div>
      <div className="font-semibold tabular-nums">
        {week.workouts} workout{week.workouts === 1 ? '' : 's'}
      </div>
    </div>
  )
}
