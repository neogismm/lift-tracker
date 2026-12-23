// Discover tab: search everyone with a profile, or browse the discoverable people.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, Spinner, TextInput } from '../../components/ui'
import { acceptRequest, removeConnection, sendRequest, usePeopleSearch } from '../../data/social'
import type { Person, Relation } from '../../domain/social'
import { profileName } from '../../domain/social'
import { paths } from '../../paths'
import { useRowAction } from './FriendsActions'
import { Avatar } from './Avatar'

export function FriendsDiscover() {
  const [query, setQuery] = useState('')
  const results = usePeopleSearch(query)
  const { pending, error, run } = useRowAction()

  const people = results.data ?? []
  const searching = results.loading && results.data === undefined

  function act(person: Person) {
    const action = ACTION[person.relation]
    if (!action) return
    void run(person.userId, async () => {
      await action(person.userId)
      results.reload()
    })
  }

  return (
    <div className="space-y-3">
      <TextInput
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search by name or @username"
        placeholder="Search by name or @username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
      />

      {searching ? (
        <Spinner />
      ) : results.error ? (
        <Card className="space-y-3 text-sm">
          <p role="alert" className="text-danger">
            {results.error.message}
          </p>
          <Button className="w-full" onClick={results.reload}>
            Try again
          </Button>
        </Card>
      ) : people.length === 0 ? (
        query.trim() ? (
          <EmptyState title="No one found">
            <p>Check the spelling, or try their exact @username.</p>
          </EmptyState>
        ) : (
          <EmptyState title="No one to discover yet">
            <p>When other people join Lift Tracker and share their profile, they show up here.</p>
          </EmptyState>
        )
      ) : (
        <>
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-sm font-semibold">{query.trim() ? 'Results' : 'People on Lift Tracker'}</h2>
            <span className="text-xs text-muted">{people.length}</span>
          </div>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-surface">
            {people.map((person) => (
              <li key={person.userId}>
                <div className="flex min-w-0 items-center gap-3 px-3 py-2.5">
                  <Avatar profile={person} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{profileName(person)}</div>
                    <div className="truncate text-xs text-muted">@{person.username}</div>
                    {error?.id === person.userId && <div className="text-xs text-danger">{error.message}</div>}
                  </div>
                  <div className="shrink-0">
                    <RelationAction person={person} pending={pending === person.userId} onAct={() => act(person)} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

const ACTION: Partial<Record<Relation, (userId: string) => Promise<unknown>>> = {
  none: sendRequest,
  incoming: acceptRequest,
  outgoing: removeConnection,
}

function RelationAction({ person, pending, onAct }: { person: Person; pending: boolean; onAct: () => void }): ReactNode {
  const name = profileName(person)
  switch (person.relation) {
    case 'friends':
      return (
        <Link
          to={paths.friend(person.userId)}
          aria-label={`View ${name}'s profile`}
          className="btn-secondary inline-flex h-11 shrink-0 items-center justify-center rounded-lg px-3 text-[0.8125rem] font-medium"
        >
          Friends
        </Link>
      )
    case 'outgoing':
      return (
        <Button
          size="sm"
          aria-label={`Cancel request to ${name}`}
          disabled={pending}
          onClick={onAct}
        >
          Requested
        </Button>
      )
    case 'incoming':
      return (
        <Button size="sm" variant="primary" aria-label={`Accept request from ${name}`} disabled={pending} onClick={onAct}>
          Accept
        </Button>
      )
    case 'none':
      return (
        <Button size="sm" variant="primary" aria-label={`Add ${name}`} disabled={pending} onClick={onAct}>
          Add
        </Button>
      )
    case 'self':
      return <Badge>You</Badge>
  }
}
