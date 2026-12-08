// Profile form shared by onboarding and the "Edit profile" sheet.
import { useId, useState, type FormEvent } from 'react'
import { Button, Switch, TextInput } from '../../components/ui'
import { saveProfile } from '../../data/social'
import type { MyProfile } from '../../domain/social'
import { toUsername, usernameError } from '../../domain/social'

export function FriendsProfileForm({
  profile,
  initialUsername = '',
  initialDisplayName = '',
  onSaved,
}: {
  /** Set when editing: prefills the fields and keeps the toggle state. */
  profile?: MyProfile
  initialUsername?: string
  initialDisplayName?: string
  onSaved?: () => void
}) {
  const usernameId = useId()
  const displayNameId = useId()

  const [username, setUsername] = useState(profile?.username ?? initialUsername)
  const [displayName, setDisplayName] = useState(profile?.displayName ?? initialDisplayName)
  const [discoverable, setDiscoverable] = useState(profile?.discoverable ?? true)
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const localError = usernameError(username)
  const shownError = error ?? (touched ? localError : null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setTouched(true)
    if (localError) return
    setSaving(true)
    setError(null)
    try {
      await saveProfile({ username, displayName: displayName.trim(), discoverable })
      onSaved?.()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <div className="space-y-1.5">
        <label htmlFor={usernameId} className="block text-sm font-medium">
          Username
        </label>
        <div className="flex items-center gap-1.5">
          <span aria-hidden className="text-muted">
            @
          </span>
          <TextInput
            id={usernameId}
            value={username}
            onChange={(e) => {
              setUsername(toUsername(e.target.value))
              setError(null)
            }}
            className="min-w-0 flex-1"
            onBlur={() => setTouched(true)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            placeholder="your_name"
            aria-invalid={shownError ? true : undefined}
            aria-describedby={shownError ? `${usernameId}-error` : undefined}
          />
        </div>
        {shownError ? (
          <p id={`${usernameId}-error`} role="alert" className="text-xs text-danger">
            {shownError}
          </p>
        ) : (
          <p className="text-xs text-muted">3–20 letters, numbers or underscores. Friends use this to find you.</p>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor={displayNameId} className="block text-sm font-medium">
          Display name
        </label>
        <TextInput
          id={displayNameId}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          maxLength={50}
          autoComplete="name"
          placeholder={username || 'Your name'}
        />
        <p className="text-xs text-muted">Shown to friends instead of your username.</p>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">Show me in Discover</span>
          <Switch checked={discoverable} onChange={setDiscoverable} label="Show me in Discover" />
        </div>
        <p className="text-xs leading-relaxed text-muted">When off, people can only find you by typing your exact @username.</p>
      </div>

      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={saving}>
        {saving ? 'Saving…' : profile ? 'Save' : 'Create profile'}
      </Button>
    </form>
  )
}
