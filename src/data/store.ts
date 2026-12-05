// CONTRACT: the data layer every screen talks to. Two implementations:
//   localStore.ts      — localStorage, no login. Used in dev/tests and when Firebase isn't configured.
//   firestoreStore.ts  — Firestore with offline cache (ticket T1).
// UI code must only use this interface (via ./hooks), never Firestore directly.
import type { Exercise, ExerciseMeta, ExportData, Routine, Settings, Workout } from '../domain/types'

export interface DataSnapshot {
  /** False until the first load finishes. Screens should show a spinner until true. */
  ready: boolean
  settings: Settings
  /** Sorted by name. */
  routines: Routine[]
  /** Sorted by startedAt, newest first. Includes the in-progress workout (endedAt undefined). */
  workouts: Workout[]
  customExercises: Exercise[]
  exerciseMeta: Record<string, ExerciseMeta>
}

/**
 * Writes are fire-and-forget and optimistic: the snapshot updates immediately and
 * syncs in the background (works offline). Never await a write in UI code.
 * Implementations stamp `updatedAt` themselves.
 */
export interface Store {
  /** Must return the same object until something changes (useSyncExternalStore). */
  getSnapshot(): DataSnapshot
  subscribe(listener: () => void): () => void

  updateSettings(patch: Partial<Omit<Settings, 'updatedAt'>>): void
  saveRoutine(routine: Routine): void
  deleteRoutine(id: string): void
  saveWorkout(workout: Workout): void
  deleteWorkout(id: string): void
  saveCustomExercise(exercise: Exercise): void
  deleteCustomExercise(id: string): void
  saveExerciseMeta(meta: ExerciseMeta): void

  /** Wipes all user data and replaces it with `data` (import). */
  replaceAll(data: ExportData): Promise<void>
}
