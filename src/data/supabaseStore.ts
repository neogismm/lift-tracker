// Implements Store on Supabase, with the same offline-first behaviour the Firestore store had:
// writes land in an IndexedDB cache/outbox immediately, sync in the background and survive reloads.
//
// Reads and writes go through the server's sync RPCs (supabase/migrations/20261206000000_sync_schema.sql):
//   apply_ops(ops)          one ordered batch of set/delete/merge ops, newest-updatedAt wins
//   pull_changes(since)     rows changed since the cursor, tombstones included
// Realtime only pokes the pull loop; payloads are ignored, so a missed/dropped event is harmless.
//
// The local cache, outbox and pull loop live in ./syncEngine (testable without Supabase); this
// file is the thin Supabase/IndexedDB adapter.
import { reportAccessDenied } from '../auth/session'
import { getSupabase } from '../supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSyncEngine, type RpcFn, type SyncEngine } from './syncEngine'
import { clearSyncStorage, syncStorage } from './syncStorage'
import { createSyncedStore, type SyncBackend } from './syncedStore'
import type { Store } from './store'

type Data = Record<string, unknown>

/** The six tables in the realtime publication; events only tell the engine to pull. */
const SYNC_TABLES = ['settings', 'routines', 'workouts', 'custom_exercises', 'exercise_meta', 'bodyweight'] as const

/** Supabase's PostgREST errors carry `code`; network/auth errors carry `status`. Keep both. */
function rpcError(message: string, e: unknown, status?: number): Error {
  const error = new Error(message)
  const source = typeof e === 'object' && e !== null ? (e as Record<string, unknown>) : {}
  Object.assign(error, {
    code: source.code ?? source.error_code,
    status: status ?? source.status,
    details: source.details,
    hint: source.hint,
  })
  return error
}

export function rpcFor(client: SupabaseClient): RpcFn {
  return async (fn, params) => {
    let response: Awaited<ReturnType<SupabaseClient['rpc']>>
    try {
      response = await client.rpc(fn, params)
    } catch (e) {
      throw rpcError(e instanceof Error ? e.message : String(e), e)
    }
    if (response.error) throw rpcError(response.error.message, response.error, response.status)
    return response.data
  }
}

/** Signed-in uid from the locally cached session (works offline) and every later auth change. */
function onUserChanged(client: SupabaseClient, cb: (uid: string | null) => void): () => void {
  let last: string | null | undefined
  let heard = false
  let cancelled = false
  const emit = (uid: string | null) => {
    if (uid === last) return
    last = uid
    cb(uid)
  }

  const { data } = client.auth.onAuthStateChange((_event, session) => {
    heard = true
    emit(session?.user.id ?? null)
  })

  // supabase-js hydrates the persisted session before this resolves; it does not hit the network.
  void client.auth
    .getSession()
    .then(({ data: session }) => {
      if (!cancelled && !heard) emit(session.session?.user.id ?? null)
    })
    .catch(() => {})

  return () => {
    cancelled = true
    data.subscription.unsubscribe()
  }
}

/** One channel per user. Postgres changes are only a poke: the next pull finds the actual rows. */
function realtimeFor(client: SupabaseClient) {
  return (uid: string, poke: () => void): (() => void) => {
    let channel = client.channel(`sync:${uid}`)
    for (const table of SYNC_TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${uid}` }, poke)
    }
    channel.subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }
}

/** Window online / page visible: retry queued writes and pull right away. */
function registerTriggers(engine: SyncEngine) {
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => engine.kick())
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') engine.kick()
    })
  }
}

export function supabaseBackend(): SyncBackend {
  const client = getSupabase()
  const engine = createSyncEngine({
    rpc: rpcFor(client),
    storage: syncStorage(),
    onSession: realtimeFor(client),
    isVisible: () => typeof document === 'undefined' || document.visibilityState === 'visible',
  })
  registerTriggers(engine)

  return {
    onUserChanged: (cb) => onUserChanged(client, cb),
    listen: (uid, collection, onChanges, onError) => engine.listen(uid, collection, onChanges, onError),
    set: (uid, collection, key, data: Data) => engine.set(uid, collection, key, data),
    remove: (uid, collection, key) => engine.remove(uid, collection, key),
    mergeSettings: (uid, fields) => engine.mergeSettings(uid, fields),
    commit: (uid, ops) => engine.commit(uid, ops),
  }
}

export function createSupabaseStore(): Store {
  return createSyncedStore(supabaseBackend(), { onAccessDenied: reportAccessDenied })
}

/** Deletes this device's local sync data for all users (called after sign-out). */
export async function clearSyncCache(): Promise<void> {
  await clearSyncStorage()
}
