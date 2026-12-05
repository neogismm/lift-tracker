// Supabase Auth session as a tiny external store (used by AuthGate and useAuth).
// Only touched when Supabase is configured; the client is initialized on first use.
import type { User } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import { clearSyncCache } from '../data/supabaseStore'
import { getStoredUser, getSupabase } from '../supabase'

export interface SessionUser {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
}

export interface Session {
  status: 'loading' | 'signedOut' | 'signedIn'
  user: SessionUser | null
  /** Signed in, but the sync API rejected the session (e.g. revoked or invalid token). */
  denied: boolean
  /** A sign-in redirect is in progress. */
  busy: boolean
  /** Friendly message for the last failed sign-in. */
  error: string | null
}

let session: Session = { status: 'loading', user: null, denied: false, busy: false, error: null }
const listeners = new Set<() => void>()
let started = false

function update(patch: Partial<Session>) {
  session = { ...session, ...patch }
  listeners.forEach((l) => l())
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null)

const toUser = (user: User): SessionUser => {
  const meta = user.user_metadata ?? {}
  return {
    uid: user.id,
    email: user.email ?? null,
    displayName: text(meta.full_name) ?? text(meta.name),
    photoURL: text(meta.avatar_url) ?? text(meta.picture),
  }
}

/** Query params Supabase (or the provider) adds to the redirect URL. */
const CALLBACK_PARAMS = ['code', 'state', 'error', 'error_code', 'error_description', 'sb_flow_id'] as const

/** Reads an OAuth error from the callback URL, before Supabase's client consumes it. */
function oauthErrorFromUrl(): string | null {
  if (typeof location === 'undefined') return null
  const params = new URLSearchParams(location.search)
  const error = params.get('error')
  if (!error) return null
  switch (error.toLowerCase()) {
    case 'access_denied':
    case 'user_cancelled':
      return 'Sign-in was cancelled. Try again.'
    case 'redirect_uri_mismatch':
    case 'invalid_client':
    case 'unauthorized_client':
      return `Sign-in isn't set up for ${location.hostname}. Open the app from its usual address.`
    case 'temporarily_unavailable':
    case 'server_error':
      return "Google couldn't sign you in just now. Try again."
    default:
      return `Sign-in failed (${error}). Try again.`
  }
}

/** Removes the one-time auth params from the address bar so a reload can't replay them. */
function clearCallbackParams() {
  if (typeof location === 'undefined') return
  const params = new URLSearchParams(location.search)
  // Only touch the URL when it actually looks like an auth callback (`state` alone may be app data).
  if (!CALLBACK_PARAMS.some((key) => key !== 'state' && params.has(key))) return
  const url = new URL(location.href)
  for (const key of CALLBACK_PARAMS) url.searchParams.delete(key)
  history.replaceState(history.state, '', url.pathname + url.search + url.hash)
}

function start() {
  if (started) return
  started = true
  const supabase = getSupabase()
  // Read the error before Supabase handles the callback; with an error there is no code to exchange.
  const urlError = oauthErrorFromUrl()
  if (urlError) {
    update({ status: 'signedOut', error: urlError })
    // With an error there is no code to exchange, so the params can go right away.
    clearCallbackParams()
  }

  supabase.auth.onAuthStateChange((event, authSession) => {
    // Offline with an expired access token, the initial session comes back empty although the
    // stored refresh token is fine: stay signed in with the stored user (sign-out or a revoked
    // token emits SIGNED_OUT and clears storage).
    const authUser = authSession?.user ?? (event === 'INITIAL_SESSION' ? getStoredUser() : null)
    if (authUser) {
      const user = toUser(authUser)
      // Token refreshes and tab refocus re-emit the same user; don't re-render the whole app for them.
      if (session.status === 'signedIn' && session.user?.uid === user.uid) {
        clearCallbackParams()
        return
      }
      update({ status: 'signedIn', user, denied: false, error: null })
      clearCallbackParams()
      return
    }
    if (session.status === 'signedOut' && !session.user) {
      // A failed code exchange still leaves the one-time params in the URL.
      clearCallbackParams()
      return
    }
    update({ status: 'signedOut', user: null, denied: false })
    clearCallbackParams()
  })
}

export function subscribeSession(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSession(): Session {
  start()
  return session
}

export function useSession(): Session {
  return useSyncExternalStore(subscribeSession, getSession)
}

/** Called by the sync store when the API rejects this account. */
export function reportAccessDenied() {
  if (session.status === 'signedIn' && !session.denied) update({ denied: true })
}

const errorField = (e: unknown, field: 'name' | 'code' | 'message'): string | undefined =>
  typeof e === 'object' && e !== null && field in e ? String((e as Record<string, unknown>)[field]) : undefined

function friendlyError(e: unknown): string {
  const name = errorField(e, 'name')
  const code = errorField(e, 'code')
  const message = errorField(e, 'message') ?? ''
  if (name === 'AuthRetryableFetchError' || /failed to fetch|network|load failed/i.test(message)) {
    return "Can't reach the sign-in service. Connect to the internet and try again."
  }
  if (code === 'invalid_redirect_url' || /redirect/i.test(message)) {
    return `Sign-in isn't set up for ${location.hostname}. Open the app from its usual address.`
  }
  if (code === 'over_request_rate_limit' || /rate limit|too many/i.test(message)) {
    return 'Too many attempts. Wait a minute and try again.'
  }
  return `Sign-in failed${code ? ` (${code})` : ''}. Try again.`
}

/** Full-page redirect (no popups): iOS home-screen apps can't complete popups, and PKCE returns to our origin. */
export async function signInWithGoogle(): Promise<void> {
  update({ busy: true, error: null })
  try {
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${location.origin}/`,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) update({ error: friendlyError(error) })
  } catch (e) {
    update({ error: friendlyError(e) })
  } finally {
    update({ busy: false })
  }
}

/** Sign out this device only, then drop its copy of the synced data. */
export async function signOutUser(): Promise<void> {
  try {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' })
    if (error) throw error
  } finally {
    await clearSyncCache()
  }
}
