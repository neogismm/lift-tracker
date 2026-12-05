// Implements Store on Firestore with offline persistence.
//
// Layout: users/{uid}/meta/settings, users/{uid}/{routines|workouts|exercises|exerciseMeta|bodyweight}/{id}.
//
// How it works
// - One onSnapshot listener per collection (+ the settings doc), attached when a user signs in and
//   detached on sign-out. `ready` turns true once all six delivered a first snapshot (cache counts).
// - Writes are optimistic and synchronous from the UI's point of view: they go into a `pending`
//   overlay immediately (so `save(); navigate()` finds the item) and are sent to Firestore without
//   awaiting. The overlay entry is dropped once Firestore's own (latency-compensated) view shows the
//   same value, when the server acknowledges the write, or when the write fails (rollback).
// - Item objects keep their identity until their content changes, and each collection's array is only
//   rebuilt when that collection changed, so useSyncExternalStore/useMemo consumers stay cheap.
//
// The sync logic (createSyncedStore) is independent of Firebase and tested with a fake backend.
import { onAuthStateChanged } from 'firebase/auth'
import { collection, deleteDoc, deleteField, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore'
import { reportAccessDenied } from '../auth/session'
import { defaultSettings } from '../domain/defaults'
import type { BodyweightEntry, Exercise, ExerciseMeta, Routine, Settings, Workout } from '../domain/types'
import { getFirebase } from '../firebase'
import {
  bodyweightIdFor,
  bodyweightSettingsPatch,
  compareBodyweight,
  normalizeBodyweight,
  withBodyweightSettings,
  type DataSnapshot,
  type Store,
} from './store'

// ---------- Backend seam ----------

export type CollectionName = 'routines' | 'workouts' | 'exercises' | 'exerciseMeta' | 'bodyweight'
/** 'meta' holds the single `settings` document. */
export type DocCollection = CollectionName | 'meta'
type Data = Record<string, unknown>

/** One changed document. `data: null` means it was removed (or doesn't exist). */
export interface DocChange {
  key: string
  data: Data | null
}

export type BatchOp =
  | { type: 'set'; collection: DocCollection; key: string; data: Data }
  | { type: 'delete'; collection: DocCollection; key: string }

/** The slice of Firebase the store needs. A fake implements it in tests. */
export interface SyncBackend {
  /** Calls back with the signed-in uid (or null) now-ish and on every change. */
  onUserChanged(cb: (uid: string | null) => void): () => void
  /** Listens to users/{uid}/{collection}; the first call delivers every document. */
  listen(uid: string, collection: DocCollection, onChanges: (changes: DocChange[]) => void, onError: (e: unknown) => void): () => void
  set(uid: string, collection: DocCollection, key: string, data: Data): Promise<void>
  remove(uid: string, collection: DocCollection, key: string): Promise<void>
  /** Replaces only the given top-level fields of meta/settings (creating it if needed); `undefined` deletes a field. */
  mergeSettings(uid: string, fields: Data): Promise<void>
  /** Atomic batch; callers keep it ≤ MAX_BATCH_OPS. */
  commit(uid: string, ops: BatchOp[]): Promise<void>
}

export const MAX_BATCH_OPS = 500
const SETTINGS_KEY = 'settings'
const COLLECTIONS: DocCollection[] = ['meta', 'routines', 'workouts', 'exercises', 'exerciseMeta', 'bodyweight']
const KEY_FIELD: Record<CollectionName, 'id' | 'exerciseId'> = {
  routines: 'id',
  workouts: 'id',
  exercises: 'id',
  exerciseMeta: 'exerciseId',
  bodyweight: 'id',
}

// ---------- Helpers ----------

/** Structural equality that treats `undefined` properties as missing (Firestore drops them). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((v, i) => deepEqual(v, b[i]))
  }
  const ao = a as Data
  const bo = b as Data
  const ak = Object.keys(ao).filter((k) => ao[k] !== undefined)
  const bk = Object.keys(bo).filter((k) => bo[k] !== undefined)
  return ak.length === bk.length && ak.every((k) => deepEqual(ao[k], bo[k]))
}

/** Settings document → full Settings, filling anything missing from the defaults. */
export function settingsWithDefaults(data: Data | null | undefined): Settings {
  const def = defaultSettings()
  const s = (data ?? {}) as Partial<Settings>
  return {
    ...def,
    ...s,
    steps: { kg: { ...def.steps.kg, ...s.steps?.kg }, lb: { ...def.steps.lb, ...s.steps?.lb } },
  }
}

function withoutUndefined<T extends Data>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T
}

