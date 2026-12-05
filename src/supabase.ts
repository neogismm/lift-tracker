// The only place the Supabase client is created. Only src/supabase.ts, src/data/supabase*.ts and
// src/auth/ may import '@supabase/supabase-js'.
//
// Initialization is lazy: importing this module does nothing, so the app runs on the local store
// (and tests run) without Supabase config.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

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
    },
  })
  return client
}
