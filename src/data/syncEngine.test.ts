import { afterEach, describe, expect, it, vi } from 'vitest'
import { classifyFailure, createSyncEngine, type RpcFn, type SyncEngine, type SyncEngineOptions, type WireOp } from './syncEngine'
import { memorySyncStorage } from './syncStorage'
import type { DocChange, DocCollection } from './syncedStore'

type Data = Record<string, unknown>

interface RpcCall {
  fn: 'apply_ops' | 'pull_changes'
  params: Record<string, unknown>
}

type Handler = (params: Record<string, unknown>) => unknown | Promise<unknown>

/** RPC double: records every call and answers with the current handler (defaults: empty pull / clean apply). */
function fakeRpc() {
  const calls: RpcCall[] = []
  let pull: Handler = () => []
  let apply: Handler = () => ({ stale: [] })

  const fn: RpcFn = (name, params) => {
    calls.push({ fn: name, params })
    const handler = name === 'pull_changes' ? pull : apply
    return Promise.resolve().then(() => handler(params))
  }

  return {
    fn,
    calls,
    pullCalls: () => calls.filter((call) => call.fn === 'pull_changes'),
    applyCalls: () => calls.filter((call) => call.fn === 'apply_ops'),
    onPull(handler: Handler) {
      pull = handler
    },
    onApply(handler: Handler) {
      apply = handler
    },
  }
}

const engines: SyncEngine[] = []

function setup(overrides: Partial<SyncEngineOptions> = {}) {
  const rpc = fakeRpc()
  const storage = memorySyncStorage()
  const engine = createSyncEngine({
    rpc: rpc.fn,
    storage,
    firstSyncTimeoutMs: 5_000,
    pullIntervalMs: 60_000,
    pokeDelayMs: 300,
    retryBaseMs: 60_000,
    maxRetryMs: 60_000,
    ...overrides,
  })
  engines.push(engine)
  return { engine, rpc, storage }
}

function attach(engine: SyncEngine, collection: DocCollection, uid = 'u1') {
  const batches: DocChange[][] = []
  const errors: unknown[] = []
  const detach = engine.listen(
    uid,
    collection,
    (changes) => batches.push(changes),
    (e) => errors.push(e),
  )
  return {
    batches,
    errors,
    detach,
    changes: () => batches.flat(),
    latest: () => batches.at(-1) ?? [],
  }
}

async function until(check: () => boolean, label = 'condition') {
  for (let i = 0; i < 500; i++) {
    if (check()) return
    await Promise.resolve()
  }
  throw new Error(`timed out waiting for ${label}`)
}

async function settle() {
  for (let i = 0; i < 30; i++) await Promise.resolve()
}

async function firstBatch(rec: ReturnType<typeof attach>) {
  await until(() => rec.batches.length > 0, 'the first listen callback')
  return rec.batches[0]
}

function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const networkError = () => Object.assign(new Error('offline'), { code: 'NETWORK_ERROR' })
const deniedError = () => Object.assign(new Error('not signed in'), { code: '42501', status: 403 })

const routine = (id: string, name: string, updatedAt = 1): Data => ({ id, name, days: [], createdAt: 1, updatedAt })
const row = (key: string, data: Data, syncedAt: string, deleted = false) => ({
  collection: 'routines',
  key,
  data,
  deleted,
  synced_at: syncedAt,
})
const T1 = '2026-12-01T10:00:00.000+00:00'
const T2 = '2026-12-01T10:05:00.000+00:00'

afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose()
  vi.useRealTimers()
})