/** Firestore document ids can't contain '/'. Ids here normally don't, but be safe. */
export const toDocId = (key: string) => key.replace(/[%/]/g, (c) => encodeURIComponent(c))
export function fromDocId(id: string): string {
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

function errorCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

// ---------- Store ----------

interface Pending {
  seq: number
  value: Data | null
}

interface Coll {
  /** Latest data from Firestore's local view (normalized). */
  remote: Map<string, Data>
  /** Local writes Firestore's view hasn't reflected yet. */
  pending: Map<string, Pending>
  /** Effective items = remote overlaid with pending; identity-stable. */
  items: Map<string, Data>
  dirty: boolean
}

export interface SyncedStoreOptions {
  /** Called when Firestore rejects reads/writes with permission-denied (account not allowed). */
  onAccessDenied?: () => void
  /** Error sink (default console.error). */
  onError?: (message: string, e: unknown) => void
}

export function createSyncedStore(backend: SyncBackend, options: SyncedStoreOptions = {}): Store {
  const onError = options.onError ?? ((message, e) => console.error(`[store] ${message}`, e))
  const DEFAULT_SETTINGS = defaultSettings()

  const newColl = (): Coll => ({ remote: new Map(), pending: new Map(), items: new Map(), dirty: false })
  let colls = Object.fromEntries(COLLECTIONS.map((c) => [c, newColl()])) as Record<DocCollection, Coll>
  let uid: string | null = null
  let detachers: Array<() => void> = []
  const delivered = new Set<DocCollection>()
  const listeners = new Set<() => void>()
  let seq = 0
  let lastStamp = 0

  const emptySnapshot = (): DataSnapshot => ({
    ready: false,
    settings: DEFAULT_SETTINGS,
    routines: [],
    workouts: [],
    customExercises: [],
    exerciseMeta: {},
    bodyweight: [],
  })
  let snapshot = emptySnapshot()

  /** Monotonic ms timestamp so two writes in the same ms still order. */
  const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1))

  const notify = () => listeners.forEach((l) => l())

  function normalize(name: DocCollection, key: string, data: Data): Data {
    if (name === 'meta') return settingsWithDefaults(data) as unknown as Data
    return { ...data, [KEY_FIELD[name]]: key }
  }

  /** Recomputes one effective item. Keeps the old object if nothing changed. */
  function resolve(c: Coll, key: string) {
    const p = c.pending.get(key)
    const next = p ? p.value : (c.remote.get(key) ?? null)
    const cur = c.items.get(key)
    if (next === null) {
      if (cur === undefined) return
      c.items.delete(key)
    } else {
      if (cur !== undefined && deepEqual(cur, next)) return
      c.items.set(key, next)
    }
    c.dirty = true
  }

  /** Rebuilds the snapshot (only the dirty parts) and notifies if anything changed. */
  function publish() {
    const ready = uid !== null && delivered.size === COLLECTIONS.length
    const dirty = COLLECTIONS.some((c) => colls[c].dirty)
    if (!dirty && ready === snapshot.ready) return
    const values = <T,>(c: DocCollection) => [...colls[c].items.values()] as T[]
    const next: DataSnapshot = { ...snapshot, ready }
    if (colls.meta.dirty) next.settings = (colls.meta.items.get(SETTINGS_KEY) as Settings | undefined) ?? DEFAULT_SETTINGS
    if (colls.routines.dirty) next.routines = values<Routine>('routines').sort(byName)
    if (colls.workouts.dirty) next.workouts = values<Workout>('workouts').sort((a, b) => b.startedAt - a.startedAt)
    if (colls.exercises.dirty) next.customExercises = values<Exercise>('exercises').sort(byName)
    if (colls.exerciseMeta.dirty) {
      next.exerciseMeta = Object.fromEntries(colls.exerciseMeta.items) as unknown as Record<string, ExerciseMeta>
    }
    if (colls.bodyweight.dirty) next.bodyweight = values<BodyweightEntry>('bodyweight').sort(compareBodyweight)
    COLLECTIONS.forEach((c) => (colls[c].dirty = false))
    snapshot = next
    notify()
  }

  function onChanges(forUid: string, name: DocCollection, changes: DocChange[]) {
    if (forUid !== uid) return
    const c = colls[name]
    for (const { key, data } of changes) {
      if (data) c.remote.set(key, normalize(name, key, data))
      else c.remote.delete(key)
      const p = c.pending.get(key)
      if (p && deepEqual(p.value, c.remote.get(key) ?? null)) c.pending.delete(key)
      resolve(c, key)
    }
    delivered.add(name)
    publish()
  }

  function report(message: string, e: unknown) {
    if (errorCode(e) === 'permission-denied') options.onAccessDenied?.()
    onError(message, e)
  }

  function attach(forUid: string) {
    detachers = COLLECTIONS.map((name) =>
      backend.listen(
        forUid,
        name,
        (changes) => onChanges(forUid, name, changes),
        (e) => {
          if (forUid !== uid) return
          report(`listening to ${name} failed`, e)
          // A dead listener must not keep the app on a spinner forever.
          delivered.add(name)
          publish()
        },
      ),
    )
  }

  function detach() {
    detachers.forEach((d) => d())
    detachers = []
  }

  backend.onUserChanged((next) => {
    if (next === uid) return
    detach()
    uid = next
    colls = Object.fromEntries(COLLECTIONS.map((c) => [c, newColl()])) as Record<DocCollection, Coll>
    delivered.clear()
    snapshot = emptySnapshot()
    if (next) attach(next)
    notify()
  })

  /** Applies a local write to the overlay right away. Returns its sequence number. */
  function overlay(name: DocCollection, key: string, value: Data | null): number {
    const c = colls[name]
    const s = ++seq
    c.pending.set(key, { seq: s, value })
    resolve(c, key)
    return s
  }

  /** Drops the overlay entry once the write is acknowledged or failed (Firestore's view is then authoritative). */
  function settle(forUid: string, name: DocCollection, key: string, s: number, write: Promise<void>, what: string) {
    const done = () => {
      if (forUid !== uid) return
      const c = colls[name]
      if (c.pending.get(key)?.seq !== s) return
      c.pending.delete(key)
      resolve(c, key)
      publish()
    }
    write.then(done, (e) => {
      report(`${what} failed`, e)
      done()
    })
  }

  function signedIn(what: string): string | null {
    if (!uid) onError(`${what} ignored: not signed in`, null)
    return uid
  }

  function save(name: CollectionName, key: string, value: Data) {
    const forUid = signedIn(`save ${name}`)
    if (!forUid) return
    const data = { ...value, updatedAt: stamp() }
    const s = overlay(name, key, data)
    publish()
    settle(forUid, name, key, s, backend.set(forUid, name, key, data), `saving ${name}/${key}`)
  }

  function remove(name: CollectionName, key: string) {
    const forUid = signedIn(`delete ${name}`)
    if (!forUid) return
    const s = overlay(name, key, null)
    publish()
    settle(forUid, name, key, s, backend.remove(forUid, name, key), `deleting ${name}/${key}`)
  }

  function whenReady(forUid: string): Promise<void> {
    return new Promise((resolvePromise, reject) => {
      const check = () => {
        if (uid !== forUid) reject(new Error('Signed out'))
        else if (snapshot.ready) resolvePromise()
        else return
        listeners.delete(check)
      }
      listeners.add(check)
      check()
    })
  }

  /** Field-level settings merge (undefined deletes a field). Also used to keep bodyweightKg in sync. */
  function writeSettings(patch: Partial<Omit<Settings, 'updatedAt'>>) {
    const forUid = signedIn('updateSettings')
    if (!forUid) return
    const fields = { ...patch, updatedAt: stamp() } as Data
    const next = withoutUndefined({ ...snapshot.settings, ...fields } as Data)
    const s = overlay('meta', SETTINGS_KEY, next)
    publish()
    settle(forUid, 'meta', SETTINGS_KEY, s, backend.mergeSettings(forUid, fields), 'saving settings')
  }

  /** Older screens read Settings.bodyweightKg: keep it pointing at the newest logged entry. */
  function syncBodyweightSetting() {
    const patch = bodyweightSettingsPatch(snapshot.settings, snapshot.bodyweight ?? [])
    if (patch) writeSettings(patch)
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    updateSettings: writeSettings,
    saveRoutine: (routine) => save('routines', routine.id, routine as unknown as Data),
    deleteRoutine: (id) => remove('routines', id),
    saveWorkout: (workout) => save('workouts', workout.id, workout as unknown as Data),
    deleteWorkout: (id) => remove('workouts', id),
    saveCustomExercise: (exercise) => save('exercises', exercise.id, exercise as unknown as Data),
    deleteCustomExercise: (id) => remove('exercises', id),
    saveExerciseMeta: (meta) => save('exerciseMeta', meta.exerciseId, meta as unknown as Data),
    saveBodyweight(entry) {
      const id = bodyweightIdFor(entry.date)
      save('bodyweight', id, { ...entry, id } as unknown as Data)
      syncBodyweightSetting()
    },
    deleteBodyweight(id) {
      remove('bodyweight', id)
      syncBodyweightSetting()
    },

    /**
     * Deletes every document not in `data` and writes everything in `data`, in batches of ≤ 500.
     * Resolves once the change is applied locally (it syncs in the background, like other writes);
     * batches are atomic individually, not as a whole.
     */
    async replaceAll(data) {
      const forUid = signedIn('replaceAll')
      if (!forUid) throw new Error('Not signed in')
      await whenReady(forUid)

      const bodyweight = normalizeBodyweight(data.bodyweight ?? [])
      const settings = withBodyweightSettings(settingsWithDefaults(data.settings as unknown as Data), bodyweight, Date.now())
      const ops: BatchOp[] = [
        { type: 'set', collection: 'meta', key: SETTINGS_KEY, data: withoutUndefined(settings as unknown as Data) },
      ]
      const incoming: Record<CollectionName, Data[]> = {
        routines: data.routines as unknown as Data[],
        workouts: data.workouts as unknown as Data[],
        exercises: data.customExercises as unknown as Data[],
        exerciseMeta: data.exerciseMeta as unknown as Data[],
        bodyweight: bodyweight as unknown as Data[],
      }
      for (const name of Object.keys(incoming) as CollectionName[]) {
        const next = new Map(incoming[name].map((item) => [String(item[KEY_FIELD[name]]), item]))
        const c = colls[name]
        for (const key of new Set([...c.remote.keys(), ...c.items.keys()])) {
          if (!next.has(key)) ops.push({ type: 'delete', collection: name, key })
        }
        for (const [key, item] of next) ops.push({ type: 'set', collection: name, key, data: item })
      }

      const seqs = ops.map((op) => overlay(op.collection, op.key, op.type === 'set' ? normalize(op.collection, op.key, op.data) : null))
      publish()
      for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
        const chunk = ops.slice(i, i + MAX_BATCH_OPS)
        const write = backend.commit(forUid, chunk)
        chunk.forEach((op, j) => settle(forUid, op.collection, op.key, seqs[i + j], write, `import batch ${i / MAX_BATCH_OPS + 1}`))
      }
    },
  }
}

