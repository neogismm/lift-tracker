// @vitest-environment jsdom
// The end of a rest is signalled on every screen, once, and then the countdown disappears.
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { store } from '../../data'
import { defaultSettings } from '../../domain/defaults'
import { playChime } from './chime'
import { RestAlert } from './RestAlert'
import { getRest, setRest } from './restStore'

vi.mock('./chime', () => ({ playChime: vi.fn(), restChime: vi.fn(), prepareChime: vi.fn() }))

const vibrate = vi.fn()

async function load(restSound?: boolean) {
  await act(() =>
    store.replaceAll({
      version: 1,
      exportedAt: 0,
      settings: { ...defaultSettings(), restSound },
      routines: [],
      workouts: [{ id: 'live', name: 'Push', startedAt: Date.now(), updatedAt: Date.now(), exercises: [] }],
      customExercises: [],
      exerciseMeta: [],
    }),
  )
}

const rest = (seconds: number) => act(() => setRest('live', { endsAt: Date.now() + seconds * 1000, totalSeconds: seconds }))
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const spoken = () => screen.getByRole('status').textContent

describe('RestAlert', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
  })
  afterEach(() => {
    act(() => setRest('live', null))
    cleanup()
    vi.useRealTimers()
  })

  it('plays, buzzes and says so when the rest ends, then clears it', async () => {
    await load()
    render(<RestAlert />)
    rest(60)
    pass(59_900)
    expect(playChime).not.toHaveBeenCalled()
    pass(200)
    expect(playChime).toHaveBeenCalledTimes(1)
    expect(vibrate).toHaveBeenCalledTimes(1)
    expect(spoken()).toBe('Rest over')
    pass(4000)
    expect(getRest('live')).toBeNull()
    expect(spoken()).toBe('')
  })

  it('follows a changed or stopped rest', async () => {
    await load()
    render(<RestAlert />)
    rest(60)
    pass(30_000)
    rest(60)
    pass(31_000)
    expect(playChime).not.toHaveBeenCalled()
    act(() => setRest('live', null))
    pass(60_000)
    expect(playChime).not.toHaveBeenCalled()
  })

  it('still buzzes with the sound switched off', async () => {
    await load(false)
    render(<RestAlert />)
    rest(5)
    pass(5000)
    expect(playChime).not.toHaveBeenCalled()
    expect(vibrate).toHaveBeenCalledTimes(1)
  })
})
