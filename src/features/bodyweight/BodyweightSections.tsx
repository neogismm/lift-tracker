// The Bodyweight screen's sections: overview, trend chart and history.
import { lazy, Suspense, useMemo, useState } from 'react'
import { onRadioKeyDown, radioTabIndex } from '../../components/radioKeys'
import { Button, Card, Spinner } from '../../components/ui'
import type { BodyweightEntry, Unit } from '../../domain/types'
import { displayWeight, formatNumber, readableWeight } from '../../domain/units'
import {
  BODYWEIGHT_RANGES,
  formatBodyweight,
  formatEntryDate,
  formatGoalEta,
  formatSignedChange,
  goalProgress,
  groupByMonth,
  latestEntry,
  localDateKey,
  movingAverage,
  relativeDayLabel,
  trendChange,
  trendInPeriod,
  weeklyRate,
  type BodyweightRange,
} from './bodyweight'

// Recharts is heavy; load it only when the chart shows.
const BodyweightChart = lazy(() => import('./BodyweightChart').then((m) => ({ default: m.BodyweightChart })))

const num = (kg: number, unit: Unit, decimals?: number) => (decimals == null ? formatBodyweight(kg, unit) : formatNumber(readableWeight(kg, unit), decimals))

/** Latest weigh-in, 7-day average, weekly rate and goal. */
export function Overview({
  entries,
  unit,
  goalKg,
  now,
  onLog,
  onGoal,
}: {
  entries: BodyweightEntry[]
  unit: Unit
  goalKg: number | undefined
  now: number
  onLog: () => void
  onGoal: () => void
}) {
  const latest = latestEntry(entries)
  const average = useMemo(() => movingAverage(entries).at(-1), [entries])
  const rate = useMemo(() => weeklyRate(entries, now), [entries, now])
  if (!latest) return null

  const loggedToday = latest.date === localDateKey(now)
  const goal = goalKg != null ? goalProgress(latest.weightKg, goalKg, rate) : undefined
  // Colour the rate only when there's a goal to say which direction is good.
  const rateTone =
    rate == null || goalKg == null || Math.abs(rate) < 0.05 ? '' : Math.sign(rate) === Math.sign(goalKg - latest.weightKg) ? 'text-success' : 'text-warning'
  const rateValue = rate == null ? undefined : displayWeight(rate, unit)

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted">{loggedToday ? 'Today' : `Last weighed ${relativeDayLabel(latest.date, now).toLowerCase()}`}</div>
          <div className="text-[2.5rem] leading-tight font-bold tracking-[-0.03em] tabular-nums">
            {num(latest.weightKg, unit)}
            <span className="ml-1.5 text-lg font-semibold tracking-normal text-muted">{unit}</span>
          </div>
        </div>
        <Button variant={loggedToday ? 'secondary' : 'primary'} className="mt-1" onClick={onLog}>
          <PlusIcon />
          Log weight
        </Button>
      </div>

      <div className="stat-grid text-center">
        <Stat label="7-day avg" value={average ? num(average.averageKg, unit, 1) : '–'} unit={average ? unit : undefined} />
        <Stat
          label="Per week"
          value={rateValue == null ? '–' : formatSignedChange(rateValue)}
          unit={rateValue == null ? undefined : unit}
          tone={rateTone}
        />
        <button type="button" onClick={onGoal} className="rounded-lg bg-surface-2/60 px-2 py-1.5 transition-colors active:bg-border">
          {goalKg != null ? (
            <StatBody label="Goal" value={num(goalKg, unit)} unit={unit} />
          ) : (
            <StatBody label="Goal" value="Set" tone="text-accent" />
          )}
        </button>
      </div>

      {goal && (
        <p className="px-1 text-sm text-muted">
          {goal.status === 'reached' ? (
            <span className="font-medium text-success">Goal reached</span>
          ) : (
            <>
              <span className="font-medium text-text tabular-nums">
                {formatNumber(displayWeight(goal.remainingKg, unit), 1)} {unit}
              </span>{' '}
              to go
              {goal.weeks != null && formatGoalEta(goal.weeks) && <> · {formatGoalEta(goal.weeks)} at this pace</>}
            </>
          )}
        </p>
      )}
    </Card>
  )
}

function Stat(props: { label: string; value: string; unit?: string; tone?: string }) {
  return (
    <div className="rounded-lg bg-surface-2/60 px-2 py-1.5">
      <StatBody {...props} />
    </div>
  )
}

function StatBody({ label, value, unit, tone = '' }: { label: string; value: string; unit?: string; tone?: string }) {
  return (
    <>
      <div className={`text-lg font-semibold tabular-nums ${tone}`}>
        {value}
        {unit && <span className="ml-1 text-xs font-normal text-muted">{unit}</span>}
      </div>
      <div className="text-xs text-muted">{label}</div>
    </>
  )
}

