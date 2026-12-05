import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Card } from '../../components/ui'
import { useExercises, useWorkouts } from '../../data/hooks'
import {
  regularsNotDoneThisWeek,
  usualExercises,
  weeklyCoverage,
  type GroupCoverage,
  type UsualExercise,
} from '../../domain/analytics'
import type { Exercise } from '../../domain/types'
import { formatNumber } from '../../domain/units'
import { paths } from '../../paths'
import { exerciseName } from './exerciseName'
import { formatAgo } from './summary'
import { useNow } from './useNow'

/** How many "regulars not done" exercises show before the "+N more" toggle. */
const REGULARS_VISIBLE = 6

/**
 * This week's muscle coverage, glanceable: the least-covered groups are rows (tap one for the
 * usual exercises that hit it), completed groups collapse into one checked line, and a short
 * "regulars not done yet" list nudges the exercises that usually appear in the user's week.
 */
export function CoverageCard() {
  const workouts = useWorkouts()
  const { byId } = useExercises()
  const now = useNow(60_000)
  const coverage = useMemo(() => weeklyCoverage(workouts, byId, now), [workouts, byId, now])
  const regulars = useMemo(() => regularsNotDoneThisWeek(workouts, byId, now), [workouts, byId, now])

  const [openGroup, setOpenGroup] = useState<GroupCoverage['key'] | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [showAllRegulars, setShowAllRegulars] = useState(false)
  const uid = useId()

  // Only the open group needs its exercise list; avoid scanning history ten times per render.
  const usual = useMemo(
    () => (openGroup ? usualExercises(workouts, byId, now, { group: openGroup }) : []),
    [openGroup, workouts, byId, now],
  )

  const notDone = coverage.filter((g) => g.status !== 'done')
  const done = coverage.filter((g) => g.status === 'done')
  const hit = coverage.filter((g) => g.sets > 0).length
  const regularsShown = showAllRegulars ? regulars : regulars.slice(0, REGULARS_VISIBLE)

  if (workouts.length === 0) {
    return (
      <Card className="animate-rise px-3 py-3">
        <h2 className="px-1 text-[15px] font-semibold">This week</h2>
        <p className="mt-1 px-1 text-[13px] text-muted">
          No workouts yet — your weekly muscle coverage will show up here.
        </p>
      </Card>
    )
  }

  const toggleGroup = (key: GroupCoverage['key']) => setOpenGroup((current) => (current === key ? null : key))
  const donePanelId = `${uid}-done`
  const doneLabels = done.map((g) => g.label).join(', ')

  return (
    <Card className="animate-rise px-3 py-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-[15px] font-semibold">This week</h2>
        <span
          className="text-xs text-muted"
          title="A group is hit once it has any working sets this week (primary muscles count 1, secondary ½). At 10 sets it's complete."
        >
          {hit} of {coverage.length} muscle groups hit
        </span>
      </div>

      <ul className="mt-1.5">
        {notDone.map((g) => (
          <li key={g.key}>
            <GroupRow
              group={g}
              panelId={`${uid}-${g.key}`}
              open={openGroup === g.key}
              onToggle={() => toggleGroup(g.key)}
              now={now}
              byId={byId}
              usual={openGroup === g.key ? usual : []}
            />
          </li>
        ))}
      </ul>

      {done.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
            aria-controls={showDone ? donePanelId : undefined}
            className="mt-0.5 flex min-h-10 w-full items-center gap-2 rounded-lg px-1 text-left text-[13px] text-muted transition-colors active:bg-surface-2"
          >
            <CheckIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1 truncate" title={doneLabels}>
              {doneLabels}
            </span>
            <span className="shrink-0 text-[11px]">{done.length} done</span>
            <ChevronIcon
              className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${showDone ? 'rotate-180' : ''}`}
            />
          </button>
          {showDone && (
            <ul id={donePanelId} className="animate-fade-in">
              {done.map((g) => (
                <li key={g.key}>
                  <GroupRow
                    group={g}
                    panelId={`${uid}-${g.key}`}
                    open={openGroup === g.key}
                    onToggle={() => toggleGroup(g.key)}
                    now={now}
                    byId={byId}
                    usual={openGroup === g.key ? usual : []}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {regulars.length > 0 && (
        <section className="mt-2 border-t border-border/40 pt-2">
          <h3 className="px-1 text-[11px] font-medium text-muted">Regulars not done this week</h3>
          <ul className="mt-0.5">
            {regularsShown.map((u) => (
              <li key={u.exerciseId}>
                <Link
                  to={paths.exercise(u.exerciseId)}
                  className="flex min-h-10 items-center gap-2 rounded-lg px-1 text-[13px] transition-colors active:bg-surface-2"
                >
                  <span className="min-w-0 flex-1 truncate">{exerciseName(byId, u.exerciseId)}</span>
                  <span className="shrink-0 text-[11px] text-muted">{formatAgo(u.lastDoneAt, now)}</span>
                  <ChevronIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
          {regulars.length > REGULARS_VISIBLE && (
            <button
              type="button"
              onClick={() => setShowAllRegulars((v) => !v)}
              aria-expanded={showAllRegulars}
              className="mt-0.5 min-h-10 w-full rounded-lg px-1 text-left text-[11px] font-medium text-accent transition-colors active:bg-surface-2"
            >
              {showAllRegulars ? 'Show less' : `+${regulars.length - REGULARS_VISIBLE} more`}
            </button>
          )}
        </section>
      )}
    </Card>
  )
}

function GroupRow({
  group,
  panelId,
  open,
  onToggle,
  now,
  byId,
  usual,
}: {
  group: GroupCoverage
  panelId: string
  open: boolean
  onToggle: () => void
  now: number
  byId: Map<string, Exercise>
  usual: UsualExercise[]
}) {
  const untouched = group.status === 'untouched'

  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-coverage-group={group.key}
        className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-1 text-left transition-colors active:bg-surface-2"
      >
        <span className="w-[76px] shrink-0">
          <span className={`block truncate text-[13px] leading-tight font-medium ${untouched ? 'text-muted' : ''}`}>
            {group.label}
          </span>
          {untouched && (
            <span className="block truncate text-[10px] leading-tight text-muted/70">
              {group.lastTrainedAt ? `last ${formatAgo(group.lastTrainedAt, now)}` : 'never trained'}
            </span>
          )}
        </span>
        <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
          <span
            className={`block h-full rounded-full transition-[width] duration-500 ${
              group.status === 'done' ? 'bg-accent' : 'bg-accent/80'
            }`}
            style={{ width: `${group.ratio * 100}%` }}
          />
        </span>
        <span className="w-[70px] shrink-0 text-right text-[11px] tabular-nums">
          {untouched ? (
            <span className="text-muted">Not yet</span>
          ) : (
            <>
              <span className={group.status === 'done' ? 'text-accent' : 'font-medium text-text'}>
                {formatNumber(group.sets)}
              </span>
              <span className="text-muted"> / {group.target} sets</span>
            </>
          )}
        </span>
        <ChevronIcon
          className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div id={panelId} className="animate-fade-in px-1 pt-0.5 pb-2 pl-2">
          <div className="mb-1 text-[11px] text-muted">
            {group.lastTrainedAt ? `Last trained ${formatAgo(group.lastTrainedAt, now)}` : 'Never trained'}
          </div>
          {usual.length > 0 ? (
            <ul className="space-y-0.5">
              {usual.map((u) => (
                <li key={u.exerciseId}>
                  <Link
                    to={paths.exercise(u.exerciseId)}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-1 text-[13px] transition-colors active:bg-surface-2"
                  >
                    <span className="min-w-0 flex-1 truncate">{exerciseName(byId, u.exerciseId)}</span>
                    {u.doneThisWeek ? (
                      <span className="flex shrink-0 items-center gap-1 text-[11px] text-accent">
                        <CheckIcon className="h-3 w-3" />
                        This week
                      </span>
                    ) : (
                      <span className="shrink-0 text-[11px] text-muted">{formatAgo(u.lastDoneAt, now)}</span>
                    )}
                    <ChevronIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-1 py-1.5 text-xs text-muted">No history yet for {group.label.toLowerCase()}.</p>
          )}
        </div>
      )}
    </>
  )
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  )
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}
