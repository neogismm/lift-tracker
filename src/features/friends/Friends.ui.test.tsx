// @vitest-environment jsdom
// Friends screen against mocked social data: onboarding, requests, discover and the feed.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Connection, FeedItem, MyProfile, Person } from '../../domain/social'
import type { Exercise, Workout } from '../../domain/types'
import Friends from '../../pages/Friends'
import { acceptRequest, saveProfile, sendRequest, useFeed, usePeopleSearch, useSocial } from '../../data/social'

vi.mock('../../data/social', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/social')>()
  return {
    ...actual,
    socialEnabled: true,
    useSocial: vi.fn(),
    refreshSocial: vi.fn(),
    saveProfile: vi.fn(),
    sendRequest: vi.fn(),
    acceptRequest: vi.fn(),
    declineRequest: vi.fn(),
    removeConnection: vi.fn(),
    usePeopleSearch: vi.fn(),
    useFeed: vi.fn(),
  }
})

const me: MyProfile = { userId: 'me', username: 'jane_doe', displayName: 'Jane Doe', avatarUrl: null, discoverable: true }

const incoming: Connection = {
  userId: 'u-sam',
  username: 'sam_lifts',
  displayName: 'Sam Lee',
  avatarUrl: null,
  relation: 'incoming',
  since: 1,
}

const person = (userId: string, username: string, displayName: string, relation: Person['relation']): Person => ({
  userId,
  username,
  displayName,
  avatarUrl: null,
  relation,
})

const bench: Exercise = {
  id: 'lib:Bench_Press',
  name: 'Bench Press',
  kind: 'weight_reps',
  equipment: 'barbell',
  primaryMuscles: ['chest'],
  secondaryMuscles: [],
  perHand: false,
  isCustom: false,
}

const pushDay: Workout = {
  id: 'w1',
  name: 'Push Day',
  startedAt: Date.now() - 3_600_000,
  endedAt: Date.now() - 1_800_000,
  updatedAt: Date.now(),
  exercises: [
    {
      id: 'we1',
      exerciseId: bench.id,
      sets: Array.from({ length: 4 }, (_, i) => ({
        id: `s${i}`,
        type: 'working' as const,
        weightKg: 80,
        reps: 5,
        done: true,
      })),
    },
  ],
}

const feedItem: FeedItem = { profile: me, workout: pushDay }

const emptyFeed = () => ({
  items: [] as FeedItem[],
  exercisesFor: () => new Map<string, Exercise>(),
  loading: false,
  error: null,
  hasMore: false,
  loadMore: vi.fn(),
  reload: vi.fn(),
})

function renderAt(url: string) {
  const router = createMemoryRouter(
    [
      { path: '/friends', element: <Friends /> },
      { path: '/friends/:userId', element: <div>profile</div> },
      { path: '/friends/:userId/workouts/:workoutId', element: <div>friend workout</div> },
      { path: '/settings', element: <div>settings</div> },
      { path: '*', element: <div>elsewhere</div> },
    ],
    { initialEntries: [url] },
  )
  return render(<RouterProvider router={router} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(useSocial).mockReturnValue({ status: 'ready', profile: me, connections: [], error: null })
  vi.mocked(useFeed).mockReturnValue(emptyFeed())
  vi.mocked(usePeopleSearch).mockReturnValue({ data: [], error: null, loading: false, reload: vi.fn() })
  vi.mocked(saveProfile).mockResolvedValue(me)
  vi.mocked(sendRequest).mockResolvedValue('outgoing')
  vi.mocked(acceptRequest).mockResolvedValue('friends')
})

afterEach(cleanup)

describe('Friends', () => {
  it('creates a profile and normalizes the username', async () => {
    vi.mocked(useSocial).mockReturnValue({ status: 'ready', profile: null, connections: [], error: null })
    renderAt('/friends')

    expect(screen.getByText('Create your profile')).toBeTruthy()
    const username = screen.getByLabelText('Username') as HTMLInputElement
    fireEvent.change(username, { target: { value: '@Jane Doe' } })
    expect(username.value).toBe('jane_doe')
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Jane Doe' } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create profile' }))
    })

    expect(saveProfile).toHaveBeenCalledWith({ username: 'jane_doe', displayName: 'Jane Doe', discoverable: true })
  })

  it('shows incoming requests and accepts one', async () => {
    vi.mocked(useSocial).mockReturnValue({ status: 'ready', profile: me, connections: [incoming], error: null })
    renderAt('/friends?tab=friends')

    expect(screen.getByRole('radio', { name: 'Friends · 1' })).toBeTruthy()
    expect(screen.getByText('Requests')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Decline request from Sam Lee' })).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Accept request from Sam Lee' }))
    })
    expect(acceptRequest).toHaveBeenCalledWith('u-sam')
  })

  it('renders discover results with a relation-aware action', async () => {
    const reload = vi.fn()
    vi.mocked(usePeopleSearch).mockReturnValue({
      data: [
        person('u-nora', 'nora', 'Nora Stone', 'none'),
        person('u-owen', 'owen', 'Owen Park', 'outgoing'),
        person('u-sam', 'sam_lifts', 'Sam Lee', 'incoming'),
        person('u-alex', 'alex', 'Alex Kim', 'friends'),
      ],
      error: null,
      loading: false,
      reload,
    })
    renderAt('/friends?tab=discover')

    const add = screen.getByRole('button', { name: 'Add Nora Stone' })
    expect(screen.getByRole('button', { name: 'Cancel request to Owen Park' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Accept request from Sam Lee' })).toBeTruthy()
    const friendLink = screen.getByRole('link', { name: "View Alex Kim's profile" })
    expect(friendLink.getAttribute('href')).toBe('/friends/u-alex')

    await act(async () => {
      fireEvent.click(add)
    })
    expect(sendRequest).toHaveBeenCalledWith('u-nora')
    expect(reload).toHaveBeenCalled()
  })

  it('links a feed card to the friend workout', async () => {
    vi.mocked(useFeed).mockReturnValue({
      ...emptyFeed(),
      items: [feedItem],
      exercisesFor: () => new Map([[bench.id, bench]]),
    })
    renderAt('/friends')

    expect(screen.getByText('Push Day')).toBeTruthy()
    expect(screen.getByText(/Bench Press · 4 sets/)).toBeTruthy()
    const workoutLink = screen.getByRole('link', { name: 'Push Day by Jane Doe' })
    expect(workoutLink.getAttribute('href')).toBe('/friends/me/workouts/w1')
    expect(screen.getByRole('link', { name: 'Jane Doe' }).getAttribute('href')).toBe('/friends/me')
  })
})