/** Range picker, change over the range, and the chart. */
export function TrendCard({ entries, unit, goalKg, now }: { entries: BodyweightEntry[]; unit: Unit; goalKg: number | undefined; now: number }) {
  const [range, setRange] = useState<BodyweightRange>('3M')
  const days = BODYWEIGHT_RANGES.find((r) => r.value === range)!.days
  const points = useMemo(() => trendInPeriod(entries, days, now), [entries, days, now])
  const change = useMemo(() => trendChange(entries, days, now), [entries, days, now])
  const delta = change ? displayWeight(change.deltaKg, unit) : undefined

  return (
    <Card className="space-y-2 px-3 pt-3 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="font-semibold">Trend</h2>
        <RangePicker value={range} onChange={setRange} />
      </div>
      <div className="px-1 text-sm text-muted">
        {delta == null ? (
          'Not enough weigh-ins in this range'
        ) : (
          <>
            <span className="font-semibold text-text tabular-nums">
              {Math.abs(delta) < 0.05 ? '±0' : formatSignedChange(delta)} {unit}
            </span>{' '}
            since {formatEntryDate(change!.fromDate, now)}
          </>
        )}
      </div>

      {points.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">No weigh-ins in this range.</p>
      ) : (
        <Suspense fallback={<Spinner className="h-[200px] items-center" />}>
          <BodyweightChart points={points} unit={unit} goalKg={goalKg} />
        </Suspense>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 pb-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-muted/60" />
          Weigh-in
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-accent" />
          7-day average
        </span>
        {goalKg != null && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t border-dashed border-text/50" />
            Goal
          </span>
        )}
      </div>
    </Card>
  )
}

function RangePicker({ value, onChange }: { value: BodyweightRange; onChange: (value: BodyweightRange) => void }) {
  return (
    <div role="radiogroup" aria-label="Chart range" onKeyDown={onRadioKeyDown} className="flex max-w-full rounded-lg bg-surface-2 p-0.5">
      {BODYWEIGHT_RANGES.map((r) => {
        const active = r.value === value
        return (
          <button
            key={r.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={radioTabIndex(active)}
            onClick={() => onChange(r.value)}
            className={`h-11 w-11 min-w-0 rounded-md text-xs font-medium transition-colors ${
              active ? 'bg-accent text-accent-ink' : 'text-muted active:bg-border'
            }`}
          >
            {r.label}
          </button>
        )
      })}
    </div>
  )
}

const PAGE = 60

/** Every weigh-in by month, with the change from the one before. Tap a row to edit it. */
export function HistoryList({
  entries,
  unit,
  now,
  onEdit,
}: {
  entries: BodyweightEntry[]
  unit: Unit
  now: number
  onEdit: (entry: BodyweightEntry) => void
}) {
  const [limit, setLimit] = useState(PAGE)
  const sorted = useMemo(() => [...entries].sort((a, b) => b.date.localeCompare(a.date)), [entries])
  const groups = useMemo(() => groupByMonth(sorted.slice(0, limit), now), [sorted, limit, now])
  const olderOf = useMemo(() => new Map(sorted.map((e, i) => [e.id, sorted[i + 1]])), [sorted])

  return (
    <section className="space-y-3">
      <h2 className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">
        History <span className="font-normal normal-case">· {sorted.length} weigh-in{sorted.length === 1 ? '' : 's'}</span>
      </h2>
      {groups.map((group) => (
        <div key={group.key} className="space-y-1.5">
          <h3 className="px-1 text-[0.8125rem] font-medium">{group.label}</h3>
          <Card className="overflow-hidden p-0">
            <ul className="divide-y divide-border/50">
              {group.entries.map((entry) => {
                const older = olderOf.get(entry.id)
                const delta = older ? displayWeight(entry.weightKg, unit) - displayWeight(older.weightKg, unit) : undefined
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => onEdit(entry)}
                      aria-label={`${relativeDayLabel(entry.date, now)}: ${num(entry.weightKg, unit)} ${unit}. Edit`}
                      className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left transition-colors active:bg-surface-2"
                    >
                      <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
                        <span className="text-sm">{relativeDayLabel(entry.date, now)}</span>
                        <span className="text-xs text-muted tabular-nums">
                          {delta == null ? '' : Math.abs(delta) < 0.05 ? '±0' : formatSignedChange(delta)}
                        </span>
                      </span>
                      <span className="min-w-[4.5rem] shrink-0 text-right text-sm font-semibold tabular-nums">
                        {num(entry.weightKg, unit)}
                        <span className="ml-1 text-xs font-normal text-muted">{unit}</span>
                      </span>
                      <ChevronIcon />
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>
        </div>
      ))}
      {sorted.length > limit && (
        <Button variant="ghost" className="w-full" onClick={() => setLimit((n) => n + PAGE * 3)}>
          Show older
        </Button>
      )}
    </section>
  )
}

export function ScaleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M7.5 10a5 5 0 019 0" />
      <path d="M12 10.5l1.6-2.6" />
    </svg>
  )
}

export function ChevronIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-muted/70">
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}
