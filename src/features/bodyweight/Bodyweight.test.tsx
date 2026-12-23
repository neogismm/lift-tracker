// @vitest-environment jsdom
// Bodyweight log: the screen, its keypad sheets, and the Today row. The chart is stubbed (Recharts is
// covered by the pure helper tests and visually, not in jsdom).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { store } from '../../data'
import { bodyweightIdFor } from '../../data/store'
import { defaultSettings } from '../../domain/defaults'
import type { BodyweightEntry, ExportData, Settings } from '../../domain/types'
import Bodyweight from '../../pages/Bodyweight'
import { addDaysToKey, localDateKey } from './bodyweight'
import { BodyweightTodayRow } from './BodyweightCard'

vi.mock('./BodyweightChart', () => ({ BodyweightChart: () => <div data-testid="chart" /> }))

const today = localDateKey()
const daysAgo = (n: number) => addDaysToKey(today, -n)

const entry = (date: string, weightKg: number): BodyweightEntry => ({ id: bodyweightIdFor(date), date, weightKg, updatedAt: 1 })

async function reset(bodyweight: BodyweightEntry[], settings: Partial<Settings> = {}) {
  const data: ExportData = {
    version: 1,
    exportedAt: 0,
    settings: { ...defaultSettings(), bodyweightKg: bodyweight[0]?.weightKg, ...settings },
    routines: [],
    workouts: [],
    customExercises: [],
    exerciseMeta: [],
    bodyweight,
  }
  await act(() => store.replaceAll(data))
}

async function renderRoute(element: React.ReactNode) {
  const router = createMemoryRouter([{ path: '/', element }, { path: '*', element: <div>elsewhere</div> }], { initialEntries: ['/'] })
  render(<RouterProvider router={router} />)
  await act(async () => {})
  return router
}

const saved = () => store.getSnapshot().bodyweight ?? []
const weightOn = (date: string) => saved().find((e) => e.date === date)?.weightKg
const press = (label: string) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: label }))
const dialogText = () => screen.getByRole('dialog').textContent ?? ''

