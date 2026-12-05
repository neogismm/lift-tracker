// The data layer every screen talks to. Two implementations:
//   localStore.ts     — localStorage, no login. Used in dev/tests and when Supabase isn't configured.
//   supabaseStore.ts  — Supabase with an IndexedDB cache/outbox (offline-first).
// UI code must only use this interface (via ./hooks), never a cloud backend directly.
import type { BodyweightEntry, Exercise, ExerciseMeta, ExportData, Routine, Settings, Workout } from '../domain/types'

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
  /** Optional so stores written before the bodyweight log still read. Sorted by date, newest first. */
  bodyweight?: BodyweightEntry[]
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
  /** One entry per date: the id is derived from `entry.date`, so saving the same day replaces it. */
  saveBodyweight(entry: BodyweightEntry): void
  deleteBodyweight(id: string): void

  /** Wipes all user data and replaces it with `data` (import). */
  replaceAll(data: ExportData): Promise<void>

  /** Resolves once every write made so far is stored on this device (call before reloading the page). */
  whenSaved(): Promise<void>
}

// ---------- bodyweight helpers (shared by both stores) ----------

/** Deterministic document id: one entry per local calendar day. */
export function bodyweightIdFor(date: string): string {
  return `bw-${date}`
}

/** Newest first. */
export function compareBodyweight(a: BodyweightEntry, b: BodyweightEntry): number {
  return b.date.localeCompare(a.date)
}

/** Newest first. */
export function sortBodyweight(entries: BodyweightEntry[]): BodyweightEntry[] {
  return [...entries].sort(compareBodyweight)
}

/**
 * Import boundary: deterministic ids and one entry per date (the newest `updatedAt` wins), newest
 * first. Keeps saveBodyweight's replace-by-date promise even if a file stored other ids.
 */
export function normalizeBodyweight(entries: readonly BodyweightEntry[]): BodyweightEntry[] {
  const byDate = new Map<string, BodyweightEntry>()
  for (const entry of entries) {
    const normalized = { ...entry, id: bodyweightIdFor(entry.date) }
    const current = byDate.get(normalized.date)
    if (!current || normalized.updatedAt >= current.updatedAt) byDate.set(normalized.date, normalized)
  }
  return [...byDate.values()].sort(compareBodyweight)
}

/** The most recent measurement, or undefined when there is none. */
export function newestBodyweight(entries: readonly BodyweightEntry[]): BodyweightEntry | undefined {
  let newest: BodyweightEntry | undefined
  for (const e of entries) if (!newest || e.date > newest.date) newest = e
  return newest
}

/**
 * Settings change that keeps `bodyweightKg` equal to the newest bodyweight entry (older screens read
 * it), or null when it is already in sync. An empty log leaves the old value alone: exports made
 * before the log existed still carry a meaningful bodyweight there.
 */
export function bodyweightSettingsPatch(
  settings: Settings,
  entries: readonly BodyweightEntry[],
): { bodyweightKg: number } | null {
  const weight = newestBodyweight(entries)?.weightKg
  return weight === undefined || weight === settings.bodyweightKg ? null : { bodyweightKg: weight }
}

/** Applies `bodyweightSettingsPatch` and stamps the settings document. */
export function withBodyweightSettings(settings: Settings, entries: readonly BodyweightEntry[], now: number): Settings {
  const patch = bodyweightSettingsPatch(settings, entries)
  return patch ? { ...settings, ...patch, updatedAt: now } : settings
}
