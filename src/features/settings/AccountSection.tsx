import { useState } from 'react'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/ui'
import { ConfirmSheet } from './ConfirmSheet'
import { Section } from './fields'

export function AccountSection() {
  const auth = useAuth()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!auth.enabled) {
    return (
      <Section title="Account">
        <div className="text-sm">
          <div className="font-medium">Local mode</div>
          <div className="text-muted">Data is stored on this device only. Export a backup now and then.</div>
        </div>
      </Section>
    )
  }

  const user = auth.user
  return (
    <Section title="Account">
      {user ? (
        <>
          <div className="flex items-center gap-3">
            {user.photoURL ? (
              <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-full bg-surface-2" />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-semibold text-muted">
                {(user.displayName ?? user.email ?? '?').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 text-sm">
              {user.displayName && <div className="truncate font-medium">{user.displayName}</div>}
              <div className="truncate text-muted">{user.email ?? 'Signed in'}</div>
            </div>
          </div>
          <Button className="w-full" onClick={() => setConfirm(true)}>
            Sign out
          </Button>
          {error && <p className="text-sm text-danger">{error}</p>}
        </>
      ) : (
        <div className="text-sm text-muted">Not signed in.</div>
      )}
      <ConfirmSheet
        open={confirm}
        title="Sign out?"
        confirmLabel="Sign out"
        danger
        onConfirm={() => {
          setError(null)
          auth.signOut().catch((e: unknown) => setError(`Sign out failed: ${e instanceof Error ? e.message : String(e)}`))
        }}
        onClose={() => setConfirm(false)}
      >
        <p>This signs out this device only. Your data stays in your account. Changes made while offline that haven't synced yet may be lost.</p>
      </ConfirmSheet>
    </Section>
  )
}
