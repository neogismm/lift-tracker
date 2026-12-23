import { useId, useState } from 'react'
import { Link } from 'react-router'
import { ChevronIcon } from '../../components/icons'
import { Card } from '../../components/ui'
import {
  DEFAULT_WEEKLY_SET_TARGET,
  MUSCLE_GROUPS,
  TRACKED_GROUPS,
  muscleGroupWeekStats,
  type MuscleGroupStats,
  type MuscleSets,
} from '../../domain/analytics'
import { formatNumber } from '../../domain/units'
import { paths } from '../../paths'
import { formatShortDate } from '../history/format'

/** Same weekly target as the Today coverage card. */
const TARGET = DEFAULT_WEEKLY_SET_TARGET
const GROUP_ORDER = new Map(MUSCLE_GROUPS.map((g, i) => [g.key, i]))
const UNTRACKED_GROUPS = MUSCLE_GROUPS.filter((g) => !TRACKED_GROUPS.includes(g.key))

const byAverage = (a: MuscleGroupStats, b: MuscleGroupStats) =>
  b.avgPerWeek - a.avgPerWeek || GROUP_ORDER.get(a.key)! - GROUP_ORDER.get(b.key)!

/**
 * Average weekly working sets per muscle group, over the weeks the user has actually trained.
 * Rows open into a small week-by-week chart; the four groups that only get indirect work hide
 * behind a toggle. The current partial week never enters the average.
 */
export function MuscleSetsCard({ data, showTodayLink }: { data: MuscleSets; showTodayLink: boolean }) {
  const [openKey, setOpenKey] = useState<MuscleGroupStats['key'] | null>(null)
  const [showAll, setShowAll] = useState(false)
  const uid = useId()

  if (data.weeksAveraged === 0) {
    return (
      <Card className="px-3 py-3">
        <h2 className="px-1 font-semibold">Weekly sets by muscle</h2>
        <p className="mt-1 px-1 text-[0.8125rem] text-muted">
          Weekly averages show up here after the first full week of training.
        </p>
        {showTodayLink && (
          <Link to={paths.home()} className="mt-1 block px-1 text-[0.8125rem] text-accent">
            This week so far is on Today →
          </Link>
        )}
      </Card>
    )
  }

  const max = Math.ceil(Math.max(TARGET * 1.5, ...data.groups.map((g) => g.avgPerWeek)) / 5) * 5
  const tracked = data.groups.filter((g) => TRACKED_GROUPS.includes(g.key)).sort(byAverage)
  const untracked = data.groups.filter((g) => !TRACKED_GROUPS.includes(g.key)).sort(byAverage)
  const toggle = (key: MuscleGroupStats['key']) => setOpenKey((current) => (current === key ? null : key))
  const moreId = `${uid}-more`

  const row = (group: MuscleGroupStats) => (
    <li key={group.key}>
      <MuscleRow
        group={group}
        max={max}
        weekStarts={data.weekStarts}
        panelId={`${uid}-${group.key}`}
        open={openKey === group.key}
        onToggle={() => toggle(group.key)}
      />
    </li>
  )

  return (
    <Card className="px-3 pb-3 pt-3">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="font-semibold">Weekly sets by muscle</h2>
        <span className="text-xs text-muted">
          {data.weeksAveraged === 1 ? 'last week' : `avg of ${data.weeksAveraged} wks`}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 px-1 text-xs text-muted">
        <span className="inline-block w-4 shrink-0 border-t border-dashed border-muted" />
        {TARGET} sets / week target
      </div>

      <div
        aria-hidden="true"
        className="@container mt-1.5 text-xs text-muted"
      >
        <div className="grid grid-cols-[5rem_1fr_2.125rem_0.875rem] gap-2 px-1">
          <span className="relative col-start-2 h-4">
            <span className="absolute left-0 top-0">0</span>
            <span className="absolute top-0 -translate-x-1/2" style={{ left: `${(TARGET / max) * 100}%` }}>
              {TARGET}
            </span>
            {/* No room next to the target when the text is large. */}
            <span className="absolute right-0 top-0 @max-[14rem]:hidden">{formatNumber(max)}</span>
          </span>
        </div>
      </div>

      <ul>{tracked.map(row)}</ul>

      {UNTRACKED_GROUPS.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            aria-expanded={showAll}
            aria-controls={showAll ? moreId : undefined}
            className="mt-0.5 flex min-h-11 w-full flex-wrap items-center gap-x-1 rounded-lg px-1 text-left text-xs text-accent transition-colors active:bg-surface-2"
          >
            {showAll ? 'Show less' : `Show ${UNTRACKED_GROUPS.length} more`}
            {!showAll && (
              <span className="text-muted">· {UNTRACKED_GROUPS.map((g) => g.label.toLowerCase()).join(', ')}</span>
            )}
          </button>
          {showAll && <ul id={moreId} className="animate-fade-in">{untracked.map(row)}</ul>}
        </>
      )}

      <p className="mt-2 px-1 text-xs text-pretty text-muted">
        Working sets from finished workouts. Secondary muscles count ½.
      </p>
    </Card>
  )
}