describe('createSyncEngine', () => {
  it('delivers the cached collection as the first listen callback, even when empty', async () => {
    const { engine } = setup()
    const rec = attach(engine, 'routines')
    expect(await firstBatch(rec)).toEqual([])
    expect(rec.errors).toEqual([])
  })

  it('delivers the cache immediately when a cursor means this device has synced before', async () => {
    const storage = memorySyncStorage()
    await storage.save('u1', [{ collection: 'routines', key: 'r1', data: routine('r1', 'Cached') }], [], T1)
    const never = deferred()
    const { engine, rpc } = setup({ storage })
    rpc.onPull(() => never.promise)
    const rec = attach(engine, 'routines')
    expect(await firstBatch(rec)).toEqual([{ key: 'r1', data: routine('r1', 'Cached') }])
    expect(rpc.pullCalls()[0].params.since).toBe(T1)
  })

  it('persists an offline write and delivers it after a reload', async () => {
    const storage = memorySyncStorage()
    const offline = createSyncEngine({
      rpc: async (fn) => {
        if (fn === 'pull_changes') return []
        throw networkError()
      },
      storage,
      retryBaseMs: 60_000,
    })
    engines.push(offline)
    const first = attach(offline, 'routines')
    await firstBatch(first)

    // Offline: the promise stays pending; the cache and outbox are written to disk.
    void offline.set('u1', 'routines', 'r1', routine('r1', 'A'))
    await offline.persisted('u1')
    offline.dispose()

    // Reload: a new engine over the same storage shows the write before/while syncing it.
    const { engine, rpc } = setup({ storage })
    const rec = attach(engine, 'routines')
    const cached = await firstBatch(rec)
    expect(cached).toEqual([{ key: 'r1', data: routine('r1', 'A') }])
    expect(rec.changes()).toContainEqual({ key: 'r1', data: routine('r1', 'A') })

    await until(() => rpc.applyCalls().length === 1, 'the reloaded outbox to flush')
    const ops = rpc.applyCalls()[0].params.ops as WireOp[]
    expect(ops).toEqual([{ type: 'set', collection: 'routines', key: 'r1', data: routine('r1', 'A') }])
  })

  it('flushes queued writes in order and resolves each promise on acknowledgement', async () => {
    const { engine, rpc } = setup()
    const gates = [deferred<unknown>(), deferred<unknown>()]
    let call = 0
    rpc.onApply(() => gates[call++].promise)
    const rec = attach(engine, 'routines')
    await firstBatch(rec)

    const one = engine.set('u1', 'routines', 'r1', routine('r1', 'A'))
    await until(() => rpc.applyCalls().length === 1, 'the first apply_ops')
    const two = engine.set('u1', 'routines', 'r2', routine('r2', 'B'))

    gates[0].resolve({ stale: [] })
    await until(() => rpc.applyCalls().length === 2, 'the second apply_ops')
    const secondOps = rpc.applyCalls()[1].params.ops as WireOp[]
    expect(secondOps.map((op) => op.key)).toEqual(['r2'])

    // Both writes stay pending until their own apply_ops resolved.
    let settledOne = false
    void one.then(() => (settledOne = true))
    await settle()
    expect(settledOne).toBe(true)

    gates[1].resolve({ stale: [] })
    await two
    const order = rpc.applyCalls().flatMap((c) => (c.params.ops as WireOp[]).map((op) => op.key))
    expect(order).toEqual(['r1', 'r2'])
  })

  it('retries a network error with backoff and keeps the write pending', async () => {
    vi.useFakeTimers()
    const { engine, rpc } = setup({ retryBaseMs: 100, maxRetryMs: 1_000 })
    const attempts = [networkError(), { stale: [] }]
    rpc.onApply(() => {
      const next = attempts.shift()!
      if (next instanceof Error) throw next
      return next
    })
    const rec = attach(engine, 'routines')
    await firstBatch(rec)

    const write = engine.set('u1', 'routines', 'r1', routine('r1', 'A'))
    await until(() => rpc.applyCalls().length === 1, 'the first apply_ops')
    let resolved = false
    void write.then(() => (resolved = true))
    await settle()
    expect(resolved).toBe(false)
    expect(rpc.applyCalls()).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(100)
    await write
    expect(rpc.applyCalls()).toHaveLength(2)
    expect(rec.errors).toEqual([])
  })

  it('lets the server version win when an op comes back stale', async () => {
    const { engine, rpc } = setup()
    let pulls = 0
    rpc.onPull(() => {
      pulls++
      // Initial full pull is empty; the resync triggered by the stale op returns the newer row.
      return pulls === 1 ? [] : [row('r1', routine('r1', 'From phone', 9), T2)]
    })
    rpc.onApply(() => ({ stale: [{ collection: 'routines', key: 'r1' }] }))
    const rec = attach(engine, 'routines')
    await firstBatch(rec)

    await engine.set('u1', 'routines', 'r1', routine('r1', 'Offline edit', 5))
    await until(() => pulls >= 2, 'the stale resync')
    await settle()

    expect(rec.changes().at(-1)).toEqual({ key: 'r1', data: routine('r1', 'From phone', 9) })
    expect(rpc.pullCalls().at(-1)!.params.since).toBeNull()
  })

  it('maps an access-denied write to permission-denied and stops the session', async () => {
    const { engine, rpc } = setup()
    rpc.onApply(() => {
      throw deniedError()
    })
    const rec = attach(engine, 'routines')
    await firstBatch(rec)

    await expect(engine.set('u1', 'routines', 'r1', routine('r1', 'A'))).rejects.toMatchObject({
      code: 'permission-denied',
    })
    expect(rec.errors).toHaveLength(1)
    expect(rec.errors[0]).toMatchObject({ code: 'permission-denied' })
    // Once the account is denied, later writes fail fast instead of piling up.
    await expect(engine.set('u1', 'routines', 'r2', routine('r2', 'B'))).rejects.toMatchObject({
      code: 'permission-denied',
    })
  })

  it('keeps queued and later writes on disk when the session is denied', async () => {
    const storage = memorySyncStorage()
    const { engine, rpc } = setup({ storage })
    rpc.onApply(() => {
      throw deniedError()
    })
    const rec = attach(engine, 'routines')
    await firstBatch(rec)

    await expect(engine.set('u1', 'routines', 'r1', routine('r1', 'A'))).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(engine.set('u1', 'routines', 'r2', routine('r2', 'B'))).rejects.toMatchObject({ code: 'permission-denied' })
    await engine.persisted('u1')
    engine.dispose()

    // After signing in again (a reload), both writes are still there and go out.
    const { engine: next, rpc: nextRpc } = setup({ storage })
    const cached = await firstBatch(attach(next, 'routines'))
    expect(cached.map((c) => c.key).sort()).toEqual(['r1', 'r2'])
    await until(() => nextRpc.applyCalls().length >= 1, 'the kept outbox to flush')
    const sent = nextRpc.applyCalls().flatMap((call) => call.params.ops as WireOp[])
    expect(sent.map((op) => op.key)).toEqual(['r1', 'r2'])
  })

  it('drops only the refused write when a batch fails validation', async () => {
    const { engine, rpc } = setup()
    const gate = deferred()
    let applies = 0
    rpc.onApply(async (params) => {
      if (++applies === 1) await gate.promise
      const ops = params.ops as WireOp[]
      if (ops.some((op) => op.key === 'bad')) throw Object.assign(new Error('document routines/bad is too large'), { code: '22023', status: 400 })
      return { stale: [] }
    })
    const rec = attach(engine, 'routines')
    await firstBatch(rec)

    // The first write is in flight; the next three queue up and go out as one batch.
    const first = engine.set('u1', 'routines', 'r0', routine('r0', 'zero'))
    const a = engine.set('u1', 'routines', 'r1', routine('r1', 'A'))
    const bad = engine.set('u1', 'routines', 'bad', routine('bad', 'B'))
    const c = engine.set('u1', 'routines', 'r3', routine('r3', 'C'))
    gate.resolve()

    await expect(first).resolves.toBeUndefined()
    await expect(a).resolves.toBeUndefined()
    await expect(bad).rejects.toMatchObject({ code: '22023' })
    await expect(c).resolves.toBeUndefined()
    const sent = rpc.applyCalls().map((call) => (call.params.ops as WireOp[]).map((op) => op.key))
    expect(sent).toEqual([['r0'], ['r1', 'bad', 'r3'], ['r1'], ['bad'], ['r3']])
  })

  it('advances the cursor to the last row as sent, microseconds included', async () => {
    const { engine, rpc } = setup()
    const micro = '2026-12-01T10:05:00.123456+00:00'
    let pulls = 0
    rpc.onPull(() => (++pulls === 1 ? [row('r1', routine('r1', 'A'), T1), row('r2', routine('r2', 'B'), micro)] : []))
    await firstBatch(attach(engine, 'routines'))
    await engine.persisted('u1')
    engine.kick()
    await until(() => rpc.pullCalls().length >= 2, 'the follow-up pull')
    expect(rpc.pullCalls()[1].params.since).toBe(micro)
  })

  it('reports a permission-denied pull to every listener and never delivers a snapshot', async () => {
    const { engine, rpc } = setup()
    rpc.onPull(() => {
      throw deniedError()
    })
    const routines = attach(engine, 'routines')
    const meta = attach(engine, 'meta')
    await until(() => routines.errors.length > 0 && meta.errors.length > 0, 'both listeners to fail')

    expect(routines.errors[0]).toMatchObject({ code: 'permission-denied' })
    expect(meta.errors[0]).toMatchObject({ code: 'permission-denied' })
    expect(routines.batches).toEqual([])
    expect(meta.batches).toEqual([])
  })

  it('applies tombstones but never clobbers a key with a pending op', async () => {
    const { engine, rpc } = setup()
    const gate = deferred()
    rpc.onApply(() => gate.promise)
    let pulls = 0
    rpc.onPull(() => {
      pulls++
      if (pulls === 1) return [row('r3', routine('r3', 'Old'), T1)]
      return [
        row('r2', routine('r2', 'Server version', 9), T2),
        row('r3', {}, T2, true),
        row('r4', routine('r4', 'New'), T2),
      ]
    })
    const rec = attach(engine, 'routines')
    expect(await firstBatch(rec)).toEqual([{ key: 'r3', data: routine('r3', 'Old') }])

    void engine.set('u1', 'routines', 'r2', routine('r2', 'Local edit', 5))
    await until(() => rpc.applyCalls().length === 1, 'the pending apply_ops')
    await settle()
    const batchesBefore = rec.batches.length
    engine.kick()
    await until(() => pulls >= 2 && rec.batches.length > batchesBefore, 'the pull result')
    await settle()

    const after = rec.batches.slice(batchesBefore).flat()
    expect(after).toContainEqual({ key: 'r3', data: null })
    expect(after).toContainEqual({ key: 'r4', data: routine('r4', 'New') })
    expect(after.some((change) => change.key === 'r2')).toBe(false)
    expect(rec.changes().filter((change) => change.key === 'r2').at(-1)?.data).toEqual(routine('r2', 'Local edit', 5))
  })

  it('persists the cursor and resumes from it after a reload', async () => {
    const storage = memorySyncStorage()
    const firstRpc = fakeRpc()
    let pulls = 0
    firstRpc.onPull(() => (++pulls === 1 ? [row('r1', routine('r1', 'A'), T1)] : []))
    const first = createSyncEngine({ rpc: firstRpc.fn, storage, retryBaseMs: 60_000 })
    engines.push(first)
    const rec = attach(first, 'routines')
    await firstBatch(rec)
    await first.persisted('u1')

    first.kick()
    await until(() => firstRpc.pullCalls().length >= 2, 'the follow-up pull')
    expect(firstRpc.pullCalls()[1].params.since).toBe(T1)
    first.dispose()

    const secondRpc = fakeRpc()
    const second = createSyncEngine({ rpc: secondRpc.fn, storage, retryBaseMs: 60_000 })
    engines.push(second)
    attach(second, 'routines')
    await until(() => secondRpc.pullCalls().length === 1, 'the reloaded start pull')
    expect(secondRpc.pullCalls()[0].params.since).toBe(T1)
  })

  it('treats re-delivered rows as no-ops', async () => {
    const { engine, rpc } = setup()
    let pulls = 0
    rpc.onPull(() => {
      pulls++
      return pulls === 1 ? [row('r1', routine('r1', 'A'), T1)] : [row('r1', routine('r1', 'A'), T2)]
    })
    const rec = attach(engine, 'routines')
    expect(await firstBatch(rec)).toHaveLength(1)
    const batchesBefore = rec.batches.length

    engine.kick()
    await until(() => rpc.pullCalls().length === 2, 'the overlap pull')
    await settle()

    expect(rec.batches).toHaveLength(batchesBefore)
  })

  it('sends a commit as one atomic apply_ops call', async () => {
    const { engine, rpc } = setup()
    const rec = attach(engine, 'routines')
    await firstBatch(rec)

    const write = engine.commit('u1', [
      { type: 'set', collection: 'routines', key: 'r1', data: routine('r1', 'A') },
      { type: 'set', collection: 'routines', key: 'r2', data: routine('r2', 'B') },
      { type: 'delete', collection: 'workouts', key: 'w1' },
    ])
    await until(() => rpc.applyCalls().length === 1, 'the commit apply_ops')
    await write

    const calls = rpc.applyCalls()
    expect(calls).toHaveLength(1)
    const ops = calls[0].params.ops as WireOp[]
    expect(ops.map((op) => `${op.type}/${op.collection}/${op.key}`)).toEqual([
      'set/routines/r1',
      'set/routines/r2',
      'delete/workouts/w1',
    ])
    expect(ops[2]).toMatchObject({ at: expect.any(Number) })
  })

  it('merges settings locally and sends null for undefined fields', async () => {
    const { engine, rpc } = setup()
    const settings = { unit: 'lb', activeRoutineId: 'r1', defaultSets: 3, updatedAt: 1 }
    rpc.onPull(() => [{ collection: 'meta', key: 'settings', data: settings, deleted: false, synced_at: T1 }])
    const rec = attach(engine, 'meta')
    expect((await firstBatch(rec))[0].data).toEqual(settings)

    const write = engine.mergeSettings('u1', { defaultSets: 4, activeRoutineId: undefined, updatedAt: 3 })
    const merged = rec.changes().at(-1)!.data!
    expect(merged).toMatchObject({ unit: 'lb', defaultSets: 4, updatedAt: 3 })
    expect('activeRoutineId' in merged).toBe(false)

    await until(() => rpc.applyCalls().length === 1, 'the merge apply_ops')
    const ops = rpc.applyCalls()[0].params.ops as WireOp[]
    expect(ops).toEqual([
      { type: 'merge', collection: 'meta', key: 'settings', data: { defaultSets: 4, activeRoutineId: null, updatedAt: 3 } },
    ])
    await write
  })

  it('emits deletions for cached keys missing from a full resync', async () => {
    const { engine, rpc } = setup()
    let pulls = 0
    rpc.onPull(() => {
      pulls++
      return pulls === 1
        ? [row('r1', routine('r1', 'A'), T1), row('r2', routine('r2', 'B'), T1)]
        : [row('r1', routine('r1', 'A'), T1)]
    })
    const rec = attach(engine, 'routines')
    expect(await firstBatch(rec)).toHaveLength(2)

    engine.resync('u1')
    await until(() => pulls >= 2 && rec.batches.length > 1, 'the full resync')
    await settle()

    expect(rpc.pullCalls().at(-1)!.params.since).toBeNull()
    expect(rec.latest()).toEqual([{ key: 'r2', data: null }])
  })

  it('delivers the cache when the first pull does not answer within five seconds', async () => {
    vi.useFakeTimers()
    const { engine, rpc } = setup({ firstSyncTimeoutMs: 5_000 })
    const never = deferred()
    rpc.onPull(() => never.promise)
    const rec = attach(engine, 'routines')
    await until(() => rpc.pullCalls().length === 1, 'the stuck first pull')

    await vi.advanceTimersByTimeAsync(4_999)
    expect(rec.batches).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(rec.batches).toEqual([[]])
  })

  it('retries a failing pull quietly without calling onError', async () => {
    vi.useFakeTimers()
    const { engine, rpc } = setup({ firstSyncTimeoutMs: 1_000, retryBaseMs: 60_000 })
    rpc.onPull(() => {
      throw new TypeError('Failed to fetch')
    })
    const rec = attach(engine, 'routines')
    await until(() => rpc.pullCalls().length === 1, 'the failing pull')

    await vi.advanceTimersByTimeAsync(1_000)
    expect(rec.batches).toEqual([[]])
    expect(rec.errors).toEqual([])
  })
})

describe('classifyFailure', () => {
  it('separates access denial, permanent validation errors and retryable failures', () => {
    expect(classifyFailure({ code: '42501', status: 403 })).toBe('permission')
    expect(classifyFailure({ code: 'permission-denied' })).toBe('permission')
    expect(classifyFailure({ status: 401 })).toBe('permission')
    expect(classifyFailure({ status: 403 })).toBe('permission')

    expect(classifyFailure({ code: '22023', status: 400 })).toBe('permanent')
    expect(classifyFailure({ status: 422 })).toBe('permanent')

    expect(classifyFailure(new TypeError('Failed to fetch'))).toBe('retry')
    expect(classifyFailure({ status: 500 })).toBe('retry')
    expect(classifyFailure({ status: 429 })).toBe('retry')
    expect(classifyFailure({ status: 0 })).toBe('retry')
  })
})
