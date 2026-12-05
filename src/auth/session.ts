// Owned by T1. Firebase Auth session as a tiny external store (used by AuthGate and useAuth).
// Only touched when Firebase is configured; Firebase is initialized on first use.
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth'
import { useSyncExternalStore } from 'react'
import { getFirebase } from '../firebase'

export interface SessionUser {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
}

export interface Session {
  status: 'loading' | 'signedOut' | 'signedIn'
  user: SessionUser | null
  /** Signed in, but Firestore rejected the account (security rules only allow the owner). */
  denied: boolean
  /** A sign-in popup/redirect is in progress. */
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

const toUser = (u: User): SessionUser => ({ uid: u.uid, email: u.email, displayName: u.displayName, photoURL: u.photoURL })

function start() {
  if (started) return
  started = true
  const { auth } = getFirebase()
  onAuthStateChanged(auth, (u) => {
    if (u?.uid === session.user?.uid && session.status !== 'loading') return
    update({ status: u ? 'signedIn' : 'signedOut', user: u ? toUser(u) : null, denied: false })
  })
  // Surfaces errors from a sign-in redirect (iOS home-screen app).
  getRedirectResult(auth).catch((e: unknown) => update({ error: friendlyError(e) }))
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

/** Called by the Firestore store when the rules reject this account. */
export function reportAccessDenied() {
  if (session.status === 'signedIn' && !session.denied) update({ denied: true })
}

const errorCode = (e: unknown) =>
  typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined

function friendlyError(e: unknown): string | null {
  const code = errorCode(e)
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null
    case 'auth/network-request-failed':
      return "Can't reach Google. Connect to the internet to sign in."
    case 'auth/unauthorized-domain':
      return `Sign-in isn't enabled for ${location.hostname}. Open the app from its usual address.`
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a minute and try again.'
    default:
      return `Sign-in failed${code ? ` (${code})` : ''}. Try again.`
  }
}

/** iOS home-screen apps can't complete popups (they open in Safari), so they use a redirect. */
function prefersRedirect(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export async function signInWithGoogle(): Promise<void> {
  const { auth } = getFirebase()
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  update({ busy: true, error: null })
  try {
    if (prefersRedirect()) return await signInWithRedirect(auth, provider)
    try {
      await signInWithPopup(auth, provider)
    } catch (e) {
      const code = errorCode(e)
      if (code !== 'auth/popup-blocked' && code !== 'auth/operation-not-supported-in-this-environment') throw e
      await signInWithRedirect(auth, provider)
    }
  } catch (e) {
    update({ error: friendlyError(e) })
  } finally {
    update({ busy: false })
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(getFirebase().auth)
}
