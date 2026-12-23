import { Link } from 'react-router'
import { useActiveWorkout } from '../data/hooks'
import type { Workout } from '../domain/types'
import { formatDuration } from '../domain/units'
import { useNow } from '../features/today/useNow'
import { restRemaining } from '../features/workout/rest'
import { useRest } from '../features/workout/restStore'
import { paths } from '../paths'

/** Slim "workout in progress" bar shown above the tab bar on every tab. */
export function ActiveWorkoutBar() {
  const workout = useActiveWorkout()
  if (!workout) return null
  // Remount per workout so the elapsed timer starts from the right time.
  return <ActiveWorkoutBarInner key={workout.id} workout={workout} />
}

function ActiveWorkoutBarInner({ workout }: { workout: Workout }) {
  const now = useNow(1000)
  const elapsed = formatDuration((now - workout.startedAt) / 1000)
  const rest = useSecondsLeft(workout.id, now)
  const sets = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0)

  return (
    <div className="border-b border-border/60 bg-accent/10">
      <Link
        to={paths.workout(workout.id)}
        className="mx-auto flex min-h-11 max-w-2xl items-center gap-2.5 px-4 py-2 text-sm transition-colors active:bg-accent/15"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{workout.name || 'Workout'}</span>
        {rest > 0 ? (
          <span className="shrink-0 font-semibold text-accent tabular-nums">Rest {formatDuration(rest)}</span>
        ) : (
          <>
            <span className="shrink-0 text-xs text-muted tabular-nums">
              {sets} {sets === 1 ? 'set' : 'sets'} done
            </span>
            <span className="shrink-0 font-medium tabular-nums">{elapsed}</span>
          </>
        )}
      </Link>
    </div>
  )
}

/** "Rest 1:49" while a rest is running, otherwise nothing. */
export function RestLeft({ workoutId }: { workoutId: string }) {
  const rest = useSecondsLeft(workoutId, useNow(1000))
  return rest > 0 ? <span className="font-semibold text-accent tabular-nums">Rest {formatDuration(rest)}</span> : null
}

function useSecondsLeft(workoutId: string, now: number): number {
  const rest = useRest(workoutId)
  return rest ? Math.ceil(restRemaining(rest, now)) : 0
}
