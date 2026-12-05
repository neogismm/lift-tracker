// STUB — replaced by the Supabase sync backend (offline cache + outbox + pull/realtime).
import type { Store } from './store'

export function createSupabaseStore(): Store {
  throw new Error('createSupabaseStore: not implemented yet')
}

/** Deletes this device's local sync cache (all users). Called after sign-out. */
export async function clearSyncCache(): Promise<void> {}
