import type { Routine, RoutineDay, Workout } from './types'

/**
 * The day to do next in a routine: the day after the most recently finished workout
 * of this routine, wrapping around. First day if the routine has never been done.
 */
export function nextRoutineDay(routine: Routine, workouts: Workout[]): RoutineDay | undefined {
  if (routine.days.length === 0) return undefined
  const last = workouts
    .filter((w) => w.routineId === routine.id && w.endedAt != null)
    .sort((a, b) => b.startedAt - a.startedAt)[0]
  const idx = last ? routine.days.findIndex((d) => d.id === last.routineDayId) : -1
  return routine.days[(idx + 1) % routine.days.length]
}
