import { defaultSettings } from '../domain/defaults'
import type { ExportData } from '../domain/types'
import {
  bodyweightIdFor,
  normalizeBodyweight,
  sortBodyweight,
  withBodyweightSettings,
  type DataSnapshot,
  type Store,
} from './store'

const KEY = 'tracker:v1'

type Persisted = Omit<DataSnapshot, 'ready'>

function emptyData(): Persisted {
  return {
    settings: defaultSettings(),
    routines: [],
    workouts: [],
    customExercises: [],
    exerciseMeta: {},
    bodyweight: [],
  }
}

function sortData(d: Persisted): Persisted {
  return {
    ...d,
    routines: [...d.routines].sort((a, b) => a.name.localeCompare(b.name)),
    workouts: [...d.workouts].sort((a, b) => b.startedAt - a.startedAt),
    bodyweight: sortBodyweight(d.bodyweight ?? []),
  }
}

/** localStorage-backed store. No auth. `storage` is injectable for tests. */
export function createLocalStore(storage: Storage | undefined = globalThis.localStorage): Store {
  let data: Persisted = emptyData()
  try {
    const raw = storage?.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Persisted>
      data = { ...emptyData(), ...parsed, settings: { ...defaultSettings(), ...parsed.settings } }
    }
  } catch {
    // corrupt or unavailable storage → start empty
  }
  let snapshot: DataSnapshot = { ready: true, ...sortData(data) }
  const listeners = new Set<() => void>()

  function commit(next: Persisted) {
    data = next
    snapshot = { ready: true, ...sortData(next) }
    try {
      storage?.setItem(KEY, JSON.stringify(next))
    } catch {
      // quota / private mode — keep in memory
    }
    listeners.forEach((l) => l())
  }

  const now = () => Date.now()
  const upsert = <T extends { id: string }>(list: T[], item: T) =>
    list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]

  /** Writes the bodyweight list and keeps Settings.bodyweightKg pointing at the newest entry. */
  function commitBodyweight(bodyweight: Persisted['bodyweight']) {
    const sorted = sortBodyweight(bodyweight ?? [])
    commit({ ...data, bodyweight: sorted, settings: withBodyweightSettings(data.settings, sorted, now()) })
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    updateSettings(patch) {
      commit({ ...data, settings: { ...data.settings, ...patch, updatedAt: now() } })
    },
    saveRoutine(routine) {
      commit({ ...data, routines: upsert(data.routines, { ...routine, updatedAt: now() }) })
    },
    deleteRoutine(id) {
      commit({ ...data, routines: data.routines.filter((r) => r.id !== id) })
    },
    saveWorkout(workout) {
      commit({ ...data, workouts: upsert(data.workouts, { ...workout, updatedAt: now() }) })
    },
    deleteWorkout(id) {
      commit({ ...data, workouts: data.workouts.filter((w) => w.id !== id) })
    },
    saveCustomExercise(exercise) {
      commit({ ...data, customExercises: upsert(data.customExercises, { ...exercise, updatedAt: now() }) })
    },
    deleteCustomExercise(id) {
      commit({ ...data, customExercises: data.customExercises.filter((e) => e.id !== id) })
    },
    saveExerciseMeta(meta) {
      commit({ ...data, exerciseMeta: { ...data.exerciseMeta, [meta.exerciseId]: { ...meta, updatedAt: now() } } })
    },
    saveBodyweight(entry) {
      commitBodyweight(upsert(data.bodyweight ?? [], { ...entry, id: bodyweightIdFor(entry.date), updatedAt: now() }))
    },
    deleteBodyweight(id) {
      commitBodyweight((data.bodyweight ?? []).filter((e) => e.id !== id))
    },
    // localStorage writes are synchronous.
    whenSaved: () => Promise.resolve(),

    async replaceAll(d: ExportData) {
      const bodyweight = normalizeBodyweight(d.bodyweight ?? [])
      commit({
        settings: withBodyweightSettings({ ...defaultSettings(), ...d.settings }, bodyweight, now()),
        routines: d.routines,
        workouts: d.workouts,
        customExercises: d.customExercises,
        exerciseMeta: Object.fromEntries(d.exerciseMeta.map((m) => [m.exerciseId, m])),
        bodyweight,
      })
    },
  }
}
