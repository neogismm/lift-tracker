// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Badge, NumberInput, PageHeader, ProgressRing, SegmentedControl, Sheet, Skeleton, Switch } from './ui'

afterEach(cleanup)

function Harness({ initial }: { initial?: number }) {
  const [v, setV] = useState<number | undefined>(initial)
  return (
    <>
      <NumberInput aria-label="n" value={v} onValueChange={setV} />
      <output>{String(v)}</output>
      <button onClick={() => setV(100)}>set</button>
    </>
  )
}

describe('NumberInput', () => {
  const input = () => screen.getByLabelText('n') as HTMLInputElement
  const type = (s: string) => fireEvent.change(input(), { target: { value: s } })

  it('keeps partial decimals while typing', () => {
    render(<Harness />)
    type('62')
    type('62.')
    expect(input().value).toBe('62.')
    type('62.5')
    expect(input().value).toBe('62.5')
    expect(screen.getByRole('status').textContent).toBe('62.5')
  })

  it('accepts a comma, a lone minus, and clearing', () => {
    render(<Harness initial={5} />)
    type('7,')
    expect(input().value).toBe('7.')
    expect(screen.getByRole('status').textContent).toBe('7')
    type('-')
    expect(input().value).toBe('-')
    type('')
    expect(screen.getByRole('status').textContent).toBe('undefined')
  })

  it('shows outside changes and normalizes on blur', () => {
    render(<Harness initial={5} />)
    type('5.')
    fireEvent.click(screen.getByText('set'))
    expect(input().value).toBe('100')
    type('2.50')
    fireEvent.blur(input())
    expect(input().value).toBe('2.5')
  })
})

