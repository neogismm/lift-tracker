// CONTRACT (owned by T1). Settings (T8) uses this for the account section / sign out.
import { useMemo, useSyncExternalStore } from 'react'
import { usingFirebase } from '../data'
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
    usingFirebase ? subscribeSession : noSubscribe,
    usingFirebase ? getSession : noSession,
  )
  const user = session?.user ?? null
  return useMemo(() => (usingFirebase ? { enabled: true, user, signOut: signOutUser } : LOCAL), [user])
}
