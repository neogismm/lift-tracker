// "Still to hit this week" chips for the live logger + the sheet of usual exercises for one group.
import { useState } from 'react'
import { Button, Sheet } from '../../components/ui'
import type { GroupCoverage, UsualExercise } from '../../domain/analytics'
import type { Exercise } from '../../domain/types'
import { ExerciseThumb } from '../exercises/ExerciseThumb'
import { CHIP_LIMIT, lastDoneLabel, remainingGroups, setsLabel, sheetTitle } from './coverage'

/**
 * Muscle groups below their weekly target, least covered first. Featured (empty workout) it is the
 * screen's main content; once there are exercises it collapses to one scrollable chip row.
 */
export function StillToHit({
  coverage,
  emptyWorkout,
  onPick,
}: {
  coverage: GroupCoverage[]
  /** No exercises yet: give the section an empty-state hero instead of a compact strip. */
  emptyWorkout: boolean
  onPick: (group: GroupCoverage) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const remaining = remainingGroups(coverage)

  if (remaining.length === 0) {
    return emptyWorkout ? (
      <section className="card animate-rise flex items-center gap-2 px-4 py-4 text-sm">
        <span aria-hidden className="text-success">
          ✓
        </span>
        All muscle groups hit this week
      </section>
    ) : (
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
        All muscle groups hit this week <span aria-hidden className="text-success">✓</span>
      </p>
    )
  }

  const shown = expanded ? remaining : remaining.slice(0, CHIP_LIMIT)
  const hidden = remaining.length - CHIP_LIMIT
  const target = remaining[0].target

  const chips = (
    <div
      role="group"
      aria-label="Muscle groups still to hit"
      className={
        emptyWorkout
          ? 'mt-4 flex flex-wrap gap-2'
          : '-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]'
      }
    >
      {shown.map((group) => (
        <GroupChip key={group.key} group={group} onClick={() => onPick(group)} />
      ))}
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="h-10 shrink-0 rounded-full px-3 text-xs text-muted underline underline-offset-2 active:text-text"
        >
          {expanded ? 'Less' : `+${hidden} more`}
        </button>
      )}
    </div>
  )

  if (emptyWorkout) {
    return (
      <section className="card animate-rise px-4 py-5">
        <h2 className="text-[11px] font-semibold tracking-[0.08em] text-accent uppercase">Still to hit this week</h2>
        <p className="mt-1 text-lg font-semibold tracking-[-0.01em]">Pick a muscle to start</p>
        <p className="mt-0.5 text-sm leading-relaxed text-muted">
          Tap a group and we’ll line up exercises you usually do for it.
        </p>
        {chips}
        <p className="mt-3 text-[11px] text-muted">Aim for {target} sets per group each week.</p>
      </section>
    )
  }

  return (
    <section className="rounded-xl border border-border/60 bg-surface px-3 py-2.5" aria-label="Still to hit this week">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h2 className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">Still to hit this week</h2>
        <span className="shrink-0 text-[11px] text-muted tabular-nums">
          {remaining.length} {remaining.length === 1 ? 'group' : 'groups'} left
        </span>
      </div>
      {chips}
    </section>
  )
}

function GroupChip({ group, onClick }: { group: GroupCoverage; onClick: () => void }) {
  const untouched = group.status === 'untouched'
  return (
    <button
      type="button"
      aria-label={`${group.label}: ${setsLabel(group)} sets this week`}
      onClick={onClick}
      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm whitespace-nowrap transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] ${
        untouched
          ? 'border-warning/50 bg-warning/10 font-semibold text-warning'
          : 'border-border bg-surface-2 text-text active:bg-border'
      }`}
    >
      <span>{group.label}</span>
      <span className={`text-xs tabular-nums ${untouched ? 'text-warning/75' : 'text-muted'}`}>{setsLabel(group)}</span>
    </button>
  )
}

/** Usual exercises for one group; tapping a row adds it and closes the sheet. */
export function GroupSuggestSheet({
  group,
  usual,
  hasHistory,
  exercisesById,
  now,
  onAdd,
  onBrowse,
  onClose,
}: {
  group: GroupCoverage | null
  usual: UsualExercise[]
  /** Any history for the group before excluding exercises already in this workout. */
  hasHistory: boolean
  exercisesById: Map<string, Exercise>
  now: number
  onAdd: (exerciseId: string) => void
  onBrowse: (group: GroupCoverage) => void
  onClose: () => void
}) {
  return (
    <Sheet open={group != null} onClose={onClose} title={group ? sheetTitle(group) : undefined}>
      {group != null && (
        <div className="pb-4">
          {usual.length === 0 ? (
            <div className="px-4 py-5">
              <p className="font-medium">
                {hasHistory
                  ? `Your usual ${group.label.toLowerCase()} exercises are already in this workout`
                  : `Nothing logged for ${group.label.toLowerCase()} yet`}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {hasHistory
                  ? 'Browse the library to add another one.'
                  : 'Browse the library and pick an exercise; next time it’ll be suggested here.'}
              </p>
              <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => onBrowse(group)}>
                Browse all {group.label.toLowerCase()} exercises
              </Button>
            </div>
          ) : (
            <>
              <h3 className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">Your usual exercises</h3>
              <ul aria-label={`Usual ${group.label.toLowerCase()} exercises`}>
                {usual.map((u) => {
                  const exercise = exercisesById.get(u.exerciseId)
                  if (!exercise) return null
                  return (
                    <li key={u.exerciseId} className="border-b border-border/40 last:border-0">
                      <button
                        type="button"
                        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors active:bg-surface-2"
                        onClick={() => onAdd(u.exerciseId)}
                      >
                        <ExerciseThumb exercise={exercise} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{exercise.name}</span>
                          <span className="block truncate text-xs text-muted">
                            {lastDoneLabel(u.lastDoneAt, u.doneThisWeek, now)}
                            {u.sessions > 1 ? ` · ${u.sessions} sessions` : ''}
                          </span>
                        </span>
                        <span
                          aria-hidden
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-lg leading-none text-accent"
                        >
                          +
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="px-4 pt-4">
                <Button size="lg" className="w-full" onClick={() => onBrowse(group)}>
                  Browse all {group.label.toLowerCase()} exercises
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}
