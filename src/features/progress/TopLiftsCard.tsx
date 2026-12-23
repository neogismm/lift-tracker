import { Link } from 'react-router'
import { Line, LineChart, YAxis } from 'recharts'
import { Card } from '../../components/ui'
import type { TopLift, TopLiftPoint } from '../../domain/analytics'
import type { Unit } from '../../domain/types'
import { formatNumber, readableWeight, round } from '../../domain/units'
import { paths } from '../../paths'
import { ACCENT } from './chartTheme'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

/** The most-trained weight_reps lifts in the range with an e1RM sparkline each. */
export function TopLiftsCard({ lifts, unit, linkExercises = true }: { lifts: TopLift[]; unit: Unit; linkExercises?: boolean }) {
  const reduced = usePrefersReducedMotion()
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-baseline justify-between gap-2 px-4 pb-1 pt-3">
        <h2 className="font-semibold">Top lifts</h2>
        <span className="text-xs text-muted">latest estimated 1RM</span>
      </div>
      {lifts.length === 0 ? (
        <p className="px-4 pb-4 pt-1 text-sm text-muted">
          No weight-lifting trend yet. Train a weighted exercise twice in this range to see it here.
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {lifts.map((lift) => {
            const last = round(readableWeight(lift.lastE1rmKg, unit), 1)
            const first = round(readableWeight(lift.firstE1rmKg, unit), 1)
            const delta = Math.round((last - first) * 10) / 10
            const content = (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="line-clamp-2 text-sm font-medium">{lift.exercise.name}</div>
                  <div className="shrink-0 text-sm font-semibold tabular-nums">
                    {formatNumber(last, 1)}
                    <span className="ml-0.5 text-xs font-normal text-muted">{unit}</span>
                  </div>
                </div>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <div className="shrink-0 text-xs text-muted">
                    {lift.sessions} session{lift.sessions === 1 ? '' : 's'} ·{' '}
                    <span className={`tabular-nums ${delta > 0 ? 'text-success' : ''}`}>
                      {delta > 0 ? '+' : ''}
                      {formatNumber(delta, 1)}
                    </span>
                  </div>
                  <div aria-hidden className="h-8 w-28 min-w-0">
                    <Sparkline points={lift.points} animated={!reduced} />
                  </div>
                </div>
              </>
            )
            return (
              <li key={lift.exercise.id}>
                {linkExercises ? (
                  <Link
                    to={paths.exercise(lift.exercise.id)}
                    className="block px-4 py-2.5 transition-colors active:bg-surface-2"
                  >
                    {content}
                  </Link>
                ) : (
                  <div className="block px-4 py-2.5">{content}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function Sparkline({ points, animated }: { points: TopLiftPoint[]; animated: boolean }) {
  const values = points.map((p) => p.e1rmKg)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = (max - min) * 0.25 || Math.max(1, max * 0.02)
  return (
    <LineChart
      accessibilityLayer={false}
      responsive
      style={{ width: '100%', height: '100%' }}
      data={points}
      margin={{ top: 2, right: 2, bottom: 2, left: 2 }}
    >
      <YAxis hide domain={[min - pad, max + pad]} />
      <Line
        type="monotone"
        dataKey="e1rmKg"
        stroke={ACCENT}
        strokeWidth={1.5}
        dot={false}
        isAnimationActive={animated}
        animationDuration={400}
      />
    </LineChart>
  )
}
