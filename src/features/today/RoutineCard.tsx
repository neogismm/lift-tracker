import { Link, useNavigate } from 'react-router'
import { Button, Card } from '../../components/ui'
import { useExercises } from '../../data/hooks'
import type { Routine, RoutineDay, Workout } from '../../domain/types'
import { paths } from '../../paths'
import { exerciseName } from './exerciseName'
import { formatAgo, lastDoneOfDay, targetLabel } from './summary'

/** Active routine: the next day with an exercise preview and a Start button. */
export function RoutineCard({
  routine,
  day,
  workouts,
  now,
  blocked,
  onStart,
  onPickDay,
}: {
  routine: Routine
  day: RoutineDay | undefined
  workouts: Workout[]
  now: number
  /** A workout is in progress: Start is de-emphasized (it opens the resume/discard dialog). */
  blocked: boolean
  onStart: (day: RoutineDay) => void
  onPickDay: () => void
}) {
  const { byId } = useExercises()
  const navigate = useNavigate()
  const last = day && lastDoneOfDay(workouts, routine.id, day.id)

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <Link
          to={paths.routine(routine.id)}
          className="-my-2.5 min-w-0 truncate py-2.5 text-sm text-muted transition-colors active:text-text"
        >
          {routine.name}
        </Link>
        {day && routine.days.length > 1 && <span className="shrink-0 text-xs text-muted">Next up</span>}
      </div>

      {!day ? (
        <div className="mt-2 flex flex-col items-start gap-3">
          <p className="text-sm text-muted">This routine has no days yet.</p>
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
              {day.exercises.map((re) => (
                <li key={re.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="min-w-0 truncate">{exerciseName(byId, re.exerciseId)}</span>
                  <span className="shrink-0 text-muted tabular-nums">{targetLabel(re)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex gap-2">
            <Button variant={blocked ? 'secondary' : 'primary'} size="lg" className="min-w-0 flex-1" onClick={() => onStart(day)}>
              <span className="truncate">Start {day.name || 'workout'}</span>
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
