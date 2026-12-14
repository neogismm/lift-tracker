// @vitest-environment jsdom
// Today screen against the demo data: next day, start → workout page, resume/discard.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { store } from '../../data'
import { demoData } from '../../data/devSeed'
import { findActiveWorkout } from '../../domain/history'
import { defaultSettings } from '../../domain/defaults'
import Home from '../../pages/Home'

let router: ReturnType<typeof createMemoryRouter>
const pathname = () => router.state.location.pathname

async function renderAt(path: string) {
  router = createMemoryRouter(
    [
      { path: '/', element: <Home /> },
      { path: '*', element: <div>elsewhere</div> },
    ],
    { initialEntries: [path] },
  )
  const utils = render(<RouterProvider router={router} />)
  await act(async () => {})
  return utils
}

const activeWorkout = () => findActiveWorkout(store.getSnapshot().workouts)

describe('Today', () => {
  afterEach(cleanup)

  describe('with demo data', () => {
    beforeEach(async () => {
      await store.replaceAll(demoData())
    })

    it('shows Push as the next day and starts it with routine targets', async () => {
      await renderAt('/')
      const start = screen.getByRole('button', { name: 'Start Push' })
      expect(screen.getByRole('heading', { name: 'This week' })).toBeTruthy()
      expect(screen.getByText('Recent')).toBeTruthy()

      await act(async () => fireEvent.click(start))

      const w = activeWorkout()!
      expect(w).toBeTruthy()
      expect(w.name).toBe('Push')
      expect(pathname()).toBe(`/workout/${encodeURIComponent(w.id)}`)

      const routine = store.getSnapshot().routines[0]
      const push = routine.days.find((d) => d.name === 'Push')!
      expect(w.routineId).toBe(routine.id)
      expect(w.routineDayId).toBe(push.id)
      expect(w.exercises.map((e) => e.exerciseId)).toEqual(push.exercises.map((e) => e.exerciseId))
      expect(w.exercises[0].target).toMatchObject({ sets: 3, repMin: 5, repMax: 10 })
      expect(w.exercises[0].sets).toHaveLength(3)
      expect(w.exercises[0].sets.every((s) => !s.done && s.type === 'working' && s.weightKg == null)).toBe(true)
    })

    it('shows the in-progress workout as Resume and blocks starting another', async () => {
      await renderAt('/')
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start Push' })))
      const first = activeWorkout()!
      cleanup()

      await renderAt('/')
      expect(screen.getByRole('button', { name: /Resume Push/ })).toBeTruthy()

      // Starting another opens the resume/discard dialog instead.
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Empty workout' })))
      expect(screen.getByRole('dialog')).toBeTruthy()
      expect(activeWorkout()!.id).toBe(first.id)

      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Discard & start an empty workout' })))
      const second = activeWorkout()!
      expect(second.id).not.toBe(first.id)
      expect(second.exercises).toEqual([])
      expect(store.getSnapshot().workouts.some((w) => w.id === first.id)).toBe(false)
      expect(pathname()).toBe(`/workout/${encodeURIComponent(second.id)}`)
    })

    it('needs a second tap to discard a workout with logged sets', async () => {
      await renderAt('/')
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start Push' })))
      const w = activeWorkout()!
      store.saveWorkout({
        ...w,
        exercises: w.exercises.map((e, i) =>
          i === 0 ? { ...e, sets: e.sets.map((s, j) => (j === 0 ? { ...s, weightKg: 60, reps: 8, done: true } : s)) } : e,
        ),
      })
      cleanup()

      await renderAt('/')
      expect(screen.getByText('1 set logged')).toBeTruthy()
      await act(async () => fireEvent.click(screen.getByRole('button', { name: /Discard in-progress workout/ })))
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Discard Push' })))
      expect(activeWorkout()).toBeTruthy()
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Tap again to discard 1 set' })))
      expect(activeWorkout()).toBeUndefined()
      expect(screen.queryByRole('button', { name: /Resume Push/ })).toBeNull()
    })

    it('can start a different day of the routine', async () => {
      await renderAt('/')
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pick a different day' })))
      await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Legs/ })))
      expect(activeWorkout()!.name).toBe('Legs')
      cleanup()

      await renderAt('/')
      expect(screen.getByRole('button', { name: 'Resume Legs' })).toBeTruthy()
      expect(screen.getByText('0 sets logged')).toBeTruthy()
      expect(screen.queryByText(/Last done/)).toBeNull()
    })

    it('shows weekly progress and updates the target from the card', async () => {
      const data = demoData()
      data.settings.weeklyTarget = 3
      await store.replaceAll(data)
      await renderAt('/')

      expect(screen.getByRole('heading', { name: 'This week' })).toBeTruthy()
      expect(screen.getByRole('button', { name: /of 3 workouts/ })).toBeTruthy()

      await act(async () => fireEvent.click(screen.getByRole('button', { name: /This week: / })))
      await act(async () => fireEvent.click(screen.getByRole('button', { name: '5 workouts per week' })))

      expect(store.getSnapshot().settings.weeklyTarget).toBe(5)
      expect(screen.getByRole('button', { name: /of 5 workouts/ })).toBeTruthy()
    })

    it('puts the start card above the weekly stats', async () => {
      await renderAt('/')
      const start = screen.getByRole('button', { name: 'Start Push' })
      const weekly = screen.getByRole('button', { name: /This week: / })
      const coverage = screen.getByRole('heading', { name: 'This week' })
      expect(start.compareDocumentPosition(weekly) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(start.compareDocumentPosition(coverage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('shows at most three recent workouts and links to History', async () => {
      await renderAt('/')
      const section = screen.getByText('Recent').closest('section')!
      expect(section.querySelectorAll('a[href^="/workout/"]')).toHaveLength(3)
      expect(section.querySelector('a[href="/history"]')).toBeTruthy()
    })
  })

  describe('with no data', () => {
    beforeEach(async () => {
      await store.replaceAll({
        version: 1,
        exportedAt: 0,
        settings: defaultSettings(),
        routines: [],
        workouts: [],
        customExercises: [],
        exerciseMeta: [],
      })
    })

    it('shows the empty state with create-routine and empty-workout actions', async () => {
      await renderAt('/')
      expect(screen.getByText('Log your first workout')).toBeTruthy()
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create a routine' })))
      expect(pathname()).toBe('/routines/new')
    })

    it('replaces the all-zero weekly stats with a hint until the first workout', async () => {
      await renderAt('/')
      expect(screen.getByText(/After your first workout/)).toBeTruthy()
      expect(screen.queryByRole('button', { name: /This week: / })).toBeNull()
      expect(screen.queryByRole('heading', { name: 'This week' })).toBeNull()
    })

    it('starts an empty workout', async () => {
      await renderAt('/')
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start workout' })))
      const w = activeWorkout()!
      expect(w.exercises).toEqual([])
      expect(w.routineId).toBeUndefined()
    })
  })

  describe('with history but no routine', () => {
    beforeEach(async () => {
      await store.replaceAll({ ...demoData(), routines: [] })
    })

    it('shows the free-training card above the weekly stats', async () => {
      await renderAt('/')
      expect(screen.getByText('Train what you need')).toBeTruthy()
      const start = screen.getByRole('button', { name: 'Start workout' })
      const weekly = screen.getByRole('button', { name: /This week: / })
      expect(start.compareDocumentPosition(weekly) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(screen.queryByText(/After your first workout/)).toBeNull()
    })
  })
})
