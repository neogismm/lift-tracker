// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installVisualViewport, keyboardInset, visibleViewport } from './useVisualViewport'

class FakeVisualViewport extends EventTarget {
  height = 800
  offsetTop = 0

  resize(height: number, offsetTop = 0) {
    this.height = height
    this.offsetTop = offsetTop
    this.dispatchEvent(new Event('resize'))
  }
}

const realViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport')
const realInnerHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight')

let uninstall: (() => void) | undefined

function mockViewport(height = 800): FakeVisualViewport {
  const viewport = new FakeVisualViewport()
  viewport.height = height
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
  return viewport
}

const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name)
const keyboardOpen = () => document.documentElement.getAttribute('data-keyboard') === 'open'

/** The sync is rAF-throttled; two frames make sure it has run. */
async function frames() {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

beforeEach(() => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 })
})

afterEach(() => {
  uninstall?.()
  uninstall = undefined
  document.body.innerHTML = ''
  if (realViewport) Object.defineProperty(window, 'visualViewport', realViewport)
  else Reflect.deleteProperty(window, 'visualViewport')
  if (realInnerHeight) Object.defineProperty(window, 'innerHeight', realInnerHeight)
})

describe('useVisualViewport', () => {
  it('falls back to the layout viewport without visualViewport', () => {
    Reflect.deleteProperty(window, 'visualViewport')
    uninstall = installVisualViewport()

    expect(keyboardInset()).toBe(0)
    expect(visibleViewport()).toEqual({ top: 0, height: 800, bottom: 800 })
    expect(keyboardOpen()).toBe(false)
    expect(cssVar('--kb')).toBe('')
  })

  it('tracks the visible height and flags the keyboard for text fields', async () => {
    const viewport = mockViewport()
    uninstall = installVisualViewport()
    expect(cssVar('--vv-height')).toBe('800px')
    expect(cssVar('--kb')).toBe('0px')
    expect(keyboardOpen()).toBe(false)

    const input = document.createElement('input')
    document.body.append(input)
    input.focus()
    viewport.resize(480)
    await frames()

    expect(cssVar('--vv-height')).toBe('480px')
    expect(cssVar('--kb')).toBe('320px')
    expect(keyboardOpen()).toBe(true)

    input.blur()
    document.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await frames()
    expect(keyboardOpen()).toBe(false)
  })

  it('ignores browser chrome and fields that do not raise a keyboard', async () => {
    const viewport = mockViewport()
    uninstall = installVisualViewport()
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    document.body.append(checkbox)
    checkbox.focus()

    viewport.resize(720)
    await frames()
    expect(keyboardInset()).toBe(80)
    expect(cssVar('--kb')).toBe('80px')
    expect(keyboardOpen()).toBe(false)

    viewport.resize(400)
    await frames()
    expect(keyboardInset()).toBe(400)
    expect(keyboardOpen()).toBe(false)
  })

  it('follows a panned visual viewport', async () => {
    const viewport = mockViewport()
    uninstall = installVisualViewport()

    viewport.resize(400, 120)
    await frames()

    expect(cssVar('--vv-top')).toBe('120px')
    expect(cssVar('--vv-height')).toBe('400px')
    expect(cssVar('--kb')).toBe('280px')
    expect(visibleViewport()).toEqual({ top: 120, height: 400, bottom: 520 })
  })
})
