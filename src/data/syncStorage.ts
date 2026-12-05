// Local persistence for the Supabase sync engine.
//
// Everything the app knows while offline lives in IndexedDB (`lift-tracker-sync`):
//   docs   the cached documents, one row per user/collection/key
//   state  the pull cursor and the ordered outbox of unsynced ops, one row per user
//
// A write updates the document rows and the outbox in one readwrite transaction, so a reload can
// never keep one without the other. The stores are small (cached JSON documents + a very short
// outbox), and IndexedDB transactions on the same stores are serialized, which the engine relies
// on for ordering.
//
// The memory implementation is a fallback for environments without IndexedDB (and keeps the
// engine tests browser-free).
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { CachedDoc, LoadedSyncState, StoredOp, SyncStorage } from './syncEngine'
import type { DocCollection } from './syncedStore'

type Data = Record<string, unknown>

const DB_NAME = 'lift-tracker-sync'
const DB_VERSION = 1

interface DocRow {
  uid: string
  collection: DocCollection
  key: string
  data: Data
}

interface StateRow {
  uid: string
  cursor: string | null
  outbox: StoredOp[]
}

interface SyncDB extends DBSchema {
  docs: {
    key: [string, DocCollection, string]
    value: DocRow
    indexes: { byUser: string }
  }
  state: {
    key: string
    value: StateRow
  }
}

function openSyncDb(): Promise<IDBPDatabase<SyncDB>> {
  return openDB<SyncDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      const docs = db.createObjectStore('docs', { keyPath: ['uid', 'collection', 'key'] })
      docs.createIndex('byUser', 'uid')
      db.createObjectStore('state', { keyPath: 'uid' })
    },
  })
}

function indexedDbSyncStorage(): SyncStorage {
  let database: Promise<IDBPDatabase<SyncDB>> | null = null
  const db = () => (database ??= openSyncDb())

  return {
    async load(uid) {
      const database = await db()
      const tx = database.transaction(['docs', 'state'], 'readonly')
      const [rows, state] = await Promise.all([tx.objectStore('docs').index('byUser').getAll(uid), tx.objectStore('state').get(uid)])
      await tx.done
      if (!state && rows.length === 0) return null
      const docs: CachedDoc[] = rows.map(({ collection, key, data }) => ({ collection, key, data }))
      return { docs, outbox: state?.outbox ?? [], cursor: state?.cursor ?? null }
    },

    async save(uid, docs, outbox, cursor) {
      const database = await db()
      const tx = database.transaction(['docs', 'state'], 'readwrite')
      const store = tx.objectStore('docs')
      for (const doc of docs) {
        const key: [string, DocCollection, string] = [uid, doc.collection, doc.key]
        if (doc.data === null) store.delete(key)
        else store.put({ uid, collection: doc.collection, key: doc.key, data: doc.data })
      }
      tx.objectStore('state').put({ uid, cursor, outbox })
      await tx.done
    },

    async clear() {
      const database = await db()
      const tx = database.transaction(['docs', 'state'], 'readwrite')
      tx.objectStore('docs').clear()
      tx.objectStore('state').clear()
      await tx.done
    },
  }
}

/** Volatile fallback used when IndexedDB is unavailable, and by the engine tests. */
export function memorySyncStorage(): SyncStorage {
  const users = new Map<string, LoadedSyncState>()
  const clone = <T>(value: T): T => structuredClone(value)

  return {
    async load(uid) {
      const state = users.get(uid)
      return state ? clone(state) : null
    },

    async save(uid, docs, outbox, cursor) {
      const state = users.get(uid) ?? { docs: [], outbox: [], cursor: null }
      const byKey = new Map(state.docs.map((doc) => [`${doc.collection}\u0000${doc.key}`, doc]))
      for (const doc of docs) {
        const key = `${doc.collection}\u0000${doc.key}`
        if (doc.data === null) byKey.delete(key)
        else byKey.set(key, { collection: doc.collection, key: doc.key, data: doc.data })
      }
      users.set(uid, clone({ docs: [...byKey.values()], outbox, cursor }))
    },

    async clear() {
      users.clear()
    },
  }
}

let shared: SyncStorage | undefined

/** The one storage instance the app uses (IndexedDB when available). */
export function syncStorage(): SyncStorage {
  if (!shared) shared = typeof indexedDB === 'undefined' ? memorySyncStorage() : indexedDbSyncStorage()
  return shared
}

/** Deletes this device's sync data for every user. Called after sign-out. */
export async function clearSyncStorage(): Promise<void> {
  await syncStorage().clear()
}
