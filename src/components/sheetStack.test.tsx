// @vitest-environment jsdom
// Sheets on top of each other: one closes at a time, the page behind is off limits, Back closes a sheet.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { BackClosesSheet } from './BackClosesSheet'
import { pushSheet } from './sheetStack'
import { Sheet } from './ui'

afterEach(cleanup)

function Page() {
  const [first, setFirst] = useState(false)
  const [second, setSecond] = useState(false)
  return (
    <>
      <button onClick={() => setFirst(true)}>open first</button>
      <Sheet open={first} onClose={() => setFirst(false)} title="First">
        <button onClick={() => setSecond(true)}>open second</button>
      </Sheet>
      <Sheet open={second} onClose={() => setSecond(false)} title="Second">
        <p>Second body</p>
      </Sheet>
    </>
  )
}

async function renderPage() {
  const router = createMemoryRouter(
    [
      {
        element: (
          <>
            <BackClosesSheet />
            <Outlet />
          </>
        ),
        children: [
          { path: '/', element: <p>home</p> },
          { path: '/page', element: <Page /> },
        ],
      },
    ],
    { initialEntries: ['/', '/page'], initialIndex: 1 },
  )
  const { container } = render(<RouterProvider router={router} />)
  await act(async () => {})
  return { router, container }
}

const openSheets = () => screen.queryAllByRole('dialog', { hidden: true }).map((d) => d.getAttribute('aria-label') ?? d.textContent)

function openBoth() {
  const opener = screen.getByText('open first')
  opener.focus()
  fireEvent.click(opener)
  const next = screen.getByText('open second')
  next.focus()
  fireEvent.click(next)
}

describe('stacked sheets', () => {
  it('makes everything behind the top sheet inert, and gives focus back on the way out', async () => {
    const { container } = await renderPage()
    openBoth()
    expect(openSheets()).toHaveLength(2)
    expect(container.inert).toBe(true)
    expect(screen.getByText('open second').closest<HTMLElement>('[data-sheet]')!.inert).toBe(true)
    expect(document.documentElement.style.overflow).toBe('hidden')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(openSheets()).toHaveLength(1)
    expect(document.activeElement).toBe(screen.getByText('open second'))

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(openSheets()).toHaveLength(0)
    expect(container.inert).toBe(false)
    expect(document.activeElement).toBe(screen.getByText('open first'))
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('goes back one sheet at a time before leaving the screen', async () => {
    const { router } = await renderPage()
    openBoth()
    const back = () => act(async () => void (await router.navigate(-1)))

    await back()
    expect(openSheets()).toHaveLength(1)
    expect(router.state.location.pathname).toBe('/page')
    await back()
    expect(openSheets()).toHaveLength(0)
    expect(router.state.location.pathname).toBe('/page')
    await back()
    expect(router.state.location.pathname).toBe('/')
  })
})

describe('a sheet reopened while it is still sliding out', () => {
  it('takes the focus even though the control used before is gone', () => {
    const host = document.createElement('div')
    host.dataset.sheet = ''
    const panel = document.createElement('div')
    panel.tabIndex = -1
    const save = document.createElement('button')
    panel.append(save)
    host.append(panel)
    const opener = document.createElement('button')
    document.body.append(opener, host)
    try {
      opener.focus()
      const close = pushSheet(host, panel, () => {})
      save.focus()
      close()
      expect(document.activeElement).toBe(opener)

      save.remove()
      const closeAgain = pushSheet(host, panel, () => {})
      expect(document.activeElement).toBe(panel)
      closeAgain()
    } finally {
      host.remove()
      opener.remove()
    }
  })
})
