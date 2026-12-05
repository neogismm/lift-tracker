// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

type AuthCallback = (event: string, session: unknown) => void

const h = vi.hoisted(() => {
  const state: { callback: AuthCallback | null } = { callback: null }
  const signInWithOAuth = vi.fn()
  const signOut = vi.fn()
  const clearSyncCache = vi.fn()
  const onAuthStateChange = vi.fn((callback: AuthCallback) => {
    state.callback = callback
    return { data: { subscription: { unsubscribe: vi.fn() } } }
  })
  const storedUser = vi.fn((): unknown => null)
  return { state, signInWithOAuth, signOut, clearSyncCache, onAuthStateChange, storedUser }
})

vi.mock('../supabase', () => ({
  getStoredUser: () => h.storedUser(),
  getSupabase: () => ({
    auth: {
      onAuthStateChange: h.onAuthStateChange,
      signInWithOAuth: h.signInWithOAuth,
      signOut: h.signOut,
    },
  }),
}))
vi.mock('../data/supabaseStore', () => ({ clearSyncCache: h.clearSyncCache }))

const supabaseUser = (overrides: Record<string, unknown> = {}) => ({
  id: 'user-1',
  email: 'ada@example.com',
  user_metadata: { full_name: 'Ada Lovelace', avatar_url: 'https://example.com/ada.png' },
  ...overrides,
})
const authSession = (overrides: Record<string, unknown> = {}) => ({ user: supabaseUser(overrides) })

const emit = (event: string, value: unknown) => h.state.callback?.(event, value)

async function loadSession() {
  return await import('./session')
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  h.state.callback = null
  h.storedUser.mockReturnValue(null)
  history.replaceState(null, '', '/')
})

describe('session', () => {
  it('stays signed in offline when the token expired but a session is stored', async () => {
    h.storedUser.mockReturnValue(supabaseUser())
    const s = await loadSession()
    s.getSession()
    emit('INITIAL_SESSION', null)
    expect(s.getSession()).toMatchObject({ status: 'signedIn', user: { uid: 'user-1' } })

    // Back online the refresh succeeds for the same user: nothing changes.
    const before = s.getSession()
    emit('TOKEN_REFRESHED', authSession())
    expect(s.getSession()).toBe(before)

    // A revoked token or sign-out still signs out.
    h.storedUser.mockReturnValue(null)
    emit('SIGNED_OUT', null)
    expect(s.getSession()).toMatchObject({ status: 'signedOut', user: null })
  })

  it('starts loading, then becomes signed out or signed in', async () => {
    const s = await loadSession()
    expect(s.getSession().status).toBe('loading')

    emit('INITIAL_SESSION', null)
    expect(s.getSession()).toMatchObject({ status: 'signedOut', user: null, denied: false })

    emit('INITIAL_SESSION', authSession())
    expect(s.getSession().status).toBe('signedIn')
    expect(s.getSession().user).toEqual({
      uid: 'user-1',
      email: 'ada@example.com',
      displayName: 'Ada Lovelace',
      photoURL: 'https://example.com/ada.png',
    })
  })

  it('falls back to the other Google metadata fields', async () => {
    const s = await loadSession()
    s.getSession()
    emit('SIGNED_IN', {
      user: { id: 'user-2', email: 'grace@example.com', user_metadata: { name: 'Grace Hopper', picture: 'https://example.com/grace.png' } },
    })
    expect(s.getSession().user).toMatchObject({
      displayName: 'Grace Hopper',
      photoURL: 'https://example.com/grace.png',
    })
  })

  it('emits no update for a token refresh of the same user', async () => {
    const s = await loadSession()
    s.getSession()
    emit('INITIAL_SESSION', authSession())
    const listener = vi.fn()
    const unsubscribe = s.subscribeSession(listener)
    const before = s.getSession()

    emit('TOKEN_REFRESHED', authSession({ user_metadata: { full_name: 'Ada L.' } }))

    expect(s.getSession()).toBe(before)
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('surfaces an OAuth error from the URL and cleans the auth params', async () => {
    history.replaceState(null, '', '/?error=access_denied&error_description=User+denied&state=abc')

    const s = await loadSession()
    const state = s.getSession()

    expect(state.status).toBe('signedOut')
    expect(state.error).toBe('Sign-in was cancelled. Try again.')
    expect(location.search).toBe('')

    // Supabase reports the same failed redirect as a null initial session; the message must survive.
    emit('INITIAL_SESSION', null)
    expect(s.getSession().error).toBe('Sign-in was cancelled. Try again.')
  })

  it('maps an unauthorized redirect from the URL to a host-specific message', async () => {
    history.replaceState(null, '', '/?error=redirect_uri_mismatch')

    const s = await loadSession()
    expect(s.getSession().error).toContain(location.hostname)
    expect(s.getSession().error).toMatch(/usual address/)
    expect(location.search).toBe('')
  })

  it('cleans a successful PKCE callback after the session arrives', async () => {
    history.replaceState(null, '', '/?code=one-time-code&state=abc')

    const s = await loadSession()
    s.getSession()
    // Supabase exchanges the code before emitting the session; our cleanup must not run earlier.
    expect(location.search).toBe('?code=one-time-code&state=abc')

    emit('SIGNED_IN', authSession())
    expect(location.search).toBe('')
    expect(s.getSession().status).toBe('signedIn')
  })

  it('starts a full-page Google redirect and clears the busy flag', async () => {
    h.signInWithOAuth.mockResolvedValue({ data: { provider: 'google' }, error: null })
    const s = await loadSession()
    s.getSession()

    await s.signInWithGoogle()

    expect(h.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${location.origin}/`, queryParams: { prompt: 'select_account' } },
    })
    expect(s.getSession().busy).toBe(false)
    expect(s.getSession().error).toBeNull()
  })

  it('maps network and redirect failures to friendly messages', async () => {
    const s = await loadSession()
    s.getSession()

    h.signInWithOAuth.mockRejectedValueOnce(Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }))
    await s.signInWithGoogle()
    expect(s.getSession().error).toMatch(/connect to the internet/i)

    h.signInWithOAuth.mockResolvedValueOnce({ data: {}, error: { name: 'AuthApiError', code: 'invalid_redirect_url', message: 'Invalid redirect URL' } })
    await s.signInWithGoogle()
    expect(s.getSession().error).toContain(location.hostname)
    expect(s.getSession().error).toMatch(/usual address/)
  })

  it('signs out locally and clears the sync cache', async () => {
    h.signOut.mockResolvedValue({ error: null })
    const s = await loadSession()
    s.getSession()

    await s.signOutUser()

    expect(h.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(h.clearSyncCache).toHaveBeenCalledTimes(1)
  })

  it('clears the sync cache even when revoking the token fails, and still reports the failure', async () => {
    h.signOut.mockResolvedValue({ error: new Error('revoke failed') })
    const s = await loadSession()
    s.getSession()

    await expect(s.signOutUser()).rejects.toThrow('revoke failed')
    expect(h.clearSyncCache).toHaveBeenCalledTimes(1)
  })

  it('marks a signed-in, non-invited account as denied once', async () => {
    const s = await loadSession()
    s.getSession()
    emit('INITIAL_SESSION', authSession())
    const listener = vi.fn()
    const unsubscribe = s.subscribeSession(listener)
    listener.mockClear()

    s.reportAccessDenied()
    expect(s.getSession().denied).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    s.reportAccessDenied()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()

    emit('SIGNED_OUT', null)
    expect(s.getSession()).toMatchObject({ status: 'signedOut', user: null, denied: false })
  })
})
