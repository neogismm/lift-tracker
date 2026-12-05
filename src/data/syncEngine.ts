// The sync engine behind the Supabase store: local cache, ordered outbox and pull loop.
//
// One in-memory session per signed-in user owns that user's cached documents, the ordered list of
// unsynced writes (the outbox) and the pull cursor. Supabase and IndexedDB are injected, so the
// interesting behaviour is testable without a browser or a server:
//   rpc      runs apply_ops / pull_changes (src/data/supabaseStore.ts)
//   storage  persists cache + outbox + cursor (src/data/syncStorage.ts)
//   onSession opens the realtime channel; the returned teardown removes it
//
// Server contract (supabase/migrations/20261206000000_sync_schema.sql):
// - writes go out in order in apply_ops calls, without splitting a write group;
// - a set/delete older than the stored row comes back in `stale`; the server version then wins;
// - pulls return rows changed since the cursor (plus a one-minute overlap), so repeats are no-ops;
// - a key with an unsynced op is never overwritten by a pull: our local edit is the newest;
// - error 42501 / HTTP 401/403 = session rejected, 22023 / other 4xx = permanent,
//   anything else (network, 5xx, 429) is retried with backoff.
//
// Writes are optimistic: set/remove/mergeSettings/commit update the cache and notify listeners
// synchronously, then queue the wire op. The returned promise settles when the server acknowledges
// that op — it stays pending while offline and rejects only on a permanent error.
import type { BatchOp, DocChange, DocCollection } from './syncedStore'
import { COLLECTIONS, SETTINGS_KEY, deepEqual } from './syncedStore'

type Data = Record<string, unknown>

/** One apply_ops entry, exactly in the server's JSON shape. */
export type WireOp =
  | { type: 'set'; collection: DocCollection; key: string; data: Data }
  | { type: 'delete'; collection: DocCollection; key: string; at: number }
  | { type: 'merge'; collection: DocCollection; key: string; data: Data }

/** A cached document. `data: null` removes it (local delete or server tombstone). */
export interface CachedDoc {
  collection: DocCollection
  key: string
  data: Data | null
}

/** A group of ops that must reach the server in the same apply_ops call (a commit is atomic). */
export interface StoredOp {
  id: string
  ops: WireOp[]
}

export interface LoadedSyncState {
  docs: CachedDoc[]
  outbox: StoredOp[]
  cursor: string | null
}

/** Local persistence (IndexedDB in the app). `save` replaces the full outbox/cursor. */
export interface SyncStorage {
  load(uid: string): Promise<LoadedSyncState | null>
  save(uid: string, docs: CachedDoc[], outbox: StoredOp[], cursor: string | null): Promise<void>
  clear(): Promise<void>
}

export type RpcFn = (fn: 'apply_ops' | 'pull_changes', params: Record<string, unknown>) => Promise<unknown>

export interface SyncEngineOptions {
  rpc: RpcFn
  storage: SyncStorage
  /** Opens the per-user realtime channel; call `poke` when something changed. Returns teardown. */
  onSession?: (uid: string, poke: () => void) => () => void
  /** Periodic pulls pause while the page is hidden. Default: always visible. */
  isVisible?: () => boolean
  /** How long a never-synced device waits for its first pull before showing the cache (5 s). */
  firstSyncTimeoutMs?: number
  /** Pull interval while visible (60 s). */
  pullIntervalMs?: number
  /** Realtime events are coalesced for this long (300 ms). */
  pokeDelayMs?: number
  /** First retry delay, doubled per failure up to maxRetryMs. */
  retryBaseMs?: number
  maxRetryMs?: number
  now?: () => number
  onError?: (message: string, e: unknown) => void
}

