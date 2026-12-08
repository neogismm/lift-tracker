import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { Button, Card, EmptyState, Page, PageHeader, SegmentedControl, Sheet, Spinner } from '../components/ui'
import { refreshSocial, socialEnabled, useSocial } from '../data/social'
import { profileName, suggestUsername } from '../domain/social'
import { Avatar } from '../features/friends/Avatar'
import { FriendsDiscover } from '../features/friends/FriendsDiscover'
import { FriendsFeed } from '../features/friends/FriendsFeed'
import { FriendsLists } from '../features/friends/FriendsLists'
import { FriendsProfileForm } from '../features/friends/FriendsProfileForm'
import { paths } from '../paths'

type Tab = 'feed' | 'friends' | 'discover'

const isTab = (value: string | null): value is Tab => value === 'feed' || value === 'friends' || value === 'discover'

export default function Friends() {
  const social = useSocial()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState(false)

  const rawTab = params.get('tab')
  const tab: Tab = isTab(rawTab) ? rawTab : 'feed'

  function setTab(next: Tab) {
    const p = new URLSearchParams(params)
    p.set('tab', next)
    setParams(p, { replace: true })
  }

  if (!socialEnabled) {
    return (
      <>
        <PageHeader title="Friends" />
        <Page>
          <EmptyState title="Friends need an account">
            <p>Friends and their workouts live in your account, so they need a connection and a sign-in.</p>
            <Link to={paths.settings()} className="mt-2 inline-block font-medium text-accent underline-offset-2 active:underline">
              Open Settings
            </Link>
          </EmptyState>
        </Page>
      </>
    )
  }

  if (social.status === 'idle' || social.status === 'loading') {
    return (
      <>
        <PageHeader title="Friends" />
        <Page>
          <Spinner />
        </Page>
      </>
    )
  }

  if (social.status === 'error') {
    return (
      <>
        <PageHeader title="Friends" />
        <Page>
          <Card className="space-y-3 text-sm">
            <p role="alert" className="text-danger">
              {social.error?.message ?? 'Something went wrong. Try again.'}
            </p>
            <Button className="w-full" onClick={() => void refreshSocial()}>
              Try again
            </Button>
          </Card>
        </Page>
      </>
    )
  }

  if (!social.profile) {
    return (
      <>
        <PageHeader title="Friends" />
        <Page>
          <Card className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold">Create your profile</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Pick a username so friends can find you. Friends you accept can see your finished workouts and progress — not your
                notes, bodyweight or routines.
              </p>
            </div>
            <FriendsProfileForm
              initialUsername={suggestUsername(user?.displayName ?? null, user?.email ?? null)}
              initialDisplayName={user?.displayName ?? ''}
            />
          </Card>
        </Page>
      </>
    )
  }

  const profile = social.profile
  const incoming = social.connections.filter((c) => c.relation === 'incoming').length

  return (
    <>
      <PageHeader
        title="Friends"
        actions={
          <Button size="sm" variant="ghost" aria-label="Edit profile" onClick={() => setEditing(true)}>
            Edit
          </Button>
        }
      />
      <Page className="space-y-4">
        {social.error && (
          <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
            <span className="min-w-0 flex-1">{social.error.message}</span>
            <Button size="sm" variant="ghost" onClick={() => void refreshSocial()}>
              Retry
            </Button>
          </div>
        )}

        <SegmentedControl
          label="Friends sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'feed', label: 'Feed' },
            { value: 'friends', label: incoming > 0 ? `Friends · ${incoming}` : 'Friends' },
            { value: 'discover', label: 'Discover' },
          ]}
        />

        {tab === 'feed' && <FriendsFeed onDiscover={() => setTab('discover')} />}
        {tab === 'friends' && <FriendsLists connections={social.connections} onDiscover={() => setTab('discover')} />}
        {tab === 'discover' && <FriendsDiscover />}
      </Page>

      <Sheet open={editing} onClose={() => setEditing(false)} title="Edit profile">
        <div className="space-y-5 p-4">
          <div className="flex items-center gap-3">
            <Avatar profile={profile} />
            <div className="min-w-0 text-sm">
              <div className="truncate font-medium">{profileName(profile)}</div>
              <div className="truncate text-muted">@{profile.username}</div>
            </div>
          </div>
          <FriendsProfileForm profile={profile} onSaved={() => setEditing(false)} />
        </div>
      </Sheet>
    </>
  )
}
