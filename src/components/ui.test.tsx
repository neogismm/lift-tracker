// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { NumberInput } from './ui'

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
  afterEach(cleanup)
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
