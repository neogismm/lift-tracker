import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { CheckIcon, ChevronIcon } from '../../components/icons'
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

/**
 * This week's muscle coverage, glanceable: every group with its sets and a bar (tap one for the usual
 * exercises that hit it), and a short list of the exercises that usually appear in the user's week but
 * haven't been done yet.
 */
export function CoverageCard() {
  const workouts = useWorkouts()
  const { byId } = useExercises()
  const now = useNow(60_000)
  const coverage = useMemo(() => weeklyCoverage(workouts, byId, now), [workouts, byId, now])
  const regulars = useMemo(() => regularsNotDoneThisWeek(workouts, byId, now), [workouts, byId, now])

  const [openGroup, setOpenGroup] = useState<GroupCoverage['key'] | null>(null)
  const [showAllRegulars, setShowAllRegulars] = useState(false)
  const uid = useId()

  // Only the open group needs its exercise list; avoid scanning history ten times per render.
  const usual = useMemo(
    () => (openGroup ? usualExercises(workouts, byId, now, { group: openGroup }) : []),
    [openGroup, workouts, byId, now],
  )

  const open = coverage.find((g) => g.key === openGroup)
  const hit = coverage.filter((g) => g.sets > 0).length

  if (workouts.length === 0) {
    return (
      <Card className="animate-rise px-3 py-3">
        <h2 className="px-1 text-[0.9375rem] font-semibold">Muscles this week</h2>
        <p className="mt-1 px-1 text-[0.8125rem] text-muted">
          No workouts yet — your weekly muscle coverage will show up here.
        </p>
      </Card>
    )
  }

  const toggleGroup = (key: GroupCoverage['key']) => setOpenGroup((current) => (current === key ? null : key))

  return (
    <Card className="animate-rise px-3 py-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-[0.9375rem] font-semibold">Muscles this week</h2>
        <span
          className="text-xs text-muted"
          title="A group is hit once it has any working sets this week (primary muscles count 1, secondary ½). At 10 sets it's complete."
        >
          {hit} of {coverage.length} muscle groups hit
        </span>
      </div>

      {/* Two columns, or one when the text is too large for two. */}
      <ul className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(max(7.5rem,40%),1fr))] gap-x-4">
        {coverage.map((g) => (
          <li key={g.key}>
            <GroupCell group={g} open={openGroup === g.key} panelId={`${uid}-panel`} onToggle={() => toggleGroup(g.key)} />
          </li>
        ))}
      </ul>
      {open && <GroupPanel id={`${uid}-panel`} group={open} now={now} byId={byId} usual={usual} />}

      {regulars.length > 0 && (
        <section className="mt-1.5 border-t border-border/40 pt-1">
          <button
            type="button"
            onClick={() => setShowAllRegulars((v) => !v)}
            aria-expanded={showAllRegulars}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-[0.8125rem] transition-colors active:bg-surface-2"
          >
            <span className="min-w-0 flex-1">
              {regulars.length} of your usual exercises not done yet
            </span>
            <ChevronIcon className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-200 ${showAllRegulars ? 'rotate-90' : ''}`} />
          </button>
          {showAllRegulars && (
            <ul className="animate-fade-in">
              {regulars.map((u) => (
                <li key={u.exerciseId}>
                  <Link
                    to={paths.exercise(u.exerciseId)}
                    className="flex min-h-11 items-center gap-2 rounded-lg px-1 text-[0.8125rem] transition-colors active:bg-surface-2"
                  >
                    <span className="line-clamp-2 min-w-0 flex-1">{exerciseName(byId, u.exerciseId)}</span>
                    <span className="shrink-0 text-xs text-muted">{formatAgo(u.lastDoneAt, now)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Card>
  )
}

function GroupCell({ group, open, panelId, onToggle }: { group: GroupCoverage; open: boolean; panelId: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      data-coverage-group={group.key}
      className={`flex min-h-11 w-full flex-col justify-center gap-1.5 rounded-lg px-1 text-left transition-colors active:bg-surface-2 ${open ? 'bg-surface-2/60' : ''}`}
    >
      <span className="flex w-full items-baseline justify-between gap-2">
        <span className="truncate text-[0.8125rem] leading-none font-medium">{group.label}</span>
        <span className="shrink-0 text-xs leading-none text-muted tabular-nums">
          <span className={group.status === 'done' ? 'font-medium text-accent' : group.sets > 0 ? 'font-medium text-text' : ''}>{formatNumber(group.sets)}</span>/{group.target}
        </span>
      </span>
      <span aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-surface-2">
        <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${group.ratio * 100}%` }} />
      </span>
    </button>
  )
}

function GroupPanel({ id, group, now, byId, usual }: { id: string; group: GroupCoverage; now: number; byId: Map<string, Exercise>; usual: UsualExercise[] }) {
  return (
    <div id={id} className="mt-1 animate-fade-in rounded-lg bg-surface-2/60 px-2 py-1.5">
      <div className="px-1 py-1 text-xs text-muted">
        {group.label} · {group.lastTrainedAt ? `last trained ${formatAgo(group.lastTrainedAt, now)}` : 'never trained'}
      </div>
      {usual.length > 0 ? (
        <ul>
          {usual.map((u) => (
            <li key={u.exerciseId}>
              <Link to={paths.exercise(u.exerciseId)} className="flex min-h-11 items-center gap-2 rounded-lg px-1 text-[0.8125rem] transition-colors active:bg-surface-2">
                <span className="line-clamp-2 min-w-0 flex-1">{exerciseName(byId, u.exerciseId)}</span>
                {u.doneThisWeek ? (
                  <span className="flex shrink-0 items-center gap-1 text-xs text-accent">
                    <CheckIcon className="h-3 w-3" />
                    This week
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-muted">{formatAgo(u.lastDoneAt, now)}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1 pb-1 text-xs text-muted">No history yet for {group.label.toLowerCase()}.</p>
      )}
    </div>
  )
}
