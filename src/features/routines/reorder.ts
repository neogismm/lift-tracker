// Pure geometry helpers for drag-to-reorder (no React, no DOM). The hook in
// usePointerReorder.ts turns these into pointer handling; everything here is unit-tested.

/** One slot of a drag preview: a real item (by its original index) or the moving gap. */
export type ReorderSlot = { kind: 'item'; index: number } | { kind: 'gap' }

/**
 * Layout of a list while an item is being dragged: the source item is taken out and a gap is
 * inserted at the final drop index, so the list itself shows the live placeholder.
 */
export function reorderSlots(count: number, from: number, to: number): ReorderSlot[] {
  if (count <= 0) return []
  if (!Number.isInteger(from) || from < 0 || from >= count) {
    return Array.from({ length: count }, (_, index) => ({ kind: 'item', index }) as const)
  }
  const target = Math.max(0, Math.min(count - 1, Math.round(to)))
  const slots: ReorderSlot[] = []
  for (let i = 0; i < count; i++) if (i !== from) slots.push({ kind: 'item', index: i })
  slots.splice(target, 0, { kind: 'gap' })
  return slots
}

/**
 * Insertion index among the *other* items for a dragged item whose centre is at `center`.
 * `centers` are the document-space midpoints of the other items, in visual order.
 * This is the final index in the reordered list, so it can be sent as a delta move.
 */
export function insertionIndex(centers: readonly number[], center: number): number {
  let i = 0
  while (i < centers.length && centers[i] < center) i++
  return i
}

/** Document-space centre of the floating ghost while dragging. */
export function dragCenterY(clientY: number, grabOffset: number, scrollY: number, height: number): number {
  return clientY - grabOffset + scrollY + height / 2
}

/**
 * Scroll speed (px per animation frame) when the pointer is within `edge` px of the viewport
 * top/bottom. Zero in the middle. Ramps up towards the edge.
 */
export function edgeScrollVelocity(pointerY: number, viewportHeight: number, edge = 84, max = 16): number {
  if (viewportHeight <= 0 || edge <= 0) return 0
  const zone = Math.min(edge, viewportHeight / 2)
  if (pointerY < zone) {
    const strength = 1 - Math.max(0, pointerY) / zone
    return -Math.ceil(max * strength)
  }
  if (pointerY > viewportHeight - zone) {
    const strength = 1 - Math.max(0, viewportHeight - pointerY) / zone
    return Math.ceil(max * strength)
  }
  return 0
}