describe('Switch', () => {
  function SwitchHarness() {
    const [on, setOn] = useState(true)
    return <Switch checked={on} onChange={setOn} label="Rest timer" />
  }

  it('exposes role=switch and toggles on click', () => {
    render(<SwitchHarness />)
    const sw = screen.getByRole('switch', { name: 'Rest timer' })
    expect(sw.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(sw)
    expect(sw.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(sw)
    expect(sw.getAttribute('aria-checked')).toBe('true')
  })

  it('can be disabled', () => {
    const onChange = vi.fn()
    render(<Switch checked={false} onChange={onChange} label="Rest timer" disabled />)
    const sw = screen.getByRole('switch', { name: 'Rest timer' }) as HTMLButtonElement
    fireEvent.click(sw)
    expect(onChange).not.toHaveBeenCalled()
    expect(sw.disabled).toBe(true)
  })
})

describe('ProgressRing', () => {
  it('clamps values to 0–1', () => {
    const { rerender } = render(<ProgressRing value={1.5} label="Goal" />)
    const ring = () => screen.getByRole('progressbar', { name: 'Goal' })
    expect(ring().getAttribute('aria-valuenow')).toBe('1')
    expect(ring().getAttribute('aria-valuetext')).toBe('100%')

    rerender(<ProgressRing value={-0.4} label="Goal" />)
    expect(ring().getAttribute('aria-valuenow')).toBe('0')

    rerender(<ProgressRing value={Number.NaN} label="Goal" />)
    expect(ring().getAttribute('aria-valuenow')).toBe('0')

    rerender(<ProgressRing value={0.5} label="Goal" />)
    expect(ring().getAttribute('aria-valuenow')).toBe('0.5')
    expect(ring().getAttribute('aria-valuetext')).toBe('50%')
  })

  it('renders children in the centre', () => {
    render(
      <ProgressRing value={0.25} label="Weekly">
        <span>1/4</span>
      </ProgressRing>,
    )
    expect(screen.getByText('1/4')).toBeTruthy()
  })
})

describe('Badge + Skeleton', () => {
  it('renders badge tones', () => {
    render(<Badge tone="warning">Deload</Badge>)
    const badge = screen.getByText('Deload')
    expect(badge.className).toContain('text-warning')
    expect(badge.className).toContain('bg-warning/15')
  })

  it('renders a decorative skeleton with a shimmer class', () => {
    render(<Skeleton className="h-4 w-24" />)
    const el = document.querySelector('.skeleton')!
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(el.className).toContain('h-4')
  })
})

describe('SegmentedControl', () => {
  function SegmentedHarness() {
    const [value, setValue] = useState<'subtle' | 'accent'>('subtle')
    return (
      <SegmentedControl
        label="Style"
        tone="accent"
        value={value}
        onChange={setValue}
        options={[
          { value: 'subtle', label: 'Subtle' },
          { value: 'accent', label: 'Accent' },
        ]}
      />
    )
  }

  it('is a radio group and changes selection', () => {
    render(<SegmentedHarness />)
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)
    expect(radios[0].getAttribute('aria-checked')).toBe('true')
    fireEvent.click(radios[1])
    expect(radios[0].getAttribute('aria-checked')).toBe('false')
    expect(radios[1].getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radiogroup', { name: 'Style' })).toBeTruthy()
  })
})

describe('Sheet', () => {
  it('closes on Escape and backdrop click', () => {
    const onClose = vi.fn()
    render(
      <Sheet open onClose={onClose} title="Edit">
        <p>Body</p>
      </Sheet>,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    const dialog = screen.getByRole('dialog')
    fireEvent.click(dialog.parentElement!)
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Body')).toBeTruthy()
  })

  const touch = (clientX: number, clientY: number) => [{ clientX, clientY }]
  const swipe = (el: Element, from: number, to: number) => {
    fireEvent.touchStart(el, { touches: touch(0, from) })
    fireEvent.touchMove(el, { touches: touch(0, to) })
    fireEvent.touchEnd(el, { touches: [], changedTouches: touch(0, to) })
  }

  it('dismisses on a downward swipe of the header', () => {
    const onClose = vi.fn()
    render(
      <Sheet open onClose={onClose} title="Edit">
        <p>Body</p>
      </Sheet>,
    )
    swipe(screen.getByRole('dialog').firstElementChild!, 0, 160)
    expect(onClose).toHaveBeenCalled()
  })

  it('dismisses on a downward swipe of body content', () => {
    const onClose = vi.fn()
    render(
      <Sheet open onClose={onClose} title="Edit">
        <p>Body</p>
      </Sheet>,
    )
    swipe(screen.getByText('Body'), 0, 160)
    expect(onClose).toHaveBeenCalled()
  })

  it('ignores short and upward swipes', () => {
    const onClose = vi.fn()
    render(
      <Sheet open onClose={onClose} title="Edit">
        <p>Body</p>
      </Sheet>,
    )
    const body = screen.getByText('Body')
    swipe(body, 0, 12)
    expect(onClose).not.toHaveBeenCalled()

    swipe(body, 200, 100)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not nudge the panel on tap jitter, and springs back when a second finger lands', () => {
    render(
      <Sheet open onClose={() => {}} title="Edit">
        <p>Body</p>
      </Sheet>,
    )
    const panel = screen.getByRole('dialog')
    const body = screen.getByText('Body')
    fireEvent.touchStart(body, { touches: touch(0, 0) })
    fireEvent.touchMove(body, { touches: touch(0, 3) })
    expect(panel.style.transform).toBe('')
    fireEvent.touchEnd(body, { touches: [], changedTouches: touch(0, 3) })

    fireEvent.touchStart(body, { touches: touch(0, 0) })
    fireEvent.touchMove(body, { touches: touch(0, 60) })
    expect(panel.style.transform).toBe('translateY(60px)')
    fireEvent.touchStart(body, { touches: [...touch(0, 60), ...touch(40, 60)] })
    expect(panel.style.transform).toBe('translateY(0px)')
  })

  it('ignores a swipe while the body is scrolled', () => {
    const onClose = vi.fn()
    render(
      <Sheet open onClose={onClose} title="Edit">
        <p>Body</p>
      </Sheet>,
    )
    const scroller = screen.getByText('Body').parentElement!
    Object.defineProperty(scroller, 'scrollTop', { value: 50, configurable: true })
    swipe(screen.getByText('Body'), 0, 160)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ignores a swipe that starts on an input', () => {
    const onClose = vi.fn()
    render(
      <Sheet open onClose={onClose} title="Edit">
        <input aria-label="Name" />
      </Sheet>,
    )
    swipe(screen.getByLabelText('Name'), 0, 160)
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('PageHeader', () => {
  it('renders a large title with actions', () => {
    render(
      <MemoryRouter>
        <PageHeader title="Today" large actions={<button>Settings</button>} />
      </MemoryRouter>,
    )
    const heading = screen.getByRole('heading', { name: 'Today' })
    expect(heading.className).toContain('text-[1.875rem]')
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy()
  })
})
