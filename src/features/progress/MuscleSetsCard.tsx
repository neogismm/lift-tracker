import { Card } from '../../components/ui'
import type { MuscleGroupStats } from '../../domain/analytics'
import { formatNumber } from '../../domain/units'

/** Productive hypertrophy range in working sets per muscle group per week. */
const BAND_FROM = 10
const BAND_TO = 20

/**
 * Horizontal bars of average weekly sets per muscle group, with the 10–20 "productive range"
 * shaded and groups below 10 sets/week highlighted. Primary muscles count 1 set, secondary ½.
 */
export function MuscleSetsCard({ stats, weeks }: { stats: MuscleGroupStats[]; weeks: number }) {
  const peak = Math.max(BAND_TO, ...stats.map((s) => Math.max(s.avgPerWeek, s.thisWeek)))
  const max = Math.ceil(peak / 5) * 5

  return (
    <Card className="px-3 pb-3 pt-3">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="font-semibold">Sets per muscle group</h2>
        <span className="text-xs text-muted">{weeks} wk avg</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-muted">
        <span className="inline-block h-2 w-3 shrink-0 rounded-sm bg-accent/20 ring-1 ring-inset ring-accent/30" />
        10–20 sets / week is productive
      </div>

      <ul className="mt-3 space-y-2">
        {stats.map((s) => {
          const low = s.avgPerWeek < BAND_FROM
          return (
            <li key={s.key}>
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-xs ${low ? 'text-warning' : 'text-text'}`}>{s.label}</span>
                <span className="text-[11px] tabular-nums text-muted">
                  <span className={`font-semibold ${low ? 'text-warning' : 'text-text'}`}>{formatNumber(s.avgPerWeek, 1)}</span> avg/wk
                  <span className="mx-1">·</span>
                  <span className="text-text">{formatNumber(s.thisWeek, 1)}</span> this wk
                </span>
              </div>
              <div
                className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2"
                title={`${s.label}: ${formatNumber(s.avgPerWeek, 1)} sets/week average, ${formatNumber(s.thisWeek, 1)} this week`}
              >
                <div
                  className="absolute inset-y-0 bg-accent/15 ring-1 ring-inset ring-accent/25"
                  style={{ left: `${(BAND_FROM / max) * 100}%`, width: `${((BAND_TO - BAND_FROM) / max) * 100}%` }}
                />
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${low ? 'bg-warning/80' : 'bg-accent'}`}
                  style={{ width: `${Math.min(100, (s.avgPerWeek / max) * 100)}%` }}
                />
              </div>
            </li>
          )
        })}
      </ul>

      <p className="mt-3 px-1 text-[11px] text-muted">
        Primary muscle = 1 set, secondary = ½ set. Working and failure sets only; the current week is shown separately.
      </p>
    </Card>
  )
}
