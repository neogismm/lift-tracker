import { useMemo, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, Card } from '../../components/ui'
import { useData, useExercises } from '../../data/hooks'
import type { Routine, RoutineDay, Workout } from '../../domain/types'
import { paths } from '../../paths'
import { exerciseName } from './exerciseName'
import { previewsForDay } from './nextDay'
import { formatAgo, lastDoneOfDay, targetLabel } from './summary'

/** Preview the next day after the workout controls. */
export function RoutineCard({
  routine,
  day,
  workouts,
  now,
  onStart,
  children,
}: {
  routine: Routine
  day: RoutineDay | undefined
  workouts: Workout[]
  now: number
  onStart: (day: RoutineDay) => void
  children: ReactNode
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
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted">
        <Link
          to={paths.routine(routine.id)}
          className="-my-3.5 min-w-0 truncate py-3.5 active:text-text"
        >
          {routine.name} ›
        </Link>
        {day && (
          <span className="shrink-0">{last ? `Last done ${formatAgo(last.startedAt, now)}` : 'Not done yet'}</span>
        )}
      </div>
      {!day ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-sm text-muted">This routine has no days yet.</p>
          {children}
          <Button onClick={() => navigate(paths.routine(routine.id))}>
            Edit routine
          </Button>
        </div>
      ) : (
        <>
          <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => onStart(day)}>
            <span className="truncate">Start {day.name || 'workout'}</span>
          </Button>
          {children}

          {day.exercises.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No exercises in this day yet — you can add them during the workout.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border/40 border-t border-border/60 pt-2">
              {day.exercises.map((re) => {
                const preview = previews.get(re.id)
                return (
                  <li key={re.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5 text-sm">
                    <span className="line-clamp-2 min-w-24 flex-1">{exerciseName(byId, re.exerciseId)}</span>
                    <span className="ml-auto text-xs text-muted tabular-nums">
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
        </>
      )}
    </Card>
  )
}
