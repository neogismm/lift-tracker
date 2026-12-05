// The only place the Supabase client is created. Only src/supabase.ts, src/data/supabase*.ts and
// src/auth/ may import '@supabase/supabase-js'.
//
// Initialization is lazy: importing this module does nothing, so the app runs on the local store
// (and tests run) without Supabase config.
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

/** localStorage key supabase-js keeps the session under (fixed, so getStoredUser can read it). */
const AUTH_STORAGE_KEY = 'lift-tracker-auth'

let client: SupabaseClient | undefined

export function getSupabase(): SupabaseClient {
  if (client) return client
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Supabase is not configured (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY)')
  client = createClient(url, key, {
    auth: {
      // PKCE redirect flow: the app handles ?code= on its own origin (works in iOS home-screen apps).
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: AUTH_STORAGE_KEY,
    },
  })
  return client
}

/**
 * The user of the session stored on this device, read without the network — even when its access
 * token has expired. Offline, supabase-js reports "no session" once the token is over an hour old
 * (it can't refresh), but the refresh token is still there and works as soon as we're back online,
 * so the app should stay signed in. Null when nothing (usable) is stored.
 */
export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return null
    const stored = JSON.parse(raw) as { refresh_token?: unknown; user?: User | null }
    return typeof stored.refresh_token === 'string' && stored.refresh_token && stored.user?.id ? stored.user : null
  } catch {
    return null
  }
}
