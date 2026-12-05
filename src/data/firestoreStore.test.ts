import { describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../domain/defaults'
import type { ExportData, Routine, Workout } from '../domain/types'
import {
  createSyncedStore,
  deepEqual,
  fromDocId,
  MAX_BATCH_OPS,
  toDocId,
  type BatchOp,
  type DocChange,
  type DocCollection,
  type SyncBackend,
} from './firestoreStore'

type Data = Record<string, unknown>
interface Write {
  kind: 'set' | 'remove' | 'merge' | 'commit'
  uid: string
  collection?: DocCollection
  key?: string
  data?: Data
  ops?: BatchOp[]
  resolve: () => void
  reject: (e: unknown) => void
}

const ALL: DocCollection[] = ['meta', 'routines', 'workouts', 'exercises', 'exerciseMeta']

function fake() {
  let userCb: (uid: string | null) => void = () => {}
  const listeners = new Map<DocCollection, { uid: string; onChanges: (c: DocChange[]) => void; onError: (e: unknown) => void }>()
  const writes: Write[] = []
  const record = (w: Omit<Write, 'resolve' | 'reject'>) =>
    new Promise<void>((resolve, reject) => writes.push({ ...w, resolve, reject }))

  const backend: SyncBackend = {
    onUserChanged(cb) {
      userCb = cb
      return () => {}
    },
    listen(uid, collection, onChanges, onError) {
      listeners.set(collection, { uid, onChanges, onError })
      return () => listeners.delete(collection)
    },
    set: (uid, collection, key, data) => record({ kind: 'set', uid, collection, key, data }),
    remove: (uid, collection, key) => record({ kind: 'remove', uid, collection, key }),
    mergeSettings: (uid, data) => record({ kind: 'merge', uid, data }),
    commit: (uid, ops) => record({ kind: 'commit', uid, ops }),
  }
  const onAccessDenied = vi.fn()
  const onError = vi.fn()
  const store = createSyncedStore(backend, { onAccessDenied, onError })

  return {
    store,
    writes,
    listeners,
    onAccessDenied,
    onError,
    signIn: (uid = 'u1') => userCb(uid),
    signOut: () => userCb(null),
    emit: (collection: DocCollection, changes: DocChange[]) => listeners.get(collection)!.onChanges(changes),
    /** Every listener delivers its first (possibly empty) snapshot. */
    deliverAll(initial: Partial<Record<DocCollection, DocChange[]>> = {}) {
      for (const c of ALL) listeners.get(c)!.onChanges(initial[c] ?? (c === 'meta' ? [{ key: 'settings', data: null }] : []))
    },
  }
}

const routine = (id: string, name: string, extra: Partial<Routine> = {}): Routine => ({
  id,
  name,
  days: [],
  createdAt: 1,
  updatedAt: 1,
  ...extra,
})
const workout = (id: string, startedAt: number): Workout => ({ id, name: id, startedAt, exercises: [], updatedAt: 1 })
const change = (key: string, data: object | null): DocChange => ({ key, data: data as Data | null })

describe('createSyncedStore', () => {
  it('is not ready until signed in and every listener delivered', () => {
    const f = fake()
    expect(f.store.getSnapshot().ready).toBe(false)
    f.signIn()
    expect([...f.listeners.keys()].sort()).toEqual([...ALL].sort())
    for (const c of ALL.slice(0, 4)) f.emit(c, c === 'meta' ? [change('settings', null)] : [])
    expect(f.store.getSnapshot().ready).toBe(false)
    f.emit('exerciseMeta', [])
    expect(f.store.getSnapshot().ready).toBe(true)
  })

  it('sorts like store.ts and fills settings from defaults', () => {
    const f = fake()
    f.signIn()
    f.deliverAll({
      meta: [change('settings', { unit: 'lb', steps: { kg: { barbell: 5 } } })],
      routines: [change('r2', routine('r2', 'Upper')), change('r1', routine('r1', 'Full body'))],
      workouts: [change('w1', workout('w1', 100)), change('w2', workout('w2', 300)), change('w3', workout('w3', 200))],
      exercises: [change('custom:b', { id: 'custom:b', name: 'B' }), change('custom:a', { id: 'custom:a', name: 'A' })],
      exerciseMeta: [change('lib:X', { notes: 'hi', updatedAt: 1 })],
    })
    const s = f.store.getSnapshot()
    expect(s.routines.map((r) => r.name)).toEqual(['Full body', 'Upper'])
    expect(s.workouts.map((w) => w.id)).toEqual(['w2', 'w3', 'w1'])
    expect(s.customExercises.map((e) => e.id)).toEqual(['custom:a', 'custom:b'])
    expect(s.exerciseMeta['lib:X']).toEqual({ exerciseId: 'lib:X', notes: 'hi', updatedAt: 1 })
    expect(s.settings.unit).toBe('lb')
    expect(s.settings.defaultRepMax).toBe(10)
    expect(s.settings.steps.kg.barbell).toBe(5)
    expect(s.settings.steps.kg.dumbbell).toBe(defaultSettings().steps.kg.dumbbell)
    expect(s.settings.steps.lb).toEqual(defaultSettings().steps.lb)
  })

  it('keeps snapshot, array and item identity when nothing changed', () => {
    const f = fake()
    f.signIn()
    f.deliverAll({ routines: [change('r1', routine('r1', 'A'))], workouts: [change('w1', workout('w1', 1))] })
    const s1 = f.store.getSnapshot()
    expect(f.store.getSnapshot()).toBe(s1)

    // Same content again (e.g. server confirms a cached doc) → no new snapshot.
    f.emit('routines', [change('r1', routine('r1', 'A'))])
    expect(f.store.getSnapshot()).toBe(s1)

    // A workout changes → routines array and untouched items keep identity.
    f.emit('workouts', [change('w2', workout('w2', 2))])
    const s2 = f.store.getSnapshot()
    expect(s2).not.toBe(s1)
    expect(s2.routines).toBe(s1.routines)
    expect(s2.settings).toBe(s1.settings)
    expect(s2.workouts.find((w) => w.id === 'w1')).toBe(s1.workouts[0])
  })

  it('applies saves synchronously, ignores stale echoes, then follows Firestore', () => {
    const f = fake()
    f.signIn()
    f.deliverAll()
    const listener = vi.fn()
    f.store.subscribe(listener)

    f.store.saveRoutine(routine('r1', 'A'))
    expect(listener).toHaveBeenCalledTimes(1)
    const saved = f.store.getSnapshot().routines[0]
    expect(saved.name).toBe('A')
    expect(saved.updatedAt).toBeGreaterThan(1)
    expect(f.writes[0]).toMatchObject({ kind: 'set', uid: 'u1', collection: 'routines', key: 'r1' })

    f.store.saveRoutine({ ...saved, name: 'B' })
    const second = f.writes[1].data!
    expect(second.updatedAt).toBeGreaterThan(saved.updatedAt)

    // Firestore's view catches up one write at a time: the first echo must not revert 'B'.
    f.emit('routines', [change('r1', f.writes[0].data!)])
    expect(f.store.getSnapshot().routines[0].name).toBe('B')
    f.emit('routines', [change('r1', second)])
    expect(f.store.getSnapshot().routines[0].name).toBe('B')

    // Pending cleared → later remote changes (another device) show up.
    f.emit('routines', [change('r1', { ...second, name: 'From phone' })])
    expect(f.store.getSnapshot().routines[0].name).toBe('From phone')
  })

  it('stamps updatedAt monotonically', () => {
    const f = fake()
    f.signIn()
    f.deliverAll()
    for (let i = 0; i < 5; i++) f.store.saveWorkout(workout(`w${i}`, i))
    const stamps = f.writes.map((w) => w.data!.updatedAt as number)
    expect(new Set(stamps).size).toBe(5)
    expect([...stamps].sort((a, b) => a - b)).toEqual(stamps)
  })

  it('rolls back a rejected write and reports permission-denied', async () => {
    const f = fake()
    f.signIn()
    f.deliverAll({ routines: [change('r1', routine('r1', 'Server'))] })
    f.store.saveRoutine(routine('r1', 'Local'))
    expect(f.store.getSnapshot().routines[0].name).toBe('Local')
    f.writes[0].reject({ code: 'permission-denied' })
    await Promise.resolve()
    await Promise.resolve()
    expect(f.store.getSnapshot().routines[0].name).toBe('Server')
    expect(f.onAccessDenied).toHaveBeenCalled()
  })

  it('clears the overlay on acknowledgement', async () => {
    const f = fake()
    f.signIn()
    f.deliverAll()
    f.store.saveRoutine(routine('r1', 'A'))
    f.writes[0].resolve()
    await Promise.resolve()
    await Promise.resolve()
    // Acked but Firestore's view (remote) never showed it → it follows the view.
    expect(f.store.getSnapshot().routines).toEqual([])
  })

  it('deletes optimistically', () => {
    const f = fake()
    f.signIn()
    f.deliverAll({ workouts: [change('w1', workout('w1', 1)), change('w2', workout('w2', 2))] })
    f.store.deleteWorkout('w1')
    expect(f.store.getSnapshot().workouts.map((w) => w.id)).toEqual(['w2'])
    expect(f.writes[0]).toMatchObject({ kind: 'remove', collection: 'workouts', key: 'w1' })
    // An older snapshot still containing w1 doesn't bring it back.
    f.emit('workouts', [change('w1', workout('w1', 1))])
    expect(f.store.getSnapshot().workouts.map((w) => w.id)).toEqual(['w2'])
    f.emit('workouts', [change('w1', null)])
    expect(f.store.getSnapshot().workouts.map((w) => w.id)).toEqual(['w2'])
  })

  it('updates settings with a field-level merge', () => {
    const f = fake()
    f.signIn()
    f.deliverAll({ meta: [change('settings', { unit: 'lb', activeRoutineId: 'r1', updatedAt: 5 })] })
    f.store.updateSettings({ defaultSets: 4, activeRoutineId: undefined })
    const s = f.store.getSnapshot().settings
    expect(s).toMatchObject({ unit: 'lb', defaultSets: 4 })
    expect('activeRoutineId' in s).toBe(false)
    expect(f.writes[0].kind).toBe('merge')
    expect(Object.keys(f.writes[0].data!).sort()).toEqual(['activeRoutineId', 'defaultSets', 'updatedAt'])
    expect(f.writes[0].data!.activeRoutineId).toBeUndefined()
  })

  it('resets on sign-out and ignores writes while signed out', () => {
    const f = fake()
    f.signIn()
    f.deliverAll({ routines: [change('r1', routine('r1', 'A'))] })
    f.signOut()
    const s = f.store.getSnapshot()
    expect(s.ready).toBe(false)
    expect(s.routines).toEqual([])
    expect(f.listeners.size).toBe(0)
    f.store.saveRoutine(routine('r2', 'B'))
    expect(f.writes).toHaveLength(0)
    expect(f.store.getSnapshot().routines).toEqual([])
  })

  it('treats a failed listener as delivered and reports it', () => {
    const f = fake()
    f.signIn()
    for (const c of ALL.slice(0, 4)) f.emit(c, [])
    f.listeners.get('exerciseMeta')!.onError({ code: 'permission-denied' })
    expect(f.store.getSnapshot().ready).toBe(true)
    expect(f.onAccessDenied).toHaveBeenCalledTimes(1)
  })

  it('replaceAll deletes missing docs, writes everything in ≤500-op batches, applies locally at once', async () => {
    const f = fake()
    f.signIn()
    const pending = f.store.replaceAll({
      version: 1,
      exportedAt: 0,
      settings: { ...defaultSettings(), unit: 'lb' },
      routines: [routine('r2', 'New')],
      workouts: Array.from({ length: 1100 }, (_, i) => workout(`w${i}`, i)),
      customExercises: [],
      exerciseMeta: [{ exerciseId: 'lib:Y', notes: 'n', updatedAt: 3 }],
    } satisfies ExportData)
    // Waits for the first snapshots so it knows what to delete.
    f.deliverAll({ routines: [change('r1', routine('r1', 'Old'))], exercises: [change('custom:x', { id: 'custom:x', name: 'X' })] })
    await pending

    const s = f.store.getSnapshot()
    expect(s.routines.map((r) => r.id)).toEqual(['r2'])
    expect(s.workouts).toHaveLength(1100)
    expect(s.customExercises).toEqual([])
    expect(s.settings.unit).toBe('lb')

    const batches = f.writes.filter((w) => w.kind === 'commit')
    expect(batches.length).toBe(3)
    expect(batches.every((b) => b.ops!.length <= MAX_BATCH_OPS)).toBe(true)
    const ops = batches.flatMap((b) => b.ops!)
    expect(ops).toHaveLength(1 + 2 + 1100 + 1 + 1)
    expect(ops.filter((o) => o.type === 'delete').map((o) => `${o.collection}/${o.key}`).sort()).toEqual([
      'exercises/custom:x',
      'routines/r1',
    ])
  })

  it('replaceAll rejects when signed out', async () => {
    const f = fake()
    await expect(
      f.store.replaceAll({ version: 1, exportedAt: 0, settings: defaultSettings(), routines: [], workouts: [], customExercises: [], exerciseMeta: [] }),
    ).rejects.toThrow()
  })
})

describe('helpers', () => {
  it('deepEqual ignores undefined properties', () => {
    expect(deepEqual({ a: 1, b: undefined, c: [{ d: 2 }] }, { c: [{ d: 2 }], a: 1 })).toBe(true)
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false)
    expect(deepEqual([1, 2], [1, 2, 3])).toBe(false)
    expect(deepEqual({ a: [] }, { a: {} })).toBe(false)
  })

  it('doc ids round-trip and never contain a slash', () => {
    for (const id of ['lib:Barbell_Bench_Press_-_Medium_Grip', 'custom:a/b', '100%/x']) {
      expect(toDocId(id)).not.toContain('/')
      expect(fromDocId(toDocId(id))).toBe(id)
    }
    expect(toDocId('lib:Squat')).toBe('lib:Squat')
  })
})