export interface SyncEngine {
  listen(
    uid: string,
    collection: DocCollection,
    onChanges: (changes: DocChange[]) => void,
    onError: (e: unknown) => void,
  ): () => void
  set(uid: string, collection: DocCollection, key: string, data: Data): Promise<void>
  remove(uid: string, collection: DocCollection, key: string): Promise<void>
  mergeSettings(uid: string, fields: Data): Promise<void>
  commit(uid: string, ops: BatchOp[]): Promise<void>
  /** Force a full resync (since = null) and emit deletions for keys the server no longer has. */
  resync(uid: string): void
  /** Retry queued writes and pull immediately (window online / page became visible). */
  kick(): void
  /** Debounced "something changed" poke for one user (realtime). */
  pokeSoon(uid: string): void
  /** Resolves once queued local persistence has been written (used before a reload). */
  persisted(uid?: string): Promise<void>
  /** Stops every session. Pending writes stay on disk. */
  dispose(): void
}

/** Max ops per apply_ops call. A single commit group is never split, even if larger. */
export const MAX_FLUSH_OPS = 200

type Failure = 'permission' | 'permanent' | 'retry'

function numeric(value: unknown): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function errorCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined
}

/** Maps a failed RPC to what the engine should do with the op(s) that caused it. */
export function classifyFailure(e: unknown): Failure {
  const code = errorCode(e)
  const status = numeric(typeof e === 'object' && e !== null && 'status' in e ? (e as { status: unknown }).status : undefined)
  if (code === 'permission-denied' || code === '42501' || status === 401 || status === 403) return 'permission'
  if (code === '22023') return 'permanent'
  if (status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429) return 'permanent'
  return 'retry'
}

/** An Error the store recognises as "this session was rejected" (it shows the sign-in-again screen). */
export function permissionError(e: unknown): Error {
  const message = e instanceof Error ? e.message : typeof e === 'string' ? e : 'Access denied'
  const error = new Error(message, { cause: e })
  ;(error as Error & { code: string }).code = 'permission-denied'
  return error
}

interface PullRow {
  collection: DocCollection
  key: string
  data: Data
  deleted: boolean
  synced_at: string
}

interface OutboxEntry extends StoredOp {
  resolve?: () => void
  reject?: (e: unknown) => void
}

interface Listener {
  changes: (changes: DocChange[]) => void
  error: (e: unknown) => void
  initial: boolean
}

interface Session {
  uid: string
  cache: Map<DocCollection, Map<string, Data>>
  outbox: OutboxEntry[]
  cursor: string | null
  /** Storage loaded (or failed to load); no flush/pull before this. */
  loaded: boolean
  closed: boolean
  denied: boolean
  denialError: Error | null
  listeners: Map<DocCollection, Set<Listener>>
  initial: Promise<void>
  initialDone: boolean
  initialTimer: ReturnType<typeof setTimeout> | null
  resolveInitial: () => void
  init: Promise<void>
  /** Tail of the serialized local-persistence queue. */
  persist: Promise<void>
  flushing: boolean
  /** After a refused batch: how many outbox groups to send one at a time to find the bad one. */
  isolate: number
  flushTimer: ReturnType<typeof setTimeout> | null
  flushAttempt: number
  pulling: Promise<void> | null
  pullAgain: boolean
  pullFull: boolean
  pullTimer: ReturnType<typeof setTimeout> | null
  pullAttempt: number
  pokeTimer: ReturnType<typeof setTimeout> | null
  interval: ReturnType<typeof setInterval> | null
  teardown: Array<() => void>
}

const newCache = (): Map<DocCollection, Map<string, Data>> =>
  new Map(COLLECTIONS.map((collection) => [collection, new Map<string, Data>()]))

/** Rows from pull_changes, defensively parsed (rows are untrusted JSON). */
function pullRows(value: unknown): PullRow[] {
  if (!Array.isArray(value)) return []
  const rows: PullRow[] = []
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue
    const row = raw as Record<string, unknown>
    const collection = row.collection
    const key = row.key
    if (!COLLECTIONS.includes(collection as DocCollection) || typeof key !== 'string') continue
    const data = typeof row.data === 'object' && row.data !== null && !Array.isArray(row.data) ? (row.data as Data) : {}
    rows.push({
      collection: collection as DocCollection,
      key,
      data,
      deleted: row.deleted === true,
      synced_at: typeof row.synced_at === 'string' ? row.synced_at : '',
    })
  }
  return rows
}

