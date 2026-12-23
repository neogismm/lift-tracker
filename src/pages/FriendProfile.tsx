import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Badge, Button, Card, EmptyState, Page, PageHeader, SegmentedControl, Spinner } from '../components/ui'
import { useSettings } from '../data/hooks'
import { acceptRequest, declineRequest, removeConnection, sendRequest, useFriend } from '../data/social'
import { profileName } from '../domain/social'
import type { Person, Relation } from '../domain/social'
import type { Exercise } from '../domain/types'
import { Avatar } from '../features/friends/Avatar'
import { FriendProfileProgress } from '../features/friends/FriendProfileProgress'
import { FriendProfileStats } from '../features/friends/FriendProfileStats'
import { FriendProfileWorkouts } from '../features/friends/FriendProfileWorkouts'
import { ConfirmSheet } from '../features/settings/ConfirmSheet'
import { useToday } from '../features/today/useNow'
import { paths } from '../paths'

type Tab = 'workouts' | 'progress'

export default function FriendProfile() {
  const { userId } = useParams()
  const friend = useFriend(userId)
  const { unit } = useSettings()
  const [searchParams, setSearchParams] = useSearchParams()
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmUnfriend, setConfirmUnfriend] = useState(false)
  const [confirmDecline, setConfirmDecline] = useState(false)
  const now = useToday()

  const view = friend.data
  const person = view?.person ?? null
  const data = view?.data ?? null
  const exercisesById = view?.exercisesById ?? new Map<string, Exercise>()
  const tab: Tab = searchParams.get('tab') === 'progress' ? 'progress' : 'workouts'

  async function run(label: string, action: () => Promise<unknown>) {
    setBusy(label)
    setActionError(null)
    try {
      await action()
      friend.reload()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(null)
    }
  }

  function setTab(next: Tab) {
    setSearchParams(next === 'workouts' ? {} : { tab: next }, { replace: true, preventScrollReset: true })
  }

  if (friend.loading && !view) {
    return (
      <>
        <PageHeader title="Profile" back />
        <Page>
          <Spinner />
        </Page>
      </>
    )
  }

  if (friend.error && !view) {
    return (
      <>
        <PageHeader title="Profile" back />
        <Page>
          <EmptyState title="Couldn't load this profile" icon={<WarningIcon />}>
            <p>{friend.error.message}</p>
            <Button className="mt-3" onClick={friend.reload}>
              Try again
            </Button>
          </EmptyState>
        </Page>
      </>
    )
  }

  if (!person) {
    return (
      <>
        <PageHeader title="Profile" back />
        <Page>
          <EmptyState title="Profile not found">
            This person may have deleted their account.{' '}
            <Link to={paths.friends()} className="text-accent underline-offset-2 active:underline">
              Back to Friends
            </Link>
            .
          </EmptyState>
        </Page>
      </>
    )
  }

  return (
    <>
      <PageHeader title={profileName(person)} back />
      <Page className="space-y-5">
        <Card className="p-4">
          <div className="flex items-center gap-4">
            <Avatar profile={person} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-lg font-semibold">{profileName(person)}</div>
              <div className="truncate text-sm text-muted">@{person.username}</div>
            </div>
          </div>

          <div className="mt-4">
            <RelationActions
              person={person}
              busy={busy}
              onAdd={() => run('add', () => sendRequest(person.userId))}
              onCancel={() => run('cancel', () => removeConnection(person.userId))}
              onAccept={() => run('accept', () => acceptRequest(person.userId))}
              onDecline={() => setConfirmDecline(true)}
              onUnfriend={() => setConfirmUnfriend(true)}
            />
          </div>

          {actionError && <p className="mt-3 text-sm text-danger">{actionError}</p>}
        </Card>

        {person.relation === 'friends' && data ? (
          <>
            <FriendProfileStats workouts={data.workouts} now={now} />
            <SegmentedControl
              label="Profile tab"
              options={[
                { value: 'workouts', label: 'Workouts' },
                { value: 'progress', label: 'Progress' },
              ]}
              value={tab}
              onChange={setTab}
            />
            {tab === 'workouts' ? (
              <FriendProfileWorkouts
                userId={person.userId}
                workouts={data.workouts}
                exercisesById={exercisesById}
                unit={unit}
              />
            ) : (
              <FriendProfileProgress
                workouts={data.workouts}
                exercisesById={exercisesById}
                unit={unit}
                now={now}
              />
            )}
          </>
        ) : (
          <EmptyState title="Workouts are visible to friends" icon={<LockIcon />}>
            {notFriendsText(person.relation)}
          </EmptyState>
        )}
      </Page>

      <ConfirmSheet
        open={confirmUnfriend}
        title={`Unfriend ${profileName(person)}?`}
        confirmLabel="Unfriend"
        danger
        onConfirm={() => void run('unfriend', () => removeConnection(person.userId))}
        onClose={() => setConfirmUnfriend(false)}
      >
        <p>You'll stop seeing each other's workouts. They won't be notified.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirmDecline}
        title={`Decline ${profileName(person)}'s request?`}
        confirmLabel="Decline"
        danger
        onConfirm={() => void run('decline', () => declineRequest(person.userId))}
        onClose={() => setConfirmDecline(false)}
      >
        <p>They won't be notified, and they can ask again.</p>
      </ConfirmSheet>
    </>
  )
}

function RelationActions({
  person,
  busy,
  onAdd,
  onCancel,
  onAccept,
  onDecline,
  onUnfriend,
}: {
  person: Person
  busy: string | null
  onAdd: () => void
  onCancel: () => void
  onAccept: () => void
  onDecline: () => void
  onUnfriend: () => void
}) {
  const disabled = busy != null
  switch (person.relation) {
    case 'none':
      return (
        <Button variant="primary" className="w-full" disabled={disabled} onClick={onAdd}>
          Add friend
        </Button>
      )
    case 'outgoing':
      return (
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted">Request sent</span>
          <Button size="sm" disabled={disabled} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      )
    case 'incoming':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" disabled={disabled} onClick={onDecline}>
            Decline
          </Button>
          <Button size="lg" variant="primary" disabled={disabled} onClick={onAccept}>
            Accept
          </Button>
        </div>
      )
    case 'friends':
      return (
        <div className="flex items-center justify-between gap-2">
          <Badge tone="accent">Friends ✓</Badge>
          <Button size="sm" variant="ghost" disabled={disabled} onClick={onUnfriend}>
            Unfriend
          </Button>
        </div>
      )
    case 'self':
      return <Badge tone="neutral">This is you</Badge>
  }
}

function notFriendsText(relation: Relation): string {
  switch (relation) {
    case 'outgoing':
      return "Your friend request is pending. You'll see their workouts once they accept."
    case 'incoming':
      return "They've sent you a friend request. Accept it to see their workouts."
    case 'self':
      return 'This is your own profile. Workouts are visible to friends.'
    default:
      return 'Send a friend request to see their workouts.'
  }
}

function WarningIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0110 0v4" />
    </svg>
  )
}
