// When Supabase is in use, show a Google sign-in screen until signed in.
import type { ReactNode } from 'react'
import { Button, Spinner } from '../components/ui'
import { usingCloud } from '../data'
import { DevPasswordSignIn } from './DevPasswordSignIn'
import { signInWithGoogle, signOutUser, useSession } from './session'

export function AuthGate({ children }: { children: ReactNode }) {
  if (!usingCloud) return <>{children}</>
  return <CloudGate>{children}</CloudGate>
}

function CloudGate({ children }: { children: ReactNode }) {
  const session = useSession()
  if (session.status === 'loading') {
    return (
      <Screen>
        <Spinner />
      </Screen>
    )
  }
  if (session.status === 'signedOut') {
    return (
      <Screen>
        <img src="/icon.svg" alt="" className="h-16 w-16" />
        <h1 className="mt-4 text-2xl font-semibold">Lift Tracker</h1>
        <p className="mt-2 max-w-xs text-sm text-muted">Sign in to sync your workouts across devices. After that it works offline too.</p>
        <Button variant="primary" size="lg" className="mt-8 w-full max-w-xs" disabled={session.busy} onClick={() => void signInWithGoogle()}>
          <GoogleIcon />
          {session.busy ? 'Signing in…' : 'Sign in with Google'}
        </Button>
        {session.error && (
          <p role="alert" className="mt-4 max-w-xs text-sm text-danger">
            {session.error}
          </p>
        )}
        {import.meta.env.DEV && <DevPasswordSignIn />}
      </Screen>
    )
  }
  if (session.denied) {
    return (
      <Screen>
        <h1 className="text-xl font-semibold">Your session has expired</h1>
        <p className="mt-2 max-w-xs text-sm text-muted">
          Sign in again as {session.user?.email ?? 'before'} to keep syncing. Changes you made on this device are kept and sync once
          you’re back.
        </p>
        <Button variant="primary" size="lg" className="mt-8 w-full max-w-xs" disabled={session.busy} onClick={() => void signInWithGoogle()}>
          <GoogleIcon />
          {session.busy ? 'Signing in…' : 'Sign in again'}
        </Button>
        <Button size="lg" className="mt-3 w-full max-w-xs" onClick={() => void signOutUser()}>
          Sign out
        </Button>
        <p className="mt-3 max-w-xs text-xs text-muted">Signing out removes this device’s copy, including changes that haven’t synced.</p>
      </Screen>
    )
  }
  return <>{children}</>
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <main className="pt-safe pb-safe flex min-h-dvh flex-col items-center justify-center bg-bg px-6 text-center">
      <div className="flex w-full animate-rise flex-col items-center">{children}</div>
    </main>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
