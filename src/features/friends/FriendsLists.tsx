// Friends tab: incoming requests, current friends and sent requests.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button, Card, EmptyState } from '../../components/ui'
import { acceptRequest, declineRequest, removeConnection } from '../../data/social'
import type { Connection } from '../../domain/social'
import { profileName } from '../../domain/social'
import { paths } from '../../paths'
import { ConfirmSheet } from '../settings/ConfirmSheet'
import { useRowAction } from './FriendsActions'
import { Avatar } from './Avatar'

export function FriendsLists({ connections, onDiscover }: { connections: Connection[]; onDiscover: () => void }) {
  const { pending, error, run } = useRowAction()
  const [declining, setDeclining] = useState<Connection | null>(null)

  const incoming = connections.filter((c) => c.relation === 'incoming')
  const friends = connections.filter((c) => c.relation === 'friends')
  const sent = connections.filter((c) => c.relation === 'outgoing')

  if (connections.length === 0) {
    return (
      <EmptyState title="No friends yet">
        <p>Find people you train with and see their finished workouts.</p>
        <Button className="mt-2" onClick={onDiscover}>
          Find friends
        </Button>
      </EmptyState>
    )
  }

  const rowError = (c: Connection) => (error?.id === c.userId ? error.message : undefined)

  return (
    <div className="space-y-5">
      {incoming.length > 0 && (
        <Section title="Requests" count={incoming.length}>
          {incoming.map((c) => (
            <li key={c.userId}>
              <Link to={paths.friend(c.userId)} className="block transition-colors active:bg-surface-2">
                <PersonLine conn={c} error={rowError(c)}>
                  {null}
                </PersonLine>
              </Link>
              <div className="grid grid-cols-2 gap-2 px-3 pb-3">
                <Button
                  size="sm"
                  variant="primary"
                  aria-label={`Accept request from ${profileName(c)}`}
                  disabled={pending === c.userId}
                  onClick={() => void run(c.userId, () => acceptRequest(c.userId))}
                >
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Decline request from ${profileName(c)}`}
                  disabled={pending === c.userId}
                  onClick={() => setDeclining(c)}
                >
                  Decline
                </Button>
              </div>
            </li>
          ))}
        </Section>
      )}

      {friends.length > 0 && (
        <Section title="Friends" count={friends.length}>
          {friends.map((c) => (
            <li key={c.userId}>
              <Link to={paths.friend(c.userId)} className="block transition-colors active:bg-surface-2">
                <PersonLine conn={c}>
                  <svg
                    aria-hidden
                    className="text-muted"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                </PersonLine>
              </Link>
            </li>
          ))}
        </Section>
      )}

      {sent.length > 0 && (
        <Section title="Sent" count={sent.length}>
          {sent.map((c) => (
            <li key={c.userId}>
              <PersonLine conn={c} error={rowError(c)}>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Cancel request to ${profileName(c)}`}
                  disabled={pending === c.userId}
                  onClick={() => void run(c.userId, () => removeConnection(c.userId))}
                >
                  Cancel
                </Button>
              </PersonLine>
            </li>
          ))}
        </Section>
      )}

      {friends.length === 0 && (
        <Card className="flex flex-col items-center gap-2 px-4 py-6 text-center">
          <p className="text-sm text-muted">No friends yet. Accept a request or find someone new.</p>
          <Button size="sm" onClick={onDiscover}>
            Find friends
          </Button>
        </Card>
      )}

      <ConfirmSheet
        open={declining != null}
        title={declining ? `Decline ${profileName(declining)}'s request?` : ''}
        confirmLabel="Decline"
        danger
        onConfirm={() => declining && void run(declining.userId, () => declineRequest(declining.userId))}
        onClose={() => setDeclining(null)}
      >
        <p>They won't be notified, and they can ask again.</p>
      </ConfirmSheet>
    </div>
  )
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="flex items-baseline justify-between px-1">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-muted">{count}</span>
      </h2>
      <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-surface">{children}</ul>
    </section>
  )
}

function PersonLine({ conn, error, children }: { conn: Connection; error?: string; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3 px-3 py-2.5">
      <Avatar profile={conn} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{profileName(conn)}</div>
        <div className="truncate text-xs text-muted">@{conn.username}</div>
        {error && <div className="text-xs text-danger">{error}</div>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-1.5">{children}</div>}
    </div>
  )
}
