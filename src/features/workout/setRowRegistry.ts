// DOM registry for set rows, so the logger can reveal the next unticked set without ids in selectors.
const rows = new Map<string, HTMLElement>()

export function registerSetRow(setId: string, el: HTMLElement | null): void {
  if (el) rows.set(setId, el)
  else rows.delete(setId)
}

export function getSetRow(setId: string): HTMLElement | undefined {
  return rows.get(setId)
}
