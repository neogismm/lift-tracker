// @vitest-environment jsdom
// Friends screen against mocked social data: onboarding, requests and discover.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Connection, MyProfile, Person } from '../../domain/social'
import Friends from '../../pages/Friends'
import { acceptRequest, saveProfile, sendRequest, usePeopleSearch, useSocial } from '../../data/social'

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
    renderAt('/friends')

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
})
