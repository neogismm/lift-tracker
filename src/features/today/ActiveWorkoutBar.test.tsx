// @vitest-environment jsdom
// The in-progress bar above the tab bar: live time, set count, link, and cleanup.
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActiveWorkoutBar } from '../../components/ActiveWorkoutBar'
import { store } from '../../data'
import { defaultSettings } from '../../domain/defaults'
import type { Workout } from '../../domain/types'

function activeWorkout(startedAt: number): Workout {
  return {
    id: 'w1',
    name: 'Push',
    startedAt,
    exercises: [
      {
        id: 'e1',
        exerciseId: 'lib:bench',
        sets: [
          { id: 's1', type: 'working', weightKg: 60, reps: 8, done: true },
          { id: 's2', type: 'working', weightKg: 60, reps: 7, done: true },
          { id: 's3', type: 'working', weightKg: 60, reps: 6, done: false },
        ],
      },
    ],
    updatedAt: startedAt,
  }
}

async function load(workouts: Workout[]) {
  await store.replaceAll({
    version: 1,
    exportedAt: 0,
    settings: defaultSettings(),
    routines: [],
    workouts,
    customExercises: [],
    exerciseMeta: [],
  })
}

const renderBar = () =>
  render(
    <MemoryRouter>
      <ActiveWorkoutBar />
    </MemoryRouter>,
  )

describe('ActiveWorkoutBar', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('renders nothing without an active workout', async () => {
    await load([])
    const { container } = renderBar()
    expect(container.querySelector('a')).toBeNull()
  })

  it('links to the workout with live-ish time and set count', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 5, 12, 0, 0))
    await load([activeWorkout(Date.now() - 65_000)])

    renderBar()
    const link = screen.getByRole('link', { name: /Push/ })
    expect(link.getAttribute('href')).toBe('/workout/w1')
    expect(link.textContent).toContain('2 sets done')
    expect(link.textContent).toContain('1:05')

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(link.textContent).toContain('1:06')
  })

  it('stops ticking when the workout is finished or discarded', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 5, 12, 0, 0))
    await load([activeWorkout(Date.now() - 5000)])
    renderBar()
    expect(screen.getByRole('link', { name: /Push/ })).toBeTruthy()

    await act(async () => {
      store.deleteWorkout('w1')
    })
    expect(screen.queryByRole('link')).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
