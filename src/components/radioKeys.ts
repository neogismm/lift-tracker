import type { KeyboardEvent } from 'react'

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/**
 * Arrow keys, Home and End for a `role="radiogroup"` made of buttons: moves focus and selects, like
 * native radios. Give the selected radio `tabIndex={0}` and the others -1 (see `radioTabIndex`).
 * `select: false` only moves focus, for groups where picking closes the sheet.
 */
export function onRadioKeyDown(e: KeyboardEvent<HTMLElement>, { select = true } = {}) {
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')]
  const at = radios.findIndex((r) => r === document.activeElement)
  if (at < 0) return
  let next: number
  if (e.key in STEP) next = (at + STEP[e.key] + radios.length) % radios.length
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = radios.length - 1
  else return
  e.preventDefault()
  radios[next].focus()
  if (select) radios[next].click()
}

/** One Tab stop per group: the selected radio. Pass `fallback` for the first one while nothing is selected. */
export const radioTabIndex = (selected: boolean, fallback = false): 0 | -1 => (selected || fallback ? 0 : -1)
