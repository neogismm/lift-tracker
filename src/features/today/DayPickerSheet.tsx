import { Sheet } from '../../components/ui'
import { nextRoutineDay } from '../../domain/rotation'
import type { Routine, RoutineDay, Workout } from '../../domain/types'
import { formatAgo, lastDoneOfDay } from './summary'

/** Pick any day to start: the featured routine first, then the other (non-archived) routines. */
export function DayPickerSheet({
  open,
  routines,
  workouts,
  now,
  onSelect,
  onClose,
}: {
  open: boolean
  routines: Routine[]
  workouts: Workout[]
  now: number
  onSelect: (routine: Routine, day: RoutineDay) => void
  onClose: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Start a day">
      <div className="flex flex-col gap-4 p-4">
        {routines.map((routine) => {
          const next = nextRoutineDay(routine, workouts)
          return (
            <section key={routine.id}>
              {routines.length > 1 && <h3 className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">{routine.name}</h3>}
              {routine.days.length === 0 ? (
                <p className="text-sm text-muted">No days yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {routine.days.map((day) => {
                    const last = lastDoneOfDay(workouts, routine.id, day.id)
                    const count = day.exercises.length
                    return (
                      <li key={day.id}>
                        <button
                          type="button"
                          className="flex min-h-14 w-full items-center gap-3 rounded-lg bg-surface-2 px-4 py-2 text-left transition-colors active:bg-border"
                          onClick={() => onSelect(routine, day)}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{day.name || 'Untitled day'}</span>
                            <span className="block text-xs text-muted">
                              {count} {count === 1 ? 'exercise' : 'exercises'}
                              {last ? ` · ${formatAgo(last.startedAt, now)}` : ''}
                            </span>
                          </span>
                          {day.id === next?.id && (
                            <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">Next</span>
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>
    </Sheet>
  )
}
