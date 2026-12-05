// CONTRACT (owned by T1). Settings (T8) uses this for the account section / sign out.
export interface AuthState {
  /** False when running on the local store (no Firebase). */
  enabled: boolean
  user: { uid: string; email: string | null; displayName: string | null; photoURL: string | null } | null
  signOut: () => Promise<void>
}

export function useAuth(): AuthState {
  return { enabled: false, user: null, signOut: async () => {} }
}
