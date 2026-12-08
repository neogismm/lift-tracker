// Friends feed: each friend's finished workouts, newest first.
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, EmptyState, Skeleton } from '../../components/ui'
import { useSettings } from '../../data/hooks'
import { useFeed } from '../../data/social'
import { workoutSummary } from '../../domain/analytics'
import type { FeedItem } from '../../domain/social'
import { profileName } from '../../domain/social'
import type { Exercise, Unit } from '../../domain/types'
import { paths } from '../../paths'
import { formatElapsed, formatVolume } from '../history/format'
import { Avatar } from './Avatar'

const DAY = 86_400_000
const MAX_EXERCISES = 4

function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** "Today 7:40 PM", "Yesterday", "Mon 3 Dec" (older). */
function formatWhen(ms: number, now: number): string {
  const days = Math.round((startOfDay(now) - startOfDay(ms)) / DAY)
  if (days === 0) return `Today ${new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
  if (days === 1) return 'Yesterday'
  return new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

const setsLabel = (n: number) => `${n} set${n === 1 ? '' : 's'}`

export function FriendsFeed({ onDiscover }: { onDiscover: () => void }) {
  const feed = useFeed()
  const { unit } = useSettings()
  // Relative dates only need a stable reference point for this visit.
  const [now] = useState(Date.now)

  if (feed.loading && feed.items.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true">
        <span className="sr-only">Loading feed…</span>
        <Skeleton className="h-36" rounded="xl" />
        <Skeleton className="h-36" rounded="xl" />
      </div>
    )
  }

  if (feed.error && feed.items.length === 0) {
    return (
      <Card className="space-y-3 text-sm">
        <p role="alert" className="text-danger">
          {feed.error.message}
        </p>
        <Button className="w-full" onClick={feed.reload}>
          Try again
        </Button>
      </Card>
    )
  }

  if (feed.items.length === 0) {
    return (
      <EmptyState title="No workouts from friends yet">
        <p>When your friends finish a workout, it shows up here.</p>
        <Button className="mt-2" onClick={onDiscover}>
          Find friends
        </Button>
      </EmptyState>
    )
  }

  return (
    <div className="space-y-3">
      {feed.error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {feed.error.message}
        </p>
      )}

      <ul className="space-y-3">
        {feed.items.map((item) => (
          <li key={`${item.profile.userId}:${item.workout.id}`}>
            <FeedCard item={item} unit={unit} exercisesById={feed.exercisesFor(item.profile.userId)} now={now} />
          </li>
        ))}
      </ul>

      {feed.hasMore && (
        <Button className="w-full" onClick={feed.loadMore} disabled={feed.loading}>
          {feed.loading ? 'Loading…' : 'Load more'}
        </Button>
      )}
      <div className="flex justify-center">
        <Button variant="ghost" size="sm" onClick={feed.reload} disabled={feed.loading}>
          Refresh
        </Button>
      </div>
    </div>
  )
}

function FeedCard({
  item,
  unit,
  exercisesById,
  now,
}: {
  item: FeedItem
  unit: Unit
  exercisesById: Map<string, Exercise>
  now: number
}) {
  const { profile, workout } = item
  const name = profileName(profile)
  const summary = workoutSummary(workout, exercisesById)
  const meta = [
    summary.durationMs != null ? formatElapsed(summary.durationMs) : undefined,
    setsLabel(summary.sets),
    summary.volumeKg > 0 ? formatVolume(summary.volumeKg, unit) : undefined,
  ].filter(Boolean)

  const exercises = workout.exercises
    .map((entry) => ({
      id: entry.id,
      name: exercisesById.get(entry.exerciseId)?.name ?? 'Exercise',
      sets: entry.sets.filter((s) => s.done && s.type !== 'warmup').length,
    }))
    .filter((e) => e.sets > 0)
  const shown = exercises.slice(0, MAX_EXERCISES)
  const more = exercises.length - shown.length

  return (
    <Card className="relative overflow-hidden p-0 transition-colors active:bg-surface-2">
      {/* The whole card opens the workout; the name link stays on top of the overlay. */}
      <Link
        to={paths.friendWorkout(profile.userId, workout.id)}
        aria-label={`${workout.name || 'Workout'} by ${name}`}
        className="absolute inset-0 z-0 rounded-xl"
      />
      <div className="pointer-events-none relative z-10 flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <Avatar profile={profile} size="sm" />
          <div className="min-w-0 flex-1">
            <Link
              to={paths.friend(profile.userId)}
              className="pointer-events-auto block w-fit max-w-full truncate text-sm font-medium"
            >
              {name}
            </Link>
            <div className="truncate text-xs text-muted">{formatWhen(workout.startedAt, now)}</div>
          </div>
          <svg
            aria-hidden
            className="shrink-0 text-muted"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M9 18l6-6-6-6" />
          </svg>
        </div>

        <div>
          <div className="truncate font-semibold">{workout.name || 'Workout'}</div>
          <div className="truncate text-xs text-muted">{meta.join(' · ')}</div>
        </div>

        {shown.length > 0 && (
          <ul className="space-y-0.5 text-xs text-muted">
            {shown.map((e) => (
              <li key={e.id} className="truncate">
                {e.name} · {setsLabel(e.sets)}
              </li>
            ))}
            {more > 0 && <li className="truncate">+{more} more</li>}
          </ul>
        )}
      </div>
    </Card>
  )
}
