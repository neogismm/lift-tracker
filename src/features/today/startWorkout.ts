// Building and starting workouts from the Today screen. The builders are pure (ids aside).
import { newId } from '../../domain/ids'
import type { Routine, RoutineDay, RoutineExercise, Workout, WorkoutExercise, WorkoutSet } from '../../domain/types'
import type { Store } from '../../data/store'
import { paths } from '../../paths'

/** Empty working set: no values, so the logger shows suggestion/previous as placeholders. */
function emptyWorkingSet(): WorkoutSet {
  return { id: newId(), type: 'working', done: false }
}

/** Drops undefined keys so documents stay clean (Firestore rejects undefined fields). */
function compact<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T
}

function entryFromRoutineExercise(re: RoutineExercise): WorkoutExercise {
  const setCount = Math.max(1, Math.floor(re.sets) || 0)
  return compact({
    id: newId(),
    exerciseId: re.exerciseId,
    routineExerciseId: re.id,
    target: compact({
      sets: re.sets,
      repMin: re.repMin,
      repMax: re.repMax,
      targetSeconds: re.targetSeconds,
      targetRpe: re.targetRpe,
    }),
    notes: re.notes?.trim() ? re.notes : undefined,
    sets: Array.from({ length: setCount }, emptyWorkingSet),
  })
}

/** A new in-progress workout for one day of a routine, with a target snapshot per exercise. */
export function workoutFromRoutineDay(routine: Routine, day: RoutineDay, now: number): Workout {
  return {
    id: newId(),
    name: day.name.trim() || routine.name,
    routineId: routine.id,
    routineDayId: day.id,
    startedAt: now,
    exercises: day.exercises.map(entryFromRoutineExercise),
    updatedAt: now,
  }
}

/** "Morning workout" / "Afternoon workout" / "Evening workout" by local time of `now`. */
export function emptyWorkoutName(now: number): string {
  const h = new Date(now).getHours()
  if (h >= 5 && h < 12) return 'Morning workout'
  if (h >= 12 && h < 17) return 'Afternoon workout'
  return 'Evening workout'
}

/** A new in-progress workout with no exercises. */
export function emptyWorkout(now: number): Workout {
  return { id: newId(), name: emptyWorkoutName(now), startedAt: now, exercises: [], updatedAt: now }
}

/**
 * Saves the workout (fire-and-forget) and opens the logger.
 * `replaceId` is an in-progress workout to discard first (the user confirmed it).
 */
export function beginWorkout(
  store: Pick<Store, 'saveWorkout' | 'deleteWorkout'>,
  workout: Workout,
  navigate: (to: string) => void,
  replaceId?: string,
): void {
  if (replaceId && replaceId !== workout.id) store.deleteWorkout(replaceId)
  store.saveWorkout(workout)
  navigate(paths.workout(workout.id))
}
