import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, Card } from '../../components/ui'
import { useData, useExercises } from '../../data/hooks'
import type { Routine, RoutineDay, Workout } from '../../domain/types'
import { paths } from '../../paths'
import { exerciseName } from './exerciseName'
import { previewsForDay } from './nextDay'
import { formatAgo, lastDoneOfDay, targetLabel } from './summary'

/** Active routine: the next day with a last-time → suggestion preview and a Start/Resume button. */
export function RoutineCard({
  routine,
  day,
  workouts,
  now,
  active,
  onStart,
  onPickDay,
  onResume,
  onDiscard,
}: {
  routine: Routine
  day: RoutineDay | undefined
  workouts: Workout[]
  now: number
  /** The workout in progress, if any: the primary button resumes it instead of starting another. */
  active: Workout | undefined
  onStart: (day: RoutineDay) => void
  onPickDay: () => void
  onResume: () => void
  onDiscard: () => void
}) {
  const { byId } = useExercises()
  const { settings, exerciseMeta } = useData()
  const navigate = useNavigate()
  const last = day && lastDoneOfDay(workouts, routine.id, day.id)
  const previews = useMemo(
    () =>
      day
        ? previewsForDay({ day, exercisesById: byId, workouts, settings, exerciseMeta, now })
        : new Map(),
    [day, byId, workouts, settings, exerciseMeta, now],
  )

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <Link
          to={paths.routine(routine.id)}
          className="-my-2.5 min-w-0 truncate py-2.5 text-sm text-muted transition-colors active:text-text"
        >
          {routine.name}
        </Link>
        {active ? (
          <button
            type="button"
            onClick={onDiscard}
            aria-label={`Discard in-progress workout ${active.name}`}
            className="-mr-2 flex min-h-10 shrink-0 items-center rounded-lg px-2 text-sm text-muted transition-colors active:bg-surface-2 active:text-danger"
          >
            Discard
          </button>
        ) : (
          day && routine.days.length > 1 && <span className="shrink-0 text-xs text-muted">Next up</span>
        )}
      </div>

      {!day ? (
        <div className="mt-2 flex flex-col items-stretch gap-2">
          <p className="text-sm text-muted">This routine has no days yet.</p>
          {active && (
            <Button variant="primary" size="lg" onClick={onResume}>
              <span className="truncate">Resume {active.name}</span>
            </Button>
          )}
          <Button variant="secondary" onClick={() => navigate(paths.routine(routine.id))}>
            Edit routine
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-0.5 flex items-baseline justify-between gap-3">
            <h2 className="min-w-0 truncate text-2xl font-semibold">{day.name || 'Untitled day'}</h2>
            <span className="shrink-0 text-xs text-muted">{last ? `Last done ${formatAgo(last.startedAt, now)}` : 'Not done yet'}</span>
          </div>

          {day.exercises.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No exercises in this day yet — you can add them during the workout.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border/40">
              {day.exercises.map((re) => {
                const preview = previews.get(re.id)
                return (
                  <li key={re.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                    <span className="line-clamp-2 min-w-0">{exerciseName(byId, re.exerciseId)}</span>
                    <span className="shrink-0 text-xs text-muted tabular-nums">
                      {preview?.last ? (
                        <>
                          <span>{preview.last}</span>
                          {preview.next && (
                            <>
                              <span className="px-1 text-border">→</span>
                              <span className="font-medium text-accent">{preview.next}</span>
                            </>
                          )}
                        </>
                      ) : (
                        <span>{preview?.next ?? targetLabel(re)}</span>
                      )}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="mt-4 flex gap-2">
            <Button
              variant="primary"
              size="lg"
              className="min-w-0 flex-1"
              onClick={active ? onResume : () => onStart(day)}
            >
              <span className="truncate">{active ? `Resume ${active.name}` : `Start ${day.name || 'workout'}`}</span>
            </Button>
            <Button variant="secondary" size="lg" className="shrink-0" onClick={onPickDay} aria-label="Pick a different day">
              Other day
            </Button>
          </div>
        </>
      )}
    </Card>
  )
}