/** apply_ops returns `{stale: [...]}` for ops the server skipped because it has a newer row. */
function hasStale(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const stale = (value as { stale?: unknown }).stale
  return Array.isArray(stale) && stale.length > 0
}

/**
 * The newest synced_at received, or the current cursor when nothing came back. pull_changes returns
 * rows ordered by synced_at, so that's the last row — no timestamp parsing (Postgres sends
 * microseconds, which not every browser's Date.parse accepts). Rows are re-sent from a minute before
 * the cursor, so the row that set it always comes back again: the cursor never moves backwards.
 */
function nextCursor(current: string | null, rows: PullRow[]): string | null {
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].synced_at) return rows[i].synced_at
  return current
}

export function createSyncEngine(options: SyncEngineOptions): SyncEngine {
  const sessions = new Map<string, Session>()
  const log = options.onError ?? ((message, e) => console.error(`[sync] ${message}`, e))
  const isVisible = options.isVisible ?? (() => true)
  const now = options.now ?? (() => Date.now())
  const firstSyncTimeoutMs = options.firstSyncTimeoutMs ?? 5_000
  const pullIntervalMs = options.pullIntervalMs ?? 60_000
  const pokeDelayMs = options.pokeDelayMs ?? 300
  const retryBaseMs = options.retryBaseMs ?? 1_000
  const maxRetryMs = options.maxRetryMs ?? 30_000
  let idSeq = 0

  const nextId = () => `${now().toString(36)}-${(idSeq++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`

  // ---------- Delivery ----------

  function deliver(listener: Listener, changes: DocChange[]) {
    try {
      listener.changes(changes)
    } catch (e) {
      listener.error(e)
    }
  }

  /** Sends changes to listeners that already got their first snapshot. Others pick them up there. */
  function emit(session: Session, collection: DocCollection, changes: DocChange[]) {
    if (!changes.length) return
    for (const listener of session.listeners.get(collection) ?? []) {
      if (listener.initial) deliver(listener, changes)
    }
  }

  function emitGrouped(session: Session, changes: Map<DocCollection, DocChange[]>) {
    for (const [collection, list] of changes) emit(session, collection, list)
  }

  function pushChange(changes: Map<DocCollection, DocChange[]>, collection: DocCollection, change: DocChange) {
    const list = changes.get(collection)
    if (list) list.push(change)
    else changes.set(collection, [change])
  }

  /** The full current collection, used as the first callback of every listen(). */
  function snapshot(session: Session, collection: DocCollection): DocChange[] {
    return [...session.cache.get(collection)!.entries()].map(([key, data]) => ({ key, data }))
  }

  // ---------- Persistence ----------

  /** Queues one storage write; writes run in call order so the last one wins. */
  function persist(session: Session, docs: CachedDoc[] = []): Promise<void> {
    if (session.closed) return session.persist
    const outbox = session.outbox.map(({ id, ops }) => ({ id, ops }))
    const cursor = session.cursor
    const write = () =>
      options.storage.save(session.uid, docs, outbox, cursor).catch((e) => log('saving the local sync state failed', e))
    session.persist = session.persist.then(write, write)
    return session.persist
  }

  // ---------- Errors ----------

  function finishInitial(session: Session) {
    if (session.initialDone) return
    session.initialDone = true
    if (session.initialTimer !== null) {
      clearTimeout(session.initialTimer)
      session.initialTimer = null
    }
    session.resolveInitial()
  }

  /**
   * Access denied (session rejected): stop syncing and tell every listener (the app shows the
   * "sign in again" screen). Queued writes are rejected so the UI settles, but their ops stay in the
   * outbox and on disk: they are this user's data and go out after the next sign-in / reload.
   */
  function failSession(session: Session, e: unknown) {
    if (session.denied || session.closed) return
    const error = permissionError(e)
    session.denied = true
    session.denialError = error
    finishInitial(session)
    clearTimer(session.flushTimer)
    session.flushTimer = null
    clearTimer(session.pullTimer)
    session.pullTimer = null
    clearTimer(session.pokeTimer)
    session.pokeTimer = null
    for (const entry of session.outbox) {
      entry.reject?.(error)
      entry.resolve = entry.reject = undefined
    }
    for (const collection of COLLECTIONS) {
      for (const listener of session.listeners.get(collection) ?? []) {
        listener.initial = true
        try {
          listener.error(error)
        } catch {
          // A listener's error handler must not break the others.
        }
      }
    }
  }

  function clearTimer(timer: ReturnType<typeof setTimeout> | null) {
    if (timer !== null) clearTimeout(timer)
  }

  // ---------- Pulling ----------

  function schedulePullRetry(session: Session) {
    if (session.pullTimer !== null || session.closed || session.denied) return
    const delay = Math.min(maxRetryMs, retryBaseMs * 2 ** session.pullAttempt++)
    session.pullTimer = setTimeout(() => {
      session.pullTimer = null
      if (!session.closed && !session.denied) void pullNow(session, false)
    }, delay)
  }

  async function pullOnce(session: Session, full: boolean): Promise<void> {
    const since = full ? null : session.cursor
    let rows: PullRow[]
    try {
      rows = pullRows(await options.rpc('pull_changes', { since }))
    } catch (e) {
      if (session.closed) return
      if (classifyFailure(e) === 'permission') failSession(session, e)
      else schedulePullRetry(session)
      return
    }
    if (session.closed || session.denied) return

    const previousCursor = session.cursor
    const changes = new Map<DocCollection, DocChange[]>()
    const docs: CachedDoc[] = []
    const live = new Map<DocCollection, Set<string>>()

    for (const row of rows) {
      // Realtime/initial pulls always come back before this, so a row can't race a first load.
      if (hasPending(session, row.collection, row.key)) continue
      const coll = session.cache.get(row.collection)!
      if (row.deleted) {
        if (coll.delete(row.key)) {
          pushChange(changes, row.collection, { key: row.key, data: null })
          docs.push({ collection: row.collection, key: row.key, data: null })
        }
        continue
      }
      const seen = live.get(row.collection) ?? new Set<string>()
      seen.add(row.key)
      live.set(row.collection, seen)
      const current = coll.get(row.key)
      if (current !== undefined && deepEqual(current, row.data)) continue
      coll.set(row.key, row.data)
      pushChange(changes, row.collection, { key: row.key, data: row.data })
      docs.push({ collection: row.collection, key: row.key, data: row.data })
    }

    // A full resync knows every live document: anything else in the cache is gone on the server.
    if (full) {
      for (const collection of COLLECTIONS) {
        const seen = live.get(collection) ?? new Set<string>()
        const coll = session.cache.get(collection)!
        for (const key of [...coll.keys()]) {
          if (seen.has(key) || hasPending(session, collection, key)) continue
          coll.delete(key)
          pushChange(changes, collection, { key, data: null })
          docs.push({ collection, key, data: null })
        }
      }
    }

    session.cursor = nextCursor(session.cursor, rows)
    session.pullAttempt = 0
    finishInitial(session)
    if (docs.length || session.cursor !== previousCursor) void persist(session, docs)
    emitGrouped(session, changes)
  }

  /** Runs pulls one at a time; requests that arrive mid-flight cause one more pass. */
  function pullNow(session: Session, full: boolean): Promise<void> {
    if (full) {
      session.pullFull = true
      session.pullAgain = true
    }
    if (session.closed || session.denied || !session.loaded) return Promise.resolve()
    if (session.pulling) return session.pulling
    session.pulling = (async () => {
      try {
        do {
          session.pullAgain = false
          const wantFull = session.pullFull
          session.pullFull = false
          await pullOnce(session, wantFull)
        } while (session.pullAgain && !session.closed && !session.denied)
      } finally {
        session.pulling = null
      }
    })()
    return session.pulling
  }

  // ---------- Flushing ----------

  function scheduleFlushRetry(session: Session) {
    if (session.flushTimer !== null || session.closed || session.denied) return
    const delay = Math.min(maxRetryMs, retryBaseMs * 2 ** session.flushAttempt++)
    session.flushTimer = setTimeout(() => {
      session.flushTimer = null
      if (!session.closed && !session.denied) void flush(session)
    }, delay)
  }

  /** Next group of outbox entries, in order. Never splits a group (commits stay atomic). */
  function takeBatch(outbox: OutboxEntry[], single: boolean): OutboxEntry[] {
    if (single) return outbox.slice(0, 1)
    const batch: OutboxEntry[] = []
    let count = 0
    for (const entry of outbox) {
      if (count > 0 && count + entry.ops.length > MAX_FLUSH_OPS) break
      batch.push(entry)
      count += entry.ops.length
      if (count >= MAX_FLUSH_OPS) break
    }
    return batch
  }

  async function flush(session: Session): Promise<void> {
    if (session.flushing || session.closed || session.denied || !session.loaded || !session.outbox.length) return
    session.flushing = true
    try {
      while (!session.closed && !session.denied && session.outbox.length) {
        const batch = takeBatch(session.outbox, session.isolate > 0)
        let result: unknown
        try {
          result = await options.rpc('apply_ops', { ops: batch.flatMap((entry) => entry.ops) })
        } catch (e) {
          if (session.closed) return
          const failure = classifyFailure(e)
          if (failure === 'permission') {
            failSession(session, e)
            return
          }
          if (failure === 'permanent') {
            // The whole transaction was refused. One bad write must not take unrelated ones with it:
            // resend this batch one write group at a time, then drop only the group that fails.
            if (batch.length > 1) {
              session.isolate = batch.length
              continue
            }
            session.isolate = Math.max(0, session.isolate - 1)
            log('the server refused a write; dropping it', e)
            const ids = new Set(batch.map((entry) => entry.id))
            session.outbox = session.outbox.filter((entry) => !ids.has(entry.id))
            batch.forEach((entry) => entry.reject?.(e))
            void persist(session)
            void pullNow(session, true)
            continue
          }
          scheduleFlushRetry(session)
          return
        }
        if (session.closed || session.denied) return

        session.flushAttempt = 0
        if (session.isolate > 0) session.isolate = Math.max(0, session.isolate - batch.length)
        const ids = new Set(batch.map((entry) => entry.id))
        session.outbox = session.outbox.filter((entry) => !ids.has(entry.id))
        batch.forEach((entry) => entry.resolve?.())
        void persist(session)

        // The server kept a newer row for at least one op: fetch the authoritative versions.
        if (hasStale(result)) void pullNow(session, true)
      }
    } finally {
      session.flushing = false
    }
  }

  // ---------- Local writes ----------

  function hasPending(session: Session, collection: DocCollection, key: string): boolean {
    return session.outbox.some((entry) => entry.ops.some((op) => op.collection === collection && op.key === key))
  }

  /** Appends one write group to the outbox and starts sending. */
  function enqueue(session: Session, ops: WireOp[], docs: CachedDoc[]): Promise<void> {
    if (session.denied) {
      // Keep the write (cache + outbox on disk) for after the next sign-in; just don't send it.
      session.outbox.push({ id: nextId(), ops })
      void persist(session, docs)
      return Promise.reject(session.denialError ?? permissionError('Access denied'))
    }
    return new Promise<void>((resolve, reject) => {
      session.outbox.push({ id: nextId(), ops, resolve, reject })
      void persist(session, docs)
      void flush(session)
    })
  }

  function applyLocal(
    session: Session,
    changes: Map<DocCollection, DocChange[]>,
    docs: CachedDoc[],
    collection: DocCollection,
    key: string,
    data: Data | null,
  ) {
    const coll = session.cache.get(collection)!
    if (data === null) {
      if (coll.delete(key)) pushChange(changes, collection, { key, data: null })
    } else {
      coll.set(key, data)
      pushChange(changes, collection, { key, data })
    }
    docs.push({ collection, key, data })
  }

  function set(uid: string, collection: DocCollection, key: string, data: Data): Promise<void> {
    const session = sessionFor(uid)
    const changes = new Map<DocCollection, DocChange[]>()
    const docs: CachedDoc[] = []
    const value = { ...data }
    applyLocal(session, changes, docs, collection, key, value)
    emitGrouped(session, changes)
    return enqueue(session, [{ type: 'set', collection, key, data: value }], docs)
  }

  function remove(uid: string, collection: DocCollection, key: string): Promise<void> {
    const session = sessionFor(uid)
    const at = now()
    const changes = new Map<DocCollection, DocChange[]>()
    const docs: CachedDoc[] = []
    applyLocal(session, changes, docs, collection, key, null)
    emitGrouped(session, changes)
    return enqueue(session, [{ type: 'delete', collection, key, at }], docs)
  }

  function mergeSettings(uid: string, fields: Data): Promise<void> {
    const session = sessionFor(uid)
    const current = session.cache.get('meta')!.get(SETTINGS_KEY) ?? {}
    const next: Data = { ...current }
    const wire: Data = {}
    for (const [key, value] of Object.entries(fields)) {
      // null (and undefined over the wire) deletes the field; JSON can't carry undefined.
      if (value === undefined || value === null) {
        delete next[key]
        wire[key] = null
      } else {
        next[key] = value
        wire[key] = value
      }
    }
    const changes = new Map<DocCollection, DocChange[]>()
    const docs: CachedDoc[] = []
    applyLocal(session, changes, docs, 'meta', SETTINGS_KEY, next)
    emitGrouped(session, changes)
    return enqueue(session, [{ type: 'merge', collection: 'meta', key: SETTINGS_KEY, data: wire }], docs)
  }

  function commit(uid: string, operations: BatchOp[]): Promise<void> {
    if (!operations.length) return Promise.resolve()
    const session = sessionFor(uid)
    const at = now()
    const wire: WireOp[] = []
    const changes = new Map<DocCollection, DocChange[]>()
    const docs: CachedDoc[] = []
    for (const op of operations) {
      if (op.type === 'set') {
        wire.push({ type: 'set', collection: op.collection, key: op.key, data: op.data })
        applyLocal(session, changes, docs, op.collection, op.key, op.data)
      } else {
        wire.push({ type: 'delete', collection: op.collection, key: op.key, at })
        applyLocal(session, changes, docs, op.collection, op.key, null)
      }
    }
    emitGrouped(session, changes)
    return enqueue(session, wire, docs)
  }

  // ---------- Sessions ----------

  function allDetached(session: Session): boolean {
    for (const set of session.listeners.values()) if (set.size > 0) return false
    return true
  }

  function stopSession(session: Session) {
    if (session.closed) return
    session.closed = true
    finishInitial(session)
    clearTimer(session.flushTimer)
    clearTimer(session.pullTimer)
    clearTimer(session.pokeTimer)
    if (session.interval !== null) clearInterval(session.interval)
    session.flushTimer = null
    session.pullTimer = null
    session.pokeTimer = null
    session.interval = null
    session.teardown.forEach((fn) => {
      try {
        fn()
      } catch {
        // Teardown is best effort.
      }
    })
    session.teardown = []
    if (sessions.get(session.uid) === session) sessions.delete(session.uid)
  }

  function createSession(uid: string): Session {
    const session: Session = {
      uid,
      cache: newCache(),
      outbox: [],
      cursor: null,
      loaded: false,
      closed: false,
      denied: false,
      denialError: null,
      listeners: new Map(COLLECTIONS.map((collection) => [collection, new Set<Listener>()])),
      initial: Promise.resolve(),
      initialDone: false,
      initialTimer: null,
      resolveInitial: () => {},
      init: Promise.resolve(),
      persist: Promise.resolve(),
      flushing: false,
      isolate: 0,
      flushTimer: null,
      flushAttempt: 0,
      pulling: null,
      pullAgain: false,
      pullFull: false,
      pullTimer: null,
      pullAttempt: 0,
      pokeTimer: null,
      interval: null,
      teardown: [],
    }

    let resolveInitial = () => {}
    session.initial = new Promise<void>((resolve) => {
      resolveInitial = resolve
    })
    session.initialDone = false
    session.resolveInitial = resolveInitial
    // Started now, not after the load, so a slow/offline first sync is bounded end to end.
    session.initialTimer = setTimeout(() => finishInitial(session), firstSyncTimeoutMs)

    session.init = (async () => {
      let state: LoadedSyncState | null = null
      try {
        state = await options.storage.load(uid)
      } catch (e) {
        log('loading the local sync cache failed', e)
      }
      if (session.closed) return

      // A write can happen before the (async) load resolves. The in-memory value is newer, so
      // keep it; loaded outbox entries are older and go first to preserve send order.
      const hadLocalWrites = session.outbox.length > 0
      if (state) {
        for (const doc of state.docs) {
          const coll = session.cache.get(doc.collection)
          if (coll && doc.data !== null && !coll.has(doc.key)) coll.set(doc.key, doc.data)
        }
        const loaded = state.outbox.map((entry) => ({ ...entry }))
        session.outbox = [...loaded, ...session.outbox]
        session.cursor = state.cursor
      }
      session.loaded = true
      // A pre-load write may have persisted only itself; rewrite the merged outbox/cursor.
      if (hadLocalWrites) void persist(session)

      if (session.cursor !== null) finishInitial(session)
      if (options.onSession) {
        session.teardown.push(options.onSession(uid, () => pokeSoon(uid)))
      } else {
        session.teardown.push(() => {})
      }
      session.interval = setInterval(() => {
        if (!session.closed && !session.denied && isVisible()) void pullNow(session, false)
      }, pullIntervalMs)

      // Never-synced devices do a full pull so the cache and server agree; others catch up.
      void pullNow(session, session.cursor === null || session.pullFull)
      if (session.outbox.length) void flush(session)
    })().catch((e) => {
      log('starting the sync session failed', e)
      finishInitial(session)
    })

    return session
  }

  function sessionFor(uid: string): Session {
    const existing = sessions.get(uid)
    if (existing) return existing
    const session = createSession(uid)
    sessions.set(uid, session)
    return session
  }

  // ---------- External triggers ----------

  function pokeSoon(uid: string) {
    const session = sessions.get(uid)
    if (!session || session.closed || session.denied || session.pokeTimer !== null) return
    session.pokeTimer = setTimeout(() => {
      session.pokeTimer = null
      void pullNow(session, false)
    }, pokeDelayMs)
  }

  function kickSession(session: Session) {
    if (session.closed || session.denied) return
    if (session.flushTimer !== null) {
      clearTimeout(session.flushTimer)
      session.flushTimer = null
    }
    if (session.pullTimer !== null) {
      clearTimeout(session.pullTimer)
      session.pullTimer = null
    }
    session.flushAttempt = 0
    session.pullAttempt = 0
    void flush(session)
    void pullNow(session, false)
  }

  // ---------- Public API ----------

  return {
    listen(uid, collection, onChanges, onError) {
      const session = sessionFor(uid)
      const listener: Listener = { changes: onChanges, error: onError, initial: false }
      let set = session.listeners.get(collection)
      if (!set) session.listeners.set(collection, (set = new Set()))
      set.add(listener)

      if (session.denied) {
        listener.initial = true
        queueMicrotask(() => {
          if (!session.closed && set.has(listener)) onError(session.denialError ?? permissionError('Access denied'))
        })
      } else {
        void session.initial.then(() => {
          if (session.closed || listener.initial || !set.has(listener)) return
          listener.initial = true
          deliver(listener, snapshot(session, collection))
        })
      }

      return () => {
        set.delete(listener)
        if (allDetached(session)) stopSession(session)
      }
    },

    set,
    remove,
    mergeSettings,
    commit,

    resync(uid) {
      const session = sessions.get(uid)
      if (session) void pullNow(session, true)
    },

    kick() {
      for (const session of sessions.values()) kickSession(session)
    },

    pokeSoon,

    persisted(uid) {
      const current = uid ? [sessions.get(uid)] : [...sessions.values()]
      const pending = current.flatMap((session) => (session ? [session.persist] : []))
      return Promise.all(pending).then(() => undefined)
    },

    dispose() {
      for (const session of [...sessions.values()]) stopSession(session)
    },
  }
}
