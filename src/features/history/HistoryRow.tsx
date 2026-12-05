import { useMemo } from 'react'
import { Link } from 'react-router'
import { workoutSummary } from '../../domain/analytics'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { paths } from '../../paths'
import { formatElapsed, formatVolume } from './format'

export function HistoryRow({
  workout,
  exercisesById,
  unit,
  prCount,
}: {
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
    <Link to={paths.workout(workout.id)} className="flex min-h-14 items-center gap-3 px-3 py-2.5 transition-colors active:bg-surface-2">
      <div className="w-10 shrink-0 text-center leading-tight">
        <div className="text-[10px] font-medium uppercase text-muted">{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>
        <div className="text-lg font-semibold tabular-nums">{d.getDate()}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{workout.name || 'Workout'}</span>
          {prCount > 0 && <PrBadge count={prCount} />}
        </div>
        <div className="truncate text-xs text-muted">{meta.join(' · ')}</div>
      </div>
      <svg className="shrink-0 text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M9 18l6-6-6-6" />
      </svg>
    </Link>
  )
}

export function PrBadge({ count, label }: { count?: number; label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
      <TrophyIcon />
      {label ?? (count === 1 ? 'PR' : `${count} PRs`)}
    </span>
  )
}

export function TrophyIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4" />
    </svg>
  )
}