// ---------- Firestore backend ----------

export function firestoreBackend(): SyncBackend {
  const { auth, db } = getFirebase()
  const ref = (uid: string, name: DocCollection, key: string) => doc(db, 'users', uid, name, toDocId(key))

  return {
    onUserChanged: (cb) => onAuthStateChanged(auth, (user) => cb(user?.uid ?? null)),
    listen(uid, name, onChanges, onError) {
      if (name === 'meta') {
        return onSnapshot(
          ref(uid, 'meta', SETTINGS_KEY),
          (snap) => onChanges([{ key: SETTINGS_KEY, data: snap.exists() ? snap.data() : null }]),
          onError,
        )
      }
      return onSnapshot(
        collection(db, 'users', uid, name),
        (snap) =>
          onChanges(snap.docChanges().map((ch) => ({ key: fromDocId(ch.doc.id), data: ch.type === 'removed' ? null : ch.doc.data() }))),
        onError,
      )
    },
    set: (uid, name, key, data) => setDoc(ref(uid, name, key), data),
    remove: (uid, name, key) => deleteDoc(ref(uid, name, key)),
    mergeSettings(uid, fields) {
      const keys = Object.keys(fields)
      const data = Object.fromEntries(keys.map((k) => [k, fields[k] === undefined ? deleteField() : fields[k]]))
      return setDoc(ref(uid, 'meta', SETTINGS_KEY), data, { mergeFields: keys })
    },
    commit(uid, ops) {
      const batch = writeBatch(db)
      for (const op of ops) {
        if (op.type === 'set') batch.set(ref(uid, op.collection, op.key), op.data)
        else batch.delete(ref(uid, op.collection, op.key))
      }
      return batch.commit()
    },
  }
}

export function createFirestoreStore(): Store {
  return createSyncedStore(firestoreBackend(), { onAccessDenied: reportAccessDenied })
}
