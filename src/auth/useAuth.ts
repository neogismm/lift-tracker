// Current auth state for the Settings account section / sign out.
import { useMemo, useSyncExternalStore } from 'react'
import { usingCloud } from '../data'
import { getSession, signOutUser, subscribeSession, type Session } from './session'

export interface AuthState {
  /** False when running on the local store (no Firebase). */
  enabled: boolean
  user: { uid: string; email: string | null; displayName: string | null; photoURL: string | null } | null
  signOut: () => Promise<void>
}

const LOCAL: AuthState = { enabled: false, user: null, signOut: async () => {} }
const noSubscribe = () => () => {}
const noSession = (): Session | null => null

export function useAuth(): AuthState {
  const session = useSyncExternalStore<Session | null>(
    usingCloud ? subscribeSession : noSubscribe,
    usingCloud ? getSession : noSession,
  )
  const user = session?.user ?? null
  return useMemo(() => (usingCloud ? { enabled: true, user, signOut: signOutUser } : LOCAL), [user])
}
