// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from './session'

const h = vi.hoisted(() => {
  const state: { session: Session } = {
    session: { status: 'loading', user: null, denied: false, busy: false, error: null },
  }
  return { state, signInWithGoogle: vi.fn(), signOutUser: vi.fn() }
})

vi.mock('../data', () => ({ usingCloud: true }))
vi.mock('./session', () => ({
  useSession: () => h.state.session,
  signInWithGoogle: h.signInWithGoogle,
  signOutUser: h.signOutUser,
}))

import { AuthGate } from './AuthGate'

const user = { uid: 'user-1', email: 'ada@example.com', displayName: 'Ada Lovelace', photoURL: null }

beforeEach(() => {
  h.state.session = { status: 'loading', user: null, denied: false, busy: false, error: null }
  h.signInWithGoogle.mockReset()
  h.signOutUser.mockReset()
})
afterEach(cleanup)

describe('AuthGate', () => {
  it('shows a spinner while the session loads', () => {
    render(<AuthGate>app</AuthGate>)
    expect(screen.getByRole('status')).toBeTruthy()
    expect(screen.queryByText('app')).toBeNull()
  })

  it('offers Google sign-in and shows errors', () => {
    h.state.session = { status: 'signedOut', user: null, denied: false, busy: false, error: "Can't reach the sign-in service." }
    render(<AuthGate>app</AuthGate>)

    expect(screen.queryByText('app')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain("Can't reach")
    fireEvent.click(screen.getByRole('button', { name: /sign in with google/i }))
    expect(h.signInWithGoogle).toHaveBeenCalledTimes(1)
  })

  it('shows the dev password form in dev builds', () => {
    h.state.session = { status: 'signedOut', user: null, denied: false, busy: false, error: null }
    render(<AuthGate>app</AuthGate>)
    expect(screen.getByText('Dev sign-in')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeTruthy()
  })

  it('explains a rejected session and offers sign out', () => {
    h.state.session = { status: 'signedIn', user, denied: true, busy: false, error: null }
    render(<AuthGate>app</AuthGate>)

    expect(screen.getByText(/ada@example\.com/).textContent).toContain('Sign in again as')
    fireEvent.click(screen.getByRole('button', { name: /Sign in again/ }))
    expect(h.signInWithGoogle).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(h.signOutUser).toHaveBeenCalledTimes(1)
  })

  it('renders the app when signed in', () => {
    h.state.session = { status: 'signedIn', user, denied: false, busy: false, error: null }
    render(<AuthGate>app</AuthGate>)
    expect(screen.getByText('app')).toBeTruthy()
  })
})
