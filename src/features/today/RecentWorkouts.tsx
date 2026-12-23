import { Link } from 'react-router'
import type { Workout } from '../../domain/types'
import { paths } from '../../paths'
import { workingSetCount } from '../workout/logic'
import { formatDay, formatMinutes, recentWorkouts } from './summary'

/** Last 3 finished workouts → their workout page (the full list lives in History). */
export function RecentWorkouts({ workouts, now }: { workouts: Workout[]; now: number }) {
  const recent = recentWorkouts(workouts, 3)
  if (recent.length === 0) return null

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted">Recent</h2>
        <Link
          to={paths.history()}
          className="-my-3 py-3 pl-4 text-sm text-accent transition-opacity active:opacity-70"
        >
          See all
        </Link>
      </div>
      <ul className="divide-y divide-border/40 overflow-hidden rounded-xl border border-border/60 bg-surface">
        {recent.map((w) => {
          const sets = workingSetCount(w)
          return (
            <li key={w.id}>
              <Link
                to={paths.workout(w.id)}
                className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors active:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{w.name || 'Workout'}</span>
                  <span className="block text-xs text-muted">{formatDay(w.startedAt, now)}</span>
                </span>
                <span className="shrink-0 text-right text-xs text-muted tabular-nums">
                  <span className="block">{formatMinutes((w.endedAt ?? w.startedAt) - w.startedAt)}</span>
                  <span className="block">
                    {sets} {sets === 1 ? 'set' : 'sets'}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
