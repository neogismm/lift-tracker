import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button, Card } from '../../components/ui'
import { detectAllPRs } from '../../domain/analytics'
import { getExerciseSessions } from '../../domain/history'
import type { Exercise, Unit, Workout } from '../../domain/types'
import { paths } from '../../paths'
import { formatDate, formatLoad, PR_SHORT } from '../history/format'
import { PrBadge } from '../history/HistoryRow'
import { bestE1rm, formatSets } from './formatSets'

const PAGE = 10

export function SessionList({ exercise, workouts, unit }: { exercise: Exercise; workouts: Workout[]; unit: Unit }) {
  const [limit, setLimit] = useState(PAGE)
  const sessions = useMemo(() => getExerciseSessions(workouts, exercise.id), [workouts, exercise.id])
  const names = useMemo(() => new Map(workouts.map((w) => [w.id, w.name])), [workouts])
  const prs = useMemo(() => detectAllPRs(workouts, new Map([[exercise.id, exercise]])), [workouts, exercise])

  return (
    <section>
      <h2 className="mb-2 flex items-baseline justify-between px-1">
        <span className="font-semibold">Sessions</span>
        {sessions.length > 0 && <span className="text-xs text-muted">{sessions.length}</span>}
      </h2>
      {sessions.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">No sessions yet. Add this exercise to a workout to start tracking it.</p>
        </Card>
      ) : (
        <>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-surface">
            {sessions.slice(0, limit).map((s) => {
              const kinds = prs.get(s.workoutId)?.map((p) => PR_SHORT[p.kind])
              const best = exercise.kind === 'weight_reps' ? bestE1rm(s.sets) : undefined
              return (
                <li key={s.entry.id}>
                  <Link to={paths.workout(s.workoutId)} className="block min-h-14 px-3 py-2.5 active:bg-surface-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{formatDate(s.date)}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted">{names.get(s.workoutId)}</span>
                      {best != null && <span className="shrink-0 text-xs tabular-nums text-muted">e1RM {formatLoad(best, unit, false, 1)}</span>}
                    </div>
                    <div className="mt-0.5 text-sm tabular-nums text-text/90">{formatSets(s.sets, exercise, unit)}</div>
                    {kinds && kinds.length > 0 && (
                      <div className="mt-1">
                        <PrBadge label={`PR · ${kinds.join(', ')}`} />
                      </div>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
          {sessions.length > limit && (
            <Button className="mt-2 w-full" onClick={() => setLimit(sessions.length)}>
              Show all {sessions.length} sessions
            </Button>
          )}
        </>
      )}
    </section>
  )
}
