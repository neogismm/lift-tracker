// Compact bodyweight entry points: a row on Today and a summary card on Progress. Both lead to the
// Bodyweight screen, where the full log lives.
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button, Card } from '../../components/ui'
import { useBodyweight, useSettings } from '../../data/hooks'
import { displayWeight } from '../../domain/units'
import { paths } from '../../paths'
import { ChevronIcon, ScaleIcon } from './BodyweightSections'
import {
  addDaysToKey,
  formatBodyweight,
  formatSignedChange,
  latestEntry,
  localDateKey,
  relativeDayLabel,
  trendChange,
  trendInPeriod,
  weeklyRate,
} from './bodyweight'
import { Sparkline } from './Sparkline'
import { LogWeightSheet } from './WeightSheets'

/** Today shows the row only while you're logging: someone who never weighs in isn't nagged. */
const TODAY_ROW_DAYS = 30


/** Today screen: latest weigh-in, and a one-tap log button until today's is in. */
export function BodyweightTodayRow({ now }: { now: number }) {
  const entries = useBodyweight()
  const { unit } = useSettings()
  const [logOpen, setLogOpen] = useState(false)
  const latest = latestEntry(entries)
  const today = localDateKey(now)
  const rate = useMemo(() => weeklyRate(entries, now), [entries, now])
  if (!latest || latest.date < addDaysToKey(today, -TODAY_ROW_DAYS)) return null

  const loggedToday = latest.date === today
  const rateValue = rate == null ? undefined : displayWeight(rate, unit)
  return (
    <Card className="flex items-center overflow-hidden p-0">
      <Link to={paths.bodyweight()} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-2 transition-colors active:bg-surface-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">
          <ScaleIcon />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted">Bodyweight</span>
          <span className="block truncate">
            <span className="font-semibold tabular-nums">
              {formatBodyweight(latest.weightKg, unit)} <span className="text-xs font-normal text-muted">{unit}</span>
            </span>
            <span className="text-xs text-muted">
              {' '}
              · {loggedToday ? 'today' : relativeDayLabel(latest.date, now).toLowerCase()}
              {loggedToday && rateValue != null && ` · ${formatSignedChange(rateValue)} ${unit}/wk`}
            </span>
          </span>
        </span>
        {loggedToday && <ChevronIcon />}
      </Link>
      {!loggedToday && (
        <Button variant="primary" size="sm" className="mr-3" onClick={() => setLogOpen(true)}>
          Log today
        </Button>
      )}
      <LogWeightSheet open={logOpen} onClose={() => setLogOpen(false)} />
    </Card>
  )
}

/** Progress screen: latest weigh-in and how the trend moved over the page's range. */
export function BodyweightSummaryCard({
  days,
  periodLabel,
  now,
  onLog,
}: {
  days: number
  periodLabel: string
  now: number
  /** Opens the log sheet (owned by the page: logging the first entry moves this card). */
  onLog: () => void
}) {
  const entries = useBodyweight()
  const { unit } = useSettings()
  const latest = latestEntry(entries)
  const points = useMemo(() => trendInPeriod(entries, days, now), [entries, days, now])
  const change = useMemo(() => trendChange(entries, days, now), [entries, days, now])

  if (!latest) {
    return (
      <Card className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">
          <ScaleIcon />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Bodyweight</div>
          <div className="text-xs text-muted">Log your weight to see its trend here.</div>
        </div>
        <Button size="sm" onClick={onLog}>
          Log weight
        </Button>
      </Card>
    )
  }

  const delta = change ? displayWeight(change.deltaKg, unit) : undefined
  return (
    <Link to={paths.bodyweight()} className="card block transition-colors active:bg-surface-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Bodyweight</h2>
        <ChevronIcon />
      </div>
      <div className="mt-1 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-2xl font-semibold tabular-nums">
            {formatBodyweight(latest.weightKg, unit)}
            <span className="ml-1 text-sm font-normal text-muted">{unit}</span>
          </div>
          <div className="truncate text-xs text-muted">
            {delta == null ? (
              relativeDayLabel(latest.date, now)
            ) : (
              <>
                <span className="font-medium text-text tabular-nums">
                  {Math.abs(delta) < 0.05 ? '±0' : formatSignedChange(delta)} {unit}
                </span>{' '}
                in {periodLabel}
              </>
            )}
          </div>
        </div>
        <Sparkline points={points} className="mb-1 h-10 w-32 shrink-0 text-accent" />
      </div>
    </Link>
  )
}