function MuscleRow({
  group,
  max,
  weekStarts,
  panelId,
  open,
  onToggle,
}: {
  group: MuscleGroupStats
  max: number
  weekStarts: number[]
  panelId: string
  open: boolean
  onToggle: () => void
}) {
  const atTarget = group.avgPerWeek >= TARGET

  return (
    <>
      <button
        type="button"
        data-muscle-group={group.key}
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${group.label}, ${formatNumber(group.avgPerWeek, 1)} sets per week average`}
        className={`grid min-h-11 w-full grid-cols-[5rem_1fr_2.125rem_0.875rem] items-center gap-2 px-1 text-left transition-colors ${
          open ? 'rounded-t-lg bg-surface-2' : 'rounded-lg active:bg-surface-2'
        }`}
      >
        <span className="truncate text-[0.8125rem]">{group.label}</span>
        <span aria-hidden="true" className="relative flex h-11 items-center">
          <span className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
            <span
              className={`block h-full rounded-full ${atTarget ? 'bg-accent' : 'bg-accent/40'}`}
              style={{ width: `${Math.min(100, (group.avgPerWeek / max) * 100)}%` }}
            />
          </span>
          <span
            className="absolute inset-y-0 border-l border-dashed border-muted/50"
            style={{ left: `${(TARGET / max) * 100}%` }}
          />
        </span>
        <span
          className={`text-right text-[0.8125rem] tabular-nums ${
            atTarget ? 'font-semibold text-text' : 'font-medium text-muted'
          }`}
        >
          {formatNumber(group.avgPerWeek, 1)}
        </span>
        <ChevronIcon
          className={`h-3.5 w-3.5 text-muted transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
        />
      </button>
      {open && <MuscleDetail id={panelId} group={group} weekStarts={weekStarts} />}
    </>
  )
}

function MuscleDetail({ id, group, weekStarts }: { id: string; group: MuscleGroupStats; weekStarts: number[] }) {
  const stats = muscleGroupWeekStats(group)
  const scale = Math.max(TARGET * 1.2, ...group.weeks)
  const gap = group.weeks.length > 16 ? 'gap-px' : 'gap-1'
  const middle = group.weeks.length >= 3 ? Math.floor((group.weeks.length - 1) / 2) : null

  return (
    <div id={id} className="animate-fade-in rounded-b-lg bg-surface-2 px-2 pb-2.5 pt-2">
      <div aria-hidden="true" className="relative">
        <div
          className="absolute inset-x-0 border-t border-dashed border-muted/50"
          style={{ bottom: `${(TARGET / scale) * 100}%` }}
        />
        <div className={`flex h-16 items-end ${gap}`}>
          {group.weeks.map((sets, i) => (
            <span key={weekStarts[i] ?? i} className="relative flex h-full flex-1 items-end">
              <span
                className={`block w-full rounded-t-sm ${weekBarClass(sets, i === group.weeks.length - 1)}`}
                style={{ height: `${(sets / scale) * 100}%` }}
              />
            </span>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="relative mt-1 h-3 text-xs leading-3 text-muted">
        {weekStarts[0] != null && <span className="absolute left-0">{formatShortDate(weekStarts[0], false)}</span>}
        {middle != null && weekStarts[middle] != null && (
          <span
            className="absolute -translate-x-1/2"
            style={{ left: `${((middle + 0.5) / group.weeks.length) * 100}%` }}
          >
            {formatShortDate(weekStarts[middle], false)}
          </span>
        )}
        <span className="absolute right-0">Now</span>
      </div>
      <p data-muscle-detail={group.key} className="mt-1.5 text-xs text-muted">
        Trained{' '}
        <b className="font-semibold text-text">
          {stats.trainedWeeks} of {stats.weeks}
        </b>{' '}
        weeks · hit {TARGET}+ in <b className="font-semibold text-text">{stats.weeksAtTarget}</b> · best{' '}
        <b className="font-semibold text-text">{formatNumber(stats.bestWeek, 1)}</b> ·{' '}
        <b className="font-semibold text-text">{formatNumber(stats.thisWeek, 1)}</b> so far this week
      </p>
    </div>
  )
}

/** Full weeks at/above target are solid; the current partial week is only a dashed outline. */
function weekBarClass(sets: number, current: boolean): string {
  if (current) return 'border border-b-0 border-dashed border-accent'
  return sets >= TARGET ? 'bg-accent' : 'bg-accent/40'
}
