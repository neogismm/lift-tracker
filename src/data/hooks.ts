import { useMemo, useSyncExternalStore } from 'react'
import { findActiveWorkout } from '../domain/history'
import type { Exercise } from '../domain/types'
import { store } from './index'
import { LIBRARY } from './library'
import type { DataSnapshot } from './store'

export { store }

export function useData(): DataSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

export const useSettings = () => useData().settings
export const useRoutines = () => useData().routines
export const useWorkouts = () => useData().workouts
/** Bodyweight log, newest first. Empty until the first entry (or for old stores). */
export const useBodyweight = () => useData().bodyweight ?? []

export function useActiveWorkout() {
  const workouts = useWorkouts()
  return useMemo(() => findActiveWorkout(workouts), [workouts])
}

/** Library + custom exercises, sorted by name, with an id lookup. */
export function useExercises(): { all: Exercise[]; byId: Map<string, Exercise> } {
  const { customExercises } = useData()
  return useMemo(() => {
    const all = [...LIBRARY, ...customExercises].sort((a, b) => a.name.localeCompare(b.name))
    return { all, byId: new Map(all.map((e) => [e.id, e])) }
  }, [customExercises])
}

export function useExercise(id: string | undefined): Exercise | undefined {
  return useExercises().byId.get(id ?? '')
}
