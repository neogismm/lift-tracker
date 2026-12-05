import { createLocalStore } from './localStore'
import type { Store } from './store'
import { createSupabaseStore } from './supabaseStore'

/** Supabase is used only when configured AND not forced local (VITE_STORE=local). */
export const usingCloud = import.meta.env.VITE_STORE !== 'local' && Boolean(import.meta.env.VITE_SUPABASE_URL)

export const store: Store = usingCloud ? createSupabaseStore() : createLocalStore()
