// @vitest-environment jsdom
// The routine drafted from logged workouts: offered on the Routines tab, reviewed, then saved.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { store } from '../../data'
import { demoData } from '../../data/devSeed'
import type { Routine } from '../../domain/types'
import Home from '../../pages/Home'
import RoutineEdit from '../../pages/RoutineEdit'
import Routines from '../../pages/Routines'

async function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Home /> },
      { path: '/routines', element: <Routines /> },
      { path: '/routines/:id', element: <RoutineEdit /> },
    ],
    // Not the first entry: that one always has the same key, and choices are kept per entry.
    { initialEntries: ['/', path], initialIndex: 1 },
  )
  render(<RouterProvider router={router} />)
  await act(async () => {})
  return router
}

const demo = demoData()
const finished = demo.workouts.filter((w) => w.endedAt != null)
const load = (workouts: typeof demo.workouts, routines: Routine[] = [], activeRoutineId?: string) =>
  store.replaceAll({ ...demo, workouts, routines, settings: { ...demo.settings, activeRoutineId } })
const click = async (el: HTMLElement) => {
  await act(async () => fireEvent.click(el))
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const emptyRoutine: Routine = { id: 'r1', name: 'Untouched', days: [{ id: 'd1', name: 'Push', exercises: [] }], createdAt: 0, updatedAt: 0 }

afterEach(cleanup)

describe('Routines tab', () => {
  it('offers a draft when there are workouts but no routines', async () => {
    await load(finished)
    const router = await renderAt('/routines')
    expect(screen.queryByText('No routines yet')).toBeNull()
    expect(button('Start from a template')).toBeTruthy()
    await click(button('See routine'))
    expect(router.state.location.pathname).toBe('/routines/suggested')
  })

  it('also offers it next to a routine without exercises, but not next to a real one', async () => {
    await load(finished, [emptyRoutine])
    await renderAt('/routines')
    expect(button('See routine')).toBeTruthy()
    expect(screen.getByText('Untouched')).toBeTruthy()
    cleanup()

    await load(finished, demo.routines)
    await renderAt('/routines')
    expect(screen.queryByRole('button', { name: 'See routine' })).toBeNull()
  })

  it('says how many workouts are missing', async () => {
    await load(finished.slice(0, 2))
    await renderAt('/routines')
    expect(screen.getByText('No routines yet')).toBeTruthy()
    expect(screen.getByText(/^1 more workout, and the app drafts one/)).toBeTruthy()
  })
})

it('stays off the Today screen', async () => {
  await load(finished)
  await renderAt('/')
  expect(screen.queryByText(/suggested|drafted/i)).toBeNull()
  expect(screen.queryByRole('button', { name: 'See routine' })).toBeNull()
})

describe('/routines/suggested', () => {
  beforeEach(() => load(finished))

  const cards = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
  const rows = () => screen.getAllByRole('listitem').filter((li) => /done \d+ time|none lately/.test(li.textContent ?? ''))

  it('saves the draft as the active routine and opens it', async () => {
    const router = await renderAt('/routines/suggested')
    const drafted = rows().length
    await click(button('Use this routine'))
    const { routines, settings } = store.getSnapshot()
    expect(routines).toHaveLength(1)
    expect(routines[0].days.flatMap((d) => d.exercises)).toHaveLength(drafted)
    expect(settings.activeRoutineId).toBe(routines[0].id)
    expect(router.state.location.pathname).toBe(`/routines/${routines[0].id}`)
  })

  it('takes over from an active routine without exercises, not from a real one', async () => {
    await load(finished, [emptyRoutine], emptyRoutine.id)
    await renderAt('/routines/suggested')
    await click(button('Use this routine'))
    expect(store.getSnapshot().settings.activeRoutineId).not.toBe(emptyRoutine.id)
    cleanup()

    await load(finished, demo.routines, demo.routines[0].id)
    await renderAt('/routines/suggested')
    await click(button('Use this routine'))
    expect(store.getSnapshot().settings.activeRoutineId).toBe(demo.routines[0].id)
  })

  it('removes an exercise, with undo', async () => {
    await renderAt('/routines/suggested')
    const before = rows().map((r) => r.textContent)
    await click(within(rows()[0]).getByRole('button'))
    await click(button('Remove from draft'))
    expect(rows()).toHaveLength(before.length - 1)
    await click(button(/^Undo/))
    expect(rows().map((r) => r.textContent)).toEqual(before)
  })

  it('undoes only the removal, not what was changed after it', async () => {
    await renderAt('/routines/suggested')
    const removed = rows()[0].textContent
    await click(within(rows()[0]).getByRole('button'))
    await click(button('Remove from draft'))
    const swapped = await swapFirstNew()
    await click(button(/^Undo/))
    expect(rows()[0].textContent).toBe(removed)
    expect(rows().some((r) => r.textContent?.includes(swapped))).toBe(true)
  })

  it('changes what was tapped even if new data came in since', async () => {
    await renderAt('/routines/suggested')
    const before = rows().length
    const first = rows()[0].textContent
    await click(within(rows()[0]).getByRole('button'))
    await act(async () => store.updateSettings({ defaultRepMax: 11 }))
    await click(button('Remove from draft'))
    expect(rows()).toHaveLength(before - 1)
    expect(rows().map((r) => r.textContent)).not.toContain(first)
  })

  it('moves focus to the next exercise after a removal, and back on undo', async () => {
    await renderAt('/routines/suggested')
    const next = rows()[1].textContent
    await click(within(rows()[0]).getByRole('button'))
    await click(button('Remove from draft'))
    expect(document.activeElement?.textContent).toBe(next)
    await click(button(/^Undo/))
    expect(document.activeElement).toBe(within(rows()[0]).getByRole('button'))
  })

  it('keeps changes for coming Back, and starts over when opened again', async () => {
    const router = await renderAt('/routines/suggested')
    const before = rows().length
    await click(within(rows()[0]).getByRole('button'))
    await click(button('Remove from draft'))
    await act(() => router.navigate('/routines'))
    await act(() => router.navigate(-1))
    expect(rows()).toHaveLength(before - 1)
    await act(() => router.navigate('/routines'))
    await click(button('See routine'))
    expect(rows()).toHaveLength(before)
  })

  /** Swaps the first exercise marked New and returns the name of the one it became. */
  async function swapFirstNew(): Promise<string> {
    const added = rows().find((r) => /none lately/.test(r.textContent ?? ''))!
    await click(within(added).getByRole('button'))
    const [swap] = within(screen.getByText('Swap for').parentElement!).getAllByRole('button')
    const name = swap.textContent!
    await click(swap)
    return name
  }

  it('swaps a new exercise for another that fills the same gap', async () => {
    await renderAt('/routines/suggested')
    const added = rows().find((r) => /none lately/.test(r.textContent ?? ''))!
    const at = rows().indexOf(added)
    await click(within(added).getByRole('button'))
    expect(screen.getByText(/nothing you do regularly covers this/)).toBeTruthy()
    await act(async () => fireEvent.keyDown(document.body, { key: 'Escape' }))
    const name = await swapFirstNew()
    expect(rows()[at].textContent).toContain(name)
  })

  it('changes the split', async () => {
    await renderAt('/routines/suggested')
    await click(button(/^Split/))
    await click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Upper\/Lower/ }))
    expect(cards()).toEqual(expect.arrayContaining(['Muscles covered']))
    expect(cards().join(' ')).toMatch(/Upper.*Lower/)
    await click(button('Use this routine'))
    expect(store.getSnapshot().routines[0].name).toBe('Upper Lower')
  })

  it('explains itself when opened without enough workouts', async () => {
    await load([])
    await renderAt('/routines/suggested')
    expect(screen.getByText('Not enough workouts yet')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Use this routine' })).toBeNull()
  })
})