describe('Bodyweight screen', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(cleanup)

  it('invites the first weigh-in when the log is empty', async () => {
    await reset([])
    await renderRoute(<Bodyweight />)
    expect(screen.getByText('Track your bodyweight')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }))
    expect(dialogText()).toContain('Your first weigh-in')
    for (const k of ['8', '0', '.', '5']) press(k)
    press('Save')

    expect(weightOn(today)).toBe(80.5)
    expect(store.getSnapshot().settings.bodyweightKg).toBe(80.5)
  })

  it('starts from the latest weigh-in, so ± 0.1 is enough', async () => {
    await reset([entry(daysAgo(1), 80.6), entry(daysAgo(20), 82)])
    await renderRoute(<Bodyweight />)

    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }))
    expect(dialogText()).toContain('Previous 80.6 kg · Yesterday')
    press('Decrease by 0.1')
    press('Decrease by 0.1')
    press('Save')

    expect(weightOn(today)).toBe(80.4)
    expect(weightOn(daysAgo(1))).toBe(80.6)
  })

  it('backfills yesterday and warns before replacing a logged day', async () => {
    await reset([entry(today, 80), entry(daysAgo(5), 81)])
    await renderRoute(<Bodyweight />)

    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }))
    expect(dialogText()).toContain('Replaces 80.0 kg logged today')

    fireEvent.click(screen.getByRole('radio', { name: 'Yesterday' }))
    for (const k of ['8', '0', '.', '3']) press(k)
    press('Save')

    expect(weightOn(daysAgo(1))).toBe(80.3)
    expect(weightOn(today)).toBe(80)
  })

  it('keeps every tap, even several before a re-render, and caps input at two decimals', async () => {
    await reset([entry(daysAgo(1), 80.6)])
    await renderRoute(<Bodyweight />)

    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }))
    const keys = within(screen.getByRole('dialog'))
    const tap = (label: string) => keys.getByRole('button', { name: label }).click()
    // One act = one batch: each tap must build on the previous one, not on the last render.
    act(() => ['7', '9', '.', '2', '5', '9'].forEach(tap))
    act(() => ['Increase by 0.1', 'Increase by 0.1'].forEach(tap))
    press('Save')

    expect(weightOn(today)).toBe(79.45)
  })

  it('rejects typos outside a plausible range', async () => {
    await reset([entry(today, 80)])
    await renderRoute(<Bodyweight />)

    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }))
    for (const k of ['8', '.', '0', '5']) press(k)
    press('Save')

    expect(screen.getByRole('alert').textContent).toBe('Enter a weight between 20 and 500 kg')
    expect(weightOn(today)).toBe(80)
  })

  it('edits and deletes an entry from the history (delete asks twice)', async () => {
    await reset([entry(today, 80), entry(daysAgo(3), 82)])
    await renderRoute(<Bodyweight />)

    fireEvent.click(screen.getByRole('button', { name: /^Today: 80\.0 kg/ }))
    press('Increase by 0.1')
    press('Save')
    expect(weightOn(today)).toBe(80.1)

    const older = screen.getAllByRole('button', { name: /: 82\.0 kg\. Edit$/ })[0]
    fireEvent.click(older)
    press('Delete')
    expect(weightOn(daysAgo(3))).toBe(82)
    press('Confirm delete')

    expect(saved().map((e) => e.date)).toEqual([today])
  })

  it('saves on Enter after a tap on Delete was followed by a correction', async () => {
    await reset([entry(daysAgo(1), 80.6)])
    await renderRoute(<Bodyweight />)
    fireEvent.click(screen.getByRole('button', { name: /Yesterday.*80\.6/ }))

    const dialog = within(screen.getByRole('dialog'))
    dialog.getByRole('button', { name: 'Delete' }).focus()
    press('Delete')
    const minus = dialog.getByRole('button', { name: 'Decrease by 0.1' })
    fireEvent.mouseDown(minus)
    fireEvent.click(minus)

    expect(dialog.queryByRole('button', { name: 'Confirm delete' })).toBeNull()
    expect(document.activeElement).toBe(document.body)
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(weightOn(daysAgo(1))).toBe(80.5)
  })

  it('sends typed digits to the weight once a key is tapped after picking a day', async () => {
    await reset([entry(daysAgo(1), 80.6)])
    await renderRoute(<Bodyweight />)
    fireEvent.click(screen.getByRole('button', { name: 'Log weight' }))

    const date = screen.getByLabelText('Pick an earlier day')
    date.focus()
    fireEvent.change(date, { target: { value: daysAgo(5) } })
    fireEvent.mouseDown(within(screen.getByRole('dialog')).getByRole('button', { name: '8' }))
    press('8')
    fireEvent.keyDown(document.activeElement!, { key: '1' })
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
    expect(weightOn(daysAgo(5))).toBe(81)
  })

  it('sets a goal, shows what is left, and removes it', async () => {
    await reset([entry(today, 80), entry(daysAgo(7), 80.5), entry(daysAgo(14), 81)])
    await renderRoute(<Bodyweight />)

    fireEvent.click(screen.getByRole('button', { name: /Set\s*Goal/ }))
    for (const k of ['7', '8']) press(k)
    press('Set goal')
    expect(store.getSnapshot().settings.bodyweightGoalKg).toBe(78)
    expect(screen.getByText(/to go/).textContent).toContain('2 kg to go · ~4 weeks at this pace')

    fireEvent.click(screen.getByRole('button', { name: /78\.0\s*kg\s*Goal/ }))
    press('Remove goal')
    expect(store.getSnapshot().settings.bodyweightGoalKg).toBeUndefined()
  })
})

describe('BodyweightTodayRow', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(cleanup)

  it('stays hidden for someone who does not log their weight', async () => {
    await reset([entry(daysAgo(45), 80)])
    await renderRoute(<BodyweightTodayRow now={Date.now()} />)
    expect(screen.queryByText('Bodyweight')).toBeNull()
  })

  it('offers a one-tap log until today is in, then links to the log', async () => {
    await reset([entry(daysAgo(2), 80)])
    const router = await renderRoute(<BodyweightTodayRow now={Date.now()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Log today' }))
    press('Save')
    expect(weightOn(today)).toBe(80)
    expect(screen.queryByRole('button', { name: 'Log today' })).toBeNull()

    fireEvent.click(screen.getByRole('link'))
    await act(async () => {})
    expect(router.state.location.pathname).toBe('/progress/bodyweight')
  })
})
