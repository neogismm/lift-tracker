// DEV ONLY: the shared local Supabase stack has no Google provider, so this form exercises the
// same session with email + password. AuthGate imports it behind `import.meta.env.DEV`, so it is
// tree-shaken out of production builds.
import { useState, type FormEvent } from 'react'
import { Button, TextInput } from '../components/ui'
import { getSupabase } from '../supabase'

export function DevPasswordSignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(mode: 'signIn' | 'signUp') {
    setBusy(true)
    setError(null)
    try {
      const auth = getSupabase().auth
      const { error } =
        mode === 'signIn' ? await auth.signInWithPassword({ email, password }) : await auth.signUp({ email, password })
      if (error) setError(error.message)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void submit('signIn')
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 w-full max-w-xs space-y-2 border-t border-border pt-6 text-left">
      <div className="text-xs font-semibold tracking-wide text-muted uppercase">Dev sign-in</div>
      <TextInput
        type="email"
        autoComplete="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />
      <TextInput
        type="password"
        autoComplete="current-password"
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      <div className="grid grid-cols-2 gap-2">
        <Button type="submit" disabled={busy}>
          Sign in
        </Button>
        <Button type="button" disabled={busy} onClick={() => void submit('signUp')}>
          Create account
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  )
}
