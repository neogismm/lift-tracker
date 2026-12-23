// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { onRadioKeyDown, radioTabIndex } from './radioKeys'

afterEach(cleanup)

function Group({ select }: { select?: boolean }) {
  const [value, setValue] = useState('a')
  return (
    <div role="radiogroup" onKeyDown={(e) => onRadioKeyDown(e, { select })}>
      {['a', 'b', 'c'].map((v) => (
        <button key={v} role="radio" aria-checked={value === v} tabIndex={radioTabIndex(value === v)} onClick={() => setValue(v)}>
          {v}
        </button>
      ))}
    </div>
  )
}

const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })
const checked = () => screen.getByRole('radio', { checked: true }).textContent

describe('arrow keys in option groups', () => {
  it('moves and selects, wrapping at the ends, with one Tab stop', () => {
    render(<Group />)
    screen.getByText('a').focus()
    press('ArrowRight')
    expect(checked()).toBe('b')
    press('End')
    expect(checked()).toBe('c')
    press('ArrowDown')
    expect(checked()).toBe('a')
    press('ArrowLeft')
    expect(checked()).toBe('c')
    expect(document.activeElement).toBe(screen.getByText('c'))
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, -1, 0])
  })

  it('only moves focus where picking closes the sheet', () => {
    render(<Group select={false} />)
    screen.getByText('a').focus()
    press('ArrowRight')
    expect(document.activeElement).toBe(screen.getByText('b'))
    expect(checked()).toBe('a')
  })
})
