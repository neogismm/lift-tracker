import { useState } from 'react'
import { Link } from 'react-router'
import { Card } from '../../components/ui'
import type { PersonalRecord, RecentPR } from '../../domain/analytics'
import type { Exercise, Unit, Workout, WorkoutSet } from '../../domain/types'
import { paths } from '../../paths'
import { formatShortDate, formatRecordValue, PR_SHORT } from '../history/format'
import { TrophyIcon } from '../history/HistoryRow'

/** The latest strength records, one row per exercise per workout. */
export function RecentPRsCard({
  rows,
  exercisesById,
  workoutsById,
  unit,
  linkExercises = true,
}: {
  rows: RecentPR[]
  exercisesById: Map<string, Exercise>
  workoutsById: Map<string, Workout>
  unit: Unit
  /** False for a friend's data: rows are not links to the viewer's exercise pages. */
  linkExercises?: boolean
}) {
  const [showAll, setShowAll] = useState(false)
  const all = rows.flatMap((row) => {
    const exercise = exercisesById.get(row.exerciseId)
    return exercise ? [{ row, exercise }] : []
  })
  const visible = showAll ? all : all.slice(0, 3)

  return (
    <Card className="overflow-hidden p-0">
      <div className="px-4 pb-1 pt-3">
        <h2 className="font-semibold">Recent PRs</h2>
      </div>
      {visible.length === 0 ? (
        <p className="px-4 pb-4 pt-1 text-sm text-muted">
          No PRs yet. Beat an earlier set and it shows up here — the first workout of an exercise doesn’t count.
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {visible.map(({ row, exercise }) => {
            const set = setFor(workoutsById.get(row.workoutId), row.primary)
            const content = (
              <>
                <span className="shrink-0 text-warning">
                  <TrophyIcon size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 text-sm font-medium">{exercise.name}</div>
                  <div className="mt-0.5 flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-muted">
                      {row.kinds.map((k) => PR_SHORT[k]).join(' · ')} · {formatShortDate(row.date)}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {formatRecordValue(row.primary, unit, set, exercise.kind)}
                    </span>
                  </div>
                </div>
              </>
            )
            return (
              <li key={`${row.workoutId}:${row.exerciseId}`}>
                {linkExercises ? (
                  <Link
                    to={paths.exercise(exercise.id)}
                    className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors active:bg-surface-2"
                  >
                    {content}
                  </Link>
                ) : (
                  <div className="flex min-h-14 items-center gap-3 px-4 py-2.5">{content}</div>
                )}
              </li>
            )
          })}
          {all.length > 3 && (
            <li>
              <button type="button" className="min-h-11 w-full px-4 text-left text-sm text-accent active:bg-surface-2" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show fewer' : `Show all ${all.length}`}
              </button>
            </li>
          )}
        </ul>
      )}
    </Card>
  )
}

function setFor(workout: Workout | undefined, pr: PersonalRecord): WorkoutSet | undefined {
  if (!workout || !pr.setId) return undefined
  for (const entry of workout.exercises) {
    for (const set of entry.sets) if (set.id === pr.setId) return set
  }
  return undefined
}
