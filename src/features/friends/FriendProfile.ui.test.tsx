// @vitest-environment jsdom
// Friend profile + friend workout screens against a mocked friends API, plus the progress cards'
// no-link mode. Friends data is online-only (src/data/social.ts), so `useFriend` is mocked here.
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { store } from '../../data'
import type { AsyncResult, FriendView } from '../../data/social'
import { sendRequest, useFriend } from '../../data/social'
import { defaultSettings } from '../../domain/defaults'
import type { Relation, Person } from '../../domain/social'
import type { Exercise, Workout } from '../../domain/types'
import type { TopLift } from '../../domain/analytics'
import FriendProfile from '../../pages/FriendProfile'
import FriendWorkout from '../../pages/FriendWorkout'
import { RecentPRsCard } from '../progress/RecentPRsCard'
import { TopLiftsCard } from '../progress/TopLiftsCard'

vi.mock('../../data/social', () => ({
  useFriend: vi.fn(),
  sendRequest: vi.fn(() => Promise.resolve('outgoing')),
  acceptRequest: vi.fn(() => Promise.resolve('friends')),
  declineRequest: vi.fn(() => Promise.resolve('none')),
  removeConnection: vi.fn(() => Promise.resolve()),
}))

// Recharts needs layout measurements jsdom doesn't provide; the sparkline is stubbed.
vi.mock('recharts', () => ({
  Line: () => null,
  LineChart: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  YAxis: () => null,
}))

const DAY = 86_400_000
/** Dec 3 2026, 10:30 local. */
const START = new Date(2026, 11, 3, 10, 30).getTime()

const BENCH: Exercise = {
  id: 'lib:Bench',
  name: 'Bench Press',
  kind: 'weight_reps',
  equipment: 'barbell',
  primaryMuscles: ['chest'],
  secondaryMuscles: [],
  perHand: false,
  isCustom: false,
}

const exercisesById = new Map([[BENCH.id, BENCH]])

const WORKOUT: Workout = {
  id: 'w1',
  name: 'Push',
  startedAt: START,
  endedAt: START + 3_600_000,
  updatedAt: START,
  exercises: [
    {
      id: 'e1',
      exerciseId: BENCH.id,
      sets: [
        { id: 's1', type: 'warmup', done: true, weightKg: 20, reps: 10 },
        { id: 's2', type: 'working', done: true, weightKg: 45.359237, reps: 5, rpe: 8 },
        { id: 's3', type: 'working', done: false, weightKg: 45.359237, reps: 99 },
      ],
    },
  ],
}

const PERSON: Person = {
  userId: 'u1',
  username: 'jane_doe',
  displayName: 'Jane Doe',
  avatarUrl: null,
  relation: 'friends',
}

function friendFixture(relation: Relation): AsyncResult<FriendView> {
  const person: Person = { ...PERSON, relation }
  return {
    data: {
      person,
      data: relation === 'friends' ? { workouts: [WORKOUT], customExercises: [] } : null,
      exercisesById,
    },
    error: null,
    loading: false,
    reload: vi.fn(),
  }
}

const flush = () => act(async () => {})

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/friends/:userId', element: <FriendProfile /> },
      { path: '/friends/:userId/workouts/:workoutId', element: <FriendWorkout /> },
      { path: '*', element: <div>elsewhere</div> },
    ],
    { initialEntries: [path] },
  )
  return render(<RouterProvider router={router} />)
}

describe('FriendProfile', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    await act(() =>
      store.replaceAll({
        version: 1,
        exportedAt: 0,
        settings: { ...defaultSettings(), unit: 'lb' },
        routines: [],
        workouts: [],
        customExercises: [],
        exerciseMeta: [],
      }),
    )
  })
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('links a friend’s workout rows to their read-only workout', async () => {
    vi.mocked(useFriend).mockReturnValue(friendFixture('friends'))
    const { container } = renderAt('/friends/u1')
    await flush()

    expect(container.querySelector('a[href="/friends/u1/workouts/w1"]')).toBeTruthy()
    expect(screen.getByText('Friends ✓')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull()
  })

  it('offers Add friend to a non-friend and sends a request', async () => {
    vi.mocked(useFriend).mockReturnValue(friendFixture('none'))
    renderAt('/friends/u1')
    await flush()

    expect(screen.getByText(/Workouts are visible to friends/)).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add friend' })))
    expect(sendRequest).toHaveBeenCalledWith('u1')
  })
})

describe('FriendWorkout', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    await act(() =>
      store.replaceAll({
        version: 1,
        exportedAt: 0,
        settings: { ...defaultSettings(), unit: 'lb' },
        routines: [],
        workouts: [],
        customExercises: [],
        exerciseMeta: [],
      }),
    )
  })
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('shows done sets in the viewer’s unit and hides unticked sets', async () => {
    vi.mocked(useFriend).mockReturnValue(friendFixture('friends'))
    renderAt('/friends/u1/workouts/w1')
    await flush()

    // 45.359237 kg shows as 100 lb for a viewer on imperial units.
    expect(screen.getByText('100 lb × 5')).toBeTruthy()
    expect(screen.getByText('RPE 8')).toBeTruthy()
    expect(screen.queryByText(/× 99/)).toBeNull()
  })

  it('offers a way back to the profile when the workout is missing', async () => {
    vi.mocked(useFriend).mockReturnValue(friendFixture('friends'))
    const { container } = renderAt('/friends/u1/workouts/nope')
    await flush()

    expect(screen.getByText('Workout not found')).toBeTruthy()
    expect(container.querySelector('a[href="/friends/u1"]')).toBeTruthy()
  })
})

describe('progress cards for a friend', () => {
  afterEach(cleanup)

  it('renders PR rows without exercise links when linkExercises is false', () => {
    const date = START + DAY
    const { container } = render(
      <RecentPRsCard
        rows={[
          {
            exerciseId: BENCH.id,
            workoutId: WORKOUT.id,
            date,
            kinds: ['weight'],
            primary: { exerciseId: BENCH.id, kind: 'weight', value: 45.359237, workoutId: WORKOUT.id, setId: 's2', date },
          },
        ]}
        exercisesById={exercisesById}
        workoutsById={new Map([[WORKOUT.id, WORKOUT]])}
        unit="lb"
        linkExercises={false}
      />,
    )

    expect(screen.getByText('Bench Press')).toBeTruthy()
    expect(container.querySelectorAll('a')).toHaveLength(0)
  })

  it('renders top-lift rows without exercise links when linkExercises is false', () => {
    const lift: TopLift = {
      exercise: BENCH,
      sessions: 2,
      firstE1rmKg: 45.359237,
      lastE1rmKg: 49.895161,
      points: [
        { date: START, e1rmKg: 45.359237 },
        { date: START + DAY, e1rmKg: 49.895161 },
      ],
    }
    const { container } = render(<TopLiftsCard lifts={[lift]} unit="lb" linkExercises={false} />)

    expect(screen.getByText('Bench Press')).toBeTruthy()
    expect(container.querySelectorAll('a')).toHaveLength(0)
  })
})
