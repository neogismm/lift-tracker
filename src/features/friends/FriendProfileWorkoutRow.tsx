import { useMemo } from 'react'
import { Link } from 'react-router'
import { workoutSummary } from '../../domain/analytics'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { paths } from '../../paths'
import { formatElapsed, formatVolume } from '../history/format'
import { PrBadge } from '../history/HistoryRow'

/**
 * A row in a friend's workout list. Mirrors HistoryRow, but links to the read-only friend workout
 * instead of the viewer's own /workout/:id.
 */
export function FriendProfileWorkoutRow({
  userId,
  workout,
  exercisesById,
  unit,
  prCount,
}: {
  userId: string
  workout: Workout
  exercisesById: Map<string, Exercise>
  unit: Unit
  prCount: number
}) {
  const s = useMemo(() => workoutSummary(workout, exercisesById), [workout, exercisesById])
  const d = new Date(workout.startedAt)
  const meta = [
    s.durationMs != null ? formatElapsed(s.durationMs) : undefined,
    `${s.sets} set${s.sets === 1 ? '' : 's'}`,
    s.volumeKg > 0 ? formatVolume(s.volumeKg, unit) : undefined,
  ].filter(Boolean)

  return (
    <Link
      to={paths.friendWorkout(userId, workout.id)}
      className="flex min-h-14 items-center gap-3 px-3 py-2.5 transition-colors active:bg-surface-2"
    >
      <div className="w-10 shrink-0 text-center leading-tight">
        <div className="text-xs font-medium uppercase text-muted">{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>
        <div className="text-lg font-semibold tabular-nums">{d.getDate()}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="truncate font-medium">{workout.name || 'Workout'}</span>
          {prCount > 0 && <PrBadge count={prCount} />}
        </div>
        <div className="text-xs text-muted">{meta.map((m) => m!.replaceAll(' ', '\u00a0')).join(' · ')}</div>
      </div>
      <svg className="shrink-0 text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M9 18l6-6-6-6" />
      </svg>
    </Link>
  )
}
