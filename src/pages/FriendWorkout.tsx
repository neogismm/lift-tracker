import { Link, useParams } from 'react-router'
import { Button, EmptyState, Page, PageHeader, Spinner } from '../components/ui'
import { useSettings } from '../data/hooks'
import { useFriend } from '../data/social'
import { profileName } from '../domain/social'
import type { Exercise } from '../domain/types'
import { FriendWorkoutDetail } from '../features/friends/FriendWorkoutDetail'
import { paths } from '../paths'

/** Read-only friend workout: what they did, in the viewer's units. */
export default function FriendWorkout() {
  const { userId, workoutId } = useParams()
  const friend = useFriend(userId)
  const { unit } = useSettings()

  const view = friend.data
  const person = view?.person ?? null
  const workouts = view?.data?.workouts ?? []
  const workout = workouts.find((w) => w.id === workoutId)

  if (friend.loading && !view) {
    return (
      <>
        <PageHeader title="Workout" back />
        <Page>
          <Spinner />
        </Page>
      </>
    )
  }

  if (friend.error && !view) {
    return (
      <>
        <PageHeader title="Workout" back />
        <Page>
          <EmptyState title="Couldn't load this workout">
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
        <PageHeader title="Workout" back />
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

  if (!workout) {
    return (
      <>
        <PageHeader title="Workout" back />
        <Page>
          <EmptyState title="Workout not found">
            It may have been deleted, or you're no longer friends.{' '}
            <Link to={paths.friend(person.userId)} className="text-accent underline-offset-2 active:underline">
              Back to {profileName(person)}
            </Link>
            .
          </EmptyState>
        </Page>
      </>
    )
  }

  return (
    <>
      <PageHeader title={workout.name || 'Workout'} back />
      <Page>
        <FriendWorkoutDetail
          userId={person.userId}
          person={person}
          workout={workout}
          workouts={workouts}
          exercisesById={view?.exercisesById ?? new Map<string, Exercise>()}
          unit={unit}
        />
      </Page>
    </>
  )
}
