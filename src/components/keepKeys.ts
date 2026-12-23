import type { MouseEvent } from 'react'

/**
 * `onMouseDown` for sheets that also take digits and Enter from a hardware keyboard. A click doesn't move
 * focus, and takes it off a control used before: Enter would press that one again (a leftover "Delete").
 */
export function keepKeysOnSheet(e: MouseEvent<HTMLElement>) {
  e.preventDefault()
  const at = document.activeElement
  if (!(at instanceof HTMLElement) || !at.matches('button:not([data-value-tile]), input') || !at.closest('[data-sheet]')) return
  if (!(e.target instanceof Node && at.contains(e.target))) at.blur()
}
